import { NORTH, RIGHT, UP, rotate, vec, ZERO, type Vec3 } from '../core/math';
import type { Pose } from './flight';
import { TRAINER as t } from './trainer';

export function dot(a: Vec3, b: Vec3) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}
export function scaled(v: Vec3, s: number) {
  return vec(v.x * s, v.y * s, v.z * s);
}
export function limit(x: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, x));
}

export function airflow(pose: Pose) {
  const forward = rotate(pose.attitude, NORTH),
    right = rotate(pose.attitude, RIGHT),
    up = rotate(pose.attitude, UP);
  const v = pose.velocity,
    speed = Math.hypot(v.x, v.y, v.z);
  const longitudinal = dot(v, forward),
    lateral = dot(v, right);
  const alpha = speed < 0.1 ? 0 : Math.atan2(-dot(v, up), Math.max(0.1, longitudinal));
  const beta = speed < 0.1 ? 0 : Math.atan2(lateral, Math.max(0.1, longitudinal));
  return { forward, right, up, speed, longitudinal, lateral, alpha, beta };
}
export function coefficients(alpha: number) {
  // Round the shoulder before the critical angle; after the peak CL decays continuously.
  const sign = Math.sign(alpha),
    abs = Math.abs(alpha),
    slope = t.slope;
  const atKnee = (t.clMax - sign * t.cl0) / slope - 0.04;
  const u = limit((abs - atKnee) / (t.critical - atKnee), 0, 1);
  let cl = t.cl0 + slope * alpha;
  if (abs > atKnee) {
    const atPeak = sign * t.clMax;
    const atStart = t.cl0 + sign * slope * atKnee;
    cl = atPeak + (atStart - atPeak) * (1 - u) * (1 - u);
    if (abs > t.critical) cl = atPeak / (1 + 3 * (abs - t.critical));
  }
  return { cl, cd: t.cd0 + t.induced * cl * cl + 0.9 * Math.sin(Math.max(0, abs - t.critical)) ** 2 };
}
export function forces(pose: Pose, agl: number, power: number) {
  const flow = airflow(pose),
    { right, forward, longitudinal, speed, alpha, lateral } = flow,
    v = pose.velocity;
  const qS = 0.5 * t.rho * speed * speed * t.area;
  const { cl, cd } = coefficients(alpha);
  const groundEffect = 1 + t.groundEffect * limit(1 - agl / t.span, 0, 1) ** 2;
  const cross = vec(
    right.y * v.z - right.z * v.y,
    right.z * v.x - right.x * v.z,
    right.x * v.y - right.y * v.x,
  );
  const norm = Math.hypot(cross.x, cross.y, cross.z);
  const lift =
    longitudinal > 0 && norm > 0
      ? scaled(cross, (qS * cl * groundEffect * limit(longitudinal / Math.max(speed, 0.1), 0, 1)) / norm)
      : ZERO;
  const drag = speed > 0 ? scaled(v, (-qS * cd) / speed) : ZERO;
  return {
    flow,
    lift,
    drag,
    thrust: scaled(forward, power * Math.min(t.staticThrust, t.power / Math.max(1, speed))),
    side: scaled(right, -0.85 * t.rho * t.area * Math.max(1, speed) * lateral),
    gravity: vec(0, -t.gravity * t.mass, 0),
    groundEffect,
  };
}
