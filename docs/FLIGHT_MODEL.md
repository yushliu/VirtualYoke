# Flight Model and Aircraft Engineering Specification

Educational, realistic-feeling trainer model; not validated for real flight. This document proposes an independent dynamics model rather than reproducing the reference implementation. Preserve physical behaviors, not exact undocumented coefficients. Requirements: F06–F10, Q01.

![Axes and flight forces](../diagrams/05-flight-physics.png)

## 1. Aircraft and model depth

One original high-wing, single-engine propeller aircraft, fixed tricycle landing gear, animated propeller and control surfaces, cockpit and exterior geometry built from licensed Three.js primitives. Registry accepts `AircraftDefinition` with mass, reference wing area, wingspan, inertia or rate-response parameters, drag/lift curves, thrust/RPM model, gear points, cockpit eye transform and control limits. Renderer cannot provide physics constants.

Use a simplified coupled translational and rotational model (six state degrees of freedom, simplified aerodynamic moments, not a certified full aircraft model). Inputs represent elevator, aileron and rudder deflections, not direct location changes. Neutral inputs return surfaces to center; trim/damping provide a forgiving response, not altitude or heading hold. An attitude-rate response or bounded torque controller is acceptable if it preserves the forces, airspeed dependence, stall, turning and control authority below. Do not replace the core with direct camera movement, constant-speed flight, or route automation.

### Initial calibration values (baseline, not measured specifications)

| Parameter | Initial value / tuning bound |
|---|---|
| Mass | 1,000 kg |
| Wing area | 16.2 m² |
| Wingspan | 11 m |
| Air density | 1.225 kg/m³, constant atmosphere |
| Gravity | 9.81 m/s² |
| Lift | CL0 ~0.25; slope ~4.8 rad⁻¹; CLmax ~1.5; smooth post-stall falloff |
| Drag | CD0 ~0.035; induced factor k ~0.06; extra post-stall drag |
| Thrust | max static ~2,200 N, effective power ~70 kW; tune with speed |
| Stall envelope | reference gameplay ~55 kt; critical AoA ~15–18°; calibrate actual CLmax, mass and speed consistency |
| Ground effect | continuous lift enhancement within about one wingspan, max multiplier ~1.15 at ground |
| Engine crank/stop | ~1.5 s startup, ~0.8 s shutdown; smooth RPM response |
| Control authority | speed-scaled bounded pitch/roll/yaw rates; choose via headless and human tests |
| Steering | ≤ 25° nose-wheel command at low speed; decrease authority as speed increases |
| Tire friction/brake | separate rolling resistance, lateral grip and bounded braking; no negative-speed reversal |

For mass and CLmax above, nominal clean level-flight stall speed from the lift equation is about 50 kt; reconcile with the reference-like ~55 kt target through tuning (for example CLmax ≈ 1.25 for 55 kt) and record chosen values. Do not apply a contradictory hard speed clamp. All thresholds/config constants must be centralized and justified with test data. Fixed-wing aircraft has no retractable gear. No weather, no flaps requirement, no complicated spin model.

## 2. Kinematics and forces

Use [coordinate contract](../ARCHITECTURE.md). `q` rotates local body vectors to world. Forward `f = q(0,0,-1)`, right `r = q(1,0,0)`, up `u = q(0,1,0)`. Air-relative velocity `vA = vWorld` for no wind. In body coordinates `vb = inverse(q) * vA`, airspeed `V = norm(vA)`. For forward airspeed, AoA `alpha = atan2(-vb.y, -vb.z)`; sideslip `beta = atan2(vb.x, max(epsilon, -vb.z))`, bounded for extreme/reversed states. At near-zero or backwards flow use stable low-authority handling; no division by zero, no arbitrary lift at rest.

Dynamic pressure `Q = 0.5 * rho * V^2`. Lift magnitude `L = Q*S*CL(alpha)` including bounded ground-effect factor based on AGL and contact state. Use lift direction `normalize(r × vA)` (right cross velocity yields up in normal forward flight). Drag magnitude `D = Q*S*CD(alpha)` opposite air-relative velocity. Include induced drag, post-stall extra drag and bounded lateral damping for sideslip. Engine thrust follows nose direction, limited by `min(T_static, P_effective / max(V, epsilon))` with smooth RPM/throttle response. Gravity acts in world −Y. Acceleration `a = (F_lift + F_drag + F_thrust + F_side + F_ground + F_boundary)/m + gravity` (do not add gravity twice). For any extreme orientation, non-finite/degenerate direction must be handled before integration.

Use semi-implicit Euler for translation (`v_next = v + a*dt`, `p_next = p + v_next*dt`) and normalized quaternion integration for angular velocity; use a consistently signed body angular velocity (`+x pitch up`, `-z roll right`, `-y yaw right`). Apply bounded control authority, angular damping, trim and stall nose-down moment/response. If using target-rate actuators instead of torque/inertia, document the mapping and ensure authority decreases at low dynamic pressure. Lift banking produces lateral acceleration; do not additionally rotate the velocity vector by a kinematic turn rate, which would double-count the turn. Compute heading/turn rate from actual orientation/state. Coordinated yaw assistance only affects rudder/yaw command (see gesture spec), not the position or heading directly. Stability assistance can help recovery but must not fly the circuit.

## 3. Ground, runway and transitions

Use shared surface sampler and aircraft gear geometry. Aircraft position is a CG/reference point, not the wheel contact height. Determine wheel clearance with transformed gear points; terrain/water collision uses the analytic surface query rather than render mesh resolution. Apply ground support along surface normal, nonnegative normal reaction, rolling resistance, lateral tire grip, steering and brake friction. Integrate longitudinal speed without crossing through zero because of braking; friction cannot accelerate a stationary craft. With engine off and no applied downhill force, aircraft at rest remains at rest. Nose wheel authority falls with speed and main gear friction stabilizes runway direction. No instant heading changes. Elevator authority/rotation develops with airspeed; initiate liftoff only when lift, positive clearance and appropriate vertical motion are consistent, not by a key alone.

Contact phases: parked → groundRoll → airborne → landingRoll → parked, with go-around from airborne or a physically valid rolling takeoff. Require stable contact transitions (baseline 3 ticks or equivalent hysteresis); use swept crossing/continuous collision approximation to avoid tunneling. `onGround` means physical contact, not altitude threshold alone. In ground mode AI rotation drives steering; elevator still drives pitch. At liftoff blend steering out and roll command in over ~200 ms while preserving user input; reverse at touchdown. On a landing roll never force throttle to zero, brake automatically or snap heading; controls remain manual. For ordinary ground collision outside permitted airport surface, water impact, excessive downward/contact speed, excessive bank/pitch or structural strike, emit crash and freeze. Safe touchdown is possible on the runway (and designated flat airport surface, an engineering baseline); only runway touchdown qualifies for final demo. Go-around remains possible if an approach is missed. No terrain clipping or teleport.

Record touchdown **before** clamping height or vertical velocity. Proposed game-model hard landing limits: abs(bank) > 18°, pitch outside −8° to +18°, downward contact speed > 4 m/s, or incompatible gear/airframe contact → crash; refine in Phase 3. These are simulation thresholds, not aviation limits. A valid but imperfect off-center landing may be physically allowed and still fail the demo criteria. Avoid basing crash solely on an arbitrary indicated airspeed; evaluate actual contact energy and geometry. Demo stricter targets are in [TESTING](TESTING.md).

## 4. Stall and engine state

Smooth lift coefficient curve up to critical AoA, then progressively reduce lift and increase drag. Warning based on predicted stall margin/near critical AoA (baseline ~5 kt above calibrated stall speed for ordinary airborne conditions). Low-speed warning must not sound on a parked airplane. Stall triggers via AoA or inability to sustain lift in low-speed flight; apply bounded nose-down response without making recovery impossible. Use hysteresis (e.g., lower AoA and adequate dynamic pressure for 0.3 s) to clear warning/stall. Full power at near-zero airspeed does not create vertical lift. Maintain recoverability by reducing AoA, accelerating and applying pilot input. No full spin/autorotation in V1. Do not create artificial steady level flight below the calibrated stall envelope.

Engine phases OFF → STARTING → RUNNING → STOPPING → OFF; physical `G`/engine button toggles start/stop, with explicit handling of a second toggle during transition (ignore or cancel with documented state, default ignore until transition completes). No power while OFF; limited/zero cranking thrust; thrust follows RPM and throttle when running, fades when stopping. In-flight shutdown permitted; airplane glides rather than dropping instantly. Restart uses same sequence. Audio follows engine phase, not the reverse. Throttle can be set while off, but ignition should require clear visible state and default throttle is zero on new flight. On paused switch/restore do not advance engine timer.

## 5. Physics tests and tuning discipline

A headless integrator must expose every applied force and state in debug/test mode, finite values and stable fixed dt. Test stationary, no-throttle roll, takeoff only after speed/lift, balanced cruise, bank-induced turn, yaw sign, throttle change, stall recovery, wheel brake, hard landing, safe landing, go-around, engine off glide/restart, ground effect, water/terrain collision, boundary, deterministic replay and comparison across render frame rates. Use fixed seed/configuration; output trajectory logs with actual events. A test-only scripted input may steer for numeric verification, never production. Tune coefficients against takeoff distance, recoverable stall, circuit feasibility and landing, not against the apparent success of a single screenshot. Document chosen config, test evidence and model limitations. Reference plane and targets are illustrative; never market as actual Cessna performance data.
