import { it, expect } from 'vitest';
import { FlightPerformance } from '../../src/app/flightPerformance';
const resources = {
  chunks: 100,
  tiles: 20,
  geometries: 135,
  textures: 2,
  audioNodes: 11,
  workers: 1,
  tracks: 1,
  inFlight: 1,
};
it('T42 excludes warm-up and paused intervals, counts fresh samples once at physics application', () => {
  const meter = new FlightPerformance(0);
  meter.sample(true, 1000, true);
  meter.applied(1000, 1080);
  const state = { running: true, airborne: true, ai: true, tracking: true, debt: 0, dropped: 0, stale: 0 };
  for (let t = 30000; t < 32000; t += 20) {
    meter.frame(t, { ...state, steps: t === 30000 ? 0 : 1 }, resources);
    if (t % 40 === 0) meter.sample(true, t, true);
  }
  meter.sample(false, 31999, false);
  meter.applied(30700, 30800);
  meter.applied(30700, 30816);
  meter.pause();
  meter.frame(35000, { ...state, steps: 1, dropped: 3, stale: 2 }, resources);
  const r = meter.report();
  expect(r.medianFps).toBe(50);
  expect(r.onePercentLowFps).toBe(50);
  expect(r.activeSimS).toBe(1.98);
  expect(r.valid).toBe(50);
  expect(r.invalid).toBe(1);
  expect(r.freshHzMedian).toBeCloseTo(25.25, 1);
  expect(r.acquisitionToPhysicsMs).toEqual({ count: 1, p50: 100, p95: 100 });
  expect(r.resources.peak).toEqual(resources);
  expect(r.dropped).toBe(3);
  expect(r.stale).toBe(2);
});
