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
  it('requires uninterrupted stable neutral and 15% travel on each side', () => {
    const c = new Calibration();
    c.begin();
    for (let i = 0; i < 35; i++) c.add(neutral, i * 35);
    c.add(null, 1300);
    for (let i = 0; i < 40; i++) c.add(neutral, 1400 + i * 35);
    expect(c.step).toBe('neutral');
    hold(c, neutral, 4000);
    hold(c, pose(0.9), 7000);
    expect(c.step).toBe('pull');
    expect(c.attempts.at(-1)?.accepted).toBe(false);
    expect(c.profile).toBeUndefined();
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
