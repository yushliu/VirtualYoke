import {
  advance,
  finite,
  headingRad,
  IDENTITY,
  integrateBodyRate,
  unitQuat,
  vec,
  ZERO,
  type Quat,
  type Vec3,
} from '../core/math';
import { radians, STEP_SECONDS as dt, TICKS_PER_SECOND } from '../core/units';
import {
  clampControl,
  NEUTRAL,
  normalizedDirection,
  type ControlFrame,
  type Direction,
} from '../core/controls';
import type { SurfaceSample, WorldQuery } from '../world/query';
import { GF01, runwayPoint, WORLD } from '../world/terrain';
import { airflow, forces, limit, scaled } from './aerodynamics';
import { advanceEngine, effectivePower, type EngineState } from './engine';
import { boundary, edgeWarning, lowestPoint } from './contact';
import { TRAINER as t } from './trainer';

export interface Pose {
  readonly position: Vec3;
  readonly velocity: Vec3;
  readonly attitude: Quat;
  readonly angularVelocityBody: Vec3;
}
export const AT_REST: Pose = Object.freeze({
  position: ZERO,
  velocity: ZERO,
  attitude: IDENTITY,
  angularVelocityBody: ZERO,
});
export function spawnPose(world: WorldQuery): Pose {
  const runway = world.getAirport(GF01.id)?.runways[0];
  if (!runway) return { ...AT_REST, position: vec(0, world.sampleSurface(0, 0).heightM + t.gearDepth, 0) };
  const point = runwayPoint(runway, GF01.spawnAlong, 0);
  return {
    ...AT_REST,
    position: vec(point.x, point.y + t.gearDepth, point.z),
    attitude: integrateBodyRate(IDENTITY, vec(0, -runway.headingRad, 0), 1),
  };
}
type Contact = 'parked' | 'groundRoll' | 'airborne' | 'landingRoll';
export interface AircraftState extends Pose, Readonly<EngineState> {
  readonly tick: number;
  readonly simTimeS: number;
  readonly throttle: number;
  readonly applied: Direction;
  readonly appliedBrake: number;
  readonly contact: Contact;
  readonly onGround: boolean;
  readonly clearTicks: number;
  readonly airBlend: number;
  readonly stalled: boolean;
  readonly stallWarning: boolean;
  readonly recoveryS: number;
  readonly crashed: boolean;
}
export interface FlightReadout {
  headingRad: number;
  pitchRad: number;
  rollRad: number;
  groundSpeedMps: number;
  airspeedMps: number;
  verticalSpeedMps: number;
  altitudeMslM: number;
  altitudeAglM: number;
  aoaRad: number;
  sideslipRad: number;
  turnRateRadS: number;
}
export interface Impact {
  readonly position: Vec3;
  readonly velocity: Vec3;
  readonly attitude: Quat;
  readonly point: Vec3;
  readonly surface: SurfaceSample['kind'];
  readonly runwayId?: string;
  readonly headingRad: number;
  readonly pitchRad: number;
  readonly rollRad: number;
  readonly reason?: string;
}
type EventType =
  | 'EngineToggleRequested'
  | 'EngineStarted'
  | 'EngineStopped'
  | 'Liftoff'
  | 'Touchdown'
  | 'StallEntered'
  | 'StallRecovered'
  | 'Crash'
  | 'BoundaryWarning'
  | 'BoundaryContact';
export type SimEvent = Readonly<{ type: EventType; tick: number; id: string; impact?: Impact }>;
export interface ForceReadout {
  readonly lift: Vec3;
  readonly drag: Vec3;
  readonly thrust: Vec3;
  readonly side: Vec3;
  readonly gravity: Vec3;
  readonly ground: Vec3;
  readonly boundary: Vec3;
}
const noForces: ForceReadout = Object.freeze({
  lift: ZERO,
  drag: ZERO,
  thrust: ZERO,
  side: ZERO,
  gravity: ZERO,
  ground: ZERO,
  boundary: ZERO,
});
export interface StepResult {
  readonly forces: ForceReadout;
  readonly state: AircraftState;
  readonly readout: Readonly<FlightReadout>;
  readonly events: readonly SimEvent[];
}
function angles(flow: ReturnType<typeof airflow>) {
  return {
    headingRad: headingRad(flow.forward),
    pitchRad: Math.atan2(flow.forward.y, Math.hypot(flow.forward.x, flow.forward.z)),
    rollRad: Math.atan2(-flow.right.y, flow.up.y),
  };
}
function shrink(value: number, by: number) {
  return Math.sign(value) * Math.max(0, Math.abs(value) - by);
}
function rates(s: AircraftState, r: FlightReadout, d: Direction) {
  const speed = r.airspeedMps,
    air = s.airBlend,
    authority = limit((speed / 36) ** 2, 0, 1.4);
  const groundPitch = limit(d.pitch, 0, 1) * radians(14) * limit((speed - 16) / 12, 0, 1);
  const pitchGround = (groundPitch - r.pitchRad) * 2.8;
  const pitchAir =
    (t.trimAlpha + d.pitch * t.elevatorRange - r.aoaRad) * 2.45 * authority -
    (s.stalled ? 0.14 : 0) -
    0.12 * Math.max(0, 1 - authority);
  const rollGround = -r.rollRad * 4,
    rollAir = t.rollRate * d.roll * authority;
  const wheelAngle = (d.steering * t.steering) / (1 + (speed / 8) ** 2);
  const yawGround = (Math.tan(wheelAngle) * speed) / t.wheelbase;
  const yawAir = authority * (t.rudderRate * d.yaw + 1.9 * r.sideslipRad);
  const blend = (ground: number, sky: number) => ground * (1 - air) + sky * air;
  const response = 1 - Math.exp(-dt / 0.19),
    old = s.angularVelocityBody;
  const target = vec(
    limit(blend(pitchGround, pitchAir), -0.9, 0.9),
    -limit(blend(yawGround, yawAir), -0.85, 0.85),
    -blend(rollGround, rollAir),
  );
  return vec(
    old.x + (target.x - old.x) * response,
    old.y + (target.y - old.y) * response,
    old.z + (target.z - old.z) * response,
  );
}

export class FlightSimulation {
  private current: StepResult;
  constructor(
    private readonly world: WorldQuery,
    initial: Pose = spawnPose(world),
  ) {
    this.current = this.initialSnapshot(initial);
  }
  private initialSnapshot(initial: Pose): StepResult {
    const copy = (v: Vec3) => vec(v.x, v.y, v.z),
      q = initial.attitude;
    const pose = {
      position: copy(initial.position),
      velocity: copy(initial.velocity),
      attitude: unitQuat(q.x, q.y, q.z, q.w),
      angularVelocityBody: copy(initial.angularVelocityBody),
    };
    const onGround = lowestPoint(this.world, pose).clearance <= 1e-7;
    return this.result(
      {
        ...pose,
        tick: 0,
        simTimeS: 0,
        applied: NEUTRAL,
        appliedBrake: 0,
        throttle: 0,
        engine: 'off',
        engineElapsedS: 0,
        rpmNormalized: 0,
        onGround,
        contact: onGround ? 'parked' : 'airborne',
        clearTicks: 0,
        airBlend: onGround ? 0 : 1,
        stalled: false,
        stallWarning: false,
        recoveryS: 0,
        crashed: false,
      },
      [],
    );
  }
  private result(
    s: AircraftState,
    events: SimEvent[],
    lastHeading?: number,
    appliedForces = noForces,
  ): StepResult {
    const flow = airflow(s),
      a = angles(flow),
      dh = a.headingRad - (lastHeading ?? a.headingRad);
    const readout = Object.freeze({
      ...a,
      turnRateRadS: Math.atan2(Math.sin(dh), Math.cos(dh)) / dt,
      groundSpeedMps: Math.hypot(s.velocity.x, s.velocity.z),
      airspeedMps: finite(flow.speed),
      verticalSpeedMps: s.velocity.y,
      altitudeMslM: s.position.y,
      altitudeAglM: finite(s.position.y - this.world.sampleSurface(s.position.x, s.position.z).heightM),
      aoaRad: flow.alpha,
      sideslipRad: flow.beta,
    });
    return Object.freeze({
      forces: appliedForces,
      state: Object.freeze(s),
      readout,
      events: Object.freeze(events),
    });
  }
  snapshot() {
    return this.current;
  }
  reset(initial = spawnPose(this.world)) {
    this.current = this.initialSnapshot(initial);
  }

  restore(state: AircraftState) {
    const flow = airflow(state);
    const stallWarning = !state.onGround && (state.stalled || flow.alpha > radians(12.5) || flow.speed < 31);
    // Reconstruct heading rate from the body's angular velocity over the preceding fixed step.
    const priorAttitude = integrateBodyRate(state.attitude, state.angularVelocityBody, -dt);
    this.current = this.result(
      { ...state, stallWarning, applied: NEUTRAL, appliedBrake: 0 },
      [],
      angles(airflow({ ...state, attitude: priorAttitude })).headingRad,
    );
  }

  step(control: ControlFrame, dtS = dt): StepResult {
    const { state: s, readout: r } = this.current,
      tick = s.tick + 1;
    if (dtS !== dt) throw new RangeError('Expected a fixed 60 Hz step');
    if (control.tick !== tick) throw new RangeError('Control frame is out of sequence');
    if (s.crashed) return this.current;
    const applied = normalizedDirection(control.direction),
      throttle = clampControl(control.throttle),
      brake = clampControl(control.brake);
    const events: SimEvent[] = [];
    function emit(type: EventType, impact?: Impact) {
      events.push(
        Object.freeze({
          type,
          tick,
          id: tick + ':' + events.length,
          ...(impact ? { impact: Object.freeze(impact) } : {}),
        }),
      );
    }
    if (control.engineToggle) emit('EngineToggleRequested');
    const engine = advanceEngine(s, control.engineToggle, throttle);
    if (engine.engine === 'running' && s.engine !== 'running') emit('EngineStarted');
    if (engine.engine === 'off' && s.engine !== 'off') emit('EngineStopped');
    const angularVelocityBody = rates(s, r, applied);
    let attitude = integrateBodyRate(s.attitude, angularVelocityBody, dt);
    const pose = { ...s, attitude, angularVelocityBody };
    const f = forces(pose, r.altitudeAglM, effectivePower(engine));
    const wall = boundary(s.position, s.velocity);
    let velocity = s.velocity;
    for (const force of [f.gravity, f.drag, f.lift, f.thrust, f.side])
      velocity = advance(velocity, force, dt / t.mass);
    velocity = advance(velocity, wall, dt);
    const freeVelocity = velocity;
    let edgeImpulse = ZERO;
    const supported = s.onGround && velocity.y <= 0;
    if (supported) {
      // Only designated flat airport surfaces support a rolling aircraft.
      const { forward } = f.flow,
        h = Math.hypot(forward.x, forward.z) || 1;
      const east = forward.x / h,
        south = forward.z / h;
      const normalLoad = limit(
        -(f.gravity.y + f.lift.y + f.thrust.y + f.drag.y + f.side.y) / t.mass,
        0,
        2 * t.gravity,
      );
      const along = shrink(
        velocity.x * east + velocity.z * south,
        dt * normalLoad * (t.rolling + brake * t.braking),
      );
      const across = shrink(-velocity.x * south + velocity.z * east, dt * normalLoad * 0.85);
      velocity = vec(east * along - south * across, 0, south * along + east * across);
    }
    let position = advance(s.position, velocity, dt);
    if (edgeWarning(position) && !edgeWarning(s.position)) emit('BoundaryWarning');
    if (Math.max(Math.abs(position.x), Math.abs(position.z)) > WORLD.extent) {
      const { extent } = WORLD;
      const x = limit(position.x, -extent, extent),
        z = limit(position.z, -extent, extent);
      const bounded = vec(x !== position.x ? 0 : velocity.x, velocity.y, z !== position.z ? 0 : velocity.z);
      edgeImpulse = advance(bounded, velocity, -1);
      velocity = bounded;
      position = vec(x, position.y, z);
      emit('BoundaryContact');
    }
    const endPose = { ...pose, velocity, position };
    const gear = lowestPoint(this.world, endPose),
      structure = lowestPoint(this.world, endPose, t.strikePoints);
    const contactNow = gear.clearance <= 1e-7 || supported;
    const strike = structure.clearance < 0;
    let onGround = s.onGround,
      contact = s.contact,
      crashed = false;
    let clearTicks = contactNow ? 0 : s.clearTicks + 1;
    if (strike || contactNow) {
      const hit = strike ? structure : gear;
      const permitted = hit.surface.kind === 'runway' || hit.surface.kind === 'airportGround';
      let reason: string | undefined;
      if (!permitted) reason = hit.surface.kind;
      else if (strike) reason = 'airframe';

      if (reason || !s.onGround) {
        // Locate the swept crossing within this fixed tick, before support cancels vertical velocity.
        const previous = lowestPoint(this.world, s, strike ? t.strikePoints : t.gear);
        const fraction = limit(previous.clearance / Math.max(1e-9, previous.clearance - hit.clearance), 0, 1);
        const hitPosition = advance(s.position, velocity, dt * fraction);
        const hitAttitude = integrateBodyRate(s.attitude, angularVelocityBody, dt * fraction);
        const first = lowestPoint(
          this.world,
          { ...endPose, position: hitPosition, attitude: hitAttitude },
          strike ? t.strikePoints : t.gear,
        );
        const contactAngles = angles(airflow({ ...endPose, attitude: hitAttitude }));
        if (first.surface.kind === 'water' || first.surface.kind === 'terrain') reason = first.surface.kind;
        else if (!reason && -velocity.y > t.sinkLimit) reason = 'sink';
        else if (
          !reason &&
          (Math.abs(contactAngles.rollRad) > t.bankLimit ||
            contactAngles.pitchRad < t.pitchMin ||
            contactAngles.pitchRad > t.pitchMax)
        )
          reason = 'attitude';
        const impact = {
          position: hitPosition,
          attitude: hitAttitude,
          velocity,
          point: first.point,
          surface: first.surface.kind,
          ...contactAngles,
          ...(first.surface.runwayId ? { runwayId: first.surface.runwayId } : {}),
          ...(reason ? { reason } : {}),
        };
        emit(reason ? 'Crash' : 'Touchdown', impact);
        crashed = Boolean(reason);
        if (crashed) {
          position = hitPosition;
          attitude = hitAttitude;
        }
      }
      if (!crashed) {
        position = vec(position.x, position.y - gear.clearance, position.z);
        velocity = vec(velocity.x, Math.max(0, velocity.y), velocity.z);
        const stopped = Math.hypot(velocity.x, velocity.z) < 0.05;
        contact = stopped
          ? 'parked'
          : !s.onGround || s.contact === 'landingRoll'
            ? 'landingRoll'
            : 'groundRoll';
        onGround = true;
      }
    } else if (onGround && clearTicks >= t.contactTicks && velocity.y > 0) {
      onGround = false;
      contact = 'airborne';
      emit('Liftoff');
    }
    clearTicks = Math.min(clearTicks, t.contactTicks);
    const airBlend = limit(s.airBlend + ((onGround ? -1 : 1) * dt) / t.blendTime, 0, 1);
    const recoveryS = !onGround && f.flow.alpha < radians(11) && f.flow.speed > 29 ? s.recoveryS + dt : 0;
    const stalled = !onGround && (f.flow.alpha >= t.critical || (s.stalled && recoveryS < t.recoverTime));
    const stallWarning = !onGround && (stalled || f.flow.alpha > radians(12.5) || f.flow.speed < 31);
    if (stalled && !s.stalled) emit('StallEntered');
    if (!stalled && s.stalled) emit('StallRecovered');
    const contactDelta = advance(advance(velocity, freeVelocity, -1), edgeImpulse, -1);
    const appliedForces = Object.freeze({
      lift: f.lift,
      drag: f.drag,
      thrust: f.thrust,
      side: f.side,
      gravity: f.gravity,
      ground: scaled(contactDelta, t.mass / dt),
      boundary: scaled(advance(wall, edgeImpulse, 1 / dt), t.mass),
    });
    this.current = this.result(
      {
        position,
        velocity,
        attitude,
        angularVelocityBody,
        tick,
        simTimeS: tick / TICKS_PER_SECOND,
        ...engine,
        throttle,
        applied,
        appliedBrake: onGround ? brake : 0,
        contact,
        onGround,
        clearTicks,
        airBlend,
        stalled,
        stallWarning,
        recoveryS: Math.min(recoveryS, t.recoverTime),
        crashed,
      },
      events,
      r.headingRad,
      appliedForces,
    );
    return this.current;
  }
}
