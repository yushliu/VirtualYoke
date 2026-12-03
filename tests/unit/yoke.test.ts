import { describe, expect, it } from 'vitest';
import { HandPair, type Detection } from '../../src/gesture/hands';
import { Calibration, YokeFilter, axes, type Pose } from '../../src/gesture/yoke';

const neutral: Pose = {
  theta: 0,
  distance: 200,
  scaleL: 40,
  scaleR: 42,
  shapeL: 1,
  shapeR: 1,
  confidence: 0.9,
};
const pose = (scale = 1, theta = 0): Pose => ({
  ...neutral,
  theta,
  distance: 200 * scale,
  scaleL: 40 * scale,
  scaleR: 42 * scale,
});
function hold(c: Calibration, p: Pose, start = 0) {
  c.begin();
  for (let i = 0; i < 65 && c.collecting; i++) c.add(p, start + i * 35);
}
function calibrated() {
  const c = new Calibration();
  [neutral, pose(0.8), pose(1.22), pose(1, 0.48), pose(1, -0.53)].forEach((p, i) =>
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
  it('accepts a relaxed two-hand grip and rejects fully open fingers', () => {
    const pair = new HandPair();
    const hands = [detection(0.75, 'Right'), detection(0.24, 'Left')];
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
    expect(read(0.75).pose).not.toBeNull();
    expect(read(0).pose).toBeNull();
  });
  it('learns the physical left label and rejects duplicates, crossings, clipping and implausible jumps', () => {
    const pair = new HandPair();
    const left = detection(0.75, 'Right'),
      right = detection(0.24, 'Left');
    expect(pair.observe([left, right], 640, 480, 0).pose).toBeNull();
    expect(pair.identifyLeft([left])).toBe(true);
    const read = (hands: Detection[], t: number) => pair.observe(hands, 640, 480, t);
    const a = read([right, left], 10);
    expect(a.left?.x).toBeLessThan(a.right!.x);
    expect(read([left, left], 20).pose).toBeNull();
    expect(read([left, right, right], 30).pose).toBeNull();
    expect(
      read(
        [
          { ...right, label: 'Right' },
          { ...left, label: 'Left' },
        ],
        40,
      ).pose,
    ).toBeNull();
    expect(read([detection(0.5, 'Right'), right], 50).reason).toMatch(/跳变/);
    expect(read([detection(1.1, 'Right'), right], 60).pose).toBeNull();
  });
});

describe('T30 calibration and axis isolation', () => {
  it('retains signed ranges and rejects one-hand scale or foreshortening', () => {
    const p = calibrated();
    expect(axes(p, pose(0.8))?.pitch).toBeCloseTo(1);
    expect(axes(p, pose(1.22))?.pitch).toBeCloseTo(-1);
    expect(axes(p, pose(1, 0.48))).toMatchObject({ roll: -1, pitch: 0 });
    expect(axes(p, pose(0.8, -0.53))).toMatchObject({ roll: 1, pitch: 1 });
    expect(axes(p, pose(0.9))!.pitch).toBeLessThan(axes(p, pose(0.85))!.pitch);
    expect(axes(p, { ...pose(1), scaleL: 24 })).toBeNull();
    expect(axes(p, { ...pose(1), shapeR: 0.5 })).toBeNull();
    expect(axes(p, { ...pose(0.78), distance: 240 })).toBeNull();
  });
  it('does not join holds across a long loss or accept neutral jitter as pull', () => {
    const c = new Calibration();
    c.begin();
    for (let i = 0; i < 35; i++) c.add(neutral, i * 35);
    c.add(null, 1600);
    for (let i = 0; i < 40; i++) c.add(neutral, 1700 + i * 35);
    expect(c.step).toBe('neutral');
    hold(c, neutral, 4000);
    hold(c, pose(0.985), 7000);
    c.timeout();
    expect(c.step).toBe('pull');
    expect(c.attempts.at(-1)?.accepted).toBe(false);
    expect(c.profile).toBeUndefined();
  });
  it('captures a small pull after a late start, jitter and occasional lost frames in one attempt', () => {
    const c = new Calibration();
    hold(c, neutral);
    c.begin();
    for (let i = 0; i < 25; i++) c.add(pose(1.04), 3000 + i * 50);
    expect(c.collecting).toBe(true);
    expect(c.message).toContain('往胸前收');
    for (let i = 0; i < 35; i++) {
      const p = pose(0.945 + (i % 2) * 0.007, 0.18);
      c.add(i % 5 === 0 ? null : p, 4250 + i * 50);
    }
    expect(c.step).toBe('push');
    hold(c, pose(1.055), 7000);
    hold(c, pose(1, 0.42), 10000);
    hold(c, pose(1, -0.42), 13000);
    const profile = c.profile!;
    expect(axes(profile, pose(0.945))?.pitch).toBeCloseTo(1, 1);
    expect(axes(profile, pose(1.055))?.pitch).toBeCloseTo(-1);
    expect(axes(profile, pose(0.994))?.pitch).toBe(0);
    expect(axes(profile, { ...pose(1), scaleR: neutral.scaleR * 0.90 })?.pitch).toBe(0);
  });
  it('raises the travel floor above a noisy neutral and rejects one palm moving alone', () => {
    const c = new Calibration();
    c.begin();
    for (let i = 0; i < 41; i++) c.add(pose([0.978, 1, 1.022][i % 3]!), i * 50);
    expect(c.step).toBe('pull');
    hold(c, pose(0.955), 3000);
    expect(c.collecting).toBe(true);
    expect(c.message).toContain('目标 6%');
    c.timeout();
    hold(c, { ...pose(1), scaleL: neutral.scaleL * 0.85 }, 6000);
    expect(c.collecting).toBe(true);
    expect(c.message).toContain('两只手');
    c.timeout();
    hold(c, pose(0.92), 9000);
    expect(c.step).toBe('push');
  });
});

describe('T31 timestamped yoke filter', () => {
  it('engages from neutral, ignores late frames and limits slew across irregular intervals', () => {
    const f = new YokeFilter();
    for (const t of [0, 40, 110, 195, 250, 310]) f.update({ roll: 0, pitch: 0 }, t);
    expect(f.state).toBe('ENGAGED');
    const a = f.update({ roll: 1, pitch: 1 }, 332);
    expect(a.pitch).toBeCloseTo(0.088);
    expect(f.update({ roll: -1, pitch: -1 }, 320)).toEqual(a);
    expect(f.update({ roll: 0.05, pitch: -0.04 }, 390).pitch).toBeLessThan(a.pitch);
    f.update(null, 600);
    expect(f.update({ roll: 1, pitch: 1 }, 1400)).toEqual({ roll: 0, pitch: 0 });
    expect(f.state).toBe('REACQUIRE');
  });
});
