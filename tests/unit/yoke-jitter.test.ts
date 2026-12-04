import { expect, it } from 'vitest';
import { axes, Calibration, YokeFilter, YokeSignal, type Pose } from '../../src/gesture/yoke';

const pose = (offset: number, theta: number): Pose => ({
  wristHeight: 0.5 + offset,
  theta, shape: 1, confidence: 1,
});
const intervals = [35, 55, 40, 65];
const targets = [[0, 0], [0.17, 0], [-0.17, 0], [0, 0.48], [0, -0.48]] as const;
const range = (data: number[]) => Math.max(...data) - Math.min(...data);

for (const pattern of ['alternating', 'random', 'waves']) {
  it.each([0.05, 0.10])('calibrates and suppresses ' + pattern + ' jitter of amplitude %s', (amplitude) => {
    let time = 0, seed = 931;
    const sample = (i: number, offset: number, angle: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      let n = [1, -1, 0.65, -0.65][i % 4]!;
      if (pattern === 'random') n = 2 * seed / 4294967296 - 1;
      if (pattern === 'waves') n = 0.7 * Math.sin(2 * Math.PI * time / 240) + 0.3 * Math.sin(2 * Math.PI * time / 140);
      return pose(offset + amplitude * n, angle + 0.9 * amplitude * n);
    };
    const calibration = new Calibration();
    for (const [offset, angle] of targets) {
      calibration.begin();
      for (let i = 0; calibration.collecting && i < 100; i++) {
        calibration.add(sample(i, offset, angle), time);
        time += intervals[i % 4]!;
      }
      expect(calibration.collecting).toBe(false);
    }
    const profile = calibration.profile!;
    expect(profile).toBeDefined();
    const signal = new YokeSignal(), output = new YokeFilter(), reference = new YokeFilter();
    // Both paths get the same poses, timestamps, calibration and downstream actuator filter.
    reference.resumeFrom({ pitch: 0, roll: 0 }, time - 50);
    function hold(offset: number, angle: number) {
      const pitch: number[] = [], roll: number[] = [], directPitch: number[] = [];
      for (let i = 0; i < 180; i++) {
        const p = sample(i, offset, angle);
        const value = output.update(signal.update(profile, p, time), time);
        const direct = reference.update(axes(profile, p), time);
        if (i >= 20) {
          pitch.push(value.pitch); roll.push(value.roll); directPitch.push(direct.pitch);
        }
        time += intervals[i % 4]!;
      }
      expect(output.state).toBe('ENGAGED');
      return { pitch, roll, directPitch };
    }
    const neutral = hold(0, 0), partial = hold(0.09, 0.22), full = hold(0.17, 0.48), release = hold(0, 0);
    for (const v of [neutral, release]) {
      expect(Math.max(...v.pitch.map(Math.abs))).toBeLessThan(0.10);
      expect(Math.max(...v.roll.map(Math.abs))).toBeLessThan(0.10);
    }
    expect(range(partial.pitch)).toBeLessThan(0.75 * range(partial.directPitch));
    expect(partial.pitch.reduce((a, b) => a + b) / partial.pitch.length).toBeGreaterThan(0.18);
    expect(Math.max(...partial.roll)).toBeLessThan(-0.18);
    expect(Math.min(...full.pitch)).toBeGreaterThan(0.65);
    expect(Math.max(...full.roll)).toBeLessThan(-0.70);
  });
}

it('alternating ten-percent noise alone cannot complete the upward step, and sustained drift cannot set neutral', () => {
  const c = new Calibration();
  c.begin();
  for (let i = 0; i < 23; i++) c.add(pose(0.15 - 0.017 * i, 0), i * 50);
  expect(c.step).toBe('neutral');
  for (let i = 0; c.collecting && i < 80; i++) c.add(pose(i % 2 ? 0.1 : -0.1, 0), 1800 + i * 50);
  expect(c.step).toBe('up');
  c.begin();
  for (let i = 0; i < 140; i++) c.add(pose(i % 2 ? 0.1 : -0.1, 0), 6000 + i * 50);
  expect(c.step).toBe('up');
});

it('calibrates when wrist height and tilt wobble independently at a sparse frame rate', () => {
  const c = new Calibration();
  let time = 0;
  for (const [offset, angle] of targets) {
    c.begin();
    for (let i = 0; c.collecting && i < 60; i++) {
      const a = [1, -1, 0.65, -0.65][i % 4]!, b = [-0.65, 1, -1, 0.65][i % 4]!;
      const p = pose(offset, angle + 0.05 * b);
      p.wristHeight += 0.10 * a;
      c.add(p, time);
      time += 200;
    }
    expect(c.collecting).toBe(false);
  }
  expect(c.profile!.up).toBeGreaterThan(0.12);
  expect(c.profile!.down).toBeLessThan(-0.10);
});

it('never bridges invalid current observations or a different calibration with an old estimate', () => {
  const c = new Calibration();
  for (const [offset, angle] of targets) {
    c.begin();
    for (let i = 0; c.collecting && i < 50; i++) c.add(pose(offset, angle), i * 50);
  }
  const profile = c.profile!, signal = new YokeSignal();
  signal.update(profile, pose(0.17, 0.48), 0);
  expect(signal.update(profile, null, 50)).toBeNull();
  expect(signal.update(profile, pose(0, 0), 100)).toMatchObject({ pitch: 0, roll: 0 });
  expect(signal.update(profile, { ...pose(0, 0), shape: 0.1 }, 150)).toBeNull();
  expect(signal.update(profile, pose(0.17, 0.48), 110)).toBeNull();
  expect(signal.update(profile, pose(0, 0), 500)).toMatchObject({ pitch: 0, roll: 0 });
  expect(signal.update({ ...profile }, pose(-0.17, -0.48), 550)!.pitch).toBeCloseTo(-1);
});

it('keeps the new neutral height and calibrated travel when the wrist wobbles away from the setup position', () => {
  const calibration = new Calibration();
  let t = 0;
  for (const [offset, tilt] of targets) {
    calibration.begin();
    while (calibration.collecting && t < 10000) {
      calibration.add(pose(offset, tilt), t);
      t += 50;
    }
  }
  const profile = calibration.profile!, signal = new YokeSignal();
  for (let i = 0; i < 36; i++, t += 50)
    signal.update(profile, pose(0.24 + (i % 2 ? 0.05 : -0.05), 0), t);
  signal.centerPitch();
  const capturedHeight = signal.pitchOrigin;
  expect(capturedHeight).toBeCloseTo(0.24);
  for (let i = 0; i < 30; i++, t += 50)
    expect(Math.abs(signal.update(profile, pose(0.24 + (i % 2 ? 0.05 : -0.05), 0), t)!.pitch)).toBeLessThan(0.1);
  expect(signal.update(profile, null, t)).toBeNull();
  expect(signal.update(profile, pose(0.24, 0), t + 50)?.pitch).toBe(0);
  expect(signal.update(profile, pose(capturedHeight + profile.down, 0), t + 250)!.pitch).toBeCloseTo(-1);
  expect(signal.update({ ...profile }, pose(0, 0), t + 300)?.pitch).toBe(0);
  expect(signal.pitchOrigin).toBe(0);
});
