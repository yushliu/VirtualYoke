import { it, expect } from 'vitest';
import { FlightTracking } from '../../src/gesture/flightTracking';
const neutral = { roll: 0, pitch: 0 };
function engaged() {
  const t = new FlightTracking();
  for (let ms = 0; ms <= 300; ms += 30) t.sample(neutral, ms);
  expect(t.resume(300)).toBe(true);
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
  // Even the pre-loss command cannot take over immediately after a long absence.
  t.sample({ roll: 1, pitch: -1 }, 60630);
  expect(t.poll(60630).gain).toBe(0);
  for (let ms = 60660; ms <= 60960; ms += 30) t.sample(neutral, ms);
  expect(t.poll(60960)).toMatchObject({ state: 'ENGAGED', pitch: 0, roll: 0 });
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

it('T34 a fresh matching pose returning at 250 ms can complete brief regrip confirmation', () => {
  const t = engaged();
  t.poll(790);
  for (const ms of [850, 900, 950]) t.sample({ roll: 1, pitch: -1 }, ms);
  const result = t.poll(951);
  expect(result.state).toBe('ENGAGED');
  expect(result.roll).toBeGreaterThan(0);
  expect(result.roll).toBeLessThanOrEqual(0.2);
});

it('T36 a manual pause while the hand is absent still requires explicit start', () => {
  const t = engaged();
  for (let ms = 630; ms <= 1200; ms += 30) t.sample(null, ms);
  expect(t.poll(1200).state).toBe('WAITING_FOR_HAND');
  t.paused();
  for (let ms = 1600; ms < 2000; ms += 25) t.sample({ roll: 0.3, pitch: 0 }, ms);
  expect(t.resume(2000)).toBe(false);
  for (let ms = 2000; ms <= 2300; ms += 25) t.sample(neutral, ms);
  expect(t.active).toBe(false);
  expect(t.resume(2300)).toBe(true);
  t.paused();
  expect(t.resume(2300)).toBe(false);
});

it('T36 waits for fresh neutral tilt at any height and samples the pitch reference only on start', () => {
  let captures = 0;
  const tracking = new FlightTracking(() => { captures++; });
  for (let ms = 0; ms <= 300; ms += 30) tracking.sample({ roll: 0, pitch: 1 }, ms);
  expect(tracking.ready(300)).toBe(true);
  expect(tracking.ready(500)).toBe(false);
  expect(captures).toBe(0);
  expect(tracking.resume(300)).toBe(true);
  expect(captures).toBe(1);
  expect(tracking.poll(300)).toMatchObject({ roll: 0, pitch: 0 });
  for (let ms = 330; ms <= 900; ms += 30) tracking.sample({ roll: 0, pitch: 0.6 }, ms);
  expect(captures).toBe(1);
  expect(tracking.poll(900).pitch).toBeGreaterThan(0.4);
});

it('preserves pitch on a matching brief regrip and captures a new height on neutral-angle reacquisition', () => {
  let references = 0;
  const tracking = new FlightTracking(() => { references++; });
  for (let t = 0; t <= 300; t += 25) tracking.sample(neutral, t);
  expect(tracking.resume(300)).toBe(true);
  for (let t = 325; t <= 650; t += 25) tracking.sample({ roll: 0.4, pitch: 0.5 }, t);
  tracking.sample(null, 675);
  for (let t = 700; t <= 850; t += 25) tracking.sample({ roll: 0.4, pitch: 0.5 }, t);
  expect(references).toBe(1);
  expect(tracking.poll(850).state).toBe('ENGAGED');
  tracking.sample(null, 875);
  for (let t = 900; t <= 1200; t += 25) tracking.sample({ roll: 0, pitch: -1 }, t);
  expect(references).toBe(2);
  expect(tracking.poll(1200)).toMatchObject({ state: 'ENGAGED', pitch: 0 });
});
