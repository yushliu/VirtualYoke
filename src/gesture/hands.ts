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
    x: median(palmIds.map((i) => pt[i]!.x)),
    y: median(palmIds.map((i) => pt[i]!.y)),
    scale,
    shape: d(5, 17) / d(0, 9),
    grip: median(bends),
    score: hand.score,
  };
}

export class HandPair {
  private leftLabel = '';
  private previous: { left: Palm; right: Palm; t: number } | undefined;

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
    let left: Palm | null = null,
      right: Palm | null = null,
      pose: Pose | null = null;
    let reason = '';
    if (!this.leftLabel) reason = '请举起左手，让右手保持低一些';
    else if (hands.length > 2 || new Set(hands.map((h) => h.label)).size !== hands.length)
      reason = '手部身份有歧义';
    else {
      for (const h of hands) {
        if (h.label === this.leftLabel) left = palm(h, width, height);
        else if (h.label === 'Left' || h.label === 'Right') right = palm(h, width, height);
      }
      if (!left || !right) reason = '请让两只手的手掌都在画面里';
      else {
        const dx = right.x - left.x,
          dy = right.y - left.y,
          distance = Math.hypot(dx, dy);
        const last = this.previous;
        const jump = (a: Palm, b: Palm) => Math.hypot(a.x - b.x, a.y - b.y) > width * 0.17;
        if (dx <= 0 || distance < 1.45 * Math.max(left.scale, right.scale)) reason = '双手交叉或间距不足';
        else if (last && t - last.t < 200 && (jump(left, last.left) || jump(right, last.right)))
          reason = '手部位置跳变';
        else {
          this.previous = { left, right, t };
          if (Math.min(left.grip, right.grip) < 0.25) reason = '请像握住方向盘一样，轻轻弯曲两手的手指';
          else
            pose = {
              theta: Math.atan2(dy, dx),
              distance,
              scaleL: left.scale,
              scaleR: right.scale,
              shapeL: left.shape,
              shapeR: right.shape,
              confidence: Math.min(left.score, right.score, left.grip, right.grip),
            };
        }
      }
    }
    return { left, right, pose, reason };
  }
}
