# Verification, Test Matrix and Final Demo

**Status (2026-12-03):** Phase 5 has owner acceptance. Integrated flight supports exclusive AI directions, physical controls, tracking loss, explicit neutral reacquisition and the keyboard fallback. Production-subpath checks use a local model and synthetic video. See the [versioned Phase 6–8 evidence, all 42 test outcomes and 28 requirements](verification/2026-12-03-phase-6-8.md). The physical-camera measurements and human T40/T41 circuits still need operator evidence.

## 1. Test environment and reproducibility

Phase 0 establishes `npm ci`, `npm run typecheck`, `npm run lint`, `npm run test`, `npm run test:sim`, `npm run test:e2e`, `npm run build`, `npm run dev`, and `npm run preview` scripts. Use pinned dependency lockfile, fixed seed/config, mock clock and synthetic input/landmark fixture data. Browser tests use local static build with secure localhost. Automated runs must not depend on live camera, external API/CDN, or an operator; mock camera/model adapters for failure and lifecycle tests. Reserve real MediaPipe inference and human gestures for explicitly recorded device tests. No test-only autopilot/replay exposed in production UI. Test fixtures containing landmarks must be synthetic or deliberately recorded with consent; no identifiable video in repository. CI fails on compilation/build/test errors. Capture logs and screenshots only of non-sensitive UI; never persist camera imagery by default.

## 2. Requirements traceability

| Test | Req. | Level | Setup / procedure | Required result |
|---|---|---|---|---|
| T01 | F01,Q02 | E2E | Clean build, launch localhost and static subpath with AI OFF/network blocked after approved assets present | Intro and keyboard flight work; no model/camera request, no paid/remote dependency |
| T02 | F02,F17 | Unit/integration | Sample fixed coordinates for same seed twice and after reload; compare alternate seed | Same seed/version yields identical heights/surfaces; different seed varies landscape |
| T03 | F02,F03 | Integration/manual | Move across streamed chunks under all LODs | Terrain, water, hills, mountains, fixed cloud layer visible; no visible persistent seams; collision samples unchanged |
| T04 | F03,Q02 | Perf | Traverse ≥50 km, change LOD twice, reset twice | Mesh/cache/worker counts within configured budgets; resources released; no state teleport |
| T05 | F04,F06 | Unit/E2E | Spawn new flight; inspect gear clearance, runway geometry, markings/lights, model and control surfaces | Centered on defined runway; original high-wing model; same runway definition used by map/collision/renderer |
| T06 | F05 | Sim | Fly toward world edge at speed and oblique angle | Smooth bounded inward response; no escape/NaN/teleport under nominal flight |
| T07 | F07,Q01 | Unit | Test forces at zero speed, fixed velocity, known AoA, bank, positive/negative control inputs | Finite force directions/signs; no lift at rest; correct gravity/thrust/drag/lift and yaw conventions |
| T08 | F07,Q01 | Sim | Replay identical per-tick commands for fixed seed at render 30/60/120 Hz | Identical tick count for equal simulated duration and state within tolerance; render does not mutate core |
| T09 | F07 | Sim | Full throttle roll, rotate with positive pitch, climb; compare insufficient speed/power | Liftoff only when physical clearance/lift allows; no teleport; reasonable takeoff distance within runway |
| T10 | F07 | Sim | Bank left/right at speed, release controls, apply yaw | Correct directional response and finite coordinated turn; neutral surfaces; no velocity double-rotation or route steering |
| T11 | F07 | Unit/sim | Compare lift at same AoA/speed near ground and high AGL | Continuous bounded ground effect; higher lift near ground; no discontinuity at cutoff |
| T12 | F08,F16 | Sim/manual | Decelerate or increase AoA in air, then reduce AoA and increase power | Warning precedes ordinary stall, lift falls, aircraft loses altitude, recovery possible; no ground-only false warning; buzzer follows flag |
| T13 | F09 | Sim | Ground steering and brake at speed, release B, press brake at rest | Correct left/right yaw; brake dissipates velocity, never reverses; neutral on release; no airborne brake force |
| T14 | F09 | Sim | Safe approach and swept touchdown at defined runway | Pre-impact event logged with runway id/attitude/velocity; no ground penetration; remains controllable through rollout |
| T15 | F09,F18 | Sim/E2E | Excessive descent/bank, terrain strike, water strike; reset | Correct crash reason, freeze tick/time, no last-save overwrite, reset deterministic and clear inputs |
| T16 | F09,F07 | Sim/manual | Misaligned approach, advance power, climb again | Go-around possible; no forced landing or mission gate |
| T17 | F10,A05 | Unit/E2E | G held/repeated, toggle start/stop, R/F and slider, B holds/cancels | Single ignition edge, timed engine phase, smooth thrust, bounded/retained throttle, brake releases, no AI changes |
| T18 | F10,F16 | Sim/manual | Shut down airborne; restart after glide | No powered thrust when off; physically plausible glide; correct restart and audio |
| T19 | F11,F12,A03 | E2E/manual | Switch 1/2, drag look, wait 3 s then return; resize | Cockpit pilot-eye and chase follow state; six-pack hidden in chase; view returns; yoke follows applied command |
| T20 | F13,F14 | Unit/E2E | Feed known snapshot, rotate/accelerate/climb in sim | All six dials, secondary controls and indicators correspond to readout/units; correct heading wrap and saturation |
| T21 | F15 | Unit/E2E | Known projection coordinates, heading, pan/zoom/inverse, follow | Correct map/airport alignment and marker orientation, scale, world coverage |
| T22 | F15,A05 | E2E/manual | Open M while moving with engine on, operate controls and drag/zoom | Tick/time and marker advance; map open does not pause; manual pause freezes; resume/return preserves state |
| T23 | F16 | Unit/manual | State-driven fake audio and real listening | Crank, idle, running, shutdown, wind, stall buzzer, ground rumble; correct scaling, mute/pause, no duplicated nodes |
| T24 | F17 | Integration/E2E | Save stationary and airborne states, reload, Continue | Same seed, position/orientation/velocity/engine/throttle/settings; restored paused, neutral, explicit resume |
| T25 | F17,Q02 | Unit/E2E | Corrupt JSON, unknown schema, incompatible world, storage denied/quota | Clear recovery, no partial restore, keyboard available, prior valid save not overwritten with crash |
| T26 | F18,Q01 | E2E | Intro/start/continue/settings/pause/reset/crash; hide tab for 10 s | No catch-up after pause/hidden; pause reasons preserved; reset clears held inputs and jobs |
| T27 | F19,A05 | E2E | Keyboard flight with all key controls; repeat keys; blur while held | Full directions and other actions; spring-return and key clearing; no stale brake or engine double toggle |
| T28 | A01,Q02 | E2E | Fresh install, consent allow/deny/dismiss, cancel while pending, switch OFF | AI preferred but no request until action; keyboard fallback; late stream disposed; AI OFF frees resources |
| T29 | A02,Q02 | Unit/manual | Replay landmarks, real camera in varied lighting; swap hands, mirrored preview, occlusion | Correct hand identity and 21-point interpretation, no inference from x-order alone; stale/ambiguous results invalid |
| T30 | A03,A06 | Unit/manual | Neutral, left/right turn, pull/push, combined axis, varying distance | Correct signs and monotonicity, calibration thresholds and cross-talk below gate; no pitch fabricated from absolute depth |
| T31 | A03,A06 | Unit | Irregular timestamps, dead zone, noise, sudden changes, stale frames | Bounded finite filtering, correct elapsed time, no queue buildup, no abrupt jumps on regrip |
| T32 | A04,A05 | Integration | AI ground and airborne state, inject keyboard direction + physical throttle/brake/ignition | Exclusive AI directions, automatic steering/roll/yaw routing, physical commands still valid |
| T33 | A04,F09 | Sim/manual | Rotate yoke at low/high ground speed, liftoff, touchdown | Ground steering, pitch for takeoff, smooth regime blend; airborne bank-based yaw; no manual direction switch |
| T34 | A06,Q02 | Unit/E2E | Left hand lost while right remains, or both hands lost | Hold ≤120 ms, neutral by 350 ms, pause by 500 ms; no auto-resume after pause |
| T35 | A06,A05 | Unit/manual | Left hand stays engaged while right enters, leaves, or holds a physical key beyond 3 s | Direction remains continuous and independent, physical controls still act, right hand alone cannot steer |
| T36 | A01,A06 | E2E | Switch mode midflight; camera/worker fatal; resume with off-center grip | State preserved, paused, no direction until ready/neutral; explicit resume/fallback; no late async commit |
| T37 | Q01,Q02 | Unit/integration | NaN/Infinity, invalid control range, bad dt, long frame gap, context loss | Rejection or safe pause; last finite snapshot retained; no unbounded steps or position change |
| T38 | Q02,A02 | Integration/perf | Run 15 min, switch AI 5 times, reset 3 times, simulate slow inference | Queue ≤1 active + 1 pending; released frames/tracks/workers; bounded graph and terrain caches |
| T39 | Q02 | E2E/manual | Inspect network requests and storage with camera active; deny microphone | No outbound frames/landmarks or raw persistence; audio input never requested; local assets only for inference |
| T40 | Q03,F01–F19 | Human + sim | Keyboard full free-flight circuit at Medium LOD; record route, save and audio evidence | Same-runway liftoff/landing/stop; all baseline functionality demonstrable without AI |
| T41 | Q03,A01–A06 | Human | Three consecutive AI full circuits at Medium LOD, physical controls only for non-direction | Same runway return and stop each time, AI direction during ground and air, no hidden assistance or keyboard directions |
| T42 | Q03,Q02 | Perf/manual | Reference machine + normal lighting, 15 min active flight and labeled gesture trials | Performance and accuracy measured per §4; target result or explicitly unresolved failure |

All test thresholds below refer to game simulation only. `F01–F19` and `A01–A06` ranges denote every ID in the range. Additional regression tests should be added for each defect. Use exact equality for deterministic integer/seed state; floating tolerances justified per physical quantity (initial 1e−6 for pure math, 1e−4 m for same-runtime replay position). Do not broaden tolerance just to obtain a pass.

## 3. Final acceptance flight (manual, no in-game mission)

![Same-runway circuit](../diagrams/08-live-map-circuit.png)

Set seed and Medium LOD; spawn GF01 runway 09 (eastbound), engine off, throttle zero. Start AI from intro after consent, calibrate, engage left-hand yoke; verify preview and live marker. Run the same sequence first in keyboard mode as baseline. Use the keyboard for physical non-direction actions in AI mode only. Hold a left-hand deflection while using the right hand to adjust throttle for more than three seconds. Verify continuity as the right hand enters and leaves the frame. A pause is acceptable and logged; no teleport or forced flight. Suggested left circuit: east departure, north crosswind, west downwind, south base, east final. No mandatory waypoints or fixed timing. The map is navigation context; no automatic guidance or checkpoint scoring.

| Stage | Human action | Evidence |
|---|---|---|
| 1 | Start engine with G/button; release brake, set power | Engine transitions, physical throttle, matching sound |
| 2 | Use left-hand steering on runway; pull to rotate | Ground roll then liftoff event; no keyboard direction |
| 3 | Climb, make manual turns and fly around field | Live map shows actual trajectory leaving departure and returning via a circuit; no autopilot |
| 4 | Reduce throttle using physical input; use yoke for approach | Altitude/speed/attitude change; live map, physical engine state |
| 5 | Align with same runway, flare/touch down using yoke | Pre-contact event, same runway id and direction, no crash |
| 6 | Steer through landing roll, brake, reduce power, stop engine | On-ground stop and shutdown; save state works |

Proposed demonstration pass criteria (initial game targets; verify/tune during physics gate): departure on `GF01:09/27`, runway 09 heading; actual ground-to-air transition and manual free-flight circuit observable in debug trajectory or operator/video-free observer record; return touchdown on same runway and direction. Pre-contact position within runway bounds, cross-track ≤15 m, heading error ≤15°, abs(bank) ≤10°, pitch between −2° and +12°, downward speed ≤3 m/s, no crash. Touchdown speed target around 55–74 kt after model tuning; record actual speed, reject flight if physically invalid or over the selected validated game envelope. Do not impose an incompatible hard minimum lower than stall without evidence. Stop within runway at ≤0.5144 m/s (1 kt) for ≥2 simulated seconds, then ignition off. Human must actually fly all segments; no replay/auto route/position editing. Three consecutive successful AI circuits are the final gate. Document retries, pauses, calibration failures, and observed user comfort. If the demo fails, report which stage and reproduce; do not call it complete.

## 4. Performance and AI evaluation protocol

Reference hardware is the user's actual desktop/laptop and webcam; record CPU/GPU/RAM, OS, browser version, camera resolution/frame rate, lighting, LOD, viewport, app/model version, CPU/GPU delegate and whether worker fallback used. Do not assume a specific Mac configuration. Warm up 30 s, then measure ≥15 min flight with active inference and map/LOD interactions; also measure keyboard-only baseline. Use `performance.now()` and frame/physics timestamps. Report median FPS from frame intervals and 1% low (1000 divided by P99 frame interval in ms); render target median ≥55, 1% low ≥30. Report actual physics tick count vs simulated time, dropped debt and long frame stalls. Inference rate counts fresh accepted model results/sec during tracking; target median ≥20 Hz; count dropped frames/invalid samples. Latency = main-thread frame-acquisition/queue timestamp to first physics application of that sample, not full photon-to-display latency; collect ≥1,000 valid active samples, compute P50/P95, target P95 ≤150 ms. Report active coverage and invalid/drop rate, don't select only fastest samples. If timestamps cross worker contexts, echo original app timestamp; don't subtract unrelated time origins. Measure real camera-to-display separately only if calibrated instrumentation available.

Gesture validation: label expected neutral/grip/release/pull/push/left/right/combined across ≥10 trials per operator/session, at least 3 operators if feasible, varied lighting/distances. Use event-level confusion matrix for grip and false-engagement trial rate, not frame count inflated by repeated frames; report class-wise precision/recall, counts, sign correctness, neutral jitter P95, inactive-axis median abs value, usable range, recovery delay. Target grip accuracy ≥95%, false engagement ≤5%, correct sustained direction sign ≥95%, neutral P95 ≤0.10, isolated inactive-axis median ≤0.15, calibrated pitch range ≥±0.7, zero AI throttle/ignition/brake commands. Record how trials labeled, any exclusion and reason. Track hand-loss grace/pauses and actual deadlines. Intentional physical adjustment test includes brake/throttle/ignition while the right hand leaves the camera and the left hand stays engaged. Verify permission denial and camera loss. Three-operator target can be deferred with explicit owner approval and one-operator limitation, not silently described as passed across multiple users.

Resource checks: log counts of active chunks/tiles, GPU geometries/textures, active worker, MediaStream tracks, pending frames, audio graph nodes; after repeated toggles/resets counts return to expected baseline; no monotonic leak in 15 min. Browser memory tools where available; record limitations. Network/storage audit verifies no frames/landmarks uploaded or persisted and no microphone request. Non-camera numeric diagnostics opt-in and bounded (e.g., 10 Hz ring buffer for 15 min). Do not collect sensitive video for CI or publish camera screenshots without explicit consent.

## 5. Evidence template

Create `docs/verification/<date>-<phase>.md` with commit hash, commands, environment, seed, configuration and dependency versions. Include table `Test ID | PASS/FAIL/NOT RUN | observed result | evidence path | issue`. Record exact logs, test summary and relevant numerical outputs; include original non-sensitive screenshots if useful. Human tests include circuit run ids, input mode timeline, pre-contact event and final stop evidence. Each failure gets a reproduction and next action. No placeholders, fabricated data, waived requirements or test removal to reach release. Review trace matrix and release blockers before marking phase complete.
