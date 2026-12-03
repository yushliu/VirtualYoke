import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { FixedStepClock } from '../../src/app/clock';
import { EventQueue } from '../../src/app/events';
import { SimulationSession } from '../../src/app/session';
import { IDENTITY, vec } from '../../src/core/math';
import { PhysicalInput } from '../../src/input/controls';
import { FlightSimulation, type StepResult, type SimEvent } from '../../src/simulation/flight';
import { createWorld } from '../../src/world/terrain';
import { referenceWorld } from '../../src/world/query';

function replay(renderHz: number) {
  const clock = new FixedStepClock();
  const input = new PhysicalInput();
  const queue = new EventQueue();
  const sim = new FlightSimulation(referenceWorld, {
    position: vec(5, 1200, -4), velocity: vec(12, 0.5, -8), attitude: IDENTITY, angularVelocityBody: vec(0.03, -0.08, -0.02),
  });
  const trace: StepResult[] = [];
  const events: SimEvent[] = [];
  let droppedMs = 0;
  for (let frame = 0; frame <= 10 * renderHz; frame++) {
    const timing = clock.frame(frame * 1000 / renderHz, () => {
      const previous = sim.snapshot().state;
      const tick = previous.tick + 1;
      if (tick === 2 || tick === 3 || tick === 311) input.enqueue({ type: 'toggleEngine' });
      if (tick === 260) input.enqueue({ type: 'setThrottle', value: 0.65 });
      input.hold({
        keyboardPitch: tick < 180 ? 0.25 : -0.1, keyboardRoll: tick % 100 < 50 ? 0.3 : -0.2,
        keyboardYaw: tick < 240 ? 0.1 : 0, brake: tick > 540 ? 1 : 0, throttleRate: tick < 80 ? 1 : 0,
      });
      const next = sim.step(input.next(tick, previous.throttle));
      trace.push(next);
      queue.append(next.events);
    });
    events.push(...queue.drain());
    droppedMs += timing.droppedMs;
  }
  return { trace, events, droppedMs };
}

it('T08 replays every snapshot and ordered edge identically at 30, 60 and 120 Hz for ten seconds', () => {
  const baseline = replay(60);
  for (const hz of [30, 60, 120]) {
    const run = hz === 60 ? baseline : replay(hz);
    expect(run).toEqual(baseline);
    expect(run.droppedMs).toBe(0);
    const final = run.trace.at(-1)!;
    expect(run.trace.length).toBe(600);
    expect(final.state.tick).toBe(600);
    expect(final.state.simTimeS).toBe(10);
    expect(final.state.position.y).toBeLessThan(1200);
    expect(final.state.crashed).toBe(false);
    const q = final.state.attitude;
    expect(Math.hypot(q.x, q.y, q.z, q.w)).toBeCloseTo(1, 14);
    expect(run.events.filter(e => e.type==='EngineToggleRequested').map(event => event.tick)).toEqual([2, 3, 311]);
    const digest = createHash('sha256').update(JSON.stringify(run)).digest('hex');
    console.info(hz + ' Hz | ticks=600 | debtMs=' + run.droppedMs + ' | sha256=' + digest);
  }
});

it('T08 keeps the browser session wiring deterministic when commands arrive between render frames', () => {
  const recordings = [30, 60, 120].map(hz => {
    const session = new SimulationSession(createWorld());
    const events: SimEvent[] = [];
    session.resume();
    for (let frame = 0; frame <= 2 * hz; frame++) {
      session.frame(1000 * frame / hz);
      events.push(...session.events.drain());
      if (frame === hz / 2 || frame === hz) session.input.enqueue({ type: 'toggleEngine' });
      if (frame === hz) session.input.enqueue({ type: 'setThrottle', value: 0.8 });
    }
    return { result: session.current, events, droppedMs: session.droppedMs };
  });
  const [slow, medium, fast] = recordings;
  expect(slow).toEqual(medium);
  expect(fast).toEqual(medium);
  expect(medium!.result.state).toMatchObject({ tick: 120, throttle: 0.8 });
  expect(medium!.events.filter(e => e.type==='EngineToggleRequested').map(event => event.tick)).toEqual([31, 61]);
  expect(medium!.droppedMs).toBe(0);
});
