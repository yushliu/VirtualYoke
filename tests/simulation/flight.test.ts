import { expect, it } from 'vitest';
import { createWorld, WORLD } from '../../src/world/terrain';
import { NEUTRAL, type Direction } from '../../src/core/controls';
import { integrateBodyRate, vec, ZERO } from '../../src/core/math';
import { knots, radians } from '../../src/core/units';
import { FlightSimulation, spawnPose, type Pose, type SimEvent } from '../../src/simulation/flight';
import { forces, coefficients } from '../../src/simulation/aerodynamics';
import { TRAINER } from '../../src/simulation/trainer';
import { boundary, lowestPoint } from '../../src/simulation/contact';
import { SimulationSession } from '../../src/app/session';
const world = createWorld(),
  spawn = spawnPose(world);
function pilot(initial: Pose = spawn) {
  const sim = new FlightSimulation(world, initial),
    events: SimEvent[] = [];
  function step(direction: Partial<Direction> = {}, throttle = 0, brake = 0, toggle = false) {
    const next = sim.step({
      tick: sim.snapshot().state.tick + 1,
      mode: 'keyboard',
      direction: { ...NEUTRAL, ...direction },
      throttle,
      brake,
      engineToggle: toggle,
    });
    events.push(...next.events);
    return next;
  }
  return { sim, step, events };
}
function airborne(x: number, y: number, speed: number, sink: number, pitch = 0, z = 0): Pose {
  return {
    ...spawn,
    position: vec(x, y, z),
    velocity: vec(speed, sink, 0),
    attitude: integrateBodyRate(spawn.attitude, vec(radians(pitch), 0, 0), 1),
  };
}
it('T07/T11 forces are finite and signed, with a continuous lift change near the surface', () => {
  const p = airborne(0, 500, 37, 0, 5),
    high = forces(p, 50, 1),
    low = forces(p, 0, 1);
  expect(forces({ ...p, velocity: ZERO }, 0, 1).lift).toEqual(ZERO);
  expect(high.gravity.y).toBe(-9810);
  expect(high.thrust.x).toBeGreaterThan(0);
  expect(high.drag.x).toBeLessThan(0);
  expect(low.lift.y / high.lift.y).toBeCloseTo(1.15);
  expect(forces(p, TRAINER.span - 0.001, 1).lift.y).toBeCloseTo(high.lift.y, 3);
  expect(coefficients(radians(25)).cl).toBeLessThan(coefficients(TRAINER.critical).cl);
});
it('T09/T14 powered takeoff, rotation input released, touchdown and brake to rest on 09', () => {
  const pilotRun = pilot(),
    { step, events } = pilotRun;
  let s = pilotRun.sim.snapshot(),
    liftX = 0,
    liftSpeed = 0,
    landing = false;
  for (let i = 0; i < 4800; i++) {
    const rotating = !liftX && s.readout.airspeedMps >= 28;
    if (liftX && s.state.position.x > liftX + 55) landing = true;
    s = step({ pitch: rotating ? 1 : 0 }, landing ? 0 : 1, landing && s.state.onGround ? 1 : 0, i === 0);
    if (s.events.some((e) => e.type === 'Liftoff') && !liftX) {
      liftX = s.state.position.x;
      liftSpeed = knots(s.readout.airspeedMps);
    }
    if (s.state.crashed || (landing && s.state.contact === 'parked')) break;
  }
  console.info(
    'Departure and landing',
    JSON.stringify({
      distance: liftX - spawn.position.x,
      liftSpeed,
      stop: s.state.position,
      events: events.filter((e) => ['Liftoff', 'Touchdown', 'Crash'].includes(e.type)),
    }),
  );
  expect(liftX).toBeGreaterThan(-500);
  expect(liftX).toBeLessThan(600);
  expect(events.filter((e) => e.type === 'Liftoff')).toHaveLength(1);
  const impact = events.find((e) => e.type === 'Touchdown')?.impact;
  expect(impact?.runwayId).toBe('GF01:09/27');
  expect(impact!.velocity.y).toBeLessThan(0);
  expect(s.state.contact).toBe('parked');
  expect(s.state.position.x).toBeLessThan(600);
  for (let i = 0; i < 120; i++) s = step({}, 0, 1);
  expect(s.readout.groundSpeedMps).toBe(0);
});
it('T09/T13 parked elevator cannot lift, ground steering changes heading, brake cannot reverse speed', () => {
  for (const sign of [-1, 1]) {
    const { step, sim } = pilot();
    let s = sim.snapshot();
    for (let i = 0; i < 180; i++) s = step({ pitch: 1 }, 0, 1, i === 0);
    expect(s.state.position).toEqual(spawn.position);
    expect(s.state.stallWarning).toBe(false);
    for (let i = 0; i < 210; i++) s = step({ steering: sign }, 0.5);
    expect(sign * (s.readout.headingRad - Math.PI / 2)).toBeGreaterThan(0.02);
    const speed = s.readout.groundSpeedMps;
    for (let i = 0; i < 240; i++) s = step({}, 0, 1);
    expect(s.readout.groundSpeedMps).toBeLessThan(speed);
    expect(s.readout.groundSpeedMps).toBe(0);
  }
});
it('T10 banks turn the velocity and rudder yaws in the commanded direction', () => {
  for (const sign of [-1, 1]) {
    const { step, sim } = pilot(airborne(0, 400, 42, 0, 4));
    let s = sim.snapshot();
    for (let i = 0; i < 145; i++) s = step({ roll: i < 34 ? sign : 0 });
    expect(sign * s.state.velocity.z).toBeGreaterThan(1);
    expect(sign * s.readout.rollRad).toBeGreaterThan(0.15);
    expect(s.state.applied.roll).toBe(0);
    const yaw = pilot(airborne(0, 400, 42, 0, 4));
    for (let i = 0; i < 40; i++) s = yaw.step({ yaw: sign }, 0, 1);
    expect(sign * (s.readout.headingRad - Math.PI / 2)).toBeGreaterThan(0.02);
    expect(s.state.appliedBrake).toBe(0);
  }
});
it('T12 warning precedes an aerodynamic stall, reduced AoA and power permit recovery', () => {
  const { step, events } = pilot(airborne(0, 1000, 42, 0, 5));
  let warning = 0,
    entered = 0,
    recovered = 0,
    low = Infinity;
  for (let i = 0; i < 2400; i++) {
    const s = step({ pitch: entered ? (i - entered < 100 ? -0.8 : 0) : 1 }, entered ? 1 : 0, 0, i === 0);
    if (!warning && s.state.stallWarning) warning = i + 1;
    if (!entered && s.state.stalled) entered = i + 1;
    if (entered) low = Math.min(low, s.readout.verticalSpeedMps);
    if (s.events.some((e) => e.type === 'StallRecovered')) recovered = i + 1;
    if (recovered && low < 0) break;
  }
  console.info('Stall', JSON.stringify({ warning, entered, recovered, low }));
  expect(warning).toBeGreaterThan(0);
  expect(entered).toBeGreaterThan(warning);
  expect(recovered).toBeGreaterThan(entered);
  expect(events.some((e) => e.type === 'StallRecovered')).toBe(true);
  expect(low).toBeLessThan(0);
});
it('T16/T17/T18 approach go-around, airborne shutdown, glide and restart', () => {
  const { step, sim, events } = pilot(airborne(-950, 98, 36, -1.4, 3, 52));
  let s = sim.snapshot(),
    minY = 98;
  for (let i = 0; i < 1080; i++) {
    s = step({ pitch: i > 110 ? 0.13 : 0 }, 1, 0, i === 0);
    minY = Math.min(minY, s.state.position.y);
  }
  console.info(
    'Go-around',
    JSON.stringify({ minY, finalY: s.state.position.y, speed: knots(s.readout.airspeedMps) }),
  );
  expect(s.state.onGround).toBe(false);
  expect(s.state.position.y).toBeGreaterThan(minY + 10);
  for (let i = 0; i < 180; i++) s = step({}, 0, 0, i === 0);
  expect(s.state.engine).toBe('off');
  expect(s.state.rpmNormalized).toBe(0);
  for (let i = 0; i < 480; i++) s = step();
  expect(s.forces.thrust.x).toBe(0);
  expect(s.readout.verticalSpeedMps).toBeLessThan(0);
  expect(s.readout.airspeedMps).toBeGreaterThan(15);
  for (let i = 0; i < 240; i++) s = step({}, 1, 0, i === 0);
  expect(events.filter((e) => e.type === 'EngineStarted')).toHaveLength(2);
  expect(s.state.engine).toBe('running');
  expect(s.state.crashed).toBe(false);
});
it('T15 freezes hard, banked, water and terrain impacts; reset restores gear and neutral controls', () => {
  const offField = (water: boolean) => {
    for (let x = 5000; x < 120000; x += 1000)
      for (let z = 3000; z < 62000; z += 1000) {
        const surf = world.sampleSurface(x, z);
        if ((surf.kind === 'water') === water) return airborne(x, surf.heightM + 2, 30, -2, 2, z);
      }
    throw Error('surface missing');
  };
  const banked = airborne(-350, 53, 32, -2, 2);
  for (const [p, reason] of [
    [airborne(-250, 54, 32, -9), 'sink'],
    [{ ...banked, attitude: integrateBodyRate(banked.attitude, vec(0, 0, -radians(32)), 1) }, 'attitude'],
    [offField(false), 'terrain'],
    [offField(true), 'water'],
  ] as const) {
    const session = new SimulationSession(world, p);
    session.resume();
    let cause: string | undefined;
    for (let i = 0; i <= 90; i++) {
      session.frame((i * 1000) / 60);
      cause = session.events.drain().find((e) => e.type === 'Crash')?.impact?.reason ?? cause;
    }
    expect(reason === 'attitude' ? ['attitude', 'airframe'] : [reason]).toContain(cause);
    const end = session.current;
    session.resume();
    session.frame(9000);
    expect(session.current).toBe(end);
    session.reset();
    expect(session.current.state.position).toEqual(spawn.position);
    expect(session.current.state.crashed).toBe(false);
    expect(lowestPoint(world, session.current.state).clearance).toBeCloseTo(0);
  }
});
it('T06 oblique boundary approach bends inward without hitting the hard limit', () => {
  const p = { ...airborne(WORLD.extent - 3020, 6000, 58, -0.1, 3, 20000), velocity: vec(58, 0, 15) };
  const { sim, step, events } = pilot(p);
  let peak = -Infinity,
    s = sim.snapshot();
  for (let i = 0; i < 5000; i++) {
    s = step();
    peak = Math.max(peak, s.state.position.x);
    if (s.state.velocity.x < 0) break;
  }
  console.info('Boundary', JSON.stringify({ peak, eastVelocity: s.state.velocity.x }));
  expect(events.some((e) => e.type === 'BoundaryWarning')).toBe(true);
  expect(events.some((e) => e.type === 'BoundaryContact')).toBe(false);
  expect(peak).toBeLessThan(WORLD.extent);
  expect(s.state.velocity.x).toBeLessThan(0);
  expect(boundary(vec(-127999, 0, 0), vec(-80, 0, 0)).x).toBeGreaterThan(0);
});
