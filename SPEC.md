# GestureFlight — Product and System Requirements

**Revision:** 1.0 | **Status:** design baseline | **Owner decisions:** [DECISIONS](docs/DECISIONS.md)

`MUST` indicates release requirements; `SHOULD` indicates preferred behavior with a documented exception; `MAY` indicates an optional design choice. IDs are stable and used by the [test matrix](docs/TESTING.md). Implementation details live in the linked specifications. Where an engineering value is labeled baseline, change it only after documented evidence and corresponding test updates.

## 1. Goal, scope and non-goals

Build a single-player, browser-based, Cessna-like fixed-wing flight simulator with an independently implemented feature set comparable to the public reference. It MUST be a useful free-flight simulator even when computer vision is unavailable. The only new major product capabilities are (1) webcam-based AI gesture recognition and mode activation and (2) a left-hand virtual flight yoke. Their calibration, tracking-loss protection and visualization are supporting capabilities, not separate game features. The live map behavior explicitly improves on the reference by staying live during flight.

The final demonstration is a complete manually flown airport circuit: start from rest on a straight runway, start the engine, advance throttle, steer and rotate using the AI yoke, fly a circuit, return to that runway in the original direction, touch down and stop. The demonstration is an acceptance procedure, not a compulsory mission. The application MUST NOT require artificial checkpoints, force a route, score a mission, automatically land, teleport to a waypoint, or constrain normal free flight to the airport.

**Platform:** desktop browser; macOS Chrome is the first validation target, current desktop Safari and Firefox/Edge smoke tests where available. Browser-native WebGL, Web Audio, camera APIs and local persistence. Static hosting or localhost; no paid service, server-side inference, account, database, phone link, VR device, or external yoke required. No weather or day/night cycle, multiplayer, full air traffic control, new aircraft types, external flight training certification, or large language model integration in V1. Modular aircraft and airport interfaces permit future expansion without building those features now.

**Reference and intellectual property:** feature inventory based on publicly documented behavior at the reference links in [REFERENCES](docs/REFERENCES.md). The public repository was observed without an explicit license file; no code, copied documentation text, screenshot, model, sound, or distinctive visual design from that project is distributed in this package. Implement from the requirements, standard math, and independently licensed libraries. Feature parity is a development goal, not a claim that the reference or this implementation has been exhaustively exercised. This is an educational simulator, not an aviation training device.

## 2. Baseline capability inventory

| ID | Requirement | Acceptance intent | Detailed spec |
|---|---|---|---|
| F01 | Browser app and independent free flight | Runs locally and on static HTTPS hosting; keyboard-only works without AI | [Architecture](ARCHITECTURE.md) |
| F02 | Seeded procedural world | 256 × 256 km, consistent plains, hills, mountains, lakes/water, fixed-height clouds | [World](docs/WORLD_MAP.md) |
| F03 | Terrain streaming and three LOD presets | Low/Medium/High; Medium default; bounded live chunk pool | [World](docs/WORLD_MAP.md) |
| F04 | Modular airport and single straight runway | Flat, unobstructed airport; markings, runway lights, defined spawn | [World](docs/WORLD_MAP.md) |
| F05 | World boundary | Gentle inward recovery near fixed boundary; no arbitrary teleport | [World](docs/WORLD_MAP.md) |
| F06 | Trainer aircraft | Original high-wing, single propeller, fixed gear, visible control surfaces | [Flight](docs/FLIGHT_MODEL.md) |
| F07 | Flight dynamics | Fixed 60 Hz; lift, drag, thrust, gravity, AoA, three-axis inputs, ground effect | [Flight](docs/FLIGHT_MODEL.md) |
| F08 | Stall and recovery | Warning light/sound before stall; recoverable lift reduction, no complex spin model | [Flight](docs/FLIGHT_MODEL.md) |
| F09 | Ground dynamics and collision | Acceleration, steering, brakes, liftoff, touchdown, terrain/water crash and reset | [Flight](docs/FLIGHT_MODEL.md) |
| F10 | Engine and throttle | Physical keys and clickable controls; off/start/run/stop sequence; 0–100% throttle | [UI](docs/UI_AUDIO_SAVE.md) |
| F11 | Cockpit and chase view | First person default, original virtual cockpit and yoke; chase view with minimal HUD | [UI](docs/UI_AUDIO_SAVE.md) |
| F12 | Mouse look | Drag to look; smoothly return to default after 3 s of inactivity | [UI](docs/UI_AUDIO_SAVE.md) |
| F13 | Analog instruments | Airspeed, attitude, altitude, turn coordinator, heading, vertical speed; live values | [UI](docs/UI_AUDIO_SAVE.md) |
| F14 | Secondary instruments | Throttle, actual aileron/elevator/rudder indications, engine and stall state | [UI](docs/UI_AUDIO_SAVE.md) |
| F15 | Real-time world map | Terrain, water, airport, aircraft position/heading, pan, zoom, follow; map does not auto-pause | [World](docs/WORLD_MAP.md) |
| F16 | Procedural audio | Engine crank/idle/run/shutdown, wind, stall warning, ground rumble, mute/pause | [UI](docs/UI_AUDIO_SAVE.md) |
| F17 | Persistence | Save/restore world seed, flight state and settings using localStorage | [UI](docs/UI_AUDIO_SAVE.md) |
| F18 | Menus and lifecycle | Start/new/continue/reset world, pause/resume, settings, crash screen, retry | [UI](docs/UI_AUDIO_SAVE.md) |
| F19 | Traditional controls | Complete keyboard pitch/roll/yaw/throttle/engine/brake, map and view selection | [Gesture](docs/GESTURE_SPEC.md) |
| A01 | AI mode activation | Preferred ON for new installation; explicit camera consent, switch OFF at any time | [Gesture](docs/GESTURE_SPEC.md) |
| A02 | Local left-hand tracking | Webcam only, no mic, 21 left-hand landmarks, stable physical-left identity with either hand count, local preview | [Gesture](docs/GESTURE_SPEC.md) |
| A03 | Left-hand virtual yoke | Continuous left-hand tilt and shoulder-relative palm height drive independent simultaneous commands. Three lateral levels per side and two pitch levels per direction give 24 active pairs, with separate neutral on each axis and smooth visual yoke motion | [Gesture](docs/GESTURE_SPEC.md) |
| A04 | Automatic ground/air routing | AI controls all direction channels while enabled, ground steering and elevator on runway, coordinated yaw in air | [Gesture](docs/GESTURE_SPEC.md) |
| A05 | Hybrid input ownership | Non-direction controls remain physical/clickable in both modes; no AI throttle/ignition/brake | [Gesture](docs/GESTURE_SPEC.md) |
| A06 | Calibration and loss handling | Neutral calibration, filtering, timed fade to neutral on hand loss, continuous flight and automatic regrip, explicit resume after manual or system pause | [Gesture](docs/GESTURE_SPEC.md) |
| Q01 | Independent deterministic core | Fixed ticks; immutable snapshots; headless tests; explicit unit/sign conventions | [Architecture](ARCHITECTURE.md) |
| Q02 | Privacy and runtime stability | No camera upload or recording by default; bounded memory/queues; cleanup; secure context | [Architecture](ARCHITECTURE.md) |
| Q03 | Testing and demo | Full keyboard circuit, full AI circuit, failure and performance tests with real evidence | [Testing](docs/TESTING.md) |

The original reference's map behavior is intentionally changed: it describes pausing for map display; GestureFlight keeps both overlay and expanded map live unless the user explicitly pauses. Original controls are retained where practical; a new `V` key controls AI mode, avoiding conflict with `G` (engine). Additional on-screen controls expose the same actions. See the authoritative key table in [Gesture](docs/GESTURE_SPEC.md).

## 3. UX and system-level invariants

![System architecture](diagrams/02-system-architecture.png)

1. The preferred new-session mode is AI; camera and inference cannot start until consent. Keyboard remains a full fallback. A saved OFF preference may be respected on later sessions.
2. AI ON means AI owns direction (pitch, roll, yaw/steering derivation) throughout ground roll, flight, landing roll and stationary taxi. Keyboard/mouse still operate throttle, engine, brake, map, camera, settings and pause. AI OFF means keyboard owns all directional axes. Do not mix competing direction sources.
3. Turning the virtual yoke left or right on the ground steers the nose wheel; in air it commands roll and coordinated rudder behavior. Raising and lowering the left hand operates the elevator in both regimes. Do not interpret throttle, braking or ignition gestures.
4. Simulation is the sole writer of physical state. UI, renderer, audio and map read consistent snapshots; they cannot apply aircraft translations, angles or velocities. Inputs express commands only. A live map uses the same terrain/runway coordinates as the collision model.
5. Switching control mode must preserve aircraft position, velocity, orientation, engine and throttle. Release transient inputs and use paused handover/neutral checks. Calibration, permission, worker or camera failure never silently produces uncontrolled flight.
6. All displayed instruments and control surface motions derive from real simulation state or applied control channels. Demo images are design sketches only.
7. Static hosting serves pinned JavaScript and model assets. Browser `localhost` or HTTPS is required for camera access. After initial installation/build, a local session must be possible without a network connection if the selected AI model terms permit local bundling; otherwise document acquisition and availability explicitly. Keyboard baseline cannot depend on downloading an AI model.
8. No original third-party simulator material is copied. All runtime dependencies, model assets and any future third-party material are individually reviewed and recorded.

## 4. Performance and environment targets

Proposed engineering release targets, measured under the protocol in [TESTING](docs/TESTING.md), not guarantees for all hardware:

| Measure | Target |
|---|---|
| Physics | Fixed 60 steps/s of simulated time; deterministic for identical initial state and per-tick commands |
| Rendering on reference machine, Medium LOD | Median ≥ 55 FPS; 1% low ≥ 30 FPS, no sustained long stalls |
| Hand inference results while actively tracking | ≥ 20 Hz median; use newest frame and bounded queue |
| Software frame-to-physics application latency | P95 ≤ 150 ms over at least 1,000 active samples; exclude permission/paused intervals, report coverage |
| Grip-state classification | ≥ 95% on labeled test sequences; report per-class precision/recall and sample counts |
| False engagement | ≤ 5% of labeled negative engagement trials; zero uncommanded ignition/throttle/brake changes |
| Continuous test | 15 min session without unrecovered error or growing worker/audio/terrain resource counts |
| Privacy | 0 outbound camera frames/landmarks; no raw-video persistence; microphone never requested |

Targets are to be checked on the actual reference hardware and browser, with conditions and evidence recorded. Verify vertical hand travel on the actual camera. Raising the left wrist commands nose up and lowering it commands nose down. Check that changing apparent palm size at neutral height leaves pitch centered.

## 5. Definition of done

- All F01–F19, A01–A06 and Q01–Q03 requirements trace to passing automated or documented manual tests, with no unresolved release-blocking defect.
- A clean checkout installs, typechecks, builds and runs via documented commands; a production static build runs from the documented subpath on HTTPS or localhost.
- Keyboard mode completes a same-runway circuit with all baseline systems functional and no AI initialization required.
- Default-preferred AI mode, after permission and calibration, completes the same free-flight circuit at least three consecutive times with AI direction during all ground and air segments and physical engine/throttle/brake. No test autopilot, replay, teleport, hidden correction or forced route may substitute for the human flight.
- Live map shows the actual aircraft while moving; audio is state-driven; saved airborne and ground flights restore safely; crash and permission recovery operate.
- Record actual test run, browser/OS/hardware, dependency versions, settings, performance samples and known limitations. Record pass/fail honestly; unexecuted tests are not passes.
- Document all third-party licenses including the chosen MediaPipe model distribution terms; finalize project license with owner approval. Documentation and diagrams are not implementation evidence.
