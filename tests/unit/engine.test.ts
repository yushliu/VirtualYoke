import { expect, it } from 'vitest';
import { advanceEngine, effectivePower, type EngineState } from '../../src/simulation/engine';
import { PhysicalInput } from '../../src/input/controls';

it('T17 measures a 90-tick crank and 48-tick shutdown; transition toggles are ignored', () => {
  let state: EngineState = { engine: 'off', engineElapsedS: 0, rpmNormalized: 0 };
  for (let tick = 1; tick <= 89; tick++) {
    state = advanceEngine(state, tick <= 2, 1);
    expect(state.engine).toBe('starting');
    expect(effectivePower(state)).toBe(0);
  }
  state = advanceEngine(state, false, 1);
  expect(state.engine).toBe('running');
  for (let i = 0; i < 90; i++) state = advanceEngine(state, false, 1);
  const before = effectivePower(state);
  state = advanceEngine(state, true, 1);
  expect(state.engine).toBe('stopping');
  expect(effectivePower(state)).toBeLessThan(before);
  for (let i = 1; i < 47; i++) state = advanceEngine(state, i === 1, 1);
  expect(state.engine).toBe('stopping');
  state = advanceEngine(state, false, 1);
  expect(state.engine).toBe('off');
  expect(effectivePower(state)).toBe(0);
});
it('T27 simultaneous opposite keys, rudder steering priority, spring centering and blur clearing', () => {
  const input = new PhysicalInput();
  input.key('KeyA', true);
  input.key('KeyE', true);
  for (let t = 1; t < 14; t++) input.next(t, 0);
  expect(input.next(14, 0).direction).toMatchObject({ roll: -1, yaw: 1, steering: 1 });
  input.key('KeyE', false);
  input.key('KeyD', true);
  input.key('KeyW', true);
  input.key('KeyS', true);
  const decay = input.next(15, 0).direction;
  expect(decay.roll).toBeLessThan(0);
  expect(decay.roll).toBeGreaterThan(-1);
  expect(decay.pitch).toBe(0);
  for (let i = 0; i < 16; i++) input.next(16 + i, 0);
  expect(input.next(32, 0).direction).toEqual({ pitch: 0, roll: 0, yaw: 0, steering: 0 });
  input.key('KeyB', true);
  input.clearTransient();
  expect(input.next(33, 0).brake).toBe(0);
});
