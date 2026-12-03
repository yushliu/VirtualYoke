# References and Provenance

Reviewed 2026-12-03 for this design. URLs identify documentation used for feature discovery and implementation constraints. No reference implementation code, original screenshots or original assets are included. All package diagrams are original design illustrations. Public source availability is not a license grant; do not use these links as instructions for copying the reference repository.

## Functional reference

- Jonny Leigh, JavaScript Flight Simulator: https://flightsim.jonnyleigh.co.uk/ — feature/experience reference selected by user; not manually trial-flown for this package.
- Repository and README: https://github.com/jonnyleigh/flight-simulator — documented baseline, controls, module responsibilities; repository listing inspected, no explicit LICENSE observed.
- Public feature spec: https://github.com/jonnyleigh/flight-simulator/blob/main/spec.md — documented requirements; map originally pauses, explicitly overridden by live-map requirement.
- Public build plan: https://github.com/jonnyleigh/flight-simulator/blob/main/buildplan.md — high-level behavior/module coverage; not a code or asset source. This package independently specifies its own interfaces, lifecycle, tests and controls.
- GitHub, licensing guidance: https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository — default copyright in absence of license; viewing/forking on GitHub is not general derivative-use permission. Not legal advice.

## Technical references

- Three.js: https://threejs.org/docs/ and https://github.com/mrdoob/three.js — scene/camera/geometry API, license to confirm for pinned version.
- Google AI Edge Hand Landmarker Web: https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js — VIDEO inference, 21 landmarks and handedness; synchronous inference requires scheduling/worker strategy. Per-hand world landmarks do not provide shared absolute camera depth.
- MediaPipe source: https://github.com/google-ai-edge/mediapipe — SDK license; verify exact model artifact terms separately.
- MDN getUserMedia: https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia — permissions, secure context.
- MDN Web Audio autoplay: https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay — user-initiated audio context/resume.
- MDN animation frame: https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame — render timing; fixed simulation tick independent.
- MDN localStorage: https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage — origin-scoped browser persistence.
- NASA Glenn, lift equation: https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/lift-equation/ — background physical relation, not a calibrated aircraft model.
- NASA Glenn, drag equation: https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/drag-equation/ — background physical relation.
- Vite: https://vite.dev/ ; Vitest: https://vitest.dev/ ; Playwright: https://playwright.dev/ — proposed toolchain documentation.

## Third-party review checklist (Phase 0 and release)

For each dependency or asset record exact version, download/source URL, checksum where applicable, copyright holder, SPDX identifier/actual terms, notice obligations, modifications and redistribution permission. Check transitive package licenses, Three.js, MediaPipe JS/WASM, selected `.task` model weights, build/test tools and any future fonts or textures independently. Preserve required attribution/NOTICE/license copies. Prefer geometry/audio generated from original code. Do not bundle a model until its terms permit the intended distribution; if not, document lawful acquisition or select another approved model. Choose project license with owner approval (MIT proposed for original code only). Do not claim licensing review is complete before actual dependency/model selection. No library or model binaries are shipped in this specification ZIP.
