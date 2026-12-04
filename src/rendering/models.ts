import {
  BoxGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  SphereGeometry,
  Vector3,
  type Material,
} from 'three';
import { GF01, hash, WORLD } from '../world/terrain';
import { TRAINER } from '../simulation/trainer';
import type { AircraftState } from '../simulation/flight';

const mat = (color: number) => new MeshLambertMaterial({ color, flatShading: true });
const solid = (color: number) => new MeshBasicMaterial({ color });
function box(group: Group, m: Material, x: number, y: number, z: number, w: number, h: number, l: number) {
  const mesh = new Mesh(new BoxGeometry(w, h, l), m);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}
function oval(group: Group, m: Material, x: number, y: number, z: number, w: number, h: number, l: number) {
  const mesh = new Mesh(new SphereGeometry(1, 12, 8), m);
  mesh.scale.set(w, h, l);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}
function rod(
  group: Group,
  m: Material,
  from: [number, number, number],
  to: [number, number, number],
  radius: number,
) {
  const [x, y, z] = from,
    [u, v, w] = to;
  const mesh = new Mesh(new CylinderGeometry(radius, radius, Math.hypot(u - x, v - y, w - z), 8), m);
  mesh.position.set((u + x) / 2, (v + y) / 2, (w + z) / 2);
  const direction = mesh.position
    .clone()
    .set(u - x, v - y, w - z)
    .normalize();
  mesh.quaternion.setFromUnitVectors(direction.clone().set(0, 1, 0), direction);
  group.add(mesh);
  return mesh;
}
export function aircraftModel() {
  const root = new Group(),
    body = new Group(),
    cockpit = new Group();
  root.add(body, cockpit);
  const cream = mat(0xf3ede0),
    navy = mat(0x234c57),
    gold = mat(0xd78c39),
    dark = mat(0x293435),
    glass = mat(0x527780);
  oval(body, cream, 0, -0.02, 0.08, 0.76, 0.7, 2.4);
  oval(body, navy, 0, 0.09, 1.75, 0.38, 0.33, 2.18);
  oval(body, glass, 0, 0.45, -0.38, 0.65, 0.51, 0.91);
  box(body, cream, 0, 0.92, 0, TRAINER.span, 0.15, 1.42);
  box(body, cream, 0, 0.28, 3.1, 3.4, 0.1, 0.78);
  box(body, navy, 0, 0.81, 3.29, 0.13, 1.2, 0.84).rotation.x = 0.25;
  const rudder = box(body, gold, 0, 0.77, 3.78, 0.11, 1.0, 0.42);
  const elevator = box(body, navy, 0, 0.29, 3.57, 3.3, 0.09, 0.38);
  const ailerons: Mesh[] = [];
  for (const sign of [-1, 1]) {
    box(body, gold, sign * 5.18, 0.925, 0, 0.5, 0.156, 1.41);
    box(body, navy, sign * 4.7, 0.925, 0, 0.12, 0.156, 1.41);
    ailerons.push(box(body, navy, sign * 3.8, 0.91, 0.79, 2.8, 0.085, 0.31));
    rod(body, cream, [sign * 0.51, -0.32, 0.2], [sign * 3.85, 0.84, -0.15], 0.05);
  }
  for (const [surface, chord] of [
    [rudder, 0.42],
    [elevator, 0.38],
    [ailerons[0]!, 0.31],
    [ailerons[1]!, 0.31],
  ] as const) {
    surface.geometry.translate(0, 0, chord / 2);
    surface.position.z -= chord / 2;
  }
  for (const p of TRAINER.gear) {
    rod(body, navy, [p.x * 0.4, -0.29, p.z], [p.x, p.y + 0.26, p.z], 0.055);
    const wheel = new Mesh(new CylinderGeometry(0.27, 0.27, 0.16, 14), dark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(p.x, p.y + 0.27, p.z);
    body.add(wheel);
  }
  const prop = new Group();
  body.add(prop);
  prop.position.set(0, 0.03, -2.24);
  oval(prop, dark, 0, 0, 0, 0.085, 1.1, 0.043);
  oval(prop, gold, 0, 0, -0.05, 0.16, 0.16, 0.21);
  // Pilot sees the cowl and windscreen frame from the configured eye.
  oval(cockpit, navy, 0, -0.05, -1.72, 0.6, 0.44, 1.13);
  box(cockpit, dark, 0, 0.13, -0.87, 1.43, 0.33, 0.32);
  for (const side of [-1, 1])
    rod(cockpit, cream, [0.67 * side, 0.07, -0.91], [0.57 * side, 1.1, -0.65], 0.035);
  const yoke = new Group();
  cockpit.add(yoke);
  const yokeNeutralZ = -0.91;
  yoke.position.set(0, 0.46, yokeNeutralZ);
  rod(yoke, dark, [0, 0, -0.15], [0, 0, 0], 0.022);
  for (const side of [-1, 1]) {
    rod(yoke, navy, [0, 0, 0], [side * 0.14, -0.018, 0.018], 0.022);
    rod(yoke, dark, [side * 0.14, -0.018, 0.018], [side * 0.16, 0.073, 0.03], 0.026);
    oval(yoke, gold, side * 0.16, 0.073, 0.03, 0.025, 0.014, 0.025);
  }

  const leather = mat(0xb9774e), knuckles = mat(0xc88a61), sleeve = mat(0x39585b);
  const up = new Vector3(0, 1, 0), wrist = new Vector3(), direction = new Vector3();
  const forearms = [-1, 1].map(side => {
    const hand = new Group();
    hand.name = side < 0 ? 'pilot-left-hand' : 'pilot-right-hand';
    hand.position.set(side * 0.16, 0.038, 0.035);
    yoke.add(hand);
    // The back of each glove faces the pilot. Fingers curl around the grip and the thumb crosses inward.
    oval(hand, leather, side * 0.012, 0, 0.025, 0.036, 0.052, 0.026);
    for (let i = 0; i < 4; i++) {
      const finger = oval(hand, knuckles, side * 0.029, 0.030 - i * 0.017, 0.002, 0.018, 0.010, 0.027 - i * 0.002);
      finger.rotation.y = side * 0.38;
    }
    oval(hand, knuckles, -side * 0.019, 0.024, 0.018, 0.016, 0.028, 0.020).rotation.z = -side * 0.65;
    const elbow = new Vector3(side * 0.27, 0.22, -0.44);
    const mesh = new Mesh(new CylinderGeometry(0.024, 0.048, 1, 10), sleeve);
    cockpit.add(mesh);
    return { mesh, elbow, cuff: hand.position.clone().add(new Vector3(side * 0.018, -0.031, 0.036)) };
  });
  return {
    yoke,
    root,
    body,
    cockpit,
    animate(s: AircraftState, elapsed: number, ai = false) {
      yoke.rotation.z = -(s.applied.roll + (ai ? s.applied.steering : 0)) * 1.05;
      yoke.position.z = yokeNeutralZ + s.applied.pitch * 0.07;
      for (const { mesh, elbow, cuff } of forearms) {
        wrist.copy(cuff).applyQuaternion(yoke.quaternion).add(yoke.position);
        direction.subVectors(wrist, elbow);
        mesh.scale.y = direction.length();
        mesh.position.addVectors(wrist, elbow).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(up, direction.normalize());
      }
      prop.rotation.z = (prop.rotation.z + elapsed * s.rpmNormalized * 95) % (2 * Math.PI);
      elevator.rotation.x = -s.applied.pitch * 0.36;
      rudder.rotation.y = s.applied.yaw * 0.42;
      ailerons[0]!.rotation.x = s.applied.roll * 0.35;
      ailerons[1]!.rotation.x = -s.applied.roll * 0.35;
    },
  };
}
function instances(
  group: Group,
  geometry: BoxGeometry | DodecahedronGeometry | SphereGeometry,
  material: Material,
  placements: number[][],
) {
  const batch = new InstancedMesh(geometry, material, placements.length),
    item = new Object3D();
  placements.forEach(([x, y, z, sx, sy, sz], i) => {
    item.position.set(x!, y!, z!);
    item.scale.set(sx!, sy!, sz!);
    item.updateMatrix();
    batch.setMatrixAt(i, item.matrix);
  });
  group.add(batch);
  return batch;
}
export function airportModel(seed: number) {
  const group = new Group(),
    strip = GF01.runways[0];
  group.position.copy(strip.center);
  group.rotation.y = -strip.headingRad;
  const white = solid(0xf3ebcb),
    pavement = mat(0x40474a),
    light = solid(0xffebac),
    sheet = mat(0xd5c8a5),
    slate = mat(0x455a5c);
  // Local -Z is along runway 09. Every distance below is relative to its definition.
  const halfL = strip.lengthM / 2,
    halfW = strip.widthM / 2;
  box(group, pavement, 0, 0.015, 0, strip.widthM, 0.03, strip.lengthM);
  box(group, mat(0x98978a), -74, 0.005, 164, 114, 0.03, 215);
  const marks: number[][] = [],
    lights: number[][] = [];
  for (const side of [-1, 1]) {
    marks.push([side * (halfW - 0.8), 0.047, 0, 0.24, 0.025, strip.lengthM - 5]);
    for (let along = -halfL + 4; along < halfL; along += 40)
      lights.push([side * (halfW + 1.2), 0.27, along, 0.5, 0.48, 0.5]);
    for (const direction of [-1, 1])
      for (let j = 0; j < 4; j++)
        marks.push([side * (3 + j * 3.3), 0.052, direction * (halfL - 16), 1.6, 0.025, 20]);
  }
  for (let along = -halfL + 85; along <= halfL - 85; along += 38)
    marks.push([0, 0.05, along, 0.55, 0.025, 18]);
  // Original segmented numerals face the arriving pilot at each threshold.
  const segments = [
    [0, -3.5, 2.8, 0.75],
    [-1.4, -1.75, 0.68, 3.5],
    [1.4, -1.75, 0.68, 3.5],
    [0, 0, 2.8, 0.75],
    [-1.4, 1.75, 0.68, 3.5],
    [1.4, 1.75, 0.68, 3.5],
    [0, 3.5, 2.8, 0.75],
  ];
  const digits: Record<string, number[]> = {
    '0': [0, 1, 2, 4, 5, 6],
    '9': [0, 1, 2, 3, 5, 6],
    '2': [0, 2, 3, 4, 6],
    '7': [0, 2, 5],
  };
  for (const sign of [-1, 1])
    [...(sign === 1 ? '09' : '27')].forEach((num, i) => {
      for (const n of digits[num]!) {
        const [x, z, w, l] = segments[n]!;
        marks.push([sign * ((i - 0.5) * 5 + x!), 0.055, sign * (halfL - 43 + z!), w!, 0.027, l!]);
      }
    });
  instances(group, new BoxGeometry(1, 1, 1), white, marks);
  instances(group, new SphereGeometry(0.65, 6, 4), light, lights);
  for (let i = 0; i < 4; i++) {
    const z = 130 + i * 47;
    box(group, sheet, -119, 5, z, 33, 10, 32);
    box(group, slate, -119, 10.4, z, 35, 1.1, 34);
    box(group, slate, -102.45, 4.2, z, 0.18, 8.4, 22);
  }
  box(group, sheet, -88, 9, 58, 6, 18, 6);
  box(group, slate, -88, 19, 58, 10, 4, 10);
  box(group, white, -88, 21.5, 58, 11, 0.7, 11);
  rod(group, white, [-36, 0, -150], [-36, 8, -150], 0.14);
  for (let i = 0; i < 5; i++)
    box(
      group,
      i % 2 ? white : mat(0xc7653e),
      -36 + i * 0.65,
      8 - i * 0.18,
      -150,
      0.69,
      0.83 - i * 0.1,
      0.83 - i * 0.1,
    );
  const crowns: number[][] = [],
    trunks: number[][] = [];
  for (let i = 0; i < 650; i++) {
    const x = (hash(seed, i, 17) - 0.5) * 3700,
      z = (hash(seed, i, 29) - 0.5) * 3700;
    if (Math.abs(x) < 160 || (Math.abs(x) < 340 && Math.abs(z) < 400)) continue;
    const h = 4 + 7 * hash(seed, i, 38);
    crowns.push([x, h * 0.72, z, h * 0.44, h * 0.49, h * 0.45]);
    trunks.push([x, h / 4, z, 0.8, h / 2, 0.8]);
  }
  instances(group, new BoxGeometry(1, 1, 1), slate, trunks);
  instances(group, new DodecahedronGeometry(1, 0), mat(0x496a4b), crowns);
  return group;
}
export function cloudLayer(seed: number) {
  const group = new Group(),
    puffs: number[][] = [];
  for (let i = 0; i < 47; i++) {
    const x = (hash(seed, i, 90) - 0.5) * 52000,
      z = (hash(seed, i, 91) - 0.5) * 52000;
    const scale = 0.65 + hash(seed, i, 92) * 0.95;
    for (let j = 0; j < 9; j++) {
      const offset = (j - 4) * 145,
        crown = 1 - Math.abs(j - 4) / 5,
        radius = scale * (180 + 240 * hash(seed, i, j));
      puffs.push([
        x + offset * scale,
        WORLD.cloudAltitude + crown * radius * 0.48,
        z + 200 * (hash(seed, j, i) - 0.5),
        radius * (0.85 + crown * 0.35),
        radius * (0.34 + crown * 0.34),
        radius * 0.82,
      ]);
    }
  }
  const cloud = new MeshLambertMaterial({ color: 0xf1f3f1, emissive: 0xa4b1bd, emissiveIntensity: 0.75 });
  instances(group, new SphereGeometry(1, 12, 8), cloud, puffs);
  return group;
}
