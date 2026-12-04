import { it, expect } from 'vitest';
import { SimulationSession } from '../../src/app/session';
import { yokeDirection } from '../../src/input/yokeDirection';
import { createWorld } from '../../src/world/terrain';
import { STEP_MS } from '../../src/app/clock';

it('T32–T33 routes AI on wheels, through liftoff, airborne turn and touchdown with physical power/brake', () => {
  const sim = new SimulationSession(createWorld());
  sim.resume();
  sim.frame(0);
  sim.input.enqueue({ type: 'setThrottle', value: 1 });
  sim.input.enqueue({ type: 'toggleEngine' });
  let i = 0,
    roll = 0,
    pitch = 0;
  const frame = () => sim.frame(++i * STEP_MS, (s) => yokeDirection(s, pitch, roll, 1));
  for (const code of ['KeyW', 'KeyA', 'KeyQ']) sim.input.key(code, true);
  frame();
  expect(sim.current.state).toMatchObject({
    engine: 'starting',
    throttle: 1,
    applied: { pitch: 0, roll: 0, yaw: 0, steering: 0 },
  });
  sim.input.key('KeyB', true);
  frame();
  expect(sim.current.state.appliedBrake).toBe(1);
  sim.input.key('KeyB', false);
  while (sim.current.readout.airspeedMps < 28.6 && i < 2000) frame();
  roll = 0.04;
  frame();
  expect(sim.current.state.applied).toMatchObject({ roll: 0, steering: 0.04 });
  expect(sim.current.state.applied.yaw).toBeCloseTo(0.018);
  roll = 0;
  pitch = 1;
  while (sim.current.state.onGround && i < 2200) frame();
  expect(sim.current.state.onGround).toBe(false);
  const blends: number[] = [];
  roll = 0.12;
  for (let n = 0; n < 18; n++) {
    blends.push(sim.current.state.airBlend);
    frame();
  }
  expect(blends[0]).toBeGreaterThan(0);
  expect(blends.at(-1)).toBe(1);
  expect(Math.max(...blends.slice(1).map((v, j) => v - blends[j]!))).toBeLessThan(0.09);
  expect(sim.current.state.applied.roll).toBe(0.12);
  expect(sim.current.state.applied.steering).toBe(0);
  expect(sim.current.readout.rollRad).toBeGreaterThan(0);
  expect(sim.current.state.applied.yaw).toBe(yokeDirection(sim.previous, pitch, roll, 1).yaw);
  const airborne = sim.current;
  for (const lateral of [-3, -2, -1, 1, 2, 3]) {
    for (const vertical of [-2, -1, 1, 2]) {
      const command = yokeDirection(airborne, vertical / 2, lateral / 3, 1);
      expect(command).toMatchObject({ roll: lateral / 3, pitch: vertical / 2 });
      expect(Math.abs(command.steering)).toBe(0);
    }
  }
  for (const sign of [-1, 1]) {
    const sample = {
      ...sim.current,
      readout: { ...sim.current.readout, rollRad: sign * 0.25, turnRateRadS: 0, sideslipRad: 0 },
    };
    expect(Math.sign(yokeDirection(sample, 0, 0, 1).yaw)).toBe(sign);
  }
  roll = 0;
  pitch = 0;
  sim.input.enqueue({ type: 'setThrottle', value: 0 });
  while (!sim.current.state.onGround && !sim.current.state.crashed && i < 4000) frame();
  expect(sim.current.state.crashed).toBe(false);
  expect(sim.current.state.onGround).toBe(true);
  sim.input.key('KeyB', true);
  for (let n = 0; n < 900; n++) frame();
  expect(sim.current.state).toMatchObject({ airBlend: 0, contact: 'parked', throttle: 0 });
});
