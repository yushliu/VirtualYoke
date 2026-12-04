import { median, type Pose } from './yoke';

export interface Point {
  x: number;
  y: number;
  z: number;
}
export interface Detection {
  label: string;
  score: number;
  points: Point[];
  world: Point[];
}
interface Palm {
  theta: number;
  x: number;
  y: number;
  scale: number;
  shape: number;
  grip: number;
  score: number;
}

const palmIds = [0, 5, 9, 13, 17];
const inImage = (p: Point) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;

function palm(hand: Detection, width: number, height: number): Palm | null {
  if (
    hand.points.length !== 21 ||
    hand.world.length !== 21 ||
    !Number.isFinite(hand.score) ||
    hand.score < 0.55 ||
    hand.score > 1 ||
    ![...hand.points, ...hand.world].every((p) => [p.x, p.y, p.z].every(Number.isFinite)) ||
    !palmIds.every((i) => inImage(hand.points[i]!)) ||
    hand.points.filter((p) => !inImage(p)).length > 3 ||
    hand.points.some((p) => p.x < -0.06 || p.x > 1.06 || p.y < -0.06 || p.y > 1.06)
  )
    return null;
  const pt = hand.points.map((p) => ({ x: (1 - p.x) * width, y: (1 - p.y) * height }));
  const d = (a: number, b: number) => Math.hypot(pt[a]!.x - pt[b]!.x, pt[a]!.y - pt[b]!.y);
  const scale = median([d(0, 5), d(0, 9), d(0, 13), d(0, 17), d(5, 17)]);
  if (scale < Math.max(9, height * 0.027) || d(0, 9) < 1 || d(5, 17) < 1) return null;
  // Wrist-to-knuckles orientation in mirrored, aspect-correct pilot coordinates.
  const knuckles = [5, 9, 13, 17];
  const dx = knuckles.reduce((sum, i) => sum + pt[i]!.x - pt[0]!.x, 0) / knuckles.length;
  const dy = knuckles.reduce((sum, i) => sum + pt[i]!.y - pt[0]!.y, 0) / knuckles.length;
  if (Math.hypot(dx, dy) < 0.4 * scale) return null;
  // PIP bend in the per-hand 3D frame, independent of palm size/rotation.
  const bends = [5, 9, 13, 17].map((i) => {
    const a = hand.world[i]!,
      b = hand.world[i + 1]!,
      c = hand.world[i + 3]!;
    const ax = a.x - b.x,
      ay = a.y - b.y,
      az = a.z - b.z,
      cx = c.x - b.x,
      cy = c.y - b.y,
      cz = c.z - b.z;
    const norm = Math.hypot(ax, ay, az) * Math.hypot(cx, cy, cz);
    if (norm < 1e-8) return 0;
    const bend = Math.PI - Math.acos(Math.max(-1, Math.min(1, (ax * cx + ay * cy + az * cz) / norm)));
    return Math.min(1, Math.max(0, (bend - 0.28) / 1.0));
  });
  return {
    theta: Math.atan2(-dx, dy),
    x: median(palmIds.map((i) => pt[i]!.x)),
    y: median(palmIds.map((i) => pt[i]!.y)),
    scale,
    shape: d(5, 17) / d(0, 9),
    grip: median(bends),
    score: hand.score,
  };
}

export class LeftHandTracker {
  private leftLabel = '';
  private previous: { left: Palm; t: number } | undefined;

  private candidate = '';
  private since = 0;
  private lastSeen = -Infinity;
  private matches = 0;

  identifyLeft(hands: Detection[], t?: number) {
    if (!hands.length) return false;
    let raised = hands[0]!;
    if (hands.length === 2) {
      const other = hands[1]!;
      const y = raised.points[0]?.y, otherY = other.points[0]?.y;
      if (y === undefined || otherY === undefined || !Number.isFinite(y - otherY) ||
          !['Left', 'Right'].includes(other.label) || !['Left', 'Right'].includes(raised.label) ||
          raised.label === other.label || Math.abs(y - otherY) < 0.13) {
        this.candidate = '';
        return false;
      }
      if (otherY < y) raised = other;
    }
    if (hands.length > 2 || !['Left', 'Right'].includes(raised.label) ||
        !(raised.score >= 0.60 && raised.score <= 1) || raised.points.length !== 21 ||
        !inImage(raised.points[0]!)) {
      this.candidate = '';
      return false;
    }
    if (t !== undefined) {
      if (!Number.isFinite(t) || t <= this.lastSeen) return false;
      if (this.candidate !== raised.label || t - this.lastSeen > 500) {
        this.since = t;
        this.matches = 0;
      }
      this.candidate = raised.label;
      this.lastSeen = t;
      this.matches++;
      if (this.matches < 3 || t - this.since < 200) return false;
    }
    this.leftLabel = raised.label;
    this.previous = undefined;
    return true;
  }

  observe(hands: Detection[], width: number, height: number, t: number) {
    const candidates = hands.filter((h) => h.label === this.leftLabel);
    const detection = candidates.length === 1 ? candidates[0]! : null;
    const left = detection ? palm(detection, width, height) : null;
    let pose: Pose | null = null, reason = '';
    if (!this.leftLabel) reason = '请举起左手';
    else if (candidates.length > 1) reason = '左手身份有歧义';
    else if (!left) reason = '请让左手的手腕和指根都在画面里';
    else if (this.previous && t - this.previous.t < 200 &&
      Math.hypot(left.x - this.previous.left.x, left.y - this.previous.left.y) > width * 0.17)
      reason = '左手位置跳变';
    else {
      this.previous = { left, t };
      if (left.grip < 0.25) reason = '请轻轻弯曲左手手指';
      else pose = { theta: left.theta, scale: left.scale, shape: left.shape, confidence: Math.min(left.score, left.grip) };
    }
    return { left, pose, reason, detection };
  }
}
