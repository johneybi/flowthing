# Interactive system introduction

Implemented on `codex/portfolio-case-study`. Local prototype only; not deployed.

## Scope

- Overview uses a full-width site composition. Documentation and product-screen navigation remain intact.
- The user changes a device specification, not a consumer-device feature picker.
- Add/remove brightness or scrub the reversible spec → mapping → UI sequence.
- This is a deliberately paced explanation of a synchronous, deterministic generator, not AI processing or network latency.
- Full metadata is progressively disclosed in an inspector. The visible source is labeled as an excerpt; unit and initial value are preview defaults.

## Boundaries

- `src/site/components/AssemblyHero.jsx` owns choreography, editorial presentation and browsing controls.
- `assemblyHeroModel.js` derives each frame with the real generator and validator.
- `RegistryNode` renders the same product components as Assembly Demo. Its product-owned compact variant reduces embedded composition spacing, not control anatomy.
- The product does not import site code or tokens. No generated raster mocks are used as interactive controls.

## Verification

- Build completed; 21 Node tests passed, including trusted-spec guardrails and Vite SSR coverage for all six renderer adapters.
- ESLint has no errors; the existing CircularBrightnessControl hook dependency warning remains.
- Browser checked at 1280×720, 1440×960 and 390×844: source insertion, mapping state, rendered slider, reverse scrubbing, replay, inspector open/Escape close, language switch, and Playground/Overview navigation.
- Product slider keyboard End reaches its maximum. Timeline endpoints remove/restore the actual generated node.
- Fixed the mobile horizontal overflow and adjusted compact desktop height.
- Mobile playback finishes by bringing the focused source excerpt and generated output into view; the timeline remains accessible at the bottom.
- Browser console contained no errors during verification.
- Reduced-motion mode is implemented (instant sequence/transition, no signal animation); OS preference was not changed during verification.

## Current limits

- Curated power/brightness example only; free-form JSON editing remains in Playground.
- No AI or physical-device connection.
- This is a new interactive interpretation approved after the static mocks were rejected, not a pixel-match implementation of those images.
