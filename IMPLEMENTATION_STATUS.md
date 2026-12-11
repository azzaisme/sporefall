# SPOREFALL — Implementation status

Source of truth: [`docs/SPEC.md`](docs/SPEC.md). This file is updated at the end of every chunk with real evidence
(commands run and their results). Status words: **Done** (gate met with evidence), **Partial** (some evidence,
remaining work named), **Not started**.

Last updated: 2026-12-11 — chunk 01 (M0 bootstrap) on branch `chunk/01-bootstrap`.

---

## 1. Chunk plan

| # | Milestone | Scope | Status |
|---|---|---|---|
| 01 | M0 | Bootstrap & lifecycle | **Done** (this chunk) |
| 02 | M1 | Planet terrain sampler, mesh, collision | Not started |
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
| M1 One tiny world | Walk full lap and across poles; aim stable; jump/dash no tunnelling; grounded correct; curved horizon; 10-minute idle/movement stability | Not started |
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
| U01 | PRNG/seed | Partial | `seededRandom.test.ts`: mulberry32 reference values, determinism, derived seeds, seed parsing/hashing. Generation reproducibility (centres/roles/anchors/graph) → chunk 06. |
| U02 | 100+ generated seeds | Not started | chunk 06 |
| U03 | Geometry | Not started | chunk 02 |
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
| E02 | New contract | Partial | `run.spec.ts`: difficulty + seed → briefing → skip → playing with **real pointer lock**, look/move change camera (temporary scene), keyboard-only start, 7 s auto-advance. Safe spawn/HUD → chunks 03/13. |
| E03 | Mine/fire/reload | Not started | chunks 04/05 |
| E04 | Upgrade terminal | Not started | chunk 08 |
| E05 | Transfer | Not started | chunk 07 |
| E06 | Map | Not started | chunk 07 |
| E07 | Heart encounter | Not started | chunk 10 |
| E08 | Complete run | Not started | chunk 10/14 |
| E09 | Defeat/retry | Not started | chunk 10 |
| E10 | Focus and menus | Partial | pointer unlock, window blur and hidden tab pause; clock/sim/camera frozen; keys held across pause cleared; no time debt on resume. No firing in menus / audio loops → chunks 04/12. |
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
- `src/scene/TempPlayScene.ts` — **TEMPORARY** lit sphere with a free-look/free-fly camera (Space/Shift up/down) so the loop is observable. Replace in chunks 02/03 with the real planet + radial controller; remove the "TEMPORARY M0 SCENE" HUD line in `UIManager.buildHud`.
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

## 5. Hand-off notes for chunk 02 / 03

- **Where gameplay goes**: `RunSession` (`src/app/RunSession.ts`). Replace `TempPlayScene` with the real world/player systems; create everything through `this.scope` (`scope.own(entity|mesh|material)`, `scope.listen(...)`, `scope.timeout(...)`, `scope.child(name)`) so restart teardown stays leak-free. Subscribe to the app bus only via `this.events` (an `EventScope<GameEvents>`, `src/app/events.ts`).
- **Tick contract**: `RunSession.tick(dt, input)` is called by `GameLoop` at exactly 1/60 s, only while `playing|extraction|escape` + no overlay + captured + visible. Follow the §14.4 order inside `tick`. `render(alpha)` is called every frame — interpolate visuals between previous/current sim states there; never mutate authoritative state in `render`.
- **Input**: `InputSnapshot` (`src/app/InputState.ts`): `held`, `pressed`, `released` (Sets of `Action`), `down(action)`, `lookX/lookY` raw pixels accumulated since the last tick (delivered once). Scale look with `settings.sensitivity` and `invertY` (see `TempPlayScene.LOOK_RADIANS_PER_PIXEL = 0.0022` rad/px — keep or retune, the e2e invert-Y test asserts this constant). Sprint hold/toggle lives in `settings.sprintMode`.
- **Settings**: `RunSession.applySettings(s)` is called on start and on every change (FOV is live). Camera near/far: `PLAYER.nearClip` 0.05 / `PLAYER.farClip` 1200.
- **Cameras**: `GameApp` enables the title backdrop in title/briefing and calls `session.setCameraActive(true)` when play starts; the run's camera must be toggled by `setCameraActive`.
- **Tuning**: use `src/config/player.ts` (`PLAYER`) and `src/config/world.ts` (`WORLD_TEMPLATES`, `BELT`); seeds via `Rng`/`deriveSeed` from `src/math/seededRandom.ts` (no `Math.random()` in generation).
- **Tests**: unit tests go in `tests/unit/*.test.ts` (node env, no GPU). E2E helpers in `tests/e2e/helpers.ts` (`startRun`, `snap`, `releaseCapture`, `ensureCaptured`, `watchPage`, PNG `decodePng`/`regionStats`). Extend `TestHooks.snapshot()` with read-only player state (position/up/grounded) for M1 e2e.
- **Diagnostics**: add new counters to `GameApp.stats()` and `Diagnostics.frame()`.
- `run.spec.ts` E02/E10/E11 assert temporary fly-camera behaviour (W moves −Z, yaw/pitch from `view`, held D moves x); update those assertions when the real controller lands.
