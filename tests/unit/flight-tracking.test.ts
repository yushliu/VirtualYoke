import { it, expect } from 'vitest';
import { FlightTracking } from '../../src/gesture/flightTracking';
const neutral = { roll: 0, pitch: 0 };
function engaged() {
  const t = new FlightTracking();
  for (let ms = 0; ms <= 300; ms += 30) t.sample(neutral, 2, ms);
  expect(t.resume(300)).toBe(true);
  for (let ms = 330; ms <= 600; ms += 30) t.sample({ roll: 1, pitch: -1 }, 2, ms);
  return t;
}
it('T34 loss holds 120 ms, fades by 350 ms and pauses at 500 ms even without new frames', () => {
  const t = engaged(),
    full = t.poll(600).roll;
  expect(full).toBeGreaterThan(0.8);
  t.sample(null, 0, 630);
  expect(t.poll(720).roll).toBe(full);
  expect(t.poll(835).roll).toBeCloseTo(full / 2);
  expect(t.poll(950)).toMatchObject({ roll: 0, pitch: 0, pause: false });
  expect(t.poll(1099).pause).toBe(false);
  expect(t.poll(1100).pause).toBe(true);
});
it('T35 adjustment requires one fresh hand and a physical action; repeats cannot extend the deadline', () => {
  const t = engaged();
  t.sample(null, 1, 630);
  t.physical(640);
  for (let ms = 660; ms < 3600; ms += 30) {
    t.sample(null, 1, ms);
    t.physical(ms);
    expect(t.poll(ms).pause).toBe(false);
  }
  expect(t.poll(3600)).toMatchObject({ pause: true, roll: 0, pitch: 0 });
  for (const count of [0, 2]) {
    const f = engaged();
    f.sample(null, 1, 630);
    f.physical(640);
    f.sample(null, count, 980);
    f.physical(985);
    expect(f.poll(1100).pause).toBe(true);
  }
  const silent = engaged();
  silent.sample(null, 1, 630);
  silent.physical(640);
  expect(silent.poll(1100).pause).toBe(true);
});
it('T35 permits the physical edge between camera frames and blends a plausible brief regrip', () => {
  const t = engaged();
  t.physical(612);
  t.sample(null, 1, 630);
  expect(t.poll(660).state).toBe('ADJUSTING');
  for (let ms = 660; ms <= 780; ms += 30) t.sample({ roll: 1, pitch: -1 }, 2, ms);
  const recovered = t.poll(780);
  expect(recovered.state).toBe('ENGAGED');
  expect(recovered.roll).toBeGreaterThan(0);
  expect(recovered.roll).toBeLessThanOrEqual(1);
});
it('T31/T34 distinguishes inference delivery latency from lost acquisition frames', () => {
  const t = engaged();
  expect(t.poll(725).state).toBe('GRACE');
  // Returned at 745 ms, acquired at 700 ms: 100 ms between two valid exposures.
  t.sample({ roll: 0.5, pitch: -0.2 }, 2, 700);
  expect(t.poll(745).state).toBe('ENGAGED');
  expect(t.poll(1200).pause).toBe(true);
});

it('T34 a fresh matching pose returning at 250 ms can finish confirmation before the 500 ms deadline', () => {
  const t = engaged();
  t.poll(790);
  for (const ms of [850, 900, 950]) t.sample({ roll: 1, pitch: -1 }, 2, ms);
  const result = t.poll(951);
  expect(result.state).toBe('ENGAGED');
  expect(result.roll).toBeGreaterThan(0);
  expect(result.roll).toBeLessThanOrEqual(0.2);
});

it('T35 neutral regrip recovers smoothly during an adjustment; T36 paused recovery needs explicit start', () => {
  const t = engaged();
  t.sample(null, 1, 630);
  t.physical(640);
  for (let ms = 660; ms <= 1200; ms += 30) t.sample(null, 1, ms);
  for (let ms = 1230; ms <= 1560; ms += 30) t.sample(neutral, 2, ms);
  expect(t.poll(1560)).toMatchObject({ state: 'ENGAGED', roll: 0, pitch: 0 });
  t.paused();
  for (let ms = 1600; ms < 2000; ms += 25) t.sample({ roll: 0.3, pitch: 0 }, 2, ms);
  expect(t.resume(2000)).toBe(false);
  for (let ms = 2000; ms <= 2300; ms += 25) t.sample(neutral, 2, ms);
  expect(t.active).toBe(false);
  expect(t.resume(2300)).toBe(true);
  t.paused();
  expect(t.resume(2300)).toBe(false);
});
