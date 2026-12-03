import { expect, it } from 'vitest';
import { SimulationSession } from '../../src/app/session';
import { STEP_MS } from '../../src/app/clock';
import { NEUTRAL, type ControlFrame } from '../../src/core/controls';
import { vec } from '../../src/core/math';
import { AT_REST, FlightSimulation } from '../../src/simulation/flight';
import { createWorld } from '../../src/world/terrain';
import { referenceWorld } from '../../src/world/query';

const neutral: ControlFrame = { tick: 1, mode: 'keyboard', direction: NEUTRAL, brake: 0, throttle: 0, engineToggle: false };

it('T26 clears fractional debt, held channels and queued edges, preserves throttle and requires explicit resume', () => {
  const session = new SimulationSession(createWorld());
  session.resume();
  session.frame(0);
  session.input.enqueue({ type: 'setThrottle', value: 0.65 });
  session.frame(1.5 * STEP_MS);
  session.input.hold({ keyboardPitch: 1, keyboardRoll: 0, keyboardYaw: 0, brake: 1, throttleRate: 1 });
  session.input.enqueue({ type: 'toggleEngine' });
  session.pause('manual');
  session.pause('hidden');
  session.resume();
  expect(session.paused).toBe(true);
  const parked = session.current;
  session.frame(10_000);
  session.clearExternal('hidden');
  session.frame(12_000);
  expect(session.current).toBe(parked);
  expect(session.previous).toBe(parked);
  session.resume();
  session.frame(15_000);
  session.frame(15_000 + 0.75 * STEP_MS);
  expect(session.current).toBe(parked);
  session.frame(15_000 + STEP_MS);
  expect(session.current.state).toMatchObject({ tick: 2, throttle: 0.65, applied: NEUTRAL, appliedBrake: 0 });
  expect(session.events.drain()).toEqual([]);
  expect(session.droppedMs).toBe(0);
});

it('reset drops old events and transient input and keeps an active context-loss reason', () => {
  const session = new SimulationSession(createWorld());
  session.resume();
  session.input.enqueue({ type: 'toggleEngine' });
  session.frame(0);
  session.frame(STEP_MS);
  session.pause('context');
  session.reset();
  expect(session.hasReason('context')).toBe(true);
  expect(session.current.state.tick).toBe(0);
  expect(session.previous).toBe(session.current);
  expect(session.events.drain()).toEqual([]);
  session.clearExternal('context');
  expect(session.paused).toBe(true);
});

it('T37 preserves last finite state on bad controls, dt, sequence, reset or external heights', () => {
  let heightM = 50;
  const sim = new FlightSimulation({
    ...referenceWorld, sampleSurface: (x, z) => ({ ...referenceWorld.sampleSurface(x, z), heightM }),
  }, { ...AT_REST, position: vec(1, 120, -1) });
  const before = sim.snapshot();
  expect(before.readout.altitudeAglM).toBe(70);
  for (const dt of [0, 1 / 30, NaN, Infinity]) expect(() => sim.step(neutral, dt)).toThrow();
  expect(() => sim.step({ ...neutral, tick: 2 })).toThrow();
  expect(() => sim.step({ ...neutral, throttle: Infinity })).toThrow();
  expect(() => sim.step({ ...neutral, direction: { ...NEUTRAL, roll: NaN } })).toThrow();
  expect(() => sim.reset({ ...AT_REST, velocity: { x: NaN, y: 0, z: 0 } })).toThrow();
  heightM = NaN;
  expect(() => sim.step(neutral)).toThrow();
  expect(sim.snapshot()).toBe(before);
});

it('publishes deeply immutable snapshots detached from callers and previous ticks', () => {
  const position = { x: 1, y: 2, z: 3 };
  const direction = { ...NEUTRAL, pitch: 0.5 };
  const sim = new FlightSimulation(referenceWorld, { ...AT_REST, position, velocity: vec(60, 0, 0) });
  position.x = -40;
  const first = sim.snapshot();
  const next = sim.step({ ...neutral, direction, engineToggle: true });
  direction.pitch = 1;
  expect(next.state.position.x).toBeGreaterThan(1);
  expect(next.state.position.x).toBeLessThan(2);
  expect(first.state.position.x).toBe(1);
  expect(next.state.applied.pitch).toBe(0.5);
  for (const value of [next, next.state, next.state.position, next.state.velocity, next.state.attitude,
    next.state.angularVelocityBody, next.state.applied, next.readout, next.events, next.events[0]]) {
    expect(Object.isFrozen(value)).toBe(true);
  }
});

it('pauses the session on a math fault or very long gap without stepping through either', () => {
  const session = new SimulationSession(createWorld());
  session.resume();
  session.frame(0);
  session.frame(12_000);
  expect(session.hasReason('overload')).toBe(true);
  expect(session.droppedMs).toBe(12_000);
  session.resume();
  session.frame(NaN);
  expect(session.hasReason('fault')).toBe(true);
  expect(session.current.state.tick).toBe(0);
  session.resume();
  expect(session.paused).toBe(true);
});
