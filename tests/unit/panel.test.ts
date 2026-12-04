import { Vector3 } from 'three';
import { expect, test, vi } from 'vitest';
import { instrumentValues } from '../../src/instruments/panel';
import { FlightAudio, soundLevels } from '../../src/audio/sound';
import { FlightSimulation } from '../../src/simulation/flight';
import { createWorld } from '../../src/world/terrain';
import { radians } from '../../src/core/units';

import { aircraftModel } from '../../src/rendering/models';
import { mapScale, zoomAt } from '../../src/map/chart';
import { mapProjection, WORLD } from '../../src/world/terrain';

const snapshot = new FlightSimulation(createWorld()).snapshot();
test('T20 instrument scales use airspeed, MSL, signed rates and wrapped heading', () => {
  const d = instrumentValues({
    ...snapshot.readout,
    airspeedMps: 51.4444444,
    groundSpeedMps: 0,
    altitudeMslM: 376.1232,
    verticalSpeedMps: -20,
    headingRad: radians(-1),
    pitchRad: radians(6),
    rollRad: radians(-15),
    turnRateRadS: radians(3),
    sideslipRad: radians(4),
  });
  expect(d.speed).toBeCloseTo(100);
  expect(d.altitude).toBeCloseTo(1234);
  expect(d.heading).toBe(359);
  expect(d.vsi).toBe(-2000);
  expect(d.vertical).toBeLessThan(-2000);
  expect(d.turn).toBeCloseTo(1);
  expect(d.slip).toBeGreaterThan(0);
  expect(d.pitch).toBeCloseTo(6);
  expect(d.bank).toBeCloseTo(-15);
});

test('T19 applied roll turns the actual cockpit mesh and pulling draws it toward the pilot', () => {
  const model = aircraftModel(),
    neutralZ = model.yoke.position.z;
  model.animate({ ...snapshot.state, applied: { roll: 1, pitch: 1, steering: 0, yaw: 0 } }, 0);
  expect(model.yoke.rotation.z).toBeLessThan(0);
  expect(model.yoke.position.z).toBeGreaterThan(neutralZ);
  model.animate({ ...snapshot.state, applied: { roll: -1, pitch: -1, steering: 0, yaw: 0 } }, 0);
  expect(model.yoke.rotation.z).toBeGreaterThan(0);
  expect(model.yoke.position.z).toBeLessThan(neutralZ);
  model.animate(snapshot.state, 0);
  expect(model.yoke.position.z).toBe(neutralZ);
});
test('T19 the two cockpit hands stay on the moving grips even with no camera input', () => {
  const model = aircraftModel();
  const hands = ['pilot-left-hand', 'pilot-right-hand'].map(name => model.cockpit.getObjectByName(name)!);
  expect(hands.every(hand => hand.parent === model.yoke && hand.children.length > 0)).toBe(true);
  const positions = () => hands.map(hand => hand.getWorldPosition(new Vector3()));
  const [left, right] = positions();
  model.animate({ ...snapshot.state, applied: { roll: 0, steering: 0.5, pitch: 1, yaw: 0 } }, 0, true);
  const [turnedLeft, turnedRight] = positions();
  expect(turnedLeft!.y).toBeGreaterThan(left!.y);
  expect(turnedRight!.y).toBeLessThan(right!.y);
  expect(turnedLeft!.z).toBeGreaterThan(left!.z);
  expect(turnedRight!.z).toBeGreaterThan(right!.z);
  expect(turnedLeft!.distanceTo(turnedRight!)).toBeCloseTo(left!.distanceTo(right!));
});
test('T21 overview contains the full extent and zoom keeps cursor world coordinates fixed', () => {
  const w = 900,
    h = 400,
    x = 600,
    z = -1200;
  const overview = mapProjection(0, 0, w, h, mapScale(w, h, 0));
  expect(overview.project(0, -WORLD.extent).y).toBe(0);
  expect(overview.project(0, WORLD.extent).y).toBe(h);
  const a = mapScale(w, h, 6),
    b = mapScale(w, h, 7),
    cursor = { x: 721, y: 91 };
  const c = zoomAt(x, z, w, h, a, b, cursor.x, cursor.y);
  expect(mapProjection(c.x, c.z, w, h, b).unproject(cursor.x, cursor.y)).toEqual(
    mapProjection(x, z, w, h, a).unproject(cursor.x, cursor.y),
  );
});
test('T23 reuses oscillator and filtered-noise voices, ramps master on pause and closes graph', async () => {
  const ramps: number[][] = [],
    sources: { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[] = [];
  const param = () => {
    const values: number[] = [];
    ramps.push(values);
    return { value: 0, setTargetAtTime: (v: number) => values.push(v) };
  };
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
  const source = () => {
    const n = { ...node(), start: vi.fn(), stop: vi.fn() };
    sources.push(n);
    return n;
  };
  const close = vi.fn(),
    blocked = vi.fn();
  class FakeContext {
    currentTime = 0;
    state = 'running';
    sampleRate = 100;
    destination = node();
    close = close;
    createGain() {
      return { ...node(), gain: param() };
    }
    createBuffer() {
      return { getChannelData: () => new Float32Array(200) };
    }
    createOscillator() {
      return { ...source(), frequency: param() };
    }
    createBiquadFilter() {
      return { ...node(), frequency: param() };
    }
    createBufferSource() {
      return source();
    }
  }
  vi.stubGlobal('AudioContext', FakeContext);
  try {
    const audio = new FlightAudio(blocked);
    expect(sources).toHaveLength(0);
    await audio.enable();
    await audio.enable();
    expect(blocked).toHaveBeenCalledWith(false);
    audio.update(snapshot, false, 1, false);
    audio.update(snapshot, true, 1, false);
    expect(ramps[0]).toEqual([0.52, 0]);
    expect(sources).toHaveLength(3);
    audio.dispose();
    expect(close).toHaveBeenCalledTimes(1);
    for (const n of sources) {
      expect(n.start).toHaveBeenCalledTimes(1);
      expect(n.stop).toHaveBeenCalledTimes(1);
    }
  } finally {
    vi.unstubAllGlobals();
  }
});

test('T23 sound voices track phase, airspeed, contact, warning and master volume', () => {
  const state = snapshot.state,
    readout = { ...snapshot.readout, airspeedMps: 40, groundSpeedMps: 35 };
  const sounds = (s: Partial<typeof state>, paused = false, mute = false) =>
    soundLevels({ ...snapshot, state: { ...state, ...s }, readout }, paused, 0.65, mute);
  expect(sounds({}).engine).toBe(0);
  expect(sounds({ engine: 'starting' }).engine).toBeGreaterThan(0);
  expect(sounds({ engine: 'running', rpmNormalized: 1 }).frequency).toBeGreaterThan(
    sounds({ engine: 'running', rpmNormalized: 0.18 }).frequency,
  );
  expect(sounds({ engine: 'stopping', rpmNormalized: 0.2 }).engine).toBeGreaterThan(0);
  expect(sounds({}).rumble).toBeGreaterThan(0);
  expect(sounds({ onGround: false, stallWarning: true }).rumble).toBe(0);
  expect(sounds({ onGround: false, stallWarning: true }).buzzer).toBeGreaterThan(0);
  expect(sounds({ onGround: false }).wind).toBeGreaterThan(0);
  expect(sounds({}, true).master).toBe(0);
  expect(sounds({}, false, true).master).toBe(0);
});
