# System Architecture and Module Contracts

## 1. Architecture principles

![Architecture](diagrams/02-system-architecture.png)

Use TypeScript (strict), Vite, Three.js (WebGL), browser-native DOM/CSS/Canvas/SVG, Web Audio, MediaPipe Tasks Vision, Vitest and Playwright. Pin resolved dependency versions and commit the lockfile at Phase 0. Do not add React, backend, web socket, cloud inference or additional engine unless an ADR is approved. TypeScript + Vite is a proposed maintainability improvement over the reference's plain JS; the released app remains a static browser app. Aircraft and airport definitions are extensible even though V1 supplies only one each.

Dependency direction: `app -> input, simulation, world, render, ui, audio, storage`; input depends on core contracts; vision feeds gesture only; simulation depends on core contracts and world **query interface**, not on Three.js or the DOM; world math is pure; render/UI/map/audio depend on immutable snapshots, not simulation writers. A module may own its private caches but not mutate another subsystem's state. Compose in `main.ts`; no circular imports or singleton mutable shared state.

## 2. Suggested repository layout

```text
GestureFlight/
  README.md  AGENTS.md  SPEC.md  ARCHITECTURE.md  IMPLEMENTATION_PLAN.md
  docs/                 # this package; append ADRs and verification records
  diagrams/             # original design diagrams
  package.json  package-lock.json  tsconfig.json  vite.config.ts  index.html
  public/assets/        # approved versioned WASM/model only; no copied sim assets
  src/
    main.ts             # composition root only
    core/               # types, vector/quaternion math, units, config schema
    app/                # Application, Lifecycle, FixedStepClock, EventQueue
    config/             # aircraft/world/controls/gesture/audio/persistence tuning
    aircraft/           # AircraftDefinition, TrainerDefinition, registry
    simulation/         # FlightSimulation, Aerodynamics, Engine, GroundContact, Boundary
    world/              # SeededTerrain, SurfaceQuery, Airport, ChunkCoordinator
    input/              # PhysicalInput, DirectionRouter, ControlArbiter, command queue
    vision/             # Webcam, HandTracker, worker adapter, transferable frames
    gesture/            # HandIdentity, Grip, Calibration, YokeMapper, Filter, TrackingFSM
    rendering/          # Renderer, TerrainMesh, AirportMesh, AircraftMesh, Cockpit, Camera
    instruments/        # Dial primitives, six-pack, secondary indications
    map/                # MapProjection, tile cache, live marker, interactions
    audio/              # AudioEngine, engine, wind, stall, ground generators
    storage/            # schema, migration, validation, LocalSaveRepository
    ui/                 # intro, cockpit controls, settings, pause, crash, tracking status
    diagnostics/        # bounded metrics, debug-only replay/fixture adapters
  tests/
    unit/  integration/  simulation/  e2e/  fixtures/
  .github/workflows/    # CI + optional static deployment
```

These are responsibilities, not a demand to create empty files. Do not mirror the reference repository verbatim. Keep browser-only adapters outside pure core modules. All third-party notices and model terms must be tracked before distribution.

## 3. Authority, clocks and data flow

| Component | Owns | Boundary and output |
|---|---|---|
| Application | lifecycle, mode preference, pause reasons | routes commands, owns resource lifetime, does not integrate physics |
| PhysicalInput | held keys, pointer holds, edge commands | physical input sample; clears on blur/visibility/pointer cancel |
| Webcam/HandTracker | video track, inference worker and epoch | latest timestamped hand landmarks and visible left shoulder from the same video frame |
| GestureController | calibration, grip, filters, tracking state | normalized AI direction sample and health; no engine/throttle/brake |
| DirectionRouter | exclusive direction source, ground/air regime | direction vector; keyboard fallback only after explicit mode change |
| ControlArbiter | throttle setpoint and per-tick applied command | merges disjoint channels, validates, handles pause requests |
| FlightSimulation | authoritative position, velocity, orientation, engine/ground/crash | fixed-step next snapshot and ordered events |
| WorldModel | seed, terrain algorithm, airport geometry, boundaries | pure surface query and shared projection |
| Rendering/Map/Instruments | GPU/Canvas resources, camera and UI state | read-only presentation from snapshots; no physics authority |
| AudioEngine | AudioContext and procedural nodes | reads state and events; mute/cleanup on lifecycle changes |
| SaveRepository | schema validation, one durable save envelope | versioned data; Application decides when to restore |
| Diagnostics | sampled timestamps, bounded counters | export opt-in numerical metrics, never raw camera frames |

![Timing and update loops](diagrams/03-runtime.png)

**Scheduling:** use monotonic `performance.now()` for elapsed wall time. Each visible render frame accumulates bounded elapsed time and runs zero or more 1/60 s physics steps. Commands and samples are resolved at step boundaries. Render interpolates previous/current snapshots; discrete flags are read from current snapshot. Do not interpolate across reset, restore, crash or pause. Cap catch-up at 5 steps per frame, cap accumulated wall delta, log dropped simulation debt; never increase physics dt. Under sustained overload show a degradation indicator and pause if the configured safety threshold is exceeded. On pause, clear debt and stop sim time; reinitialize wall-clock baseline on resume. AI inference uses separate timestamps and may continue during calibration or a visible pause, but cannot apply motion. When hidden, pause and suspend capture/worker processing; never replay hidden elapsed time.

Worker first approach: main thread obtains the newest decoded frame, transfers `ImageBitmap` or compatible frame data, worker runs synchronous `detectForVideo`, returns only landmarks and timestamp. At most one frame in flight plus one newest pending frame; dispose replaced/consumed frames, reject old sequence/epoch. Validate worker compatibility and CPU/GPU delegates on target browsers; a throttled main-thread fallback may be used only if measured FPS/latency targets still pass. No unbounded work queue. Physics is kept on main thread initially for simplicity; extract only if evidence requires it.

## 4. Coordinate conventions

World right-handed Y-up; +X east, +Y altitude, +Z south. North = −Z. Heading clockwise from north; `heading = wrap(atan2(forward.x, -forward.z))`. Body local +X right wing, +Y up, −Z nose. Positive pitch = nose up around local +X; positive roll = right wing down around local −Z; positive yaw = nose right around local −Y. Store body-to-world unit quaternion; normalize after integration; use local basis vectors rather than accumulating Euler angles. SI metres, seconds, m/s, kg, N and radians; display knots, feet, feet/min and degrees. Positive vertical velocity = climb. Document conversions (`1 kt = 1852/3600 m/s`, `1 ft = 0.3048 m`, `1 fpm = 0.3048/60 m/s`). All signs and heading wrap tested. No `Three.Vector3` in pure contracts.

## 5. Type contracts (illustrative TypeScript; normative semantics)

```ts
export type Vec3 = Readonly<{ x: number; y: number; z: number }>;
export type Quat = Readonly<{ x: number; y: number; z: number; w: number }>;
export type ControlMode = 'ai' | 'keyboard';
export type EnginePhase = 'off' | 'starting' | 'running' | 'stopping';
export type ContactPhase = 'parked' | 'groundRoll' | 'airborne' | 'landingRoll';
export type Lifecycle = 'intro' | 'initializing' | 'calibrating' | 'ready' |
  'running' | 'paused' | 'crashed' | 'disposed';
export interface Direction {
  pitch: number;  // -1 nose down, +1 nose up
  roll: number;   // -1 left wing down, +1 right wing down
  yaw: number;    // -1 nose left, +1 nose right
  steering: number; // ground nose wheel, same sign convention
}
export interface DirectionSample {
  mode: ControlMode;
  pitch: number;
  roll: number;
  yaw?: number;   // keyboard only; AI router derives coordinated yaw
  valid: boolean;
  frameTimeMs: number; // frame acquired/queued in app clock domain
  sequence: number;
  epoch: number;
}
export interface PhysicalSample {
  throttleRate: -1 | 0 | 1;
  brake: number;  // [0, 1], momentary; release on blur
  keyboardPitch: number;
  keyboardRoll: number;
  keyboardYaw: number;
  physicalAdjustmentActive: boolean;
}
export type AppCommand =
  | { type: 'toggleEngine' }
  | { type: 'setThrottle'; value: number }
  | { type: 'setMode'; mode: ControlMode }
  | { type: 'pause' | 'resume' | 'resetFlight' | 'newWorld' | 'continueFlight' };
export interface ControlFrame {
  readonly tick: number;
  readonly direction: Readonly<Direction>;
  readonly throttle: number;
  readonly brake: number;
  readonly engineToggle: boolean; // consumed exactly once on a tick
  readonly mode: ControlMode;
}
export interface AircraftState {
  readonly tick: number;
  readonly simTimeS: number;
  readonly position: Vec3;
  readonly velocity: Vec3;
  readonly attitude: Quat;
  readonly angularVelocityBody: Vec3; // right-handed axes; see signs above
  readonly engine: EnginePhase;
  readonly engineElapsedS: number;
  readonly rpmNormalized: number;
  readonly throttle: number;
  readonly contact: ContactPhase;
  readonly onGround: boolean;
  readonly stalled: boolean;
  readonly stallWarning: boolean;
  readonly crashed: boolean;
  readonly applied: Readonly<Direction>;
  readonly appliedBrake: number;
}
export interface FlightReadout {
  readonly airspeedMps: number;
  readonly groundSpeedMps: number;
  readonly verticalSpeedMps: number;
  readonly altitudeMslM: number;
  readonly altitudeAglM: number;
  readonly headingRad: number;
  readonly pitchRad: number;
  readonly rollRad: number;
  readonly aoaRad: number;
  readonly sideslipRad: number;
  readonly turnRateRadS: number;
}
export type SurfaceKind = 'runway' | 'airportGround' | 'terrain' | 'water';
export interface SurfaceSample {
  readonly heightM: number;
  readonly normal: Vec3;
  readonly kind: SurfaceKind;
  readonly airportId?: string;
  readonly runwayId?: string;
}
export interface WorldQuery {
  sampleSurface(x: number, z: number): SurfaceSample;
  getAirport(id: string): Readonly<AirportDefinition> | undefined;
}
export interface StepResult {
  readonly state: Readonly<AircraftState>;
  readonly readout: Readonly<FlightReadout>;
  readonly events: readonly SimEvent[];
}
export interface FlightSimulation {
  step(control: Readonly<ControlFrame>, dtS: number): StepResult;
  snapshot(): StepResult;
  reset(initial: Readonly<AircraftState>): void; // lifecycle only, validated
}
```

`AirportDefinition` and `SimEvent` are defined in their owning modules. Events include `EngineStarted`, `EngineStopped`, `Liftoff`, `Touchdown`, `StallEntered`, `StallRecovered`, `Crash`, and boundary warnings. Each event carries tick, stable event id and relevant state; touchdown includes **pre-contact** velocity, attitude, runway id and position. The flight model owns contact determination; audio reacts to engine/stall events plus continuous values. Do not derive engine state from an audio node or ground contact from render geometry.

Input router rejects non-finite numbers, stale samples, invalid epochs, and clamps normalized ranges. It cannot accept test replay input in the production UI. Engine toggle is an edge event with key-repeat ignored, not a held boolean. Physical throttle setpoint persists across direction-mode switches; restore it transactionally with the saved state. Direct `setThrottle` commands must be finite and clamped. Opposing keys cancel; continuous axes return smoothly to neutral on release. Apply pending commands in stable order, never advance while paused. If a user requests an engine change while paused, require resume or explicitly stage it without changing physical state.

## 6. Lifecycle and fail-safe contract

![Lifecycle and persistence](diagrams/07-lifecycle.png)

Application uses explicit pause reasons (manual, camera/worker failure, hidden, mode switch, fatal/render). Remove only the relevant reason; never resume just because another reason cleared. Permission pending must be cancellable by choosing keyboard mode; reject late async results using epoch tokens and stop late-arriving streams. On explicit mode switch, pause, invalidate old direction, clear held keys and momentary brake, keep engine and throttle setpoints, acquire/verify the new source, and require explicit resume. Crash freezes ticks and mutes audio; reset starts a fresh flight with neutral direction and consistent world. On restore validate/migrate completely before applying; restore paused, do not automatically run camera, load live tracking calibration only after device compatibility check, require neutral reacquisition.

When only the left shoulder is unavailable, pitch returns to neutral and hand tilt still commands roll. When the controlling hand leaves view, the gesture state machine fades direction to neutral while simulation ticks continue. On other failures, denied camera/model error leaves keyboard available; context lost pauses and offers restart; storage unavailable warns but free flight continues; invalid math triggers diagnostic pause with last finite snapshot (never quietly reset in flight). All user-facing faults explain the next action. Cleanup camera tracks, worker, frame buffers, WebGL resources, UI listeners, timers and audio nodes on disposal; AI OFF releases camera and inference resources, not the simulator. No network telemetry by default. See [Gesture](docs/GESTURE_SPEC.md), [UI](docs/UI_AUDIO_SAVE.md), and [Testing](docs/TESTING.md).
