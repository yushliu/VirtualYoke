# AI Gesture Recognition and Virtual Yoke

Requirements A01–A06, F19. This is the only new major input subsystem. The user's two hands act as an imaginary physical yoke. No AI commands for throttle, ignition or brake. A normal monocular webcam cannot reliably measure absolute hand-to-camera distance; the proposed depth estimator must pass the feasibility gate before integration. The system must never claim metric 3D position from per-hand relative world landmarks.

![Two-hand gestures](../diagrams/04-virtual-yoke.png)

## 1. Controls and mode ownership

Default preference AI ON on first visit; explicit Start / Enable Camera user action and browser permission are necessary. Until ready, no AI controls are applied. Intro offers direct Keyboard Flight without camera. A saved preference OFF remains OFF until changed. Mode toggle is always accessible; if AI OFF, stop webcam tracks, inference, preview and worker. Physical means existing keyboard keys or clickable on-screen buttons, not a requirement for custom hardware.

| Key / UI | Keyboard mode | AI mode |
|---|---|---|
| W / S | Pitch down / up (spring return) | Ignore directional keys |
| A / D | Roll left / right; also ground steering | Ignore directional keys |
| Q / E | Rudder left / right; also ground steering | Ignore directional keys |
| Dual-hand yoke | Not applied | Roll left/right, pull pitch up, push pitch down |
| R / F or + / − throttle buttons | Hold to increase/decrease throttle | Same |
| Throttle slider | Set throttle [0,1] | Same |
| G / Engine button | Toggle engine start/stop | Same |
| B / Brake button | Momentary ground brake | Same |
| M / Map button | Toggle map, no pause | Same |
| 1 / 2 | Cockpit / chase | Same |
| P / Esc / Pause button | Pause/resume via explicit confirmation | Same |
| V / AI toggle | Switch to AI; pause and calibrate | Switch to keyboard; pause and release camera |

W/S follows the reference README's explicit direction. All key choices are documented and may be remappable through a later approved feature; avoid conflict with browser shortcuts and text field focus. `G` remains ignition, never AI. Default physical throttle rate 0.35/s (about 2.9 s from idle to full); preserve absolute throttle when released. Opposing keys cancel. Keyboard events must not trigger while typing or when an interactive element consumes them; ignore repeated edge keydowns; clear held input on blur, visibility change, mode switch, lost pointer capture. Brake on ground only. Pointer holds must use pointer capture and release on up/cancel/blur. Button action and key action use the same underlying command path.

### Routing truth table

| Mode | Contact | Elevator/pitch | Aileron/roll | Rudder/yaw & steering |
|---|---|---|---|---|
| AI | Ground | AI push/pull | Neutral on wheels; blend in at liftoff | AI yoke rotation → steering + bounded ground rudder |
| AI | Air | AI push/pull | AI rotation | Coordinated rudder derived from AI bank/roll and flight state; no keyboard direction |
| Keyboard | Ground | W/S | A/D surface input; ground steering uses A/D or Q/E, Q/E overrides A/D if held | Q/E rudder/steering, otherwise A/D steering |
| Keyboard | Air | W/S | A/D | Q/E yaw |

Never add keyboard pitch/roll/yaw to active AI axes. Brake/throttle/engine stay independent and are always physical. Coordinated yaw only reduces sideslip and helps follow bank-induced turning. Suggested desired yaw/turn response bounded by `g*tan(bank)/max(V, Vmin)` and a sideslip feedback term, with actual airspeed, roll and yaw rate; route as rudder command, never directly set heading or velocity. Blend ground/air directional channels over 200 ms after validated contact change, with hysteresis defined in the flight model. Keep physical control inputs operable throughout. This assistance is not autopilot or route following.

## 2. Camera and inference pipeline

- Request `getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }, audio: false })` from a user gesture, with appropriate fallback constraints; never request microphone. Secure localhost or HTTPS. Do not request a camera when user chose keyboard or toggled OFF.
- Use pinned `@mediapipe/tasks-vision` Hand Landmarker in VIDEO mode with `numHands: 2`. Use 0.5 for detection, presence and tracking confidence. Validate changes against the grip and identity fixtures. Bundle approved model and WASM locally or document license-approved setup. Do not use unpinned CDN `latest` in production.
- Each result provides landmarks, handedness, timestamp, validity and frame sequence. Convert normalized 2D x/y to pixel or aspect-corrected coordinates before measuring angle or length. Use world landmarks for intra-hand shape/orientation features only; per-hand origins are not a shared metric global coordinate system.
- Mirror preview for user comfort. Convert coordinates and handedness exactly once; test user-left and user-right on mirrored and non-mirrored preview. Raw inference may use unmirrored video, then map to a pilot-centric coordinate frame. Do not infer hand identity from x order alone; match handedness, previous track centroid and plausible motion, handle swaps/crossing. Reject third-person hands or ambiguous extra detections rather than switching identities abruptly.
- Worker pipeline, bounded frame queue and session epoch as in [Architecture](../ARCHITECTURE.md). No raw frames in logs, storage or telemetry. At most latest/pending frame. Close transferable frames after use. Report permission denied, no camera, camera busy, stopped track, worker failure, unsupported environment, model failure and poor lighting in UI.

## 3. Feature extraction, grip and neutral calibration

Use robust palm center from wrist and MCP landmarks (0,5,9,13,17). Let `L`, `R` be pilot-left/right centers in an aspect-corrected pilot-centric image frame (+x pilot-right, +y upward). Grip is a relaxed closed/semi-closed hand imitating a yoke, not a tightly occluded fist. Evaluate finger flexion using joint angles/distance ratios relative to palm scale; require a stable grip classification, confidence and valid separation. Avoid a generic fist gesture being interpreted as engine/brake/start. The explicit mode button is the only AI activation switch. Grip controls whether direction tracking is engaged within AI mode.

The flight settings wizard replaces the cockpit for the whole setup. Show the mirrored live camera on the left and an animated demonstrator on the right. Use a side view for pull/push and a mirrored front view for other steps. After left-hand identification, capture the five poses automatically. After ten seconds the same step keeps collecting and also offers a manual restart. Return to the paused start/flight page after the last valid sample.

Calibration wizard: position both hands near chest height, comfortable yoke width, not too near camera. Show live camera/skeleton and guide box. Collect at least 0.8 s and eight valid frames of neutral grip. Use robust window statistics. Allow minor fingertip clipping while requiring a visible wrist and palm anchors. Record neutral angle `theta0`, projected palm scales `sL0,sR0`, center separation `d0`, and a confidence summary. Then guide deliberate pull toward body and push toward camera at comparable orientation, and left/right rotation to establish sign and comfortable range. Capture robust center estimates of endpoint scale changes and verify monotonic separation from neutral. Use baseline endpoints of 2% projected size change and 7° of rotation relative to neutral. Separate the ordinary fluctuation of individual frames from uncertainty in the estimated center. Learn palm-scale and roll scatter during neutral. For a noisy hold, compare the centers of the earlier and later observations, allow 5–10% fluctuations about a stationary center and gather at least ten samples spanning 1.1 s at neutral or 0.7 s at an endpoint. Both halves must support simultaneous bilateral travel in the requested depth direction. Display the target during capture. Collect each endpoint over at least 300 ms and four valid samples. Allow gaps up to 500 ms between valid calibration samples. A longer loss clears the current window. The pilot may continue the step as soon as tracking returns. To identify left, accept either the single raised hand or the higher wrist when both hands are visible and clearly separated in height. If user's comfortable motion does not produce distinct signals, prompt reposition/recalibration and allow keyboard. Profiles versioned per camera/resolution/mirroring; check compatible on restore, never auto-engage stale profile.

## 4. Continuous mapping

**Roll:** `theta = atan2(R.y - L.y, R.x - L.x)` in pilot coordinates (with the pilot-right hand on the right). With +y up, right hand lower implies clockwise rotation and right roll, so `rollRaw = clamp(-wrap(theta-theta0)/thetaRange, -1,1)`; independently calibrate left/right extrema (initial 30°). Verify signs with actual camera orientation. No roll inferred if hands cross, separation too small or identity ambiguous.

**Pitch:** pulling toward the body away from the camera means projected hand scales decrease; pushing toward the camera increases scale, assuming camera in front of user. Estimate scale for each hand from median distances across robust MCP/wrist palm landmarks (avoid curled fingertips). Define `zProxy = median(log(sL/sL0), log(sR/sR0))`; two hands only, use calibrated push/pull extrema and orientation stability. Pitch up = pull (negative zProxy) → positive pitch, pitch down = push → negative pitch. Do not equate changes in screen y with depth. Cross-check projected separation `d/d0` when arms maintain grip width, hand orientation and relative scale consistency; pure roll and lateral translation should not create a large pitch signal. Use relative world coordinates for finger/pose normalization only. Reject ambiguous foreshortening, camera motion, one-hand scale outlier or large yaw of hand plane. Ambiguity leads to hold/neutral/loss policy, not speculative control. If webcam sits at a different angle, wizard must explicitly verify direction. Alternative mappings (e.g., vertical offset or external depth camera) require user approval; they are not V1 default.

Estimate pitch and roll in camera units before normalization. Use the recent samples and measured neutral scatter to suppress fluctuations around a held position, including a partially deflected yoke. Consistent displacement and settled poses can take a shorter path than ambiguous variation. A missing or invalid current observation immediately releases the estimator history. The diagnostic page exposes the instantaneous axes and the flight-equivalent filtered response.

`deadzone(x,d) = 0 if abs(x)<=d else sign(x)*(abs(x)-d)/(1-d)`. Apply after normalization, baseline d=0.08. Smooth independently using time-aware EMA `alpha=1-exp(-dt/tau)`, `tau=0.08–0.12 s` as initial value; measure latency/jitter trade-off. Clamp and limit slew (initial 4 normalized units/s). Use monotonic frame timestamp, reset filters at calibration, mode switch and resume; do not integrate late results. Grip hysteresis: engage after 300 ms of valid neutral grip, exit after 100–150 ms of invalid grip; tune against labeled sequences. Allow combined roll and pitch; no exclusive single gesture class. Visual yoke rotates and translates according to *applied* command; separate preview can show raw/filtered values for debugging.

## 5. Tracking lifecycle and physical adjustment

![Tracking state machine](../diagrams/06-tracking-state.png)

| State | Conditions / outputs |
|---|---|
| OFF | Keyboard owns direction; camera and worker disposed |
| INITIALIZING | Camera consent + model loading; paused, no direction authority |
| CALIBRATING | Neutral/extent samples collected; paused |
| READY | Valid profile, neutral grip required; no applied direction until explicit Resume/Start |
| ENGAGED | Valid, fresh dual grip; apply normalized AI direction |
| GRACE | One/both lost or invalid frame; hold last value ≤120 ms from last valid frame, then ramp direction toward zero by 350 ms |
| ADJUSTING | Exactly one hand remains confidently tracked, and a physical throttle/engine/brake interaction occurs during grace; no new inferred direction; finite hold/ramp still applies |
| TRACKING_PAUSED | Deadline reached, camera/worker fault, ambiguous identity or both lost beyond timeout; pause simulation, visible reason, neutral direction |
| REACQUIRE | Valid neutral dual grip stable ≥300 ms; smoothly regain authority; after tracking pause require explicit Resume |

**Time rules:** all timeouts measured against monotonic wall time and the last valid dual-hand frame. Ordinary loss: pause by 500 ms. The physical-control exception allows a maximum of 3 s from first loss only if a single hand is still valid and a recognized physical non-direction action occurs before the ordinary deadline; it does not refresh indefinitely with repeated key presses. If both hands disappear, no adjustment exception; pause by ordinary deadline. Camera revoked/ended, worker fatal, hidden tab or mode switch pauses immediately. If an interaction causes both hands to leave, pausing is expected. Grace and adjusting never freeze the last nonzero command for the whole interval: hold only 120 ms, then neutral by 350 ms. Retain engine and throttle setpoint; momentary brake follows the physical button. Releasing one hand is not single-hand steering. A user may briefly release a hand to operate controls, then regrip; if longer is required, pause and resume. This resolves two-handed operation without treating tracking failure as intentional forever.

For short grace recovery, require stable, plausible dual grip and blend to current filtered input over ~200 ms; reject a jump or request neutral reacquisition if necessary. For any actual pause, do not auto-resume just because hands are visible. Resume button or P/Esc confirmation plus valid neutral grip is required, then blend from neutral; keyboard fallback is a separate explicit switch. Mode change retains state, clears held direction/brake, pauses while new input is prepared. On reset, neutral filters and new session epoch; saved camera preference is not permission or engagement.

## 6. Feasibility and acceptance

Before flight integration, build a standalone diagnostic page (dev-only) with webcam preview, both grip confidences, raw/filtered roll and pitch, proxy confidence, FSM and timestamps. Test at least three operators if available; otherwise log one operator as a limitation and repeat in different lighting/camera distances. For each session, calibrate and repeat ≥10 neutral, left, right, pull, push, combined, release and regrip trials. See [Testing](TESTING.md). Verify correct sign, monotonicity, range and low cross-talk: baseline median absolute inactive-axis command ≤0.15 at isolated motion; neutral P95 absolute axis ≤0.10; no sustained drift; usable pitch range at least ±0.7 during calibration validation, correct sign ≥95% of labeled sustained trials. If depth proxy fails, improve feature validation or ask for product decision rather than pretending the monocular output is actual depth. All numeric thresholds are initial engineering gates, not completed measurements.
