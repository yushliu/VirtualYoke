import { expect, it } from 'vitest';
import {
  createWorld,
  GF01,
  runwayCoords,
  runwayCorners,
  mapProjection,
  terrainHeight,
} from '../../src/world/terrain';
import { selectChunks, PRESETS } from '../../src/world/chunks';

it('T02/T05 deterministic absolute terrain, flat clearance, runway and north-up projection', () => {
  const a = createWorld(47922),
    b = createWorld(47922);
  const samples = [
    [0, 0],
    [3500, -7100],
    [-84000, 20500],
    [128000, -128000],
  ] as const;
  for (const [x, z] of samples) expect(a.sampleSurface(x, z)).toEqual(b.sampleSurface(x, z));
  expect(terrainHeight(47922, 6500, -9000)).not.toBe(terrainHeight(22, 6500, -9000));
  for (const x of [-2000, 0, 2000])
    for (const z of [-2000, 0, 2000]) expect(a.sampleSurface(x, z).heightM).toBe(50);
  const runway = GF01.runways[0];
  expect(a.sampleSurface(-550, 0).runwayId).toBe(runway.id);
  expect(a.sampleSurface(0, 18).kind).toBe('airportGround');
  const map = mapProjection(50, -4, 256, 128, 0.25);
  for (const point of runwayCorners(runway)) {
    const uv = runwayCoords(runway, point.x, point.z);
    expect(Math.abs(uv.along)).toBeCloseTo(600);
    expect(Math.abs(uv.cross)).toBeCloseTo(17.5);
    const px = map.project(point.x, point.z);
    expect(map.unproject(px.x, px.y).x).toBeCloseTo(point.x);
    expect(map.unproject(px.x, px.y).z).toBeCloseTo(point.z);
  }
  expect(map.project(50, -104).y).toBeLessThan(map.project(50, -4).y);
});

it('T02/T03 fixed world contains water, lowland and mountain surfaces across its full extent', () => {
  const world = createWorld(47922);
  let water = 0,
    lowland = 0,
    summit = 0;
  for (let x = -128000; x <= 128000; x += 2000)
    for (let z = -128000; z <= 128000; z += 2000) {
      const sample = world.sampleSurface(x, z);
      if (sample.kind === 'water') {
        water++;
        expect(sample.heightM).toBe(0);
      }
      if (sample.kind === 'terrain' && sample.heightM < 200) lowland++;
      summit = Math.max(summit, sample.heightM);
    }
  expect(water).toBeGreaterThan(0);
  expect(lowland).toBeGreaterThan(0);
  expect(summit).toBeGreaterThan(1500);
  console.info('World grid', JSON.stringify({ water, lowland, summit }));
});

it('T03/T04 covers the near field and remains within budget on a 64 km traverse at every preset', () => {
  for (const preset of Object.values(PRESETS)) {
    for (let x = -32000; x <= 32000; x += 1000) {
      const tiles = selectChunks(x, x / 3, preset);
      expect(tiles.length).toBeLessThanOrEqual(preset.budget);
      const under = tiles.find((t) => x >= t.x && x < t.x + t.size && x / 3 >= t.z && x / 3 < t.z + t.size);
      expect(under?.size).toBe(1000);
    }
  }
});
