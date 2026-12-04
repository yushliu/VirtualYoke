# GestureFlight · GF01 Flight Simulator

**[Launch GestureFlight](https://yushliu.github.io/VirtualYoke/)**

GestureFlight is a desktop browser flight simulator built with Three.js. Fly with the keyboard or use your webcam as a left-hand Virtual Yoke. Hand tracking runs locally on your device. To use the English interface, select **English** in the upper-right corner. You can switch languages during flight or calibration, and the browser remembers your choice.

**Version 0.1.0 · Specification revision 1.0 · December 3, 2026.** Phase 6 brought left-hand controls into the flight simulator. A repeat flight test with a human operator is pending for this version, and human acceptance for Phases 7–8 remains open. The acceptance record tracks 28 requirements, 42 test cases and their supporting evidence. [Delivery and verification record](docs/verification/2026-12-03-phase-6-8.md)

## Your first flight

You start on runway 09 at GF01, heading 090°, with the engine off and terrain detail set to Medium. Select **Start flight**, press **G** to start the engine and hold **R** to increase throttle. At about **55 kt**, press **S** to raise the nose. After liftoff, use short key presses to adjust pitch. **Reset** returns you to the starting point in the current world. To fly in a world with a new seed, select **Flight options → Change world** and confirm.

| Action | Control |
| --- | --- |
| Pitch down / up | W / S |
| Roll left / right, steer on the ground | A / D |
| Left / right rudder, with steering taking priority on the ground | Q / E |
| Increase / decrease throttle | R / F |
| Start / stop the engine | G |
| Apply the wheel brake | Hold B |
| Switch between left-hand and keyboard flight | Press V or use the on-screen control. Switching pauses the flight. In left-hand mode, the yoke controls all directional inputs. |
| Cockpit / chase view | 1 / 2. Drag the mouse to look around. |
| Pause / resume | P or Esc |
| Expand / close the live map | M. Drag to pan, scroll to zoom and select **Follow** to recenter. |
| Save / load | The simulator saves every 10 seconds of simulation time. You can also save while paused. Reopen the same URL, select **Load saved flight** and release the direction keys before resuming. |

The cockpit has six flight instruments, a 3D yoke and readouts showing the actual control-surface deflections as percentages. Chase view retains airspeed, altitude, heading and the physical controls. Engine, wind, stall and ground-roll sounds respond to the aircraft state. You can adjust the volume in **Flight options**. Keyboard flight works without a webcam or gesture models.

Before flying a circuit for verification, open **Flight log** and select **Record this flight**. The log includes sampled positions, touchdown location, aircraft attitude, speed and time to a full stop. Copy the entries you need before reloading the page. The Phase 4 handoff describes the human flight test and its acceptance criteria. The Phase 2–3 handoff covers flight-model tuning and circuit data from headless runs. [Phase 4 handoff](docs/verification/2026-12-03-phase-4.md) · [Phase 2–3 handoff](docs/verification/2026-12-03-phase-2-3.md)

## Run locally

Run the following commands from the application root. The prepared development workspace includes a project-local Node.js installation, dependencies and a test browser. The first line selects the bundled Node.js binary on an Apple silicon Mac. For a fresh checkout, use Node.js 24. Set the cache paths and create the temporary directory first, then run `npm ci --cache .npm-cache` and `npx playwright install chromium --no-shell` before starting the development server with the last command.

```sh
export PATH="$PWD/.npm-cache/toolchain/node-v24.12.0-darwin-arm64/bin:$PATH"
export TMPDIR="$PWD/.npm-cache/tmp" PLAYWRIGHT_BROWSERS_PATH="$PWD/.npm-cache/browsers"
export npm_config_cache="$PWD/.npm-cache" npm_config_userconfig="$PWD/.npm-cache/empty-npmrc" npm_config_globalconfig="$PWD/.npm-cache/global-npmrc"
export XDG_CACHE_HOME="$PWD/.npm-cache/xdg" XDG_CONFIG_HOME="$PWD/.npm-cache/xdg/config" XDG_DATA_HOME="$PWD/.npm-cache/xdg/data"
mkdir -p "$TMPDIR"
npm run dev -- --host 127.0.0.1
```

### Left-hand flight and offline use

Use the project-local environment variables above. On a fresh checkout, install dependencies with `npm ci`. The first local build downloads the hand and pose models from pinned URLs and verifies each SHA-256 checksum. Once the models are cached, you can build and fly offline.

```sh
npm run build:local
npm run preview -- --host 127.0.0.1 --port 4194 --strictPort --bypass-lock --base /gestureflight/
```

Open the [local flight simulator](http://127.0.0.1:4194/gestureflight/). The build is in `dist/` and runs over local HTTP even when the computer is offline. On a first visit, left-hand flight is the preferred mode. Select **Set up left hand · Enable camera** to open the full-screen guide and request camera access. To fly with the keyboard, select **Start flight** directly. The simulator remembers that choice.

### Calibrate the left hand

1. Face the camera toward your upper body so it can see your left shoulder and the base of your left palm together. A white circle marks the shoulder, a green circle marks the palm base, and two dashed lines move with the shoulder. For neutral, hold the palm base at about shoulder height with a relaxed grip.
2. Follow the six steps in the animation on the right. Raise your left hand for identification, then hold neutral, raise it, lower it, tilt left and tilt right. The mirrored preview on the left draws each visible hand. Green marks the left hand used for calibration. Yellow shows the right hand, which can stay on the keyboard throughout. The guide illustrates both hands at every step.
3. Hold neutral for about **0.8 seconds**. At each raised, lowered or tilted position, hold for about **0.3 seconds**. The default vertical target is a change from neutral of **2% of the camera frame height**, measured between palm base and shoulder. The default tilt target is **7°**. The guide displays the target adjusted for the jitter measured at neutral. If the readings fluctuate, it displays **Filtering jitter** and collects a few more frames.
4. Each step advances automatically. Capture continues after 10 seconds if you need more time. **Retry this step** restarts just the current movement. Once all six steps are complete, the simulator returns to the start page. Select **Start flight** or press **P**, even if the left hand is briefly out of view. Select **Recalibrate left hand** whenever you want to repeat setup.

### Fly with the left hand

- **Steer and roll.** Tilt the left wrist to steer on the ground and control roll with coordinated yaw after liftoff. The simulator filters brief fluctuations and applies sustained movements to the controls.
- **Pitch.** Hold the palm base near shoulder height to center the elevator. The neutral band extends **6% of the frame height** above and below the shoulder. Hold the palm above the upper line to keep pitching up or below the lower line to keep pitching down. Full elevator deflection occurs at a height difference of **20% of the frame**. Moving the shoulder and hand together keeps pitch steady.
- **Combine movements.** Tilt the wrist while raising or lowering the hand. The display shows **Up-left**, **Down-left**, **Up-right** or **Down-right**. You can vary pitch while holding the same turn. Both virtual hands in the cockpit follow the yoke as it rotates and moves forward or back.
- **Manage power and braking.** Press **G** to start or stop the engine, use **R/F** or the slider for throttle, and hold **B** or the brake button to brake. The left hand remains in control while the right hand presses keys or moves in and out of view.
- **Resume tracking.** If the camera loses the shoulder, pitch eases back to neutral and wrist steering remains available. If the left hand leaves the frame, flight continues and the directional controls center within **350 ms**. Bring the hand back with a relaxed grip to resume control using its current tilt and height relative to the shoulder. Press **P** to pause or resume manually.

### Record an acceptance flight

1. Select **Medium** terrain detail, world seed **47922** and GF01 runway **09**. In **Flight log**, start and stop a separate recording for each flight. Copy it before refreshing or starting the next run.
2. Open **Performance measurement** to record **15 minutes** of data after a **30-second** warmup. The report stays on the current page and includes frame rate, latency from camera capture to the first physics step, valid tracking coverage and resource counts.
3. Fly one circuit with the keyboard, followed by three consecutive circuits with the left-hand yoke. For each circuit, take off from runway 09, fly a free circuit and land on runway 09 in the same direction. Stay on the runway at **1 kt or less for at least 2 simulated seconds**, then shut down the engine. Keep records of aborted attempts, retries and pauses. [Acceptance flight protocol](docs/TESTING.md#3-final-acceptance-flight-manual-no-in-game-mission)

`npm run build` produces the full build when the local model cache is present and can produce a keyboard-only build when the models are absent. `npm run build:local` requires both models to pass checksum verification. Builds include third-party notices. The project owner determines the distribution license for the project. [Dependencies, model weights and licenses](docs/DEPENDENCIES.md)

## Left-hand yoke diagnostics (Phase 5)

The prepared workspace includes the gesture models. In the project environment above, run `npm run prepare:gesture` to verify them. Start the development server with `npm run dev -- --host 127.0.0.1 --port 4185 --strictPort --bypass-lock`, then open the [local gesture lab](http://127.0.0.1:4185/gesture-lab/) in desktop Chrome. On a fresh checkout, run `npm ci` first. The initial model download requires an internet connection. The lab uses local files at runtime and shares its tracking and calibration algorithms with the flight simulator.

Enable the camera, raise your left hand when prompted, and use a relaxed grip for the five calibration poses. Follow the prompts to tilt left and right and move up and down. Complete **10 rounds per test condition**. You can stop the camera at any time and copy the numeric report. The earlier Phase 5 acceptance record covers the two-hand prototype. A numeric report from a real camera is still pending for the left-hand version. [Verification record and test procedure](docs/verification/2026-12-03-phase-5.md)

## Project scope

GestureFlight is an independent browser flight simulator. The public feature descriptions of Jonny Leigh’s *JavaScript Flight Simulator* served as a reference for the world, airport, flight physics, cockpit and chase views, analog instruments, map, audio, saves, keyboard controls and settings. GestureFlight has its own code, documentation, models and interface artwork. Its webcam-based left-hand gesture recognition drives the AI Virtual Yoke.

For the final demonstration, the pilot starts the engine and sets the throttle with physical controls, then uses the left-hand yoke to steer, take off, fly a circuit, line up with the same runway and land. The pilot brakes to a stop with the keyboard. AI control takes effect after the pilot grants camera access and completes calibration. Turning it off restores full keyboard flight. The engine, throttle and brakes always use the physical controls.

**Free flight** is the normal operating mode. The circuit is a manually flown acceptance scenario. The pilot chooses the route and flies it without mandatory missions, checkpoints, leaderboards or autopilot. The live map follows the aircraft and can be opened while the simulation continues.

![Cockpit UI concept](diagrams/01-cockpit.png)

### Reading order

| File | Purpose |
|---|---|
| [SPEC.md](SPEC.md) | Canonical product requirements, feature parity and definition of done |
| [ARCHITECTURE.md](ARCHITECTURE.md) | System boundaries, interfaces, clocks, module layout and failure handling |
| [docs/FLIGHT_MODEL.md](docs/FLIGHT_MODEL.md) | Flight dynamics, runway, takeoff, stall, landing and numeric contracts |
| [docs/GESTURE_SPEC.md](docs/GESTURE_SPEC.md) | Left-hand Yoke, calibration, tracking, channel ownership and safety transitions |
| [docs/WORLD_MAP.md](docs/WORLD_MAP.md) | Procedural world, airport, LOD, live map and boundary behavior |
| [docs/UI_AUDIO_SAVE.md](docs/UI_AUDIO_SAVE.md) | Screens, controls, instruments, audio, storage and restore |
| [docs/TESTING.md](docs/TESTING.md) | Traceable tests, performance protocol and final human demo |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Ordered delivery gates and evidence requirements |
| [AGENTS.md](AGENTS.md) | Codex development rules, architecture guardrails and verification workflow |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Confirmed decisions, engineering defaults and risks to verify |
| [docs/REFERENCES.md](docs/REFERENCES.md) | Public references, provenance and third-party licensing checklist |
| [diagrams/README.md](diagrams/README.md) | Diagram index, editable SVG originals and PNG previews |

The normative technical documents are written in English to make the implementation and test contracts unambiguous. The original diagrams illustrate the design. Engineering parameters marked **baseline** or **target** are starting values for validation. The verification records report measured results separately. These parameters apply only to this simulator.
