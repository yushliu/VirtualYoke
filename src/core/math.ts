export type Vec3 = Readonly<{ x: number; y: number; z: number }>;
export type Quat = Readonly<Vec3 & { w: number }>;

export function finite(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError('Expected a finite number');
  return value;
}

export function vec(x: number, y: number, z: number): Vec3 {
  return Object.freeze({ x: finite(x), y: finite(y), z: finite(z) });
}

export const ZERO = vec(0, 0, 0);
export const RIGHT = vec(1, 0, 0);
export const UP = vec(0, 1, 0);
export const NORTH = vec(0, 0, -1);

export function advance(position: Vec3, velocity: Vec3, dt: number): Vec3 {
  return vec(position.x + velocity.x * dt, position.y + velocity.y * dt, position.z + velocity.z * dt);
}

export function unitQuat(x: number, y: number, z: number, w: number): Quat {
  const norm = finite(Math.hypot(x, y, z, w));
  if (norm === 0) throw new RangeError('A zero quaternion has no orientation');
  return Object.freeze({ x: x / norm, y: y / norm, z: z / norm, w: w / norm });
}
export const IDENTITY = unitQuat(0, 0, 0, 1);

export function integrateBodyRate(q: Quat, rate: Vec3, dt: number): Quat {
  const speed = Math.hypot(rate.x, rate.y, rate.z);
  if (speed === 0) return q;
  const halfAngle = speed * dt / 2;
  const scale = Math.sin(halfAngle) / speed;
  const x = rate.x * scale, y = rate.y * scale, z = rate.z * scale, w = Math.cos(halfAngle);
  // Body rates compose on the right of the body-to-world quaternion.
  return unitQuat(
    q.w * x + q.x * w + q.y * z - q.z * y,
    q.w * y - q.x * z + q.y * w + q.z * x,
    q.w * z + q.x * y - q.y * x + q.z * w,
    q.w * w - q.x * x - q.y * y - q.z * z,
  );
}

export function rotate(q: Quat, v: Vec3): Vec3 {
  const x = 2 * (q.y * v.z - q.z * v.y);
  const y = 2 * (q.z * v.x - q.x * v.z);
  const z = 2 * (q.x * v.y - q.y * v.x);
  return vec(
    v.x + q.w * x + q.y * z - q.z * y,
    v.y + q.w * y + q.z * x - q.x * z,
    v.z + q.w * z + q.x * y - q.y * x,
  );
}

export function headingRad(forward: Vec3): number {
  const angle = Math.atan2(forward.x, -forward.z);
  return (angle + 2 * Math.PI) % (2 * Math.PI);
}
