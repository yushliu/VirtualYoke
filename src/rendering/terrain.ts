import { BufferGeometry, Float32BufferAttribute, Mesh, MeshLambertMaterial, Color, Group } from 'three';
import { selectChunks, PRESETS, type Tile } from '../world/chunks';
import { hash, terrainHeight, terrainNormal, WORLD } from '../world/terrain';

export type Quality = keyof typeof PRESETS;
export function tileGeometry(seed: number, tile: Tile) {
  const { x, z, size, steps } = tile,
    positions: number[] = [],
    colors: number[] = [],
    normals: number[] = [],
    indices: number[] = [];
  const shade = new Color();
  function vertex(i: number, j: number, skirt = false) {
    const dx = (i * size) / steps,
      dz = (j * size) / steps,
      east = x + dx,
      south = z + dz;
    const h = terrainHeight(seed, east, south),
      field = hash(seed, Math.floor(east / 290), Math.floor(south / 190));
    const shadeValue = 0.9 + 0.12 * field;
    shade.setHex(
      h <= 0
        ? 0x52969d
        : h < 7
          ? 0xb8b280
          : h < 240
            ? 0x91a569
            : h < 800
              ? 0x789069
              : h < 1500
                ? 0x899385
                : 0xb4b5aa,
    );
    shade.multiplyScalar(shadeValue);
    positions.push(dx, Math.max(h, WORLD.seaLevel) - (skirt ? Math.max(32, size / 30) : 0), dz);
    colors.push(shade.r, shade.g, shade.b);
    const normal = terrainNormal(seed, east, south, h);
    normals.push(normal.x, normal.y, normal.z);
    return positions.length / 3 - 1;
  }
  const row = steps + 1;
  for (let j = 0; j <= steps; j++) for (let i = 0; i <= steps; i++) vertex(i, j);
  for (let j = 0; j < steps; j++)
    for (let i = 0; i < steps; i++) {
      const a = j * row + i;
      indices.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  for (const edge of [
    [0, 0, 0, 1],
    [0, steps, 1, 0],
    [steps, steps, 0, -1],
    [steps, 0, -1, 0],
  ] as const) {
    const [x0, z0, di, dj] = edge;
    let prev = vertex(x0, z0, true);
    for (let n = 1; n <= steps; n++) {
      const i = x0 + n * di,
        j = z0 + n * dj,
        k = j * row + i,
        low = vertex(i, j, true),
        last = k - di - dj * row;
      indices.push(last, prev, k, k, prev, low);
      prev = low;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  return geometry;
}
export class TerrainView extends Group {
  private material = new MeshLambertMaterial({ vertexColors: true });
  private tiles = new Map<string, { mesh: Mesh<BufferGeometry>; steps: number }>();
  private queue: Tile[] = [];
  private focusX = Infinity;
  private focusZ = Infinity;
  quality: Quality = 'Medium';
  constructor(private readonly seed: number) {
    super();
  }
  reset() {
    for (const { mesh } of this.tiles.values()) {
      this.remove(mesh);
      mesh.geometry.dispose();
    }
    this.tiles.clear();
    this.queue = [];
    this.focusX = Infinity;
  }
  setQuality(q: Quality) {
    if (q !== this.quality) {
      this.quality = q;
      this.focusX = Infinity;
    }
  }
  update(x: number, z: number) {
    if (Math.abs(x - this.focusX) > 650 || Math.abs(z - this.focusZ) > 650) {
      this.focusX = Math.floor(x / 1000) * 1000 + 500;
      this.focusZ = Math.floor(z / 1000) * 1000 + 500;
      const wanted = selectChunks(x, z, PRESETS[this.quality]);
      const keep = new Set(wanted.map((t) => t.key));
      for (const [key, { mesh }] of this.tiles)
        if (!keep.has(key)) {
          this.remove(mesh);
          mesh.geometry.dispose();
          this.tiles.delete(key);
        }
      this.queue = wanted.filter((t) => this.tiles.get(t.key)?.steps !== t.steps);
    }
    // The queue belongs to the current focus and preset. A changed request replaces it atomically.
    for (let n = 0; n < 3; n++) {
      const tile = this.queue.shift();
      if (!tile) break;
      const geometry = tileGeometry(this.seed, tile);
      const existing = this.tiles.get(tile.key);
      if (existing) {
        // Keep the old resolution visible until its replacement is ready.
        existing.mesh.geometry.dispose();
        existing.mesh.geometry = geometry;
        existing.steps = tile.steps;
      } else {
        const mesh = new Mesh(geometry, this.material);
        mesh.position.set(tile.x, 0, tile.z);
        this.add(mesh);
        this.tiles.set(tile.key, { mesh, steps: tile.steps });
      }
    }
  }
  get pending() {
    return this.queue.length;
  }
  get stats() {
    let vertices = 0;
    for (const { mesh } of this.tiles.values()) vertices += mesh.geometry.getAttribute('position').count;
    return { meshes: this.tiles.size, vertices, queued: this.queue.length };
  }
  dispose() {
    this.reset();
    this.material.dispose();
  }
}
