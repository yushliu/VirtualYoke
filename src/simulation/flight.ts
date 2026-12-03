import {
  advance, finite, headingRad, IDENTITY, integrateBodyRate, NORTH, RIGHT, rotate,
  unitQuat, UP, vec, ZERO, type Quat, type Vec3,
} from '../core/math';
import { STEP_SECONDS, TICKS_PER_SECOND } from '../core/units';
import { clampControl, NEUTRAL, normalizedDirection, type ControlFrame, type Direction } from '../core/controls';
import type { WorldQuery } from '../world/query';

export interface Pose {
  readonly position: Vec3;
  readonly velocity: Vec3;
  readonly attitude: Quat;
  readonly angularVelocityBody: Vec3;
}
export const AT_REST: Pose = Object.freeze({
  position: ZERO, velocity: ZERO, attitude: IDENTITY, angularVelocityBody: ZERO,
});

export interface AircraftState extends Pose {
  readonly tick: number;
  readonly simTimeS: number;
  readonly throttle: number;
  readonly applied: Direction;
  readonly appliedBrake: number;
}
export interface FlightReadout {
  readonly headingRad: number;
  readonly pitchRad: number;
  readonly rollRad: number;
  readonly groundSpeedMps: number;
  readonly airspeedMps: number;
  readonly verticalSpeedMps: number;
  readonly altitudeMslM: number;
  readonly altitudeAglM: number;
}
// This input edge is observable before the Phase 3 engine model consumes it.
export type SimEvent = Readonly<{ type: 'EngineToggleRequested'; tick: number; id: string }>;
export interface StepResult {
  readonly state: AircraftState;
  readonly readout: FlightReadout;
  readonly events: readonly SimEvent[];
}

function frozenVector(v: Vec3): Vec3 { return vec(v.x, v.y, v.z); }

export class FlightSimulation {
  private current: StepResult;

  constructor(private readonly world: WorldQuery, initial: Pose = AT_REST) {
    this.current = this.initialSnapshot(initial);
  }

  private initialSnapshot(initial: Pose): StepResult {
    const { x, y, z, w } = initial.attitude;
    return this.result({
      tick: 0, simTimeS: 0, position: frozenVector(initial.position),
      velocity: frozenVector(initial.velocity), angularVelocityBody: frozenVector(initial.angularVelocityBody),
      attitude: unitQuat(x, y, z, w), applied: NEUTRAL, appliedBrake: 0, throttle: 0,
    }, []);
  }

  private result(state: AircraftState, events: SimEvent[]): StepResult {
    const { velocity, position, attitude } = state;
    const forward = rotate(attitude, NORTH);
    const surface = this.world.sampleSurface(position.x, position.z);
    const readout: FlightReadout = Object.freeze({
      headingRad: headingRad(forward),
      pitchRad: Math.atan2(forward.y, Math.hypot(forward.x, forward.z)),
      rollRad: Math.atan2(-rotate(attitude, RIGHT).y, rotate(attitude, UP).y),
      groundSpeedMps: Math.hypot(velocity.x, velocity.z),
      airspeedMps: finite(Math.hypot(velocity.x, velocity.y, velocity.z)),
      verticalSpeedMps: velocity.y, altitudeMslM: position.y,
      altitudeAglM: finite(position.y - surface.heightM),
    });
    return Object.freeze({ state: Object.freeze(state), readout, events: Object.freeze(events) });
  }

  snapshot(): StepResult { return this.current; }

  reset(initial: Pose = AT_REST): void {
    this.current = this.initialSnapshot(initial);
  }

  step(control: ControlFrame, dtS = STEP_SECONDS): StepResult {
    const before = this.current.state;
    if (dtS !== STEP_SECONDS) throw new RangeError('Expected a fixed 60 Hz step');
    const tick = before.tick + 1;
    if (control.tick !== tick) throw new RangeError('Control frame is out of sequence');
    const events: SimEvent[] = [];
    if (control.engineToggle) events.push(Object.freeze({ type: 'EngineToggleRequested', tick, id: tick + ':0' }));
    // Force-free kinematics in Phase 1. Velocity and body rates come from the
    // initial condition until Phase 3 supplies acceleration and angular response.
    this.current = this.result({
      ...before, tick, simTimeS: tick / TICKS_PER_SECOND,
      position: advance(before.position, before.velocity, dtS),
      attitude: integrateBodyRate(before.attitude, before.angularVelocityBody, dtS),
      throttle: clampControl(control.throttle), appliedBrake: clampControl(control.brake),
      applied: normalizedDirection(control.direction),
    }, events);
    return this.current;
  }
}
