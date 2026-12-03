import { unitQuat, vec, type Vec3 } from '../core/math';
import { NEUTRAL } from '../core/controls';
import { STEP_SECONDS } from '../core/units';
import type { AircraftState } from '../simulation/flight';
import { lowestPoint } from '../simulation/contact';
import { TRAINER } from '../simulation/trainer';
import { createWorld, WORLD } from '../world/terrain';
import type { Quality } from '../rendering/terrain';

export type CameraMode = 'cockpit' | 'chase';
export interface Settings {
  quality: Quality;
  volume: number;
  mute: boolean;
  preferredMode: 'keyboard' | 'ai';
  compactMap: boolean;
  follow: boolean;
  zoom: number;
  mapEast: number;
  mapSouth: number;
}
export const defaults: Settings = {
  quality: 'Medium',
  volume: 0.65,
  mute: false,
  preferredMode: 'ai',
  compactMap: true,
  follow: true,
  zoom: 5,
  mapEast: 0,
  mapSouth: 0,
};
export const SAVE_KEY = 'gestureflight.save.v1',
  SETTINGS_KEY = 'gestureflight.settings.v1';
type Store = Pick<Storage, 'getItem' | 'setItem'>;
const invalid = () => new Error('存档数据或版本不兼容。可开始新飞行。');
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  return value as Record<string, unknown>;
}
function number(v: unknown, min: number, max: number) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw invalid();
  return v;
}
function integer(v: unknown, min: number, max: number) {
  const n = number(v, min, max);
  if (!Number.isSafeInteger(n)) throw invalid();
  return n;
}
function choice<const T extends readonly string[]>(v: unknown, values: T): T[number] {
  if (typeof v !== 'string' || !values.includes(v)) throw invalid();
  return v;
}
function boolean(v: unknown) {
  if (typeof v !== 'boolean') throw invalid();
  return v;
}
function vector(value: unknown, bound: number): Vec3 {
  const v = object(value);
  return vec(number(v.x, -bound, bound), number(v.y, -bound, bound), number(v.z, -bound, bound));
}
function envelope(raw: string) {
  if (raw.length > 8192) throw invalid();
  const data = object(JSON.parse(raw));
  if (data.schemaVersion !== 1) throw invalid();
  return data;
}
function readFlight(raw: string) {
  const data = envelope(raw);
  if (
    (data.generatorVersion !== String(WORLD.version) && data.generatorVersion !== WORLD.version) ||
    data.airportLayoutId !== WORLD.layout ||
    data.aircraftConfigId !== TRAINER.id ||
    typeof data.savedAtIso !== 'string' ||
    !Number.isFinite(Date.parse(data.savedAtIso))
  )
    throw invalid();
  // Early local previews wrote numeric IDs. New envelopes use the V1 string representation.
  const seedValue =
    typeof data.worldSeed === 'string' && /^(0|[1-9]\d{0,9})$/.test(data.worldSeed)
      ? Number(data.worldSeed)
      : data.worldSeed;
  const seed = integer(seedValue, 0, 0xffffffff),
    world = createWorld(seed);
  const a = object(data.aircraft),
    tick = integer(a.tick, 0, Number.MAX_SAFE_INTEGER - 1);
  const simTimeS = number(a.simTimeS, 0, Number.MAX_SAFE_INTEGER);
  if (Math.abs(simTimeS - tick * STEP_SECONDS) > 1e-6) throw invalid();
  const p = object(a.position),
    position = vec(
      number(p.x, -WORLD.extent, WORLD.extent),
      number(p.y, 0, 1e7),
      number(p.z, -WORLD.extent, WORLD.extent),
    );
  const velocity = vector(a.velocity, 500),
    angularVelocityBody = vector(a.angularVelocityBody, 10);
  const q = object(a.attitude),
    xyz = vector(q, 1.001),
    w = number(q.w, -1.001, 1.001);
  if (
    Math.abs(Math.hypot(xyz.x, xyz.y, xyz.z, w) - 1) > 0.001 ||
    Math.hypot(velocity.x, velocity.y, velocity.z) > 500
  )
    throw invalid();
  const attitude = unitQuat(xyz.x, xyz.y, xyz.z, w),
    pose = { position, velocity, angularVelocityBody, attitude };
  const contact = choice(a.contact, ['parked', 'groundRoll', 'landingRoll', 'airborne']);
  const onGround = contact !== 'airborne',
    gear = lowestPoint(world, pose);
  const clearTicks = integer(a.clearTicks, 0, TRAINER.contactTicks);
  if (
    gear.clearance < -1e-5 ||
    lowestPoint(world, pose, TRAINER.strikePoints).clearance < -1e-5 ||
    (onGround &&
      ((gear.surface.kind !== 'runway' && gear.surface.kind !== 'airportGround') ||
        (clearTicks === 0 && gear.clearance > 1e-5) ||
        gear.clearance > 0.5)) ||
    (!onGround && gear.clearance <= 0) ||
    (onGround && velocity.y < -1e-7) ||
    (contact === 'parked' && Math.hypot(velocity.x, velocity.z) > 0.051)
  )
    throw invalid();
  const engine = choice(a.engine, ['off', 'starting', 'running', 'stopping']);
  const engineElapsedS = number(a.engineElapsedS, 0, simTimeS + 1e-6),
    rpmNormalized = number(a.rpmNormalized, 0, 1);
  if (
    (engine === 'starting' && engineElapsedS >= TRAINER.startS) ||
    (engine === 'stopping' && engineElapsedS >= TRAINER.stopS) ||
    (engine === 'off' && rpmNormalized !== 0)
  )
    throw invalid();
  const state: AircraftState = {
    ...pose,
    tick,
    simTimeS,
    contact,
    onGround,
    engine,
    engineElapsedS,
    rpmNormalized,
    throttle: number(a.throttle, 0, 1),
    airBlend: number(a.airBlend, 0, 1),
    clearTicks,
    recoveryS: number(a.recoveryS, 0, TRAINER.recoverTime),
    stalled: boolean(a.stalled),
    stallWarning: false,
    applied: NEUTRAL,
    appliedBrake: 0,
    crashed: false,
  };
  if (onGround && state.stalled) throw invalid();
  return { world, state, camera: choice(data.cameraMode, ['cockpit', 'chase']), savedAt: data.savedAtIso };
}
export class SaveRepository {
  constructor(private readonly storage: () => Store) {}
  loadFlight() {
    const raw = this.storage().getItem(SAVE_KEY);
    return raw === null ? undefined : readFlight(raw);
  }
  saveFlight(seed: number, s: AircraftState, camera: CameraMode) {
    if (s.crashed) return false;
    const aircraft = {
      position: s.position,
      velocity: s.velocity,
      attitude: s.attitude,
      angularVelocityBody: s.angularVelocityBody,
      tick: s.tick,
      simTimeS: s.simTimeS,
      contact: s.contact,
      engine: s.engine,
      engineElapsedS: s.engineElapsedS,
      rpmNormalized: s.rpmNormalized,
      throttle: s.throttle,
      clearTicks: s.clearTicks,
      airBlend: s.airBlend,
      recoveryS: s.recoveryS,
      stalled: s.stalled,
    };
    const raw = JSON.stringify({
      schemaVersion: 1,
      appVersion: '0.1.0',
      savedAtIso: new Date().toISOString(),
      generatorVersion: String(WORLD.version),
      airportLayoutId: WORLD.layout,
      worldSeed: String(seed),
      aircraftConfigId: TRAINER.id,
      aircraft,
      cameraMode: camera,
    });
    readFlight(raw);
    this.storage().setItem(SAVE_KEY, raw);
    return true;
  }
  loadSettings(): Settings {
    const raw = this.storage().getItem(SETTINGS_KEY);
    if (raw === null) return { ...defaults };
    const d = envelope(raw);
    return {
      quality: choice(d.quality, ['Low', 'Medium', 'High']),
      volume: number(d.volume, 0, 1),
      mute: boolean(d.mute),
      preferredMode: choice(d.preferredMode, ['ai', 'keyboard']),
      compactMap: boolean(d.compactMap),
      follow: boolean(d.follow),
      zoom: integer(d.zoom, 0, 9),
      mapEast: number(d.mapEast ?? 0, -WORLD.extent, WORLD.extent),
      mapSouth: number(d.mapSouth ?? 0, -WORLD.extent, WORLD.extent),
    };
  }
  saveSettings(s: Settings) {
    this.storage().setItem(SETTINGS_KEY, JSON.stringify({ ...s, schemaVersion: 1 }));
  }
}
