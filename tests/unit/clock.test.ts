import { expect, it } from 'vitest';
import { FixedStepClock, MAX_STEPS_PER_FRAME, STEP_MS } from '../../src/app/clock';

it('accumulates fractions, bounds a long frame, reports both sources of dropped debt', () => {
  const clock = new FixedStepClock();
  let steps = 0;
  const step = () => { steps++; };
  expect(clock.frame(100, step).steps).toBe(0);
  expect(clock.frame(100 + STEP_MS / 2, step).alpha).toBeCloseTo(0.5);
  const long = clock.frame(600 + STEP_MS / 2, step);
  expect(steps).toBe(MAX_STEPS_PER_FRAME);
  expect(long.droppedMs).toBeCloseTo(500 - MAX_STEPS_PER_FRAME * STEP_MS);
  expect(long.alpha).toBeCloseTo(0.5);
});

it('pauses on sustained dropped time and starts with a new baseline', () => {
  const clock = new FixedStepClock();
  const step = () => {};
  clock.frame(0, step);
  expect(clock.frame(500, step).overloaded).toBe(false);
  expect(clock.frame(1000, step).overloaded).toBe(false);
  const stop = clock.frame(1500, step);
  expect(stop.overloaded).toBe(true);
  expect(stop.steps).toBe(0);
  expect(clock.frame(10_000, step).steps).toBe(0);
});

it('rejects non-finite and backwards clock readings', () => {
  const clock = new FixedStepClock();
  clock.frame(25, () => {});
  for (const bad of [NaN, Infinity, 24]) expect(() => clock.frame(bad, () => {})).toThrow();
});
