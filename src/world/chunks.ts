import { WORLD } from './terrain';

export const PRESETS = {
  Low: { draw: 10000, nearSteps: 16, budget: 256 },
  Medium: { draw: 20000, nearSteps: 32, budget: 512 },
  High: { draw: 32000, nearSteps: 64, budget: 768 },
} as const;
export type Preset = (typeof PRESETS)[keyof typeof PRESETS];
export interface Tile {
  x: number;
  z: number;
  size: number;
  steps: number;
  key: string;
  distance: number;
}

// A snapped focus gives the streaming grid a half-kilometre dead band.
// Near and far leaves partition the same grid, including at the outer edge.
export function selectChunks(east: number, south: number, p: Preset): Tile[] {
  const x = Math.floor(east / 1000) * 1000 + 500,
    z = Math.floor(south / 1000) * 1000 + 500;
  const tiles: Tile[] = [];
  function visit(tx: number, tz: number, size: number) {
    if (tx < -WORLD.extent || tx >= WORLD.extent || tz < -WORLD.extent || tz >= WORLD.extent) return;
    const d = Math.hypot(Math.max(tx - x, x - tx - size, 0), Math.max(tz - z, z - tz - size, 0));
    if (d > p.draw) return;
    if (size > 1000 && d < size * 1.2) {
      const half = size / 2;
      for (const dx of [0, half]) for (const dz of [0, half]) visit(tx + dx, tz + dz, half);
    } else {
      const steps = size === 1000 ? p.nearSteps : Math.max(8, p.nearSteps / 2);
      tiles.push({ x: tx, z: tz, size, steps, key: [tx, tz, size].join('/'), distance: d });
    }
  }
  const root = 8000;
  for (let i = Math.floor((x - p.draw) / root); i <= Math.floor((x + p.draw) / root); i++)
    for (let j = Math.floor((z - p.draw) / root); j <= Math.floor((z + p.draw) / root); j++)
      visit(i * root, j * root, root);
  return tiles.sort((a, b) => a.distance - b.distance);
}
