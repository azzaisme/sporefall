# SPOREFALL — Implementation status

Source of truth: [`docs/SPEC.md`](docs/SPEC.md). This file is updated at the end of every chunk with real evidence
(commands run and their results). Status words: **Done** (gate met with evidence), **Partial** (some evidence,
remaining work named), **Not started**.

Last updated: 2026-12-11 — chunk 02 (M1 part 1: one real tiny world) on branch `chunk/02-terrain`.

---

## 1. Chunk plan

| # | Milestone | Scope | Status |
|---|---|---|---|
| 01 | M0 | Bootstrap & lifecycle | **Done** |
| 02 | M1 | Planet terrain sampler, mesh, collision | **Done** (this chunk) — see §5 |
| 03 | M1 | Radial player controller, camera, viewmodel | Not started |
| 04 | M2 | Mining, deposits, pickups, currency, Rivet Carbine | Not started |
| 05 | M2 | Skitter + Sporeling, damage system, damage numbers, first SFX/VFX | Not started |
| 06 | M3 | Belt generator + validator (7 worlds, seeds) | Not started |
| 07 | M3 | Transfer flight, launch pads, map, per-world persistence, distant LODs | Not started |
| 08 | M4 | Scatter Drill + Arc Driver, upgrade terminals/menu, difficulty | Not started |
| 09 | M4 | Leaper/Bulwark/Nodekeeper, hazards/pods/veins, local alarm, global tier, spawn director | Not started |
| 10 | M5 | Hearts, extraction, narrative, victory/defeat/results/scoring | Not started |
| 11 | M6 | Art pass (models, materials, sky, lighting, FX) | Not started |
| 12 | M6 | Audio & music | Not started |
| 13 | M6 | HUD/menus polish, onboarding/tutorial, settings, accessibility | Not started |
| 14 | M7 | Full test matrix, QA screenshots, balance, perf, packaging, docs | Not started |

## 2. Milestones and acceptance gates (spec §15)

| Milestone | Acceptance gate | Status |
|---|---|---|
| M0 Bootstrap | Clean install/build; canvas renders; start/pause/resume/restart; no duplicate loops | **Done** — see §4 evidence |
| M1 One tiny world | Walk full lap and across poles; aim stable; jump/dash no tunnelling; grounded correct; curved horizon; 10-minute idle/movement stability | Partial — world, collision (swept, no tunnelling), nav and curved horizon done (§5); player walk/jump/dash/aim/grounded + stability → chunk 03 |
| M2 Core feel | Mine/kill/pickup loop works; no duplicate rewards; weapon/reload correct; first 90 seconds enjoyable; no placeholder sound/graphics for implemented mechanics | Not started |
| M3 Seamless belt | All worlds reachable; 100+ seeds validated; actual real-space transfers both directions; revisit preserves mined nodes; safe camera/landing | Not started |
| M4 Progression | All upgrades change actual behaviour; all enemies telegraph and die; alarm and tier affect actual spawns/visuals; economy atomic | Not started |
| M5 Full contract | At least one whole successful run and one defeat; all heart orders supported; no softlocks; restart/new seed works; no debug cheats needed for manual win | Not started |
| M6 Presentation | No placeholder models/buttons/text; title and gameplay screenshot visually coherent; sounds distinct; all settings functional; readable at 720p | Not started |
| M7 Release QA | Mandatory gates in §16 pass or explicit unresolved blockers; static production build verified in iframe-like host; ZIP contains root index and works; deliver actual release artifacts | Not started |

## 3. Test matrix (spec §16)

### 3.1 Unit tests (`npm test`, `tests/unit/`)

| ID | Test | Status | Evidence / remaining |
|---|---|---|---|
| U01 | PRNG/seed | Partial | `seededRandom.test.ts`: mulberry32 reference values, determinism, derived seeds, seed parsing/hashing. `terrain.test.ts` + `planet.test.ts`: per-world terrain, reserved circles, deposits, props, anchors, spawn and nav graph reproduce exactly per seed and differ across seeds. Belt centres/roles/graph → chunk 06. |
| U02 | 100+ generated seeds | Not started | chunk 06 |
| U03 | Geometry | Done (per-world scope) | `terrain.test.ts`: finite radius/normal at poles, axes and cube-face seams/corners; no divergence across 2 mm offsets; normal vs independent FD tangent (≤1.1°); spec height ranges for all 7 biomes; flattened reserved circles; watertight geodesic topology; every render vertex (both LODs) on the collision function; outward winding; render-vs-collision ground error ≤ 0.12 m on walkable slopes for every biome at max radius. `collision.test.ts`: primitives vs hand values; terrain rays vs analytic sphere (<0.1 m); grazing rays never skip a crossing; nearest hit across props/terrain + masks; 120-prop brute-force ray agreement; swept sphere no tunnelling at 400 m/s and across the highest thin crest; thin pole hit with 60 m step; wall slide; curved-ground slide; start-overlap resolution (prop + terrain); capsule vs 60 props; remove/update shapes. `planet.test.ts`: anchors/deposits/spawn outside blockers, solids outside reserved circles (40 + 20 seeds), props seated on ground. |
| U04 | Radial orientation | Not started | chunk 03 |
| U05 | Movement | Not started | chunk 03 |
| U06 | Transfer | Not started | chunk 07 |
| U07 | Hit/damage | Not started | chunks 04/05 |
| U08 | Weapons | Not started | chunks 04/08 (tables in `src/config/weapons.ts` checked by `config.test.ts`) |
| U09 | Mining/reward | Not started | chunk 04 |
| U10 | Economy/upgrades | Not started | chunk 08 (table checked by `config.test.ts`) |
| U11 | Director | Not started | chunk 09 |
| U12 | Encounters | Not started | chunk 10 |
| U13 | Extraction | Not started | chunk 10 |
| U14 | Stats/scoring | Partial | `stores.test.ts`: score formula incl. clamping/time bonus, debug runs never saved. Active clock/accuracy/retry reset → chunk 10. |
| U15 | Persistence | Done (M0 scope) | `stores.test.ts`: corrupt JSON, out-of-range/wrong-type settings, unavailable/throwing storage, unversioned→v1 migration, score sorting/max history, tutorial reset. Re-check when new persisted fields are added. |
| U16 | Lifecycle | Done (M0 scope) | `lifecycle.test.ts` (EventBus scopes/stale emits, ResourceScope reverse-order idempotent dispose, DOM listener/timer counters, child scopes, error-safe dispose), `PhaseMachine.test.ts` (phase/overlay guards), `InputState.test.ts` (edges once per tick, quick taps, blur/capture clears keys, no fire on lock-acquiring click), `GameLoop.test.ts` (clamp, catch-up cap, dropped counter, no time debt after pause). |

### 3.2 Browser / e2e tests (`npm run test:e2e`, `tests/e2e/`)

| ID | Scenario | Status | Evidence / remaining |
|---|---|---|---|
| E01 | Load production URL | Partial | `boot.spec.ts`: title + 3D canvas (pixel-variance check), 4 buttons, no console errors/404/external requests, on test and production builds. Re-verify after art pass (chunk 11). |
| E02 | New contract | Partial | `run.spec.ts`: difficulty + seed → briefing → skip → playing with **real pointer lock**, look/move change the (temporary survey) camera over the real planet, keyboard-only start, 7 s auto-advance. `world.spec.ts`: generated Safehaven valid in the browser, spawn at eye height in the flat arrival circle, camera body collides with the real terrain while diving/skimming, radial up follows curvature, same seed regenerates the identical world. Player spawn/HUD → chunks 03/13. |
| E03 | Mine/fire/reload | Not started | chunks 04/05 |
| E04 | Upgrade terminal | Not started | chunk 08 |
| E05 | Transfer | Not started | chunk 07 |
| E06 | Map | Not started | chunk 07 |
| E07 | Heart encounter | Not started | chunk 10 |
| E08 | Complete run | Not started | chunk 10/14 |
| E09 | Defeat/retry | Not started | chunk 10 |
| E10 | Focus and menus | Partial | pointer unlock, window blur and hidden tab pause; clock/sim/camera frozen; keys held across pause cleared; no time debt on resume (asserted against measured wall time — flake fixed, see §5.4). No firing in menus / audio loops → chunks 04/12. |
| E11 | Settings | Partial | FOV/sensitivity/invert Y persist across reload and apply to the camera; reset defaults; corrupt storage. Audio mute/reduced motion/quality assertions → chunks 12/13. |
| E12 | Repeated restarts | Partial | 5 pause→restart cycles + 3 main-menu cycles: entities, DOM/bus listeners, scopes, timers, update handlers all constant; one live session. Spec asks 10 cycles + ghost sounds → chunk 14. |
| E13 | Viewport | Partial | 1280×720 tested; touch-only phone gets "DESKTOP REQUIRED". 1920×1080/small desktop → chunk 13. |
| E14 | Production packaging | Partial | Relative asset paths asserted; production bundle has no test hooks. Manual smoke (chunk 01): extracted ZIP served from `/games/sporefall/` inside an iframe reached `playing` with real pointer lock, no errors. Automate → chunk 14. |
| E15 | Failure recovery | Partial | Loading stage failure → error screen → Retry → title; unsupported WebGL2 screen; corrupt storage; pointer-lock denial → "CLICK TO RESUME". Optional asset failure → later chunks. |

---

## 4. M0 evidence (chunk 01)

### 4.1 What was built
- **Project**: Vite 8.4.2 + TypeScript 7.0.2 (strict, `noUncheckedIndexedAccess`) + `playcanvas` 2.24.4, exact versions pinned, `package-lock.json` committed, `.nvmrc` = 22, Vite `base: './'`. Scripts per §14.1 plus `build:test`/`preview:test`.
- **Boot** (`src/main.ts`, `src/capability.ts`): WebGL2 probe → readable "GRAPHICS NOT SUPPORTED" screen with Retry; touch-only devices → "DESKTOP REQUIRED".
- **GameApp** (`src/app/GameApp.ts`): one `pc.Application`, one engine `update` handler (counted, asserted = 1), canvas fill/resize, loading with 5 real stages and error + Retry (WebGL context loss → reload), phase/overlay handling, settings application, runtime error capture.
- **PhaseMachine** (`src/app/PhaseMachine.ts`): `boot→loading→title→briefing→playing→extraction→escape→victory`, `defeat` from playing/extraction, `error` from anywhere; overlays `none|pause|upgrades|map|settings|credits|howTo|newRun` with per-phase guards and a parent stack (settings from pause returns to pause). Rejected transitions are counted.
- **RunSession** (`src/app/RunSession.ts`): owns a `ResourceScope` + bus `EventScope`, the temporary scene entities/materials, active clock (fixed steps only). `dispose()` destroys everything; created/disposed counters.
- **GameLoop** (`src/app/GameLoop.ts`): fixed 1/60 s, frame delta clamp 0.10 s, ≤ 5 catch-up steps with `droppedSteps` counter, interpolation alpha, accumulator cleared whenever not simulating (no time debt).
- **Input** (`src/app/InputState.ts` pure, `src/app/InputManager.ts` DOM): action bindings (§4.1 defaults), edges delivered once per tick, quick taps preserved, accumulated mouse deltas with spike cap, pointer lock only from trusted gestures, `pointerlockchange`/`pointerlockerror` + promise rejection handled, keys cleared on blur/hidden/capture change, buttons held while lock is acquired are suppressed (no fire on the acquiring click), context menu suppressed during play, Esc never trapped.
- **Pause semantics**: unlock/blur/hidden → pause overlay; simulation, timers and active clock frozen; Resume requires a click to re-lock; denial shows "CLICK TO RESUME". Briefing timeout without a gesture → "READY TO DEPLOY / CLICK TO DEPLOY".
- **EventBus / ResourceScope** (`src/app/EventBus.ts`, `src/app/ResourceScope.ts`): typed scoped subscriptions, reverse-order idempotent teardown, tracked DOM listeners/timers/scopes (live counters exposed to diagnostics/tests).
- **Stores**: `sporefall.settings.v1`, `sporefall.scores.v1`, `sporefall.tutorial.v1` with validation/clamping, corrupt-JSON fallback, storage-unavailable tolerance (title shows a warning), debug runs never save scores.
- **Seeded PRNG** (`src/math/seededRandom.ts`): mulberry32, `fmix32`, FNV-1a string hash, `deriveSeed(seed, name)`, `Rng` helpers, seed input parsing (uint32 or ≤ 32-char text hashed, upper-cased label).
- **Config** (`src/config/`): player §4.2, mining/economy §3.4/§6, weapons §7.1, enemies §8.1 + specials/AI/environment §7.3/§8.2, upgrades §10.1, difficulty §10.2, alarm/tiers/director/heart waves/extraction/scoring §8.3–§10.3, world templates/fallback graph/content budgets §5.
- **UI** (`src/ui/`): loading (real stage progress), error + Retry, title (START CONTRACT / SETTINGS / HOW TO PLAY / CREDITS, personal best line), New Contract (difficulty radio + optional seed), skippable briefing (§2.1 text, ≤ 7 s), minimal HUD, pause (Resume, Settings, How to Play, Restart + confirm, Main Menu + confirm, compact objective/controls guide), settings (all §11.5 controls), how to play, credits. Visible focus rings; autofocus on the primary action of each screen; all text via `textContent`.
- **Diagnostics** (F3): fps, frame ms, draw calls, canvas/pixel ratio, phase/overlay, capture, total/dropped steps, clamped frames, run clock, session/entity/listener/scope/update-handler counts, camera, errors.
- **Test hooks**: `window.__SPOREFALL_TEST__` only in `--mode test` builds (`__SPOREFALL_TEST_HOOKS__` define; module dead-code-eliminated in production). Read-only `snapshot()`, `simulateCapture()` (fallback only — e2e used real pointer lock), `mouseMove()`, `requestRealCapture()`; `?failStage=<id>` loading-failure injection.
- **Packaging**: `scripts/package-itch.mjs` (fflate 0.8.4) — deterministic ZIP (sorted, fixed mtime, no maps) with `index.html` at root, verified by reading the archive back. `public/THIRD_PARTY_NOTICES.txt` ships the PlayCanvas MIT licence.

### 4.2 Temporary content (must be replaced)
- ~~`src/scene/TempPlayScene.ts`~~ — replaced in chunk 02 by the generated Safehaven (`RunWorld`) and the still-TEMPORARY `SurveyCamera` (chunk 03 replaces the camera; HUD line now reads "SURVEY MODE …").
- `src/scene/TitleBackdrop.ts` — **TEMPORARY** primitive spheres/cones orbital backdrop. Replace in chunk 11 (art pass).

### 4.3 Settings wiring status
Wired now: mouse sensitivity, invert Y, FOV (live camera), render scale + quality (device pixel-ratio cap: Low 1.0 / Medium 1.25 / High 1.5 × render scale), reduced motion (title drift, briefing animation), high-contrast colours, difficulty preference. Persisted and validated but no effect yet (no systems exist): master/music/SFX volume (chunk 12), camera shake + head bob (chunk 03), damage numbers (chunk 05), hints (chunk 13), system messages (chunk 10/13), hold/toggle sprint (chunk 03).

### 4.4 Commands run and results (clean clone of this branch, 2026-12-11)
```
npm ci               → added 48 packages, exit 0
npm run typecheck    → tsc --noEmit, exit 0 (no errors)
npm test             → Test Files 7 passed (7), Tests 70 passed (70), exit 0
npm run build        → dist/index.html 1.05 kB; assets/index-*.css 8.43 kB; assets/index-*.js 2,141.87 kB (551.69 kB gzip), exit 0
npm run test:e2e     → builds dist + dist-test, 17 passed (36.2s), exit 0
npm run package:itch → release/sporefall-itch.zip 555.5 KiB (index.html, THIRD_PARTY_NOTICES.txt, assets/*), verified; identical SHA-256 across repeated runs
```
Additional checks:
- `grep __SPOREFALL_TEST__ dist/assets/*.js` → no match (also asserted in `boot.spec.ts`).
- `grep -rnE ':\s*any\b|as any|@ts-ignore|@ts-expect-error|TODO|FIXME' src tests scripts` → none.
- Real pointer lock: headless Chromium 1.63 granted `requestPointerLock()`; the e2e log prints `pointer capture mode: real`.
- ZIP smoke: extracted into `/games/sporefall/` under a plain static server, loaded in an `<iframe allow="pointer-lock">` → title → START → SKIP → `playing`, pointer locked, no console errors / 404s, no test hooks.
- Screenshots inspected: `qa/screenshots/m0-title.png` (title over in-engine backdrop), `qa/screenshots/m0-ingame.png` (temporary scene, HUD, F3 diagnostics). Headless Chromium uses SwiftShader software WebGL, so the ~36 fps shown there is not a performance measurement.

### 4.5 Deviations / decisions
- Overlay list adds `newRun` (difficulty + seed screen on the title) to the spec's §14.3 `Overlay` union.
- Restart is modelled as a `playing → playing` (or `extraction/escape/victory/defeat → playing`) transition that disposes and recreates the RunSession; it skips the briefing so retry is < 5 s (§1.5).
- Pause-menu Restart keeps the same seed and difficulty ("Retry Same Seed"); "New Belt" arrives with the results screen (chunk 10).
- Blank seed → random seed (crypto). A curated first-run seed (§5.1 "may be curated") is left to chunk 06.
- Weapon 3 bound to `Digit3` in addition to the spec's 1/2/wheel because three weapons exist.
- The draw-call count comes from `app.stats.drawCalls.total` (available in the release engine build); triangle counts are profiler-build only and are not shown.
- TypeScript 7.0.2 (native compiler) is used; `tsc --noEmit` passes with the PlayCanvas declarations.
- No project LICENSE file has been added (owner has not chosen one).

### 4.6 Known issues / limitations
- Bundle is a single 2.1 MB JS chunk (552 kB gzip) — almost all PlayCanvas. Fine against the ≤ 25 MB budget; code-splitting not needed now.
- Performance targets (§14.6) cannot be measured in this container (software WebGL). Must be measured on real hardware later.
- Firefox/Safari not tested (only Chromium is installed here).

## 5. M1 part 1 evidence (chunk 02)

### 5.1 What was built
- **TerrainSampler** (`src/world/TerrainSampler.ts`): the single surface function. Seeded 3D simplex noise on unit directions (`src/math/noise.ts`) — rolling fbm (biome amplitude 0.75–1.15 m), occasional Gaussian-crest ridges gated by a mask noise, gentle C∞ basalt terracing, soft upper limit at `ridgeMax` 2.2 m. `FlatMask` circles (core + smooth blend) flatten reserved anchors. `surfaceRadius(dir)`, `surfaceNormal(dir)` (central differences, 5 cm, in a pole-safe tangent basis), `height`, `heightAbove(p)`, `slopeDeg`, `minRadius/maxRadius` shell bounds. Biome parameters per template key in `src/config/biomes.ts` (terrain shape, strata palette, prop palette, cluster/decor weights, sky tint) for all 7 worlds.
- **PlanetGeometry / PlanetView** (`src/world/PlanetGeometry.ts`, `src/world/PlanetView.ts`): subdivided-icosahedron (geodesic) sphere, shared-edge vertices de-duplicated (watertight, no seams, no UVs). High LOD frequency 32 → **20,480 tris** at 18 m (frequency scales with radius to keep ~0.7 m edges), low LOD frequency 11 → **2,420 tris**; both displaced by the exact same function (same silhouette), swapped at 4 R camera distance (props hidden on low LOD). Output is faceted: per-facet strata colour (height bands, broad slate patches, cliffs on steep faces, moss on low flats) and normals blended 40 % facet / 60 % analytic. A cube-sphere builder is kept for comparison.
- **Procedural props** (`src/art/ProceduralModels.ts`, `src/art/GeoBuilder.ts`): Mycelite crystals in 3 tiers × 3 silhouettes (tapered irregular prisms with emissive tips + basalt collar; 300–520 tris), basalt boulders (3), hexagonal column clusters (2), stacked strata slabs (2), leaning shards (2), arches (2), giant fungi in 3 cap families (dome / plate / bell with gills, spots, companion stems), small fungi, glowing sprouts, pebbles, decorative shards, springcap launch mushroom. Split into `matte` / `waxy` / `glow` material classes; collision shapes (sphere/capsule/box) declared in model space. Deterministic per key + palette.
- **Placement** (`src/world/Placement.ts`): geodesic Poisson placement. Reserved circles: safe arrival 6 m, one launch/landing pad 3 m per neighbour (optional preferred directions), terminal approach 2.5 m (8–13 m from arrival) or heart arena 10 m (≈ antipode). Deposits per `CONTENT_BUDGETS[role]` with two guaranteed standard deposits 7.8–11 m ahead of the spawn, rich ≥ 0.75 R and rare ≥ 1.2 R away. Solid landmark clusters (rocks / arch / giant fungi / slab; first one is a tall landmark just over the horizon in the spawn view; first four cycle through all types), springcaps on pads, gameplay anchors (spore pods, ambient spawns, vein nodes, heart tendrils), 90–160 decor (≈12 % dressing the arrival ring, most grouped around cluster/deposit bases). Props align between radial up and ground normal per type, sunk on slopes, deterministic yaw/scale. Spawn faces the first near deposit, with the terminal in peripheral view.
- **CollisionWorld** (`src/world/CollisionWorld.ts`, primitives in `src/math/collision.ts`) — API in §6.
- **NavigationGraph** (`src/world/NavigationGraph.ts`): ~1,140 Fibonacci nodes (2 m spacing) on Safehaven, rejected on slopes > 48° or agent overlap with solids (two stacked 0.45 m spheres); edges ≤ 3.4 m whose sampled surface path stays walkable and clear; CSR adjacency; components; A* (`findPath`, `findNodePath`), `nearestNode`, `distanceToGraph`, `nextWaypoint`.
- **generatePlanet** (`src/world/Planet.ts`): terrain → reserved → masks → model catalogue → placement → collision → nav → validation (all reserved circles/deposits/anchors reachable, spawn clear, no solid in reserved circles, nav ≥ 85 % connected); 4 re-placement attempts then deterministic cluster removal — never loops. `safehavenSpec(runSeed)` is the start-world spec until chunk 06.
- **Rendering**: hardware instancing per model × material class (`MeshInstance#setInstancing` + `VertexFormat.getDefaultInstancingFormat`), all groups in one entity with a planet-sized `customAabb`; vertex-colour StandardMaterials (`vertexColorGamma`), glow class emits its vertex colour. `Sky` (`src/art/Sky.ts`): camera-centred geodesic dome with procedural navy/violet nebula and a galactic band, several hundred star sprites, additive sun disc + corona aligned with the key light. `Lighting` (`src/art/Lighting.ts`): warm directional sun with 2-cascade 2048 PCF shadows (42 m), cool opposite fill, cool ambient (restored when the run camera is inactive). Sun placed 26° above the spawn horizon, 38° off the spawn facing.
- **RunSession** now owns `RunWorld` (`src/scene/RunWorld.ts`): generated Safehaven + sky + lighting + **TEMPORARY `SurveyCamera`** (`src/scene/SurveyCamera.ts`, replaces `TempPlayScene`): free-fly camera whose heading is parallel-transported in the local radial frame, moved through `CollisionWorld.moveSphere` (0.35 m body) so it slides over terrain/props; speed scales with altitude up to 160 m.
- **Diagnostics / test hooks**: F3 shows world name/seed/generation ms/validity/LOD, content counts, nav size, terrain/prop triangles, instanced groups, camera altitude. `snapshot()` adds `world` and extended `view` (up, heading, altitude); test-only `frameCamera('spawn-wide'|'ridge'|'orbit')` for QA framing.

### 5.2 Commands run and results (2026-12-11, this branch)
```
npm run typecheck    → tsc --noEmit, exit 0
npm test             → Test Files 10 passed (10), Tests 108 passed (108), ~11 s
npm run build        → dist/assets/index-*.js 2,216 kB (579 kB gzip), exit 0
npm run test:e2e     → builds dist + dist-test, 20 passed (2.6 m), exit 0
npx playwright test tests/e2e/run.spec.ts -g "E10" --repeat-each 15 → 45 passed (7.8 m)
```
New unit files: `terrain.test.ts` (11), `collision.test.ts` (14), `planet.test.ts` (13, incl. 40-seed budget sweep, 30-seed nav connectivity, all 7 role/biome templates, generation time). New e2e file: `world.spec.ts` (3). Generation time (node, this container): 50–130 ms per Safehaven; the perf test asserts < 750 ms. In the browser F3 shows ~75–90 ms.

### 5.3 Screenshots (real Playwright captures from `world.spec.ts` / `run.spec.ts`, inspected)
- `qa/screenshots/m1-safehaven-spawn.png` — first view at eye height: curved horizon ~8 m away, guaranteed deposits ahead, basalt column landmark over the horizon, sprouts/fungi dressing the arrival ring, stars.
- `qa/screenshots/m1-safehaven-surface.png` — establishing shot 5.5 m above/behind spawn: strong curvature, crystals, columns, fungi, raking light and shadows.
- `qa/screenshots/m1-safehaven-ridge.png` — low grazing view across the surface.
- `qa/screenshots/m1-safehaven-orbit.png` — whole planet from ~50 m: slate-blue faceted rock, crystal clusters, columns, slabs, arches, fungi on the limb, nebula sky.
- `qa/screenshots/m1-ingame-diagnostics.png` — seed "GLASS REEF" with F3 diagnostics (world/content/triangle counters).
Iterated on: ridge sharpness (mesh error), glowing terrain blotches (removed), invisible stars (draw-order fix), empty spawn view (landmark + arrival dressing), brown/grey palette (slate-blue basalt, cooler sun).

### 5.4 E10 flake investigation
Root cause: the "no time debt" assertion compared `activeSeconds` after resume with a fixed 0.3 s bound, but `ensureCaptured` used `expect.poll` with default back-off (100/250/500/1000 ms). When the browser granted pointer lock a little late, the capture was detected up to ~0.5 s after it happened, and that *legitimate real-time* simulation exceeded 0.3 s. Fix (no retries): `ensureCaptured` polls every 16 ms, and the test now bounds the advanced active time by the measured wall time since the Resume click (+50 ms) and by < 1.0 s, which still fails if any of the 1.2 s pause were simulated. 45/45 repeated E10 runs passed.

### 5.5 Deviations / decisions
- Geodesic (icosahedron) sphere instead of a cube-sphere for the render mesh: near-equilateral triangles keep render-vs-collision ground error ≤ 0.12 m with ~20k triangles; the cube-sphere needed ~27k for the same error.
- Terrain relief was tuned so the mesh can follow the function within 0.12 m: biome amplitudes 0.75–1.15 m; measured ridge tops ~1.6–1.8 m (≤ 2.2 m cap). Sharper/higher ridges would need a denser mesh.
- High-LOD frequency scales with radius: 18 m → 20,480 tris; 25 m heart worlds → 45 → 40,500 tris (above the spec's "~8k–20k"; only one active body is high-LOD). Revisit in chunk 07 if profiling disagrees.
- Terrain is rendered faceted (stylised low-poly basalt); collision uses the smooth function.
- Terminal and heart-arena circles are reserved/flattened but empty (station → chunk 08, heart → chunk 10). Springcaps sit on pads as visual launch markers, non-solid until chunk 07 defines interaction.
- Decor may dress the arrival circle's outer ring (non-solid); pads, terminal and heart cores stay completely clear.
- Sky is a procedural dome + star sprites + sun mesh (no cubemap/skybox); placeholder-free but chunk 11 owns the final sky.
- Sun direction is derived from the spawn (good first view); chunk 06/07 may replace it with a belt-wide sun.

### 5.6 Known issues / limitations
- Headless Chromium uses SwiftShader: F3 shows ~10 fps with shadows (was ~36 fps for the M0 temp scene). Not a hardware measurement; draw calls ~109, terrain 20,480 + props ~27–35k triangles. Must be profiled on real GPUs (chunk 14); a shadow/quality setting hook may be needed.
- Orbit-distance shadows look blocky (shadow distance 42 m tuned for gameplay); irrelevant at walking height.
- Survey camera is still a fly camera (no gravity/jump); the e2e invert-Y/sensitivity tests still use `LOOK_RADIANS_PER_PIXEL = 0.0022` (now exported from `SurveyCamera.ts`).

## 6. Hand-off notes for chunk 03 (player controller / camera / viewmodel)

### 6.1 Where things live
- `RunSession.world: RunWorld` → `planet: PlanetData` (`spec`, `biome`, `sampler`, `layout`, `catalog`, `collision`, `nav`, `validation`, `propShapes`), `view: PlanetView`, `sky`, `lighting`, `survey` (TEMPORARY — delete `SurveyCamera.ts`, its HUD line in `UIManager.buildHud`, `RunWorld.frameView/framePreset` users and `TestHooks.frameCamera` when the player camera lands, or re-point framing at the player camera).
- Spawn: `planet.layout.spawn` = `{ dir, position (planet-local, on the ground), forward (unit tangent toward a deposit) }`; world position = `spec.center + position`. The arrival circle (6 m) is flat and free of solids.
- `RunWorld.render()` must keep calling `sky.follow(cameraPos)` and `view.updateLod(cameraPos)` with the active camera position.
- Keep `RunSession.viewState` / `worldState` shapes (e2e reads them) or extend; add player state (position, up, grounded, velocity, motion mode) to `TestHooks.snapshot()`.

### 6.2 TerrainSampler contract (planet-local; centre = origin)
- `surfaceRadius(dir)` / `height(dir)` / `surfacePoint(dir, out)` — `dir` must be unit length; pure and deterministic.
- `surfaceNormal(dir, out)` — outward unit normal; basis-independent; safe at poles/seams.
- `heightAbove(p, dirOut)` — signed radial height of a planet-local point; `slopeDeg(dir)`.
- `minRadius` / `maxRadius` — conservative shell bounds; `radius` — nominal.

### 6.3 CollisionWorld contract (WORLD space, metres)
- Layers: `CollisionLayer.TERRAIN | PROP | DEPOSIT | ENEMY | PLAYER | PICKUP`; `SOLID_MASK` = terrain+prop+deposit (movement), `RAY_MASK` = solid+enemy (hitscan).
- Shapes: `addSphere/addCapsule/addBox(…, layer, owner)` → handle; `remove`, `setEnabled`, `updateSphere/updateCapsule` (moving bodies re-bucket). Deposit shapes are registered with `owner = prop.id`; `PlanetData.propShapes.get(prop.id)` lists the handles to remove when a deposit depletes (chunk 04).
- `raycast(origin, unitDir, maxDist, mask, out: RayHit)` → nearest hit (`distance`, `point`, `normal`, `layer`, `handle`, `owner`); terrain via bracketed root search (< 1 mm), shapes via 3D-DDA.
- `sweepSphere(start, delta, r, mask, out: SweepHit)` → earliest `t ∈ [0,1]`, contact `normal`, `position`; `t = 0` if the start overlaps.
- `sweepCapsule(foot, delta, up, r, height, mask, out)` and `moveCapsule(foot, delta, up, r, height, mask, out: MoveResult)` — capsule = 3 spheres at foot+up·{r, h/2, h−r}; **position is the FOOT**. `moveSphere(centre, …)`. Move = resolve start overlap → ≤ 4 sweep-and-slide iterations (crease handling) → final resolve. `MoveResult`: `position`, `hit`, `normals[0..normalCount)`, `layers`, `startResolved`, `iterations`. Classify ground with `dot(normal, up) ≥ cos(PLAYER.maxSlopeDeg)`.
- `resolveSphere(p, r, mask)` (mutates p), `overlapSphere(c, r, mask, out)`, `queryNearby(c, r, mask, out)`.
- Terrain helpers: `upAt(p, out)` (radial up), `terrainHeightAbove(p)`, `terrainNormalAt(p, out)`, `surfacePointBelow(p, out)`, `terrainClearance(p, r, nOut)` (≈ height·cos(slope) − r, negative = overlapping).
- Pre-allocate `createRayHit()/createSweepHit()/createMoveResult()` once per system and reuse (no per-tick allocation inside the hot paths except small temporaries in `moveCompound`).
- Suggested controller loop: gravity along −`upAt(foot)`; `moveCapsule` with the tick delta; ground probe = `sweepCapsule(foot, −up·(stepHeight+skin))` when not ascending; snap down only when falling/grounded (§4.3).

### 6.4 NavigationGraph (for chunk 05 AI)
`nearestNode(p)`, `findPath(from, to, outNodes)`, `nextWaypoint(from, to, out)`, `nodePosition(i, out)`, `inMain(i)`, `distanceToGraph(p)`; nodes avoid solids for a 0.45 m agent. Rebuild (or mark nodes blocked) if solid props change at runtime; deposits are solid, so depleting one leaves nav conservative (still valid).

### 6.5 Still valid from chunk 01
- Create everything through `RunSession.scope`; subscribe only via `this.events`. `tick(dt, input)` is fixed 1/60 s; `render(alpha)` interpolates only. Input: `InputSnapshot` (`down`, `pressed`, `lookX/lookY`). Settings via `applySettings` (FOV live). Camera toggled by `setCameraActive`. Tuning in `PLAYER`, seeds via `deriveSeed`/`Rng` (no `Math.random()` in generation).
- `run.spec.ts` E02/E10/E11 now assert survey-camera behaviour (forward motion along `view.heading`, yaw decreases on mouse right, pitch delta = 0.0022 × sensitivity × px, held keys cleared across pause); `world.spec.ts` asserts the camera stays above terrain. Update these to the player controller's semantics in chunk 03.
