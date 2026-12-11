# SPOREFALL

First-person arcade mining shooter on miniature planets, built with PlayCanvas Engine (standalone), TypeScript and Vite.

The full product specification is in [`docs/SPEC.md`](docs/SPEC.md). Progress is tracked in [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md).

## Project decisions (owner, 2026-12-11)
- All art, audio and music are original and procedurally generated in code. No third-party assets.
- No jam deadline; build to the full spec.
- Work proceeds in sequential chunks; each verified chunk is merged into `main`.

## Requirements
- Node.js 22 (see `.nvmrc`; Vite 8 needs ≥ 22.12) and npm 10.
- A desktop browser with WebGL 2 (Chrome, Edge or Firefox recommended).
- For e2e tests: Chromium for Playwright 1.63 (`npx playwright install chromium` if not already present).

## Commands
| Command | What it does |
|---|---|
| `npm ci` | Install the exact pinned dependencies from `package-lock.json`. |
| `npm run dev` | Vite dev server on port 5173. |
| `npm run typecheck` | `tsc --noEmit` (strict). |
| `npm test` | Vitest unit tests (`tests/unit`). |
| `npm run build` | Typecheck + production build into `dist/` (relative `./` asset paths). |
| `npm run build:test` | Test-mode build into `dist-test/` — the only build exposing `window.__SPOREFALL_TEST__`. |
| `npm run test:e2e` | Builds both bundles, then runs Playwright (`tests/e2e`) against `vite preview` servers (test build :4174, production :4173). |
| `npm run preview` / `npm run preview:test` | Serve `dist/` / `dist-test/`. |
| `npm run package:itch` | Zip `dist/` into `release/sporefall-itch.zip` with `index.html` at the ZIP root (run `npm run build` first). |

## Controls (default)
WASD move · Mouse look · LMB fire · RMB mine · Space jump · Shift sprint · Q dash · R reload · E interact/launch · 1/2/3 or wheel switch weapon · Tab map · Esc pause · F3 diagnostics.

## Architecture (overview)
- `src/main.ts` — capability check (WebGL 2, touch-only devices), creates `GameApp`, UI and diagnostics.
- `src/app/` — `GameApp` (persistent engine app, phase/overlay state machine, single engine update path), `RunSession` (everything owned by one run, disposed on restart), `GameLoop` (fixed 1/60 s accumulator), `InputState`/`InputManager` (actions, edges, pointer lock), `EventBus`/`ResourceScope` (scoped teardown), settings/score/tutorial stores.
- `src/config/` — spec tuning tables as typed data.
- `src/math/` — seeded PRNG (mulberry32, named derived seeds), simplex noise, vectors, spherical helpers, analytic collision primitives.
- `src/world/` — per-planet pipeline: `TerrainSampler` (the single surface function), `PlanetGeometry` (geodesic LOD meshes), `Placement`, `CollisionWorld`, `NavigationGraph`, `Planet` (`generatePlanet`), `PlanetView` (rendering).
- `src/art/` — procedural prop models, mesh upload/instancing, materials, sky, lighting.
- `src/ui/` — DOM/CSS overlay; `src/debug/` — F3 diagnostics and test-build-only hooks.
- `src/scene/` — `RunWorld` (in-run scene: planet + sky + lights), the **temporary** survey camera (replaced by the player controller in chunk 03) and the temporary title backdrop (chunk 11).
