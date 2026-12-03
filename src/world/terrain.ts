import { finite, UP, vec, type Vec3 } from '../core/math';
import type { RunwayDefinition, SurfaceSample, WorldQuery } from './query';

export const WORLD = Object.freeze({
  seed: 47922,
  version: 1,
  layout: 'GF01-v1',
  extent: 128000,
  warningMargin: 3000,
  seaLevel: 0,
  cloudAltitude: 1500,
});
const center = vec(0, 50, 0);
const strip: RunwayDefinition = Object.freeze({
  id: 'GF01:09/27',
  center,
  headingRad: Math.PI / 2,
  lengthM: 1200,
  widthM: 35,
});
export const GF01 = Object.freeze({
  id: 'GF01',
  center,
  runways: [strip] as const,
  spawnAlong: -550,
  flatRadius: 2000,
});

function axes(r: RunwayDefinition) {
  return { east: Math.sin(r.headingRad), south: -Math.cos(r.headingRad) };
}
export function runwayCoords(r: RunwayDefinition, x: number, z: number) {
  const { east, south } = axes(r);
  const dx = x - r.center.x,
    dz = z - r.center.z;
  return { along: dx * east + dz * south, cross: -dx * south + dz * east };
}
export function runwayPoint(r: RunwayDefinition, along: number, cross: number): Vec3 {
  const { east, south } = axes(r);
  return vec(
    r.center.x + along * east - cross * south,
    r.center.y,
    r.center.z + along * south + cross * east,
  );
}
export function runwayCorners(r: RunwayDefinition) {
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([a, c]) => runwayPoint(r, (a! * r.lengthM) / 2, (c! * r.widthM) / 2));
}

export function mapProjection(
  centerX: number,
  centerZ: number,
  width: number,
  height: number,
  scale: number,
) {
  return {
    project: (x: number, z: number) => ({
      x: width / 2 + (x - centerX) * scale,
      y: height / 2 + (z - centerZ) * scale,
    }),
    unproject: (x: number, y: number) => ({
      x: centerX + (x - width / 2) / scale,
      z: centerZ + (y - height / 2) / scale,
    }),
  };
}

export function hash(seed: number, x: number, z: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function smooth(t: number) {
  return t * t * (3 - 2 * t);
}
function noise(seed: number, x: number, z: number, scale: number) {
  const gx = x / scale,
    gz = z / scale,
    i = Math.floor(gx),
    j = Math.floor(gz);
  const u = smooth(gx - i),
    v = smooth(gz - j);
  const a = hash(seed, i, j) * (1 - u) + hash(seed, i + 1, j) * u;
  const b = hash(seed, i, j + 1) * (1 - u) + hash(seed, i + 1, j + 1) * u;
  return a + (b - a) * v;
}
export function terrainHeight(seed: number, x: number, z: number) {
  const flatDistance = Math.max(Math.abs(x), Math.abs(z)) - GF01.flatRadius;
  if (flatDistance <= 0) return center.y;
  const broad = noise(seed, x, z, 8100),
    hills = noise(seed + 1, x, z, 2100),
    detail = noise(seed + 2, x, z, 500);
  const mountain = Math.max(0, (broad - 0.46) * 2.4);
  const land = -175 + 320 * broad + 140 * hills + 2000 * mountain * mountain + 35 * detail;
  return center.y + (land - center.y) * smooth(Math.min(1, flatDistance / 2800));
}
export function terrainNormal(seed: number, x: number, z: number, heightM: number) {
  if (heightM <= WORLD.seaLevel || Math.max(Math.abs(x), Math.abs(z)) < GF01.flatRadius - 1) return UP;
  const nx = (terrainHeight(seed, x - 1, z) - terrainHeight(seed, x + 1, z)) / 2;
  const nz = (terrainHeight(seed, x, z - 1) - terrainHeight(seed, x, z + 1)) / 2;
  const n = Math.hypot(nx, 1, nz);
  return vec(nx / n, 1 / n, nz / n);
}

export function createWorld(seed: number = WORLD.seed): WorldQuery {
  if (!Number.isSafeInteger(seed)) throw new RangeError('Expected an integer world seed');
  function sampleSurface(east: number, south: number): SurfaceSample {
    const x = Math.max(-WORLD.extent, Math.min(WORLD.extent, finite(east)));
    const z = Math.max(-WORLD.extent, Math.min(WORLD.extent, finite(south)));
    if (Math.max(Math.abs(x), Math.abs(z)) <= GF01.flatRadius) {
      const { along, cross } = runwayCoords(strip, x, z);
      if (Math.abs(along) <= strip.lengthM / 2 + 1e-9 && Math.abs(cross) <= strip.widthM / 2 + 1e-9)
        return { heightM: center.y, normal: UP, kind: 'runway', airportId: GF01.id, runwayId: strip.id };
      return { heightM: center.y, normal: UP, kind: 'airportGround', airportId: GF01.id };
    }
    const heightM = terrainHeight(seed, x, z);
    if (heightM <= WORLD.seaLevel) return { heightM: WORLD.seaLevel, normal: UP, kind: 'water' };
    return { heightM, normal: terrainNormal(seed, x, z, heightM), kind: 'terrain' };
  }
  return Object.freeze({
    seed,
    sampleSurface,
    getAirport: (id: string) => (id === GF01.id ? GF01 : undefined),
  });
}
