# SPOREFALL — Implementation status

Source of truth: [`docs/SPEC.md`](docs/SPEC.md). This file is updated at the end of every chunk with real evidence
(commands run and their results). Status words: **Done** (gate met with evidence), **Partial** (some evidence,
remaining work named), **Not started**.

Last updated: 2026-12-11 — chunk 07 (M3 part 2: launch pads, real transfer flights, active-world switching, per-world persistence, belt map + guidance markers; M3 gate met) on branch `chunk/07-transfer`.

---

## 1. Chunk plan

| # | Milestone | Scope | Status |
|---|---|---|---|
| 01 | M0 | Bootstrap & lifecycle | **Done** |
| 02 | M1 | Planet terrain sampler, mesh, collision | **Done** — see §5 |
| 03 | M1 | Radial player controller, camera, viewmodel | **Done** — see §7 |
| 04 | M2 | Mining, deposits, pickups, currency, Rivet Carbine | **Done** — see §9 |
| 05 | M2 | Skitter + Sporeling, damage system, damage numbers, first SFX/VFX | **Done** — see §11 |
| 06 | M3 | Belt generator + validator (7 worlds, seeds), per-role content, all worlds rendered, network strands | **Done** — see §13 |
| 07 | M3 | Transfer flight, launch pads, map, per-world persistence, distant LODs | **Done** — see §15 |
| 08 | M4 | Scatter Drill + Arc Driver, upgrade terminals/menu, difficulty | **Done** (this chunk) — see §17 |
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
| M1 One tiny world | Walk full lap and across poles; aim stable; jump/dash no tunnelling; grounded correct; curved horizon; 10-minute idle/movement stability | **Done** — world/collision/nav (§5) + player controller, camera, viewmodel (§7): laps over both poles on 128 seeds, dash-into-every-prop no tunnelling, ground error ≤ 0.12 m, 10-minute soak, real-browser walk/turn/jump/dash, curved horizon screenshots |
| M2 Core feel | Mine/kill/pickup loop works; no duplicate rewards; weapon/reload correct; first 90 seconds enjoyable; no placeholder sound/graphics for implemented mechanics | **Done (automated evidence)** — mine → shatter → orbs → currency (§9) and mine → intro Skitter → shoot → damage numbers → kill → orbs credited once, shield → HP → defeat → retry, all in a real browser (§11); unit + headless sim + 5-min soak. Procedural models/animation/VFX/SFX for every implemented mechanic. "First 90 s enjoyable" is a human judgement: owner playtest at the end (no human playtesting before then, per owner decision) |
| M3 Seamless belt | All worlds reachable; 100+ seeds validated; actual real-space transfers both directions; revisit preserves mined nodes; safe camera/landing | **Done** — belt (§13) + chunk 07 (§15): every edge's route validated on 100 seeds × both directions; real flights over every edge of a generated belt in both directions land on the correct world inside its landing circle (headless, real input); real-browser E05 flight S→neighbour→S with real keys, destination growing, no reload, mined deposit still depleted on return; persistence of deposits/wildlife/pickups; keep-view flight camera + capture levelling; landing-circle fallback; Tab map (E06) |
| M4 Progression | All upgrades change actual behaviour; all enemies telegraph and die; alarm and tier affect actual spawns/visuals; economy atomic | **Partial** — chunk 08 (§17): three complete weapons, every §10.1 upgrade changes real behaviour (unit + real-browser E04), atomic economy, difficulty table. Remaining enemies, hazards, alarm/tier, director → chunk 09 |
| M5 Full contract | At least one whole successful run and one defeat; all heart orders supported; no softlocks; restart/new seed works; no debug cheats needed for manual win | Not started |
| M6 Presentation | No placeholder models/buttons/text; title and gameplay screenshot visually coherent; sounds distinct; all settings functional; readable at 720p | Not started |
| M7 Release QA | Mandatory gates in §16 pass or explicit unresolved blockers; static production build verified in iframe-like host; ZIP contains root index and works; deliver actual release artifacts | Not started |

## 3. Test matrix (spec §16)

### 3.1 Unit tests (`npm test`, `tests/unit/`)

| ID | Test | Status | Evidence / remaining |
|---|---|---|---|
| U01 | PRNG/seed | Done | `seededRandom.test.ts`: mulberry32 reference values, determinism, derived seeds, seed parsing/hashing. `terrain.test.ts` + `planet.test.ts`: per-world terrain/placement/nav reproduce per seed. `belt.test.ts` (chunk 06): same seed/version → byte-identical belt (centres, roles, radii, graph, links, corridors); every world's reserved circles, deposits, anchors, spawn identical; full time-sliced BeltBuilder == one-shot generation (nav node/edge counts too); 30 seeds → 30 distinct centre sets, ≥ 8 distinct graphs; different seed → different world layouts. |
| U02 | 100+ generated seeds | Done | `belt.test.ts`: 120 seeds (`BELT_SWEEP=N` to change): bounded attempts (≤ 29), restated graph rules (3 hearts, 1 extraction, connected from S, cycle), `validateBeltLayout` (graph rules incl. two branches/hearts across branches/extraction ≤ 2 jumps from each heart/degree ≤ 4, edges 90–155 m, ≥ 40 m surface clearance with terrain+prop allowance, corridors clear of every other world, extent ≤ 600 m, not a line, vertical depth, ≥ 2 worlds framed in the first view) and `validateBeltWorlds` on the REAL generated layouts of all 7 worlds (pad + landing circle per link within 26 m of the destination direction, ≤ 20° and unobstructed; §5.3 deposits/anchors/decor/pods/clusters; terminal/heart arena/beacon sites; real-extent clearance and corridors) → all empty. Fallback: forced (`maxAttempts: 0`) and `fallbackBelt` validate (layout + worlds). Graph rules each catch a crafted violation. Extra manual sweep: 400 seeds, 0 fallbacks, 0 issues. |
| U03 | Geometry | Done (per-world scope) | `terrain.test.ts`: finite radius/normal at poles, axes and cube-face seams/corners; no divergence across 2 mm offsets; normal vs independent FD tangent (≤1.1°); spec height ranges for all 7 biomes; flattened reserved circles; watertight geodesic topology; every render vertex (both LODs) on the collision function; outward winding; render-vs-collision ground error ≤ 0.12 m on walkable slopes for every biome at max radius. `collision.test.ts`: primitives vs hand values; terrain rays vs analytic sphere (<0.1 m); grazing rays never skip a crossing; nearest hit across props/terrain + masks; 120-prop brute-force ray agreement; swept sphere no tunnelling at 400 m/s and across the highest thin crest; thin pole hit with 60 m step; wall slide; curved-ground slide; start-overlap resolution (prop + terrain); capsule vs 60 props; remove/update shapes. `planet.test.ts`: anchors/deposits/spawn outside blockers, solids outside reserved circles (40 + 20 seeds), props seated on ground. |
| U04 | Radial orientation | Done | `radialOrientation.test.ts` (8): great-circle loops (90/720/5000 steps) and meridian loops over both poles with headings along/across/opposite the path — heading keeps its exact angle to the geodesic (< 1e-9 rad), returns to start, per-step turn ≤ up change (no snap); exact pole passes; antiparallel input = deterministic π about previous right (+ near-antiparallel continuity); near-vertical pitch clamped ±85° with camera basis orthonormal, forward = view, right ⟂ radial up (no roll); 20k-step random up walk with yaws; degenerate resets; real generated planet walk with turning (frame up = radial up, orthonormal throughout). |
| U05 | Movement | Done | `playerMovement.test.ts` (12) on generated Safehaven: accel/decel rates and walk clamp, diagonal normalisation (W+D = 8.5 m/s), sprint hold/toggle, mining 75 %, shot-while-sprinting → walk then back, jump apex = v²/2g and air time 2v/g, single landing event, no double jump, jump buffer (≤ 120 ms jumps on touchdown, 150 ms does not), coyote (≤ 100 ms after leaving a ledge), dash 19 m/s × 0.19 s, 2.0 s cooldown with spam ignored, air dash holds altitude with ≤ 0.42 rad correction, 30° ramp climbed / 62° ramp never climbed, steep-surface slide to the ground, 0.30 m step taken / 0.50 m ledge blocks (jumpable), identical per-tick trajectories at 24/30/60/120/144 Hz through InputState + GameLoop. `playerModes.test.ts` (5): surface/localAir, recovery from NaN / out-of-bounds / under-terrain / corrupted heading, external transfer/capture hook complete + abort, body switch. `playerSimulation.test.ts` (10): see §7.2. |
| U06 | Transfer | Done | `transfer.test.ts` (10): 100 seeds × every edge both ways (`TRANSFER_SWEEP=N`) → planned route valid/finite, clear of every other world by clearance + 3 m steering + 2 m, never grazing its own worlds, radial ends, 2.5–4.5 s by length; real flights over every edge of the curated belt both ways with full WASD steering → correct world, inside the landing circle, grounded ≤ 0.12 m, no solid overlap, gravity body + gameplay world switched, no recovery/fallback, actual positions clear of other worlds; hold Space 0.25 s launches, tap jump / dash / jump started off the pad never; E and Space held through flight + landing → exactly one launch; target = pad link even when aiming at another world, overlap choice by aim; corrupted belt (world in the corridor) → cancelled before launch, no penalty; NaN mid-transit → landing-circle fallback; surface recovery still works after; pad lock API; reload/shield regen continue in flight, nothing fires; §11.1 first-travel beat + nearest-heart guidance; persistence (below); map shortest paths. `travelUi.test.ts` (4): map layout (inside box, label spacing, deterministic) + marker edge/behind-camera placement. |
| U07 | Hit/damage | Done (armour values → chunk 09 Bulwark) | `playerVitals.test.ts` (8): shield before HP … death once. `combat.test.ts` (6): nearest hit, terrain/prop occlusion, exactly-once application, multipliers, weakspot 1.5× crit, one request per pellet. `enemies.test.ts` (chunk 05): one pellet through overlapping head+body hitboxes → ONE damage event (crit 21 = 14 × 1.5 on the weakspot), prop between player and enemy blocks the shot, projectile sweep (200–300 m/s shots never tunnel through a 0.12 m solid or the player capsule; player hit once), terrain occludes a shot aimed through the planet, shield first then HP through Gameplay (first bite = 10 shield / 0 HP), death once + no damage after death, several lethal requests in one tick → one death. |
| U08 | Weapons | Done | Chunk 08 `arsenal.test.ts` (15): Scatter Drill 1.45/s + Arc Driver 2.5/s semi-auto (holding fires once, mashing capped at the rate), 6 / 1.35 s and 10 / 1.5 s magazines with auto reload and nothing firing mid-reload, reload interruption by switching keeps both magazines, 1/2/3 select owned only + wheel cycles/wraps + swap < 0.25 s blocks fire, terminal unlock = full magazine + equipped, Expanded Magazine capacities (30/8/13 → 36/9) with rounds only on the next reload, scatter falloff 100 % ≤ 8 m → 72.5 % at 14 m → 45 % at 20 m, 8-pellet pattern deterministic per (seed, shot), inside the 5° half-angle, max pair > 7°, min pair > 1°; point-blank pellets on real hitboxes = one request per hitting pellet; Arc chain on a real planet: 35 to the struck enemy + 16 to ≤ 2 more, ≤ 5 m hops, no repeats, dead and far creatures excluded, exactly one damage event per target; a wall between two enemies blocks the jump; a deposit hit never chains; accuracy = shots with ≥ 1 enemy hit / eligible shots. Earlier `weapons.test.ts` (11): 8/s auto with 7/8-tick cadence, identical shot ticks at 24/30/60/144/240 Hz through GameLoop, bounded catch-up + no banked burst, 24-round capacity, auto reload on empty with ONE dry click, 1.15 s reload, manual R only when not full, no firing while reloading/mining/locked/dead, switch cancels reload and keeps the magazine, swap < 0.25 s, semi-auto edge + 0.15 s buffer, stats = base × modifiers (live fire-rate upgrade changes cadence), falloff 100 % ≤ 30 m → 75 % at 45 m, spread deterministic per (seed, shot), inside 1.2°/2.4° cones. Scatter pattern / arc unique targets → chunk 08. |
| U09 | Mining/reward | Done | `economy.test.ts` (12): exact denomination sums (5,000 random splits), payouts 12/24/42 + refinery rounding, ledger never negative / atomic `trySpend` / repeated purchases, beam 40 dps in 10 Hz ticks depletes a standard deposit in 1.0 s on a real planet, exactly one depletion event (further beam + shots ignored), shapes removed, beam blocked by range and terrain, `canMine=false` → no beam, weapons 25 % with stages 1→2→3, refinery affects only later depletions, persistence rebuild keeps depleted/HP, orbs settle + float, magnet credits each orb once within 0.4 s, cap 120 merges/credits immediately with zero loss, health packs only when missing HP + snapshot/restore no duplicates, `creditMagnetised` once. `gameplay.test.ts` (3): whole loop through real `InputState` (RMB → deplete → 12 M, LMB/R/mining/dead gating, suspend stops the beam). Chunk 07 (`transfer.test.ts`): travel persistence — a depleted deposit stays depleted with its shapes removed after S → neighbour → S, killed wildlife stays dead, the live creature is restored in place with its HP, free pickups restored, the orb magnetised at departure credited exactly once (ledger + stored = pending, nothing lost or duplicated), no new spawns in the 2 s re-entry grace. |
| U10 | Economy/upgrades | Done | Chunk 08 `upgrades.test.ts` (17): catalogue = §10.1 table; every ranked upgrade's price per rank, cap ("MAX RANK", nothing spent); Weapon Power/Cycle/Quick Loader additive from base (14 × 1.6, not 1.2³; idempotent `apply()`), Arc chain damage scales too; Expanded Magazine rounds up, no conjured rounds; Armour/Shield grant on purchase and recompute from base; Sprint/Dash change a real PlayerController (speed ≤ 1.2× walk, cooldown 1.2 s); coil/magnet/refinery live ranks (payout at depletion = future only); Gameplay wiring (beam DPS × 1.7, unlock equips, spent/purchases); unaffordable → no change; 20 rapid clicks with 130 M buy exactly 2 ranks; spamming all upgrades never negative / never past caps; Emergency Repair full-refusal, +40 HP + full shield, repeatable; unlock once; dead cannot buy; before → after lines. Difficulty: table, vitals (120 HP / 3 s, 6 s), wave omission rule, difficulty × tier HP rounded once, spawned creatures carry the run difficulty × tier. `terminal.test.ts` (4): station on S/G/C/X (not hearts), solid, valid planets; cannot walk through; reach 2.5 m + LOS + facing; E → one request; registry cleanup. Ledger atomicity in `economy.test.ts`. |
| U11 | Director | Partial | `enemies.test.ts`: ambient spawning 0 until the first depletion, flagged intro Skitter, second after the first encounter, capped trickle (3 simulated minutes ≤ cap), spawn anchors (8–20 m, landing zone excluded, clear of solids/enemies, outside the near-field view, rejections). Alarm clamp/decay, tier, budgets → chunk 09. Chunk 07: off-world worlds suspended (no simulation; enemies snapshot/clear/restore) and the 2 s re-entry spawn grace (`transfer.test.ts`). |
| U12 | Encounters | Not started | chunk 10 |
| U13 | Extraction | Not started | chunk 10 |
| U14 | Stats/scoring | Partial | `stores.test.ts`: score formula incl. clamping/time bonus, debug runs never saved. Active clock/accuracy/retry reset → chunk 10. |
| U15 | Persistence | Done (M0 scope) | `stores.test.ts`: corrupt JSON, out-of-range/wrong-type settings, unavailable/throwing storage, unversioned→v1 migration, score sorting/max history, tutorial reset. Re-check when new persisted fields are added. |
| U16 | Lifecycle | Done (M0 scope) | `lifecycle.test.ts` (EventBus scopes/stale emits, ResourceScope reverse-order idempotent dispose, DOM listener/timer counters, child scopes, error-safe dispose), `PhaseMachine.test.ts` (phase/overlay guards), `InputState.test.ts` (edges once per tick, quick taps, blur/capture clears keys, no fire on lock-acquiring click), `GameLoop.test.ts` (clamp, catch-up cap, dropped counter, no time debt after pause). |

### 3.2 Browser / e2e tests (`npm run test:e2e`, `tests/e2e/`)

| ID | Scenario | Status | Evidence / remaining |
|---|---|---|---|
| E01 | Load production URL | Partial | `boot.spec.ts`: title + 3D canvas (pixel-variance check), 4 buttons, no console errors/404/external requests, on test and production builds. Re-verify after art pass (chunk 11). |
| E02 | New contract | Partial | `run.spec.ts`: difficulty + seed → briefing → skip → playing with **real pointer lock**, W walks the player along its heading on the ground, mouse turns, keyboard-only start, 7 s auto-advance. `world.spec.ts`: Safehaven valid, player spawns grounded in the arrival circle with the eye at 1.63 m, walking keeps ground contact and the radial up turns, same seed → identical world. `player.spec.ts`: real keyboard walk/sprint/jump/dash, real DOM mouse turn/pitch (0.0022 rad/px), HUD vitals + dash readout. Final HUD → chunk 13. |
| E03 | Mine/fire/reload | Done | `mining.spec.ts`: real RMB mining → depletion → orbs → currency, LMB fire, R reload, audio gating. `enemies.spec.ts` (chunk 05): mining the first deposit wakes the intro Skitter (threat marker `SKITTER · N m`, ≥ 8 m away, emerging), `LMB — FIRE` hint, real LMB (+ R reload) kills it while tracking → white/yellow damage numbers in the DOM, kill reward exactly once (currency = deposit + 5 M), second Skitter follows; no console errors. |
| E04 | Upgrade terminal | Done | `upgrades.spec.ts` (2, one shared run): walk to the Safehaven station with real W until `E — UPGRADE TERMINAL` (≤ 2.5 m, LOS), real E → overlay (sim frozen, clock unchanged over the whole visit, mouse freed); 0 M → cards disabled `NEED 45 MORE` and a forced click is refused; buy Weapon Power → real damage 14 → 16.8, currency/rank/status update; Cycle Accelerator maxed → `MAX RANK`; 5 parallel + 3 more clicks with 215 M → exactly ranks 2+3, 10 M left; ←/→ switch tabs; Scatter + Arc unlock → equipped; Esc → visible pause → Resume re-captures; E reopens, its RESUME closes. Then: Arc fires (chain links + accuracy 1/1), key 2 → Scatter fires 8 pellet streaks, R reload, wheel ↑/↓ and key 1 switch (reload cancelled, magazine kept), HUD name/icon/owned chips. Screenshots `m4-*`. |
| E05 | Transfer | Done | `transfer.spec.ts`: mine a deposit, walk onto the pad with real W (prompt `E — JUMP TO …` with distance/role/status), a tap jump does not transfer, aim + real E → actual flight (destination angular size grows ≥ 1.6×, departure shrinks), lands on the correct world (HUD `SPOREFALL / <WORLD>`, gravity body, full view, landing ≤ 0.15 m), same session (no reload), bounded frame intervals; back with a real held Space → mined deposit still depleted; no console errors. Screenshots `m3-launch-pad/aim`, `m3-transfer-midflight/side/landing`. |
| E06 | Map | Done | `transfer.spec.ts`: real Tab → map (paused, mouse freed): seven named nodes in belt order, one line per edge, current/status lines, 3 hearts + extraction; click a heart → waypoint, route = shortest path, `NEXT PAD: JUMP TO …`, route edges highlighted; active clock frozen; Tab closes → run resumes only with capture (pause + Resume when the lock is not re-granted); in-world pad + waypoint markers (≤ 3, no wildlife); Esc → pause → Resume re-captures; locked pad shows `LAUNCH LOCKED — HEART ENCOUNTER IN PROGRESS` and never launches. Screenshot `m3-belt-map.png`. |
| E07 | Heart encounter | Not started | chunk 10 |
| E08 | Complete run | Not started | chunk 10/14 |
| E09 | Defeat/retry | Partial (basic defeat screen) | `enemies.spec.ts`: a Skitter's bites hit shield first then HP (wedge indicator shown), its lethal bite → 1.4 s death beat → `defeat` phase (simulation frozen, mouse released, `CONTRACT FAILED — SKITTER`, time/M/kills) → RETRY SAME SEED → new session, same seed, full vitals, no wildlife carried over. Full results/scoring → chunk 10. |
| E10 | Focus and menus | Partial | pointer unlock, window blur and hidden tab pause; clock/sim/camera frozen; keys held across pause cleared; no time debt on resume (§5.4). Chunk 04 (`mining.spec.ts`): pause while mining stops the beam and its loop and suspends audio, menu clicks never fire, resume has no ghost loop, single AudioContext. Music → chunk 12. Chunk 07: the Tab map pauses (clock frozen) and resumes only with capture (E06). |
| E11 | Settings | Partial | FOV/sensitivity/invert Y persist across reload and apply to the camera; reset defaults; corrupt storage; reduced motion disables head bob, viewmodel stride and sway live (`player.spec.ts`). Audio mute/quality assertions → chunks 12/13. |
| E12 | Repeated restarts | Partial | 5 pause→restart cycles + 3 main-menu cycles: entities, DOM/bus listeners, scopes, timers, update handlers all constant; one live session. Spec asks 10 cycles + ghost sounds → chunk 14. |
| E13 | Viewport | Partial | 1280×720 and (chunk 05) 1920×1080: combat HUD — weapon readout entirely right of the viewmodel (> 86 % of the width), damage numbers never within 30 px of the crosshair; touch-only phone gets "DESKTOP REQUIRED". Small desktop → chunk 13. |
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
- ~~`src/scene/TempPlayScene.ts`~~ — replaced in chunk 02 by the generated Safehaven (`RunWorld`). ~~`SurveyCamera`~~ — removed in chunk 03 (player controller + RadialCamera); its HUD line is gone.
- `src/scene/TitleBackdrop.ts` — **TEMPORARY** primitive spheres/cones orbital backdrop. Replace in chunk 11 (art pass).

### 4.3 Settings wiring status
Wired now: mouse sensitivity, invert Y, FOV (live camera), render scale + quality (device pixel-ratio cap: Low 1.0 / Medium 1.25 / High 1.5 × render scale), reduced motion (title drift, briefing animation, head bob, landing dip, camera shake, viewmodel breathe/sway/bob/landing, HUD bar transitions), camera shake, head bob (also gates the landing dip), hold/toggle sprint (chunk 03), high-contrast colours, difficulty preference. Persisted and validated but no effect yet (no systems exist): master/music/SFX volume (chunk 12), damage numbers (chunk 05), hints (chunk 13), system messages (chunk 10/13).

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
- **RunSession** now owns `RunWorld` (`src/scene/RunWorld.ts`): generated Safehaven + sky + lighting + **TEMPORARY `SurveyCamera`** (removed in chunk 03; replaced `TempPlayScene`): free-fly camera whose heading is parallel-transported in the local radial frame, moved through `CollisionWorld.moveSphere` (0.35 m body) so it slides over terrain/props; speed scales with altitude up to 160 m.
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
- ~~Survey camera is still a fly camera~~ — resolved in chunk 03 (player controller; look constant now `PLAYER.lookRadiansPerPixel` = 0.0022).

## 6. Hand-off notes from chunk 02 (consumed by chunk 03; contracts still valid)

### 6.1 Where things live
- `RunSession.world: RunWorld` → `planet: PlanetData` (`spec`, `biome`, `sampler`, `layout`, `catalog`, `collision`, `nav`, `validation`, `propShapes`), `view: PlanetView`, `sky`, `lighting`, `camera: RadialCamera`, `viewmodel: Viewmodel` (the survey camera is gone; `framePreset` now detaches the RadialCamera for QA shots).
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
- (Done in chunk 03) e2e now asserts player-controller semantics.

## 7. M1 part 2 evidence (chunk 03)

### 7.1 What was built
- **RadialFrame** (`src/player/RadialFrame.ts`, quaternion helpers in `src/math/quat.ts`): tangent heading quaternion (local +X right, +Y up, −Z forward). `transportTo(newUp)` applies the shortest-arc rotation from the frame's own up to the new radial up (antiparallel → π about the previous tangent right, deterministic), then re-orthonormalises with the exact up, falling back to the previous tangent forward if a projection ever degenerates. Yaw about local up; pitch is a separate scalar clamped ±85° in camera space; camera quaternion = heading × pitch (no roll beyond curvature). Never references a global axis.
- **PlayerController** (`src/player/PlayerController.ts`, pure, node-testable): fixed 1/60 s against `CollisionWorld`; gravity source is a tracked `GravityBody { id, collision }`. Per tick: transport heading **and velocity** by the same rotation (momentum follows the curved surface); look; timers (jump buffer 120 ms, coyote 100 ms, dash cooldown, shot lockout) with exact-zero countdown; wish vector normalised (diagonals not faster); ground accel 52 / decel 44 toward walk 8.5 / sprint 12.5 (hold or toggle), × 0.75 while `mining`, sprint suppressed for 0.2 s after `notifyShotFired()`; air accel 16 that never brakes (dash/sprint carry kept); jump 8.5 m/s with trapezoidal radial integration (apex exactly v²/2g, air time 2v/g, step-independent); dash 19 m/s × 0.19 s, 2.0 s cooldown, tangent, altitude held in the air, ≤ 2.2 rad/s air correction, exit clamped to sprint speed. Movement = tangential `moveCapsule` (along the ground plane when grounded) with **step-up** (lift 0.35 m, advance ≥ 0.1 m, settle; support-height check so tall ledge edges cannot be perched on; "lip" state keeps velocity so the next tick clears it) and **steep slopes as walls** while grounded (rise limited by the walkable slope), then the radial move where steep contacts turn a fall into a **slide**. Ground probe (shrunk 3 cm so a wall touched sideways is not "ground") + snap to 2 cm skin only when not ascending — a jump is never cancelled. Terrain walkability uses a **footprint-smoothed normal** (`TerrainSampler.footprintNormal`, ±0.2 m) with a 2° tolerance over 48°, the same estimator navigation now uses. Grounded velocity never exceeds what was actually achieved (pressing into a wall reads ~0 m/s). Landing event once per touchdown with impact speed. Modes: `surface`, `localAir`, `recovery` (non-finite / > 60 m above the shell / > 1 m under terrain / invalid heading → last valid ground position, zero velocity, no penalty), `transfer`/`capture` via `beginExternal(ExternalMotion)` (chunk 07). No fall damage (movement never calls vitals).
- **PlayerVitals** (`src/player/PlayerVitals.ts`): health 100 (+20 max on Surveyor) / shield 40, shield first, clamp, regen 12/s after the difficulty delay (3/5/6 s, `setRegenDelay` hook), heal, death fires once (`onDeath`) → `playerDied` bus event. Not yet wired to enemies (chunk 05); a dead player gets no movement/jump/dash.
- **RadialCamera** (`src/player/RadialCamera.ts`): eye/rotation interpolated (lerp/slerp) between the last two ticks by render alpha; near 0.05, far 1200, FOV live from settings; head bob (stride-driven, radial up + frame right), landing dip (impact-scaled, eased), shake API (`addShake`, pitch/yaw only) — each off under reduced motion or its toggle; effects frozen while paused (render dt 0). QA `setOverride` for framed screenshots.
- **Viewmodel** (`src/player/Viewmodel.ts`, geometry `src/art/ViewmodelModels.ts`): procedural Rivet Carbine — chamfered alloy receiver/shroud/rail/sights, rivets, vented shroud with hazard-yellow band, muzzle brake, hazard-striped rivet magazine, energy cell, charging bolt, under-barrel mining emitter with lens; cyan power lines/nodes; gloved right hand on the grip and left hand on the foregrip with armoured cuffs, wrist status light and suit sleeves (6,548 tris). Rendered by a dedicated camera (priority 1, depth cleared) on a dedicated `Viewmodel` layer containing only the viewmodel and two viewmodel-only lights (key along the world sun, camera-relative fill), so it never clips into terrain and never renders the world; never part of gameplay collision. Animation: idle breathe, look sway, stride bob, landing response, mining emitter extend/vibrate/glow, muzzle glow; API for chunk 04 (§8).
- **HUD** (`UIManager`): `SPOREFALL / <WORLD>`, active clock, shield and health meters with values (regen highlight, low-health colour), `DASH ◉ READY` / `DASH ○ 1.4s` — all read from the authoritative vitals/controller at 10 Hz. Chunk 13 polishes.
- **Diagnostics (F3)**: player position, radial up, motion mode, grounded, speed (tangent/radial), height above terrain, ground slope, sprint/dash state, counters (jumps/dashes/landings/steps/recoveries), vitals, viewmodel triangles.
- **Test hooks**: `snapshot().player` (controller snapshot + vitals + camera/viewmodel presentation state); `holdAction` / `tapAction` (inject through the first bound code into the real `InputState`), `mouseMove`, `damagePlayer` (real vitals API), `poseViewmodel` (QA pose inspection), `frameCamera(preset | null)`.
- **Navigation fix (chunk 02 code)**: edges now also check the full footprint slope every ≤ 0.25 m (previously only the grade along the edge every 0.5 m, which let routes cross > 48° terrace faces diagonally). Safehaven generation ~90–150 ms in node (was 40–130).

### 7.2 M1 gate evidence (headless, `playerSimulation.test.ts`)
- **Laps over both poles**: nav-guided path spawn → north pole → antipode → south pole → spawn, driven by a path-following pilot that only uses yaw + forward intent (plus a jump if blocked 0.5 s, as a player would). Seeds 12345, 424242, SAFEHAVEN, 7, 99, 2027, 31337, GLASS REEF in the suite; **120-seed sweep** `LAP_SWEEP=120 npx vitest run tests/unit/playerSimulation.test.ts -t nav-guided` → 120/120 pass (3 seeds used one jump over a ~50° spot just off the nav line). Per lap: path ≥ 0.95 × circumference, passes within 10° of both poles, no stuck (waypoint progress every ≤ 3 s), 0 recoveries, 0 solid overlaps, never > 0.12 m under terrain, **exact ground gap** (bottom sphere vs densely sampled surface, independent of the controller) within [−0.12, +0.12] m, grounded > 85 % of ticks.
- **Straight great-circle lap** over both poles on a clear meridian (autopilot steering): grounded every tick, within 0.01 rad of both poles, cross-track < 0.25 m, gap ≤ 0.12 m.
- **No tunnelling**: sprint + ground dash and jump + air dash straight into every solid prop/deposit of seed 12345 (≥ 15 runs): never inside a solid, never under terrain.
- **10-minute soak** (36,000 ticks, random move/look/sprint/toggle/jump/dash/mining/shot flags): finite, 0 recoveries, 0 overlaps, gap ≤ 0.12 m, grounded > 60 %, max airtime < 2.5 s, max height < 9 m, > 40 distinct regions visited, > 200 jumps, > 50 dashes.

### 7.3 Commands run and results (2026-12-11, this branch)
```
npm run typecheck    → tsc --noEmit, exit 0
npm test             → Test Files 16 passed (16), Tests 155 passed (155), ~15 s
npm run build        → dist/assets/index-*.js 2,255 kB (592 kB gzip), exit 0
npm run test:e2e     → builds dist + dist-test, 25 passed (3.5 m), exit 0
npx playwright test tests/e2e/player.spec.ts -g "keyboard walks" --repeat-each 6 → 6 passed
npx playwright test tests/e2e/run.spec.ts -g "window blur" --repeat-each 12 → 12 passed (was 1–2/10 failing before the fix below, also on the chunk 02 base commit)
LAP_SWEEP=120 npx vitest run tests/unit/playerSimulation.test.ts -t nav-guided → 120 passed
```
New unit files: `radialOrientation.test.ts` (8), `playerMovement.test.ts` (12), `playerModes.test.ts` (5), `playerSimulation.test.ts` (10), `playerVitals.test.ts` (8), `viewmodel.test.ts` (3); shared harness `tests/unit/playerHarness.ts`. New e2e file `player.spec.ts` (5); `run.spec.ts` / `world.spec.ts` updated to player semantics.

### 7.4 Screenshots (real Playwright captures, inspected)
- `qa/screenshots/m1-safehaven-spawn.png` — first-person spawn view: Rivet Carbine + gloves lower right, guaranteed deposit ahead, basalt column landmark, curved horizon, HUD vitals.
- `qa/screenshots/m1-fp-crystals.png` — turned toward crystals/fungi: strongly curved horizon, column cluster, cyan deposit.
- `qa/screenshots/m1-fp-horizon.png` — after walking: columns + boulder, curved ground falling away.
- `qa/screenshots/m1-safehaven-surface.png`, `-ridge.png`, `-orbit.png` — QA framing (viewmodel hidden). `m1-ingame-diagnostics.png` — F3 with the player lines.
Iterated on: viewmodel size/pose (first pass filled half the screen), black metal (metalness without an environment map → near-zero metalness, lifted alloy palette, camera-relative fill light whose direction was initially inverted), bulky sleeves, left forearm crossing the frame.

### 7.5 Deviations / decisions
- Surveyor "+20 initial HP" is implemented as +20 **max** HP (120/120), so healing and the HUD stay consistent.
- Walkability tolerance: terrain/prop contacts up to 50° (48° + 2°) count as ground and terrain uses a ±0.2 m footprint-smoothed normal; navigation keeps the 48° limit with the same estimator, so nav paths are always climbable. Steeper than 50° = wall / slide.
- Velocity is parallel-transported with the heading (jump arcs follow the surface curvature, "local air" behaves like flat ground on any part of the planet).
- Dash: altitude held while dashing in the air (radial fall speed zeroed at dash start, no gravity during the 0.19 s); exits clamp to sprint speed. Dash is 11 whole ticks at 19 m/s (+ exit tick) at 60 Hz.
- Real mouse look in e2e: headless Chromium reports synthetic mouse moves under *real* pointer lock as (+x, −x) pairs (net zero, probed directly), so the mouse test releases the real lock and uses the test build's emulated capture; the events are still real DOM `mousemove`s through `InputManager → InputState → intent → controller`. Keyboard tests run under real pointer lock.
- e2e timing waits use simulated `activeSeconds`, because headless SwiftShader runs at ~10 fps and the fixed-step catch-up cap (5 steps/frame) makes simulation slower than wall time there.
- Viewmodel uses vertex-colour StandardMaterials (no textures), viewmodel-only lights and its own FOV (56°) so the weapon does not distort with the FOV setting.

- **E10 flake fix (pre-existing, chunk 01 code)**: when a real pointer lock was granted *after* the e2e helper had fallen back to emulated capture, `InputManager.releaseCapture()` only cleared the emulation and left the real lock on the canvas, so the pause menu was unclickable (1–2 in 10 runs of "window blur and hidden tab", reproduced on the base commit). Now a late real lock replaces the emulation and every release also exits a held real lock (production never emulates). The test also asserts the lock is released on pause.

### 7.6 Known issues / limitations
- Generation is ~2× slower after the nav slope fix (~90–150 ms per Safehaven in node). Seven worlds (chunk 06) ≈ 1 s; consider generating off the critical path or reusing slope samples.
- Head bob/dip/shake amplitudes and viewmodel sway are tuned by eye in headless screenshots only (no human playtest yet). Values live in `CAMERA_FX` / `Viewmodel` constants.
- Stars render as small squares and terrain stays faceted grey-blue (chunk 02 art; chunk 11 art pass).
- Performance still not measurable here (SwiftShader ~11 fps, draw calls ~125).

## 8. Hand-off notes for chunk 04 (mining, deposits, pickups, currency, Rivet Carbine)

### 8.1 Where things live
- `RunSession.player: PlayerController`, `RunSession.vitals: PlayerVitals`, `RunSession.world.camera: RadialCamera`, `RunSession.world.viewmodel: Viewmodel`. `RunSession.tick()` order today: intent → `player.tick` → `vitals.tick` → clock. Insert weapon/mining after the player tick (spec §14.4 step 3) and damage resolution after AI (step 5).
- Intent: `intentFromInput(InputSnapshot, look, out)` covers move/look/jump/sprint/dash only. Weapon actions are NOT consumed yet: read `input.down('fire')`, `input.pressed.has('reload' | 'weapon1..3' | 'weaponNext' | 'weaponPrev')`, `input.down('mine')` from the same per-tick `InputSnapshot` inside `RunSession.tick` (edges are delivered once per tick; the lock-acquiring click is already suppressed).
- Aim ray: origin = `player.eye` (current tick, world), direction = `player.frame.viewDir(out)` (unit, includes pitch). Use these in the sim, not the interpolated render camera. Hitscan against `planet.collision.raycast(origin, dir, range, RAY_MASK, hit)`; the viewmodel is never in the collision world.

### 8.2 Movement modifier flags
- `player.mining = true/false` each tick while the beam is active (speed × 0.75 while moving; the controller reads it every tick).
- `player.notifyShotFired()` on every shot: if sprinting, speed drops to walk for `PLAYER.sprintShotLockout` (0.2 s) — continuous fire keeps it at walk.
- `player.sprinting`, `player.dashing`, `player.grounded`, `player.mode` are readable for weapon logic (e.g. no firing during `transfer`).

### 8.3 Viewmodel animation API (`src/player/Viewmodel.ts`)
- `kick(strength = 1)` — recoil spring (kick back + muzzle rise, returns by itself) + muzzle glow pulse. Visual only; crosshair stays centred.
- `setReloadProgress(p | null)` — drive with the real reload fraction 0→1 each frame/tick: magazine out 0.08–0.38, in 0.5–0.78, bolt pull 0.82–1, left hand fetches the magazine. `null` = not reloading.
- `setSwapProgress(p)` — 0 = lowered out of view, 1 = ready (ease in/out). Spec swap < 0.25 s.
- `setMining(active, intensity)` — emitter extends, vibrates (not under reduced motion), lens glow ramps.
- `flashMuzzle(strength)`; mount points `muzzleMount` (barrel tip) and `miningEmitterMount` (emitter tip) are entities in viewmodel-camera space. For world-space tracer/beam origins, transform their camera-space position by the main camera's world transform (the viewmodel camera is a child with identity transform) or simply start tracers at `player.eye` offset right/down.
- New weapons (Scatter Drill, Arc Driver — chunk 08) can reuse the hands (`buildHand`) and the bevel/prism helpers in `ViewmodelModels.ts`.
- `RunWorld.camera.addShake(intensity)` for firing/impact shake (auto-disabled by settings).

### 8.4 Vitals / events / tests
- `vitals.damage(amount, source)` → `{ applied, shieldDamage, healthDamage, killed, ignored }`; `vitals.heal(n)`; `vitals.onDeath(cb)`; bus event `playerDied` (defeat flow is chunk 10).
- Test hooks: `holdAction('fire'|'mine', down)` / `tapAction('reload')` inject through `InputState` (mouse buttons too), `damagePlayer(n)`, `snapshot().player`. Extend `PlayerState` / the snapshot with weapon/mining state rather than adding parallel getters.
- Reuse `tests/unit/playerHarness.ts` (`planet(seed)`, `spawnPlayer`, `run`, `Pilot`, `exactTerrainGap`, `overlapsSolid`) for mining/weapon unit tests on real planets.

## 9. M2 part 1 evidence (chunk 04)

### 9.1 What was built
- **Weapon framework** (`src/player/WeaponController.ts`, tuning `src/config/weapons.ts` incl. `WEAPON_STATE`): data-driven for all three weapons; stats = `WEAPONS[id]` × `WeaponModifiers` (damage, fire rate, magazine rounded up, reload) read live each tick; separate cooldown / reload / equipped+swap / `interactionLock`; auto fire = elapsed cooldown with ≤ 2 shots per tick and no banked debt; semi-auto = edge + 0.15 s buffer; R reload only when not full, auto reload on empty, one dry click per pull (and one when the magazine empties under a held trigger); switch (1/2/3, wheel) cancels a reload and keeps that weapon's magazine; swap 0.22 s; unlimited reserve; `own(id, equip)` for chunk 08 unlocks. Fixed-step only.
- **Hitscan + damage** (`src/combat/Hitscan.ts`, `WeaponFire.ts`, `DamageSystem.ts`): centre ray from `player.eye` + view dir, deflected inside the 1.2° (still) / 2.4° (moving or airborne) cone by `shotSpreadUV(seed, shotIndex, pellet)`; one `CollisionWorld.raycast(RAY_MASK)` → nearest terrain/prop/deposit/enemy (player never in the mask); falloff 100 % to 30 m → 75 % at 45 m. `HitTargetRegistry` maps collision handles → (target, weakspot); `DamageSystem` queues typed requests and applies each exactly once in `resolve()` (step 5) with `DAMAGE_MATRIX` (mining 20 % vs enemies, 0 vs heart shell; weapons 25 % vs deposits), weakspot 1.5× = crit, armour multiplier, clamp, death once, listener events.
- **Mining** (`src/player/MiningController.ts`): RMB beam, 9 m, first solid, 40 dps in 10 Hz ticks (× Extraction Coil), sets `player.mining` (75 % speed), stops on menus/pause (`Gameplay.suspend`), transfer/dead (`canAct`). Mining owns the hands: no firing while the beam is active.
- **Economy** (`src/economy/`): `CurrencyLedger` (integer, never negative, atomic `trySpend`, change listeners); `rewards.ts` (`depositPayout` with refinery rounding, `splitReward` exact sums, 2–5 orbs by tier); `DepositSystem` (deposits as hit targets, HP 40/72/110, stages fissures → cracks → shattered, payout computed at depletion so refinery only affects the future, collision shapes removed, `onDepleted` alarm hook + bus event `depositDepleted` with `alarmGain` 6/9/14); `PickupSystem` (120-slot pool, outward burst, radial gravity, settle + float, 4.5 m magnet + `magnetPerRank`, 0.18–0.4 s curved flight to the chest, credit once, overflow → fewer orbs / merge into nearest resting orb / immediate credit, health packs HP-only and only when missing HP, `snapshot/restore/creditMagnetised` for chunk 07). Per-planet persistent state: `src/world/WorldRunState.ts` (`PlanetRunState.deposits/pickups/depletedCount`, `RunWorldStates`).
- **Gameplay bundle** (`src/app/Gameplay.ts`): owns the systems for the active planet; per tick aim query → mining → weapon → `damage.resolve()` → pickups; emits typed `FeedbackEvent`s consumed once at render by VFX/audio/HUD.
- **VFX** (`src/fx/`): `FxBatch` = one dynamic additive mesh (640 quads) for sparks, dust, impact flashes, tracers, beam core/glow, rings, magnet streaks, pickup halos (generated radial-gradient texture, recycles oldest when full, every effect drawn ≥ 1–2 frames even at low fps). `FxSystem`: muzzle flash (viewmodel layer), FOV-reconciled muzzle/emitter world positions, tracers clipped against solids and suppressed when the eye hit is < 1.1 m, per-surface impacts, segmented jittering beam + soft glow + end flare, 48 pooled tumbling crystal chunks along the tangent plane, expanding ground-hugging shatter ring, 120 pooled orb/health-pack entities with bob/spin. `DepositView`: deposits rendered as individual entities (excluded from instancing) with fissure strips cut ON the crystal facets (`src/art/Fissures.ts`), shudder on hit.
- **Viewmodel re-pose** (owner request): rest pose `(0.265, −0.188, −0.48)`, euler `(1.5, 2, −5)`, scale 0.55 (was `(0.175, −0.135, −0.36)`, `(5, −8, −5)`, 0.72): lower-right, smaller, barrel toward the crosshair; chosen after comparing 6 candidate poses in real screenshots. Recoil kick + camera micro-shake per shot, reload choreography driven by real progress, swap lower/raise, mining emitter extend/vibrate.
- **Audio foundation** (`src/audio/`): `AudioManager` (GameApp-owned; AudioContext created once on the first trusted pointerdown/keydown, buses master/music/SFX wired to settings with a limiter, 28-voice cap with priority stealing via pure `VoiceAllocator`, 16 pooled equal-power `PannerNode`s with inverse distance, ±6 % pitch from a dedicated RNG, loops with attack/release, `setPaused` stops everything + suspends while the run is not simulating, `stopAll` on session dispose). `Synth.ts` renders layered buffers: carbine (crack + rivet body + thump + delayed mech clack + tail, 4 variants), dry click, reload out/in/bolt, swap, seamless 2 s mining loop, sparks, crystal fracture, shatter chime, 8-note ascending pickup motif, rock/crystal impacts, hit tick. `GameAudio` maps feedback to cues (reload phases at 8/52/82 % of the real reload).
- **HUD** (`src/ui/CombatHud.ts`, `hints.ts`): `MYCELITE 148` (flash on gain), `RIVET CARBINE 18 / 24` (low-ammo colour) + reload bar, adaptive crosshair (gap from real spread and FOV), dot while mining, cyan brackets on targetable deposits, hit markers (white / amber crit / larger orange kill / soft cyan on deposits), deposit rarity + HP bar only when targeted, `+N M` popups aggregated over 0.7 s, contextual hints from current bindings (`HOLD RMB — EXTRACT`, `LMB — FIRE`, `R — RELOAD`), Hints setting respected. Seed line moved under the objective.
- **Test hooks**: `snapshot().gameplay` (weapon, mining, currency, pickups, deposits, aim, damage, fx incl. muzzle, depositView) and `snapshot().audio`; scenario hooks `approachDeposit(id|null, distance)` and `lookAt(x, y, z)`; `PlayerController.lookAt`.

### 9.2 Commands run and results (2026-12-11, this branch)
```
npm run typecheck    → tsc --noEmit, exit 0
npm test             → Test Files 22 passed (22), Tests 194 passed (194), ~19 s
npm run build        → dist/assets/index-*.js 2,334 kB (618 kB gzip), exit 0
npm run test:e2e     → builds dist + dist-test, 28 passed (3.9 m), exit 0
grep -rnE ':\s*any\b|as any|@ts-ignore|@ts-expect-error|TODO|FIXME' src tests scripts → only an English "any" in a comment
```
New unit files: `weapons.test.ts` (11), `combat.test.ts` (6), `economy.test.ts` (12), `gameplay.test.ts` (3), `audio.test.ts` (5), `fissures.test.ts` (2). New e2e file: `mining.spec.ts` (3). Real-browser check: before any click `audio.state = 'none'`, `contextsCreated = 0`; after Start → `running`, exactly 1 context across pause/resume.

### 9.3 Screenshots (real Playwright captures from `mining.spec.ts`, inspected)
- `qa/screenshots/m2-fp-carbine.png` — first-person spawn view with the re-posed carbine in the lower-right corner, crosshair clear.
- `qa/screenshots/m2-fp-deposit-target.png` — aiming at a deposit: cyan brackets, `STANDARD DEPOSIT 40 / 40`, `HOLD RMB — EXTRACT`.
- `qa/screenshots/m2-mining-impact.png` — beam from the emitter to the crystal, glowing fissures, impact flare, HP draining.
- `qa/screenshots/m2-shatter-loot.png` — shatter: tumbling chunks, orbs streaking to the player along curved paths.
- `qa/screenshots/m2-firing.png` — muzzle flash, tracer reaching the crystal, `18 / 24`.
- `m1-*` screenshots regenerate with the new pose (`player.spec.ts`).
Iterated on: viewmodel pose (6 candidates), tracers/flash invisible at headless ~10 fps (min-frame drawing, flash decay order), dotted beam (per-quad UVs: ribbons sample only the gradient's centre line), chunk size (−45 %), HUD readability over the weapon (stronger text shadow instead of a boxy backing).

### 9.4 Deviations / decisions
- Mining has priority over firing: while the beam is active the trigger is ignored (one tool in the hands at a time).
- Mining ticks land every 0.1 s of continuous beam time (no instant first tick): a standard deposit takes exactly 1.0 s.
- Deposits are no longer instanced (per-deposit entities: +~2–3 draw calls each, ~8–13 deposits/world) so they can crack and shatter individually.
- `LMB — FIRE` currently shows when aiming at a deposit beyond beam range; chunk 05 adds the Skitter-triggered prompt.
- Damage numbers above targets (white/yellow/cyan) are chunk 05; chunk 04 shows hit markers + `+N M` reward numbers.
- E2E mouse-button tests use the test build's emulated capture after confirming real pointer lock: headless Chromium attaches a bogus ±600 px movement to synthetic button events under real lock (measured 1.32 rad yaw jump). Keyboard (R) and all events still go through the real DOM listeners.
- Audio context is suspended whenever a run exists but is not simulating (pause/blur/menus); title UI sounds/music arrive with chunk 12.
- A pre-existing 40-seed planet test got an explicit 30 s timeout (it timed out at the 5 s default under the heavier parallel suite).

### 9.5 Known issues / limitations
- All visual/audio tuning was judged from headless SwiftShader screenshots (~10 fps) and waveform tests; no human listening/playtest yet.
- Brown suit sleeves of the viewmodel read flat; chunk 11 art pass.
- `FxBatch` re-uploads its full vertex buffer each frame (static-usage buffer via the simple Mesh API); fine at 640 quads, revisit if profiling disagrees.
- Spawn still faces deposits 7.8–11 m away (§11.1 wants ~5 m) — generator (chunk 06) decision.

## 10. Hand-off notes for chunk 05 (Skitter + Sporeling, damage system, damage numbers, first SFX/VFX)

### 10.1 Damage / hit targets
- `RunSession.gameplay: Gameplay` owns `registry: HitTargetRegistry`, `damage: DamageSystem`, `hitscan: Hitscan`, `weaponFire`, `weapons`, `mining`, `ledger`, `pickups`, `deposits`, `worldStates`.
- Enemy = `HitTarget { id, kind: 'enemy', hp, maxHp, alive, armourMultiplier?, weakspotMultiplier?, onDamaged?, onKilled? }`; `registry.register(t)`, then `registry.addSphereHitbox(id, centre, r, { weakspot })` / `addCapsuleHitbox(id, a, b, r, …)` (ENEMY layer, owner = id). Move hitboxes each tick with `collision.updateSphere/updateCapsule(handle, …)` (`registry.handles(id)`). On death call `registry.unregister(id)` (removes owned shapes) after the death animation no longer needs hits.
- Queue damage with `damage.request({ source, sourceKind: 'weapon'|'mining'|'explosion'|'hazard'|'enemy', targetId, amount, weakspot, position, direction, knockback })`; it is applied in `Gameplay.tick` step 5 (`damage.resolve()`), exactly once. Enemy AI should run between the weapon step and `resolve()` (insert in `Gameplay.tick`), or queue for the next resolve. `damage.onDamage(ev)` gives `{ amount, crit, killed, hpAfter, position, direction, knockback, targetKind }` — use it for damage numbers (aggregate 80 ms per target), kill rewards (`ledger`/`pickups.spawnReward(pos, up, amount, n, group)`), health packs (`pickups.spawnHealth`), stats.
- Hit markers already react to every weapon `DamageEvent` (white normal, amber crit, larger kill); mining hits vs enemies get 20 % automatically.
- Player damage stays in `PlayerVitals.damage` (enemies call it directly; it is not a HitTarget).

### 10.2 Presentation APIs
- Feedback: push new `FeedbackEvent` types in `Gameplay` (e.g. `enemyHit`, `enemyDeath`) and consume them in `FxSystem.onEvent` / `GameAudio.update` / `CombatHud.frame` (HUD gets events via `RunSession.drainHudFeedback`; extend the filter in `RunSession.render`).
- VFX: `world.fx.world` (`FxBatch`): `spawn({ x,y,z, vx,vy,vz, life, size, grow, r,g,b, gravity, drag, hold })`, `ribbon(a, b, w0, w1, r, g, b, life, travel)`, `segment(...)` (this frame only); gravity pulls toward the planet centre. Budget 640 quads; add a second batch if enemies need more. Chunks/rings are private helpers in `FxSystem` (`burst`, `sparks`, `dust`, `shatter`) — reuse for death dissolves.
- Audio: `AudioManager.play(id, { position?, volume?, rate?, variant? })`, `startLoop(key, id, { attack, volume, position })`, `stopLoop(key, release)`; add recipes to `Synth.ts` and entries to `SOUND_DEFS` (`variants`, `priority` 0–3, `volume`, `pitchVariation`). Spatial = pass a world position. Never create another AudioContext.
- Viewmodel: `kick`, `flashMuzzle`, `setReloadProgress`, `setSwapProgress`, `setMining` are already driven by `RunSession.render`.

### 10.3 Economy / persistence hooks
- `bus 'depositDepleted'` → chunk 09 alarm (`alarmGain`). Upgrade hooks for chunk 08: `weapons.modifiers = () => WeaponModifiers`, `weapons.own(id, true)`, `weapons.refillAll()`, `gameplay.magnetRank / refineryRank / extractionCoilRank`, `ledger.trySpend(cost)`.
- Chunk 07 transfer: `pickups.creditMagnetised()`, `state.pickups = pickups.snapshot(center)`, on return `pickups.restore(center, state.pickups)`; `DepositSystem` reads `PlanetRunState.deposits` on construction (depleted deposits lose their shapes). `Gameplay` is per active planet today; split per-planet parts (deposits/pickups) from run-wide parts (ledger, weapons, worldStates) when multiple planets exist.

### 10.4 Tests
- Unit: `weapons.test.ts`, `combat.test.ts`, `economy.test.ts`, `gameplay.test.ts`, `audio.test.ts`, `fissures.test.ts`. Use fresh `generatePlanet(safehavenSpec(seed))` (not the cached harness planet) whenever a test removes collision shapes.
- E2E: `mining.spec.ts` (`approachDeposit`, `lookAt` hooks; mouse buttons under emulated capture — see §9.4).

## 11. M2 part 2 evidence (chunk 05)

### 11.1 What was built
- **Enemy framework** (`src/combat/`): `Enemy.ts` (plain record + `EnemySnapshot`), `EnemyFactory.ts` (HP/damage × difficulty × global tier frozen at spawn, `HitTarget`, model-bound sphere hitboxes incl. weakspots), `EnemyAI.ts` (generic state machine Spawn → Idle/Patrol → Investigate → Chase/Strafe → Telegraph → Attack → Recover with Stagger/Death interrupts; behaviours `MELEE`, `RANGED` in `BEHAVIOURS`), `EnemySystem.ts` (perception/LOS at ~5 Hz staggered, aggro by sight/proximity/noise/damage, de-aggro > 30 m → patrol, melee slot assignment at 4 Hz with ≥ 60° spacing, windup tokens ≤ 3 (Easy 2), tangent steering, NavigationGraph routes recomputed every 0.25–0.45 s staggered per agent and followed node by node (far side → waypoints, never an undefined cross product), obstacle probes with side memory, sweep-and-slide vs props/deposits, radial ground snap on the SAME terrain sampler as the player, slope limit 50°, parallel-transported facing/velocity, smoothed turning (turn rate per species), committed facing from telegraph start, spatial-grid soft + hard separation and player personal space, stuck detection (nav forcing at 2 s, relocation to the graph at 5 s), last-valid-position recovery, hitboxes following the pose incl. lunge/crouch, snapshot/restore/clear). `SpatialGrid.ts` (hash grid, no all-pairs).
- **Skitter** (42 HP, 5.8 m/s, 5 M): circles and closes on its slot, telegraph 0.40 s while creeping forward (never stops dead), 0.2 s lunge strike, bite 10 resolved ONCE at impact only within 1.5 m (centre → player surface) and with line of sight, recover 0.38 s, cooldown 1.2 s. **Sporeling** (65 HP, 3.7 m/s, 8 M): keeps a 7–12.5 m band, backs away under 5.5 m while facing the threat, stands still and turns to aim, telegraph 0.65 s, spits a spore (12 dmg, 11 m/s, 3 s) only with a clear line from its mouth, cooldown 2.4 s. Stagger on bursts (≥ 45 %/40 % max HP within 1.2 s, 1.6 s immunity) cancels windups.
- **ProjectileSystem**: 64 pooled, swept every tick vs terrain/props/deposits (`sweepSphere`) and the player capsule (exact segment–capsule earliest contact), nearer contact wins, player damage once, lifetime 3 s, oldest recycled when full, cleared with the planet.
- **SpawnAnchors**: candidates = generator `ambientSpawn` anchors + all main-component nav nodes; validation 8–20 m geodesic, landing zone (arrival circle + 2.5 m) and reserved circles excluded, slope ≤ 35°, on the graph, clear of solids and other enemies (2.5 m), outside the near-field view (> 50° off view or terrain-occluded) with a view-relaxed fallback.
- **AmbientSpawner** (basic, replaced by chunk 09's director): dormant until the first depletion on the planet → intro Skitter after 2.2 s (flagged `intro`: distant `threatCue` call + world marker) → second Skitter 1.5 s after the first dies / 3 s after first contact / 14 s timeout → capped trickle every 13–20 s ÷ difficulty spawn rate, cap 3 + alarm/15 (≤ 6), Sporelings once alarm ≥ 25 (≤ 2 alive, 45 %), 6 s low-HP pause once per 45 s. Everything emerges (≥ 1 s, not hittable, no attack) and hunts. Basic alarm accumulation: deposit depletion adds its `alarmGain` to `PlanetRunState.alarm` (clamped 100; no decay yet).
- **Gameplay wiring**: AI step between weapons and `damage.resolve()` (§14.4 order); enemy hits → `PlayerVitals.damage` (shield first) → `playerDamaged` feedback (shield/HP split, break, direction, kill); kill rewards via `pickups.spawnReward` exactly once (`killReward` feedback); `HealthPackRule` (one after each elite, one after every 8 normal kills while HP < 70, counter resets, ids deduplicated) → `pickups.spawnHealth` (20 HP).
- **Models** (`src/art/EnemyModels.ts`): shared anatomy palette (plum-charcoal chitin plates with lavender rim bands, warm gill-striped flesh undersides, pale mycelium strands, luminous organs via vertex-alpha emissive mask × species glow). Skitter: low thorax with overlapping plates, dorsal thorns and mycelium seam, wedge head with four forward orange eyes, feelers, hooked mandibles, banded abdomen with spore pores, six hooked legs in two tripods — 2,418 tris / 17 bones. Sporeling: stocky four-legged pelvis with splayed fleshy feet, gill-striped belly, chitin back plates, head with acid-green eyes and a flared spitter tube, tilted mushroom cap (speckled top, gilled underside), hanging mycelium tendrils, three large glowing spore sacs (the weakspot) + two small — 2,452 tris / 16 bones.
- **EnemyView** (`src/fx/EnemyView.ts`): rigid GPU skinning (`Skin`/`SkinInstance`, one draw call + one shadow call per creature, fixed custom AABB), pooled per species. Procedural animation: tripod/diagonal gait from distance walked (and turning), analytic two-bone IK to foot targets corrected to the real terrain height under each foot, body tilt toward the terrain normal, bob/sway/breath, head twitch, mandible chatter → gape on telegraph → snap on impact, lunge pitch, Sporeling inhale-lean + sac swell + jaw flare → spit jolt + deflate, flinch toward the hit + 75 ms flash (diffuse/emissive boost), stagger jolt, emergence from below the ground with scrabbling legs and dirt/spores (≥ 1.2 s), death: legs curl, body sinks/rolls/shrinks and dissolves into spores (0.85/0.95 s). Reduced motion halves secondary motion.
- **CombatFx** (`src/fx/CombatFx.ts`, own 320-quad batch): species ichor splashes + chitin chips (brighter on crits), telegraph glint at the eyes/spitter, emergence crack/bloom rings, death spore bursts + rings, bite sparks/miss scuffs, spit puff, glowing projectile heads with trails, splash/fizzle. Enemy bullet impacts no longer use rock sparks.
- **Audio** (`Synth.ts`/`SoundBank.ts`/`GameAudio.ts`, 23 new cues, all procedural): per species spawn (burrow rumble+gravel+chitter / wet bubbling bloom), movement (claw chitter / heavy soft steps, gait-driven, 3 nearest within 18 m), telegraph (hiss+rising screech / gurgling inhale), attack (mandible snap / distinct launch hiss+pop), hit, death (crunch+squeal+spore puff / deflating groan+sac pop+hiss); spore splash; crit ping, armour deflect, kill confirm; shield hit/break/regen; HP thud; heal chord; low-health heartbeat (< 30 % HP, faster when lower); distant first-contact call with echoes. Enemy cues are positional.
- **HUD**: `DamageNumbers.ts` (pure pool + DOM view: white normal, yellow crit, green heal, cyan mining gain; 80 ms per-target aggregation; 64 pooled; 0.7 s rise/fade; occlusion raycast; crosshair keep-out ring; Settings → Damage numbers), `PlayerFeedbackHud.ts` (directional wedges re-projected as the view turns, shield shimmer / stronger break crackle, HP edge pulse, low-health vignette < 1 Hz, intro threat marker with edge clamp + arrow), enemy target bar (`SKITTER 30 / 42`), `LMB — FIRE` on first contact (until 3 hits on wildlife). Death beat (weapon lowered, camera dip) → **defeat screen** (`CONTRACT FAILED`, cause, active time, Mycelite earned, kills; RETRY SAME SEED / MAIN MENU).
- **HUD/viewmodel fix**: the bottom-right readout is now stacked (`MYCELITE`, `RIVET CARBINE`, ammo) with a soft corner backing, entirely right of the viewmodel at 1280×720 and 1920×1080 (asserted in e2e); viewmodel pose unchanged.
- **Test hooks / diagnostics**: `spawnEnemy`, `aimAtEnemy`, `frameEnemy` (QA orbit camera), `freezeEnemies` (QA), `setAmbientSpawning`; `snapshot().gameplay.enemies[]` + `.combat`; F3 shows population/states/windups/projectiles/spawner/alarm/nav/stuck.

### 11.2 Commands run and results (2026-12-11, this branch)
```
npm run typecheck    → tsc --noEmit, exit 0
npm test             → Test Files 24 passed (24), Tests 224 passed (224), ~30 s (run twice, both green)
npm run build        → dist/assets/index-*.js 2,423 kB (648 kB gzip), exit 0
npm run test:e2e     → builds dist + dist-test, 33 passed (7.1 m), exit 0
grep -rnE ':\s*any\b|as any|@ts-ignore|@ts-expect-error|TODO|FIXME' src tests scripts → only English "any" in comments
```
New unit files: `enemies.test.ts` (25), `enemySimulation.test.ts` (4), harness `enemyHarness.ts`; `fissures.test.ts` +1 (first-contact hint). New e2e file: `enemies.spec.ts` (5).

### 11.3 M2 gate evidence (wildlife)
- **Headless chase** (`enemySimulation.test.ts`, seeds 12345 / 2027 / 424242, 90 simulated s each): 4 Skitters + 1 Sporeling hunt a player walking a slowly turning great circle at 4 m/s (laps the planet): radial ground error < 0.05 m every tick, 0 ticks with a body inside a prop/deposit, 0 stacked pairs, max stuck < 8 s, 0 recoveries, every Skitter reaches the player, bites and spores happen.
- **Far side**: from 0.4 m off the exact antipode (> 52 m away) the routing reaches the goal within distance/speed + 10 s on 3 seeds, no NaN, no recoveries.
- **5-minute soak** (Hard, full `Gameplay`, ambient spawning, 3 depletions, player walking and shooting the nearest creature 4×/s): alive ≤ cap (≤ 6), projectiles ≤ 64, pickups ≤ 120, feedback ≤ 512, enemy list ≤ 24, > 10 kills with kill rewards = kills, > 12 spawns, registry = deposits + live enemies, collision shape count = base − depleted deposit shapes + live hitboxes (no leaks).
- **Windups**: 8 Skitters for 20 s → never more than 3 telegraphing/attacking (2 on Easy), ≥ 4 distinct attackers (staggered). **Slots**: 6 bunched Skitters end ≥ 43° apart (ideal 60°) and physically separated.
- **Real browser** (`enemies.spec.ts`): see E03/E09/E13 rows above.

### 11.4 Screenshots (real Playwright captures, inspected)
- `qa/screenshots/m2-first-contact.png` — right after the first depletion: intro Skitter emerging off-screen, edge-clamped `SKITTER · 13 m` marker with arrow, `MYCELITE 12`.
- `qa/screenshots/m2-wildlife-combat.png` — killing the intro Skitter: `14`/`21`(crit)/`7` numbers above it, death spore burst and bloom ring, tracer, readable HUD.
- `qa/screenshots/m2-combat-hud-1280.png`, `m2-combat-hud-1920.png` — Skitter + Sporeling, crit number, `LMB — FIRE`, stacked weapon readout clear of the carbine.
- `qa/screenshots/m2-player-damage.png` — bitten from the lower left: directional wedge, shield 0/40, HP 90.
- `qa/screenshots/m2-defeat.png` — defeat screen with cause and stats.
- `qa/screenshots/m2-skitter-closeup.png`, `m2-sporeling-closeup.png` — QA orbit close-ups of the articulated models.
- `m2-mining-impact.png` regenerated: `RIVET CARBINE 24 / 24` fully readable (the chunk 04 overlap is gone).
Iterated on: Skitter proportions (first pass read as a stilt-legged spider: lowered the thorax 0.46 → 0.38 m, shorter/thicker legs, lighter plate rim bands, mycelium spine seam), Sporeling belly gill contrast and dimmer tendril/mouth glow, threat marker (hidden marker stayed visible because `display:flex` overrode `[hidden]`; edge clamp now avoids the HUD bands), skinned AABB crash (custom AABB on the render component).

### 11.5 Deviations / decisions
- Rigid GPU skinning (one bone per vertex) instead of separate part entities: articulated parts, one draw call per creature.
- Bite range is measured from the creature's body centre to the player capsule surface; the telegraph starts at ≤ 2.3 m surface distance.
- A spawned ambient creature is created already hunting (it "knows" where the miner is); creatures that lose the player beyond 30 m patrol instead of vanishing. The far-side routing test drives the routing primitive directly because a hunt beyond 30 m de-aggros by design.
- The intro marker shows until the creature is engaged (hit, attacked, < 5 m) or 14 s pass.
- Health-pack rule interpretation: the normal-kill counter keeps counting at full health and the pack drops on the first qualifying kill once HP < 70.
- Heal numbers are screen-anchored beside the crosshair (replacing chunk 04's `+N HP` popup); mining gains show as cyan `+N` at the shattered deposit (the `+N M` currency popup stays).
- `PlanetRunState.alarm` accumulates depletion gains now (no decay, no HUD) so the Sporeling unlock and trickle cap have an input; chunk 09 owns the real alarm.
- Defeat shows a basic screen after a 1.4 s real-time death beat; scores are not saved yet (chunk 10).
- Pre-existing heavy tests in `playerSimulation.test.ts` got explicit 60 s timeouts (they hit the 5 s default under the larger parallel suite); `audio.test.ts` asserts per buffer instead of per sample (same checks, ~10× faster).

### 11.6 Known issues / limitations
- All tuning (AI speeds, ring radius, stagger poise, damage feel, animation amplitudes, sound mix) judged from headless SwiftShader screenshots/waveforms and simulations only — no human playtest yet. In a headless smoke run, 3 Skitters + 1 Sporeling dealt ~200 damage in ~11 s to a player who never moved or fired (so the 140 shield+HP pool lasts ~8 s when ignoring them); balance pass in chunk 14.
- Sound bank synthesis now takes ~0.5 s once at the first user gesture (Start click) on a fast machine; consider rendering in idle slices if it stutters on slow laptops.
- `LMB — FIRE` keys on "fewer than 3 shots that hit wildlife", so a player who keeps missing keeps the prompt until then.
- Enemy hitboxes are spheres placed in the body frame (pose offsets for crouch/lunge only), not per-bone; good enough for these silhouettes.
- Damage numbers check occlusion when written/updated, not every frame.

## 12. Hand-off notes (chunks 06/07/09/10)

### 12.1 Where things live
- `Gameplay.enemies: EnemySystem` (per active planet), `Gameplay.anchors: SpawnAnchors`, `Gameplay.spawner: AmbientSpawner`, `Gameplay.healthRule`, `Gameplay.globalTier` (0–3, read at spawn), `Gameplay.ambientSpawning` (switch). Presentation: `RunWorld.enemyView`, `RunWorld.combatFx`; audio in `GameAudio.enemyCue/continuous`; HUD in `CombatHud` (+ `DamageNumbers`, `PlayerFeedbackHud`).
- Feedback types added: `enemy` (wraps `EnemyEvent`: spawn/emerged/telegraph/strike/bite/hit/stagger/death/aggro), `projectile` (fired/impact/expired), `playerDamaged`, `shieldRegen`, `killReward`.

### 12.2 Chunk 07 — suspend/restore off-world enemies
- Leaving a planet: `state.enemies = gameplay.enemies.snapshot(center)` (planet-local positions, facing, HP, max HP, frozen damage/speed scales, cooldown; dying creatures are not saved), then `gameplay.enemies.clear()` (unregisters hitboxes, clears projectiles — shots never travel through space). Add an `enemies: EnemySnapshot[]` field to `PlanetRunState` (not added yet).
- Returning: `gameplay.enemies.restore(center, state.enemies)` → creatures reappear in place, idle/patrolling, no emergence, no healing. Respect the §8.2 2 s re-entry grace for new spawns (`AI.reentryGraceSeconds`), e.g. by holding `ambientSpawning = false` for 2 s.
- Spawner beat progress: `spawner.state` / `spawner.setState(s)` (stage, timer, intro id, count) — store per planet if the beat should not restart.
- `EnemySystem` is constructed per active planet inside `Gameplay`; when Gameplay is split into run-wide and per-planet parts, move `enemies`, `anchors`, `spawner` with the per-planet part (they only need the planet, the registry and the player body).

### 12.3 Spawn anchor API (chunks 06/09/10)
- `new SpawnAnchors(planet)`; `find({ player, eye, view, occupied, minDistance?, maxDistance?, avoidView? }, rng) → { position, up, source, viewRelaxed, distance } | null`; `validate(pos, query, checkView?) → null | 'distance' | 'landing' | 'reserved' | 'slope' | 'blocked' | 'crowded' | 'inView' | 'offGraph'`. Rules in `SPAWN_RULES` (`src/config/enemies.ts`). Heart/extraction encounters can pass their own distance band.
- Chunk 06 generator: more `ambientSpawn` anchors per world are preferred candidates (they get a score bonus); nav nodes are the fallback, so any valid world works.

### 12.4 Chunk 09 — adding species, behaviours and the director
- New species = `ENEMIES[id]` (already has all five) + `SPECIES_AI[id]` (body radius/height/eye, accel/turn, perception, active/recover times, engage/lunge or band/retreat, stagger poise, death/emerge seconds, hitboxes with `weakspot`) + a model builder in `EnemyModels.ts` (`enemyModel()` switch; set `b.bone` before emitting each part, add `legs` for IK) + cues in `GameAudio`'s `SPECIES_CUES` + colours in `CombatFx`.
- New behaviour = a `Behaviour` (`engage`, `telegraph`, `beginStrike`, `strike`) registered in `BEHAVIOURS` with a new `BehaviourId`. The host (`AiHost`, implemented by `EnemySystem`) already provides `steer` (nav routing + avoidance), `drive`, `hold`, `faceToward`, `reachDistance`, `requestToken/releaseToken/freeTokens`, `slotPoint`, `meleeImpact`, `fireProjectile`, `emitTelegraph/emitStrike`. Leaper: add a committed-landing-point projectile-like arc (do not home); Bulwark: armour via `HitTarget.armourMultiplier` per hit direction (DamageSystem already reports `rawAmount`; `hit.armoured` drives the deflect cue); Nodekeeper: multi-attack behaviour + `spawn()` summons (respect `hardCap`).
- Director: replace `AmbientSpawner` (or keep it for the initial ambient group and add the budget director beside it). It needs `enemies.aliveCount`, `spawn(species, foot, { aggro, emerge, intro })`, `SpawnAnchors.find`, `PlanetRunState.alarm` (currently only depletion gains) and `Gameplay.globalTier`. Difficulty already scales HP/damage (`scales()`), spawn rate (`difficulty.spawnRate`) and windups (Easy 2).
- Alarm: currently `state.alarm += alarmGain` on depletion in `Gameplay` — move into the alarm system with decay/combat gain/HUD.

### 12.5 Chunk 10 — defeat/results
- `GameApp.defeatIn` (1.4 s death beat) → `defeat` phase → `UIManager.buildDefeat()` (basic). Replace with the full results screen; `vitals.lastSource` holds the killer's name, `gameplay.enemies.stats.killed`, `gameplay.ledger.earned`, `session.activeSeconds`. RETRY uses `GameApp.restartRun()` (same seed, new session).

### 12.6 Tests
- `tests/unit/enemyHarness.ts` (`enemyWorld(seed)` → planet, registry, damage, system, `placePlayer`, `step`; `surfaceFrom(planet, from, dist, angle)`). Use fresh planets when tests add/remove collision shapes.
- E2E hooks: `spawnEnemy(species, distance, { lateral, emerge, aggro, intro })`, `aimAtEnemy(id, weakspot)`, `frameEnemy(id | null, dist, azimuthDeg, height)`, `freezeEnemies(on)`, `setAmbientSpawning(on)`; snapshot `gameplay.enemies` / `gameplay.combat`.

## 13. M3 part 1 evidence (chunk 06)

### 13.1 What was built
- **BeltGenerator** (`src/world/BeltGenerator.ts`, pure): version 2, mulberry32 via named derived seeds (`belt.v2.attempt.N` → `graph` / `radii` / `targets` / `embed`; world seeds `world.<id>`). Per attempt: a random route graph within the design rules (S → Glass Reef + Cinder Bloom; hearts spread over both branches, third heart on one or both; random heart cross-links / G–C / resource–X links; extraction repaired to ≤ 2 jumps from every heart; degree ≤ 4), radii per role (S 18, G/C 19–23, hearts 22–25, X 18–21, 0.5 m steps), target edge lengths 100–150 m (≥ the pair's clearance minimum), a curved-band initial embedding with vertical depth relaxed by position-based constraints (edge lengths, non-edge ≥ 128 m, corridor clearance, flattening, extent ≤ 600 m). Then the **Safehaven spawn view**: a deterministic search over arrival directions × facings for 2–3 worlds framed above the horizon (elevation 5°–24° incl. disc, |azimuth| ≤ 40°), no disc hiding another, depth variety, few edge-clipped worlds, and the arrival ≥ 19 m from every pad direction. Bounded attempts (28) then the **known-good fallback** (spec graph S–G, S–C, G–A, G–B, C–B, C–D, A–B, B–X, D–X with authored centres). `beltSummary()` for debug. Measured: ~10 ms per belt, 300 seeds → 0 fallbacks, 1.09 attempts on average.
- **BeltValidator** (`src/world/BeltValidator.ts`): `graphIssues`, `validateBeltLayout` (before worlds exist; conservative allowance R + 2.2 m ridge + 7.5 m props) and `validateBeltWorlds` (after generation, real extents = max(sampler shell, tallest placed prop top)) — see U02.
- **Per-edge data**: `BeltEdge` {id `A-B` canonical, a, b, length, corridorStart/End (surface-to-surface along the centre line, world space), corridorRadius 9 m, corridorMargin, surfaceClearance}; each `BeltWorldDef.links[i]` {to, edgeId, index i, launchDir (unit, toward the neighbour)} with reserved circles `pad-i` (3 m, launch, springcap) and `landing-i` (3 m, 8–11 m from its pad) on that world.
- **Placement** (`src/world/Placement.ts`): new reserved kinds `landing` (one per link) and `beacon` (7 m clearing 14–22 m from the arrival, Last Light); fixed arrival + view direction for the start world (spawn faces the framed worlds; the two starter deposits sit ±7–24° either side of the view; the first landmark stands off to one side; terminal 60–80° off the view); biome-signature landmark clusters; a concentric ring of 5 signature growths around every heart arena (gaps as entrances); `rootlet` decor. Placement, nav build and `generatePlanet` are generators (`placeContentSteps`, `NavigationGraph.buildSteps`, `generatePlanetSteps`) with sync wrappers; `surveyPlanet` = terrain + placement + collision without nav (~6 ms) for sweeps.
- **Biome identity** (`src/config/biomes.ts`, `src/art/BiomeModels.ts`): Glass Reef — teal strata, terraced cyan crystal shelves (signature), many crystal shards; Cinder Bloom — rust-black strata with ember moss, chimney vents with glowing throats + fissures, branching coral fungi with glowing bulbs; The Graft — dark plum strata, root arches with luminous sap nodules, plum rootlets, root ring around the heart; Violet Lung — magenta/violet strata, tall magenta canopy mushrooms with hanging spore sacs, canopy ring; Marrow Knot — indigo strata, curved bone-white spires with indigo vein rings on an indigo knot, bone rootlets, spire ring; Last Light — pale grey strata, warm amber fungi/sprouts, slab/rock clusters, beacon clearing. Shared `tube()` helper (parallel-transported tapered tubes). Model catalogues are cached per palette.
- **BeltBuilder** (`src/world/BeltBuilder.ts`): Safehaven is generated synchronously at Start (needed for the spawn, ~130 ms as before); the other six are generated across frames (12 ms/frame budget during the briefing, 45 ms/frame once deployed), nearest-to-Safehaven first, then belt-wide validation. `onWorldReady` builds each distant view as soon as its data exists. **Deploy never blocks**: the simulation is gated on `beltReady` (a centred "CHARTING BELT · …" notice shows for the remaining fraction of a second if the briefing is skipped early). The briefing shows honest stages ("CHARTING BELT · GENERATING CINDER BLOOM (3/7)" → "BELT SURVEY COMPLETE — 7 WORLDS CHARTED"). Measured in the browser (headless SwiftShader container): ~1.15 s total generation busy time, worst single slice 31 ms.
- **Rendering** (`src/scene/RunWorld.ts`): all seven bodies at true positions. Active world = existing `PlanetView` (high-LOD terrain, instanced props, separate deposits, shadow casters) built in a child scope; every other world = `DistantPlanetView` (`src/world/DistantPlanetView.ts`): low LOD terrain (f 11–12, 2.4–2.9k tris) or mid LOD within 175 m (f ≈ 19–24, ~7–11k tris), plus all landmark props (clusters incl. heart rings, springcaps) CPU-merged into one mesh per material class (`LandmarkMerge.ts`) — 3–5 draw calls per world, no shadows; shared materials. The active world swaps to its distant view beyond 4 R (orbit/overview shots). One shadow-casting sun (42 m cascades around the camera → only the active body casts/receives). Belt-wide sun 30° up, 100° off the first view on the side away from the framed worlds (worlds read half-lit with depth). Camera-scoped linear haze (navy, 90 → 1100 m) as aerial perspective for far worlds (sky/stars/FX opt out). Curated first-run seed `SURVEY-12` (empty seed field on the first contract): framed worlds Marrow Knot 187 m / Violet Lung 207 m / Last Light 304 m with Cinder Bloom and Glass Reef rising at the edges.
- **Fungal network** (`src/art/NetworkGeometry.ts` pure + `src/art/NetworkVisuals.ts`): per edge a braided bundle (2 main strands + 1 thin, tapered, thick at the roots) along a cubic Bézier rooted 6.5–8.5 m from the pads (away from reserved circles) with 5 splayed surface roots at each end; bowed to one side of the corridor, curve validated ≥ 4 m from every other world's real extent and rising clear of its own worlds (else smaller bow / other side / skipped). Non-colliding. One StandardMaterial with a custom `emissivePS` chunk (GLSL, chunk version 2.24): vertex alpha = t along the edge; uniforms `uNetTime` (two slow pulses drifting a → b), `uNetIntensity` (global tier hook), `uNetGlobalTime` + per-mesh-instance `uEdgeDelay`/`uEdgeDir` for the **global pulse** `triggerGlobalPulse(worldId)` (BFS hop delays, 1.1 s per hop). ~23k triangles for 9 edges.
- **Debug / hooks**: F3 lines `belt` (version/seed/attempts/fallback/progress/gen ms/worst slice/issues), `belt view` (active, distant count/tris/draws, strands), `worlds` (per world view state + validity, edges). Snapshot `belt` (worlds with role/radius/centre/neighbours/generated/valid/ms/view/pads/landings, edges, first view, render stats, issues). Hooks `setBeltVisible` (QA A/B), `frameWorld(id, d)`, `frameAt`, `networkPulse(id)`, `frameCamera('belt')` (overview searching for the least-overlapping viewpoint).

### 13.2 Commands run and results (2026-12-11, this branch)
```
npm run typecheck    → tsc --noEmit, exit 0
npm test             → Test Files 25 passed (25), Tests 237 passed (237), ~21–24 s; 5 consecutive runs green,
                       3 runs alongside 3 parallel production builds green (25–27 s),
                       2 runs with 4 busy-looping CPU hogs green (~39 s)
npm run build        → exit 0
npm run test:e2e     → builds dist + dist-test, 36 passed (10.6 m), exit 0 (final run)
npx playwright test belt.spec:50 player.spec:143 run.spec:197 --repeat-each 3 → 9 passed
npx playwright test player.spec enemies.spec --repeat-each 2 → 20 passed
```
New unit file `belt.test.ts` (13). New e2e file `belt.spec.ts` (3). Per-world generation in node: S ~130 ms, G/X ~150 ms, C/A/B/D ~200–260 ms (navigation is ~85 % of it: placement for a whole belt is ~40 ms).

### 13.3 Screenshots (real Playwright captures, inspected)
- `qa/screenshots/m3-safehaven-first-view.png` — first person on Safehaven (curated seed): Violet Lung (magenta, canopies on the limb), Last Light (pale) small in the distance, Marrow Knot (indigo), The Graft (plum) mid-distance, Cinder Bloom large at the left, Glass Reef rising over the horizon at the right; strands between them; crystals/fungi foreground; viewmodel + HUD.
- `qa/screenshots/m3-belt-overview.png` — all seven worlds from the overview camera (HUD hidden): seven distinct palettes, strands along every edge, vertical depth.
- `qa/screenshots/m3-world-{G,C,A,B,D,X}.png` — three-quarter close-ups of each distant world from 62 m (distant view: mid LOD + merged landmarks).
- Existing M0–M2 screenshots re-captured by the suite now show the belt in the sky.
Iterated on: worlds backlit/black (sun was 38° off the view → moved to 100° away from the framed worlds), coarse facets on near neighbours (added the mid LOD), thick pink strand "pipes" near Safehaven (thinner braid, dimmer base glow), crowded first view with clipped discs (framing limits + clipping penalty, re-picked curated seed), Glass Reef washed out / The Graft too light (darker strata), overview hiding Last Light behind Marrow Knot (viewpoint search).

### 13.4 Unit-test flake (housekeeping)
Reproduced: `planet.test.ts › places two easy deposits near the arrival …` timed out (5.5 s > default 5 s) with four busy cores. It and `› anchors, deposits and the spawn are outside solid blockers …` generated 20–25 FULL planets (incl. navigation, ~3.3 s) under the default timeout. Both only check placement/collision, so they now use `surveyPlanet` (~0.1 s). After the fix: 5 cold runs, 3 runs under parallel builds and 2 runs under 4 CPU hogs all 237/237; the slowest remaining tests keep ≥ 2.4× margin to their explicit timeouts under that stress (terrain ground-error 12.7 s / 60 s, Safehaven budget sweep 11.3 s / 30 s, belt sweep 9.5 s / 120 s). Suite time ~21–24 s.

### 13.5 Deviations / decisions
- Staggered (time-sliced generators) instead of a worker: no serialization of class instances (CollisionWorld, NavigationGraph, samplers), deterministic and testable in node; worst slice ~31 ms in the browser.
- Deploying no longer waits for generation inside the click: the simulation is held until the belt is ready instead (a synchronous finish delayed the pointer-lock grant past the e2e capture fallback under SwiftShader, and froze the page for ~1 s).
- Each link has a launch pad (`pad-i`) AND a separate landing circle (`landing-i`, 8–11 m away) — the spec's "launch and landing circles (3 m)"; the safe arrival circle (6 m) exists on every world (start spawn; random elsewhere, ≥ 13 m from pads).
- Corridors are validated as straight capsules (radius 9 m) between surfaces along the centre line; pads sit within ~12 m of the ideal direction, so the destination is near the pad's zenith. Chunk 07 may fly an arc but should stay inside the validated capsule (corridor margins are ≥ 0, typically 50–80 m).
- U02's 120-seed sweep validates the real layouts with `surveyPlanet` (first placement attempt, no nav); nav-based reachability is validated by the full generation of whole belts (curated + 2 more in the suite; every planet's own validation is part of `BeltBuilder.issues`).
- Spawn-view framing uses vertical FOV 65°, eye 1.65 m and the −4.6° spawn pitch; other FOV settings still show the worlds (wider/narrower framing).
- Spec "distant ~1k–3k tris": low LOD 2.4–2.9k; near neighbours (< 175 m) use a ~7–11k mid LOD so a 20° disc does not look coarse. Merged landmarks add ~10–17k per world. Measured visible distant total ≈ 100k tris + strands 23k; draw calls ~147 in the first view (was ~125).
- Belt-wide sky still uses Safehaven's palette (single sky per run).

### 13.6 Known issues / limitations
- Headless SwiftShader only: ~120 ms frames in the first view (scene draw calls 147); simulation runs at ~0.65× real time there. Real-GPU profiling still pending (chunk 14).
- Distant worlds show landmark silhouettes but not decor/deposits; signature props are 2–5 m tall, so from > 150 m the identity is carried mostly by terrain palette and limb silhouettes.
- A distant world's mid LOD uses per-facet strata colours, which read slightly "pixelated" at 100–150 m (stylised; chunk 11 art pass may smooth colours on far LODs).
- The first frame after deploy compiles the new distant/network shaders (~1–2 s under SwiftShader; much faster on GPUs).
- E2E under SwiftShader is heavier now (first-view frames ~120 ms, sim ~0.65× real time). Before the helper fix, the late real pointer-lock grant raced the 2 s emulation fallback (E12 / shield-regen flakes); `ensureCaptured` now waits 8 s. In one earlier full run (before the fix + diagnostics) `waitForBelt` also timed out once at 1920×1080 and could not be reproduced in 20 + 9 targeted repeats or the final full run; `waitForBelt`/player waits now print a state line (phase, capture, belt progress, visibility) if it recurs.
- E12 needs ~1.5 min (8 belt generations) — test timeout raised to 180 s.

## 14. Hand-off notes for chunk 07 (transfer flight, launch pads, map, per-world persistence, world switching)

### 14.1 Data
- `RunSession.belt: BeltLayout` — `worlds[]` (`BeltWorldDef`: id/key `S G C A B D X`, role, name, radius, seed, `center`, `neighbors` (link order), `links[i]` {to, edgeId, index, launchDir}, `clearanceRadius`, S only `arrivalDir`/`viewDir`), `edges[]` (`BeltEdge`, see §13.1), `spawnView`, `attempts`, `usedFallback`, `version`, `seed`. `beltSummary(belt)` prints it.
- `RunSession.builder.planets: Map<WorldId, PlanetData>` — every world's full data (sampler, layout, collision, nav, validation) once `session.beltReady`. Planet-local == world directions (bodies are never rotated); world point = `spec.center + local`.
- Launch on world W toward N: `const l = W.links.find(x => x.to === N)`; pad = `planet(W).layout.reserved.find(r => r.id === \`pad-${l.index}\`)` (3 m, a springcap prop `springcap-pad-i` sits on it, flattened, solid-free); its unit `dir` is within ~12 m of `l.launchDir`, so N is near the pad's zenith. Landing on N for arrivals from W: `planet(N).layout.reserved.find(r => r.id === \`landing-${N.links.find(x => x.to === W).index}\`)`. Both are validated flat (≤ 20°) and unobstructed; ambient spawns treat landing circles like the arrival (no spawns within radius + 2.5 m).
- Corridor for an edge: `edge.corridorStart → corridorEnd`, radius `edge.corridorRadius` (9 m), guaranteed clear of every other world's real extent.
- Other sites: `terminal` (S/G/C/X), `heart` arena 10 m + 2 `heartTendril` anchors (A/B/D), `beacon` 7 m (X), `veinNode`/`sporePod`/`ambientSpawn` anchors per §5.3.

### 14.2 Active-world API (`RunWorld`)
- `activeId`, `planet` / `view` (active world), `bodies: Map<WorldId, WorldBody>` ({def, planet, far: DistantPlanetView, near: PlanetView | null, nearScope}).
- `prepareWorld(id)` builds a world's full view (hidden) — call during the transfer flight (~50–80 ms GPU upload of 40k-tri terrain + instanced props; consider doing it in the first second of flight). `setActiveWorld(id)` shows it, releases the previous world's full view and shows its distant view. LOD: active full view within 4 R of the camera, its distant view beyond; distant views switch low/mid at 175 m automatically (`updateLod` in `render`).
- NOT yet switched by `setActiveWorld`: the gameplay-bound views created in `attachGameplay` (`DepositView`, `FxSystem`, `EnemyView`, `CombatFx` — all take the active planet) and `Gameplay`/`PlayerController` gravity body (`player` uses `{ id, collision }` of the start planet) — chunk 07 must rebuild/rebind those per world (see §12.2 for enemy suspend/restore).
- During flight the player is between bodies: keep all distant views visible (they are), and the network strands give a sense of the route; `network.update(dt)` already runs in `render`.

### 14.3 Generation timing
- Deploy is never blocked; `GameApp.simulating` is false until `session.beltReady`. Restart/new run regenerate the belt (same seed → identical); generation continues across frames on the deploy overlay.
- If chunk 07 needs the destination's data earlier (e.g. map before ready), use `builder.finish()` (sync, ≤ ~1.3 s) — avoid it in input handlers that request pointer lock.

### 14.4 Map (chunk 07) inputs
- Node positions `belt.worlds[].center`, names, roles, `edges[]`; `RunWorld.frameCamera('belt')` already computes a non-overlapping overview viewpoint (`framePreset('belt')`) that a 3D map camera could reuse.

### 14.5 Network hooks (chunks 09/10)
- `RunWorld.network.triggerGlobalPulse(worldId)` after a harvest (front travels hop by hop from that world); `network.intensity` (default 1) for global-tier visuals.

## 15. M3 part 2 evidence (chunk 07)

### 15.1 What was built
- **TransferRoute** (`src/world/TransferRoute.ts`, pure): per edge W→N a cubic Bézier from 1.2 m above W's `pad-i` (handle along the pad's radial up) to 7 m above N's `landing-j` (handle along the landing up), then a radial capture column onto the landing circle. Both ends radial → the launch and descent columns are inside the reserved 3 m circles. Arc-length table + Hermite speed profile (launch impulse 15 m/s → mid-flight peak → 9 m/s into capture → 2.4 m/s touch-down). Total flight 2.5–4.5 s by length (capture 0.75 s). `planTransfer` validates before launch: finite, every sample ≥ clearance + 3 m steering + 2 m from every OTHER world's clearance sphere, never below 0.96 m over W / 5.6 m over N (no grazing its own worlds), flight time in range. Invalid → `{ ok: false, reason }` → launch cancelled (notice + denial sound, no penalty).
- **TransferController** (`src/player/TransferController.ts`, pure, PlayerController `ExternalMotion`): `launch` (first 0.35 s, still hittable) → `transit` (protected) → `capture` → back to the normal controller. The player's actual start offset (≤ 3 m beside the pad, maybe mid-jump) eases out over 0.7 s. WASD steering: a bounded offset ⟂ the route tangent (accel 9 m/s², damping, envelope 0 → 1 → 0.25, ±3 m), damped to 0 in capture. Radial up blends departure → landing up (smoothstep 22–90 % of transit; reduced motion: smootherstep 12–97 %) by slerp, through a stable mid vector (the heading forward, made ⟂ to both ends) when the ups are nearly opposite (the usual case). The camera keeps its world-space view direction while up blends (no self-rotation, no horizon swing); a gentle look assist (≤ 0.8 rad/s, 0.35 under reduced motion, only with no mouse input and the view within 50° of the destination, fading out before capture) keeps the destination framed; capture eases a steep downward view up to −20°. At 55 % the gravity body switches to the destination. Capture sweeps the descent against the destination's solids; obstruction / touch-down below terrain / abort / invalid state → `recover()` places the player on the verified landing circle (capture failure, no penalty). Touch-down: 3 cm above the circle moving down 2.4 m/s → the normal controller lands (landing event, camera dip, gravity restored).
- **PlayerController**: `ExternalMotion.recover` hook (generic recovery only if the motion does not handle it), `orientExternal` (keep-view re-derivation of heading/pitch around a new up), `turnViewToward`, in-flight validity bound 1.5 km from the tracked body (instead of the surface altitude bound).
- **LaunchPads** (`src/world/LaunchPads.ts`, pure): pads of the active world (`pad-i` foot/up, destination, distance); zone = ≤ 3 m along the surface and −1…3.2 m above the pad; overlapping candidates → aim choice (≤ 25° to the destination) else nearest, alternatives listed in the prompt; launch = interact PRESS, or jump held 0.25 s where the hold STARTED in the zone; tap jump / dash / held keys / jump started elsewhere never transfer; re-arm 0.6 s after landing/cancel with a fresh press; lock API `lock(key, reason)` / `unlock(key)`.
- **TravelSystem** (`src/app/TravelSystem.ts`, pure): `beforePlayer` (zones, prepares the destination's full view when within 6 m of its pad, launch request → plan → `TransferController` + `player.beginExternal`), `afterPlayer` (events: `depart` at the end of the launch window → `gameplay.departPlanet`; `arrive` at 55 % → `gameplay.arrivePlanet(dest)` + `hooks.activateWorld` + pads rebuilt; `land` → re-arm, waypoint reached, nearest-heart guidance 10 s). Waypoints (`setWaypoint`), `route` (shortest path), `nextPad`, `nearestHeart`, first-travel `onboardingPad`/`beckonPad`, `lockLaunch`/`unlockLaunch`, pads registered as interactables.
- **Gameplay split** (`src/app/Gameplay.ts`): run-wide (weapons, ledger, world states, counters, health rule, kill rewards set) vs per-planet (registry, damage, hitscan, weapon fire, mining, pickups, deposits, enemies, anchors, spawner) rebuilt by `bindPlanet`. `departPlanet(t)`: mining stops, magnetised orbs credited, free pickups → `state.pickups`, live enemies → `state.enemies` (snapshot + clear: hitboxes and projectiles gone — no shots through space), spawner beat → `state.spawner`, `lastActiveTime`. `arrivePlanet(planet, t)`: alarm decay hook (`worldStates.offworldAlarmDecay`, identity until chunk 09) with the off-world run time, rebuild from state (depleted deposits stay depleted, shapes stay removed), restore pickups and wildlife in place (HP kept), spawner beat restored, 2 s re-entry spawn grace. Run totals across planets (`totals`: spawned/killed/depletions/projectiles/max windups). Enemy ids prefixed per planet visit. In flight: weapons tick with `canReload` (reload continues, nothing fires), shield regen continues (vitals), the AI sees the player as untargetable while protected.
- **PlanetRunState** (`src/world/WorldRunState.ts`): + `veins`, `heart` (heart worlds: tendrils/harvested/encounterStatus), `enemies`, `spawner`; `RunWorldStates.initBelt(worlds)`; `offworldAlarmDecay` hook.
- **World switching** (`src/scene/RunWorld.ts`): `prepareWorld` (full view built hidden, at most one prepared world), `setActiveWorld` keeps the previous full view while it is within LOD range ("fading") and releases it once the camera is > 4 R + 12 m away; LOD for every world holding a full view (full within 4 R, distant beyond). `rebindGameplay`: new `DepositView` in the world's own scope, `FxSystem.rebind` (gravity centre, collision, deposit view, shard material), `EnemyView.setCollision`, `CombatFx.setCenter`. Shared FX glow texture pinned to the run scope.
- **TransferFx** (`src/fx/TransferFx.ts`, one 520-quad batch): VANTA targeting device beside every springcap (alloy post, orange VANTA band, status lights, emitter ring + lens tilted to the destination elevation; world materials, built once per full view), dashed pad ground rings + chevrons toward the destination (bright/pulsing when selected, amber + beacon column when beckoning, red when locked), the bright curved path preview along the REAL planned route with travelling dashes + amber landing reticle + hold-to-launch charge ring, launch spore puff + ring, outgoing spores in flight, subtle world-fixed speed streaks (fewer under reduced motion), landing dust/spore ring. Capture rumble = camera shake (disabled by the shake setting).
- **Audio** (procedural, `Synth.ts`): launch swell (springcap elastic thump + rising air + thruster hiss), seamless flight-rush loop (wind bands + buffeting), capture rumble, landing impact, pad-ready chirp, launch-denied buzz; `GameAudio.travel()`.
- **Map** (`src/ui/MapOverlay.ts`): Tab opens it (pause + mouse freed), seven nodes laid out by PCA of the real centres (relaxed apart for labels), role colours + SVG icons (house / diamond / heart flower / extraction chevrons), names, status line (YOU ARE HERE / LAUNCH ROUTE / HEART INTACT|HARVESTED / TERMINAL / EXTRACTION / UNVISITED), every edge (available routes dashed cyan, waypoint route amber), heart + extraction list with jump counts (arrow-key focus + Enter, or click any node) → waypoint → route + `NEXT PAD: JUMP TO …`; RESUME / CLEAR WAYPOINT. Updated in place (clicks/focus survive). Tab / Resume close and re-request pointer lock from that gesture; Esc closes to the pause menu; the run resumes only with capture.
- **WorldMarkers** (`src/ui/WorldMarkers.ts`): ≤ 3 markers — waypoint world, guided/onboarding pad, nearest interactable (≤ 30 m) — edge-clamped with arrows (behind-camera mirrored the short way), distance, kind styling, muted when the line of sight is blocked (8 Hz rays). Wildlife is never marked.
- **Travel HUD** (`src/ui/TravelHud.ts`): `E — JUMP TO GLASS REEF` + `136 m · RESOURCE · TERMINAL · UNVISITED · OR HOLD SPACE` (real bindings), `LAUNCH LOCKED — <REASON>`, overlap choice line, `WASD — STEER · LANDING ON …` for the first two flights, notices (route cancelled, arrived, `NEAREST HEART: … — N JUMPS · TAB — MAP`) max two by priority; the travel prompt suppresses the tutorial hint line. HUD world label: `SPOREFALL / IN FLIGHT → GLASS REEF` while flying, the world name from touch-down.
- **Interactables** (`src/world/Interactables.ts`): registry for pads now, terminals/hearts/beacon later (see §16.3).
- **Debug / hooks**: F3 `travel` + `worlds` lines (flight phase/progress/speed/offset, pad + hold, flights/landed/cancels/fallbacks, full views, switches, build/rebind ms, worst travel frame, waypoint, spawn grace). Snapshot `travel` (incl. real frame intervals around flights) and `ui` (prompt, notices, markers, map). Hooks `approachPad(to, d)`, `grantCurrency(n)`, `lockLaunch(key, reason|null)`.

### 15.2 Commands run and results (2026-12-11, this branch)
```
npm run typecheck    → tsc --noEmit, exit 0
npm test             → Test Files 27 passed (27), Tests 251 passed (251), ~22 s
npm run build        → dist/assets/index-*.js 2,527 kB (683 kB gzip), exit 0
npm run test:e2e     → builds dist + dist-test, 38 passed (10.2 m), exit 0 (final run; chunk 06 was 36 tests in 10.6 m)
npx playwright test transfer.spec → 2 passed (~55 s), run 5× during development, all green
```
New unit files: `transfer.test.ts` (10, + harness `travelHarness.ts`), `travelUi.test.ts` (4). New e2e file: `transfer.spec.ts` (E05, E06 — serial, one shared run). Route sweep: 100 seeds, 1,600+ directed routes, ~1.9 s.

### 15.3 M3 gate evidence
- **All worlds reachable / transfers both directions**: headless real flights over every edge of the curated belt in both directions (18 flights incl. the multi-hop positioning flights) with full steering: correct world, inside the landing circle, grounded, no recovery, no fallback; 100-seed × all-edge route sweep validates every directed route (U06).
- **Actual real-space transfer in the browser (E05)**: no fade/teleport — the camera moves along the route (destination angular size asserted to grow ≥ 1.6× between 10 % and ~50 % of the flight while the departure world shrinks), the HUD switches on touch-down, the session id and scene are unchanged; flight back with a real held Space.
- **Revisit preserves mined nodes**: E05 (real browser) + U06 persistence test (deposit, shapes, wildlife, pickups, magnetised credit once).
- **Safe camera/landing**: keep-view camera (no self-rotation while the up blends), reduced-motion slower blend, capture levels a steep view to −20°, touch-down handed to the normal controller (landing dip), obstruction/invalid → landing-circle fallback; landing positions verified clear of solids.
- **Frame times around switches** (test build, headless SwiftShader, 1280×720, real wall-clock intervals through the whole flight incl. the arrival switch and the departing view's release): 53 frames, median 129 ms, p95 248 ms, max 284 ms (the same scene's baseline under SwiftShader is ~110–150 ms; no multi-frame stall; E05 asserts max < 1.5 s). The destination's full view (115–190 ms build under SwiftShader) is built while the player stands within 6 m of its pad, not in flight; the gameplay rebind on arrival is ~3 ms.

### 15.4 Screenshots (real Playwright captures from `transfer.spec.ts`, inspected)
- `qa/screenshots/m3-launch-pad.png` — approaching the Glass Reef springcap: VANTA targeting device (alloy post, orange band, lens ring tilted at the destination), dashed cyan pad ring, `PAD → GLASS REEF · 6 m` marker.
- `qa/screenshots/m3-launch-aim.png` — on the pad aiming at the destination: bright curved path preview, `E — JUMP TO GLASS REEF · 136 m · RESOURCE · TERMINAL · UNVISITED · OR HOLD SPACE`.
- `qa/screenshots/m3-transfer-midflight.png` — 40 % through the flight, first person: Glass Reef large ahead (props on its limb), The Graft beside it, strands, `WASD — STEER · LANDING ON GLASS REEF`, HUD `SPOREFALL / IN FLIGHT → GLASS REEF`.
- `qa/screenshots/m3-transfer-side.png` — QA establishing shot mid-flight (camera only, simulation untouched): departure and destination worlds both framed with the network strand between them.
- `qa/screenshots/m3-transfer-landing.png` — on Glass Reef after touch-down: arrival + nearest-heart notices, pad and waypoint markers.
- `qa/screenshots/m3-belt-map.png` — the Tab map with a heart waypoint: seven role-coloured nodes with icons and status lines, launch routes dashed, the waypoint route amber, heart list with jump counts, `NEXT PAD: JUMP TO GLASS REEF`.
Iterated on: the flight camera (first pass transported the view with the up blend, so the destination slid out of view and the landing view pointed at the sky → keep-view + gentle look assist + capture levelling), speed streaks (long bright lines across the screen → shorter, thinner, dimmer, farther out), map label clipping at the box edge (horizontal padding), map buttons re-created on every refresh (clicks/focus lost → elements updated in place), the launch-pad shot (standing on the cap → framed from the approach), a nearest-interactable marker that cluttered the first view (30 m → 12 m).

### 15.5 Deviations / decisions
- The gameplay world and gravity body switch at 55 % of the transit (destination ~50 m away), not at capture; the HUD world label switches at touch-down (`IN FLIGHT → …` meanwhile).
- The flight camera keeps its world-space view direction while the radial up blends (quaternion slerp of the up, stable mid vector for opposite ups); the up blend never rotates the camera by itself. A gentle look assist (no mouse input, view within 50°, ≤ 0.8 rad/s) keeps the destination framed — needed because the destination is near the zenith at launch (pitch clamp ±85°).
- E launches whenever the player stands in a pad zone; aiming only chooses between overlapping pads (the generator prevents overlap). The path preview + landing reticle show while in the zone.
- Protection: untargetable from 0.35 s after launch to touch-down (≤ 4.5 s); the launch window stays hittable.
- Route validation checks the actual curve against every other world's conservative clearance sphere (chunk 06 corridor capsules are superseded by the curve check, which is stricter about the real path).
- Destination full views are built when the player is within 6 m of the pad (not in flight); at most one prepared world; the departing world's full view is released once the camera is beyond 4 R + 12 m.
- The map is a 2D SVG projection (best-fit plane of the real centres, relaxed for labels) — a readable tactical graph (spec §11.4), not a 3D camera.
- The nearest-interactable marker shows within 12 m only (no permanent clutter); the onboarding / route pad marker shows from anywhere on the world.
- `gameplay.enemies.stats` / `deposits.depletions` are per planet now; run totals are `gameplay.totals` (defeat screen and snapshots use them).
- Suite time: `belt.spec.ts` and `world.spec.ts` share one run per file (−4 belt generations, ~−50 s); `transfer.spec.ts` shares one run for E05+E06. E03's audio-state check now polls (the context resumes asynchronously — a race that showed up once).

### 15.6 Known issues / limitations
- Headless SwiftShader only: flight frames median ~130 ms, p95 ~250 ms (see §15.3); the PlanetView build for a destination (115–190 ms there) is a single hitch when stepping near a pad. Real-GPU profiling pending (chunk 14).
- Landing circles on a world's night side are dark (one belt-wide sun + 0.6 fill); lighting/art pass is chunk 11.
- The look assist aims at the destination's centre, not its landing circle; at the end of the transit the view is levelled to −20° during capture.
- The springcap cap is non-solid (the player walks through it onto the pad); the targeting device is decorative (no collision).
- Flight timing, steering strength, assist rate, streak density and audio mix are judged from screenshots, simulations and waveforms only — no human playtest yet (owner decision).

## 16. Hand-off notes for chunks 08–10

### 16.1 Where things live
- `RunSession.travel: TravelSystem` (pads, flight, waypoint, guidance), `RunSession.interactables: Interactables`, `RunSession.gameplay.worldStates` (per-world `PlanetRunState`), `RunWorld` world switching (`prepareWorld`, `setActiveWorld`, `rebindGameplay`, `fullViews`), `RunWorld.transferFx`.
- Tick order (`RunSession.tick`): intent → `travel.beforePlayer` → `player.tick` → `travel.afterPlayer` → `gameplay.tick(dt, input, canAct, inFlight, targetable)` → vitals. `canAct` is false in flight; `inFlight` lets weapons reload; `targetable` is false in protected transit/capture.
- Per-planet systems are REPLACED on arrival: never cache `gameplay.deposits/enemies/pickups/registry/damage/hitscan/mining/spawner/anchors` across ticks — read them through `gameplay` each time (UI/FX already do). Subscribe to per-planet events in `Gameplay.bindPlanet` (it runs for every arrival), run-wide listeners via `gameplay.onDepositDepleted`.

### 16.2 Pad lock API (chunk 10: heart encounter / extraction holdout)
- `session.travel.lockLaunch(key, reason)` / `session.travel.unlockLaunch(key)`; several keys may lock at once; `travel.pads.locked`, `travel.pads.lockReason`. While locked: no launch by E or Space, the prompt reads `LAUNCH LOCKED — <REASON>`, pad rings turn red, pads are disabled as interactables. Spec §4.4: lock only DURING an active heart encounter / extraction channel; pads stay usable on harvested worlds.
- A launch is also refused when `planTransfer` fails (cancel notice) — not a lock.

### 16.3 World state shape (`src/world/WorldRunState.ts`)
- `PlanetRunState { id, alarm, visited, lastActiveTime, deposits: Record<id,{hp,depleted}>, veins: Record<id,{hp,destroyed}>, heart: {tendrilsDestroyed:[b,b], harvested, encounterStatus} | null (heart worlds only), pickups: PickupSnapshot[], enemies: EnemySnapshot[], spawner: AmbientState | null, depletedCount }`. All seven are created at run start (`initBelt`).
- Chunk 09 alarm: replace `worldStates.offworldAlarmDecay = (alarm, offworldSeconds, state) => …` (called once on re-entry with the run time spent away); vein nodes: read/write `state.veins` in a per-planet system created in `Gameplay.bindPlanet` (destroyed veins must stay destroyed; add a `depart`-time snapshot only if veins have transient state). Director state that must survive a revisit: add a field next to `spawner` and save it in `departPlanet` / restore in `arrivePlanet`. Re-entry grace: `gameplay.spawnGrace` (2 s on every arrival; the director must respect it, except an ongoing extraction encounter).
- Chunk 10 hearts: `state.heart.harvested = true` (the map, prompts and guidance read it: map node turns grey "HEART HARVESTED", `nearestHeart()` skips it); `network.triggerGlobalPulse(worldId)` for the visual.

### 16.4 Marker / interactable API
- Register anything the player can use: `const off = session.interactables.register({ id, kind: 'terminal'|'heart'|'beacon'|'pad', worldId, position, up, range, label, enabled? })`; `session.scope.add(off)`. The nearest enabled one within 12 m on the active world gets the `interact` marker (muted when occluded). Register per world at run start (positions are world-space: `planet.spec.center + reserved.dir * surfaceRadius`). The owning system still shows its own prompt/handles E — check `session.travel.pads.selected` first (pads win the E key only inside their 3 m zone).
- Marker priority today: waypoint world > route/onboarding pad > nearest interactable (cap 3). For extraction priority (spec §11.4) add a target in `TravelHud.markerTargets` ahead of the others.
- HUD prompts: the travel prompt suppresses the tutorial hint line (`CombatHud.suppressHint`); a terminal/heart prompt should follow the same pattern (one centre prompt at a time).

### 16.5 Tests
- `tests/unit/travelHarness.ts`: `travelRig(seed, { fresh })` (full belt cached per seed; `fresh` for tests that remove shapes), `standAtPad(to, d)`, `flyUntilLanded()`, `tap(rig, code)` — real InputState → intent → TravelSystem/PlayerController/Gameplay in RunSession order.
- E2E: `approachPad(to, d)`, `lookAt`, `grantCurrency`, `lockLaunch(key, reason|null)`; snapshot `travel`, `ui`. `transfer.spec.ts` shares one run across its serial tests (one belt generation).

## 17. M4 part 1 evidence (chunk 08)

### 17.1 What was built
- **Scatter Drill + Arc Driver** (`src/combat/WeaponFire.ts`, `src/config/weapons.ts`): Scatter = 9 × 8 pellets laid out in a fixed pattern (`SCATTER_PATTERN`: centre + ring of 7 at 90 % / 55 % of the 5° half-angle = ~10° cone) rotated + nudged by a seeded per-shot sample (`scatterPelletDirection`; same (seed, shot) → same rays), each pellet one nearest-hit ray (can never hit the same enemy twice), falloff 100 % ≤ 8 m → 45 % at 20 m, 1.45/s semi, 6 / 1.35 s. Arc = centre ray, 35 to the struck enemy, then up to 2 further hops of ≤ 5 m to living, interactive (not emerging/dying) enemies with clear line of sight between the bodies (terrain/props/crystals block), never a repeat, never from a deposit/terrain hit; 16 per hop; one damage request per target; 2.5/s semi, 10 / 1.5 s, 28 m. Chain/damage scale with Weapon Power. `ShotRecord.chain` + `hitEnemy` feed VFX/audio/stats.
- **WeaponController**: `displayed` (old weapon until the swap midpoint) for the viewmodel, chain stats in `WeaponStats`. Switching by 1/2/3 + wheel among owned weapons was already there; unlocks call `own(id, true)`.
- **Accuracy hook** (§10.3): `gameplay.accuracy = { eligibleShots, enemyHitShots, byWeapon }` (all three weapons are hitscan, a shot hits if ≥ 1 pellet / the arc struck an enemy); snapshot `gameplay.accuracy.ratio` (null when no shots → results screen shows a dash).
- **UpgradeService** (`src/player/UpgradeService.ts`, pure): ranks, `nextCost`, `status` (available / reason / text), atomic `purchase` (validate → `ledger.trySpend` → apply), `apply()` recomputes every derived stat from base + ranks (weapon modifiers via `WeaponController.modifiers`, vitals max HP/shield, `PlayerController.speedMultiplier` / `dashCooldownMultiplier`, Gameplay coil/magnet/refinery ranks), one-off grants (Armour +25 HP, Shield +20, Repair +40 HP + full shield), unlocks equip, `history` (results: upgrades purchased), `effectLines` (before → after). Owned by `Gameplay.upgrades`.
- **VANTA supply station**: `TerminalSite.ts` (pure frame on the reserved `terminal` circle facing the nearest arrival/landing circle; solid cabinet box + mast capsule added in `buildCollision`, owner `vanta-terminal`; `PlanetData.terminal`), `art/TerminalModel.ts` (bevelled cabinet, hazard plinth, canted console with lit cyan menu screen under a warm hood, READY/amber/cyan lamps, orange edge strips, VANTA chevron, dispenser slot, vents, mast + amber beacon + dish; ~2k tris) built into every full `PlanetView`. Sites: S, G, C, X (validator already required them); none on heart worlds.
- **TerminalSystem** (`src/app/TerminalSystem.ts`, pure): registers each world's station in `session.interactables` as it is generated; per tick on the active world: in reach = foot ≤ 2.5 m from the console anchor + eye→screen line of sight + facing within 70°, only when able to act (not dead / in flight); E (when no launch pad owns it) → one open request → `GameApp.openUpgrades()` after the frame (overlay `upgrades`, sim paused, mouse freed). `closeUpgrades(requestLock)`: RESUME (or E again) closes + re-requests pointer lock from that gesture; Esc closes to the visible pause menu ("click to resume"), never a hidden modal. The audio context stays running (silent, loops stopped by the session suspend) while the menu is open so purchase / denied / focus cues play.
- **Upgrade overlay** (`src/ui/UpgradeOverlay.ts`): header (station + world, `SIMULATION PAUSED`, currency, difficulty label), tabs WEAPONS / SUIT / EXTRACTION (unlocks first), cards with SVG glyph, rank pips + `RANK n / max` (`OWNED`, `REPEATABLE · USED n×`), per-rank effect, before → after lines always visible, BUY · price or the disabled reason (`NEED n MORE`, `MAX RANK`, `OWNED`, `HP AND SHIELD FULL`) via `aria-disabled` (still focusable), mouse tooltip (title) repeating the full description, loadout strip, purchase status line + card flash / shake + currency pulse + sounds. Keyboard: ←/→ or 1–3 tabs, ↑/↓ or Tab between BUY buttons, Enter/Space buy, Esc, E closes.
- **HUD**: weapon silhouette icon + name + ammo, owned-weapon chips (`1 CARBINE · 2 SCATTER · 3 ARC`, equipped highlighted in the weapon accent), `E — UPGRADE TERMINAL` centre prompt (via TravelHud, one prompt at a time; the nearest-interactable marker sits above the mast and hides while the prompt shows). Icons in `src/ui/icons.ts` (weapons, all upgrades, terminal).
- **Viewmodel** (`src/player/Viewmodel.ts`, `src/art/ViewmodelModels.ts`): three rigs (carbine; Scatter Drill ~7–9k tris: armoured receiver, orange heat strips, 6-chamber drum, three-bore drill head with toothed crown, pump grip; Arc Driver: pale tapered receiver, capacitor cell on top, 4 glowing coil rings, core rod, forked prongs), each with its own emitter/mounts; the rig in the hands switches at the bottom of the swap. Reload choreography keyed to the real progress at the same fractions as the audio cues: scatter drum out 0.04–0.2, two shells (drum indexes 60° each) 0.3/0.55, home 0.72–0.84, pump rack 0.86–1, weapon canted; arc cell ejects up/back 0.06–0.3, re-seats 0.42–0.56, prongs open + coils ramp 0.7–0.9 (coil glow dims while the cell is out). Firing: per-weapon recoil (`WEAPON_RECOIL`: scatter kick 2.7, shake 0.3), drill spin + drum index, prong flare + coil flash.
- **VFX** (`FxSystem`): per-weapon muzzle flash meshes (scatter wide six-petal orange bloom, arc blue-white star), scatter pellet streaks + forward spark spray + smoke puff, arc jagged bolts (core + glow + fork, 0.1–0.18 s, clipped at walls) for the shot and every chain link with halo flashes. Counters in the fx snapshot (`pellets`, `arcs`, `chainLinks`, `flashWeapon`).
- **Audio** (`Synth.ts`): `scatterShot` (sub punch, wide blast, pellet grains, drill whine-down, drum clack, rolling tail), `arcShot` (snap, buzzing arc with crackle grains, zap sweep, ozone fizz), `arcChain` (spatial, per link), scatter reload `scatterOpen`/`shellIn`×2/`scatterClose`, arc reload `cellOut`/`cellIn`/`arcCharge`, `upgradeBuy`, `upgradeDenied`, `uiFocus`. `GameAudio.RELOAD_CUES` per weapon.
- **Difficulty** (`config/difficulty.ts`): `combinedEnemyScales(d, tier)` (multiplicative), `enemyMaxHp` (rounded once from base; used by `EnemyFactory`), `waveBasicCount` (Surveyor: omit one basic enemy per wave, min one), `RunRules` on `session.rules` (difficulty, name, escapeSeconds 35/45/55, omitOneBasicPerWave, shieldRegenDelay, initialMaxHealth). Flow: New Run radio → `RunConfig.difficulty` → `session.difficulty` → vitals (Easy 120 HP / 3 s, Hard 6 s), Gameplay (enemy scales, spawn rate, windups), rules; settings never touch it; labelled in the HUD seed line and the upgrade header.
- **Test hooks**: `approachTerminal(distance)`; snapshot `terminal` (sites, nearby, distance, inRange, lineOfSight, facing, opens, purchases, rules), `ui.upgrades` (tab, cards: label/disabled/rank/lines, currency, status), `ui.weapon` (name, ammo, chips, equipped), `gameplay.weapon.displayed/ammoByWeapon/damage/fireRate/reloadSeconds`, `gameplay.accuracy`, `gameplay.upgrades`, `player.viewmodel.weapon/rigTriangles`.

### 17.2 Commands run and results (2026-12-11, this branch)
```
npm run typecheck    → tsc --noEmit, exit 0
npm test             → Test Files 30 passed (30), Tests 287 passed (287), ~20 s
npm run build        → exit 0 (single-chunk size warning as before)
npm run test:e2e     → builds dist + dist-test, 40 passed, 2 skipped (QA-only framing helper), 12.0 m, exit 0 (final run)
npx playwright test upgrades.spec → 2 passed (~50–75 s), run 6× during development
```
New unit files: `arsenal.test.ts` (15), `upgrades.test.ts` (17), `terminal.test.ts` (4). New e2e: `upgrades.spec.ts` (E04, 2 serial tests, one run); `qa-station.spec.ts` is a QA framing helper, skipped unless `QA_STATION=1`.

### 17.3 Full-suite history this chunk
- Run 1: 39 passed, 1 failed — `player.spec` shield-regen: the sim clock reached only 2.65 s in the 12 s wall-clock wait (SwiftShader under suite load); passed alone in 19.7 s. Fix: 30 s wall-clock budget for its simulated-time waits (§17.5).
- Run 2: 39 passed, 1 failed — my own E04 race (the 1.35 s reload finished during a slow screenshot before the wheel switch). Fix: switch immediately after the reload starts; reload screenshot on a later full reload.
- Run 3 (final): 40 passed, 2 skipped, 12.0 m. Flight frames (E05) median 124 ms, p95 490 ms, max 740 ms (chunk 07 final: 129 / 248 / 284 ms — same median, noisier tail under SwiftShader; E05 bound < 1500 ms holds; real-GPU profiling is chunk 14).

### 17.4 Screenshots (real Playwright captures from `upgrades.spec.ts`, inspected)
- `qa/screenshots/m4-terminal-station.png` — the VANTA station 5 m ahead on Safehaven (beacon mast, lit console, lamps, chevron, hazard plinth) with the `UPGRADE TERMINAL` marker.
- `qa/screenshots/m4-terminal-prompt.png` — in reach: `E — UPGRADE TERMINAL · VANTA SUPPLY STATION · n M AVAILABLE · SIMULATION PAUSES`.
- `qa/screenshots/m4-upgrade-menu.png` / `m4-upgrade-menu-suit.png` — the overlay after purchases: owned unlocks, `MAX RANK` cards, before → after lines, `NEED n MORE`, loadout strip, status line.
- `qa/screenshots/m4-fp-arc.png`, `m4-fp-scatter.png` (+ the carbine in `m2-fp-carbine.png`) — each weapon in first person with its HUD icon/chips.
- `qa/screenshots/m4-arc-fire.png` — arc bolt from the prongs to a Skitter and two chain arcs to its neighbours, damage numbers 42 / 26 / 26 (frame frozen right after the shot; see 17.5).
- `qa/screenshots/m4-scatter-fire.png` — six-petal muzzle bloom and pellet streaks; `m4-scatter-reload.png` — drum out, weapon canted, left hand feeding shells.
Iterated on: the console desk was canted away from the player (screen invisible) → tilt sign fixed, screen/rows re-laid on the desk plane; the interact marker sat on the crosshair at the station → above the mast and hidden while the prompt shows; the prompt showed with the player's back to the station → facing rule; arc/pellet VFX (0.07–0.18 s) were never in a headless capture (~10 fps) → freeze-frame capture; pellet streaks widened. Side-view model checks (pose override, not committed images) confirmed distinct silhouettes.

### 17.5 Deviations / decisions
- Terminal reach adds a facing requirement (station within 70° of the view) on top of 2.5 m + line of sight, so the prompt and E never act behind the player.
- The Arc chain hops sequentially (each hop ≤ 5 m from the previous link), nearest first; emerging (hitbox-disabled) and dying creatures are not "alive" for chaining.
- The Scatter's `spreadDeg` config is now the 5° half-angle (10° total cone), consistent with the other weapons and the crosshair.
- The upgrade menu keeps the AudioContext running (no loops) so purchase cues play; every other pause still suspends it.
- Disabled cards use `aria-disabled` (focusable, readable reason, a click plays the denied cue) rather than the `disabled` attribute.
- VFX screenshots freeze the frame right after the shot by an emulated capture loss (render dt = 0; the pause panel is hidden for the capture only) — the simulation and effects are real.
- `player.spec` shield-regen waits got a 30 s wall-clock budget (sim-time waits under full-suite SwiftShader load; known flake class, see §13.6).

### 17.6 Known issues / limitations
- Weapon feel (recoil strengths, pellet pattern, arc visuals, sound mix) judged from screenshots, waveform-free code review and tests only — no human playtest yet (owner decision).
- Arc bolts are thin at long range under SwiftShader; chunk 11 may add bloom.
- Enemies avoid the station through the nav graph (built with its shapes); there is no terminal safe zone (the chunk 09 director may want one).
- The HUD weapon text updates at ~10 Hz while simulating only; purchases made in the menu show on the HUD once resumed.

## 18. Hand-off notes for chunks 09–10

### 18.1 Chunk 09 (enemies, hazards, alarm, global tier, director)
- Enemy HP/damage for new spawns: `Gameplay` already passes `combinedEnemyScales(difficulty, GLOBAL_TIERS[globalTier])` into `EnemySystem` (`scales()`); `EnemyFactory` rounds HP once via `enemyMaxHp`. New species inherit this automatically. Spawn-rate multiplier: `gameplay.difficulty.spawnRate`.
- Bulwark armour: the Scatter/Arc go through the same `DamageSystem` (per-pellet / per-link requests with `direction`) — `HitTarget.armourMultiplier` per hit applies to every pellet; the arc's chain requests are `weakspot: false`.
- Arc chain candidates = `Gameplay.livingEnemies()` (`target.alive && isActive(e)`); new species are included without changes. Spore pods / vein nodes are not chain targets (enemies only) — keep it that way unless the spec changes.
- Accuracy counts every weapon shot; if hazards/pods add hit targets, a pod hit does NOT count as an enemy hit (`rec.hitEnemy` is `target.kind === 'enemy'`).
- Terminals are solid PROP shapes owned by `vanta-terminal` in each S/G/C/X planet collision; spawn anchors already avoid the reserved circle.

### 18.2 Chunk 10 (hearts, extraction, results)
- Results: `gameplay.accuracy` (eligibleShots / enemyHitShots / ratio|null / byWeapon), `gameplay.upgrades.history` (id, rank, cost) + `.spent`, `gameplay.ledger.earned/spent`, `gameplay.totals`.
- Difficulty rules: `session.rules.escapeSeconds` (35/45/55), `session.rules.omitOneBasicPerWave` + `waveBasicCount(difficulty, authored)` for scripted waves (Easy omits one basic enemy per wave, min one); the extraction schedule scales with `escapeSeconds`.
- The upgrade overlay is only allowed in `playing`/`extraction` (PhaseMachine). If extraction must forbid it during the holdout, gate `GameApp.openUpgrades` (or disable the X terminal via `Interactables.register({ enabled })` — `TerminalSystem.addWorld` currently registers without `enabled`; add a lock like the pads').
- Emergency Repair/upgrades are refused while dead (`reason: 'dead'`).

### 18.3 Tests
- Unit: `arsenal.test.ts` `world(seed)` (Gameplay on a real planet, frozen enemies, damage event log) + `clearSpot()`; `upgrades.test.ts` `service(balance, difficulty)` (pure UpgradeService rig).
- E2E: `approachTerminal(d)`, snapshot `terminal`, `ui.upgrades`, `ui.weapon`; `upgrades.spec.ts` `fireAndCapture()` for short-lived VFX screenshots; `QA_STATION=1 npx playwright test qa-station` for station/weapon model framing into `QA_OUT`.
