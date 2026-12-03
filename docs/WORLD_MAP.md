# Procedural World, Airport, LOD and Live Map

Requirements F02–F05, F15. The 256 × 256 km world is a real feature of the baseline, not reduced to a demo arena. Free flight is unrestricted within that fixed virtual boundary.

![Live map and example circuit](../diagrams/08-live-map-circuit.png)

## 1. World model

- World extent x,z ∈ [−128,000, +128,000] m; +Y up, east +X, north −Z. Use deterministic seeded pure noise, combined low/high frequency fields and smooth airport flattening to create plains, hills, mountains and water. Select fixed cloud altitude (baseline 1,500 m MSL), fixed daylight, no wind or day/night cycle. Original geometry, colors, shapes, and shaders only; no reference assets or map APIs.
- Save world seed, generator version and airport layout id, not millions of elevation samples. Same seed + version must generate the same surface regardless of chunk load order, LOD, browser reload or render resolution. Use deterministic hash/PRNG and absolute world-coordinate sampling. Changing generator version requires a save migration or explicit reset; never silently place restored aircraft underground.
- `sampleSurface(x,z)` returns ground/water/runway/airport type, analytic height, normal and ids. Map, collision, runway geometry and spawn use this single model. Lake surface at configured sea level where terrain lies below water; collision reports water plane rather than lake bed. Terrain collision remains active even if corresponding mesh has not loaded. Sample bounded coordinates safely. Flat airport blend area never intersects lake; validate airport clearance.
- Boundary: warning begins near outer edge (baseline 3 km margin), smooth inward force increasing with proximity and outward velocity; limit force and avoid teleport. At numerical overshoot use bounded corrective contact/velocity response as a last resort, log the event. Test no escape or unstable oscillation. No artificial local flight-height cap or demo-area boundary.

## 2. Airport and runway

`AirportDefinition`: id, center, field elevation, runway definitions, flat permitted ground area, spawn transform. Registry supports multiple future airports but V1 instantiates one. Proposed initial parameters, tuned against aircraft tests:

| Field | Initial value |
|---|---|
| Airport | `GF01` fictional, center (0,0) in x/z |
| Runway | `09/27`, east/west, paved, length 1,200 m, width 35 m |
| Field elevation | 50 m MSL (configurable, terrain forced flat) |
| Runway extent | x −600 to +600 m, z −17.5 to +17.5 m |
| Start | x −550 m, z=0, heading 90° (east), gear clearance correct, engine OFF, throttle 0 |
| Flat area | ≥4 km × 4 km around airport with smooth surrounding terrain transition; verify clear approaches |

Generate pavement, runway numbers, threshold/centerline marks, edge lights and original simple airport objects. Lights visible in daylight and don't imply day/night simulation. Collision geometry and map polygon read exact shared runway definitions. Use signed along-track and cross-track projection into runway frame for landing evidence. Spawn is deterministic and centered; never use random orientation. Runway id includes airport id; start and final landing direction validated in test only. Surface classification distinguishes pavement, permitted flat airport ground and other terrain/water. No extra airports or forced landing guidance.

## 3. Terrain streaming and LOD

Chunk coordinator selects a bounded region around aircraft in world coordinates, using distance bands, hysteresis and explicit resource ownership. Geometry resolution may differ across bands; use shared edge samples/skirt/stitching to avoid visible cracks. Collision always uses analytic terrain, never rendered triangles. Generate incrementally per frame or in a worker; discard jobs with stale seed, LOD or generation epoch. Keep runway and nearby terrain highest priority. Recycle/release geometries/materials on unload and reset. Memory must depend on active chunk/tile budget, not distance flown. Fog/draw distance hides far terrain transition; retain clouds and sky as low-cost background. Use instancing where beneficial. Support these three presets, initially:

| Preset | Near chunk grid / sample spacing | Draw distance | Active mesh budget |
|---|---|---|---|
| Low | 1 km chunks / ~64 m | ~10 km | ≤256 |
| Medium (default) | 1 km / ~32 m | ~20 km | ≤512 |
| High | 1 km / ~16 m | ~32 km | ≤768 |

These values are engineering proposals, not reference project numbers. Use coarser far meshes/merged tiles so visible coverage is compatible with budget, not a dense 1 km square at all distances. Track geometry count, vertices and load queue. Measure under Medium + AI; optimize before changing mandated world size or dropping LOD. Changing preset must preserve physical state, seed and camera, dispose obsolete resources and not freeze the flight for large synchronous mesh generation. Document actual distance/density/budget after profiling.

## 4. Live map

Canvas2D or SVG with a deterministic top-down projection from the same world seed/surface definitions. It MUST remain a real-time map; never reconstruct aircraft position from screen movement, never substitute a static airport sketch. Show terrain/water, runway polygon/airport icon, aircraft marker and its current heading; scale bar, north indicator and current coordinates or altitude/heading as appropriate. Map projection `px = cx + (x-centerX)*scale`, `py = cy + (z-centerZ)*scale`, inverse for pan and zoom; north top. Aircraft heading uses same convention as flight readout. Use latest snapshot on each render or ≥10 Hz marker refresh. Base map tiles update lazily; changing seed invalidates tiles, changing scale/viewport does not mutate world. Overview of entire 256 km extent and detail zoom to runway; initial min/max zoom configured so both visible. Zoom around cursor; drag pans; follow toggle centers aircraft smoothly; manual drag disables follow until re-enabled. Clamp pan/zoom and handle resize, high DPI, pointer release and keyboard focus. No third-party map service.

`M` toggles expanded map, with a compact live map overlay also accessible in cockpit (default visible, collapsible). Expanded view remains live and offers return button, physical engine/throttle/brake controls, mode/health and pause. It does not switch control source or pause automatically. Keep direction controls operational (except when interacting with text input/other widgets, per input contract); if hands are lost while panning, gesture grace and pause rules apply normally. Manually paused map remains inspectable with frozen marker; render continues but simulation does not. Optional flight trail, if implemented, bounded in memory and not mandatory, not a route requirement. No compulsory checkpoints, autopilot or mission scoring. The circuit illustration is a test plan, not a rendered feature or required navigation path.

## 5. Verification

Seed equality across LODs and reload; different seeds produce different terrain; forced flat runway clear of water; collisions match render at sampled points; chunk pool bounded in long flight; boundary recovery; runway marker and actual geometry align within pixel/coordinate tolerance; map follows actual movement during expanded map, pan/zoom inverses, marker heading rotates correctly, pause freezes marker, resume continues; save/restore yields same map. Tests are traceable in [TESTING](TESTING.md).
