# Cockpit, User Interface, Audio and Persistence

Requirements F10–F18, A01, A03, A05, A06. Preserve the original simulator's functional breadth while creating an original appearance. No art or UI copied from reference. Images are concept illustrations.

![Cockpit concept](../diagrams/01-cockpit.png)

## 1. Screens and user interactions

| Screen | Required behavior |
|---|---|
| Intro | Title, short control legend, AI default preference toggle, keyboard choice, Start/New Flight, Continue (if valid save), Reset World (confirm), LOD selector, settings |
| AI setup | Explicit camera permission, local model loading progress, camera preview, neutral, wrist raise/lower and roll calibration, retry, keyboard fallback and cancellation |
| Cockpit | First-person pilot eye; forward runway/horizon; six functioning analog dials; animated 3D yoke; throttle slider/± controls, ignition and momentary brake buttons, secondary instruments, AI toggle/status, collapsible map and webcam overlay |
| Chase | Camera follows behind/above aircraft; original exterior model, minimal airspeed/altitude HUD; hide six-pack and cockpit yoke; physical flight controls, AI status/toggle, map and pause remain accessible |
| Map | Expanded live terrain map, follow, pan/zoom, aircraft and runway, return, pause and essential controls; no auto-pause |
| Pause | Freeze simulation, show reasons and resume, mode switch, recalibrate, settings, save/reset options; cannot resume without resolving tracking or mode condition |
| Crash | Freeze at crash, clear inputs, mute/fade audio; reason and reset/new flight options; do not overwrite last valid save with crash state |

Use a responsive desktop layout (reference viewport 1440×900; validate minimum 1024×768 and fullscreen/resize). Keep runway and horizon unobstructed; instruments and key controls remain readable without overlapping. Cockpit overlay may use Canvas/SVG for gauges plus actual Three.js yoke geometry, with original styling. AI preview can collapse without turning tracking off; always show active camera/mode indicator and tracking health. Display `AI preferred`, `requesting camera`, `calibrating`, `engaged`, `regrip`, `tracking paused`, `keyboard` distinctly; no fake success indicator. Show engine state including transition, applied power, and pressed brake. Buttons with text/accessible names, focus indication, keyboard accessibility and sufficient contrast; status not conveyed solely by color. Provide readable control help and calibration instructions. Fullscreen optional and user initiated; exiting does not reset the flight. Settings support LOD, volume/mute, camera/AI enable, optional sensitivities/calibration reset. No account, onboarding data collection, mission menu or leaderboard.

The upper-right language switch offers 中文 and English in the cockpit, settings dialog, full-screen hand setup and measurement lab. A switch updates the existing screen and its accessible labels while retaining flight and capture state. Both language buttons support keyboard focus and activation. The first visit uses Chinese. Browser storage remembers an explicit choice independently of saved flights.

### Camera

Use perspective camera at configured pilot eye in aircraft local frame; quaternion matches actual aircraft attitude. Cockpit geometry fixed in local aircraft frame; horizon and scenery correctly change with bank/pitch. Initial camera FOV baseline 70° vertical (tune for visibility), near/far clipping appropriate to cockpit/world; handle resize. Chase follows target with damped position/orientation and consistent heading, not instantaneous teleport except reset. Mouse drag changes view-relative yaw/pitch only, not flight controls. Clamp look angles, auto-return smoothly after 3 s without motion; test return. Use `1` and `2` to select camera, retain mouse interaction. Chase does not display cockpit controls as 3D objects, but essential HTML controls remain available. Propeller and elevator/aileron/rudder visually track state; yoke rotation/translation follow applied control, not raw landmark noise. The cockpit shows both gloved hands following the applied yoke pose. The visual right grip stays on the handle while the pilot uses the right hand on the keyboard. The yoke is primarily an output visualization; no extra clickable directional controller is required.

## 2. Instrument specification

| Instrument | Data source / functional behavior |
|---|---|
| Airspeed indicator | Calculated air-relative speed, knots, analog 0–200 kt face; no groundspeed substitution |
| Attitude indicator | Quaternion-derived pitch and roll; artificial horizon moves correctly with attitude |
| Altimeter | MSL altitude in feet, multi-needle analog representation; runway field elevation visible at ground |
| Turn coordinator | Actual turn rate plus simulated sideslip ball; correct left/right response; simplified slip estimator disclosed |
| Heading indicator | Compass rose from wrapped heading; north 000, east 090, south 180, west 270 |
| Vertical speed indicator | World vertical velocity in fpm; analog ±2,000 fpm display range; explicit saturation beyond range |
| Secondary instruments | Throttle position, applied elevator/aileron/rudder, ignition/engine phase light, stall warning light |

No fixed placeholder values after Phase 4. Instrument update uses the same readout as map/diagnostics and must never drive physics. Gauge ranges are display limits, not flight clamps. Add units on every relevant instrument. Verify with headless known-value snapshots and actual flight changes. No digital/glass-only replacement for analog six-pack.

## 3. Procedural audio

Browser Web Audio API only; generate oscillator, filtered noise and modulation/envelopes in code, no external recordings. Create/resume AudioContext after a user activation; if browser blocks audio, show enable-audio action and keep flight available. Maintain a single audio graph per app instance and reuse nodes; start/stop discrete effects once per event id. Use master gain, safe bounded levels, gentle envelope ramps to avoid clicks. Pause/hidden/crash mutes or suspends graph without continuing engine timeline; on resume reconcile current phase, do not replay stale events. Engine OFF suppresses engine drone but wind/ground may still sound if moving.

| Sound | State-driven contract |
|---|---|
| Crank/start | Brief original stuttering envelope only when starting; transitions to idle after actual engine start |
| Engine idle/run | Pitch and gain from normalized RPM and throttle; smooth response |
| Shutdown | Fade to silence during stopping phase |
| Wind | Filtered noise increases with airspeed, independent of engine |
| Stall warning | Repeating buzzer while actual airborne warning flag true; stops when recovered/paused |
| Ground/wheel rumble | Low-frequency noise from ground contact and ground speed; fades on liftoff |

Volume/mute independent of simulation; save preference. Automated tests inspect gain/control scheduling with fake audio adapter and event ordering, then manual listen for all effects, mute, pause and engine off glide. Clean up nodes/context on dispose, no multiple graph leaks on reset or mode switches. Sound output is not microphone capture.

## 4. Flight save and restore

Use localStorage, namespaced and versioned (`gestureflight.save.v1`, `gestureflight.settings.v1`); no account/cloud. Store a single bounded JSON envelope; no raw image, video, hand skeleton history or biometric recording. Calibration profile may store scalar endpoints/device compatibility tag only, with a clear reset option. Avoid storing large terrain arrays: seed and version regenerate the world. Persist stable, finite states from an authoritative snapshot; default autosave every 10 simulated seconds and manual save via pause/menu, plus best-effort pagehide. Do not save half-applied restore/reset/crash or intermediate engine phases unless serialized with elapsed phase time; recommended save last stable engine phase only, or explicitly normalize transitional state on restore. Avoid synchronous write every frame. Separate settings saves from flight save. Do not overwrite last valid save with crash or invalid data; reset flight resets aircraft, reset world generates new seed after explicit confirmation.

```ts
interface SaveEnvelopeV1 {
  schemaVersion: 1;
  savedAtIso: string;
  appVersion: string;
  generatorVersion: string;
  worldSeed: string;
  airportLayoutId: string;
  aircraftConfigId: string;
  aircraft: {
    position: Vec3;
    velocity: Vec3;
    attitude: Quat;
    angularVelocityBody: Vec3;
    engine: EnginePhase;
    engineElapsedS: number;
    rpmNormalized: number;
    throttle: number;
    contact: ContactPhase;
    simTimeS: number;
  };
  cameraMode: 'cockpit' | 'chase';
}
```

Settings envelope contains schema version, preferred control mode, LOD, volume, mute, map preferences and optional compatible calibration scalars. Restore engine/throttle and motion consistently; restore no held keys, brake, raw direction, prior tracking session or pause reason. Derive readout and warning from restored physical state, normalize quaternion only after validating near-unit magnitude. Validate schema, finite numbers, bounded world position, surface clearance/contact, engine enums/timers, plausible velocity, config and seed compatibility. Unknown future schema or corrupted JSON → safe message and New Flight choice, not partial restore or silent wipe. Catch quota/security/storage access errors; warn and continue flight without persistence. If storage fails to write, existing valid save stays untouched where possible. LocalStorage is origin-specific; moving between localhost and hosted site does not automatically transfer saves.

Continue Flight loads same world and physical state while paused, requires explicit resume and neutral direction readiness; never start engine, move aircraft or reacquire camera automatically solely because saved mode was AI. If saved airborne and AI permission denied, offer explicit keyboard handover. Reset camera/filters/clocks and cancel stale jobs. Test round trips on runway and airborne, changed LOD, bad JSON, incompatible generator, storage blocked/quota and preserving last valid save after crash.
