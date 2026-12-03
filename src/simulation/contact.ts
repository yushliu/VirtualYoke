import { advance, rotate, vec, type Vec3 } from '../core/math';
import type { WorldQuery } from '../world/query';
import { WORLD } from '../world/terrain';
import { TRAINER } from './trainer';
import type { Pose } from './flight';
import { limit } from './aerodynamics';

function probe(world: WorldQuery, pose: Pose, offset: Vec3) {
  const point = advance(pose.position, rotate(pose.attitude, offset), 1);
  const surface = world.sampleSurface(point.x, point.z);
  return { clearance: point.y - surface.heightM, point, surface };
}
export function lowestPoint(world: WorldQuery, pose: Pose, points = TRAINER.gear) {
  return points
    .map((offset) => probe(world, pose, offset))
    .reduce((a, b) => (a.clearance <= b.clearance ? a : b));
}
export function boundary(position: Vec3, velocity: Vec3) {
  function axis(p: number, v: number) {
    const near = limit((Math.abs(p) - WORLD.extent + WORLD.warningMargin) / WORLD.warningMargin, 0, 1);
    return -Math.sign(p) * near * near * Math.min(24, 10 + 0.26 * Math.max(0, Math.sign(p) * v));
  }
  return vec(axis(position.x, velocity.x), 0, axis(position.z, velocity.z));
}
export function edgeWarning(position: Vec3) {
  return Math.max(Math.abs(position.x), Math.abs(position.z)) >= WORLD.extent - WORLD.warningMargin;
}
