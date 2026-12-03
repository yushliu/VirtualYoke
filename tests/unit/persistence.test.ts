import { expect, test } from 'vitest';
import { defaults, SaveRepository, SAVE_KEY, SETTINGS_KEY } from '../../src/storage/repository';
import { FlightSimulation } from '../../src/simulation/flight';
import { createWorld, WORLD } from '../../src/world/terrain';
import { NEUTRAL } from '../../src/core/controls';
import { vec } from '../../src/core/math';
import { SimulationSession } from '../../src/app/session';

function repository() {
  const data = new Map<string, string>();
  const repo = new SaveRepository(() => ({
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
  }));
  return { repo, data };
}
test('T24 parked and transitional engine saves round trip, restore paused and neutral', () => {
  const { repo } = repository(),
    world = createWorld(34),
    sim = new FlightSimulation(world);
  const parked = sim.snapshot().state;
  expect(repo.saveFlight(world.seed, parked, 'cockpit')).toBe(true);
  expect(repo.loadFlight()?.state).toEqual(parked);
  for (let i = 1; i <= 35; i++)
    sim.step({
      tick: i,
      engineToggle: i === 1,
      mode: 'keyboard',
      throttle: 0.41,
      brake: 1,
      direction: { ...NEUTRAL, roll: 0.4 },
    });
  const starting = sim.snapshot().state;
  repo.saveFlight(world.seed, starting, 'chase');
  const flight = repo.loadFlight()!,
    session = new SimulationSession(flight.world);
  session.restore(flight.state);
  expect(session.paused).toBe(true);
  expect(session.current.state).toEqual({ ...starting, applied: NEUTRAL, appliedBrake: 0 });
  expect(session.current.state.engine).toBe('starting');
  expect(flight.world.seed).toBe(34);
  expect(flight.camera).toBe('chase');
  session.frame(100000);
  expect(session.current.state.tick).toBe(35);
  repo.saveSettings({ ...defaults, quality: 'High', volume: 0.31, mute: true, follow: false, zoom: 2 });
  expect(repo.loadSettings()).toEqual({
    ...defaults,
    quality: 'High',
    volume: 0.31,
    mute: true,
    follow: false,
    zoom: 2,
  });
});

test('T25 validates envelope, pose, ground/water clearance and engine before any restore', () => {
  const { repo, data } = repository(),
    world = createWorld(),
    s = new FlightSimulation(world).snapshot().state;
  repo.saveFlight(world.seed, s, 'cockpit');
  const raw = data.get(SAVE_KEY)!;
  const envelope = JSON.parse(raw);
  expect(envelope.worldSeed).toBe(String(world.seed));
  expect(envelope.generatorVersion).toBe(String(WORLD.version));
  data.set(SAVE_KEY, JSON.stringify({ ...envelope, worldSeed: world.seed, generatorVersion: WORLD.version }));
  expect(repo.loadFlight()?.world.seed).toBe(world.seed);
  for (const corrupt of [
    '{',
    'null',
    JSON.stringify({ ...envelope, schemaVersion: 5 }),
    JSON.stringify({ ...envelope, generatorVersion: 7 }),
    JSON.stringify({ ...envelope, aircraftConfigId: 'other' }),
    JSON.stringify({ ...envelope, worldSeed: -1 }),
    ...[
      { attitude: { x: 0, y: 0, z: 0, w: 0.1 } },
      { position: vec(0, 28, 0) },
      { position: vec(0, 200, 0) },
      { position: vec(WORLD.extent + 1, 200, 0) },
      { velocity: vec(800, 0, 0) },
      { engine: 'broken' },
      { simTimeS: null },
      { engineElapsedS: 25 },
      { engine: 'off', rpmNormalized: 0.3 },
      { throttle: 2 },
    ].map((p) => JSON.stringify({ ...envelope, aircraft: { ...envelope.aircraft, ...p } })),
  ]) {
    data.set(SAVE_KEY, corrupt);
    expect(() => repo.loadFlight()).toThrow();
    expect(data.get(SAVE_KEY)).toBe(corrupt);
  }
  data.set(SAVE_KEY, raw);
  expect(repo.saveFlight(world.seed, { ...s, crashed: true }, 'chase')).toBe(false);
  expect(data.get(SAVE_KEY)).toBe(raw);
  data.set(SETTINGS_KEY, '{}');
  expect(() => repo.loadSettings()).toThrow();
  expect(repo.loadFlight()?.state.position).toEqual(s.position);
  const denied = new SaveRepository(() => {
    throw new Error('denied');
  });
  expect(() => denied.loadSettings()).toThrow('denied');
  const full = new SaveRepository(() => ({
    getItem: (k) => data.get(k) ?? null,
    setItem: () => {
      throw new Error('quota');
    },
  }));
  expect(() => full.saveFlight(world.seed, s, 'chase')).toThrow('quota');
  expect(data.get(SAVE_KEY)).toBe(raw);
});
