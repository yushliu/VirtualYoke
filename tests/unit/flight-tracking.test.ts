import { it, expect } from 'vitest';
import { FlightTracking } from '../../src/gesture/flightTracking';
const neutral = { roll: 0, pitch: 0 };
function engaged() {
  const t = new FlightTracking();
  t.resume(299);
  t.sample(neutral, 300);
  for (let ms = 330; ms <= 600; ms += 30) t.sample({ roll: 1, pitch: -1 }, ms);
  return t;
}
it('T34 loss holds 120 ms, fades by 350 ms and stays neutral indefinitely without new frames', () => {
  const t = engaged(),
    full = t.poll(600).roll;
  expect(full).toBeGreaterThan(0.8);
  t.sample(null, 630);
  expect(t.poll(720).roll).toBe(full);
  expect(t.poll(835).roll).toBeCloseTo(full / 2);
  for (const time of [950, 1100, 5600, 60600]) {
    expect(t.poll(time)).toMatchObject({ roll: 0, pitch: 0, gain: 0, state: 'WAITING_FOR_HAND', stamp: -Infinity });
    expect(t.active).toBe(true);
  }
  // Old observations cannot restore authority. A genuinely new pose blends up from zero.
  t.sample({ roll: 1, pitch: -1 }, 610);
  expect(t.poll(60600).gain).toBe(0);
  t.sample({ roll: 1, pitch: -1 }, 60630);
  expect(t.poll(60630).roll).toBeGreaterThan(0);
  expect(t.poll(60630).roll).toBeLessThan(0.14);
  for (let ms = 60660; ms <= 60960; ms += 30) t.sample(neutral, ms);
  expect(t.poll(60960).state).toBe('ENGAGED');
  expect(Math.abs(t.poll(60960).pitch)).toBeLessThan(0.01);
  expect(Math.abs(t.poll(60960).roll)).toBeLessThan(0.01);
});
it('T35 keeps a continuously tracked left hand engaged beyond three seconds', () => {
  const t = engaged();
  for (let ms = 630; ms <= 6600; ms += 30) {
    t.sample({ roll: 1, pitch: -1 }, ms);
    expect(t.poll(ms)).toMatchObject({ state: 'ENGAGED', gain: 1 });
  }
});
it('T35 blends a plausible brief left-hand regrip', () => {
  const t = engaged();
  t.sample(null, 630);
  expect(t.poll(660).state).toBe('GRACE');
  for (let ms = 660; ms <= 780; ms += 30) t.sample({ roll: 1, pitch: -1 }, ms);
  const recovered = t.poll(780);
  expect(recovered.state).toBe('ENGAGED');
  expect(recovered.roll).toBeGreaterThan(0);
  expect(recovered.roll).toBeLessThanOrEqual(1);
});
it('T31/T34 distinguishes inference delivery latency from lost acquisition frames', () => {
  const t = engaged();
  expect(t.poll(725).state).toBe('GRACE');
  // Returned at 745 ms, acquired at 700 ms: 100 ms between two valid exposures.
  t.sample({ roll: 0.5, pitch: -0.2 }, 700);
  expect(t.poll(745).state).toBe('ENGAGED');
  expect(t.poll(1200).state).toBe('WAITING_FOR_HAND');
});

it('T34 blends a new opposite pose from the decayed command after a 250 ms gap', () => {
  const t = engaged();
  const before = t.poll(850);
  t.sample({ roll: -1, pitch: 1 }, 850);
  const returned = t.poll(850);
  expect(returned.state).toBe('ENGAGED');
  expect(returned.roll).toBeLessThan(before.roll);
  expect(before.roll - returned.roll).toBeLessThanOrEqual(0.48 + 1e-9);
  for (const stamp of [900, 950, 1000]) t.sample({ roll: -1, pitch: 1 }, stamp);
  expect(t.poll(1000).roll).toBeLessThan(-0.5);
});

it('T36 a manual pause while the hand is absent still requires explicit start', () => {
  const t = engaged();
  for (let ms = 630; ms <= 1200; ms += 30) t.sample(null, ms);
  expect(t.poll(1200).state).toBe('WAITING_FOR_HAND');
  t.paused();
  for (let ms = 1600; ms < 2000; ms += 25) t.sample({ roll: 0.3, pitch: 0 }, ms);
  expect(t.active).toBe(false);
  t.resume(2000);
  expect(t.poll(2000)).toMatchObject({ state: 'AWAITING_FIRST_HAND', gain: 0 });
  t.sample({ roll: 0.3, pitch: 1 }, 2030);
  expect(t.poll(2030)).toMatchObject({ state: 'ENGAGED', pitch: 0, roll: 0 });
  t.paused();
  expect(t.active).toBe(false);
});

it('T36 starts without a hand and blends from zero using the first fresh left-hand zone at any tilt', () => {
  const tracking = new FlightTracking();
  tracking.sample(neutral, 150);
  tracking.resume(300);
  tracking.sample({ roll: -1, pitch: 1 }, 290); // Delayed frame from before the click.
  tracking.sample(null, 600);
  expect(tracking.poll(900)).toMatchObject({ state: 'AWAITING_FIRST_HAND', pitch: 0, roll: 0 });
  tracking.sample({ roll: 0.7, pitch: 1 }, 920);
  expect(tracking.poll(920)).toMatchObject({ state: 'ENGAGED', pitch: 0, roll: 0 });
  for (let ms = 950; ms <= 1400; ms += 30) tracking.sample({ roll: 0.7, pitch: 1 }, ms);
  expect(tracking.poll(1400).pitch).toBeGreaterThan(0.9);
  expect(tracking.poll(1400).roll).toBeGreaterThan(0.5);
});

it('tracks a matching brief regrip and blends directly to the next frame zone', () => {
  const tracking = new FlightTracking();
  tracking.resume(299);
  tracking.sample(neutral, 300);
  for (let t = 325; t <= 650; t += 25) tracking.sample({ roll: 0.4, pitch: 0.5 }, t);
  tracking.sample(null, 675);
  for (let t = 700; t <= 850; t += 25) tracking.sample({ roll: 0.4, pitch: 0.5 }, t);
  expect(tracking.poll(850).state).toBe('ENGAGED');
  tracking.sample(null, 875);
  for (let t = 900; t <= 1200; t += 25) tracking.sample({ roll: 0, pitch: -1 }, t);
  expect(tracking.poll(1200).state).toBe('ENGAGED');
  expect(tracking.poll(1200).pitch).toBeLessThan(-0.55);
  for (let t = 1225; t <= 1700; t += 25) tracking.sample({ roll: 0, pitch: -1 }, t);
  expect(tracking.poll(1700).pitch).toBeLessThan(-0.9);
});

it('keeps reading new directions after centering with a missed frame and sparse valid camera frames', () => {
  const tracking = engaged();
  // A right turn has already been applied. The camera misses a frame while the wrist passes center.
  tracking.sample(null, 640);
  tracking.sample(neutral, 700);
  let t = 700;
  for (const pose of [{ roll: -1, pitch: 0 }, neutral, { roll: 0, pitch: 1 }, neutral, { roll: 0, pitch: -1 }]) {
    for (let i = 0; i < 6; i++) tracking.sample(pose, t += 160);
    const out = tracking.poll(t);
    expect(out.state).toBe('ENGAGED');
    expect(Math.abs(out.roll - pose.roll)).toBeLessThan(0.15);
    expect(Math.abs(out.pitch - pose.pitch)).toBeLessThan(0.15);
  }
});

it('holds all 24 simultaneous roll and pitch targets and independently centers either axis', () => {
  const tracking = new FlightTracking();
  let t = 0;
  tracking.resume(t);
  const apply = (roll: number, pitch: number) => {
    for (let i = 0; i < 40; i++) tracking.sample({ roll, pitch }, t += 40);
    return tracking.poll(t);
  };
  for (const r of [-3, -2, -1, 1, 2, 3]) {
    for (const p of [-2, -1, 1, 2]) {
      const out = apply(r / 3, p / 2);
      expect(out).toMatchObject({ rollLevel: r, pitchLevel: p });
      expect(out.roll).toBeCloseTo(r / 3, 4);
      expect(out.pitch).toBeCloseTo(p / 2, 4);
    }
    expect(apply(r / 3, 0)).toMatchObject({ rollLevel: r, pitchLevel: 0 });
  }
  expect(apply(0, -0.5)).toMatchObject({ rollLevel: 0, pitchLevel: -1 });
  expect(apply(0, 0)).toMatchObject({ rollLevel: 0, pitchLevel: 0 });
});

it('holds a level through boundary jitter, then accepts deliberate changes on either axis', () => {
  const tracking = new FlightTracking();
  let t = 0;
  tracking.resume(t);
  const set = (roll: number, pitch: number) => {
    tracking.sample({ roll, pitch }, t += 45);
    return tracking.poll(t);
  };
  expect(set(0.34, -0.50)).toMatchObject({ rollLevel: 1, pitchLevel: -1 });
  // The roll deadband maps 0.54 to 0.50. Both inputs wobble around a boundary.
  for (let i = 0; i < 20; i++) {
    const n = i % 2 ? 0.02 : -0.02;
    expect(set(0.54 + n, -0.75 + n)).toMatchObject({ rollLevel: 1, pitchLevel: -1 });
  }
  expect(set(0.68, -0.75)).toMatchObject({ rollLevel: 2, pitchLevel: -1 });
  expect(set(0.68, -0.92)).toMatchObject({ rollLevel: 2, pitchLevel: -2 });
  expect(set(0.68, 0)).toMatchObject({ rollLevel: 2, pitchLevel: 0 });
  tracking.sample(null, t += 400);
  expect(tracking.poll(t)).toMatchObject({ rollLevel: 0, pitchLevel: 0 });
  expect(set(0.54, -0.75)).toMatchObject({ rollLevel: 1, pitchLevel: -1 });
});
