# AI Gesture Recognition and Virtual Yoke

Requirements A01–A06, F19. This is the only new major input subsystem. The identified physical left hand provides both directional axes. The right hand can operate physical inputs throughout setup and flight. No AI commands for throttle, ignition or brake. Pitch uses the left palm base’s vertical offset from the left shoulder, normalized by image height. The system must never claim metric 3D position from per-hand relative world landmarks.

## 1. Controls and mode ownership

Default preference AI ON on first visit; explicit Start / Enable Camera user action and browser permission are necessary. Until ready, no AI controls are applied. Intro offers direct Keyboard Flight without camera. A saved preference OFF remains OFF until changed. Mode toggle is always accessible; if AI OFF, stop webcam tracks, inference, preview and worker. Physical means existing keyboard keys or clickable on-screen buttons, not a requirement for custom hardware.

| Key / UI | Keyboard mode | AI mode |
|---|---|---|
| W / S | Pitch down / up (spring return) | Ignore directional keys |
| A / D | Roll left / right; also ground steering | Ignore directional keys |
| Q / E | Rudder left / right; also ground steering | Ignore directional keys |
| Left-hand yoke | Not applied | Tilt left/right for roll, raise for nose up, lower for nose down |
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
| AI | Ground | AI palm height relative to left shoulder | Neutral on wheels; blend in at liftoff | AI yoke rotation → steering + bounded ground rudder |
| AI | Air | AI palm height relative to left shoulder | AI rotation | Coordinated rudder derived from AI bank/roll and flight state; no keyboard direction |
| Keyboard | Ground | W/S | A/D surface input; ground steering uses A/D or Q/E, Q/E overrides A/D if held | Q/E rudder/steering, otherwise A/D steering |
| Keyboard | Air | W/S | A/D | Q/E yaw |

Never add keyboard pitch/roll/yaw to active AI axes. Brake/throttle/engine stay independent and are always physical. Coordinated yaw only reduces sideslip and helps follow bank-induced turning. Suggested desired yaw/turn response bounded by `g*tan(bank)/max(V, Vmin)` and a sideslip feedback term, with actual airspeed, roll and yaw rate; route as rudder command, never directly set heading or velocity. Blend ground/air directional channels over 200 ms after validated contact change, with hysteresis defined in the flight model. Keep physical control inputs operable throughout. This assistance is not autopilot or route following.

## 2. Camera and inference pipeline

- Request `getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }, audio: false })` from a user gesture, with appropriate fallback constraints; never request microphone. Secure localhost or HTTPS. Do not request a camera when user chose keyboard or toggled OFF.
- Use pinned `@mediapipe/tasks-vision` Hand Landmarker in VIDEO mode with `numHands: 2`. Use 0.5 for detection, presence and tracking confidence. Run Pose Landmarker Lite on the same frame and timestamp. Accept subject-left shoulder (landmark 11) at visibility ≥0.5 within the frame. Validate changes against the grip and identity fixtures. Bundle approved model and WASM locally or document license-approved setup. Do not use unpinned CDN `latest` in production.
- Each result provides landmarks, handedness, timestamp, validity and frame sequence. Convert normalized 2D x/y to pixel or aspect-corrected coordinates before measuring angle or length. Use world landmarks for intra-hand shape/orientation features only; per-hand origins are not a shared metric global coordinate system.
- Mirror preview for user comfort. Convert coordinates and handedness exactly once; test user-left and user-right on mirrored and non-mirrored preview. Raw inference may use unmirrored video, then map to a pilot-centric coordinate frame. Do not infer hand identity from x order alone; match handedness, previous track centroid and plausible motion, handle swaps/crossing. Reject third-person hands or ambiguous extra detections rather than switching identities abruptly.
- Worker pipeline, bounded frame queue and session epoch as in [Architecture](../ARCHITECTURE.md). No raw frames in logs, storage or telemetry. At most latest/pending frame. Close transferable frames after use. Report permission denied, no camera, camera busy, stopped track, worker failure, unsupported environment, model failure and poor lighting in UI.

## 3. Feature extraction, grip and neutral calibration

Identify the physical left hand by asking the pilot to raise it. The worker processes unmirrored camera frames. Match the Tasks subject-left label from the first setup step onward, independently of right-hand height, position or visibility. Mirroring affects only presentation. Validate wrist and MCP landmarks (0, 5, 9, 13, 17), scale, track continuity and finger flexion on that hand. Reject an ambiguous match. Only the tracked left hand supplies grip, tilt, height and direction. The right hand may enter or leave at any time.

The flight settings wizard replaces the cockpit for the whole setup. The mirrored live camera shows both detected hand shapes, mint for the controlling left hand and amber for the display-only right hand. If a hand leaves the image its overlay disappears. The animated demonstrator on the right shows both hands at every step. Use a mirrored front view for all steps, with vertical arrows for raising and lowering. After left-hand identification, capture the five poses automatically. The left- and right-tilt steps evaluate the calibrated angle irrespective of wrist height. After ten seconds the same step keeps collecting and also offers a manual restart. Return to the paused start/flight page after the final calibration sample and focus the enabled Start/Resume button.

Calibration wizard: hold the left palm base near left shoulder height in a comfortable neutral tilt. Show the camera, detected hands and two horizontal pitch boundaries. Collect at least 0.8 s and eight valid frames of neutral grip. Use robust window statistics. Allow several fingertips to extend slightly past the border while requiring the wrist and palm anchors to remain visible. Record neutral angle `theta0`, palm-base-to-shoulder offset `h0` as a fraction of the camera frame height, palm shape, and a confidence summary. Then guide raising and lowering the left wrist at comparable tilt, and left/right rotation to establish sign and comfortable range. Capture robust center estimates of endpoint height changes and verify monotonic separation from neutral. Use baseline endpoints of 2% of frame height and 7° of rotation relative to neutral. Separate the ordinary fluctuation of individual frames from uncertainty in the estimated center. Learn vertical and roll scatter during neutral. For a noisy hold, compare the centers of the earlier and later observations, allow 5–10% fluctuations about a stationary center and gather at least ten samples spanning 1.1 s at neutral or 0.7 s at an endpoint. Both halves must support left wrist travel in the requested vertical direction. Display the target during capture. Collect each endpoint over at least 300 ms and four valid samples. Allow gaps up to 500 ms between valid calibration samples. A longer loss clears the current window. The pilot may continue the step as soon as tracking returns. Confirm a single unambiguous left-hand label. A right-hand-only frame may be displayed but cannot confirm identity or contribute a calibration sample. If user's comfortable motion does not produce distinct signals, prompt reposition/recalibration and allow keyboard. The version 4 profile is session-local. Restarting the camera or changing resolution requires fresh calibration.

## 4. Continuous mapping

For roll, measure the vector from the left wrist to the mean of the four finger MCPs in mirrored, aspect-corrected pilot coordinates (+x right, +y up). Its tilt is `theta = atan2(-dx, dy)`. Wrap the difference from the calibrated neutral angle, then normalize against the corresponding left or right endpoint. Tilting the knuckles left produces left roll and left ground steering.

For pitch, subtract left palm-base y (hand landmark 0) from left shoulder y (pose landmark 11) in normalized camera coordinates. A positive offset raises the nose. Filter the offset, then return zero at absolute offsets up to 0.06 and linearly normalize the measured excursion to 1 at 0.20. Holding an offset sustains the selected level. The shoulder marker and the two guides for entering the first pitch level from neutral share the camera coordinates used by the algorithm. When the shoulder is missing, clear pitch history and command neutral through the actuator filter. A fresh shoulder restores the current pitch target. Wrist tilt still controls steering or roll.

Estimate pitch and roll in camera units before normalization. Use the recent samples and measured neutral scatter to suppress fluctuations around a held position, including a partially deflected yoke. Consistent displacement and settled poses can take a shorter path than ambiguous variation. A missing or invalid current observation immediately releases the estimator history. The diagnostic page exposes the instantaneous axes and the flight-equivalent filtered response.

`deadzone(x,d) = 0 if abs(x)<=d else sign(x)*(abs(x)-d)/(1-d)`. Apply to roll after normalization, baseline d=0.08. The shoulder-relative band supplies the pitch deadzone. Track signed levels independently after normalization and roll deadzone compensation. Roll levels are −3 through +3 and pitch levels are −2 through +2. Zero is neutral on either axis. The six active lateral and four active vertical levels give 24 simultaneous directional pairs. Their targets are roll level / 3 and pitch level / 2. Change levels when the measured input crosses the midpoint by another 0.12 of a step. A motion can cross several levels in one frame. From neutral, the first vertical level engages at about 10.3% of frame height above or below the shoulder and releases on return to about 8.7%. The cockpit displays signed wrist tilt in degrees, signed palm height in percent of frame height, and each selected target level. Smooth independently using time-aware EMA `alpha=1-exp(-dt/tau)`, `tau=0.08–0.12 s` as initial value; measure latency/jitter trade-off. Clamp and limit slew (initial 4 normalized units/s). Use monotonic frame timestamp, reset filters at calibration, mode switch and resume; do not integrate late results. Each fresh valid left-hand pose with a visible shoulder supplies both axes, including a centered or reversed pose directly after a missed detection. Reacquisition after a full fade blends from zero toward the levels selected from the current pose with fresh hysteresis state. Initial direction acquisition after Start/Resume accepts the first valid left-hand pose at any tilt. Allow combined roll and pitch; no exclusive single gesture class. Both modeled cockpit hands grip the visual yoke and follow its applied rotation and translation in keyboard and AI modes. The virtual right grip remains visible when the real right hand operates the keyboard. The separate preview can show raw/filtered values for debugging.

## 5. Tracking lifecycle and physical controls

| State | Conditions / outputs |
|---|---|
| OFF | Keyboard owns direction; camera and worker disposed |
| INITIALIZING | Camera consent + model loading; paused, no direction authority |
| CALIBRATING | Neutral/extent samples collected; paused |
| READY | Current camera and model ready, calibration complete. Start/Resume is available regardless of the current hand pose or visibility |
| AWAITING_FIRST_HAND | After explicit Start/Resume, the simulation runs with neutral controls until the first valid left-hand frame captured after the command. Blend from zero toward the current shoulder-relative height and tilt |
| ENGAGED | Valid, fresh left-hand grip; apply normalized AI direction |
| GRACE | Left hand lost or invalid frame; hold last value ≤120 ms from last valid frame, then ramp direction toward zero by 350 ms |
| WAITING_FOR_HAND | Left hand missing, ambiguous or invalid beyond the fade interval. Flight keeps running with neutral direction until a valid grip returns |

All loss deadlines use monotonic wall time since the last valid left-hand sample. Hold the last command up to 120 ms and fade to neutral by 350 ms. Flight continues for any duration of hand absence, including when only the right hand is visible. Engine, throttle and brake controls remain available throughout. Camera revocation, worker failure, a hidden tab or a mode change pauses flight.

On a fresh valid sample, smooth from the actual remaining command toward the new tilt and shoulder-relative height. A 120 ms gap starts the output fade and keeps the controller receptive to the next sample. After a full fade, limit the first correction to one 30 Hz frame of slew. The same filter serves the flight controls and diagnostic readout. After a manual pause, resume explicitly with the button or P/Esc. System faults must be resolved first. A ready camera and completed calibration enable the same start sequence in AI mode. Keyboard fallback is a separate explicit switch. Mode change retains state, clears held direction/brake, pauses while new input is prepared. On reset, neutral filters and new session epoch; saved camera preference is not permission or engagement.

## 6. Feasibility and acceptance

Before flight integration, build a standalone diagnostic page (dev-only) with webcam preview, left-hand grip confidence, raw/filtered roll and pitch, palm-shape confidence, FSM and timestamps. Test at least three operators if available; otherwise log one operator as a limitation and repeat in different lighting/camera distances. For each session, calibrate and repeat ≥10 neutral, left, right, up, down, combined, release and regrip trials. See [Testing](TESTING.md). Verify correct sign, monotonicity, range and low cross-talk: baseline median absolute inactive-axis command ≤0.15 at isolated motion; neutral P95 absolute axis ≤0.10; no sustained drift; usable pitch range at least ±0.7 during calibration validation, correct sign ≥95% of labeled sustained trials. Test fore/aft size changes at a fixed image height as a pitch-isolation case. All numeric thresholds are initial engineering gates, not completed measurements.
