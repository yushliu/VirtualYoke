# Implementation Plan and Release Gates

This plan is intentionally sequential. It preserves the reference feature breadth first, then adds the two AI features. A working baseline is required even if AI fails. All phases include tests and evidence; complete only when the exit gate is verified. The diagrams are design assets, not an existing implementation.

![Development sequence](diagrams/09-delivery-gates.png)

| Phase | Deliverables | Exit gate and evidence |
|---|---|---|
| 0 — Bootstrap & provenance | New repo; docs; strict TypeScript/Vite; package lock; CI scripts; empty original Three.js scene; pure test harness; license/model acquisition checklist | Clean install, typecheck/lint/unit/e2e/build and local static preview succeed; no copied reference code; record versions and unresolved license items |
| 1 — Contracts & clock | Core vectors/quaternions/units; state snapshots, event queue, lifecycle, fixed 60 Hz; physical input contract; deterministic world interface | T07 partial, T08, T26 partial, T37 math/clock cases; deterministic headless step; no DOM/Three in sim |
| 2 — World, airport & camera | Seeded 256 km world, surface query, streaming chunks, LOD, water/clouds, boundary, runway/lighting, original aircraft exterior/cockpit, pilot/chase/mouse look | T02–T06, T19 camera portion, T21 geometry alignment; screenshot originals, seed and resource evidence |
| 3 — Flight & physical controls | Flight forces, angular response, ground contact, engine, stall/recovery, brake, collision, keyboard/manual controls; headless replay | T07–T18, T27, T37 relevant cases; physically valid takeoff/turn/landing and keyboard circuit possible; document tuned parameters |
| 4 — Baseline product parity | All analog/secondary instruments, cockpit yoke visualization, live map (no auto-pause), procedural audio, menus, pause/reset, LOD settings, persistence/continue | T19–T27 and T40 keyboard circuit; F01–F19 verified; keyboard-only no AI dependency; manual audio/save/map evidence |
| 5 — AI feasibility spike | Standalone development-only Hand Landmarker page, device/permission lifecycle, worker/latest-frame transport, left-hand identity/grip, calibration, shoulder-relative palm height and filter | T28–T31, T39, gesture thresholds from T42; actual webcam tests, sign, cross-talk and height evidence; if unable to reliably distinguish raising/lowering, stop and request design decision |
| 6 — AI Virtual Yoke integration | AI default preference and OFF toggle, exclusive direction router, ground/air steering/yaw, physical channel independence, visual yoke motion, tracking FSM and safe handover | T32–T36, T38; ground steering, takeoff, roll/pitch, regrip/physical adjustment and landing without keyboard direction |
| 7 — Full verification & optimization | Complete regression, long flight, AI inference latency, frame rate, resources, permissions/network/storage, three human circuits | T01–T42 complete with evidence, numerical targets, no blocking defects; record any approved limitations explicitly |
| 8 — Release & documentation | Final README controls/install, source and model notices, owner-approved license, screenshots of original UI, optional GitHub Pages static release, versioned results | Production build verified under static base path; clean offline-capable local session where permitted; no stale dependencies or test-only controls; final definition of done satisfied |

## Execution rules

1. At each phase start, read the normative docs and list requirements, interfaces, test IDs, files and anticipated risks. Implement the smallest coherent vertical slice. Add tests before or alongside behavior; first reproduce regressions.
2. Run the relevant tests and then full regression (`typecheck`, `lint`, `test`, `test:sim`, `test:e2e`, `build`). Actual browser and camera tests require an operator/device; distinguish them from automation. Store evidence in `docs/verification/`.
3. Check boundary constraints and dependency direction. Never replace baseline features with a static scene, false instrument values, scripted flight, or reduced world simply to satisfy the demo.
4. Update configuration/tuning and ADR if measured behavior requires it. Never silently alter confirmed decisions or lower a threshold. Propose alternatives and request a decision for vertical gesture failure, major control changes, licensing issues, or scope expansion.
5. Use separate commits per coherent change; no unnecessary dependency or unrelated refactor. Do not publish or claim release until owner-approved distribution terms and final verification. Keep docs synchronized with implementation.

## Key early risks

- **Vertical pitch isolation:** test raising and lowering independently of wrist tilt and changes in apparent hand size. An early feasibility spike may run in parallel after Phase 0 as isolated exploratory work without changing phase dependencies or production features.
- **Ground-air control transitions:** verify physical contact/hysteresis, brake and smooth steering/roll switch; test landing roll and go-around.
- **Large-world performance:** use chunk budgets and shared analytic terrain; profile Medium LOD plus AI, not just empty scene.
- Validate left-hand steering while the right hand operates physical controls on real hardware. Include right-hand entry, exit and sustained key holds.
- **Licensing:** obtain and document approved MediaPipe model/SDK terms before embedding/distributing; never import unlicensed reference assets. Keyboard baseline can proceed independently.
