import { describe, expect, it } from 'vitest';
import { LeftHandTracker, type Detection } from '../../src/gesture/hands';
import { Calibration, YokeFilter, axes, type Pose } from '../../src/gesture/yoke';

const neutral: Pose = {
  theta: 0,
  shoulderOffset: 0,
  shape: 1,
  confidence: 0.9,
};
const pose = (offset = 0, theta = 0): Pose => ({
  ...neutral,
  theta,
  shoulderOffset: offset,
});
function hold(c: Calibration, p: Pose, start = 0) {
  c.begin();
  for (let i = 0; i < 65 && c.collecting; i++) c.add(p, start + i * 35);
}
function calibrated() {
  const c = new Calibration();
  [neutral, pose(0.2), pose(-0.22), pose(0, 0.48), pose(0, -0.53)].forEach((p, i) =>
    hold(c, p, i * 3000),
  );
  expect(c.profile).toBeDefined();
  return c.profile!;
}

describe('T29 physical hand identity', () => {
  function detection(x: number, label: string): Detection {
    const points = Array.from({ length: 21 }, (_, i) => ({
      x: x + 0.015 * Math.floor((i - 1) / 4),
      y: 0.55 - 0.018 * ((i - 1) % 4),
      z: 0,
    }));
    points[0] = { x, y: 0.64, z: 0 };
    return { label, score: 0.95, points, world: points };
  }
  it('keeps exactly the same left pose with the right hand present, moving, absent or open', () => {
    const pair = new LeftHandTracker();
    const hands = [detection(0.75, 'Left'), detection(0.24, 'Right')];
    expect(pair.identifyLeft([hands[0]!])).toBe(true);
    const read = (bend: number) => {
      for (const hand of hands) {
        hand.world = hand.points.map((p) => ({ ...p }));
        for (const i of [5, 9, 13, 17]) {
          const mcp = hand.world[i]!;
          const pip = { ...mcp, y: mcp.y - 0.03 };
          hand.world[i + 1] = pip;
          hand.world[i + 3] = { x: pip.x, y: pip.y - 0.03 * Math.cos(bend), z: 0.03 * Math.sin(bend) };
        }
      }
      return pair.observe(hands, 640, 480, 50);
    };
    const initial = read(0.75).pose;
    expect(initial).not.toBeNull();
    const [left, right] = hands as [Detection, Detection];
    expect(pair.observe([left], 640, 480, 60).pose).toEqual(initial);
    const movingRight = { ...right, points: right.points.map(p => ({ ...p, y: p.y - 0.21 })), world: right.points };
    expect(pair.observe([movingRight, left], 640, 480, 70).pose).toEqual(initial);
    expect(pair.observe([movingRight], 640, 480, 80).pose).toBeNull();
    const atShoulder = pair.observe([left], 640, 480, 100, { x: 0.72, y: 0.64 }).pose!;
    const translated = { ...left, points: left.points.map(p => ({ ...p, y: p.y - 0.12 })) };
    const shifted = pair.observe([translated], 640, 480, 140, { x: 0.72, y: 0.52 }).pose!;
    expect(atShoulder.shoulderOffset).toBeCloseTo(0);
    expect(shifted.shoulderOffset).toBeCloseTo(0);
    expect(pair.observe([translated], 640, 480, 180, { x: 0.72, y: 0.64 }).pose!.shoulderOffset).toBeCloseTo(0.12);
    expect(pair.observe([translated], 640, 480, 220, null).pose!.shoulderOffset).toBeNull();
    expect(read(0.58).pose).not.toBeNull();
    expect(read(0).pose).toBeNull();
  });
  it('confirms only the subject’s left hand regardless of right-hand height or detection order', () => {
    const tracker = new LeftHandTracker();
    const left = detection(0.75, 'Left'), right = detection(0.24, 'Right');
    for (const t of [0, 100, 250]) expect(tracker.identifyLeft([right], t)).toBe(false);
    expect(tracker.identifyLeft([right, left], 300)).toBe(false);
    right.points = right.points.map(p => ({ ...p, y: p.y - 0.28 }));
    expect(tracker.identifyLeft([left, right], 420)).toBe(false);
    expect(tracker.identifyLeft([right, left], 540)).toBe(true);
    expect(tracker.observe([right], 640, 480, 580).pose).toBeNull();
    expect(tracker.identifyLeft([left, { ...right, label: 'Left' }], 600)).toBe(false);
  });
  it('keeps a visible palm when several fingertips cross the upper edge but rejects a clipped wrist', () => {
    const pair = new LeftHandTracker();
    const left = detection(0.75, 'Left'), right = detection(0.24, 'Right');
    pair.identifyLeft([left]);
    for (const tip of [4, 8, 12, 16, 20]) left.points[tip] = { ...left.points[tip]!, y: -0.025 };
    expect(pair.observe([left, right], 640, 480, 0).left).not.toBeNull();
    left.points[0] = { ...left.points[0]!, y: -0.015 };
    expect(pair.observe([left, right], 640, 480, 50).left).toBeNull();
  });
  it('confirms the physical left hand and rejects ambiguous labels, clipping and implausible jumps', () => {
    const pair = new LeftHandTracker();
    const left = detection(0.75, 'Left'),
      right = detection(0.24, 'Right');
    expect(pair.observe([left, right], 640, 480, 0).pose).toBeNull();
    expect(pair.identifyLeft([left])).toBe(true);
    const read = (hands: Detection[], t: number) => pair.observe(hands, 640, 480, t);
    const a = read([right, left], 10);
    expect(a.detection).toBe(left);
    expect(read([left, left], 20).pose).toBeNull();
    expect(read([left, right, right], 30).pose).toEqual(a.pose);
    expect(
      read(
        [
          { ...right, label: 'Left' },
          { ...left, label: 'Right' },
        ],
        40,
      ).pose,
    ).toBeNull();
    expect(read([detection(0.5, 'Left'), right], 50).reason).toMatch(/跳变/);
    expect(read([detection(1.1, 'Left'), right], 60).pose).toBeNull();
  });
});

describe('T30 calibration and axis isolation', () => {
  it('uses the current shoulder as neutral and proportional signed travel independently of the initial hold', () => {
    const profile = calibrated();
    for (const neutralHeight of [-0.02, 0, 0.03]) {
      const moved = { ...profile, neutral: { ...profile.neutral, shoulderOffset: neutralHeight } };
      for (const [height, expected] of [[-0.20, -1], [-0.13, -0.5], [-0.06, 0], [0, 0], [0.06, 0], [0.13, 0.5], [0.20, 1]] as const) {
        expect(axes(moved, { ...neutral, shoulderOffset: height })!.pitch).toBeCloseTo(expected);
      }
    }
  });
  it('retains signed ranges and uses left wrist height and rejects foreshortening', () => {
    const p = calibrated();
    expect(axes(p, pose(0.34))?.pitch).toBeCloseTo(1);
    expect(axes(p, pose(-0.34))?.pitch).toBeCloseTo(-1);
    const left = axes(p, pose(0, 0.48))!;
    expect(left.roll).toBeCloseTo(-1, 12);
    expect(left.pitch).toBe(0);
    const climbingRight = axes(p, pose(0.35, -0.53))!;
    expect(climbingRight.roll).toBeCloseTo(1, 12);
    expect(climbingRight.pitch).toBe(1);
    expect(axes(p, pose(0.09))!.pitch).toBeLessThan(axes(p, pose(0.16))!.pitch);
    expect(axes(p, pose(0))?.pitch).toBe(0);
    expect(axes(p, { ...pose(0), shape: 0.5 })).toBeNull();
  });
  it('does not join holds across a long loss or accept neutral jitter as an upward gesture', () => {
    const c = new Calibration();
    c.begin();
    for (let i = 0; i < 10; i++) c.add(neutral, i * 50);
    c.add(null, 1600);
    for (let i = 0; i < 10; i++) c.add(neutral, 1700 + i * 50);
    expect(c.step).toBe('neutral');
    hold(c, neutral, 4000);
    hold(c, pose(0.015), 7000);
    c.timeout();
    expect(c.step).toBe('up');
    expect(c.attempts.at(-1)?.accepted).toBe(false);
    expect(c.profile).toBeUndefined();
  });
  it('captures a small lift after a late start, jitter and occasional lost frames in one attempt', () => {
    const c = new Calibration();
    hold(c, neutral);
    c.begin();
    for (let i = 0; i < 25; i++) c.add(pose(-0.04), 3000 + i * 50);
    expect(c.collecting).toBe(true);
    expect(c.message).toContain('再抬高');
    for (let i = 0; i < 35; i++) {
      const p = pose(0.055 - (i % 2) * 0.007, 0.18);
      c.add(i % 5 === 0 ? null : p, 4250 + i * 50);
    }
    expect(c.step).toBe('down');
    hold(c, pose(-0.055), 7000);
    hold(c, pose(0, 0.42), 10000);
    hold(c, pose(0, -0.42), 13000);
    const profile = c.profile!;
    expect(profile.up).toBeGreaterThan(0.04);
    expect(profile.down).toBeCloseTo(-0.055);
    expect(axes(profile, pose(0.055))?.pitch).toBe(0);
    expect(axes(profile, pose(-0.055))?.pitch).toBe(0);
    expect(axes(profile, pose(0.006))?.pitch).toBe(0);
  });
  it('captures sparse short holds, shallow left-hand travel and small turns relative to a tilted neutral', () => {
    const c = new Calibration();
    const tilt = 0.30;
    c.begin();
    for (const t of [0, 80, 160, 250, 330, 710, 800, 890]) c.add(pose(0, tilt), t);
    expect(c.step).toBe('up');
    const capture = (p: Pose, base: number) => {
      c.begin();
      for (const dt of [0, 75, 150, 220, 490]) c.add(dt === 220 ? null : p, base + dt);
    };
    capture(pose(0.024, tilt + 0.2), 1000);
    expect(c.step).toBe('down');
    capture(pose(-0.025, tilt - 0.12), 2000);
    expect(c.step).toBe('left');
    capture(pose(0, tilt - 0.14), 3000);
    expect(c.step).toBe('left');
    capture(pose(0, tilt + 0.14), 4000);
    capture(pose(0, tilt - 0.14), 5000);
    expect(c.profile).toBeDefined();
    expect(axes(c.profile!, pose(-0.006, tilt + 0.018))).toMatchObject({ pitch: 0, roll: 0 });
    expect(axes(c.profile!, pose(0.024, tilt - 0.14))).toMatchObject({ pitch: 0, roll: 1 });
  });
  it('unwraps a natural neutral orientation across the angle boundary', () => {
    const c = new Calibration();
    c.begin();
    for (let i = 0; i < 30; i++) c.add(pose(0, i % 2 ? Math.PI - 0.01 : -Math.PI + 0.01), i * 50);
    hold(c, pose(0.2, Math.PI), 3000);
    hold(c, pose(-0.2, -Math.PI), 6000);
    hold(c, pose(0, -Math.PI + 0.4), 9000);
    hold(c, pose(0, Math.PI - 0.4), 12000);
    expect(c.profile).toBeDefined();
    expect(axes(c.profile!, pose(0, -Math.PI + 0.4))?.roll).toBeCloseTo(-1);
  });
  it('separates modest neutral scatter from a held displacement and recognizes a held left-hand lift', () => {
    const c = new Calibration();
    c.begin();
    for (let i = 0; i < 41; i++) c.add(pose([0.022, 0, -0.022][i % 3]!), i * 50);
    expect(c.step).toBe('up');
    hold(c, pose(0.007), 3000);
    expect(c.collecting).toBe(true);
    expect(c.message).toContain('目标 2%');
    c.timeout();
    hold(c, pose(0.03), 6000);
    expect(c.step).toBe('down');
  });
});

describe('T31 timestamped yoke filter', () => {
  it('engages from neutral, ignores late frames and limits slew across irregular intervals', () => {
    const f = new YokeFilter();
    for (const t of [0, 40, 110, 195, 250, 310]) f.update({ roll: 0, pitch: 0 }, t);
    expect(f.poll(310).state).toBe('ENGAGED');
    const a = f.update({ roll: 1, pitch: 1 }, 332);
    expect(a.pitch).toBeCloseTo(0.088);
    expect(f.update({ roll: -1, pitch: -1 }, 320)).toEqual(a);
    expect(f.update({ roll: 0.05, pitch: -0.04 }, 390).pitch).toBeLessThan(a.pitch);
    f.update(null, 600);
    const returned = f.update({ roll: 1, pitch: 1 }, 1400);
    expect(returned.state).toBe('ENGAGED');
    expect(returned.pitch).toBeGreaterThan(0);
    expect(returned.pitch).toBeLessThan(0.14);
  });
});
