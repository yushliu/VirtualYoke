import { it, expect } from 'vitest';
import { TerrainView, tileGeometry, type Quality } from '../../src/rendering/terrain';
import { PRESETS } from '../../src/world/chunks';
import { createWorld } from '../../src/world/terrain';

it('T03/T04 streams real mesh buffers over 64 km, changes preset, and disposes every evicted geometry on two resets', () => {
  const world = createWorld(),
    view = new TerrainView(world.seed);
  let created = 0,
    released = 0,
    peak = 0,
    maxVertices = 0;
  const seen = new WeakSet<object>();
  const presets: Quality[] = ['Low', 'Medium', 'High'];
  for (let km = 0; km <= 64; km += 2) {
    const preset = presets[Math.floor(km / 22)]!;
    view.setQuality(preset);
    do {
      view.update(km * 1000, km * 70);
      for (const mesh of view.children) {
        if (!('geometry' in mesh)) continue;
        const geometry = (mesh as import('three').Mesh).geometry;
        if (seen.has(geometry)) continue;
        seen.add(geometry);
        created++;
        geometry.addEventListener('dispose', () => released++);
      }
      peak = Math.max(peak, view.stats.meshes);
      maxVertices = Math.max(maxVertices, view.stats.vertices);
      expect(view.stats.meshes).toBeLessThanOrEqual(PRESETS[preset].budget);
    } while (view.pending);
    expect(created - released).toBe(view.stats.meshes);
    if (km === 24 || km === 64) {
      view.reset();
      expect(released).toBe(created);
      expect(view.children).toHaveLength(0);
    }
  }
  view.dispose();
  console.info('Terrain buffers', JSON.stringify({ created, released, peak, maxVertices }));
}, 30000);

it('T03 mesh vertices sample the collision surface independently of resolution and build order', () => {
  const world = createWorld();
  for (const steps of [8, 16, 32, 64]) {
    for (const [x, z] of [
      [-74000, 26000],
      [0, 0],
      [6000, -9000],
    ] as const) {
      const g = tileGeometry(world.seed, { x, z, size: 1000, steps, key: 'sample', distance: 0 }),
        p = g.getAttribute('position');
      for (let i = 0; i < (steps + 1) ** 2; i += steps / 2) {
        const collision = world.sampleSurface(x + p.getX(i), z + p.getZ(i));
        expect(p.getY(i)).toBeCloseTo(collision.heightM, 3);
        const normals = g.getAttribute('normal');
        expect(normals.getX(i)).toBeCloseTo(collision.normal.x, 5);
        expect(normals.getY(i)).toBeCloseTo(collision.normal.y, 5);
        expect(normals.getZ(i)).toBeCloseTo(collision.normal.z, 5);
      }
      g.dispose();
    }
  }
});
