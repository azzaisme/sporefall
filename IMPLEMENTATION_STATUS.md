# SPOREFALL — Implementation status

Source of truth: [`docs/SPEC.md`](docs/SPEC.md). This file is updated at the end of every chunk with real evidence
(commands run and their results). Status words: **Done** (gate met with evidence), **Partial** (some evidence,
remaining work named), **Not started**.

Last updated: 2026-12-13 — chunk 17 (global rendering and geometry quality audit) on branch `chunk/17-render-audit`, see §37; before that 16b / 16c / detail pass (§34–36), chunk 16a (world look toward the owner's target image), see §33; before that chunk 15 (itch.io deployment workflow); before that chunk 14b (M7 part 2: test-matrix gaps, E14 packaging tests, release ZIP, docs). **Release candidate 1.0.0-rc.1, all milestones Done with evidence; the remaining gates are human ones (owner playtest).** See §31.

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
| 08 | M4 | Scatter Drill + Arc Driver, upgrade terminals/menu, difficulty | **Done** — see §17 |
| 09 | M4 | Leaper/Bulwark/Nodekeeper, hazards/pods/veins, local alarm, global tier, spawn director | **Done** — see §19 |
| 10 | M5 | Hearts, extraction, narrative, victory/defeat/results/scoring | **Done** (this chunk) — see §21 |
| 11 | M6 | Art pass (models, materials, sky, lighting, FX) | **Done** — see §23 |
| 12 | M6 | Audio & music | **Done** — see §25 |
| 13 | M6 | HUD/menus polish, onboarding/tutorial, settings, accessibility | **Done** — see §27 |
| 14a | M7 | Performance & hitches, balance (bot runs), adversarial sweep, §16.5 review, e2e runtime | **Done** — see §29 |
| 14b | M7 | Remaining test-matrix gaps, packaging, README / QA_REPORT / RELEASE_NOTES, release ZIP | **Done** — see §31 |
| 15 | — | GitHub Actions deploy to itch.io (butler) | **Done** (untested against itch until the first real run) — see §32 |
| 16a | — | World look toward `docs/reference/target-look.png` (palette, lighting, sky, flora, crystals, fungal growth, creatures, FX, carbine) | **Done** (stylised low-poly cousin; differences listed) — see §33 |
| 16c | — | World look 2 (density, front lighting, creatures) | **Done** — see §34 |
| 16b | — | HUD restyle toward the reference + High detail level | **Done** — see §35–36 |
| 17 | — | Global rendering & geometry quality audit (AA, resolution, tone mapping, bloom, materials, normals, organic geometry, tessellation, AO, shadows, LOD, shader warm-up) | **Done** (SwiftShader-validated; real-GPU re-measure on the owner checklist) — see §37 |

## 2. Milestones and acceptance gates (spec §15)

| Milestone | Acceptance gate | Status |
|---|---|---|
| M0 Bootstrap | Clean install/build; canvas renders; start/pause/resume/restart; no duplicate loops | **Done** — see §4 evidence |
| M1 One tiny world | Walk full lap and across poles; aim stable; jump/dash no tunnelling; grounded correct; curved horizon; 10-minute idle/movement stability | **Done** — world/collision/nav (§5) + player controller, camera, viewmodel (§7): laps over both poles on 128 seeds, dash-into-every-prop no tunnelling, ground error ≤ 0.12 m, 10-minute soak, real-browser walk/turn/jump/dash, curved horizon screenshots |
| M2 Core feel | Mine/kill/pickup loop works; no duplicate rewards; weapon/reload correct; first 90 seconds enjoyable; no placeholder sound/graphics for implemented mechanics | **Done (automated evidence)** — mine → shatter → orbs → currency (§9) and mine → intro Skitter → shoot → damage numbers → kill → orbs credited once, shield → HP → defeat → retry, all in a real browser (§11); unit + headless sim + 5-min soak. Procedural models/animation/VFX/SFX for every implemented mechanic. "First 90 s enjoyable" is a human judgement: owner playtest at the end (no human playtesting before then, per owner decision) |
| M3 Seamless belt | All worlds reachable; 100+ seeds validated; actual real-space transfers both directions; revisit preserves mined nodes; safe camera/landing | **Done** — belt (§13) + chunk 07 (§15): every edge's route validated on 100 seeds × both directions; real flights over every edge of a generated belt in both directions land on the correct world inside its landing circle (headless, real input); real-browser E05 flight S→neighbour→S with real keys, destination growing, no reload, mined deposit still depleted on return; persistence of deposits/wildlife/pickups; keep-view flight camera + capture levelling; landing-circle fallback; Tab map (E06) |
| M4 Progression | All upgrades change actual behaviour; all enemies telegraph and die; alarm and tier affect actual spawns/visuals; economy atomic | **Done** — chunk 08 (§17): three weapons, every upgrade real, atomic economy, difficulty. Chunk 09 (§19): all five species telegraph (painted/animated/audible) and die in a real browser; local alarm and global tier drive the real director (budget/cap/unlocks, unit + 10-min-per-tier soak) and visuals (veins by alarm band, network/veins by tier, HUD meter + GLOBAL RESPONSE); pods/veins/hazards; newly spawned enemies scaled by tier in a real browser |
| M5 Full contract | At least one whole successful run and one defeat; all heart orders supported; no softlocks; restart/new seed works; no debug cheats needed for manual win | **Done** — chunk 10 (§21): headless bot plays whole contracts with real inputs and real flights (all six heart orders on seed 7 + three more seeds on Easy/Hard/Normal) to boarding, plus a mid-encounter defeat; real browser E07/E08 (three hearts through the real encounter logic, holdout, boarding, cinematic, victory results, New Belt) and E09 (lethal → results → same-seed retry resets). Manual (human) win not played yet — owner playtest at the end, per owner decision |
| M6 Presentation | No placeholder models/buttons/text; title and gameplay screenshot visually coherent; sounds distinct; all settings functional; readable at 720p | **Done (automated evidence; human review pending by owner decision)** — chunk 11 (§23): art pass, title backdrop, quality presets. Chunk 12 (§25): every §13 cue present and measured distinct, adaptive score, offline-verified mix. Chunk 13 (§27): every screen/overlay redesigned, every setting proven live + persisted + reset in a real browser, automated no-overlap check of the HUD across 9 states × 3 viewports (720p, 1080p, 1024×640), high-contrast mode, onboarding director. See §27.4 for the M6 gate table |
| M7 Release QA | Mandatory gates in §16 pass or explicit unresolved blockers; static production build verified in iframe-like host; ZIP contains root index and works; deliver actual release artifacts | **Done** — 14a: perf (§29.2), balance by bot (§29.3), adversarial (§29.4). 14b (§31): every U/E matrix item Done with a named test file (§31.2); E14 automated — production build and the **extracted release ZIP** served from `/games/sporefall/` and inside an itch-like cross-origin iframe, boot → run with real pointer lock, focus/blur pause, fullscreen (`packaging.spec.ts`, `npm run package:smoke`); `release/sporefall-itch.zip` (index.html at root, no maps / test hooks) committed; README, QA_REPORT, RELEASE_NOTES, THIRD_PARTY_NOTICES, docs/ITCH_LISTING; all §16.5 blockers cleared (§31.3); §17.3 checklist ticked (§31.4). Human-only checks (playtest, real GPU, listening) are listed for the owner in QA_REPORT |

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
| U07 | Hit/damage | Done | `playerVitals.test.ts` (8): shield before HP … death once. `combat.test.ts` (6): nearest hit, terrain/prop occlusion, exactly-once application, multipliers, weakspot 1.5× crit, one request per pellet. `enemies.test.ts` (chunk 05): one pellet through overlapping head+body hitboxes → ONE damage event (crit 21 = 14 × 1.5 on the weakspot), prop between player and enemy blocks the shot, projectile sweep (200–300 m/s shots never tunnel through a 0.12 m solid or the player capsule; player hit once), terrain occludes a shot aimed through the planet, shield first then HP through Gameplay (first bite = 10 shield / 0 HP), death once + no damage after death, several lethal requests in one tick → one death. Chunk 09 `species.test.ts`: Bulwark front-shell armour by hit direction vs facing (−55 % inside ±70°, full from behind, weakspot never armoured) through the DamageSystem (`armoured` flag), per real Scatter pellet and per Arc link direction; Nodekeeper core ×1.5. |
| U08 | Weapons | Done | Chunk 08 `arsenal.test.ts` (15): Scatter Drill 1.45/s + Arc Driver 2.5/s semi-auto (holding fires once, mashing capped at the rate), 6 / 1.35 s and 10 / 1.5 s magazines with auto reload and nothing firing mid-reload, reload interruption by switching keeps both magazines, 1/2/3 select owned only + wheel cycles/wraps + swap < 0.25 s blocks fire, terminal unlock = full magazine + equipped, Expanded Magazine capacities (30/8/13 → 36/9) with rounds only on the next reload, scatter falloff 100 % ≤ 8 m → 72.5 % at 14 m → 45 % at 20 m, 8-pellet pattern deterministic per (seed, shot), inside the 5° half-angle, max pair > 7°, min pair > 1°; point-blank pellets on real hitboxes = one request per hitting pellet; Arc chain on a real planet: 35 to the struck enemy + 16 to ≤ 2 more, ≤ 5 m hops, no repeats, dead and far creatures excluded, exactly one damage event per target; a wall between two enemies blocks the jump; a deposit hit never chains; accuracy = shots with ≥ 1 enemy hit / eligible shots. Earlier `weapons.test.ts` (11): 8/s auto with 7/8-tick cadence, identical shot ticks at 24/30/60/144/240 Hz through GameLoop, bounded catch-up + no banked burst, 24-round capacity, auto reload on empty with ONE dry click, 1.15 s reload, manual R only when not full, no firing while reloading/mining/locked/dead, switch cancels reload and keeps the magazine, swap < 0.25 s, semi-auto edge + 0.15 s buffer, stats = base × modifiers (live fire-rate upgrade changes cadence), falloff 100 % ≤ 30 m → 75 % at 45 m, spread deterministic per (seed, shot), inside 1.2°/2.4° cones. Scatter pattern / arc unique targets → chunk 08. |
| U09 | Mining/reward | Done | `economy.test.ts` (12): exact denomination sums (5,000 random splits), payouts 12/24/42 + refinery rounding, ledger never negative / atomic `trySpend` / repeated purchases, beam 40 dps in 10 Hz ticks depletes a standard deposit in 1.0 s on a real planet, exactly one depletion event (further beam + shots ignored), shapes removed, beam blocked by range and terrain, `canMine=false` → no beam, weapons 25 % with stages 1→2→3, refinery affects only later depletions, persistence rebuild keeps depleted/HP, orbs settle + float, magnet credits each orb once within 0.4 s, cap 120 merges/credits immediately with zero loss, health packs only when missing HP + snapshot/restore no duplicates, `creditMagnetised` once. `gameplay.test.ts` (3): whole loop through real `InputState` (RMB → deplete → 12 M, LMB/R/mining/dead gating, suspend stops the beam). Chunk 07 (`transfer.test.ts`): travel persistence — a depleted deposit stays depleted with its shapes removed after S → neighbour → S, killed wildlife stays dead, the live creature is restored in place with its HP, free pickups restored, the orb magnetised at departure credited exactly once (ledger + stored = pending, nothing lost or duplicated), no new spawns in the 2 s re-entry grace. |
| U10 | Economy/upgrades | Done | Chunk 08 `upgrades.test.ts` (17): catalogue = §10.1 table; every ranked upgrade's price per rank, cap ("MAX RANK", nothing spent); Weapon Power/Cycle/Quick Loader additive from base (14 × 1.6, not 1.2³; idempotent `apply()`), Arc chain damage scales too; Expanded Magazine rounds up, no conjured rounds; Armour/Shield grant on purchase and recompute from base; Sprint/Dash change a real PlayerController (speed ≤ 1.2× walk, cooldown 1.2 s); coil/magnet/refinery live ranks (payout at depletion = future only); Gameplay wiring (beam DPS × 1.7, unlock equips, spent/purchases); unaffordable → no change; 20 rapid clicks with 130 M buy exactly 2 ranks; spamming all upgrades never negative / never past caps; Emergency Repair full-refusal, +40 HP + full shield, repeatable; unlock once; dead cannot buy; before → after lines. Difficulty: table, vitals (120 HP / 3 s, 6 s), wave omission rule, difficulty × tier HP rounded once, spawned creatures carry the run difficulty × tier. `terminal.test.ts` (4): station on S/G/C/X (not hearts), solid, valid planets; cannot walk through; reach 2.5 m + LOS + facing; E → one request; registry cleanup. Ledger atomicity in `economy.test.ts`. |
| U11 | Director | Done | Chunk 09 `hostility.test.ts` (19): alarm initial values by role, clamp, bands/labels; decay 2/s only after 8 s quiet, to the `tier×8` floor, never raising; mining/firing/encounter reset quiet; +3 per 5 s of SUSTAINED fire (isolated shots add nothing); heart arena floor 35; inactive-world decay by run time away; tier monotonic/capped/explained + test-only lowering; only NEW spawns get tier multipliers (HP rounded once with difficulty); budget formula, costs 1/2/3/4/8, population cap clamp 6–18 and difficulty scaling, hard cap 24, unlocks (Sporeling alarm 25 / heart world, Leaper tier 1, Bulwark tier 2, Nodekeeper tier 3); initial ambient groups per role after the re-entry grace; spend interval ≥ 1.5 s, never above cap − reserved, quiet while the budget is low; elite only at critical and max one ambient elite; encounter queue spawns through freeze/grace/mercy and substitutes at the hard cap; low-HP mercy 6 s once per 45 s (not with a heal nearby); vein reduction 25 %/45 s capped 50 % and persisted; hazard pools cap 6 / merge / 4–6 s / one tick cooldown; pods (45 with falloff, detonate once, 0.12 s chain delay, ≤ 3 per tick, player 12 within 2 m, persisted), veins (−12 alarm, −25 % budget, 12 M, persisted, no shape leaks on revisits); Gameplay alarm integration (depletion gains, offworld decay on return, band events, heart encounter +8). `directorSoak*.test.ts`: 10 simulated minutes per tier (0–3) on Normal with the full Gameplay loop — see §19.3. `enemies.test.ts`: the director's start-world beat (0 until first depletion, intro Skitter, second after the first encounter) + capped active phase. |
| U12 | Encounters | Done | Chunk 10 `contract.test.ts` (7 U12 cases, real Contract on a generated belt through real input): one tendril is not enough, the heart is never a damage target, partial tendril damage persists across a revisit (no regen), 10 M per tendril once, shield break; 2 s telegraph (nothing before), wave 1 = 4 Skitters, ambient creatures never counted, 2–3 s interval, +8 alarm / floor 35 / director frozen / launch locked, channel, exactly one harvest (+80 M once, +25 HP, tier 1, core shape removed, director cooldown, launch unlocked; E again does nothing); abort with confirm (waves/channel reset, tendrils stay cut, queue cancelled, launch unlocked, survivors remain and pay once) + retry (already-claimed slots pay nothing, fresh slots pay); channel interrupted by firing / damage / leaving / releasing E, uninterrupted 2.2 s harvests; ALL SIX heart orders: the ordinal (not the world) picks the waves, every wave spawns exactly its composition, tier 1→2→3, beacon ready (Easy variant included); Easy omits one basic per wave (min one); a stranded wave creature burrows out near the fight after 8 s (same creature, no extra spawn, pays once). `contractSim.test.ts`: whole contracts (below). |
| U13 | Extraction | Done | `contract.test.ts` (4 U13 cases): beacon offline (prompt, E ignored) until the third harvest, then ready wherever the player is; 35/45/55 s and the schedule scaled proportionally (last wave before the timer); arming (2 s) → phase request `extraction`, pads + terminal locked; no boarding during the holdout; timer alone never wins; shuttle open → ambient resumes; boarding interrupted by damage and by leaving range; completes after 1 s → `escape`, hostiles frozen, player immune; lethal damage in the boarding's final tick → no boarding, no escape (defeat wins). |
| U14 | Stats/scoring | Done | `results.test.ts` (5): `canSimulate` (active clock) false for every overlay, briefing, escape, results, hidden, uncaptured, unready belt — true in playing/extraction; clock = sum of simulated steps; score formula incl. time bonus floor/clamp/negatives; kills by species; accuracy ratio + dash at 0 shots; debug runs never saved, victory/defeat distinguished (best + best victory); a same-seed run shares no state (ledger, tier, tendrils, beacon, core shapes) with the previous run. `stores.test.ts` formula cases. |
| U15 | Persistence | Done | `stores.test.ts`: corrupt JSON, out-of-range/wrong-type settings, unavailable/throwing storage, unversioned→v1 migration, score sorting/max history, tutorial reset. Chunk 10: legacy `sporefall.scores` list migrated once (best per difficulty, best victory, newest five) and removed; history sorted newest first on load, capped at 5; unknown future version → empty (never overwritten blindly); out-of-range record fields clamped / rejected (hearts ≤ 3, kills ≥ 0, finite score). |
| U17 | Audio (chunk 12) | Done | `audio.test.ts` (SFX harness: every variation finite/unclipped/DC-free/sensible length, loop seams, 3–5 real variations for frequent cues, distinctness per role, octave-band masking of telegraphs/hits over combat music, envelopes), `music.test.ts` (stems: length/levels/targets/stereo/seams vs bar lines/distinct layers; every state mix < clipping; ornaments/stings; MusicDirector classification, tier colouring, slew-limited 1.6 s cross-fades, fall hysteresis, whole-contract sequence, death/escape), `audioMixer.test.ts` (fake Web Audio: one context ever, stems never restarted, no ghost loops/beds after restart, pause/hidden, voice cap priority, sliders → buses, safety curve; footsteps/jump/dash/landings, ambience/chirps; radial-frame panning incl. far side). |
| U18 | UI / onboarding (chunk 13) | Done | `ui.test.ts`: notification queue (priority, ≤ 2 visible, refresh by key, pre-emption, stale drop, system-messages / hints gates never hide warnings or objectives), onboarding director (move/look → 8 s reminder → learned, live bindings in hints, contextual beats beat the move hint, objective override, magnet + upgrade notes once, reload only when needed / always when empty, hints-off still learns, reset replays), bindings (validation, reserved keys, swap on conflict incl. Shift sides, runtime map, sanitising stored maps, labels), settings persistence of bindings + mute, credits ↔ THIRD_PARTY_NOTICES ↔ package.json. `onboarding.test.ts`: start-world first deposit 4.5–6 m within 20° of the view on 41 seeds, terminal at the frame edge on the curated belt, curated belt still validates. |
| U19 | Time-sliced generation (chunk 14a) | Done | `slicing.test.ts` (5): resumable terrain mesh byte-identical to one-shot; cached geodesic topology never mutated; planet-view build in many short steps; BeltBuilder listener steps / final tasks as separate units; slice ≈ budget + one unit and throughput (no one-unit-per-frame throttling). |
| U20 | Adversarial inputs (chunk 14a) | Done | `adversarial.test.ts` (6): shoot+mine+reload held together, pad/flight input spam, E spam during an encounter / at a harvested heart, running into steep props, mine-everything-and-revisit, inputs held across death. Balance bot: `tests/unit/balanceBot.ts` (`npm run balance`, §29.3). |
| U16 | Lifecycle | Done | `lifecycle.test.ts` (EventBus scopes/stale emits, ResourceScope reverse-order idempotent dispose, DOM listener/timer counters, child scopes, error-safe dispose), `PhaseMachine.test.ts` (phase/overlay guards), `InputState.test.ts` (edges once per tick, quick taps, blur/capture clears keys, no fire on lock-acquiring click), `GameLoop.test.ts` (clamp, catch-up cap, dropped counter, no time debt after pause). Chunk 14b `runTeardown.test.ts` (2): disposing a run's systems (contract: hearts + extraction; travel) on a real generated belt empties the shared interactables registry and the Gameplay bind/depart listener sets and clears the kill-reward filter, idempotently; consecutive same-seed runs share no registrations. Whole-run disposal in the browser: run.spec E12 (10 restarts, constant counters; `RunSession.tick` after dispose throws). |

### 3.2 Browser / e2e tests (`npm run test:e2e`, `tests/e2e/`)

| ID | Scenario | Status | Evidence / remaining |
|---|---|---|---|
| E01 | Load production URL | Done | `boot.spec.ts`: title + 3D canvas (pixel-variance check), 4 buttons, no console errors/404/external requests, on test and production builds (re-run on the chunk 11 art and chunk 13 UI). |
| E02 | New contract | Done | `run.spec.ts`: difficulty + seed → briefing → skip → playing with **real pointer lock**, W walks the player along its heading on the ground, mouse turns, keyboard-only start, 7 s auto-advance. `world.spec.ts`: Safehaven valid, player spawns grounded in the arrival circle with the eye at 1.63 m, walking keeps ground contact and the radial up turns, same seed → identical world. `player.spec.ts`: real keyboard walk/sprint/jump/dash, real DOM mouse turn/pitch (0.0022 rad/px), HUD vitals + dash readout. Chunk 13: final HUD (`ui.spec.ts`), spawn faces the first deposit at ~5 m (`onboarding.test.ts`). |
| E03 | Mine/fire/reload | Done | `mining.spec.ts`: real RMB mining → depletion → orbs → currency, LMB fire, R reload, audio gating. `enemies.spec.ts` (chunk 05): mining the first deposit wakes the intro Skitter (threat marker `SKITTER · N m`, ≥ 8 m away, emerging), `LMB — FIRE` hint, real LMB (+ R reload) kills it while tracking → white/yellow damage numbers in the DOM, kill reward exactly once (currency = deposit + 5 M), second Skitter follows; no console errors. |
| E04 | Upgrade terminal | Done | `upgrades.spec.ts` (2, one shared run): walk to the Safehaven station with real W until `E — UPGRADE TERMINAL` (≤ 2.5 m, LOS), real E → overlay (sim frozen, clock unchanged over the whole visit, mouse freed); 0 M → cards disabled `NEED 45 MORE` and a forced click is refused; buy Weapon Power → real damage 14 → 16.8, currency/rank/status update; Cycle Accelerator maxed → `MAX RANK`; 5 parallel + 3 more clicks with 215 M → exactly ranks 2+3, 10 M left; ←/→ switch tabs; Scatter + Arc unlock → equipped; Esc → visible pause → Resume re-captures; E reopens, its RESUME closes. Then: Arc fires (chain links + accuracy 1/1), key 2 → Scatter fires 8 pellet streaks, R reload, wheel ↑/↓ and key 1 switch (reload cancelled, magazine kept), HUD name/icon/owned chips. Screenshots `m4-*`. |
| E05 | Transfer | Done | `transfer.spec.ts`: mine a deposit, walk onto the pad with real W (prompt `E — JUMP TO …` with distance/role/status), a tap jump does not transfer, aim + real E → actual flight (destination angular size grows ≥ 1.6×, departure shrinks), lands on the correct world (HUD `SPOREFALL / <WORLD>`, gravity body, full view, landing ≤ 0.15 m), same session (no reload), bounded frame intervals; back with a real held Space → mined deposit still depleted; no console errors. Screenshots `m3-launch-pad/aim`, `m3-transfer-midflight/side/landing`. |
| E06 | Map | Done | `transfer.spec.ts`: real Tab → map (paused, mouse freed): seven named nodes in belt order, one line per edge, current/status lines, 3 hearts + extraction; click a heart → waypoint, route = shortest path, `NEXT PAD: JUMP TO …`, route edges highlighted; active clock frozen; Tab closes → run resumes only with capture (pause + Resume when the lock is not re-granted); in-world pad + waypoint markers (≤ 3, no wildlife); Esc → pause → Resume re-captures; locked pad shows `LAUNCH LOCKED — HEART ENCOUNTER IN PROGRESS` and never launches. Screenshot `m3-belt-map.png`. |
| E07 | Heart encounter | Done | `contract.spec.ts` test 1 (shared run, Easy, seed CONTRACT-7): shielded prompt, firing at the heart and E do nothing; both tendrils cut with the REAL fire input; `E — BEGIN EXTRACTION` (real E) → launch locked with the reason, wave HUD; both waves killed with the real fire input; real held E 2.2 s (mid-channel screenshot) → harvested: ≥ +80 M, tier 1, banner, story `BIOLOGICAL SIGNAL DETECTED. ALL BODIES RESPONDING.`, objective `FUNGAL HEARTS • 1/3`, core collision gone, launch unlocked, never interactable again; back on Safehaven the network shows tier 1 and dims around the harvested node. |
| E08 | Complete run | Done | `contract.spec.ts` test 2 (same run): abort (E twice) + retry on heart 2 (unpaid slots > 0), hearts 2 and 3 through the real encounter logic (wave creatures removed via the real DamageSystem for speed, travel accelerated by the warp hook), all three story messages, beacon guidance; beacon (real E) → `extraction` phase, holdout 35 s (Easy), pads + terminal locked, countdown HUD, shuttle lands; real E at the ramp → 1 s → `escape` (sim frozen, immune), cinematic with the final message → `victory`; results (score = formula, seed, difficulty, test run not saved) → NEW BELT → new session in briefing. |
| E09 | Defeat/retry | Done | `enemies.spec.ts`: a Skitter's bites hit shield first then HP, its lethal bite → 1.4 s death beat (suit-power fade) → `defeat` results screen (`CONTRACT FAILED`, cause SKITTER, seed field, COPY SEED status, NEW BELT / MAIN MENU present, score = kills×10 + earned×2, test run not saved) → RETRY SAME SEED → new session, same seed, full vitals, no wildlife, clock ≈ 0, currency 0, all deposits intact, results cleared. |
| E10 | Focus and menus | Done | pointer unlock, window blur and hidden tab pause; clock/sim/camera frozen; keys held across pause cleared; no time debt on resume (§5.4). Chunk 04 (`mining.spec.ts`): pause while mining stops the beam and its loop and suspends audio, menu clicks never fire, resume has no ghost loop, single AudioContext. Chunk 12: pause stops ambience and attenuates the music (menu level < 1, back to 1 on resume); hidden tab suspends the context (unit). Chunk 07: the Tab map pauses (clock frozen) and resumes only with capture (E06). Chunk 13 (`ui.spec.ts`): rebinding keys/mouse buttons inside pause → settings never reaches the game (Esc cancels only the capture), menu clicks fire nothing, arrow keys move between settings tabs, Tab focus has a visible 3 px ring, resume without a time jump. |
| E11 | Settings | Done | `run.spec.ts`: FOV/sensitivity/invert Y persist + apply; corrupt storage. `player.spec.ts`: reduced motion stops bob/stride/sway live. Chunk 13 `ui.spec.ts`: every setting through the real UI — master/music/SFX sliders and mute → live bus gains, sprint mode, sensitivity (pitch rate), remapped Jump/Dash/Reload (swap explained; F jumps, Space does not; hints + How to Play follow), FOV, quality, render scale (pixel ratio), damage numbers, reduced motion, high contrast (HUD class + 3D telegraph palette), hints off, system messages off (story/tier hidden, objective still updates) → stored `sporefall.settings.v1` → survive reload → in effect in a run → RESET DEFAULTS restores all live; camera shake and head bob each proven independently (on: camera moves; off: zero). Unit: `ui.test.ts` (bindings, persistence, queue gates, tutorial), `stores.test.ts`. |
| E12 | Repeated restarts | Done | Chunk 14a `run.spec.ts`: 10 pause→restart cycles + 3 main-menu cycles: entities, DOM/bus listeners, scopes, timers, update handlers constant; one live session; one audio context, no loop voices carried over; retained JS heap after a forced GC flat across restarts (CDP). Ghost-sound unit checks in `audioMixer.test`. |
| E13 | Viewport | Done | 1280×720 and (chunk 05) 1920×1080: combat HUD — weapon readout entirely right of the viewmodel (> 86 % of the width), damage numbers never within 30 px of the crosshair; touch-only phone gets "DESKTOP REQUIRED". Chunk 13 `ui.spec.ts`: automated overlap check — bounding boxes of 16 HUD block types never intersect and stay inside the viewport across onboarding, reminder, mining, elite + Bulwark targets, low HP, upgrade note, terminal prompt, post-harvest story + tier, pad prompt, flight, extraction countdown, high contrast — each at 1280×720, 1920×1080 and 1024×640 (live resize); every menu control on screen with ≥ 11 px text at 1024×640 and 1280×720; results panel padding ≥ 14 px at all three. |
| E14 | Production packaging | Done (chunk 14b) | `packaging.spec.ts` (5, in the default suite against `dist/`, and again via `npm run package:smoke` against the extracted release ZIP): static checks (only `./` refs, no maps/`sourceMappingURL`/test hooks/root-absolute `/assets/`); production build served ONLY under `/games/sporefall/` → title → run with a real pointer lock, unlock pauses, RESUME re-locks, every request under the prefix, no 404/external/console errors; itch-like **cross-origin iframe** (`allow="… fullscreen *" allowfullscreen`, 1280×720): canvas fills the iframe, Settings → ENTER/EXIT FULLSCREEN really enters/leaves (host `fullscreenElement` = iframe, canvas follows), click-to-lock inside the iframe, keyboard reaches the iframe (Tab → map), focus leaving to the host page pauses; iframe without fullscreen permission → button disabled + guidance, run still starts. `boot.spec.ts` keeps the production no-hooks check. |
| E15 | Failure recovery | Done (optional asset failure: shuttle fallback, chunk 10) | Loading stage failure → error screen → Retry → title; unsupported WebGL2 screen (now with concrete steps + Retry); corrupt storage; pointer-lock denial → "CLICK TO RESUME". Chunk 13: `localStorage` throwing → visible "will not be saved" warning, settings still apply for the session, a contract starts, no console errors (`ui.spec.ts`). |
| M4-H | Hostility (chunk 09, not a spec ID) | Done | `hostility.spec.ts` (one run, ~1.5 min): Leaper/Bulwark/Nodekeeper spawned via the hook (78/180/450 HP), close-ups, killed with the real fire input (Bulwark front hits → armoured `⛉` numbers + `FRONT SHELL` target line); mixed pack with a live painted telegraph; one spore pod shot next to two Skitters → blast damages both, pod gone; tier set → newly spawned Skitter 46 HP, the earlier one stays 42; `GLOBAL RESPONSE: AWARE` + banner, network pulse fired and strand tier/intensity rise; harvest ×3 → CRITICAL; real E flight to a neighbour → vein node severed → alarm −12 in the HUD (`VEIN SEVERED −12`); Hostile meter (3 full segments + half the 4th); no console errors. |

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

## 19. M4 part 2 evidence (chunk 09)

### 19.1 What was built
- **Leaper** (`SpecialBehaviours.POUNCE`): keeps a 3–9.5 m band with line of sight; at telegraph start (0.65 s crouch) it COMMITS a landing point predicted from the player's velocity (`predictPlayer`, lead 0.55), clamped to 9.5 m, pulled back out of props / steep ground (`commitLanding`); then a curved hop over the great circle (`placeOnArc`, lift = 4·apex·t(1−t), 0.45–0.95 s) that never re-targets; landing shock 18 within 2 m + LOS, once (`landingShock`); a miss leaves a 1.05 s stumble (hit: 0.55 s); 3.5 s cooldown; no stagger while airborne.
- **Bulwark** (`CHARGE`): plods, 0.95 s windup with a SLOW turn (1.5 rad/s) that sets the rush direction, tangent rush 10.5 m/s up to 11 m / 1.15 s (`rush`, no avoidance); contact slams once (24); a prop/deposit/station/wall ahead stops it → `impact` event, seam weakspot (`exposedOnly` hitbox) live for 1.4 s and a 1.4 s stun; charge cannot be staggered. Front shell: `HitTarget.armourFor(req)` (new, per request) — hits travelling into its front ±70° (tangent direction; hit position fallback for straight-down shots) take −55 %, weakspot/seam hits never; `DamageEvent.armoured` (new) drives ivory deflect sparks, the `⛉` grey damage number, the deflect cue. Fixed chunk 05's always-false `armoured` flag.
- **Nodekeeper** (`ELITE`, 450 HP, 3.2 m): holds 5–11 m; rotation wave → fan → root with validity skips (wave only within 9 m, root only if `summonCapacity() ≥ 1`); ONE attack/telegraph at a time by construction; telegraphs 1.1 / 0.85 / 1.1 s; wave = surface ring 8 m/s to 9 m (`EnemySystem.waves`), hits a grounded player once when the front passes (jump ≥ 0.45 m clears it; beyond 9 m safe), 20 dmg; fan = 5 slow spores ±0.42 rad (9 dmg each, leave pools); root = summon 2 Skitters capped by the director room (`summonLimit`) and the hard cap; cooldown 3 s; core (`exposedOnly` weakspot ×1.5) exposed for the 1.6 s recovery; below 50 % HP enraged once (event) → telegraphs/cooldown ÷1.15, brighter pulsing glow; only emergence is invulnerable; health pack on death (existing elite rule).
- **Generic AI**: per-attack `telegraphDuration/activeDuration/recoverDuration`, `beginRecover/recover` behaviour hooks, `lift`/`airborne`, `exposed`, attack ids on telegraph/strike events, new events `landing/impact/wave/waveHit/summon/enrage`; enrage + rotation persisted in snapshots.
- **Environment** (`EnvironmentSystem`): pods (22 HP, ENEMY-layer hitbox: blocks shots, not movement) rupture → warning ring → detonate ONCE: 45 explosion damage to enemies within 4 m (linear to 40 % at the edge, LOS), 12 to the player within 2 m (capsule axis distance, cover blocks), 45 to other pods/veins in range → chained pods detonate after 0.12 s; ≤ 3 detonations per tick (excess deferred). Vein nodes (60 HP): −12 alarm, −25 % director budget for 45 s (≤ 50 %), 12 M orbs. `PlanetRunState.pods` (new) and `.veins` persist; shapes are unregistered on departure (no leaks on revisits).
- **Hazard pools** (`HazardSystem`): from Nodekeeper fan splashes and Sporeling spores on Agitated+ worlds (every 3rd); 1.4 m, 4–6 s, 0.35 s arming, merged when overlapping (no carpets), cap 6, 8 HP/s to the player via normal shield→HP damage in 0.5 s ticks with ONE cooldown per target.
- **Local alarm** (`Hostility.LocalAlarm`, on `PlanetRunState.alarm`): initial 0/10/20/10 by role (`initBelt`), +6/9/14 depletion, +8 `heartEncounterStarted()`, +3 per 5 s of sustained fire (shots ≤ 1.25 s apart; a 2.5 s lull drops the partial window), −12 per vein, decay 2/s after 8 s quiet (not firing/mining/encounter) to `tier×8`, never raising; `setArenaFloor(true)` = 35; `offworldAlarm` replaces `offworldAlarmDecay` (run time away − 8 s). Timers persisted (`alarmTimers`). Feedback `alarmChange` (reason) / `alarmBand`.
- **Global hostility** (`GlobalHostility` on `gameplay.hostility`): tier 0–3, `advanceTier` / `raiseTo` monotonic, `debugSetTier` test-only (the `gameplay.globalTier` setter now routes there); `gameplay.heartHarvested(worldId)` (chunk 10 hook); `combinedEnemyScales(difficulty, tier)` at spawn only. On change: feedback `globalTier` → network `triggerGlobalPulse(world)` hop by hop, strands ease to the tier (~4 s, uniform `uNetTier`: brighter, warmer, Critical = slow 0.2 Hz breathing — never rapid flashing), veins brighten (`uVeinTier`), HUD banner with the cause (`TIER_EXPLANATION`), audio drop (`AudioManager.duck`, new duck bus) then the `networkWake` bass hit + 3-swell throb (stinger bypassing the duck).
- **SpawnDirector** (replaces `AmbientSpawner`, which is deleted): opening beat kept (start world dormant until the first depletion → intro Skitter → second), other worlds spawn their initial patrolling group after the 2 s grace (resource 2–3, heart 3–4 incl. a Sporeling, extraction 2), then the budget phase: rate formula × spawn rate × (1 − vein reduction), cap 12, spends every ≥ 1.5 s on species costs with weighted unlocks and band-sized groups (1/1–2/2/2–3), saves up for an expensive lead (`savingFor`), population cap `clamp(6+3t+⌊a/35⌋, 6, 18) × populationScale` (Easy 0.8, Normal 1, Hard 1.15 — new `DifficultyTuning.populationScale`), reserved slots subtracted, hard cap 24, ≤ 1 ambient elite and only at tier 3, low-HP mercy, separate encounter queue (see §20). State persisted per planet (`PlanetRunState.director`). It only ticks while its world is active and simulating (transit/pause/menus/hidden = frozen).
- **Presentation**: three skinned procedural models (Leaper 1.7k tris: ringed spring thorax, long folded hind legs, magenta crest fan; Bulwark 2.7k: domed shell with ivory fungal armour plates on the front, exposed gilled rear, glowing teal side seams, lifting shell over a seam weakspot, ivory plough head; Nodekeeper 3.8k: six arching root legs, ribbed trunk, luminous core in a 4-petal root cage, radial crown with glowing tips) with full idle/move/telegraph/attack/hit/death poses (spring compression + crest flare + airborne leg trail; dig-in/charge/stun shell lift; per-attack crouch/lean/root, petals open in recovery, enrage pulse). `GroundDecals` (new, one dynamic additive mesh) paints telegraphs on the terrain: Leaper landing ring + fill through crouch and flight, Bulwark chevron lane, Nodekeeper 9 m reach ring + live wave rings + root ring, hazard pool edges/fills, pod rupture/blast and landing rings. `EnvironmentView` (new): pods (breathing glow, hit squash) and per-node vein meshes along great-circle paths with an emissive pulse shader (Dormant dim → Alert lit → Agitated faster → Hostile intense red/orange; severed nodes fade dark). 33 new procedural cues (`Synth.ts`). HUD: `LOCAL ALARM` label + band name + value + 4 band segments (hostile hatched — not colour alone) + reason line; `GLOBAL RESPONSE: <TIER>` with pips + 6 s cause banner; target bar sub-line (`FRONT SHELL −55% · REAR UNARMOURED`, `SEAM EXPOSED`, `CORE EXPOSED ×1.5`, pod/vein info).
- **Debug-only balance counters** (§16.4) in F3 diagnostics (`gameplay.balance`, `hostilitySummary`): active enemies, spawns by species, damage taken per minute, seconds since last spawn; director stage/budget/cap/reserved/freeze/vein/mercy/queue; alarm/tier; pods/veins left. Never persisted or sent anywhere.

### 19.2 Commands run and results (2026-12-12, this branch)
```
npm run typecheck    → exit 0
npm test             → Test Files 34 passed (34), Tests 321 passed (321), ~41 s
npm run build        → exit 0 (single-chunk size warning as before)
npx playwright test hostility → 1 passed (~1.5 min), run 4× while iterating on visuals
npm run test:e2e     → builds dist + dist-test, 41 passed, 2 skipped (QA-only framing helpers), 13.9 m, exit 0 (first full run, no failures)
```
New unit files: `species.test.ts` (11), `hostility.test.ts` (19), `directorSoak.test.ts` + `directorSoakHigh.test.ts` (2 × 2 tiers, `soakHarness.ts`). Updated: `enemies.test.ts` (director beat), `enemySimulation.test.ts` (5-min soak vs the director cap; pod/vein targets), `fissures.test.ts` (state shape). New e2e: `hostility.spec.ts`.

### 19.3 M4 gate evidence
- Headless soak (`directorSoak*.test.ts`): 10 simulated minutes at tiers 0, 1, 2, 3 on Normal on a generated heart-role world, full Gameplay loop (director + alarm kept in the upper bands + pods + hazards + all unlocked species), a moving/jumping player shooting the nearest creature 4×/s (invulnerable). Each tier: alive ≤ population cap (never above `populationCap(100, tier)`, hard cap 24), no creature stuck ≥ 8 s, projectiles ≤ 64, pools ≤ 6, waves ≤ 4, feedback/event queues ≤ 512, budget ≤ 12, collision shape count exactly accounted (no leaks), kills = kill rewards, > 20 spawns; Leapers appear from tier 1, Bulwarks only from tier 2, Nodekeeper only at tier 3. ~20 s wall time for the four.
- All five species telegraph and die: unit (`species.test.ts`, chunk 05 tests) + real browser (`hostility.spec.ts`, `enemies.spec.ts`).
- Alarm/tier → spawns: `hostility.test.ts` (unlocks, caps, budget) + soak species sets; → visuals: vein uniforms by band/tier, network tier uniform + pulse, HUD meter/banner (real browser).

### 19.4 Screenshots (real Playwright captures from `hostility.spec.ts`, inspected)
- `qa/screenshots/m4-leaper-closeup.png`, `m4-bulwark-closeup.png`, `m4-nodekeeper-closeup.png` — each new species framed on Safehaven (QA orbit camera; HUD target bar shows the armour/core line).
- `qa/screenshots/m4-mixed-telegraphs.png` — Leaper (crest), Bulwark winding up with its painted chevron lane, Skitter, Sporeling; tier-2 banner `GLOBAL RESPONSE: DEFENSIVE` with the cause; `AGITATED` meter.
- `qa/screenshots/m4-spore-pod.png`, `m4-pod-blast.png` — a pod between two Skitters, then the frozen blast frame (burst, 4 m ring, damage numbers on both).
- `qa/screenshots/m4-network-critical.png` — belt overview at Critical with the cause banner (strands warmer/brighter; the change eases in over ~4 s after the hop-by-hop pulse).
- `qa/screenshots/m4-vein-node.png`, `m4-vein-severed.png`, `m4-alarm-hostile.png` — Glass Reef vein node + connections and roots; after severing; `HOSTILE` meter with veins pulsing red/orange.
Iterated on: pods were invisible (left-handed basis → fixed), vein tubes read as painted road stripes (thinner, darker bark, rarer pale bands, lower base glow), Critical network change too subtle (stronger warm shift), pod sac saturated yellow (lower emissive mask), Hostile shot moved to a world with veins, pod blast captured as a freeze frame.

### 19.5 Deviations / decisions
- "+3 per 5 s of sustained combat" = accumulated time while shots keep coming ≤ 1.25 s apart; a lull > 2.5 s resets the partial window (so sporadic shots never add up). Mining counts as noise for decay but never adds combat alarm.
- Offworld decay subtracts the 8 s quiet delay from the run time away, then 2/s to the floor of the tier at return.
- Bulwark front = shot travel direction within ±70° of its facing (tangent plane); slow windup turn (spec "slow turn during windup") instead of a facing frozen at telegraph start; rush direction = facing at release.
- Leaper uses a melee windup token (counts toward the ≤ 3 concurrent close windups); Bulwark too; Nodekeeper does not.
- Nodekeeper wave damage 20 (the tuning table's attack damage), fan spores 9 each (not specified).
- Pods/veins are ENEMY-layer hit targets (block shots, not movement; enemies walk through them); Arc chains still only jump between enemies; a pod/vein hit does not count as an enemy hit for accuracy.
- Hazard damage applies to the shield first, then HP (normal player damage), in 0.5 s ticks (8 HP/s).
- Population cap difficulty adjustment = ×0.8 / ×1 / ×1.15 (Easy can go below 6).
- `AmbientSpawner` removed; `PlanetRunState.spawner` replaced by `.director` + `.alarmTimers`; `RunWorldStates.offworldAlarmDecay` removed.
- The test hook `setGlobalTier` may lower the tier (debug only); production code only raises it.

### 19.6 Known issues / limitations
- Creature animation, telegraph readability and the new cue mix are judged from screenshots, code review and tests only — no human playtest yet (owner decision). Telegraph decals are additive (bright on dark terrain, softer on pale terrain).
- Vein meshes are built per world on first activation (cached per planet; a few ms); vein tubes are terrain-following but not collision-checked against props (they may pass under a rock).
- The belt overview's strands are thin at that distance; the tier change there reads mostly as colour/brightness.
- Pod blasts do not push the player; Nodekeeper waves only check the player (they do not hit other creatures).

## 20. Hand-off notes for chunk 10 (hearts, extraction, results)

### 20.1 Encounter spawning (`gameplay.director`, per active planet)
- `director.reserveSlots(key, n)` before a wave so ambient spawning stays below `cap − reserved`; `releaseSlots(key)` when the encounter ends/aborts.
- `director.freezeAmbient(key, true/false)` — no ambient budget gain or ambient spawns while any key freezes (spec "freeze ambient budget" during scripted encounters).
- `director.enqueue({ key, species, near?, minDistance?, maxDistance?, onSpawn?(enemy, substitute) })` — separate queue, processed EVERY tick before ambient logic, ≤ 2 per tick (staggered emergence), never blocked by budget/cap/grace/mercy/freeze; relaxes the distance band / view rule after 1.5 s of failed anchors; at the hard cap (24) it adopts the nearest living ambient creature (`substitute = true`, made aggro). Use `near` = arena centre with a band (e.g. 6–14 m). `director.cancel(key)` drops queued requests (abort); `isEncounterOwned(id)` / `pendingEncounterSpawns`.
- Wave composition: `HEART_WAVES` / `EXTRACTION.schedule` in `config/hostility.ts`; apply `waveBasicCount(difficulty, n)` (Easy) yourself. Encounter-spawned elites are exempt from the ambient elite rule but count toward the hard cap.
- The director is rebuilt per planet; its state persists in `PlanetRunState.director` (reservations/freezes/queue are NOT persisted — re-issue them when an encounter resumes after a revisit, or abort it on departure).
- Re-entry grace (`gameplay.spawnGrace`, 2 s) blocks ambient spawns only; the encounter queue ignores it (ongoing extraction encounter rule).

### 20.2 Alarm / tier hooks
- `gameplay.heartEncounterStarted()` → +8 local alarm and `encounterActive = true` (no decay); set `gameplay.encounterActive = false` when it ends. `gameplay.setArenaFloor(true/false)` → floor 35 while the heart arena encounter is active.
- `gameplay.heartHarvested(worldId)` → tier +1 (monotonic), emits feedback `globalTier` → network pulse from that world, HUD banner with the cause, audio drop + network-wake throb; new spawns get the tier multipliers. Also set `state.heart.harvested = true` (map/guidance read it).
- `gameplay.hostility` (`tier`, `history`, `onChange`), `gameplay.globalTier` (getter; the setter is test-only), `gameplay.alarm` (active world `LocalAlarm`: `add(delta, reason)`, `band`, `arenaFloor`), `hostilitySummary`.
- Extraction should keep `encounterActive = true` during the holdout; the director's ambient phase keeps running unless frozen — freeze it if the schedule should be the only pressure.

### 20.3 Launch locks (unchanged from chunk 07)
- `session.travel.lockLaunch('heart-<id>', 'HEART ENCOUNTER IN PROGRESS')` while a heart encounter / extraction channel runs; `unlockLaunch(key)` on end/abort. Pads stay usable on harvested worlds.

### 20.4 Presentation / tests
- New feedback types: `environment`, `hazard`, `alarmChange`, `alarmBand`, `globalTier` (HUD queue includes them). Enemy events gained `landing/impact/wave/waveHit/summon/enrage`, telegraph/strike `attack` ids, bite `species`.
- `CombatFx.decals` (`GroundDecals.ring/blob/lane`) can paint arena boundaries / beacon circles each frame (call before `flush`, i.e. from `paintTelegraphs`, or add a second `GroundDecals`).
- Test hooks: `spawnEnemy(any species)`, `setGlobalTier(n)` (test-only), `harvestHeart(worldId)`, `setAlarm(v)`, `approachTarget('pod'|'vein', i, d)`; snapshot `gameplay.hostility` (alarm/band/tier/director/pods/veins/hazards/env/balance), `ui.hostility` (band/value/reason/tier/banner/target/targetSub), `network` (tier/targetTier/intensity/pulseAge/veins/podsVisible), `audioDucks`.
- Unit rigs: `tests/unit/hostility.test.ts` `gameplayOn(resourcePlanet())` (Gameplay on a generated resource world with veins + pods), `directorRig(role)`; `tests/unit/soakHarness.ts` `soak(tier, minutes)`.

## 21. M5 evidence (chunk 10)

### 21.1 What was built
- **Sites** (`src/world/ContractSites.ts`, pure): `heartFrame` (heart at the flattened arena centre, facing the arrival; core at 2.05 m; two tendrils from the `heartTendril` anchors — root, a ground-hugging polyline rising into the cage, the weak luminous segment 1.7 m from the root), `addHeartCollision` (solid root cage sphere + core sphere, `PlanetData.heartShapes`; the core shape is removed on harvest); `beaconFrame` (Last Light beacon 3.4 m toward the arrival on the 7 m clearing, shuttle landing zone 2.1 m the other way, ramp pointing back at the beacon, ramp foot), `addBeaconCollision`, `addShuttleCollision` (hull becomes solid once landed and the player is not in its footprint). Built inside `buildCollision` (before the nav graph). Belt/planet validation unchanged and passing.
- **HeartSystem** (`src/app/HeartSystem.ts`, pure, see its header): tendril hit targets (`kind: 'tendril'`, 90 HP, HP persisted in `HeartRunState.tendrilHp`, registered per bind / unregistered on departure through new `Gameplay.onPlanetBound` / `onDepart`), 10 M orbs once per tendril, shield break; `E — BEGIN EXTRACTION` within 2.8 m of the cage; ordinal waves (`HEART_WAVES[harvestedCount]`) with `applyWaveRule` (Easy: one basic fewer, min one) via `director.enqueue` around the heart (7–15 m), `reserveSlots` shrinking as creatures appear, `freezeAmbient`, `setArenaFloor` + `heartEncounterStarted`, `lockLaunch('heart-encounter', …)`; 2 s telegraph → fighting (required-only `waveRemaining`) → 2–3 s interval; watchdog: wave creatures stay aggro, and one making no progress for 8 s burrows out again near the fight (`EnemySystem.burrowRelocate`: same id/HP, ≥ 1 s emergence, a `spawn` event flagged `relocated`); final encounter health pack after wave 2 if hurt; ABORT (E twice within 2.5 s while waves run); channel (hold E 2.2 s, reset by moving out of range / firing / damage / release); harvest exactly once (+80 M ledger `heart`, +25 HP, `heartHarvested`, core shape removed, launch unlocked, `spawnGrace ≥ 2 s`). Pay-once: every scripted slot (`world-ordinal-wave-species-j`) is claimed by its first creature; later attempts' creatures for that slot carry no currency (`Gameplay.killRewardFilter`; kills/health packs still count). Substitutes adopted at the hard cap keep their ambient reward.
- **ExtractionSystem** (`src/app/ExtractionSystem.ts`): dormant → ready (third harvest, any world; map/marker/guidance) → arming (2 s; pads + X terminal locked; ambient frozen; `encounterActive`) → holdout (`escapeSeconds` 35/45/55; `scaledSchedule` = Normal 0/12/25/38 s × duration/45; wave-3 non-essentials and any over-cap creature wait in a deferred queue; the optional wave spawns only with room, else is skipped 3 s before the end; 10 s / 5 s warnings; shuttle inbound 8 s before) → open (ambient director resumes, capped) → boarding (E within 2.5 m of the ramp; 1 s; damage / leaving range → open) → boarded (enemies frozen, ambient off, `PlayerVitals.immune`).
- **Contract** (`src/app/Contract.ts`): owns both systems; ticks AFTER gameplay damage resolution with a death check first (defeat beats a same-tick harvest/boarding); E priority pad zone → unlocked terminal → heart / beacon / shuttle; HUD objective (`RECOVER 3 CORES • 0/3` → `FUNGAL HEARTS • n/3` + nearest heart by jumps / tendrils / waves / beacon route / countdown / board), the §2.1 story lines (exact wording), one centre prompt with progress, objective markers, phase requests (`contractPhase` bus event → `extraction` / `escape`).
- **App flow** (`GameApp`): `contractPhase` → transitions; ESCAPE releases the mouse (no pause overlay), runs the 5.4 s real-time cinematic (`RunWorld.startEscape/updateEscape`: shuttle lift-off and climb with thruster trail, camera pulls from a close external shot to the belt vantage, every world pulses in synchrony, strands breathe together and dim at harvested hearts), Skip (button / Space / Enter / Esc / E) after 1 s → VICTORY; DEFEAT after the 1.4 s death beat (suit-power fade overlay, fungal pulse keeps moving on real time). `finishRun` builds `RunResults` once, submits the score (never for test builds or runs touched by scenario hooks), plays the success/failure sting, marks the first run complete on victory. `newBelt()` (fresh random seed, same difficulty → briefing); Retry Same Seed = the existing restart path (new session). `canSimulate` (pure) = active clock rule; the escape and results phases never tick the run. Audio no longer pauses on results/escape (stings), still pauses on hidden tabs.
- **Results** (`RunResults.ts`, `ui/ResultsScreen.ts`): victory/defeat, seed (selectable field + COPY SEED with clipboard → select fallback), difficulty, hearts, active time, worlds visited, crystals mined, M earned/spent, kills by species, damage dealt (player → wildlife, new `Gameplay.damageDealt`) / received, accuracy (dash at 0 shots), upgrades purchased, score (spec formula) with PB / not-saved notes, the last five contracts (victory/defeat tagged); RETRY SAME SEED / NEW BELT / MAIN MENU. Replaces the chunk 05 defeat screen. Title best line: `PERSONAL BEST · <DIFFICULTY> · score · EXTRACTED`.
- **ScoreStore**: `kills` field, `bestVictory` per difficulty, history sorted newest first, legacy `sporefall.scores` (v0 array) migration, unknown future versions ignored.
- **Presentation**: `art/HeartModel.ts` (~6.0k tris + ~0.8k per tendril: eight arching roots with luminous seams, eight ribs, ten floor roots, crown knot, six dark faceted petals with glowing edges around a hot inner bulb, membrane; grey husk cage + shrivelled core), `art/ExtractionModels.ts` (beacon ~4.1k: hazard plinth, armoured radio cabinet, amber console, uplink dish, lattice mast with warm rings + lamp head; shuttle ~3.3k: bevelled hull, nose glazing, high rear engine pods with glowing nozzles, legs, lit door, hazard stripes, separate ramp on a hinge; plain fallback shuttle 0.6k), `fx/ContractView.ts` (hearts under the run root — visible from orbit with a steady halo; breath, heartbeat during waves, tendril sac flashes, shield arcs, membrane bulge + shatter burst, painted arena edge + telegraph pulse, channel fragments streaming into the player, harvest flash + 46 fragments, husk, expanding world pulse from the harvested world then each world by hop; beacon dim/active, 2 s radio burst, warm light pillar, landing zone ring + countdown progress arc, shuttle descent on thrusters, landing dust, ramp lowering), `NetworkVisuals` (`setHarvested` per-edge dimming, `dim`, `sync`), `FxBatch.point` (steady glows), `GroundDecals.arc`. HUD: `ui/ContractHud.ts` (objective block, story banner, wave/holdout status with ring, escape letterbox + SKIP, power-fail fade), contract prompts + progress bar in `TravelHud`, objective markers (`wm-objective`), map beacon status/glow, terminal-locked prompt, no pad beckoning while launch is locked.
- **Audio** (procedural, `Synth.ts`): tendril cut, heart reveal (membrane shatter + reveal chord), heart pulse (harvest lub-dub + shimmer, stinger), harvest channel (rising loop while held), wave start horn, encounter start / abort figures, beacon radio handshake, countdown beeps, shuttle arrival roar + touchdown, ramp hydraulics, shuttle launch, success / failure stings (music bus via new `PlayOptions.music`). Chunk 12 builds the adaptive score.
- **Test hooks**: `approachHeart`, `approachTendril`, `approachExtraction('beacon'|'shuttle')`, `warpTo` (real depart/arrive/activate path), `damageEnemy` (real DamageSystem), `setInvulnerable`, `forceShuttleFallback`; snapshot `contract` (hearts, encounter, extraction, objective, prompt, story, locks), `results` (results, outcome, escapeTime, results-screen text, contract view stats), `ui.contract`, `network.dim/sync`.

### 21.2 Commands run and results (2026-12-13, this branch)
```
npm run typecheck    → exit 0
npm test             → Test Files 37 passed (37), Tests 343 passed (343), ~45 s
npm run build        → exit 0 (single-chunk size warning as before)
npx playwright test contract → 2 passed (~2.7 min), run 3× while iterating on visuals
npm run test:e2e     → 42 passed / 1 failed / 2 skipped twice (each failure fixed, see 21.3); contract spec re-run → 2 passed
```
New unit files: `contract.test.ts` (11: U12 + U13), `results.test.ts` (5: U14), `contractSim.test.ts` (3: M5 gate), `contractHarness.ts`; `stores.test.ts` +3 (U15). `travelHarness.ts` gained `afterGameplay` + difficulty. New e2e: `contract.spec.ts` (E07 + E08, one shared run); `enemies.spec.ts` defeat test extended to E09; `run.spec.ts` checks the nearest-heart guidance line.

### 21.3 Full e2e suite
- Run 1 (`npm run test:e2e`): 42 passed, 1 failed, 2 skipped (QA-only helpers), 14.5 m — E09: the results screen showed an empty panel because the capture release synced the UI before the results existed. Fix: results are built before the mouse is released, and the UI renders the results whenever a new result object is visible.
- Run 2: 42 passed, 1 failed, 2 skipped, 14.4 m — E09 now passes; E08 raced the 10 Hz HUD text at the arming → holdout switch (`TRANSMITTING`). Fix: the test waits for the countdown text.
- `npx playwright test contract` after that fix: 2 passed (~2.7 min). Every other spec passed in both full runs. Suite length ≈ 14.5 min (contract spec ≈ 2.7 min of it; the chunk 09 suite was 13.9 min).

### 21.4 M5 gate evidence
- **Whole successful runs, all heart orders, no softlocks** (`contractSim.test.ts`): a bot drives the real systems with real inputs only — walks onto pads and launches real transfer flights along the shortest route, shoots tendrils and wave creatures with the real weapon (line-of-sight targeting, walks closer to far targets), presses E to begin, clears creatures that would interrupt and holds E to channel, activates the beacon, shoots through the holdout, boards — on seed 7 in all six heart orders (Normal) and seeds 11 (Easy), 23 (Hard), 97 (Normal) in two orders each: every contract reaches `escape`, ordinals 0/1/2 and tiers 1/2/3 in order, enemies ≤ 24 at the end. ~8 s wall time for all 12 contracts.
- **Defeat**: the bot dies mid-encounter → no harvest, no phase request, beacon dormant, systems keep ticking through the death beat. Browser E09: lethal → results → retry resets.
- **Restart / new seed**: E08 NEW BELT → new session in briefing (new seed); E09 RETRY SAME SEED → same seed, everything reset; `results.test.ts` retry isolation.
- **No debug cheats needed for a manual win**: the production code path needs only real inputs (the bot proves the rules are completable without hooks). A human playthrough has not happened yet (owner decision: playtesting at the end).

### 21.5 Screenshots (real Playwright captures from `contract.spec.ts` / `enemies.spec.ts`, inspected)
- `qa/screenshots/m5-heart-shielded.png` — The Graft's heart from 7 m: root cage, translucent membrane over the petal core, luminous seams, shield arcs, `HEART SHIELDED · CUT BOTH SHIELD TENDRILS · 0/2`.
- `m5-heart-exposed.png` — exposed core at the cage with `E — BEGIN EXTRACTION` (heart 1 of 3, launch-lock warning).
- `m5-heart-wave.png` — wave 1/2 in progress, required-only count in the status banner, `E — ABORT HARVEST` prompt.
- `m5-heart-channel.png` — `EXTRACTING CORE 72%` with progress bar, `ALL WAVES CLEARED` ring, fragments streaming from the hot core.
- `m5-global-pulse.png` — belt view right after the first harvest: tier banner `GLOBAL RESPONSE: AWARE` with its cause, story message, the expanding pink pulse reaching the neighbouring worlds, warmer strands.
- `m5-heart-husk.png` — the harvested heart as a dry grey husk (core gone).
- `m5-extraction-holdout.png` — Last Light: `EXTRACTION IN 3s` banner with ring, beacon mast + light pillar, painted landing zone, the shuttle descending on its thrusters.
- `m5-shuttle-ramp.png` — at the lowered ramp: lit door, hazard-edged ramp, `E — BOARD SHUTTLE`, `SHUTTLE DOWN` banner.
- `m5-escape-liftoff.png`, `m5-escape.png` — escape sequence: lift-off, then the whole belt with every world pulsing pink in synchrony, letterbox, `CONTRACT COMPLETE. ORGANISM STATUS: UNKNOWN.`, SKIP.
- `m5-victory-results.png`, `m5-defeat-results.png` — results screens (victory / defeat) with every §10.3 field; `m2-defeat.png` (the old basic defeat screen) was removed.
Iterated on: heart core was a flat magenta ball and the membrane opaque → dark faceted petals with glowing edges over a hot bulb, darker translucent membrane; roots read pure black → lighter plum palette; the cage footing swallowed the camera at the prompt distance → tighter footing; shuttle engine pods blocked the door → moved high on the rear quarters; escape world halos hidden behind the planets → pulled toward the camera; duplicate heart marker under the prompt and pad beckoning during locked encounters removed; harvest pulse made visible (expanding halos hop by hop).

### 21.6 Deviations / decisions
- ABORT HARVEST = E twice within 2.5 s at the heart while waves run (single E arms it; the prompt explains). Once all waves are cleared, E at the heart is the channel; leaving then still requires the harvest (launch stays locked until harvest or abort, per §9.1 "director stays paused until harvest or abort") — the abort window is the wave phase. Recorded so chunk 13 can revisit if playtests want an abort during the channel stage.
- Interaction range for the heart is measured from the root cage surface (2.8 m), since the solid cage keeps the player ≥ 1.85 m from the heart's axis.
- Wave pay-once uses slots per (world, ordinal, wave, species, index): a retry at the SAME world and ordinal pays nothing for already-claimed slots; if another heart is harvested first, a later attempt at this world uses the next ordinal's (different) composition, which pays normally.
- Wave creatures never de-aggro; the stuck watchdog counts time without progress toward the player outside 12 m / LOS 22 m (not only physical stuckness — EnemySystem already relocates physically stuck creatures at 5 s).
- Holdout: all non-essential holdout creatures (not only wave 3's) wait in the deferred queue when the cap is reached; wave 4 waits for room until 3 s before the end, else it is skipped.
- After the timer the ambient director resumes (capped) for the "unlimited time to board" pressure; the scripted schedule never repeats.
- The shuttle hull's collision is added only once landed and the player is outside its footprint (never traps the player).
- The heart's +80 M is credited straight to the ledger at completion (the fragments drawn to the player are presentation), so it cannot be lost.
- Runs touched by any chunk 10 scenario hook are flagged `debugUsed` and never saved (test builds never save anyway).
- Results for a defeat during the escape cannot happen (player immune after boarding).
- Music: only stings and short cues; chunk 12 owns the adaptive music, ducking and mix.

### 21.7 Known issues / limitations
- Heart/beacon/shuttle art, cinematic camera, cue mix and stings are judged from screenshots, code review and tests only — no human playtest yet (owner decision). The channel close-up is busy (cage roots fill the edges of the view at the 2.8 m range); chunk 11 may thin the cage or add a soft camera-side fade.
- The global-pulse screenshot shares the upper centre with the tier banner and the story line (both shown at once after a harvest); chunk 13 may stack them differently.
- Tendrils are not walk-blocking (visual + hit target only); enemies path through them.
- E08 removes wave/holdout creatures through the real DamageSystem (scenario hook) for suite time; E07 kills heart 1's waves with the real fire input, and the headless bot uses real fire for everything.
- Escape camera framing uses the belt-overview vantage; on some seeds the shuttle leaves the frame before the pull-back completes.

## 22. Hand-off notes for chunks 11–13

### 22.1 Chunk 11 (art pass)
- Contract art lives in `art/HeartModel.ts`, `art/ExtractionModels.ts` and `fx/ContractView.ts` (materials are per heart so each breathes on its own; shell / glow / membrane intensities are set per frame in `updateHeart`). Sizes must keep matching `HEART_DIMENSIONS` / `BEACON_DIMENSIONS` in `world/ContractSites.ts` (collision + interaction ranges). The shuttle fallback path (`ContractView.forceShuttleFallback`, `buildFallbackShuttle`) must stay working.
- Hearts are parented to the run root (always rendered, ~7.6k tris each incl. tendrils) for orbit recognisability; if the budget needs it, add a distant LOD in `ContractView.updateHeart` (the halo already carries the silhouette from afar).
- Escape: `RunWorld.startEscape/updateEscape` (camera override, shuttle pose via `ContractView.setShuttlePose`, world halos, `NetworkVisuals.sync`/`dim`). `EXTRACTION.escapeSeconds` = 5.4 s (spec 4–6 s).

### 22.2 Chunk 12 (audio & music)
- Contract cues: `GameAudio.contract(events, contract)` (one switch over `ContractEvent`s) and `GameAudio.sting(victory)`; musical stings use `PlayOptions.music` (music bus). State for adaptive music: `contract.hearts.encounter` (stage / wave / channel), `contract.extraction.status` + `countdown`, `gameplay.hostility.tier`, phases `extraction` / `escape` / `victory` / `defeat`. Duck around the heart pulse already uses `AudioManager.duck`; the harvest channel is the loop `heart-channel`.
- The audio context stays running in escape/results phases (stings) and pauses on hidden tabs; loops are stopped by `RunSession.setSuspended` / `playSting`.

### 22.3 Chunk 13 (HUD / menus / onboarding)
- Contract HUD: `ui/ContractHud.ts` (objective, story, status ring, escape overlay, power-fail), prompts in `TravelHud` (`session.contract.prompt` with `kind` + `progress`), objective markers (`Contract.markers`), results `ui/ResultsScreen.ts`. Story lines are always shown (not gated by the System messages setting) because they carry the objective; revisit with the settings pass.
- Onboarding: the first heart's prompts already explain shield → tendrils → begin → waves → hold E; the map shows `BEACON ACTIVE` with a warm ring.

### 22.4 Tests
- Unit rigs: `tests/unit/contractHarness.ts` (`contractRig(seed, { difficulty, invulnerable })`, `travelTo`, `cutTendrils`, `standAtHeart`, `fightWaves`, `channelHarvest`, `harvestHeart`, `extract`) — the bot plays with real inputs; `contract.test.ts` has a fast `warp` + damage-request helpers.
- E2E: `contract.spec.ts` (one shared Easy run; ~2.7 min). Hooks listed in §21.1.

## 23. M6 art evidence (chunk 11)

### 23.1 What was built
- **Render quality presets** (`src/scene/RenderQuality.ts`, new): `QUALITY_PROFILES` low/medium/high change real settings — pixel-ratio cap (1 / 1.25 / 1.5) × render-scale multiplier (0.72 / 0.9 / 1.0, multiplied with the user's render-scale slider, `effectivePixelRatio`), sun shadows (1024×1 cascade 26 m / 2048×2 cascades 42 m / 2048×2 cascades 52 m PCF5), HDR post through the engine's `CameraFrame` (Medium: bloom 0.022 @ threshold 0.85; High: bloom 0.028 @ 0.8 high-quality + SSAO contact shading; Low: no post, camera's own ACES), FX sprite budget (`FxBatch.budgetScale` 0.4 / 1 / 1). `PostFx` wraps one camera; any CameraFrame failure (no HDR format etc.) falls back to the Low path and is reported (`postFailure`). Wired now: `GameApp.applySettings` (`quality` / `renderScale` changes apply live, mid-run, no rebuild) → `RunWorld.applyQuality` (lighting + post) and `TitleBackdrop.applyQuality`. `GameApp.renderState()` (diagnostics, test snapshot `render`).
- **Lighting** (`art/Lighting.ts`): warm shadow-casting sun key unchanged in direction; the old static opposite fill became a **sky fill** that follows the player — it shines down the local up (tilted away from the sun) and strengthens on the night hemisphere (`night` factor 0–1), so night-side landing circles and heart arenas stay legible; a faint **view fill** (camera-aligned, no specular, 0.10 day → 0.32 night) so faces toward the viewer never go pure black (neighbour worlds seen from their night side, threats in shadow); brighter cool ambient (#46527c). **Contact AO approximation**: terrain vertex colours carry a baked cavity term (height vs four neighbours 1.6 m away: hollows/slope feet darker, crests lighter), plus SSAO on High. Facet normal blend 0.4 → 0.32 (softer, still deliberately faceted).
- **Sky** (`art/Sky.ts`): ~1.9k **round soft stars** (additive radial fans, not squares) with power-law magnitudes, five temperature tints, faint halos on the brighter ones and thin four-point glints only on the brightest few, denser in the galactic band; **nebula wisps** (ridged-noise filaments, violet-pink near the band, teal away) on a 4× finer dome; **distant dust** (90 large, very dim warm/violet glows along the band); **sun** disc with a soft limb, three-layer corona and six faint rays (HDR intensity → bloom). All generated once per run.
- **Fungal heart** (`art/HeartModel.ts`, `fx/ContractView.ts`): six slender roots that bow OUT around the membrane into a crown (they frame the core instead of the eight thick slabs that hid it), six low claws cupping the membrane, a root mound, glowing seams on roots and claws; five magenta petals (#D64A89 → seams #FFB6D7) open onto a layered core (pink bulb around a white-hot nucleus); membrane with a faint cellular lattice; brighter glow levels per state; **one local pink omni light** on the active heart only (spec §12.2 "local point light for heart only if affordable"), breathing/beating with the heart. States read as: shielded = pale lattice membrane + arcs; exposed = membrane gone, hot core; harvesting = beat + fragments; husk = grey (unchanged logic). Dimensions unchanged (`HEART_DIMENSIONS`; collision/sites untouched).
- **Shuttle** (`art/ExtractionModels.ts`): rebuilt as the VANTA "Kestrel" lifter — lofted chamfered octagonal fuselage of alternating alloy plates (dark blue-grey, not white: the sun key had blown the old hull out to a flat box), lighter top plates, dark belly, glazed nose shoulders, dorsal spine with heat-sink fins and sensor mast, armour belts, hazard bands, VANTA chevrons and number plate, red/green navigation lights and amber strobes, rear engine sponsons with intakes and glowing nozzles, belly thrusters, articulated landing legs with hazard-marked pads, recessed lit door. Footprint/hinge/ramp unchanged; fallback hull path untouched.
- **Launch targeting device** (`fx/TransferFx.ts` `deviceModel`): bolted hex plate, armoured base housing with hazard band, status screen facing the pad and vents, collar, U-yoke holding a barrelled emitter head (cyan lens, VANTA ring) tilted to the launch elevation, cable run to the pad.
- **Belt network** (`art/NetworkGeometry.ts`, `art/NetworkVisuals.ts`): each strand bundle gains spore **nodules** along the braid and an additive **sheath** tube (same pulse shader, faded in with view depth via `1/gl_FragCoord.w` so it only shows from afar) — strands now read from the belt overview; tiers still warm the colour and raise brightness/pulse, and the sheath carries that. Still non-colliding, one extra draw per strand.
- **Arc Driver bolts** (`fx/FxSystem.ts`): glow/core widths scale with distance from the camera (≈ constant on-screen thickness beyond ~9 m, capped ×3.2) and are thicker overall, so bolts read at range without bloom (Low).
- **Viewmodel sleeves** (`art/ViewmodelModels.ts`): slate canvas in quilted padding ribs, an orange accent stripe, an armoured forearm plate with a hazard edge and status light (was flat brown).
- **Escape cinematic** (`scene/RunWorld.ts`): the shuttle's course now aims at a point between the final belt vantage and the belt centre (in front of every world from the pull-back camera) instead of a fixed climb; the camera goes close shot → chase behind the climbing craft (the extraction world falls away below, never between camera and shuttle) → belt vantage, with the look target keeping the shuttle weighted in frame; a distance-scaled warm engine glint keeps it readable when small. QA data: the shuttle's projected screen position stays inside the frame at 0.8/1.6/2.4/3.2/4.0/4.8 s (`results.escapeShuttle` in the test snapshot).
- **Title scene** (`scene/TitleBackdrop.ts`, replaces the chunk 01 spheres): a generated dark basalt asteroid (real `TerrainSampler` + cube-sphere mesh with the cavity AO) in the lower-right foreground with nine cyan crystal clusters (`crystalPrism`), thin luminous cyan seams, pink branching fungal filaments with small mushrooms, and a fungal thread rising to a neighbouring world; three neighbouring tiny worlds (Glass Reef / Cinder Bloom / Violet Lung palettes) at different depths; the run sky (stars, wisps, dust) with the warm sun in the upper right; warm key + rim, cool fill, cyan bounce light; Medium/High bloom. Slow camera drift and dolly, a slight sway, filament breathing; reduced motion ≈ static (0.12× time, no pulse). Left third kept dark for the menu (chunk 13's layout). ~48k triangles, ~35 draw calls, built once in ~0.3 s (SwiftShader) and reused across runs.
- **QA tooling**: `tests/e2e/qa-art.spec.ts` (opt-in `QA_ART=1`, groups via `QA_ART_ONLY=title,safehaven,biomes,enemies,weapons,heart,escape`, `QA_QUALITY=low|medium|high`, `QA_OUT=dir`) captures every `m6-*` view and logs draw calls per shot; `contractHarvest(worldId)` scenario hook (real harvest path, no encounter; QA only, flags the run `debugUsed`); snapshot `render` (quality, pixel ratio, post on/failure, FX budget, night factor, shadow settings, draw calls, title build ms/triangles) and `results.escapeShuttle`.

### 23.2 Asset checklist (spec §12.3 rows; §12.2 palette)
Judged from the `m6-*` captures and the existing suite screenshots (SwiftShader, 1280×720, Medium unless noted).

| §12.3 row | State before chunk 11 | Chunk 11 |
|---|---|---|
| Planet terrain | 7 role meshes, faceted strata/flecks/moss per biome, LODs; night sides near-black; flat facet look | Cavity AO baked into vertex colours (hollows darker, crests lighter); facet blend 0.4 → 0.32; sky fill + view fill keep night sides readable. Decision: the faceted look stays — it reads as deliberate low-poly stylisation once AO/strata give it depth (biome tints come from the per-biome strata palettes) |
| Rocks / slabs / arches | 5 silhouettes, layered slabs, arches; read well | Reviewed, unchanged; benefit from the AO/fill pass |
| Crystals (3 tiers × 3) + shards | Tapered prisms, glowing cores and damage cracks | Reviewed, unchanged models; emissive cores now bloom (restrained, Medium/High) |
| Fungi (caps, shelves, sprouts, springcap) | Three cap families, gills, stems; read well | Reviewed, unchanged |
| Mycelium (roots, veins, tendrils, threads) | Interplanetary strands 0.06–0.15 m: sub-pixel from the belt overview; tiers read mostly as colour | Strand nodules + distance-faded additive sheath; tiers brighten sheath + pulse as well as warming colour |
| Heart | Thick dark cage slabs hid a dark core; membrane hard to read | Rebuilt: framing roots, open petals onto a layered luminous core, cellular membrane, local heart light; four states distinct (see §23.4) |
| Wildlife (5) | Articulated procedural models, eyes/weakspots, telegraphs | Reviewed at close range and at ~14 m (silhouettes read); unchanged models; telegraph readability amid particles checked in `m4-mixed-telegraphs.png` |
| Weapons (3) + mining emitter | Detailed viewmodels, moving reload parts | Unchanged models; Arc bolts thicker and distance-scaled; scatter/carbine tracers unchanged |
| Player viewmodel | Gloves + flat brown sleeves | Padded slate sleeves with accent stripe and armoured forearm plate |
| Industry (station, beacon, shuttle/ramp, targeting device, VANTA decal) | Station/beacon good; shuttle a white box; device a thin pole | Shuttle rebuilt (lofted plated hull, lights, sponsons, legs); targeting device rebuilt; station/beacon reviewed, unchanged; VANTA chevrons on shuttle/device |
| FX | Pooled batches, layered | Unchanged systems; quality-preset sprite budget; bloom on additive FX at Medium/High |
| UI icons / wordmark | — | Chunk 13 |
| Sky | Square star sprites, sun disc + corona, nebula gradient | Round soft stars with magnitudes/tints/glints, nebula wisps, distant dust, sun limb/corona/rays |
| Title backdrop (§11.2) | Temporary spheres (chunk 01) | Replaced: generated asteroid with crystal seams, fungal filaments and thread, three neighbour worlds, sun, slow drift |

### 23.3 Performance (§14.6) — measured, with limits
Headless Chromium + SwiftShader (software GL) at 1280×720; frame rates there say nothing about a real GPU, so only counts are reported. Draw calls from `app.stats.drawCalls.total` (includes shadow passes and post passes), logged per capture by `qa-art.spec.ts`:

| View | Low | Medium (default) | High |
|---|---|---|---|
| Safehaven first view (4 neighbours + strands + props) | 179 | 234 | 335 |
| Sky-up view | 167 | 220 | 308 |
| Belt overview (all 7 worlds) | 87 | 104 | 178 |
| Glass Reef with 3 weapons + a Bulwark | — | 231–247 | — |
| Title backdrop | — | 35 | — |

- Medium stays under the 250 draw-call aim in the busiest captured gameplay views; High is over it because SSAO adds a depth prepass (High is the opt-in "good GPU" preset; drop SSAO first if real hardware disagrees). Low drops shadows to one 1024 cascade and has no post.
- Triangles (model counts, not a GPU counter — the engine's primitive counter reads 0 in this build): heart 7.0k + ~0.8k per tendril (§12.3 asks 4–8k), shuttle hull+ramp 6.3k (was 3.3k), beacon 4.1k (unchanged), title scene ≈ 48k total, sky dome 18k (geodesic f = 30) + stars/dust/sun ≈ 10k (estimated from counts: ~1.3k stars × 6 tris), four draws, strands +~6% (sheath + nodules).
- Load: the title backdrop builds in ~0.3 s in SwiftShader (`render.titleBuildMs`), once per page; no per-frame texture or geometry generation was added (sky, title, heart, shuttle, device, strands all built once). The belt-ready / time-to-play e2e assertions still pass (see 23.5).
- Not measured: real-GPU fps/frame time, memory. No device available; chunk 14 must measure on hardware.

### 23.4 Screenshots (real Playwright captures, inspected; `qa/screenshots/`)
- Before/after sheets (JPEG): `m6-compare-title-sky-belt.jpg`, `m6-compare-biomes.jpg`, `m6-compare-heart.jpg`, `m6-compare-extraction.jpg`, `m6-compare-enemies-weapons.jpg` (before = chunk 10 code, same seeds/framing).
- After, from `qa-art.spec.ts`: `m6-title`, `m6-safehaven-fp`, `m6-sky`, `m6-launch-pad`, `m6-belt-overview`, `m6-biome-{A,B,C,D,G,X}` (first person on every non-Safehaven world, incl. night sides), `m6-world-{B,D}` (orbit), `m6-enemy-{skitter,sporeling,leaper,bulwark,nodekeeper}` + `m6-enemy-skitter-far`/`-nodekeeper-far` (~14 m silhouettes), `m6-fp-carbine`, `m6-fire-{carbine,scatter,arc}`, `m6-mining`, heart `m6-heart-{shielded,shielded-fp,exposed,exposed-fp,channel,husk}`, `m6-beacon`, `m6-shuttle-{a,b,c,ramp}`, `m6-escape-{1.6,2.4,4.0,4.8}`.
- Existing filenames (m0–m5) were all regenerated by the final full e2e run with the new art.
- Iterated on: square stars → round, then too many glints → fewer; title asteroid on its night side with thick neon lines → side-lit warm flank, thinner seams/filaments, thread re-rooted; heart light washed the arena magenta → lower intensity/range; escape shuttle hidden behind the extraction world twice (course, then camera path) → aimed course + chase stage; view fill flattened day-side terrain → scaled by the night factor; strand sheath heavy up close → depth fade; weapon QA framing (targets beyond the tiny-planet horizon) fixed.

### 23.5 Commands run and results (2026-12-13, this branch)
```
npm run typecheck   → exit 0
npm test            → Test Files 37 passed (37), Tests 343 passed (343)
npm run build       → exit 0 (single-chunk size warning as before)
npm run test:e2e    → 43 passed, 9 skipped (2 QA-station + 7 qa-art, opt-in), 22.2 min
QA_ART=1 npx playwright test qa-art (all groups)        → 6 passed (6.7 min); QA_QUALITY=low/high runs of the Safehaven group passed
```
- Suite time rose from ~14.5 min (chunk 10) to 22.2 min: SwiftShader renders the HDR CameraFrame (bloom) on the default Medium preset in every spec. Not addressed by lowering test quality (that would stop testing the real default path); chunk 14 may run most specs with `quality: 'low'` in stored settings and keep one Medium/High smoke if suite time matters.

### 23.6 Deviations / decisions
- Faceted terrain kept as the stylisation (softened, with cavity AO), not replaced by smooth shading.
- The view fill and the night-boosted sky fill are deliberate legibility cheats (§12.2 "legible on dark monitors"); they are not physically motivated. The title key light also comes from further right than the visible sun disc, so the asteroid has a lit warm flank.
- One local omni light exists (the active heart); no other dynamic point lights were added. The title scene has one cyan bounce omni.
- High uses SSAO (depth prepass) and exceeds 250 draw calls in busy views; Medium is the default and the budget preset.
- "Low simplified blob shadows" (§14.6): Low keeps real shadows but one 1024 cascade over 26 m instead of blob shadows (cheaper to keep one path; no blob decals added).
- Escape: the shuttle now flies toward the camera side of the belt (between vantage and centroid), not "away" — readable departure was preferred over literal direction.
- The membrane/heart light tint makes the heart arena floor pinker; intended (landmark), kept at a modest intensity/range (6.5 m).
- Bloom thresholds are scene-referred; on real HDR-capable GPUs the look may need a small retune (judged only in SwiftShader).

### 23.7 Known issues / limitations
- Visuals were judged from headless SwiftShader screenshots only (no real GPU, no human playtest — owner decision). Bloom, SSAO and shadow quality on real hardware are unverified.
- Enemy, rock, crystal and fungus models were reviewed but not remodelled; material variation there is still vertex-colour only.
- The shuttle's rear engine pods dominate the ramp close-up a little.
- The escape shuttle becomes a small glint by the end of the pull-back (it stays in frame; it is intentionally small against the whole belt).
- The engine's primitive counter is 0 in this build, so triangle numbers are model counts, not per-frame GPU counts.

## 24. Hand-off notes for chunks 12–14

### 24.1 Chunk 13 (settings UI) — quality preset API
- Setting `Settings.quality` (`'low' | 'medium' | 'high'`) and `renderScale` through `SettingsStore` is all the UI needs: `GameApp.applySettings` applies them live (pixel ratio, shadows, bloom/SSAO, FX budget) to the run and the title, mid-run, without rebuilding the world.
- What each preset does: `QUALITY_PROFILES` in `src/scene/RenderQuality.ts` (render scale multiplier, pixel-ratio cap, shadow resolution/cascades/distance/filter, post on/off, bloom intensity/threshold, SSAO, FX budget). The effective pixel ratio is `effectivePixelRatio(level, userScale, devicePixelRatio)`; show that, not the raw slider, if you display a resolution.
- `GameApp.renderState()` reports what is in effect (`post`, `postFailure` when the HDR path is unavailable — show "Bloom unavailable on this device" rather than a dead toggle).
- `QUALITY_PIXEL_RATIO_CAP` in `SettingsStore` is now unused by the app (kept for compatibility); `RenderQuality` is the source of truth.
- Title layout: the backdrop keeps the left third dark for the wordmark/menu; the camera frames the asteroid lower right and the sun upper right.
- Reduced motion: the title backdrop reads `reducedMotion` (≈ static); the heart breath/beat, network and escape already honour it.

### 24.2 Chunk 12 (audio)
- No audio changes. The title scene has no sound hooks; the heart light/beat (`ContractView.updateHeart`) and escape timeline (`RunWorld.updateEscape`, 5.4 s: lift-off 0–0.9 s, chase 0.8–2 s, pull-back 1.9–4.9 s) are the visual beats to sync music/stings to.

### 24.3 Chunk 14 (QA / perf)
- `QA_ART=1 npx playwright test qa-art` (after `npm run build:test`) regenerates every `m6-*` view; `QA_QUALITY=low|high` for preset comparisons; per-shot draw calls are printed. Measure fps/frame ms on real hardware with F3 diagnostics (now shows quality / post / FX budget).

## 25. M6 audio evidence (chunk 12)

### 25.1 What was built
- **Score** (`src/audio/Music.ts`, `MusicDsp.ts`): an original procedural score, rendered offline in pure JS (stereo, 32 kHz): 96 BPM, D minor, an 8-bar / 20 s loop over i – VI – iv – V (Dm9 ×2 | B♭maj9 ×2 | Gm9 ×2 | Asus4 | A). Five sample-locked stems: `explore` (detuned 3-saw pad chords with a looped filter LFO, sub roots, breathing suit-noise wash, reverb), `motif` (the SPOREFALL leitmotif on an FM glass bell with octave doubling, ping-pong echo, reverb), `tension` (plucked saw/square bass ostinato in 8ths, ghosted hats, low toms, reverse swells into bars 4/8), `battle` (lub-dub heartbeat kick, claps, pumping 16th bass side-chained to the kick, chord stabs, metallic ticks), `critical` (16th arpeggio with a triangle filter sweep, string tremolo, tom fills, downbeat crash). Eight bar-line ornaments (bell phrases, two per chord) and success / failure stings in the same palette. Note releases, echoes and the reverb are computed in the loop domain / folded over the start, so stems loop without a seam; each stem is normalised to a fixed RMS target so the layer balance is set at render time.
- **MusicDirector** (`MusicDirector.ts`, pure): inputs = phase, alarm band, global tier, heart encounter stage, extraction status + countdown, flight, creatures engaging within 25 m, death. States: title, briefing, explore, transit, alert, agitated, hostile, heart, channel, holdout, countdown (≤ 15 s), shuttle, escape, results → afterglow (7 s after the sting), death. Each layer slews linearly to its target (full swing 1.6 s; 0.9 s for death/escape/results), mapped through an equal-power curve; intensity rises at once, falls only after 6 s at the lower band. Tier colours calm states (tension undercurrent from tier 1, the extraction build at critical tier). Stems never restart: they start once (sample-locked via start offsets) and run for the life of the page.
- **Mixer** (`AudioManager.ts`): graph SFX → sfx bus; ambience beds → ambience bus → sfx; stems → stem gains → menu attenuation → music duck → music bus; sfx + music → global duck (tier "audio drop") → master → compressor/limiter (−4 dB, 16:1, 2 ms) → soft-clip safety WaveShaper (identity below ±0.9) → destination. Voice cap 28 with priority stealing (attacks/UI/rewards 3 > player/creature actions 2 > impacts/steps 1 > ambience 0); ambience beds (≤ 3) cross-fade outside the cap. Per-reach panner models (`Spatial.ts`): `near` (ref 2.5 m, rolloff 1.1), `far` for telegraphs/attacks/spawns/landmarks (ref 5 m, rolloff 0.65), `ambient` chirps. Listener = camera (position, forward, radial up). Music-only duck for important cues (heart pulse, encounter/wave/holdout starts, Nodekeeper tells, countdown warnings, shuttle, launch) — not for ordinary combat.
- **Rendering off the main thread** (`AudioJobs.ts`, `AudioRender.ts`, `audioRender.worker.ts`, `AudioRenderer.ts`): after the first trusted gesture the 277 render jobs (every SFX variation, stems, ornaments, stings) are dealt to 1–2 module workers (UI cues first, then the title stems, core gameplay cues, the rest); results arrive as transferable buffers and are only copied into AudioBuffers on the main thread. A cue not ready yet is skipped silently; loops follow state (mining / flight / channel start as soon as their buffer exists). Fallback without workers: the same jobs in ~6 ms main-thread slices (lazy chunk). Synthesis code lives in `SoundRecipes.ts` (worker / fallback chunk), metadata in `SoundBank.ts` (main bundle).
- **New cues** (`SynthWorld.ts`): footsteps for four surface families × 5 variations (basalt rock: S/X; glass/crystal: G and any deposit; cinder gravel: C; fungal flesh: A/B/D), jump push-off, dash thrust, soft / heavy landing (by impact speed), space drone, distant sun hum, five biome beds (calm, glass reef, cinder vents, organic heart worlds, Last Light outpost), alien chirps (spatial, every 7–17 s, biome-pitched, silent during encounters/holdout), spore pass-by whoosh (positional, played at a dodged projectile's closest approach within 4.5 m), UI click / back, objective complete.
- **Existing cues improved** (`Synth.ts`): DC-blocking high-pass in `finish()` (DC was up to 4.8e-3), loop-aware seams (no end fade on loops, mean removal), more variations (hit tick/crit/armour/kill confirm, HP damage, shield hit, steps, pickups ×3 timbres, impacts, bite/hit cues), brighter multi-partial hit tick, Nodekeeper spawn gets a luminous crown shimmer (was too close to the Bulwark's), stings replaced by the score's own.
- **Game wiring**: `GameApp` — hidden tab → context suspended; menus over a run → gameplay audio stopped, music attenuated (pause 0.4, upgrades 0.6), UI cues still audible; the director is fed every frame; title/briefing/escape/results ambience. `RunSession.musicInputs()`, movement + ambience feeds. `UIManager` — click/back on every action button, focus tick on keyboard navigation, purchase/denied/tab cues marked `ui`. `GameAudio` — objective complete on wave cleared / channel ready / beacon, countdown ticks at 4–1 s, music ducks listed above. F3 diagnostics show audio state, music state, stems, voices, loops, beds, render progress, limiter reduction. Test hook `audioPanProbe()` renders through a real PannerNode (OfflineAudioContext) in the camera frame.

### 25.2 Spec §13 checklist (cue → exists → quality notes → what changed in chunk 12)

| Group | Cue | Exists | Quality notes (measured) | Chunk 12 change |
|---|---|---|---|---|
| Ambience | deep space drone | yes | beating 37/55/73 Hz partials + breathing rumble, seamless 12 s (seam step 0.59× typical) | **new** |
| | fungal breathing / creaks | yes | 5 biome beds, breathing noise bands + creak grain trains / tinkles / vent hiss + embers / organic throb / outpost hum; seams ≤ 0.26×, level jump ≤ 2.6 dB; beds distinct (min feature distance 1.6) | **new** |
| | occasional alien chirps | yes | 5 variations, FM trills + terrain echo, spatial 12–24 m, biome pitch | **new** |
| | distant sun hum | yes | chorused D/A partials + solar-wind hiss | **new** |
| Music | title motif | yes | `explore` + `motif` stems; 8-bar leitmotif | **new** |
| | exploration bed | yes | `explore` (+ ornaments) | **new** |
| | threat layer | yes | `tension` from alert band / engagement / tier ≥ 1 undercurrent | **new** |
| | heart battle pulse | yes | `battle` (lub-dub kick) in agitated+/heart states | **new** |
| | critical extraction build | yes | `critical` in channel/holdout/countdown/shuttle + tier-3 undercurrent | **new** |
| | success / failure stings | yes | rendered with the score's instruments; success brighter than failure (centroid) | replaced Synth stings |
| Movement | footsteps by rock type | yes | 4 families × 5 variations; step every 1.6 m walked (head-bob stride); deposits sound glassy | **new** |
| | jump / dash thrust | yes | jump push + servo chirp + air puff; dash ignition + sweep + rumble | **new** |
| | launch swell / flight rush | yes | (chunk 07) rush loop now state-driven | music duck on launch |
| | landing impact | yes | soft (≥ 3 m/s) / heavy (≥ 9 m/s) on-planet landings + chunk 07 arrival impact | **new** (on-foot landings) |
| Weapons | carbine shot + mech clack, scatter boom, arc crackle, empty click, reload phases, swap | yes | 3–4 shot variations; dry click now 3 | DC fix, dry-click variations |
| Mining | loop with attack/release, surface sparks, crystal fracture, final chime | yes | loop seam 0.02×, level jump 1.5 dB | loop seam fix (no end fade) |
| Combat | normal hit, crit, armour deflect, kill | yes | 3 variations each (were 1–2); masking margin over combat music ≥ 6.3 dB | hit tick brightened + louder; variations |
| | shield hit / break / regen, HP damage, heal | yes | HP damage gets a suit-plate crack (reads on small speakers) | variations |
| | hazard warn | yes | hazard form / tick (chunk 09) | — |
| Enemies | spawn / move / telegraph / attack / damage / death for each species (+ positional projectile cues) | yes | all 5 species × all roles; min within-role feature distance 0.79 (hit), telegraphs ≥ 10.4 dB over combat music at their real distances | elite spawn signature; more variations; `far` reach for telegraphs/attacks/spawns; Nodekeeper tells duck the music; **new** spore pass-by whoosh (launch hiss and impacts were already positional) |
| Rewards/UI | pickup pitch variation (ascending motif) | yes | 8-note motif (A-minor pentatonic = in key with the D-minor score), 3 timbres each | timbre variations |
| | upgrade purchase / unaffordable | yes | play in the upgrade menu (UI cues bypass the pause) | `ui` routing |
| | focus / click | yes | click / back on every action button, focus tick on keyboard navigation | **new** click/back |
| | objective complete | yes | rising A–D–E–A chime | **new** |
| Hearts/escape | shield break, heart reveal / pulse | yes | reveal on shield break, pulse on harvest (music ducked 75 % around it) | music duck |
| | network wake bass hit | yes | global drop + stinger (chunk 09) | — |
| | beacon start, countdown warning, shuttle arrival, launch | yes | + per-second ticks for the last 4 s of the holdout | ducks, ticks |

### 25.3 Objective analysis (no human has listened — owner decision)
All numbers from the offline harness (`tests/unit/audioHarness.ts`; same recipes, layer curve, distance model and default bus gains master 80 / music 70 / SFX 85 as the game).
- **SFX bank**: 126 cues, 265 buffers; every variation finite, peak ≤ 0.974 (soft-clipped by design), |DC| ≤ 6e-4, RMS > −40 dBFS, one-shots end at silence, 0.03–6 s long; 9 loops with seam step ≤ 0.59× the typical sample step and level jump ≤ 2.6 dB.
- **Stems** (RMS / peak dBFS / seam step): explore −21.0 / −8.6 / 0.30; motif −24.0 / −8.8 / 0.03; tension −22.5 / −8.2 / 0.06; battle −21.0 / −9.0 / 0.08; critical −24.5 / −7.7 / 0.15. Seams also checked against the level change at ordinary bar lines (beds/percussion).
- **State mixes** (pre-bus RMS / peak, then heard RMS at default sliders): title −19.4 / −5.6 → −27.5; explore −21.0 / −8.6 → −29.1; alert −19.7 / −6.2; agitated −18.3 / −4.7; hostile −17.0 / −3.2 → −25.1; heart −16.9 / −3.2; channel −18.1 / −3.8; holdout −16.3 / −1.7 → −24.4 (loudest); countdown −16.9 / −2.1; shuttle −17.4 / −2.5; escape −19.2 / −5.4; afterglow −24.0 / −10.6. Every state stays below clipping even with all sliders at 100; loudness rises monotonically explore → alert → agitated → hostile.
- **Masking margins** (cue's main octave band over the music in hostile / heart / holdout / countdown, worst case, at the distance the cue happens): skitter tell (3 m) 23.7 dB, sporeling tell (10 m) 10.4, leaper tell (8 m) 17.1, bulwark tell (8 m) 11.1, Nodekeeper wave / fan / root tells (10 m) 10.5 / 20.5 / 13.7, skitter bite (2 m) 8.2, spit 18.8, leaper landing 12.2, bulwark impact 9.9, Nodekeeper wave 14.4; hit tick 6.3, crit 16.8, kill 10.4, armour 18.8, HP damage 13.7, shield hit 6.2, shield break 25.7, countdown 19.2, pickup 14.3, objective 17.4. Footsteps under the exploration bed: rock 5.7, fungal 17, glass/cinder > 40. (Before tuning: hit tick 0.4 dB and skitter bite 3.2 dB in the holdout → hit tick redesigned and raised, bite raised, the critical stem's arpeggio filter lowered and the stem 1.5 dB quieter.)
- **Distinctness** (feature distance = log-centroid + band balance + flatness + attack + length + onset rate; minimum within each role): spawn 1.38, move 1.26, telegraph 1.11, attack 2.17, hit 0.79, death 1.04, footsteps 2.41, weapons 1.51, beds 1.64 (test threshold 0.6). Before: Bulwark vs Nodekeeper spawn 0.48, rock vs cinder steps 0.31 → both redesigned.
- **Main-thread cost**: e2e (headless Chromium, SwiftShader): 277 jobs, ~6.4 s of worker CPU across two workers, everything ready ~4.5 s after the Start click, the title stems within ~1.5 s; the longest main-thread ingest (copying one stem into an AudioBuffer) 4.8–8.3 ms (asserted < 30 ms). Before this chunk the bank rendered synchronously on the first gesture (~1.25 s in node at 48 kHz).
- **Panning on a curved world**: unit — the Web Audio equal-power algorithm on camera frames all over the sphere (incl. up = −Y): right/left/front/behind exact; a global-Y listener would pan the wrong way on the far side (the test shows the bug it prevents). E2E — a real PannerNode in an OfflineAudioContext with the camera frame (camera up 0.46, 0.88, −0.12): right L/R 0.000 / 0.278, left 0.278 / 0.000, front equal.
- **Memory** (AudioBuffers, float32): SFX + ambience ≈ 37 MB at a 48 kHz context (beds at 24 kHz), stems 25.6 MB, ornaments ≈ 5 MB, stings ≈ 3.4 MB → ≈ 71 MB.

### 25.4 `qa/audio/` previews (7.72 MB, index in `qa/audio/README.md`)
`AUDIO_PREVIEW=1 npx vitest run tests/unit/audioPreview.test.ts` regenerates them (mono 20 kHz 16-bit, peak-normalised per file; the game renders at the device rate / 32 kHz stereo). `music-title.wav` (title loop), `music-tour.wav` (60 s, the real MusicDirector driving explore → alert → agitated → hostile → heart → channel → holdout → countdown → escape), `music-stings-ornaments.wav`, `mix-hostile-combat.wav` (hostile music + a scripted skirmish at default volumes and real distances), `sfx-weapons-mining.wav`, `sfx-creatures.wav`, `sfx-player-ui.wav`, `sfx-hearts-escape.wav`, `ambience-beds.wav`. A spectrogram of the tour was inspected (pads alone, then percussion layers entering, reverse swells every 4 bars, motif bells in the escape) — structure as intended; listening is still owed.

### 25.5 Commands run and results (2026-12-13, this branch)
```
npm run typecheck   → exit 0
npm test            → Test Files 39 passed | 1 skipped (40), Tests 371 passed | 1 skipped (372)   (skipped = opt-in WAV exporter)
npm run build       → exit 0; main chunk 2,918.66 kB (gzip 796.91) vs 2,915.60 kB (gzip 792.31) on chunk 11 = +3.1 kB (+4.6 kB gzip);
                      new lazy chunks: audioRender.worker 60.81 kB (fetched after the first gesture), AudioRender 39.61 kB (only if workers fail)
npm run test:e2e    → 43 passed, 9 skipped (2 QA-station + 7 qa-art, opt-in), 18.7 min (on b366e3c)
npx playwright test enemies hostility → 6 passed (re-run on the final commit dd43ba8, after the spore pass-by cue)
AUDIO_PREVIEW=1 npx vitest run tests/unit/audioPreview.test.ts → qa/audio, 7.72 MB
```
- E2E audio evidence: E03 — 277 render jobs, worker ≈ 6.4 s CPU, all ready ≈ 4.5 s after the Start click, max main-thread ingest 4.8 ms; ambience = drone + sun + biome bed; pan probe right 0.000 / 0.278, left 0.278 / 0.000, front equal. Pause: beds stopped, music menu level < 1, back to 1 on resume, still one context. Hostility: alarm 60 + engaged pack → `agitated`/`hostile`. Contract: `heart` during waves, `channel`, `holdout`/`countdown`, `escape`, `results` with the success sting played and no loops.

### 25.6 Deviations / decisions
- Music is layered (vertical re-orchestration of five synchronized stems) rather than separately composed cues per state; transitions are gain cross-fades, never restarts. The title uses the same timeline (explore + motif).
- Pause = attenuate (music 0.4 in the pause menu, 0.6 in upgrades) with gameplay SFX stopped and UI cues audible; hidden tab = suspend. Previously every pause suspended the context, so menu clicks were silent.
- Audio buffers render in Web Workers after the first gesture; there is a ~1–4 s window after the first click where some cues are not ready (they are skipped, never queued late). Title music fades in when its stems arrive.
- Ambience beds and music stems are outside the 28-voice SFX cap (fixed, bounded sets: ≤ 3 beds, 5 stems, occasional ornament/sting).
- The heart's own pulse is a visual beat + the organic bed's distant throb on heart worlds; no separate positional heart loop was added (the harvest pulse and reveal are the musical events).
- Previews are reduced (mono, 20 kHz) to keep the repository small (< 8 MB).
- Hearing-related claims are measurements only: no one has listened (owner decision).

### 25.7 Known issues / limitations
- Nobody has listened to any of it (owner decision): musicality, timbre and mix are verified only by the measurements above, waveform/spectrogram inspection and code review. Expect a tuning pass after the first listen (most likely: stem balance in `STEM_RMS_DB`, footstep and chirp levels, the hit tick).
- The 20 s loop repeats; variety comes from the layer changes and random ornaments only. A second explore variation (B section) would be the next step if it feels repetitive.
- ≈ 71 MB of AudioBuffers (see 25.3); fine on desktop, untested on low-memory machines.
- During the first ~1–4 s after the first gesture some cues are still rendering and are skipped (worst case a click or the first footsteps are silent).
- WebAudio panning is equal-power stereo (no HRTF, no occlusion through the planet): a creature on the far side of a tiny planet is attenuated by straight-line distance only.
- Suite time went from 22.2 to 18.7 min in this environment (machine variance; nothing audio-related was made slower in e2e beyond ~1 s of extra polling).

## 26. Hand-off notes for chunks 13–14 (audio)

### 26.1 Chunk 13 (settings / HUD / accessibility)
- **Settings API**: `Settings.masterVolume / musicVolume / sfxVolume` (0–100) already drive `AudioManager.setVolumes` live through `GameApp.applySettings` (perceptual curve `volumeCurve`, 0 = silent; `AudioManager.busGains` reports the node gains). A settings screen only has to write the store. Music and SFX are separate buses; ambience follows SFX.
- **UI cues**: `audio.play('uiClick' | 'uiBack' | 'uiFocus' | 'objectiveComplete', { ui: true })` — `ui: true` is required for anything that must sound while a menu pauses the run. `UIManager.onClick` already clicks every `data-action` button (except `upg-*`, which have purchase cues); keyboard focus moves tick (Tab/arrows within 400 ms). New screens get this for free if they use `data-action` buttons inside the UI root.
- **Accessibility / muted play**: every audio cue has a visual pair — telegraphs (painted/animated + glint), hits (hit markers, damage numbers), shield/HP (HUD + vignette), pickups (popups), alarm band (HUD meter + label), tier (banner + network pulse), waves/countdown (HUD text + ring), objective complete (objective line), first contact (threat marker). The game is fully playable with all sliders at 0 or before any gesture. A "mono audio" or "reduce music in combat" option would be easy (`AudioManager.director` targets / a master `ChannelMerger`), not required by the spec.
- No sound plays before the first trusted pointerdown/keydown; the first click on the title both unlocks and starts rendering (title music fades in ~1.5 s later).

### 26.2 Chunk 14 (QA / perf / packaging)
- Listen to `qa/audio/*.wav` and in-game (F3 shows music state, voices, beds, render %, limiter reduction). Tunables: `STEM_RMS_DB` (layer balance), `STATE_TARGETS` (per-state layers), `CROSSFADE_SECONDS` / `FALL_HOLD_SECONDS`, `SOUND_DEFS` volumes / reach, `REACH` distance models, `MENU_MUSIC_LEVEL`.
- Re-run `npx vitest run tests/unit/audio.test.ts tests/unit/music.test.ts` after any retune — the masking/clipping/seam/distinctness thresholds are the regression net.
- Packaging: the build now emits `assets/audioRender.worker-*.js` and `assets/AudioRender-*.js`; the ZIP must include all of `dist/assets` (it already zips the whole folder). The worker is loaded relative to the module (`new URL(..., import.meta.url)`), so it works under a nested path / iframe like the rest.
- Memory ≈ 71 MB of AudioBuffers; if a target machine struggles, render SFX at 32 kHz (`soundRate`) and/or stems at 24 kHz (`MUSIC_SR`).
- E12 (10 restarts + ghost sounds): `snapshot().audio` exposes voices / loops / ambience / music; after a restart expect `loops 0`, only the new run's beds, `contextsCreated 1`, `music.stems 5`.

## 27. M6 UI evidence (chunk 13)

### 27.1 What was built
- **HUD layout** (`ui/UIManager.ts`, `ui/styles.css`): fixed-width corner columns (top-left world / clock / alarm; top-right heart pips + objective + guidance, GLOBAL RESPONSE, seed; bottom-left shield / health / dash; bottom-right currency / weapon), a top-centre column laid out *between* the corner columns (encounter / extraction status + notification queue) and a below-crosshair column (target bar → action prompt → hint). Every text block is in a flow container, so blocks stack instead of overlapping. Safe margins `clamp(16px, 1.25vw, 28px)` (24 px at 1080p), clamped type, `vp-short` / `vp-narrow` density classes for small desktops.
- **Notification queue** (`ui/Notifications.ts`): story lines, the global-response banner, travel warnings / arrivals, nearest-heart guidance and tutorial notes share one priority queue — objective 100 > warning 90 > story 80 > tier 70 > info 40 > guidance 30 > tutorial 20 — max two visible, same key refreshes, queued/pre-empted items expire after a per-kind wait (no stale "ARRIVED" later). Tier banner + story after a harvest now stack (defect fixed).
- **System messages setting** works: off hides story / tier explanation / arrival lines; the objective block, GLOBAL RESPONSE line and warnings always show (`NoticeQueue.allowed`).
- **Target bar**: name on one line (ellipsis) + separate `ELITE` tag + HP value; bar; one sub-line (armour / effect) — long names never wrap into the bar (defect fixed). Results panel has inner padding (defect fixed). Top-right guidance no longer collides with GLOBAL RESPONSE (flex column + the centre column is bounded by the side columns; defect fixed).
- **Icons** (`ui/icons.ts` `hudIcon`, `sporeGlyph`): original 24×24 line glyphs — heart (outline = intact, filled = harvested), shield, health, map, dash, alarm, beacon, terminal, mycelite, reload, mouse, keyboard — plus the wordmark glyph. No emoji or text-symbol glyphs remain in the HUD.
- **Readouts**: shield `REGEN` / `DOWN` tags + striped regen fill, health `LOW` tag + red, dash text + cooldown bar, `RELOADING` label + bar, crosshair states unchanged (spread gap, mining dot, interact bracket, reload dim).
- **Settings** (`ui/SettingsScreen.ts`): AUDIO (master / music / SFX, mute), CONTROLS (sensitivity 0.2–3×, invert Y, hold/toggle sprint, key bindings), DISPLAY (quality Low/Medium/High with description, live readout of pixel ratio + bloom availability, FOV 50–85, render scale 0.6–1.0, damage numbers, camera shake, head bob, optional fullscreen with reliable exit), ACCESSIBILITY (reduced motion, high contrast, tutorial hints, subtitles/system messages, reset tutorial). Tabs are real `role=tab` buttons with arrow-key navigation; Reset defaults; everything persisted in `sporefall.settings.v1` and validated.
- **Key remapping** (`app/InputState.ts`): `REMAPPABLE_ACTIONS` (move ×4, jump, sprint, dash, reload, interact, fire, mine), one primary code each; keys or mouse buttons; Esc cancels; Esc/Tab/Enter/1–3/wheel/Meta reserved; taking another action's key swaps them (status line explains), left/right modifiers count as one key; stored maps are sanitised (bad code → default for that action, duplicates → full default map). `buildBindings` feeds the live `InputState`; hints, prompts, How to Play and the pause guide all read the live bindings.
- **High contrast**: CSS theme (solid HUD backings, white borders, yellow world markers with outlines, patterned alarm segments, thicker focus ring) and the 3D ground telegraphs switch to warning yellow (`GroundDecals.contrast`, threat) / near-white magenta (objective rings) through `RunWorld.setFx`.
- **Onboarding director** (`ui/Tutorial.ts`): move/look hint until both are detected or 8 s → small reminder until they are; HOLD RMB — EXTRACT; loot-magnet note after the first depletion; LMB — FIRE on first contact; R — RELOAD only when needed (always when empty); upgrade note + terminal marker once something is affordable (until the menu is opened); springcap prompt/marker, first two flights' steering line and post-landing nearest-heart guidance (TravelHud) gated by the same toggle. Learned beats persist in `sporefall.tutorial.v1` (`move`, `extract`, `magnet`, `fire`, `reload`, `terminal`, `flight`); Settings → Reset tutorial replays them. Objective / extraction prompts and status override hints.
- **Spawn framing** (`world/Placement.ts`, `config/world.ts` `BELT.onboarding`): on the start world only, the safe-arrival circle is 3.2 m (the start spawn is never a flight landing), the first standard deposit sits 4.6–5.4 m ahead ~10° off the crosshair, and the terminal is placed 41–49° off the view (edge of a 16:9 frame). Other worlds' layouts are unchanged (the extra RNG draw only happens on the start world). All belt / planet validation tests pass unchanged.
- **Front-end**: loading shows the real stage list (done / active), error screen with recovery steps + Retry; title left panel (kicker, glyph + wordmark, subtitle, menu, discreet personal best, storage warning, requirements, build); New Contract with difficulty cards and a seed field + RANDOM button and a note that explains blank = curated first belt (first run) / random (after); How to Play = the contract in six illustrated steps + live controls table; Credits from `config/credits.ts` (asset statement, PlayCanvas 2.24.4 MIT, build tools); pause = menu + objective + live controls; unsupported-graphics / desktop-required screens list concrete steps with Retry.
- **Consistency pass**: one panel style (corner brackets, padding, header with kicker) shared by settings, new contract, how to play, credits, pause, results, belt map and upgrade terminal; buttons/inputs/kbd chips share one look.

### 27.2 Settings → effect → proof
| Setting | What it changes | Proof |
|---|---|---|
| Master / Music / SFX | `AudioManager.setVolumes` bus gains (perceptual curve) | `ui.spec` E11 (bus gains move; music < SFX), `audioMixer.test` |
| Mute all audio | master bus 0, sliders kept | `ui.spec` E11 |
| Mouse sensitivity / Invert Y | look rate / sign | `ui.spec` E11 (pitch Δ = 50 × 0.0022 × 1.5), `run.spec` E11 |
| Sprint hold/toggle | `PlayerController.sprintMode` | `ui.spec` E11 (`player.sprintMode`), `playerMovement.test` |
| Key bindings | live `InputState` bindings, hints, How to Play, pause guide | `ui.spec` E11 (F jumps, Space doesn't), `ui.test` |
| FOV | camera FOV | `ui.spec` + `run.spec` E11 |
| Quality | `RenderQuality` profile (shadows, bloom, SSAO, FX budget, pixel ratio) | `ui.spec` E11 (`render.quality`), chunk 11 tests |
| Render scale | `effectivePixelRatio` | `ui.spec` E11 (pixel ratio drops) |
| Damage numbers | `DamageNumbersView.enabled` | `ui.spec` E11 (`flags.damageNumbers`) |
| Camera shake | `RadialCamera.addShake` gate | `ui.spec` E11 (damage shakes the camera; toggle off → 0) |
| Head bob | bob / landing dip | `ui.spec` E11 (walking bobs; toggle off → 0), `player.spec` |
| Reduced motion | shake/bob/sway/stride off, slower pulses, title near-static, HUD fades/rises off | `player.spec`, `ui.spec` E11 |
| High contrast | CSS theme + telegraph palette | `ui.spec` E11 (`telegraphContrast: threat`), E13 screenshot |
| Tutorial hints | onboarding director, guidance notices, steering line | `ui.spec` E11 (no hint on a fresh profile), `ui.test` |
| Subtitles / system messages | story / tier / arrival notices | `ui.spec` E11 (harvest: no story/tier, objective updates), `ui.test` |
| Fullscreen (not persisted) | `requestFullscreen` / `exitFullscreen` | manual only (headless cannot enter fullscreen); button disabled when unsupported, error text when refused |
| Reset defaults / Reset keys / Reset tutorial | store reset (keeps last difficulty) / bindings / tutorial store | `ui.spec` E11, `ui.test`, `stores.test` |

### 27.3 Accessibility checks
- Keyboard: every menu is reachable with Tab/Enter; settings tabs with ←/→; upgrade menu (existing) ←/→/↑/↓/1–3; map ↑/↓; visible 3 px focus ring (4 px in high contrast) — asserted in `ui.spec`.
- Semantic buttons (`<button type=button>`), labelled inputs, `role=dialog`/`alertdialog`/`tablist`/`tab`/`tabpanel`, `aria-live` status on notices/prompts, decorative SVGs `aria-hidden`.
- No full-screen flashing > 3 Hz: notices fade over 0.3–0.6 s; the wave flash is a single border glow; the threat diamond pulses at 0.8 Hz; reduced motion turns fades into on/off.
- No colour-only information: hearts (shape: outline vs filled + `n/3`), shield/health (icon + label + numbers + tags), alarm (band name + segments + hatching), tier (label + pips), target tier (label), ELITE (text tag).
- Minimum menu text 11 px at 1024×640 (asserted); HUD body ≥ 14 px.
- Pointer-lock denial → "CLICK TO RESUME" (E15); blur/hidden pause (E10); Esc never trapped (rebinding consumes Esc only to cancel the capture).

### 27.4 M6 gate (chunks 11–13)
| Gate item | Evidence |
|---|---|
| No placeholder models | chunk 11 §23.2 asset checklist; `qa-art.spec` screenshots |
| No placeholder buttons / text | chunk 13: every screen rebuilt; no text-glyph icons; credits/how-to generated from real data and bindings |
| Title + gameplay screenshots coherent | `m6-ui-title-{720,1080,small}.png`, `m6-hud-*` (same panel/notice/marker language) |
| Sounds distinct | chunk 12 §25.3 (distinctness / masking measurements) |
| All settings functional | §27.2 (each proven live, persisted, reset) |
| Readable at 720p | E13 overlap check at 1280×720 (+ 1080p, 1024×640) and screenshots |
| Human review | not done — owner decision (no human playtest until the end) |

### 27.5 Screenshots (real Playwright captures from `ui.spec.ts`, inspected; `qa/screenshots/`)
- Defect fixes: `m6-fix-target-bar-{720,small}` (NODEKEEPER + ELITE tag on one line, sub-line below the bar), `m6-fix-notices-{720,1080,small}` (story + GLOBAL RESPONSE stacked under the corner columns, top-right guidance / tier lines separate), `m6-fix-results-{720,1080}` (padded results panel).
- HUD states: `m6-hud-onboarding-{720,1080,small}` (spawn facing the ~5 m deposit, terminal at the frame edge, move hint), `m6-hud-lowhp-720`, `m6-hud-terminal-720`, `m6-hud-pad-720`, `m6-hud-flight-720`, `m6-hud-extraction-{720,1080,small}`, `m6-hud-high-contrast-720`.
- Menus: `m6-ui-title-{720,1080,small}`, `m6-ui-newrun-{720,small}`, `m6-ui-settings-{audio,controls,display,accessibility}-{720,small}`, `m6-ui-settings-high-contrast`, `m6-ui-howto-{720,small}`, `m6-ui-credits-{720,small}`, `m6-ui-pause-{720,1080,small}`, `m6-ui-storage-warning`.
- Iterated on: marker labels clipped at the right edge → flip to the icon's left; DASH READY wrapping → fixed width; world name truncated at 1024 px → wraps; a pre-empted arrival note resurfacing on another world → pre-empted notices expire; "UPGRADE AVAILABLE" marker during the extraction lock → suppressed while terminals are locked / a status is up; target bar aim blocked by the onboarding deposit in the test → enemies spawned off-axis.

### 27.6 Commands run and results (2026-12-13, this branch)
```
npm run typecheck   → exit 0
npm test            → Test Files 41 passed | 1 skipped (42), Tests 393 passed | 1 skipped (394)  (+22: ui.test 20, onboarding.test 2)
npm run build       → exit 0 (single-chunk size warning as before)
npm run test:e2e    → final full run (a923727): 45 passed, 1 failed, 9 skipped (opt-in QA), 23.9 min
                      the failure = belt.spec E-belt `longestSliceMs < 150` (151) — see 27.8; previous full run
                      (d315bac+): 46 passed, 2 failed (both fixed and re-run green: run.spec 10/10, ui.spec 5/5)
npx playwright test run.spec ui.spec   → re-run after the fixes: all passed (ui E13 + E11 re-run on the final code)
```
- `ui.spec.ts` ≈ 4.5 min on quality Low (E13 state walk 1.5 min, menus 0.6 min, E11 1 min, E10 0.4 min, E15 0.3 min).

### 27.7 Deviations / decisions
- Key remapping covers one primary key per remappable action (the spec's list). Weapon slots 1–3, the wheel, Tab (map), Esc and F3 stay fixed and are listed as such in Settings / How to Play.
- Assigning a key that another action uses swaps the two (instead of leaving one unbound or refusing) — nothing can become unreachable; the status line names both actions.
- "Subtitles / system messages" is one toggle (no voice exists): it hides narrative / system lines only; objective text, GLOBAL RESPONSE, warnings and prompts are never hidden.
- The onboarding reminder is dismissed by doing what it asks (moving + looking) rather than by a dedicated key (the mouse is captured; any extra key would itself need teaching). It never blocks.
- Fullscreen is offered in Display, never persisted (browsers require a gesture each time).
- The start world's safe-arrival circle is 3.2 m (was 6 m) so the first deposit can be ~5 m away; other worlds keep 6 m. Enemy anchors keep their own explicit arrival distances, so first-contact spawns are unchanged.
- Credits list only the runtime dependency (PlayCanvas Engine) plus the build tools by name; `@types/webxr` / `@webgpu/types` are type-only packages pulled in by PlayCanvas and are not shipped.
- The HUD's top-centre column is narrower than the old free-floating banners, so long story lines wrap to two lines at 1024 px rather than running under the corner columns.

### 27.8 Known issues / limitations
- No human has looked at or played the UI (owner decision): readability judged from headless screenshots, the overlap check and code review only. Fonts are system fallbacks (no bundled font): the display face varies by OS.
- Fullscreen could not be exercised headless (manual check needed on a real browser).
- World markers and damage numbers are world-space and may pass behind HUD text momentarily; the overlap check intentionally covers only HUD text blocks.
- The bottom-right weapon readout still sits over the viewmodel's right edge at 16:9 (readable thanks to its backing; unchanged from chunk 08).
- E2E runs in SwiftShader at ~0.6× real time; onboarding timings (8 s move hint) are simulated-time based and were verified there.
- **Pre-existing flaky threshold**: `belt.spec` "all seven worlds…" asserts the worst belt-generation slice < 150 ms. Measured in this container: pre-chunk-13 build (77e6fa5) 126 / 142 ms, this branch 147 / 151 / 245 ms — the margin was already thin (chunk 06 recorded ~31 ms; it grew with the chunk 11 art in `addPlanet`). Chunk 13 adds ~1 ms per Safehaven survey (synchronous, not sliced). The spec now logs the value; chunk 14 should split `onWorldReady` view building into its own slice (or budget-check inside `advance`) rather than loosen the limit.

## 28. Hand-off notes for chunk 14 (QA / balance / perf / packaging)
- **New tests**: `tests/e2e/ui.spec.ts` (5 tests, quality Low via stored settings: E13 overlap states × viewports, menus at 1024×640, E11 all settings, E10 menus, E15 storage), `tests/unit/ui.test.ts`, `tests/unit/onboarding.test.ts`. The overlap check (`overlapReport` / `HUD_BLOCKS`) is reusable: call it in any state you add.
- **Test hooks added** (`snapshot().ui`): `hudNotices` (visible notices), `tutorial` (hint + reminder), `bindings` (live labels), `flags` (damage numbers, contrast, reduced motion, hints, system messages, filtered/queued counts); `snapshot().audio.bus` (bus gains); `snapshot().render.telegraphContrast`.
- **Settings shape**: `Settings.bindings: BindingMap` and `Settings.muted` were added (still `sporefall.settings.v1`; old stored objects load with defaults for the new fields). `SettingsStore.resetBindings()`.
- **Tutorial store**: beats `move`, `extract`, `magnet`, `fire`, `reload`, `terminal`, `flight` are written to `sporefall.tutorial.v1` as they are learned. E2E specs that expect first-run hints must use a fresh browser context (Playwright default) or call Reset tutorial.
- **Notifications**: push through `UIManager.notices` (`NotificationCenter`) — kinds and priorities in `NOTICE_PRIORITY`; never add another free-floating top-centre banner.
- **Suite time**: `ui.spec` adds ≈ 4.5 min (Low quality). If the suite must shrink, the E13 state walk is the longest; it can drop the reminder/bulwark states without losing coverage of the defects.
- **Manual QA to do** (§16.3): real-GPU look at high contrast and the telegraph palette, fullscreen enter/exit + Esc, a keyboard-only pass through every menu, a remap-then-play pass, and the first minute on a fresh profile with a human.

## 29. M7 part 1 evidence (chunk 14a: performance, balance, adversarial sweep, suite runtime)

All measurements below come from this container: 4 vCPU, headless Chromium with **SwiftShader** (software GL). GPU frame rates there say nothing about real hardware, so render numbers are counts (draw calls) and CPU-side timings (ms of JavaScript work per frame), which do transfer to real machines roughly 1:1 for the same CPU class. **No real-GPU measurement was possible.** Bot balance runs are headless simulations, **not human playtests**.

### 29.1 What changed
- **Belt generation slices (root cause found and fixed).** `BeltBuilder` now runs *units* of work: planet-generator steps, each world-ready listener call, every step of a listener that returns an iterator, belt validation, and final tasks (`onComplete`, now used for the network strands). The old loop stacked a listener (the distant-view build, `RunWorld.addPlanet`, 59–98 ms in one call) onto whatever generator step had just finished a world, and built the network outside the measured slice. Now `RunWorld.addPlanetSteps` / `DistantPlanetView.buildSteps` build the distant view in ~10 steps (each terrain LOD chunked, each landmark class separately, GPU upload last). A unit only starts if its **moving-average** cost fits the remaining budget (first unit always runs); `worstUnit` / `unitMaxMs` are reported in `belt` snapshots and the F3 line.
- **Terrain geometry**: `buildPlanetGeometrySteps` (resumable, identical output — unit-tested byte-for-byte) and a **per-frequency cache of the geodesic topology** with numeric vertex keys (the string-keyed build was over half of each mesh's cost). `Sky` copies the shared indices.
- **Launch-pad hitch**: `PlanetView.buildSteps` (CPU parts in ~50–100 steps, GPU objects in the last step). `RunWorld.prepareWorldSoon` starts a background job when the player comes within **16 m** of a pad (was a synchronous build at 6 m); `pumpPrepare` advances it ≤ 6 ms per frame; `prepareWorld` (launch) finishes any remainder synchronously; jobs are abandoned cleanly (scope disposed) if the player turns to another pad. Diagnostics: `travel.prepareSliceMaxMs`, `lastPrepareSyncMs`, `preparing`.
- **Balance** (config, §29.3): ambient director budget `0.12/0.42/0.13 → 0.10/0.32/0.11`; kill rewards Skitter/Sporeling/Leaper/Bulwark `5/8/10/12 → 3/5/7/9 M` (Nodekeeper 25 unchanged); melee windup token gap `0.18 → 0.4 s` (`AI.meleeTokenGapSeconds`).
- **Tests**: `slicing.test.ts` (5), `adversarial.test.ts` (6), e2e `quality.spec.ts` (3), `adversarial.spec.ts` (2); E12 restart test now 10 restarts + 3 menu cycles with audio-voice and post-GC heap checks; balance bot `tests/unit/balanceBot.ts` + runners in `tests/balance/` (`npm run balance`, not part of `npm test`). Harness fidelity fix: `travelHarness` zeroes movement intent when dead (as `RunSession.tick` does).
- **Suite speed**: test-build specs start on quality Low (seeded `storageState`, `tests/e2e/low-quality.state.json`; `E2E_QUALITY=default` to disable); `startRun` finishes the belt through the real synchronous `RunSession.finishGeneration` path via the test-only `finishBelt` hook (belt.spec keeps the sliced path).

### 29.2 Performance (§14.6) — before / after
| Metric | Before (chunk 13 code) | After (this chunk) | How measured |
|---|---|---|---|
| Worst belt-generation slice (deploy, 45 ms budget) | 119–159 ms (my probe, 2 runs); chunk 13 e2e: 147–245 ms | **58 ms** (45 ms deploy budget + one unit; e2e belt.spec, Low). Briefing slices (12 ms budget) ≈ 12 ms + at most one unit | `belt.longestSliceMs`, belt.spec / probe, Low |
| Worst single indivisible unit | 59–98 ms (`ready:0` = distant-view build) | **21 ms** (`gen:G`, a planet-generator step); distant-view steps ≤ 16 ms, heart models 20 ms, network 15 ms | `belt.worstUnit` |
| Briefing-time slices (12 ms budget) | — | ≈ budget + one unit; throughput test: frames < busy/12 × 1.8 + 30 | `slicing.test.ts` |
| Pad-approach full-view build | 139–201 ms in ONE frame (sync) | same total work (~120–150 ms) spread over frames: worst frame slice 9–13 ms, remainder at launch 0 ms | `travel.prepareSliceMaxMs` / `lastPrepareSyncMs`, transfer.spec |
| Planet-view build steps (node) | one 27 ms topology step per new LOD frequency | max step 4–9 ms (geodesic topology split per face + cached) | `slicing.test.ts` |
| Draw calls, Safehaven first view | Low 179 / Medium 234 / High 335 (chunk 11) | Low 178 / **Medium 228** / High 331 | `quality.spec.ts` (new, in the default suite) |
| Production bundle | — | 3.0 MB raw (`index-*.js` 2.95 MB), **0.84 MB zipped** (target ≤ 25, ideal ≤ 15) | `du`, `zip -9` of `dist/` |
| Runtime external requests | — | none (watchPage on every spec; only URLs in the bundle are the SVG namespace and a credits link, never fetched) | e2e `watchPage`, grep of `dist` |
| Time to title (test build, headless) | — | ≈ 0.8–0.9 s from navigation to `title` phase | profile of `startRun` |
| Retained JS heap across restarts | — | 40.6 MB after the first run; 41.8 → 43.9 MB over 10 restarts (+0.2 MB per restart, bounded by the test at +12 MB; candidates: V8 code/IC growth, per-frequency topology cache — not yet attributed) | run.spec E12 (CDP GC + `Runtime.getHeapUsage`) |
| JS allocation rate (test build, Low, after the audio ingest) | — | idle ≈ 84 KB per simulation tick, combat (4 Skitters + Sporeling, firing) ≈ 150–175 KB per tick, minor GCs only (largest drop ≈ 30 MB, no major-GC pause measured); enemy leg IK allocated ~20 vectors per leg per frame → now scratch objects (≈ −45 % in combat samples); what remains is mostly engine draw bookkeeping and number boxing in terrain sampling | CDP `Runtime.getHeapUsage` + sampling heap profiler (`scripts/perf/gc.mjs`, `heapprof.mjs`) |
| Entities / listeners / scopes / timers across 10 restarts | constant (5 restarts) | constant over 10 restarts + 3 menu cycles; one audio context; no loop voices carried over | run.spec E12 |

- **High preset is over the 250 draw-call aim (331)**: the engine's SSAO needs a depth prepass that re-draws every depth-writing opaque mesh (`render-pass-prepass.js`, no public per-layer opt-out). The §14.6 aim is defined for Medium (228, under). High is an opt-in "good GPU" preset; justified rather than reduced. If real hardware struggles, drop SSAO from High first (`QUALITY_PROFILES.high.ssao`).
- **Triangles / caps / pools** (unchanged this chunk; re-checked): enemy hard cap 24 (`DIRECTOR.hardCap`, soak tests), projectiles 64, FX sprite budget 0.4/1/1 per preset, pickups 120 with merge, floating numbers 64 pooled; the six distant worlds + network < 300k triangles (unit-tested, `belt.test`). Bot runs never exceeded 20 alive enemies (Hard, before tuning) / 16 (after).
- **First-frame shader compilation** dominates headless start-up (SKIP → `playing` takes 4–9 s in SwiftShader while the run scene's shaders compile behind the briefing); on a real GPU this is far shorter but **not measured** — 14b/owner should check the first seconds after deploy on hardware.
- **Not measured**: real-GPU fps / frame time, GPU memory, real-laptop 30 fps at Low.

### 29.3 Balance (§16.4, §3.4, §2.3) — bot method, numbers, changes, uncertainty
**Method.** `tests/unit/balanceBot.ts` plays whole contracts on the real systems with real inputs: walks the navigation graph with W/Shift, mines with held RMB, fights anything within reach (held LMB, A/D strafing, backs off at < 3 m), buys at terminals by a build priority list (balanced / economy / combat; Emergency Repair below 50 % HP), routes to the nearest unharvested heart, shops en route (detours ≤ 2 hops when it can afford something), cuts tendrils, fights waves, channels, extracts. A **human model** limits it (assumptions, not measurements): aim turn rate 260°/s (average) / 420°/s (skilled), aim error ±3.2° / ±1.6° re-drawn every 0.4 s, reaction 0.4 / 0.25 s, 80° / 100° awareness cone (threats outside it are noticed within 5–7 m or after taking damage), plus overhead dwell: 12 s per arrival, 4 s at each pad (simulated, enemies keep acting) and 20 s per terminal visit (menu time, paused, not simulated). Without the human model the bot won Normal in 6.3 min taking 52 damage — useless for tuning. Five seeds (7, 11, 23, 97, 1234) per row; medians with ranges.

Commands: `BOT_MATRIX=1 npm run balance` (`BOT_SEEDS`, `BOT_DIFFS`, `BOT_BUILDS`, `BOT_SKILL`, `BOT_MINE`, `BOT_TUNE` for experimental overrides, `BOT_OUT`); `BOT_FIRSTHEART=1 npm run balance`. Raw JSON in `qa/balance/`, table: `python3 qa/balance/table.py`.

| run set | diff | build/skill | wins | bot min (range) | 1st upgrade | 1st transfer | earned M (range) | crystal / kill M | spent | upgrades | kills | dmg taken | ambient dmg | dmg H1/H2/H3/holdout | deaths | alive max/mean | hearts/min |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| BEFORE | easy | balanced/average | 5/5 | 9.4 (9–10) | 37 s | 44 s | 1351 (1278–1563) | 594 / 748 | 910 | 14 | 101 | 171 | 60 | 0 / 24 / 33 / 73 | 0 | 12 / 4.1 | 0.32 |
| BEFORE | normal | balanced/average | 5/5 | 10.3 (10–11) | 37 s | 45 s | 1609 (1441–1693) | 618 / 886 | 910 | 14 | 134 | 389 | 158 | 12 / 26 / 86 / 98 | 0 | 12 / 4.8 | 0.29 |
| BEFORE | hard | balanced/average | 1/5 | 11.2 (11–12) | 39 s | 45 s | 1830 (1593–1971) | 582 / 1206 | 910 | 14 | 184 | 808 | 670 | 15 / 81 / 62 / 209 | 4 | 18 / 5.8 | 0.27 |
| AFTER | easy | balanced/average | 5/5 | 9.4 (9–10) | 37 s | 44 s | 1169 (1088–1281) | 618 / 434 | 910 | 14 | 93 | 151 | 26 | 7 / 8 / 24 / 62 | 0 | 10 / 3.5 | 0.32 |
| AFTER | normal | balanced/average | 5/5 | 10.3 (10–11) | 37 s | 44 s | 1241 (1173–1438) | 576 / 516 | 910 | 14 | 126 | 351 | 124 | 0 / 39 / 50 / 131 | 0 | 13 / 4.6 | 0.29 |
| AFTER | hard | balanced/average | 5/5 | 11.0 (11–12) | 38 s | 45 s | 1442 (1253–1481) | 630 / 685 | 910 | 14 | 153 | 606 | 246 | 30 / 68 / 70 / 248 | 0 | 14 / 5.0 | 0.27 |
| AFTER | easy | balanced/skilled | 5/5 | 7.8 (8–8) | 31 s | 37 s | 1120 (1100–1205) | 618 / 385 | 910 | 14 | 82 | 98 | 17 | 0 / 0 / 9 / 51 | 0 | 10 / 3.5 | 0.38 |
| AFTER | normal | balanced/skilled | 5/5 | 8.3 (8–9) | 32 s | 36 s | 1182 (1144–1254) | 618 / 503 | 910 | 14 | 108 | 255 | 69 | 12 / 0 / 52 / 116 | 0 | 12 / 4.0 | 0.36 |
| AFTER | hard | balanced/skilled | 5/5 | 8.8 (9–10) | 31 s | 36 s | 1278 (1185–1380) | 606 / 568 | 910 | 14 | 126 | 441 | 103 | 15 / 65 / 96 / 155 | 0 | 13 / 4.5 | 0.34 |
| AFTER | normal | economy/average | 5/5 | 11.2 (11–12) | 51 s | 58 s | 1845 (1763–1955) | 997 / 597 | 740 | 12 | 131 | 509 | 104 | 12 / 71 / 70 / 176 | 0 | 13 / 4.5 | 0.27 |
| AFTER | normal | combat/average | 5/5 | 10.5 (10–12) | 37 s | 44 s | 1380 (1206–1408) | 618 / 626 | 670 | 10 | 140 | 389 | 172 | 10 / 35 / 56 / 159 | 0 | 14 / 4.7 | 0.29 |
| AFTER (mine 3/world) | normal | balanced/average | 5/5 | 9.7 (9–10) | 29 s | 34 s | 1072 (1065–1219) | 468 / 505 | 910 | 14 | 115 | 261 | 81 | 0 / 45 / 14 / 124 | 0 | 12 / 4.1 | 0.31 |

**First heart with the starting weapon + exactly one upgrade** (mine 2 per world, Normal and Hard, 5 seeds each): 5/5 harvested in both, 1.9–2.2 bot-min, encounter damage 0–12 (Normal) / 0–15 (Hard). Feasible.

**What the numbers said, and what changed.**
- *Hard was decided by ambient pressure, not encounters*: 4/5 deaths, ambient damage 290–960 per run, up to 20 enemies alive. *Normal* took ~40 % of its damage outside encounters. Following §16.4 ("reduce spawn cadence before nerfing mobility"), the ambient budget went `0.12 + alarm·0.42 + tier·0.13` → `0.10 + alarm·0.32 + tier·0.11` (×difficulty). Hard: 1/5 → 5/5 (average bot), ambient damage 670 → 246; Normal ambient 158 → 124; encounters unchanged (scripted).
- *Income was ~2× the §3.4 band and came mostly from kills* (Normal 1,609 M: crystals 618, kills 886). Kill rewards → 3/5/7/9 M (the bottom of §3.4's "kills yield 3–12 M"; elite 25 kept). Normal: 1,609 → 1,241 M; light route (3 deposits per world) 1,072 M.
- *Stationary-player burst* (earlier review: 3 Skitters + 1 Sporeling ~200 damage in ~11 s): measured headless (no difficulty scaling) 166–176 damage in 11 s, 42 in the first second (three bites + a spore together). With the token gap 0.4 s: 136–156 in 11 s and 32 in the first second — bites land as a readable sequence (§8.1 "group attacks staggered"), the per-bite numbers and the §8.2 cap ("no more than three") are untouched.
- Run length: bot 9.7–11 min on Normal including the dwell model (skilled 8–9). It never hesitates, never gets lost and has perfect map knowledge, so this is a **lower bound**; the 12–20 min target for humans looks plausible but is unverified. First upgrade at ~0.6 min and first transfer at ~0.75 min (spec: first upgrade / travel teaching within the 0:45–2:00 window). Hearts per minute ≈ 0.27–0.36 in bot time.
- Economy build is viable, not mandatory: 1,845 M, 12 upgrades, 5/5 wins; combat build 5/5 too.

**Remaining uncertainty / known gaps (owner playtest needed).**
- The §3.4 band (500–850 M for a normal route) is **not reached** by the bot: by the spec's own fixed values the three hearts (240) + tendrils (60) + scripted wave/holdout kills (~270 M after the change) alone pay ~570 M, so any route mining more than ~20 deposits passes 850. The bot then buys its whole 14-item list (910 M) — more than the "strong run 5–8 upgrades". Next levers if the owner finds the economy too generous: fewer deposits per world (`CONTENT_BUDGETS`, keeps "first planet affords the first upgrade" — Safehaven has 120 M), lower wave-creature pay, or higher later-rank costs. I chose not to change the spec's crystal values, heart reward or upgrade prices without human evidence.
- **Hard may now be too forgiving for a strong player** (5/5 average and skilled bots; holdout minimum HP 74–78 %). The bot is steadier than a human under pressure, so this needs a human run before further tuning (Hard keeps its spec multipliers ×1.2 HP / ×1.25 damage / ×1.25 spawn).
- Easy is very forgiving (≤ 151 damage per run).
- The bot aims at body centres (no weak-spot play), so weapon-skill effects, Bulwark armour play and dodging are approximated.
- Walking is approximate: when nav-graph walking makes no progress for ~6 s (or a pad / heart / tendril approach fails) the bot teleports next to the target and counts it — 12–57 times per 15-run set (≈ 1–4 per run). Those spots may be terrain/prop snags a human would also notice; not investigated individually (14b/owner: watch for places where walking stalls).

### 29.4 Adversarial checklist (§16.3)
| Input | Result | Evidence |
|---|---|---|
| Shoot / mine / reload simultaneously | OK — the beam owns the hands (no shot on a beam tick), ammo stays in [0, magazine], one depletion, exact 12 M | `adversarial.test` |
| Spam purchase | OK — atomic (20 clicks buy exactly ranks 1+2), never negative, caps hold | `upgrades.test` (chunk 08), E04 atomic clicks |
| Spam interact (pad / heart / harvested heart) | OK — exactly one launch from 30 E/Space presses; E spam at a heart never runs two encounters, launch lock follows the encounter exactly, unpaid retry slots; a harvested heart ignores E (no reward) | `adversarial.test` |
| Dash while launching / during flight | OK — Q/Space/E/Shift/W/fire spam through the flight: one flight, correct world, no fallback, grounded | `adversarial.test` |
| Move against steep props | OK — 10 s of sprint/jump/dash into the largest solid cluster: never inside a solid, never below the surface, no recoveries | `adversarial.test`; chunk 03 dash-into-every-prop |
| Toggle menus mid-flight | OK — map (Tab) and pause freeze the flight (progress constant), resume, land on the right world | `adversarial.spec` |
| Hold keys across death | OK — no movement / shots / interaction after death (headless); held W+Shift+LMB through a same-seed retry do nothing in the new run, a fresh press works | `adversarial.test`, `adversarial.spec` |
| Change viewport while paused | OK — 1024×640 / 1920×1080 / 1280×720 while paused: canvas follows, aspect kept, flight still frozen, resume works | `adversarial.spec`; chunk 13 E13 resizes |
| Refresh during results | OK — reload on the defeat screen → clean title (no session, no overlay, no errors); a run starts normally | `adversarial.spec` |
| Abort heart and retry | OK — waves/channel reset, tendrils stay cut, slots pay at most once | `contract.test` (chunk 10), E08 |
| Mine everything then revisit | OK — all deposits stay depleted after a round trip, shooting them does nothing, no new currency | `adversarial.test`; `transfer.test` revisit |
| Arrive at extraction before 3 hearts | OK — beacon offline prompt, E ignored, status dormant | `contract.test` (chunk 10) |
| Launch during encounter / holdout | OK — pads locked with a reason, unlock on end/abort | `contract.test`, `adversarial.test` |
| Die during boarding channel | OK — defeat wins over a same-tick boarding, no escape | `contract.test` (chunk 10) |
| Restart 10× | OK — entities, DOM/bus listeners, scopes, timers, update handlers constant; one audio context; loops/voices not carried over; retained heap flat | run.spec E12 |

Bugs found by the sweep: none in the game. Found and fixed in this chunk: the belt scheduler throttling bug introduced mid-chunk (max-based estimate → one unit per frame at 12 ms budgets; caught by the e2e run, fixed with a moving average and guarded by a throughput unit test), and two harness-fidelity gaps (dead intent, pad re-arm timing).

### 29.5 §16.5 hard release blockers — status
| Blocker | Status |
|---|---|
| Game fails to start | Not present — E01 (test + production builds), quality.spec on Low/Medium/High |
| Controls unusable in a supported browser | Not present — real pointer lock + keyboard/mouse e2e; denial path (E15). Real browsers other than headless Chromium not tested here (14b/owner) |
| Radial movement / transfer breaks normal route | Not present — U04/U05/U06 sweeps, E05, bot runs (≈ 120 contracts this chunk; the 75 recorded in `qa/balance/` made 512 real flights, none failed to launch or land) |
| Unreachable heart / extraction | Not present — 120-seed validation, six heart orders, bot victories on 5 seeds × 3 difficulties |
| Rewards duplicated / progress lost on revisit | Not present — U09, revisit tests, adversarial revisit |
| No victory / defeat / restart | Not present — E08, E09, E12 |
| Missing mandatory enemy / weapon / upgrade / encounter | Not present — chunks 05–10 |
| UI button without action | Not present (chunk 13 audit) |
| Absent core SFX / visual feedback | Not present (chunks 11–12); **no human has listened or looked** |
| Runtime asset errors affecting gameplay | Not present — no 404/console errors in any spec; shuttle fallback path |
| Unbounded enemy / particle / resource growth | Not present — caps unit-tested, soak tests, 10-restart heap/entity check |
| Incomplete production ZIP | **Open — chunk 14b** (packaging) |
| Unlicensed required assets | Not present — all procedural; credits/notices (chunk 13) |
| Known reproducible crash / softlock | None known |

### 29.6 E2E suite runtime
**Result: not materially faster — target missed, with measurements.** Final full run 25.1 min wall (53 passed, 9 opt-in QA skipped) vs 23.9–24.5 min before, while the suite gained 6 tests (~3.5 min: `adversarial.spec` 2, `quality.spec` 3, E12 now 10 restarts). Per-spec test time like-for-like (same specs, excluding the new/extended ones) is roughly unchanged; the baseline run was itself noisy (it overlapped bot runs on the same CPUs).

Why (profiled, `startRun` timeline in headless Chromium): navigation → title 0.8 s; START → briefing 1–1.5 s; **SKIP → `playing` 4–9 s** (the run scene's shaders compile in SwiftShader during the first frames — independent of the quality preset); deploy → belt ready 6–7 s of sliced generation (now replaced by the synchronous `finishBelt` path, which mostly moves the same CPU work earlier); the rest of each test is real-time gameplay waiting (encounter waves, holdout, timers, polling). The single-worker suite averages < 1 CPU core, so bloom was never the bottleneck. The single largest lever, **2 Playwright workers, was tried and fails here**: two SwiftShader pages (each also rendering ~11 s of procedural audio in a worker after the first gesture) starve 4 vCPUs and most tests time out waiting for the belt. Kept anyway: Low by default (less CPU, fewer timing flakes; Medium/High in `quality.spec` + production-URL specs) and `finishBelt` (green, real code path).

For 14b / CI: on a machine with ≥ 8 cores, `--workers=2` (or sharded runs) is the realistic 2× win; otherwise share one page across tests inside the heavy specs (player, enemies, mining each start 3–5 fresh runs).

### 29.7 Audio sanity after balance changes
No audio tunables changed. The balance changes only lower **event density**: ~25 % fewer ambient spawns (spawn/emerge cues), Sporeling/Leaper kills drop 2 orbs instead of 3 (fewer pickup chimes), bites arrive ≥ 0.4 s apart (bite cues no longer stack in one frame). Per-cue levels, masking and limiter headroom are properties of the cues and the mix, which the chunk 12 harness checks — `audio.test`, `audioMixer.test`, `music.test` all green on this branch (see 29.8). Still: nobody has listened (owner decision).

### 29.8 Commands run and results (2026-12-12, this branch)
```
npm run typecheck   → exit 0
npm test            → Test Files 43 passed | 1 skipped (44), Tests 404 passed | 1 skipped (405)  (+11: slicing 5, adversarial 6; audio/music/mixer harness green)
npm run build       → exit 0 (single-chunk size warning as before); dist 3.0 MB, zipped 0.84 MB
npm run test:e2e    → (final, commit before the status commit) 53 passed, 9 skipped (opt-in QA), 0 failed, 25.1 min, 1 worker
                      belt.spec: longestSliceMs 55, worst unit 23 ms (network); transfer.spec: flight frames median 114 / max 920 ms,
                      full-view build 149 ms, worst frame slice 11 ms, at launch 0 ms; run.spec E12: heap 40.6 → 44.0 MB over 10 restarts
BOT_MATRIX=1 npm run balance                       → 15 runs (5 seeds × Easy/Normal/Hard), table in 29.3, JSON in qa/balance/
BOT_MATRIX=1 BOT_SKILL=skilled npm run balance     → 15 runs
BOT_MATRIX=1 BOT_DIFFS=normal BOT_BUILDS=economy,combat npm run balance; BOT_MINE=3 (light route); BOT_FIRSTHEART=1 (Normal, Hard)
```
Earlier runs this chunk (kept honest): one full e2e run had 4 failures while bot runs loaded the CPU (belt waits timed out; passes alone); the 2-worker experiment failed broadly (above); `transfer.spec` E05 failed twice on its old 1.5 s max-frame bound — the pre-chunk build shows the same 1.0–1.7 s SwiftShader frames mid-flight (measured on a worktree of `f6a6f80`), so the bound became median < 400 ms + max < 3 s with the CPU-side prepare slices asserted; `world.spec` orbit check compared max luminance (a single star saturates the corner) → mean luminance.

### 29.9 Deviations / decisions
- Ambient director coefficients (§8.5 formula shape kept, values 0.10/0.32/0.11 instead of 0.12/0.42/0.13) and kill rewards (§8.1 table 5/8/10/12 → 3/5/7/9, inside §3.4's 3–12 range) changed from the spec's starting values on bot evidence (§16.4 allows tuning; §0 "deliberate starting defaults").
- Melee windup tokens start ≥ 0.4 s apart (was 0.18 s): the "no more than three concurrent" cap is unchanged but with ~1 s windups the observed maximum is now 2–3.
- High preset exceeds 250 draw calls (SSAO prepass) — justified, not reduced (29.2).
- Suite: test-build specs run on quality Low; Medium/High covered by `quality.spec` and the production-URL specs. `startRun` finishes generation synchronously (real path) to save ~6 s per test.
- Two Playwright workers were tried and **rejected**: on this 4-vCPU container two SwiftShader pages (each also rendering ~11 s of procedural audio in a worker at start) starve each other and most tests time out.

### 29.10 Known issues / limitations
- No real-GPU or real-device measurements; no human playtest (owner decision). Balance numbers are bot numbers.
- Economy above the §3.4 band (29.3) — documented, levers listed.
- Headless first-deploy shader compilation 4–9 s (SwiftShader); unmeasured on hardware.
- E2E suite runtime not reduced (29.6).
- Retained heap creeps ~0.2 MB per restart (bounded, unattributed).

## 30. Hand-off notes for chunk 14b (test-matrix gaps, packaging, docs, release ZIP)
- **Run the suite on an idle machine** (single worker). Background CPU load (e.g. bot runs) starves SwiftShader and makes belt/start waits time out — that is environmental, not a game bug (the specs pass alone).
- **Packaging**: `npm run package:itch` exists (chunk 01); E14 is still Partial (nested path + iframe smoke was manual in chunk 01). The bundle is 3.0 MB raw / 0.84 MB zipped and contains `assets/audioRender.worker-*.js` + `assets/AudioRender-*.js` (zip the whole `dist/`). `vitest.balance.config.ts`, `tests/balance/` and `qa/balance/` are dev-only (not shipped).
- **QA_REPORT inputs**: §29.2 perf table, §29.3 balance table (+ `python3 qa/balance/table.py`), §29.4 adversarial checklist, §29.5 blockers. Say plainly in README/QA_REPORT that balance comes from bots and perf from SwiftShader.
- **Owner playtest checklist** to put in QA_REPORT: Normal run length and economy (is ~1,000–1,250 M / 10+ upgrades too generous?), Hard tension (bots win it reliably now), first 2 minutes on a fresh profile, real-GPU fps at Medium/High (F3), first seconds after deploy (shader compile), audio levels.
- **Balance knobs**: `DIRECTOR.budget*` (`config/hostility.ts`), `ENEMIES.*.reward`, `AI.meleeTokenGapSeconds` (`config/enemies.ts`), `CONTENT_BUDGETS` (`config/world.ts`), upgrade costs (`config/upgrades.ts`). Re-run `BOT_MATRIX=1 npm run balance` after changes (~3 min for 15 runs) and compare with `qa/balance/*.json`.
- **Test hooks added**: `finishBelt()`; snapshots: `belt.worstUnit`, `belt.unitMaxMs`, `travel.prepareSliceMaxMs`, `travel.lastPrepareSyncMs`, `travel.preparing`.
- **QA screenshots**: the default suite now captures `qa/screenshots/*` on quality **Low** (refreshed in this chunk). For release evidence re-capture on Medium: `E2E_QUALITY=default npx playwright test` (and `QA_ART=1` for the art set).
- **Remaining matrix gaps for 14b** (per §3): E14 automated nested-path/iframe check, E12 now Done; any U-row marked Partial.

## 31. M7 part 2 evidence (chunk 14b: test-matrix gaps, packaging, release ZIP, docs)

All measurements come from the same 4-vCPU container with headless Chromium/SwiftShader as §29. No human playtest and no real GPU (owner decision and an environment limit). The owner checklist is in `QA_REPORT.md`.

### 31.1 What changed
- **E14 automated** (`tests/e2e/packaging.spec.ts`, 5 tests): a production build served **only** under `/games/sporefall/` on one origin, and itch-like host pages on a second origin embedding it in a cross-origin `<iframe>`. Covers static checks, nested-path boot into a run with a real pointer lock, iframe boot / click-to-lock / keyboard focus / blur pause / real fullscreen enter-exit with the canvas resizing, and an iframe without fullscreen permission. The spec is part of the default e2e suite (against `dist/`) and runs again on the **extracted release ZIP** through `npm run package:smoke`.
- **Packaging commands**:
  - `npm run package` builds, then runs `scripts/package-itch.mjs`, which now also refuses `__SPOREFALL_TEST__`, `sourceMappingURL` and root-absolute `/assets/` URLs in any shipped file. The archive is deterministic and verified on read-back.
  - `npm run package:smoke` (`scripts/smoke-package.mjs` + `playwright.package.config.ts`) extracts the ZIP to a temp dir, checks the listing allowlist, and runs the packaging spec on it.
  - `package:itch` is kept (zip only). `release/sporefall-itch.zip` is committed (`.gitignore` allows only that file in `release/`).
- **Fullscreen inside an embed without permission**: Settings → Display used to show a dead, disabled button. It now explains where the host's fullscreen control is (`SettingsScreen` `#set-fullscreen-help`). This is the only game-code change in 14b.
- **U16 completed** (`tests/unit/runTeardown.test.ts`, 2): the run's systems release the shared interactables registry, the Gameplay listener sets and the kill-reward filter; consecutive same-seed runs share no registrations.
- **Test fix**: `quality.spec` "Low (suite default)" relied on the seeded Low storage state and failed under `E2E_QUALITY=default`. It now seeds Low itself.
- **Notices**: `THIRD_PARTY_NOTICES.md` (repo) and `public/THIRD_PARTY_NOTICES.txt` (shipped in the ZIP) both cover PlayCanvas 2.24.4 (MIT), checked against `package.json`, the bare imports in `src/`, the installed `LICENSE` and the bundle; plus a public-domain acknowledgement for the simplex noise. `ui.test.ts` now also checks that both files contain the installed licence's copyright line and the MIT text.
- **Release screenshots** recaptured at **Medium** (`E2E_QUALITY=default QA_ART=1 npx playwright test`: 64 passed, 2 opt-in skipped, 1 failed, the test bug above, fixed and re-run green; 35.1 min). The title was recaptured after the version bump.
- **Docs**: `README.md` (rewritten), `QA_REPORT.md`, `RELEASE_NOTES.md`, `THIRD_PARTY_NOTICES.md`, `docs/ITCH_LISTING.md`. Version `1.0.0-rc.1` (shown on the title screen).
- **No balance values changed** (they wait for the owner's playtest).

### 31.2 Final test matrix (spec §16.1 / §16.2) — every item Done
| ID | Status | Test file(s) |
|---|---|---|
| U01 PRNG/seed | Done | `seededRandom.test.ts`, `belt.test.ts`, `terrain.test.ts`, `planet.test.ts` |
| U02 100+ seeds | Done | `belt.test.ts` (120 seeds) |
| U03 Geometry | Done | `terrain.test.ts`, `collision.test.ts`, `planet.test.ts` |
| U04 Radial orientation | Done | `radialOrientation.test.ts` |
| U05 Movement | Done | `playerMovement.test.ts`, `playerModes.test.ts`, `playerSimulation.test.ts` |
| U06 Transfer | Done | `transfer.test.ts`, `travelUi.test.ts` |
| U07 Hit/damage | Done | `combat.test.ts`, `enemies.test.ts`, `playerVitals.test.ts`, `species.test.ts` |
| U08 Weapons | Done | `weapons.test.ts`, `arsenal.test.ts` |
| U09 Mining/reward | Done | `economy.test.ts`, `gameplay.test.ts`, `transfer.test.ts` |
| U10 Economy/upgrades | Done | `upgrades.test.ts`, `terminal.test.ts`, `economy.test.ts` |
| U11 Director | Done | `hostility.test.ts`, `enemies.test.ts`, `directorSoak.test.ts`, `directorSoakHigh.test.ts` |
| U12 Encounters | Done | `contract.test.ts`, `contractSim.test.ts` |
| U13 Extraction | Done | `contract.test.ts` |
| U14 Stats/scoring | Done | `results.test.ts`, `stores.test.ts` |
| U15 Persistence | Done | `stores.test.ts` |
| U16 Lifecycle | Done (14b: run scope) | `lifecycle.test.ts`, `PhaseMachine.test.ts`, `InputState.test.ts`, `GameLoop.test.ts`, `runTeardown.test.ts`; browser: `run.spec.ts` E12 |
| (extra) U17 Audio · U18 UI/onboarding · U19 slicing · U20 adversarial | Done | `audio.test.ts`, `music.test.ts`, `audioMixer.test.ts` · `ui.test.ts`, `onboarding.test.ts` · `slicing.test.ts` · `adversarial.test.ts` |
| E01 Production URL | Done | `boot.spec.ts` |
| E02 New contract | Done | `run.spec.ts`, `world.spec.ts`, `player.spec.ts`, `ui.spec.ts` |
| E03 Mine/fire/reload | Done | `mining.spec.ts`, `enemies.spec.ts` |
| E04 Upgrade terminal | Done | `upgrades.spec.ts` |
| E05 Transfer | Done | `transfer.spec.ts` |
| E06 Map | Done | `transfer.spec.ts` |
| E07 Heart encounter | Done | `contract.spec.ts` |
| E08 Complete run | Done | `contract.spec.ts` |
| E09 Defeat/retry | Done | `enemies.spec.ts`, `adversarial.spec.ts` |
| E10 Focus and menus | Done | `run.spec.ts`, `mining.spec.ts`, `ui.spec.ts`, `packaging.spec.ts` (iframe blur) |
| E11 Settings | Done | `run.spec.ts`, `player.spec.ts`, `ui.spec.ts` |
| E12 10 restarts | Done (still covered) | `run.spec.ts` — 10 pause→restart + 3 menu cycles, counters/heap/audio (re-run green in 31.5) |
| E13 Viewport | Done | `ui.spec.ts`, `enemies.spec.ts`, `adversarial.spec.ts` |
| E14 Packaging | **Done (14b)** | `packaging.spec.ts` (+ `npm run package:smoke` on the extracted ZIP), `boot.spec.ts` |
| E15 Failure recovery | Done | `boot.spec.ts` (stage failure, no WebGL 2), `run.spec.ts` (corrupt storage, lock denial), `ui.spec.ts` (storage throwing) |

### 31.3 §16.5 hard release blockers — final
| Blocker | Status / evidence |
|---|---|
| Game fails to start | **Clear**: E01 (test + production), `quality.spec` Low/Medium/High, packaging spec (nested path, iframe, extracted ZIP) |
| Controls unusable in a supported browser | **Clear** for Chromium: real pointer lock + keyboard/mouse e2e, including inside a cross-origin iframe; lock denial handled (E15). Firefox/Safari not testable here and on the owner checklist (justified: environment) |
| Radial movement / transfer breaks the route | **Clear**: U04–U06, E05, ≈ 120 bot contracts (512 real flights, §29.5) |
| Unreachable heart / extraction | **Clear**: 120-seed validation, all six heart orders, bot victories |
| Rewards duplicated / progress lost on revisit | **Clear**: U09, revisit tests, adversarial revisit |
| No victory / defeat / restart | **Clear**: E08, E09, E12 |
| Missing mandatory enemy / weapon / upgrade / encounter | **Clear**: chunks 05–10 |
| UI button without action | **Clear**: chunk 13 audit; the fullscreen button in an embed without permission now explains itself (14b) |
| Absent core SFX / visual feedback | **Clear** by automated checks (chunks 11–12); human look/listen is on the owner checklist |
| Runtime asset errors | **Clear**: no 404s, console errors or external requests in any spec, including the extracted ZIP |
| Unbounded enemy / particle / resource growth | **Clear**: caps, soaks, 10-restart counters; heap +0.2 MB per restart is bounded (known issue) |
| Incomplete production ZIP | **Clear (14b)**: `release/sporefall-itch.zip`, verified and smoke-tested (31.5) |
| Unlicensed required assets | **Clear**: all procedural; PlayCanvas MIT notice shipped |
| Known reproducible crash / softlock | **None known** |

### 31.4 §17.3 final completion checklist
- [x] **Actual PlayCanvas Engine implementation, source controlled, reproducible dependencies.** PlayCanvas 2.24.4 standalone; exact pins plus `package-lock.json`; `npm ci` from clean (31.5).
- [x] **Title, loading, start/briefing, settings, controls, credits and pause UX.** E01, E02, E10, E11; chunk 13 §27.
- [x] **Radial FPS controller, camera, jump, sprint, dash, collision.** U04/U05, M1 §7, `player.spec`.
- [x] **Seven seeded worlds, valid graph, seamless transfers, tactical map, persistent run state.** U01/U02/U06, E05/E06, M3 §13/§15.
- [x] **Mining, visual damage stages, pickups, currency, three weapons, reload and switching.** U08/U09, E03, §9/§17.
- [x] **Five enemy species, telegraphs, damage/health, environmental combat, capped director.** U07/U11, `hostility.spec`, §11/§19.
- [x] **Local alarm and permanent network hostility with gameplay, visual and audio responses.** U11, `hostility.spec`, music director (U17).
- [x] **Every upgrade and difficulty, actual purchases and stats.** U10, E04, §17.
- [x] **Three distinct heart encounters, all orders, narrative reveal, extraction holdout, shuttle escape.** U12/U13, E07/E08, §21.
- [x] **Victory, defeat, scoring, replay, saved settings, no debug scores.** U14/U15, E08/E09/E11.
- [x] **Coherent final art, models, particles, HUD, original audio and music, accessibility.** M6 §23/§25/§27; Medium screenshots in `qa/screenshots/`. The human review is the owner's (declared, not claimed).
- [x] **Unit and browser tests, actual screenshots, balance and performance review, no known hard blockers.** 31.2, 31.3, 31.5; §29.2/§29.3 (bot balance, SwiftShader perf, both declared as such).
- [x] **Verified build and itch-ready ZIP, README, QA report, credits, release notes.** 31.5; `README.md`, `QA_REPORT.md`, `RELEASE_NOTES.md`, `THIRD_PARTY_NOTICES.md`, `docs/ITCH_LISTING.md`.

Not claimed: human playtest, real-GPU performance, a real browser other than headless Chromium, upload to itch.io (owner steps; checklist in QA_REPORT).

### 31.5 Commands run and results (2026-12-12, idle machine, clean `node_modules`/`dist`/`release`)
```
npm ci                          → exit 0 (5 s)
npm run typecheck               → exit 0
npm test                        → Test Files 44 passed | 1 skipped (45); Tests 407 passed | 1 skipped (408); 81 s
npm run build                   → exit 0 (single-chunk size warning as before)
npm run test:e2e -- --trace off → 58 passed, 9 skipped (opt-in QA), 0 failed; 22.5 min, 1 worker, Low
                                  quality.spec: Low 178 / Medium 228 / High 331 draw calls; belt.spec longest slice 49 ms (worst unit 19 ms);
                                  transfer.spec flight frames median 92 / max 646 ms, full-view build 145 ms (worst slice 12 ms, 0 ms at launch);
                                  run.spec E12 heap 40.6 → 43.9 MB over 10 restarts
npm run package                 → release/sporefall-itch.zip 850.1 KiB (870,508 B; 3,033 KiB raw), 6 entries:
                                  THIRD_PARTY_NOTICES.txt, assets/AudioRender-*.js, assets/audioRender.worker-*.js, assets/index-*.js, assets/index-*.css, index.html
npm run package:smoke           → extracted ZIP: 5 passed (1.4 min)
E2E_QUALITY=default QA_ART=1 npx playwright test → 64 passed, 2 skipped, 1 failed (test assumption, fixed; quality.spec 3/3 re-run) — Medium screenshots
```

### 31.6 Deviations / decisions
- `npm run package` builds and zips; the smoke test is a separate command (`npm run package:smoke`), so packaging still works on a machine without Playwright's Chromium. Both are in the release gate.
- `release/sporefall-itch.zip` is committed (≈ 0.85 MB, under the 5 MB limit set for this chunk). It is deterministic (sorted entries, fixed timestamps), so rebuilding identical sources gives an identical ZIP.
- Version bumped to `1.0.0-rc.1`: a release candidate until the owner's playtest.
- The packaging spec reads the run state from `data-phase`/`data-overlay` and from the browser's `pointerLockElement`/`fullscreenElement`, because production builds have no hooks. The belt map key is retried until the sliced belt generation finishes (a few seconds of SwiftShader frames in production).
- The committed screenshots are the Medium set. The default suite (Low) rewrites `qa/screenshots/` when it runs; after the final gate run the Medium set was restored from git.

### 31.7 Known issues / open items (owner)
See `QA_REPORT.md` → Known issues and the owner playtest checklist: no human playtest or real-GPU numbers; e2e suite ≈ 23–25 min on 4 vCPUs and needs an idle machine; High preset > 250 draw calls (SSAO prepass); economy above the 500–850 M band; Hard may be too forgiving; retained heap +0.2 MB per restart; first-deploy shader compile hitch unmeasured on hardware; only Chromium tested.

## 32. Chunk 15: itch.io deployment (GitHub Actions)

### 32.1 What changed
- `.github/workflows/deploy-itch.yml`: on push to `main` and `workflow_dispatch`; `permissions: contents: read`; concurrency group `deploy-itch` with cancel-in-progress. Job `test` runs `npm ci` (npm cache, Node from `.nvmrc`), typecheck, `npm test`, `npm run package`, `npx playwright install --with-deps chromium` and `npm run package:smoke`, then uploads the ZIP as artifact `sporefall-itch`. Job `deploy` (needs `test`) fails clearly if `ITCH_KEY` or `ITCH_URL` is missing, normalises `ITCH_URL`, installs butler from `broth.itch.zone` and runs `butler push release/sporefall-itch.zip <user/game>:<channel> --userversion <package.json version>` with `BUTLER_API_KEY` from `ITCH_KEY`. No third-party actions receive secrets (only `actions/*`), and no secret is echoed.
- `scripts/itch-target.sh` (normalisation: `user/game`, `user/game:channel`, `user.itch.io/game`, `https://user.itch.io/game[:channel]` → target + channel, default `html5`; errors never print the value) and `scripts/test-itch-target.sh` (its tests).
- README: "Automatic deployment to itch.io" section (secrets, channel, manual run, the one-time "This file will be played in the browser" step). RELEASE_NOTES: Deployment note.
- The full e2e suite is deliberately not in CI (about 25 min, needs an idle machine).

### 32.2 Validation (2026-12-12, this branch)
| Command | Result |
|---|---|
| `actionlint .github/workflows/deploy-itch.yml` (v1.7.12; shellcheck not installed, so `run:` scripts were not shellchecked) | clean |
| `bash scripts/test-itch-target.sh` | 21 passed, 0 failed |
| `npm ci && npm run typecheck && npm test && npm run package && npm run package:smoke` (the `test` job's commands) | all pass: 407 tests passed / 1 skipped; ZIP 850.1 KiB, byte-identical to the committed one; smoke 5 passed (1.4 min) |

Not validated here: a real run on GitHub's runners and the actual `butler push` (secrets are only available in Actions).

### 32.3 Owner actions
1. The itch.io project must exist before the first push (butler does not create projects).
2. After the first successful run: on itch.io → Edit game, set Kind of project: HTML, tick **"This file will be played in the browser"** on the `html5` upload (or the channel in `ITCH_URL`), set the embed options (README → Uploading to itch.io, step 4) and Save. Later pushes keep the setting.


## 33. Chunk 16a: world look toward the owner's target image

Target: `docs/reference/target-look.png` (owner-supplied). Owner decisions: move the WORLD look toward it as a stylised low-poly cousin; everything stays procedural (no bundled image/model/audio files); no gameplay, collision or balance changes; HUD restyle is chunk 16b.

### 33.1 Side-by-side comparisons (`qa/screenshots/`, Medium, SwiftShader 1280×720)
- `m16a-compare-reference.jpg`: the reference next to the new Safehaven first view, Rivet Carbine firing at a Bulwark, a Skitter close-up, the sky/debris view and mining.
- `m16a-compare-before-after-1.jpg` (Safehaven first view, carbine fire, Skitter) and `m16a-compare-before-after-2.jpg` (Bulwark, belt overview, title): before = commit `0b8b953` captures, after = this chunk, same seeds and framing.
- Every release screenshot (`m0`–`m6`) was recaptured on Medium with this chunk's code (§33.5).

### 33.2 What changed (all render-only)
- **Palette and lighting** (`art/Lighting.ts`, `config/biomes.ts`, `scene/RunWorld.ts`, `scene/TitleBackdrop.ts`): dusky violet ambient (`#4e4072`) and violet sky/view fills; warmer orange-gold sun key; purple-black clear colour and belt haze. Safehaven rock and ground went from grey-blue to violet-charcoal with lighter facet tops; the other biomes keep their identity (teal reef, cinder, plum, magenta, indigo, pale) with violet-leaning skies. Crystals in every biome are a more saturated cyan. The belt-wide sun now sits ~40° off the spawn facing and 24° up, so it is in (the top corner of) the first view, as in the reference.
- **Emissive mask material** (`art/MaterialLibrary.ts` `maskedEmissive`): the world's `matte` and `waxy` materials are lit surfaces whose emission is `vertexColour.rgb × vertexAlpha × 1.6` (a small `emissivePS` chunk override, GLSL + WGSL). Fungal veins on rock, glowing cap rims/spots and translucent-looking stalks therefore live in the same instanced draw as the surface they grow on; alpha 0 is unchanged plain lighting. Glow class (crystals, gills, sprouts) emission 0.55 → 0.85.
- **Sky** (`art/Sky.ts`): purple-black base with violet/magenta nebula and pink wisps (teal kept away from the galactic band); a large (~3° radius) mottled, limb-darkened orange-gold sun disc with a four-layer corona and eight faint rays (HDR, blooms on Medium/High).
- **Asteroid debris** (`art/Debris.ts`, new): ~280 faceted plum-charcoal rocks (a few with glowing veins) in a thick shell around the belt, denser toward a tilted band, plus a loose clump toward the sun. World space (real parallax in flight), fogged, one merged draw, no shadows/collision. The shell starts beyond the escape/overview vantage (1.8 × belt span + 40 m). Drifts about the belt centroid (0.0035 rad/s; static under reduced motion). Low draws every other rock.
- **Fungal flora** (`art/ProceduralModels.ts`): magenta caps over orange gills on pink translucent stalks (`BASALT_FUNGI`; hot-orange third family kept); giant fungi are bigger (umbrella family ~5.9 m) with three visual-only small companions; small fungi larger; sprouts gain glowing bulb-tipped stalks (teal / biome-accent magenta). **Flora echoes** (`world/FloraScatter.ts`, new): visual-only extra instances of the sprouts / small fungi a world already uses, in patches around existing decor and the feet of landmark clusters, never in reserved circles or within 1.2 m of a deposit's footprint. They are appended to existing instanced groups (no new draws) after the placed props, so Low draws only the placed ones (`MeshInstance.instancingCount`, live on quality change).
- **Crystals**: gem-like facet colouring (deep blue-teal roots, alternating "interior" facets with a hot band under the shoulder, near-white tips), per-model hue drift cyan → teal-green / cyan-blue, and ambient **sparkle** sprites twinkling on deposits within 32 m (`DepositView.sparklePoint`, `FxSystem.updateAmbient`). Sizes and collision unchanged.
- **Fungal growth**: glowing veins with side branches and nodules over boulders, column clusters and slab stacks (`fungalVeins`); arches carry veins over the crown and an organic glowing pod ("heart"-like growth) under the keystone (`fungalPod`). Biome accent colour (`props.root[2]`). Interplanetary tendrils between worlds are the existing network strands (already pulse and warm with hostility tier, unchanged).
- **Creatures** (`art/EnemyModels.ts`, `ANATOMY`): purple-magenta carapaces with a bright pink rim toward the silhouette and rose undersides for all species. Skitter: sixteen glowing orange-yellow pustules on its plates and a fanged glowing maw (hot throat + eight pale fangs), glow tint a little more yellow (3.8k tris, budget 1k–4k). Bulwark armour plates are pale mauve (still clearly lighter than the soft rear). Species glow colours (Sporeling lime, Leaper pink, Bulwark teal seams, Nodekeeper blue-white) and every telegraph are unchanged.
- **Effects**: carbine muzzle flash is an orange star (white-gold core, orange halo, eight spikes, crossed blades); non-crystal impacts and flesh hits add hotter orange flashes and sparks (Mycelite hits stay cyan; armour deflects stay ivory). Damage numbers are chunky slanted white, crits yellow (`#ffe234`) and larger (CSS only). A faint ambient **spore drift** (magenta / teal / orange motes, ~9 per second around the camera, 3 per second slow under reduced motion, none on Low).
- **Viewmodel** (`art/ViewmodelModels.ts`): the Rivet Carbine is now chunky orange / off-white / charcoal panels, with extra cyan light strips on the shroud and rail and a readout screen (bezel, glowing cyan screen, segmented gauge) on the left flank the player sees. The screen shows a gauge, not a number (static geometry cannot follow the ammo count; the HUD has the real count). Scatter Drill and Arc Driver are unchanged.
- **Determinism guard**: prop model geometry is seeded from `rngFor(key, palette)`, which hashed the palette colours; the retint would have reshuffled rock/column geometry and collision. `PropPalette.rngKey` pins every biome to its pre-16a colours, and every overlay (veins, pods, bulbs, crystal hue) uses its own RNG, so collision shapes, footprints and base geometry are identical (unit-tested).

### 33.3 Performance (draw calls, SwiftShader; `quality.spec` = Safehaven first view, `qa-art` log for the rest)
| View | Low | Medium (reference preset) | High |
|---|---|---|---|
| Safehaven first view (`quality.spec`) | 170 (was 178) | **214** (was 228; aim ≤ 250) | 329 (was 331) |
| Glass Reef, 3 weapons + Bulwark (`m6-fp/fire-*`) | — | 231–246 (was 231–247 on `0b8b953`) | — |
| Belt overview | — | 104 (was 104) | — |
| Heart / extraction / escape views | — | 74–202 | — |
| Title | — | 35 | — |
- Additions cost: debris +1 draw; ambient spores/sparkles use the existing world FX batch; veins, pods, bulbs, echoes and pustules join existing draws. Putting the sun in view (frontal key) put more deposit shadow casters in the cascades (+~10 draws in the weapon views); the deposits' basalt collars no longer cast shadows (invisible under the crystals), which brought those views back to the old numbers.
- Triangles: Skitter 2.7k → 3.8k; other species unchanged; debris ≈ 11k estimated from rock counts (Low about half); flora echoes are instances of existing small models.
- Low stays light: no bloom (as before), no spore drift, half the sparkles, half the debris, no flora echoes.

### 33.4 Accessibility and readability
- Reduced motion: debris static, spore drift sparse and near-still; sparkles do not move (fade only). Existing behaviour unchanged.
- High contrast: telegraph/objective decals unchanged (orange threat rings). Creatures keep a bright pink rim and their species glow on the dusky ground; orange-yellow Skitter pustules use the species glow, so a telegraph (which drives that glow) still flashes the whole creature. Deposits stay the only saturated cyan objects (cyan sparks are reserved for Mycelite hits; decor crystal shards are small).
- Checked in `m4-mixed-telegraphs.png`, `m6-enemy-*-far.png` and `m6-hud-high-contrast-720.png` (recaptured): threat rings and telegraph decals read as before; the magenta creatures do blend more with magenta mushroom caps in a crowded garden than the old charcoal ones did (the pink rim and glow organs carry them). If the owner's playtest finds threats harder to spot, the first lever is `ANATOMY.chitinRim` (brighter / cooler rim) and the second is the cap colours in `BASALT_FUNGI`.

### 33.5 Commands run and results (2026-12-13, this branch)
```
npm test (mid-chunk)                                               → 44 files passed, 1 skipped; 407 passed, 1 skipped
E2E_QUALITY=default QA_ART=1 npx playwright test --trace off       → 65 passed, 2 skipped (QA-station opt-in), 41.8 min — Medium screenshots
```
Final gates: see §33.7.

### 33.6 What still differs from the reference (honest)
- **Fidelity**: the reference is a painterly, high-poly render with soft GI, subsurface glow and volumetric haze; SPOREFALL stays faceted low-poly with vertex colours, one shadowed sun and restrained bloom. Expect a "cousin", not a match.
- **Composition / density**: the reference packs huge mushrooms, arches and crystal walls into the foreground. Our placement (and therefore collision and navigation) is unchanged, so the first view is still open ground with a deposit, a few landmarks and denser ground cover; the towering mushrooms exist but are not always framed.
- **Crystals**: deposit sizes are gameplay (hit target, collision), so they did not grow to the reference's crystal walls; there is no real translucency/refraction (faceted emissive only).
- **Ground**: no texture detail, pebbles or cracks at the reference's scale; the backlit first view reads darker and browner-violet than the reference's lit purple-grey slope.
- **Neighbour worlds**: with the sun in front of the first view the neighbour worlds are mostly backlit (dark violet with rim); the reference's planetoids are lit and crowned with crystals and mushrooms. Their surface props stay the small landmark set.
- **Creatures**: only the Skitter got the pustules and maw (the reference's big walker is spider-shaped, which is the Skitter's silhouette; the Bulwark is the heaviest but keeps its armoured-plough shape and teal weakspot seams for gameplay readability). The Skitter is still ~1.2 m, smaller than the reference creature.
- **Tendrils**: the sky tendrils are the existing network strands (no new hostility mapping was needed); the reference's tendrils are thicker and brighter near the worlds.
- **Weapon**: the carbine is retinted, not remodelled; the readout shows a gauge, not "24/120".
- **Verification**: judged from headless SwiftShader captures only; bloom and colour on real GPUs/monitors are unverified.

### 33.7 Final gates (2026-12-13, idle machine, no bots or other load)
| Command | Result |
|---|---|
| `npm ci` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm test` | 45 files passed, 1 skipped; 411 tests passed, 1 skipped (adds `worldLook.test.ts`: rngKey pins geometry/collision, vein masks, flora echo rules, creature budgets) |
| `npm run build` | exit 0 (single-chunk size warning as before) |
| `npm run test:e2e -- --trace off` (suite default Low) | 58 passed, 9 skipped (opt-in QA-station + qa-art), 25.4 min; `quality.spec` Low 170 / Medium 214 / High 329 draw calls |
| `npm run package` | exit 0; `release/sporefall-itch.zip` 854.9 KiB zipped (3,046.1 KiB raw) |
- The Low suite rewrites `qa/screenshots/`; the committed set is the Medium recapture (§33.5), restored from git after the gate run.

### 33.8 Hand-off notes for chunk 16b (HUD restyle)
- The reference HUD: a top-left wordmark with an OBJECTIVES checklist panel; a centred "FUNGAL HOSTILITY" segmented magenta bar with an icon; top-right resource panel (icon + label + value rows); bottom-left chunky health (green) and stamina (segmented cyan) bars; bottom-centre weapon slots with weapon silhouettes and counts; contextual key-cap prompts ("E Mine Mycelite", "U Upgrade Shop") in rounded dark panels with a light key cap; italic, heavy damage numbers (white / yellow crit — already done here in CSS).
- Palette the world now uses (for HUD accents): magenta `#ff4fc4` / `#dc56c0`, orange `#ff8a26` / `#e8701c`, cyan `#2ef0f0` / `#b0ffff`, sky purple-black `#06030d`–`#150b26`, violet ambient `#4e4072`. HUD text must stay legible over bright magenta caps and the sun (top-left corner of the first view now has the sun in it — the current top-left HUD block sits over it in `m6-safehaven-fp.png`, still legible thanks to the text shadow, but a backing panel like the reference's would help).
- Keep: high-contrast stroke rules (`html.high-contrast …`), the crosshair keep-out ring for damage numbers, `ui.spec` overlap checks at 720/1080/small, and live key-binding labels.
- The carbine's on-gun screen is static; if 16b wants a live ammo readout on the gun, it needs a small dynamic texture or a DOM overlay projected to the gun (the HUD already shows the count).

## 34. Chunk 16c: world look 2 (density, front lighting, creatures, first-view composition)

Target: `docs/reference/target-look.png`. Owner review of 16a: palette right, but (1) too sparse, (2) too dark / backlit, (3) only the Skitter got the creature treatment and creatures blend into magenta mushrooms; make the reference's first view the goal for the Safehaven spawn. Constraints unchanged: everything procedural, no gameplay / collision / balance changes, HUD restyle is 16b.

### 34.1 Comparisons (`qa/screenshots/`, Medium, SwiftShader 1280×720)
- `m16c-compare-reference.jpg`: the reference next to the Safehaven first view (first contract `SURVEY-12` and `CONTRACT-7`), carbine fire at a Bulwark, a Skitter close-up and the sky with the neighbour worlds.
- `m16c-compare-before-after-1.jpg` (both first views, sky) and `m16c-compare-before-after-2.jpg` (Sporeling, Bulwark, Violet Lung): before = 16a (commit `691c540`), after = this chunk, same seeds and framing.
- `m16c-creatures.jpg`: all five species close up plus the high-contrast mixed-telegraph view.
- Every release screenshot (`m0`–`m6`) was recaptured on Medium with this chunk's code (§34.6).

### 34.2 What changed (all render-only)
- **Lighting** (`art/Lighting.ts`, `scene/RunWorld.ts`, `player/RadialCamera.ts`): the shadow-casting KEY is decoupled from the sun disc. The sun stays where 16a put it (in the top corner of the first view, sky disc + corona) and now drives a warm orange **rim** light (`sun-rim`, no shadows) that outlines silhouettes facing it. The key comes from behind the spawn camera over the shoulder opposite the sun (145° azimuth, 38° up; `RunWorld.keyDir`), so the spawn ground, creatures and the framed neighbour worlds are front-lit instead of black silhouettes. Ambient `#4e4072` → `#6a58a0`, violet sky fill 0.6 → 0.8 (+ night boost as before), key 2.3 → 1.85. The viewmodel key and the QA world framing follow `keyDir`. Safehaven's strata were lifted to a mid-purple (`#33294f` / `#71619f`), its fungus stalks toned down from near-white to pink-lilac.
- **Set dressing** (`world/SetDressing.ts`, `art/DressingModels.ts`, new): visual-only, NO collision, own RNG (`dressing`), so placement, collision, navigation and every other generator are untouched (unit-tested):
  - *Anchored* on every world: towering mushroom groves (6–9.5 m main stalk + companions, magenta families only), decorative crystal outcrops (rock plinth + tall frost-blue shards) and chunky rock piles with glowing veins / pods, rooted **inside the footprint of existing solid landmark clusters** (grove stalks ≤ 0.6 × footprint off-centre, outcrops / rock piles sized to spill ≤ 0.5 m past the footprint). Nothing new can be walked into in open ground; caps tower overhead.
  - *Framing* on the start world only: clusters inside the first view are dressed first (grove side = the side without the terminal, outcrop / rocks on the terminal side), then free slots fill the gaps: a near grove, horizon groves rising over the tiny planet's horizon, an outcrop + rocks, and crystals rising behind the terminal. Rules (`DRESSING_RULES`): no free tall piece within 17° of the view centre (the onboarding deposit ≈ 5 m ahead stays clear), the terminal bearing ±10° (+ the piece's angular size) stays clear up to 3 m past the terminal, reserved circles + 1.4 m, deposits + 2.2 m (decor crystals + 4 m), gameplay anchors + 1.8 m, springcaps + 1 m, existing solids + 0.6 m and the walking corridors (arrival / landing circles ↔ terminal, pads, heart, beacon, nearby deposits) ± 1.7 m.
  - *Ground veins*: glowing branching vein decals (flat two-band ribbons hugging the terrain, biome accent magenta with some cyan) creeping out of clusters and dressing pieces, around the spawn and scattered over every world; never in reserved circles (the arrival core keeps its inner 2.2 m) or within 0.8 m of a deposit.
  - *Meadows* (`world/FloraScatter.ts`): free glowing sprout patches (+ small fungi and pebbles) across open ground, appended after the 16a echoes (same instanced draws, Medium/High only).
  - Rendering: one CPU-merged planet-local mesh per material class on the active world (**3 draws**, no shadows), built as time-sliced steps inside the existing `PlanetView` job. Essential pieces (framing, a third of the anchored pieces and veins) come first in the index buffer, so **Low draws only that range** (`primitive.count`, live on quality change). Distant world views merge the groves / outcrops (far LOD: fewer segments, no small fry) into their existing landmark meshes (**0 extra draws**), so neighbour planetoids are crowned with mushrooms and crystals.
- **Readability of decorative crystals**: frost-blue / periwinkle shards (`DECOR_CRYSTAL`), taller and thinner than any deposit, rooted on rock, dimmer, no sparkles, no prompt, kept 4 m + footprint from every deposit. Mining deposits stay the only saturated cyan crystals (unchanged colour, sparkles and prompt).
- **Spawn composition** (`app/RunSession.ts`): first-view pitch −4.6° → −6.9° so more of the dressed ground is in frame; framed worlds (top ≤ 24°) stay inside the 65° FOV (`belt.spec` first-view visibility passes).
- **Creatures** (`art/EnemyModels.ts`, `fx/EnemyView.ts`): a vertex-alpha HOT band (0.925–0.975, `HOT_ALPHA` 0.95) marks self-coloured glow organs; the enemy material's emissive chunk (GLSL + WGSL) emits the vertex colour there and the species glow elsewhere, so every species carries orange-yellow spots / maws while keeping its signature glow and telegraph flare. Skitter: pustules + fanged maw (unchanged look, now HOT). Sporeling: hot cap speckles, hot spots on the pelvis, glowing spitter throat. Leaper: hot spots along the haunch, glowing maw between the needle mandibles. Bulwark: hot spots on the soft rear (reads "unarmoured" from behind), glowing maw under the plough. Nodekeeper: hot spots ringing the node bulb. Silhouettes unchanged. Triangles: Skitter 3,806, Sporeling 2,572, Leaper 1,876, Bulwark 3,006, Nodekeeper 3,942 (all < 4k).
- **Creature contrast**: `ANATOMY.chitinRim` `#d064b8` (pink) → `#a9b8ff` (cool periwinkle), so outlines separate from magenta caps and the purple ground. **High contrast** now also reaches the creatures: diffuse × 1.3 and organ / hot-spot glow × 1.6 (`EnemyView.highContrast`), on top of the existing threat decals.

### 34.3 Performance (draw calls, SwiftShader)
| View | Low | Medium (aim ≤ 250) | High |
|---|---|---|---|
| Safehaven first view (`quality.spec` / probe) | 172 (16a 170) | **218–220** (16a 214) | see §34.7 |
| Glass Reef, 3 weapons + Bulwark (`m6-fire-*`) | — | 227–241 (16a 231–246) | — |
| Belt overview / title | — | 104 / 35 (unchanged) | — |
| Heart views / escape | — | 199–217 / 74–149 | — |
- Cost: +3 draws on the active world (merged dressing), +0 on distant worlds; the meadows join existing instanced draws. Dressing triangles ≈ 17–45k per world on Medium (≈ 6–16k essential range on Low); distant views add ≈ 2–8k per world (far LOD). No new shadow casters.
- Frame time: headless SwiftShader is noisy (median ≈ 200–300 ms per frame on Medium for both 16a and 16c at the first view and the terminal; no consistent difference measured). Real GPUs unmeasured.
- Low stays light: essential dressing only, no meadows / echoes, half the debris, no spore drift, no bloom.

### 34.4 Accessibility
- Reduced motion: nothing new moves (dressing and veins are static).
- High contrast: creatures brighter with stronger organ glow (above); threat / objective decals unchanged. Checked in `m4-mixed-telegraphs.png`, `m6-hud-high-contrast-720.png` and `m6-enemy-*-far.png`.
- Decor crystals vs deposits: see §34.2 (colour, shape, placement, no sparkles).

### 34.5 Commands run and results (2026-12-13, this branch)
```
npm test (mid-chunk)                                               → 45 files passed, 1 skipped; 418 passed, 1 skipped
E2E_QUALITY=default QA_ART=1 npx playwright test --trace off       → 62 passed, 2 failed, 2 skipped (48.5 min) — Medium screenshots
E2E_QUALITY=default npx playwright test enemies.spec upgrades.spec → 7 passed (the two failures above, rerun)
```
- The two Medium failures were timeouts in SwiftShader (run start overlay > 10 s; player speed not under 0.5 m/s within 5 s after releasing W). Both passed on the immediate rerun and both screenshot sets they write were recaptured by it. They are timing flakes of the slow software renderer at Medium, not logic failures, but they did not occur in 16a's Medium run, so the heavier Medium scene may make them more likely.

### 34.6 What still differs from the reference (honest)
- **Fidelity**: still a faceted low-poly cousin of a painterly render — no GI, subsurface, volumetrics or texture detail. Mushroom caps read as flat lit colour, stalks as smooth tubes; the reference's ribbed, translucent caps and gnarled roots are not reproduced.
- **Density / composition**: much denser, and the first view is now framed by groves on one side and the terminal plus crystals on the other, but the corridor and clearance rules (deposits, terminal sight line, walking routes) keep the centre and the terminal side fairly open; the reference packs crystal walls and boulders right into the foreground corners. On a 18 m planet the horizon is ≈ 7.5 m away, so "far" framing pieces rise over the horizon rather than receding into a valley as in the reference.
- **Visual-only start-world framing**: a few free framing pieces (the near grove, horizon groves, an outcrop / rock pile) stand in open ground with no collision. They are kept off every route and target, but a player who walks to one can pass through it. Anchored pieces sit in existing collision.
- **Crystals**: decorative crystals are deliberately frost-blue, not the reference's cyan, so mining targets stay unambiguous. Deposit sizes are gameplay and stayed small.
- **Ground**: veins and meadows add glow, but the ground is still flat-shaded facets without pebble / crack texture; the reference ground is darker and more detailed.
- **Lighting**: the key light no longer matches the visible sun direction (the sun is a rim light) — an art-directed cheat like the reference's; on other worlds and the night side the lighting varies as before.
- **Creatures**: hot spots and maws on every species, but they are small relative to the reference's huge glowing-spotted spider; the Skitter is still ≈ 1.2 m.
- **Arches**: the reference's arch with a big glowing pod is only approached by 16a's arch pods; no new arch geometry.
- **Verification**: headless SwiftShader captures only; colours and bloom on real GPUs and monitors are unverified.

### 34.7 Final gates (idle machine)
| Command | Result |
|---|---|
| `npm ci` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm test` | 45 files passed, 1 skipped; **418 tests passed**, 1 skipped (adds 7 chunk-16c tests in `worldLook.test.ts`: dressing determinism / no collision, budgets, anchoring + spill, clearances incl. first view and terminal, arc distance, decor crystal colour, creature hot spots) |
| `npm run build` | exit 0 (single-chunk size warning as before) |
| `npm run test:e2e -- --trace off` (suite default Low), 1st run | 53 passed, **3 failed**, 9 skipped (25.1 min): `transfer.spec` E05, `ui.spec` E13 (Nodekeeper target not reached), `upgrades.spec` E04 (speed not < 0.5 within 5 s) — all three are among the last specs of the suite and all passed when rerun on their own (7/7 and 2/2) |
| `npx playwright test --trace off` (same build, idle machine), 2nd full run | **58 passed, 0 failed, 9 skipped** (26.3 min); `quality.spec` Low 171 / Medium 220 / High 327 draw calls |
| `npm run package` | exit 0; `release/sporefall-itch.zip` 860.3 KiB zipped (3,060.3 KiB raw) |
- Honest note: the first full Low run and the Medium QA run each had timing failures late in the suite that the 16a runs did not have; every one passed on rerun and the second full run was green. The heavier scene (≈ +20–45k dressing triangles per world in SwiftShader) may make the slow software renderer's late-suite timeouts more likely; real-GPU cost is unmeasured. If it recurs in CI, the first lever is chunking the merged dressing mesh for frustum culling (it is one planet-wide mesh per class today), the second is trimming the vein / grove triangle counts.
- The Low suite rewrites `qa/screenshots/`; the committed set is the Medium recapture (§34.5), restored from git after the gate runs.

### 34.8 Notes for chunk 16b (HUD restyle)
- The first view now has bright content in all four corners: the sun (top corner on the sun side), towering magenta / orange caps on the grove side (often the top-left, where the current status block sits), the terminal on the other side, glowing grass at the bottom. Every HUD block needs a backing panel like the reference's (dark translucent, rounded) — text shadows alone will not hold over orange gills and lit caps.
- Palette now in the world: magenta `#ff4fc4` / caps `#9c2476`–`#f05ab8`, orange gills `#ff8a2c` / `#ffa040`, hot spots `#ffc24a` / `#ffb347`, deposit cyan `#2ef0f0` / `#b0ffff`, decor crystal frost-blue `#4d6cf0` / `#9cb8ff`, creature rim periwinkle `#a9b8ff`, violet ambient `#6a58a0`, purple ground `#33294f`–`#71619f`. Keep HUD cyan for resources / prompts (it matches deposits), avoid frost-blue for interactables (it now means "decoration").
- The spawn pitch is −6.9°: the reference's HUD layout (objectives top-left, hostility bar top-centre, resources top-right, weapon slots bottom-centre) should be checked against `m3-safehaven-first-view.png`, not the 16a captures.
- Keep the high-contrast rules (`html.high-contrast …`) and the new creature high-contrast cue in mind if 16b adds an outline or threat-marker option.

## 35. Chunk 16b: HUD restyle toward the target look

Target: `docs/reference/target-look.png` (HUD layout and panel language). Owner decisions: restyle only, no new mechanics, no invented currencies / grenades / reserve ammo — show only real data; everything procedural (CSS, inline SVG drawn in code, the existing system-font stack). Also fixes the 16c leftover (walk-through framing set dressing).

### 35.1 Comparisons (`qa/screenshots/`, Medium, SwiftShader)
- `m16b-compare-reference.jpg`: the reference next to the restyled HUD — Safehaven first view, carbine combat with damage numbers, the terminal key-cap prompt, the harvest notices, the extraction countdown and high contrast.
- Every release screenshot (`m0`–`m6`, `m16b`) was recaptured on Medium with this chunk's code (§35.6). The 16a / 16c comparison sheets are kept as history.

### 35.2 What changed (layout, `ui/UIManager.ts`, `ui/styles.css` "chunk 16b" block)
- **Panels**: every HUD block sits on a dark translucent rounded backing with a thin violet edge (`.hud-panel`, `rgba(11,8,26,0.66)`, 8 px radius). Text shadows remain as a second layer over bright caps / the sun.
- **Top-left**: italic heavy `SPOREFALL` wordmark with a magenta spore-splat accent (`icons.ts` `wordmarkSplat`, original vector), above an **OBJECTIVES** panel: reticle icon + header with the three heart pips (outline = intact, filled = harvested); a checklist driven by the real contract — row 1 is the live objective title (`RECOVER 3 CORES • 0/3` → `FUNGAL HEARTS • n/3`, checked at 3/3), row 2 `EXTRACT AT THE BEACON` (dimmed until the beacon is armed, checked when boarded); the guidance line (`NEAREST HEART …`, tendrils, waves, beacon route) below; a footer with the world name, the ACTIVE clock and the seed / difficulty (moved here from the top-right). `SPOREFALL / ` stays in `.hud-world`'s text as visually-hidden text (screen readers / tests), since the wordmark already shows it.
- **Top-centre — FUNGAL HOSTILITY** (`ui/HostilityHud.ts`). Mapping chosen and documented in the file: the segmented magenta **bar is the active world's LOCAL ALARM** (0–100): the four band segments (Dormant / Alert / Agitated / Hostile) are each drawn as three slanted ticks (12 visible segments), partially filled, hotter magenta per band, the Hostile band hatched; the band NAME + value are in the header. The **GLOBAL RESPONSE** tier (belt-wide, monotonic, raised by harvested hearts) is the row under the bar — three diamond pips + `GLOBAL RESPONSE: <TIER>` — not part of the bar, because it is a different quantity (enemy HP / damage multipliers) and folding it into one number would hide both. The alarm-reason line (`DEPOSIT +9`, `VEIN SEVERED −12`) shares that row on the left. The local alarm left the top-left column (no duplicate). Encounter / holdout status and the notification queue stack below the panel as before.
- **Top-right — resources** with icon rows, real counters only: **MYCELITE** (the only currency; flash on gain kept), **CORES n/3** (harvested hearts), **KILLS** (run-wide kills, `Gameplay.killsBySpecies`). No reserve ammo, grenades, spores or scrap.
- **Bottom-left — vitals**: chunky rounded **green HEALTH** bar with the big current value + `/max`, cyan **SHIELD** bar, then a slanted **segmented blue DASH** bar with `DASH READY` / `DASH 1.2s`. Tags (`LOW`, `REGEN`, `DOWN`) and low-HP red unchanged. Health now sits above shield like the reference.
- **Bottom-centre — weapon slot cards 1/2/3** (`ui/CombatHud.ts`): slot number, the weapon's procedural side silhouette (`weaponIcon`), the equipped card outlined + underlined in the weapon's accent, unbought weapons shown dimmed and greyed with a lock glyph (all three slots always visible). The onboarding reminder moved above the cards.
- **Bottom-right**: weapon name + magazine `24 / 24` (big cyan numerals like the reference's gun screen; amber when low) with the reload bar, and a **`[TAB] BELT MAP`** key chip — the reference's `[U] Upgrade Shop` chip mapped to a real action that has a key (the map). There is no upgrade-shop key (terminals are in-world), so the terminal prompt carries that style instead (`[E] UPGRADE TERMINAL`).
- **Key-cap prompt chips** (`ui/keycaps.ts`): every prompt / hint written as `KEY — ACTION` (pads, terminal, heart / beacon / shuttle, flight steering, onboarding hints, reload / fire) renders as `[KEY] ACTION` with a drawn white key cap; `HOLD` stays as a small word before the cap. The key text comes from the LIVE bindings (as before), and the element's text content is unchanged (the ` — ` stays as visually-hidden text), so screen readers and every existing text assertion read the same string. New: aiming at a deposit in beam range shows `HOLD [RMB] MINE MYCELITE` in the target bar (live `mine` binding; suppressed while the onboarding hint already says it). The three status lines that hard-coded `E` (`HOLD E AT THE HEART…`, `(E AT THE RAMP)`, the objective's `HOLD E AT THE HEART`) now use the live interact label.
- **Consistency (cheap)**: notices, the contract status, target bar, prompts and hint share the panel / white-edged chip look; menus (`.panel`: pause, settings, How to Play, credits, new contract, results, map, terminal) get the rounded violet-edged panel and rounded buttons; the title and loading wordmarks are italic heavy with the splat accent on the title. Crosshair, hit markers, damage numbers and their keep-out ring, world markers and boss / heart status unchanged.
- **Test probe**: `snapshot().ui.weapon.chips` lists owned weapons as before (now filtered by `.locked` since locked slots are visible). `ui.spec` overlap check adds `.hud-brand`, `.hud-resources`, `.hud-slots`, `.hud-keychip` to the checked blocks.

### 35.3 Set-dressing collision fix (16c leftover)
- 16c's free start-world framing pieces (near grove, horizon groves, outcrop / rock pile not rooted in an existing cluster) were visual-only, so a player could walk through them. They now get **simple static collision** (`SetDressing.framingColliders`): a collar sphere at the foot and, for groves / outcrops, a stalk / shard capsule. `buildCollision` plans the same dressing (same layout, seed, RNG — `PlanetView` draws the identical plan) and registers the shapes on the PROP layer (owner `dressing`) **before the navigation graph is built**, so wildlife routes around them; shots stop on them like other rocks. Anchored pieces need nothing (they stand inside existing solid clusters). Only the start world is affected.
- Safety: the framing rules already keep free pieces ≥ reserved radius + 1.4 m, ≥ 1.8 m + r from gameplay anchors, and off the walking corridors; validation, nav connectivity and spawn checks pass (unit tests, all start worlds of four seeds; `planet.test` 30-seed nav sweep unchanged).
- Tests (`worldLook.test.ts`, "chunk 16b"): every free framing piece stops a walking player capsule ≥ 0.7 m from its base (verified failing with the colliders disabled); start worlds stay valid with the main nav component > 90 %, every reserved site and anchor reachable from the arrival, and no spawn anchor inside a dressing collider.

### 35.4 Accessibility
- **High contrast**: every backing turns solid black with a 2 px white edge (panels, slot cards, chips, wordmark); the equipped slot is yellow-outlined; the alarm bar uses the existing yellow / orange-striped / red-white hatched fills; key caps stay black on white. Checked in `m6-hud-high-contrast-720.png`.
- **Reduced motion**: nothing new animates (no transitions or pulses added).
- **No colour-only information**: objectives use a drawn check mark, slots a lock glyph + dimming, hostility the band name + hatching, cores `n/3` text + pip shape.
- **System messages toggle, keyboard-only menus, live key labels**: unchanged paths; key caps read the live bindings (`ui.spec` E11 remap test passes).

### 35.5 Commands run and results
(final gates in §35.7)
```
npx vitest run tests/unit/worldLook.test.ts   → 13 passed (2 new), the collider test fails with the colliders disabled
npx playwright test ui mining player run enemies upgrades hostility (Low) → 31 passed (15.6 min)
E2E_QUALITY=default QA_ART=1 npx playwright test --trace off (Medium, final code) → 63 passed, 2 failed, 2 skipped (41.1 min)
  failures: qa-art "heart states, extraction, escape" (holdout not reached in time) and upgrades.spec E04 —
  the same SwiftShader timing flakes as 16c; both passed on the immediate rerun (3/3), whose captures are committed
```

### 35.6 What still differs from the reference (honest)
- **Data**: the reference shows three currencies (Mycelite / Spores / Scrap), grenades and reserve ammo (`24 /120`); the game has one currency and magazines only, so the resources panel shows Mycelite, cores and kills, the slot-3 card is the Arc Driver (not a grenade count) and the ammo readout is `24 / 24`.
- **Ammo placement**: the reference draws ammo on the gun's own screen; ours is a HUD readout bottom-right (the viewmodel screen is not a live texture).
- **Typography**: still the system font stack (no bundled font); the wordmark is italic heavy system display type with a vector splat, not the reference's custom chrome lettering.
- **Upgrade chip**: no `[U] Upgrade Shop` (no such action); the belt-map chip and the terminal prompt carry that style.
- **Prompt placement**: prompts stay in the below-crosshair column, not floating beside the target object like `[E] Mine Mycelite` in the reference.
- **Scale**: the reference's HUD is drawn larger relative to a 1672 px frame; ours keeps the chunk 13 safe margins and type clamps so 1024×640 still fits without overlap.
- **Verification**: headless SwiftShader captures and the automated overlap check only; no human has looked at it on a real display.

### 35.7 Final gates (idle machine, final code incl. §36)
| Command | Result |
|---|---|
| `npm ci` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm test` | 46 files passed, 1 skipped; **424 tests passed**, 1 skipped (+2 collider tests in `worldLook.test.ts`, +4 in `detail.test.ts`) |
| `npm run build` | exit 0 |
| `npm run test:e2e -- --trace off` (Low) | **58 passed, 0 failed, 9 skipped** (27.0 min); `quality.spec` Low 172 / Medium 220 / High 327 draw calls |
| `npm run package` | exit 0; `release/sporefall-itch.zip` 866.4 KiB |


## 36. Detail pass: High quality toward the reference (owner requests during 16b)

Owner feedback on the 16b captures: "increase the polygon count for everything. Stop holding back", then "I want high settings to match the reference". Implemented as **geometric detail levels tied to the quality preset** (`src/art/Detail.ts`): **High → `high`**, Low / Medium → `base` (the 16c geometry). The level is set when a contract starts (and at boot for the title backdrop) and is fixed for the contract; changing quality mid-run applies from the next contract. Model, dressing, creature and terminal caches are keyed by level. Collision shapes are analytic and identical at every level, and the High-only look changes are visual only, so gameplay never depends on quality.

Why tiered: with the dense geometry on every preset, the headless SwiftShader suite (which renders on Low, and the QA captures on Medium) slowed so much that 12 Medium specs timed out (landing, holdout, iframe boot …). Low / Medium also serve weak machines.

### 36.1 What the High level changes
| Area | base (Low / Medium) | high |
|---|---|---|
| Planet terrain (active world) | geodesic f = 32 → 20,480 tris (18 m world) | **f = 64 → 81,920 tris**; facet-normal blend 0.32 → 0.55 |
| Planet terrain (distant LOD) | f = 11 → 2,420 tris | **f = 20 → 8,000 tris** |
| Terrain surface | exactly on the height function | + visual-only **micro-relief** ≤ ±7 cm; **darker** (× 0.74) and **grainier** (per-facet value ±13 % instead of ±3.5 %) ground |
| Lathe (caps, stalks, springcaps, columns …) | authored profile, N segments | **2× segments**, each profile span **spline-subdivided ×3** (rounded caps) |
| Fungi | 16c colours | **glowing** gills (× 1.22), luminous caps (rim / crown emissive × 1.8), **magenta stalks with bright vein stripes** |
| Boulders (rocks, arches, plinths, rock piles) | 80 faces | **320 faces** (coarse shape + fine relief) |
| Creatures (`ellipsoid`, `limb`) | Skitter 3,806 tris | **2× segments / rings / sides** — Skitter ≈ 12.4k, every species < 16k |
| Viewmodel | Rivet Carbine < 10k | round parts 2× — ≈ 10.9k (< 22k) |
| Crystals / tube flora | as 16c | +1 side / 2× segments |
| Ground scatter | 16c echoes + meadows | + **rubble fields** (pebbles up to 2.2×) and extra glowing meadows |
| Merged set dressing / distant worlds | ≤ 60k per world / ≤ 300k | ≤ 300k per world / ≈ 500k |

On every level (no triangle cost): ruffled cap rims, ribbed gill undersides and fluted, knobbly stalks (lathe `ruffle` / `ribs` / `knobs`).

### 36.2 Tests
- All original budget tests are unchanged and apply to the base level (terrain 8k–20k, enemies < 4k, viewmodel < 10k, decor ≤ 400, dressing < 60k, distant ≤ 2,880 terrain tris, render vertices exactly on the height function, belt time-to-play < 25 s).
- New `tests/unit/detail.test.ts`: only High selects `high`; high terrain 81,920 / 8,000 tris within ±micro-relief of the collision height; high models denser and within the high budgets (enemies < 16k, viewmodel < 22k, crystals ≤ 900, decor ≤ 2,000); high dressing < 300k per world; switching back to base returns the exact base models (caches never mix levels).
- Time slicing: the merged dressing build is split into shorter steps and terminal meshes are cached per level.

### 36.3 Honest assessment
- High is clearly closer than 16b (rounded ribbed caps that glow, darker gritty ground with rubble, denser creatures), but it does not match the reference. The remaining gap is mostly **materials and lighting** (texture detail, subsurface glow, contact shadows, volumetrics) and **composition** (dark foreground boulders and crystal walls in the corners, a lower camera over a wider valley); polygon count is no longer the limiting factor.
- Costs on High: draw calls unchanged (303–327); triangles roughly 3–4× on the active world and ~500k across the distant worlds. Unmeasured on real GPUs (headless SwiftShader only).


## 37. Chunk 17: global rendering and geometry quality audit

Owner request: a global audit of rendering and geometry quality — tessellation, smooth normals and seams, anti-aliasing through the whole pipeline including post, native resolution / DPR, PBR materials, emissive colour, bloom / exposure / tone mapping, AO and contact shadows, organic geometry instead of stretched primitives, LOD — applied through shared factories, material definitions and rendering systems, investigated before fixing, each cause validated on its own. Not "more bloom, more lights". Gameplay, collision, placement and balance unchanged.

Method: a deterministic capture spec (`tests/e2e/render-audit.spec.ts`, `RENDER_AUDIT=1`: seeded run `CONTRACT-7`, scenario hooks, **frozen simulated time** (`freezeTime`), creatures frozen at spawn, fixed framing; writes `qa/render-audit/<tag>/<quality>-<scene>.png` + `stats.json` with draw calls, scene triangles, canvas backbuffer vs CSS size and a SwiftShader frame time), test-build-only per-cause switches (`localStorage['sporefall.renderDebug']`: SMAA, sharpening, scale, tone mapping, exposure, bloom, shadow bias, and geometry `normals` / `organic` / `floor` / `ao`), so one build can be captured with each fix turned off. The raw PNGs are git-ignored; the stats and the comparison sheets (`qa/screenshots/m17-*.jpg`, built by `scripts/render-audit/compose.mjs`) are committed. All captures are headless Chromium + SwiftShader at 1280×720 (no GPU here); see 37.7 for what that does and does not prove.

### 37.1 Audit: the real pipeline, before any fix (commit `8b0dbee`)

**Pipeline as built (traced in the engine source, PlayCanvas 2.24.4):**
- **Device**: `new Application(canvas, { antialias: true, powerPreference: 'high-performance' })` (`src/app/GameApp.ts:272`) → a 4× multisampled *backbuffer*. `FILLMODE_FILL_WINDOW` + `RESOLUTION_AUTO`; the canvas is `CSS × min(maxPixelRatio, devicePixelRatio)` (`graphics-device.js resizeCanvas`).
- **Resolution**: `applySettings` set `maxPixelRatio = effectivePixelRatio()` = `min(dpr, cap) × renderScale` (`GameApp.ts:681-683`), so the render scale **shrank the canvas**: 921×518 on Low and 1152×648 on Medium at 1280×720 CSS (measured, `stats.json`), upscaled by the browser compositor — the whole frame, viewmodel included. Only `window.resize` re-sized; a devicePixelRatio change (zoom, other monitor) never re-evaluated the ratio (it was only recomputed when *quality* changed).
- **Low**: no CameraFrame; the camera tone-maps itself (ACES) straight into the MSAA backbuffer → every mesh rasterised at 4× samples.
- **Medium / High**: `CameraFrame` with `rendering.samples = 1` (`RenderQuality.ts:77`): scene → single-sample RG11B10F HDR target → bloom → compose (ACES) → backbuffer. **No anti-aliasing of the world at all**; the backbuffer's MSAA only touched the compose quad.
- **Viewmodel**: a second camera (`RadialCamera.ts:86-100`, priority 1) drew *after* the compose pass directly into the backbuffer with its own ACES: MSAA gun over an aliased world, no bloom on the gun's emissives, two tone-mapping paths.
- **Tone mapping / exposure**: ACES fit (Narkowicz) everywhere, `scene.exposure = 1`.
- **Bloom**: Medium 0.022 @ threshold 0.85, High 0.028 @ 0.8. The engine pre-filter uses a soft knee of `threshold × 0.5` (`frame-pass-bloom.js:137-138`) → anything above ~0.43 linear fed bloom.
- **SSAO** (High): `SSAOTYPE_LIGHTING`, needs the depth **prepass** (≈ 100 extra draws, 0.64 ms on the RTX).
- **Shadows**: one directional key, PCF3 (PCF5 High), 1024×1 / 2048×2 / 2048×2 cascades, `shadowBias 0.25`, `normalOffsetBias 0.06` (`Lighting.ts:71-82`).
- **Lights**: key 1.85 (specular), sun **rim 0.85 with specular** (`Lighting.ts:94`), sky fill + view fill (no specular), violet ambient; no environment map (no reflections).

| # | Symptom (seen in `qa/render-audit/00-before/*`) | Root cause (file:line at `8b0dbee`) | Fix | Validation |
|---|---|---|---|---|
| A1 | Jagged grass blades, stalks, crystal and cap edges on Medium / High | CameraFrame `rendering.samples = 1` (`RenderQuality.ts:77`): world rendered single-sample, AA lost in the offscreen HDR target | SMAA (engine `SmaaEffect`) on the HDR frame, every preset (F1) | ×3 crops no-AA / SMAA / SMAA+CAS / scale 1 (`m17-aa-isolation.jpg`) |
| A2 | Gun edges different from the world; gun never blooms; separate tone curve | Viewmodel camera renders after compose straight to the backbuffer (`RadialCamera.ts:86-100`) | `ViewmodelPassEffect`: viewmodel rendered *inside* the HDR frame (post-scene pass, own camera / FOV / lights / depth clear) | viewmodel present and AA'd in every capture; one tone map |
| A3 | Soft, smeared frame on Low / Medium | Render scale applied to the **canvas** (`GameApp.ts:682`): 921×518 / 1152×648 backbuffer upscaled by the browser | Native backbuffer (`CSS × min(dpr, cap)`); 3D scale as `renderTargetScale` inside the frame | `stats.json` canvas 921 / 1152 → 1280 at 1280 CSS |
| A4 | Wrong resolution after zoom / monitor change | DPR only re-read when *quality* changed (`GameApp.ts:680`) | `resize` + `matchMedia('(resolution: Ndppx)')` → `syncPixelRatio()` | code path + packaging iframe / fullscreen specs |
| A5 | Low barely faster than Medium on the Iris Xe; post-off *slower* (GPU_QA §5.2) | `antialias: true` (`GameApp.ts:272`) → Low rasterises every mesh into a 4× MSAA backbuffer | `antialias: false`; Low uses the HDR frame + SMAA, no bloom | SwiftShader Low first view 550 → 233 ms/frame, 13-scene mean 177 → 158 ms (relative only) |
| T1 | Emissives drift to yellow / white, crystal tops white | ACES fit (`RenderQuality.ts:76`, `RadialCamera.ts:77/97`, `TitleBackdrop.ts:264`) rotates hue as values brighten | `TONEMAP_NEUTRAL` + exposure 1.5 (F2) | hue table below; bright-pixel saturation 0.55 → 0.62, 0 % clipped |
| T2 | Haze / glow over plain lit caps, stalks, ground | Bloom threshold 0.85 with a 0.5× soft knee (`RenderQuality.ts:42-46`) | thresholds 1.6 (Medium) / 1.5 (High): only emissives bloom | threshold 0.85 / 1.6 / 2.2 A/B (`m17-tonemap-bloom.jpg`) |
| M1 | "Shiny plastic primitives": wide hot highlights on stalks, caps, creatures; materials told apart by colour only | Each module set its own gloss 0.16–0.8 at full dielectric F0 (`MaterialLibrary.ts:56`, `EnemyView.ts:201`, `ContractView.ts:52`, `TitleBackdrop.ts:44`, `Viewmodel.ts:88`, `FxSystem.ts:154`, `EnvironmentView.ts:82/117`, `Debris.ts:82`, `NetworkVisuals.ts:88`); the rim light added a grazing specular lobe (`Lighting.ts:94`) | One shared table (`art/Surfaces.ts`: gloss + specularity factor per surface class) applied to every lit material; rim light diffuse-only (F3) | before / after crops; materials distinguishable (rock matte, wax sheen, chitin satin, crystal crisp) |
| N1 | Ruffled cap rims, knobbly stalks and bent stems shade as if smooth and straight | Lathe normals from the *undisplaced* profile; ruffle / knobs / wobble / bend move positions only (`ProceduralModels.ts:202-265`) | `GeoBuilder.smoothNormals` (area-weighted, welded seams) after displacement (F4) | close-up crops; normal unit test |
| N2 | Creature bodies with jitter shade lumpy-wrong; tapered tubes shade as cylinders | Ellipsoid jitter (`EnemyModels.ts:131-183`) and tube taper (`BiomeModels.ts:24-65`) never updated the normals | same shared recompute | crops |
| N3 | High ground = salt-and-pepper checkerboard; micro-relief barely shades | per-triangle hash grain (±13 %) and facet blend 0.55 at f = 64; analytic normal ignores the visual micro-relief (`PlanetGeometry.ts:375-401`) | coherent noise grain, facet blend 0.22 on the dense mesh, normals from the displaced mesh (F4) | `high-*` crops |
| G1 | Creature legs, claws, fangs, mycelium strands = stretched flat-shaded boxes | `limb()` = flat tapered prism; `claw` / `strand` = chains of separately capped prisms (`EnemyModels.ts:186-231`) | shared `art/Organic.ts` sweep: taper, bulge, bow, domed caps, smooth normals, no hidden joint caps (F5) | crops; creature budgets (< 4k base) still met |
| G2 | Octagonal cap / stalk silhouettes close up | lathe / tube segment counts authored per call, independent of size (8–18) | size-aware segment floor for prominent curved meshes, without changing RNG draws (F5) | triangles per preset |
| O1 | Props float on the ground; no contact darkening except terrain cavity | AO only baked in terrain colours (`PlanetGeometry.ts:337-363`); SSAO High only | baked contact AO in the shared model finish (`withContactAO`) on every preset (F6) | crops; no extra draws |
| S1 | No visible contact shadow under creatures / props | `shadowBias 0.25`, `normalOffsetBias 0.06` sized for 1024 texels (`Lighting.ts:78-79`) | bias scaled per preset; High 4096 × 3 cascades (F6) | crops; draw calls |
| L1 | On High, a distant world's "mid" LOD was coarser than its "far" LOD | `midLodFrequency` fixed at 19 (`LandmarkMerge.ts:21-23`) while High's far LOD is f = 20 | mid LOD follows the detail level (F7) | unit test |
| C1 | (found while recording) High built different collision than Low / Medium | `boulder()` fine relief and per-face shade, and `lathe()` wobble drew extra values from the model RNG at the high level | extra draws from a local generator (commit `1b9…` "collision identity") | `collisionIdentity.test.ts`: High digests now equal the recorded base digests |
| H1 | First creature / first shot stall (GPU_QA §3.3) | materials created lazily: the first creature compiles 2 programs (forward + shadow), the first shot 1 (probe) | shader warm-up behind the deploy (F8) | `sceneStats().shaders` per event: before / after |

### 37.2 Fixes, one cause at a time (commit → change → validation)
Every fix went through shared code (factories, surface table, frame pipeline), never per-object overrides. "Δ draws / Δ tris" are means over the captured scenes (Low / Medium / High), from the capture of that step against the previous one (`node scripts/render-audit/delta.mjs <a> <b>`); triangles are scene content (enabled layers, instanced counts), not a GPU counter.

| Fix (commit) | Change | Validation (same seed, frozen time, framing) | Δ draws L / M / H | Δ scene tris L / M / H |
|---|---|---|---|---|
| C1 collision identity (`collisionIdentity.test`) | RNG for `boulder` fine relief and `lathe` wobble drawn per *authored* element / from a local generator | 4 digests (models + every planet collision world of two belts, base + high) recorded from `8b0dbee`; High now equals base | 0 | 0 |
| F1 AA + resolution | `antialias:false`; native backbuffer; HDR frame + SMAA on every preset; viewmodel inside the frame; DPR media-query resync | `m17-aa-isolation.jpg` (no SMAA / SMAA / SMAA + CAS / scale 1); canvas 921 / 1152 → 1280 px at 1280 CSS | +3 / +2 / −1 | 0 |
| F2 tone mapping + bloom | Neutral, exposure 1.5, thresholds 1.6 / 1.5 | `m17-tonemap-bloom.jpg`; bright-pixel saturation 0.555 → 0.605 (Medium first view), 0 % clipped; hue table below | +2 / 0 / −3 | 0 |
| F3 surfaces | `art/Surfaces.ts` for every lit material; rim light diffuse-only | `m17-materials.jpg` | 0 / +1 / 0 | 0 |
| F4 normals | `smoothNormals` after displacement; terrain normals from the displaced High mesh; coherent grain, High facet 0.22 | `m17-normals.jpg` (switch off / on, one build); seam unit test | 0 | 0 |
| F5 organic + tessellation | `art/Organic.ts` sweeps for limbs / claws / strands; `curvedSegments` floor (multiples of the authored count) | `m17-organic.jpg`, `m17-tessellation.jpg` (switches); creature budgets | see 37.6 | see 37.6 |
| F6a contact AO | `withContactAO` on every prop / dressing model (RGB only) | `m17-contact-ao.jpg` (switch) | 0 | 0 |
| F6b shadows | bias per preset; High 4096 × 3 cascades / 60 m | `m17-shadows.jpg` (old bias vs new, one build): no acne in any capture, but **no visible gain in these views** either — the key light sits behind the spawn camera, so shadows fall away from the viewer; tighter bias is kept for the sharper High cascades | High +~38 (cascades) | 0 |
| F7 LOD | mid LOD keeps the 19 : 11 ratio to the far LOD | unit test (mid > far at both levels; base unchanged 19) | 0 | High: neighbour worlds < 175 m 7.2k → 24.5k each |
| F8 shader warm-up | species views + muzzle flashes drawn sub-pixel for 3 frames once the run camera renders | hitch probe: programs compiled at first creature 2 → 0, first shot 1 → 0, first trip 1 → 1 | 0 | 0 |
| F9 dynamic resolution | `DynamicResolution` on Medium / High (lowers the 3D scale only under sustained slow frames) | unit tests (holds at 60 fps, drops at 30 fps, recovers, ignores hitches) | 0 | 0 |
| F10 software rasteriser + briefing clock | SMAA auto-off when `UNMASKED_RENDERER` is a software rasteriser, and Low there skips the HDR frame entirely (QA / audit captures force SMAA and the frame on); briefing countdown on wall-clock time | The Medium QA run slowed past six timeouts (SMAA ≈ 100–250 ms/frame on SwiftShader, measured: Medium first view ~200 ms without vs ~320–480 ms with); after the fix the four reproducible failures pass. The briefing bug was pre-existing: its "auto-advances within 7 s" counted the clamped 0.1 s frame delta, so on a slow device it lasted 20+ s | 0 | 0 |
| Harness | Windows fixes from GPU_QA §2 (E02 cursor before lock, reduced-motion settle, vitest workers ≤ 4, worldLook single expect) | suites green here; no assertion weakened | — | — |

**Tone mapping evidence** (authored colour × its emissive intensity, linear, through each curve; hue in degrees):

| Emissive | Authored hue | ACES fit (before) | Neutral (after) |
|---|---|---|---|
| Magenta cap rim `#ff4fc4` × 1.6 | 322 | 306 (−16) | 322 |
| Gill orange `#ff8a2c` | 27 | 41 (+14) | 26 |
| Hot spot `#ffc24a` × 2.2 | 40 | 55 (+15) | 37 |
| Sporeling lime `#b8ff40` × 1.6 | 84 | 67 (−17) | 84 |
| Crystal cyan `#2ef0f0` | 180 | 180 | 180 (top facets keep their colour instead of washing to white, `m17-tonemap-bloom.jpg`) |
| Mid-grey 0.18 | — | 0.55 (lifted) | 0.41 at exposure 1 → exposure 1.5 restores the mean frame brightness (Medium first view luminance 50.1 → 46.1 / 255 sRGB) |

**Rejected on evidence**: CAS sharpening (0.35) on the upscaled 0.9× image re-created the stair-steps SMAA removed; MSAA on the HDR target (the engine invalidates the multisampled colour after the scene pass's resolve, so the viewmodel pass could not draw into it, and MSAA misses shading aliasing on this faceted art); `SSAOTYPE_COMBINE` (would darken the viewmodel and emissives, since it multiplies the final colour); bloom threshold 2.2 (no visible gain over 1.6).
### 37.3 Style decision per asset class (crisp facets vs smooth)
SPOREFALL stays stylised low-poly. Faceting is kept where it reads as *material*, smoothed where it read as *noise* or as a cheap primitive:

| Asset class | Decision | Why |
|---|---|---|
| Rocks, boulders, slabs, arches, debris | **Crisp facets** (flat-shaded `flatTri`, unchanged) | Basalt cleavage is the low-poly identity; facet-orientation colouring + contact AO give depth |
| Crystals (deposits, decor shards, shelves) | **Crisp facets** | Gem facets carry the highlight (`crystal` surface: the only crisp specular in the world) |
| Creature armour plates / chitin bands | **Crisp facets** (`ellipsoid(flat: true)`) | Hard shell vs soft body is a readability cue (Bulwark plates vs soft rear) |
| Creature bodies, heads, abdomens, eyes, orbs | **Smooth** (smooth ellipsoids; normals now follow the jitter) | Organic flesh; the old normals ignored the jitter |
| Creature legs, claws, fangs, feelers, mycelium strands, vein networks | **Smooth organic sweeps** (new) | They were stretched flat-shaded prisms — the clearest "primitive" tell |
| Mushroom caps, gills, stalks, springcaps, tube flora, roots | **Smooth**, normals recomputed after ruffle / knobs / bend | Wax / flesh; the displaced rims and knobs now actually shade |
| Planet terrain | **Base (Low / Medium, f = 32): faceted** (blend 0.32, unchanged) — the facets are large and read as the low-poly ground. **High (f = 64): mostly smooth** (blend 0.55 → 0.22) with coherent grain | At four times the facet count the per-facet normal jitter and per-triangle grain turned into a salt-and-pepper checkerboard |
| Viewmodel (guns, gloves, sleeves) | Unchanged geometry (chamfered panels are intended hard-surface); materials moved to the shared `paint` / `fabric` / `metal` / `glass` surfaces | Gun panels were not crude; their problem was the separate, aliased, non-post render path (A2) |

Seams removed in either case: smooth surfaces now get one normal per position (ring seams, poles and duplicated rows welded in `smoothNormals`); unit-tested (`renderAudit.test.ts`: max normal angle between co-located vertices < 1° for lathe and jittered ellipsoid; organic sweep topology and outward normals).

### 37.4 Organic geometry (`src/art/Organic.ts`)
`sweep()` builds one continuous tube along a polyline (parallel-transported frames), with per-point radii (taper), domed caps and smooth normals recomputed from the final surface; `organicLimb()` adds a muscle bulge just above the middle and a slight bow. `limb`, `claw` and `strand` (creatures, veins, feelers, fangs, thorns) all route through it, so every caller changed at once. Because the old chains had a hidden cap at every joint, the sweeps cost about the same: Skitter 3,806 → 3,696 triangles (base), Leaper 1,876 → 1,978, Nodekeeper 3,942 → 3,730; all species < 4k (base, §12.3) and < 16k (High).

### 37.5 Presets after chunk 17
| | Low | Medium (default) | High |
|---|---|---|---|
| Backbuffer | CSS × min(DPR, 1) | CSS × min(DPR, 1.25) | CSS × min(DPR, 1.5) |
| 3D scale (in the HDR frame) | 0.72 | 0.9 (dynamic, ≥ 0.72 of it under load) | 1.0 (dynamic) |
| Anti-aliasing | SMAA (8 search steps) | SMAA (16) | SMAA (24) |
| … on a software rasteriser (SwiftShader, llvmpipe) | no HDR frame at all (straight to the non-MSAA backbuffer) | SMAA off, HDR frame + bloom kept | SMAA off, HDR frame + bloom + SSAO kept |
| Tone mapping | Neutral, exposure 1.5 | same | same |
| Bloom | off | 0.022 @ 1.6 | 0.026 @ 1.5, HQ |
| SSAO | — | — | lighting SSAO (unchanged settings) |
| Baked contact AO | yes | yes | yes |
| Shadows | 1024 × 1, 26 m, bias 0.22 / 0.05 | 2048 × 2, 42 m, bias 0.12 / 0.035 | **4096 × 3, 60 m**, bias 0.07 / 0.025 |
| Geometry | base (+ organic limbs, normals, AO; tessellation floor only on big low-authored meshes) | same as Low | high + full tessellation floor |
| Shader warm-up | yes | yes | yes |
Reduced motion, high contrast (creature diffuse × 1.3, organ glow × 1.6, threat decals) and telegraph colours are unchanged; the warm-up specks are sub-pixel and last 3 frames.

### 37.6 Draw calls, triangles and cost per preset (before = pre-chunk-17 render code, after = this branch)
Definitive pair `qa/render-audit/08-before` (worktree of the pre-fix commit, only the stats probe added) vs `08-after`, identical spec, 13 scenes per preset (`delta.mjs 08-before 08-after`):

| Preset | Draw calls, first view | Mean draws (13 scenes) | Scene triangles, first view | SwiftShader median frame, mean (CPU rasteriser, relative only) |
|---|---|---|---|---|
| Low | 168 → 173 | 127 → 127 | 339k → 366k (+8 %) | 138 → 188 ms; first view 550 → 233 ms in the F1-only capture (MSAA backbuffer gone) |
| Medium | 218 → 221 | 165 → 168 | 461k → 488k (+6 %) | 219 → 285 ms |
| High | 320 → 358 | 244 → 278 | 2.14M → 2.82M (+32 %) | 549 → 755 ms |

- **Where the triangles come from**: Low / Medium +27k = organic sweeps in the vein networks and strands (6 instead of 4 triangles per side, more rings) and the few big low-authored lathes; the merged set dressing grew only +2–4 % (the base tessellation floor only touches meshes ≥ ~2 m radius authored with few segments; a first try at +30–40 % was pulled back because Medium must not get heavier on integrated GPUs). High +690k = full tessellation floor on caps / stalks / tubes (multiples of the authored count, capped at 56) and the mid LOD of nearby worlds (24.5k instead of 7.2k each).
- **Where the draws come from**: +3–5 on every preset = the HDR frame's compose + SMAA's three passes; High +35–40 = the third 4096 shadow cascade (GPU_QA §5.2 measured that change at +0.35 ms and +35 draws on the RTX 4060). High stays inside the ≤ 450 budget (max 367 in the captures); Medium stays under 250 in every captured view (max 228).
- **SwiftShader frame times are not GPU numbers.** A CPU rasteriser pays per pixel for SMAA's three full-screen passes at native resolution, so Medium / High got slower there, while Low's first view got 2.4× faster because 4× MSAA rasterisation went away. On a GPU, SMAA at 1080p is a fraction of a millisecond and the removed MSAA backbuffer resolve offsets part of it.
- **Estimated real-GPU cost (from `qa/GPU_QA.md`, not measured here)**: High +0.35 ms (cascades) + SMAA + the triangle increase — well inside the RTX headroom (High ran 261–283 fps at 1080p). Medium on the Iris Xe: SMAA and the native-resolution compose are new costs; the removed MSAA backbuffer and dynamic resolution (drops the 3D scale under sustained > 22 ms frames, never above the preset) are the offsets. **Unverified until the owner re-runs `scripts/perf/fps.mjs`** (note: that probe drives the test build, where dynamic resolution is off — it measures the static cost).
- **Hitch probe** (`render-audit` `hitch`, Medium, programs compiled during each event): before → after: first creature 2 → 0, first shot 1 → 0, every later species 0 → 0, first trip to another world 1 → 1.

### 37.7 Validation, gates and what still differs
- **Collision / gameplay**: `collisionIdentity.test.ts` pins digests of every model's collision shapes, footprints and heights (all biomes, base + high) and of every planet collision world + framing collider of two belts, recorded from `8b0dbee`; it fails if any render-geometry change moves collision. It also found and now guards the pre-existing High-vs-base collision difference (C1). No balance value changed.
- **New unit tests** (`renderAudit.test.ts`, 13): seams < 1° after displacement (lathe, jittered ellipsoid), sweep topology and outward normals, creature budgets (base < 4k, High < 16k), tessellation multiples, contact AO never touches the emissive alpha, every preset anti-aliased and Low light, bloom knee above lit albedo, shadow bias order, native backbuffer ratio, surface classes, LOD order, dynamic resolution behaviour.
- **Accessibility**: reduced motion and high contrast untouched (the high-contrast creature cue multiplies the creature material after `applySurface`); telegraph decals unchanged; the warm-up specks are sub-pixel for 3 frames. Readability checked in the Medium QA captures (`m4-mixed-telegraphs.png`, `m6-enemy-*-far.png`, `m6-hud-high-contrast-720.png`).
- **Gates**: see 37.8.

**What still differs from the target (honest)**
- Still a faceted low-poly cousin of a painterly render: no textures, no subsurface scattering, no GI or volumetrics. The fixes remove the "shiny primitive" tells (aliasing, plastic highlights, stretched boxes, white-clipped emissives, floating props) but do not add painterly material detail.
- The improvement is clearest close up (creature limbs, crystal colour, caps on High, the High ground); the default Medium first view changes subtly (smoother edges, richer emissive colour, softer highlights, contact darkening).
- Contact shadows are a bias change + High's sharper cascades, not screen-space contact shadows; with the key light behind the spawn camera many shadows fall away from the viewer and are hard to see in the first view.
- SSAO on High is unchanged in cost (the prepass); a cheaper half-resolution or combine-type AO was considered but would darken the viewmodel / emissives drawn into the same frame.
- The first trip to another world still compiles one program (37.6).
- Everything above was judged in SwiftShader at 1280×720 only; the owner's GPUs have not seen it (QA_REPORT known issue 9).

### 37.8 Commands run and results (2026-12-13, idle machine, final code)
| Command | Result |
|---|---|
| `npm ci` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm test` | **48 files passed, 1 skipped; 439 tests passed, 1 skipped** (adds `collisionIdentity.test.ts` 2, `renderAudit.test.ts` 13) — 72 s with ≤ 4 workers |
| `npm run build` | exit 0 (single-chunk size warning as before) |
| `npm run test:e2e -- --trace off` (suite default Low) | **58 passed, 0 failed, 13 skipped** (opt-in QA-station, qa-art, render-audit), 28.0 min; `quality.spec` Low 172 / Medium 220 / High 360 draw calls |
| `npm run package` | exit 0; `release/sporefall-itch.zip` **883.0 KiB** zipped (3,130.2 KiB raw) |

History of the gate runs (honest): before the software-rasteriser rule (F10), three full Low runs each lost 1–3 *different* frame-rate-sensitive late-suite tests (`ui.spec` E13 extraction countdown; `transfer.spec` E05 + `upgrades.spec` E04 speed / reload waits — the trio 16c also hit), every one green when rerun alone; frame-time probes showed no Low regression on SwiftShader (old 133–150 vs new 117–167 ms median), so the late-suite fragility pre-dates this chunk. With Low skipping the HDR frame on software rasterisers, the full run above was green.

Release screenshots: `E2E_QUALITY=default QA_ART=1 npx playwright test --trace off` (Medium) → 59 passed, 6 failed, 6 skipped (53.3 min); the failures were SwiftShader timeouts (SMAA ≈ 100–250 ms/frame on a CPU rasteriser) and led to F10; after it, `adversarial` E-flight, `enemies` damage flow, `packaging` iframe, `run` briefing, `qa-art` heart / extraction / escape and escape-only passed on rerun (escape-only on its second try, the same flake 16b recorded) and rewrote their captures. The committed `qa/screenshots/m0`–`m6` PNGs are that Medium set (qa-art `m6-*` force SMAA on; the specs rerun after F10 render with SMAA auto-off, the rest of the set was captured before F10 with SMAA on). The Low gate runs rewrite `qa/screenshots/`; the Medium set was restored from git after them.

## 38. Chunk 18: composition and material richness

Owner / parent review after 17: the pipeline was clean, but the image still read as flat-shaded, untextured low-poly on a mostly empty dark ground. This chunk works on **composition** and **material richness**, all procedural and generated at runtime (no bundled image, model or audio file), with gameplay, collision, balance and hitboxes unchanged (`collisionIdentity.test.ts` green, digests not regenerated). Low stays light; Medium additions are ALU-only; the extra cost goes to High. Same method as 17: deterministic captures (`render-audit.spec.ts`, seed `CONTRACT-7`, frozen time, fixed framing), per-cause test-build switches, stats per preset.

### 38.1 What changed (commit → change)
| Commit | Change |
|---|---|
| `208c71c` shader detail + haze | **`art/ShaderDetail.ts`**: one set of GLSL chunk overrides per *surface class*, installed by the shared `applySurface` (art/Surfaces.ts), so every lit material changes at once — no textures, no per-object code. Value noise from the world position (bind-pose position for skinned creatures and mesh-local for the spinning title worlds, so patterns never swim). Level from the preset (`QualityProfile.shaderDetail`: Low 0 / Medium 1 / High 2), pushed as one material define (`setShaderDetail`). **Terrain**: three octaves of mottling with a cool/warm tint drift, pale grit specks and dark pebbles (fade with distance), lighter dust drifts on flat ground (planet-up from `sf_planet`), thin domain-warped dark cracks (fwidth-AA'd, fade by 24 m); High + a finer octave and normal grit. **Rock** (`rock`, `debris`): radial strata bands (distance from the planet centre, noise-warped), two-scale mottling, pale dust on up-facing facets; High + normal grit. **Waxy caps**: speckle; *fake translucency* = wrap lighting past the key's terminator + a warm back-light when the visible sun is behind a cap. **Crystal / glow class**: fresnel edges brighter than the facet centre (flat ground ribbons excluded by their planet-up normal); High + an inner parallax pattern ("refraction") and view-quantised sparkle within 14 m. **Creatures**: bind-pose carapace speckle + pale flecks, dorsal gradient (scale = 1 / species extent), wetter gloss on organs / pustules (vertex alpha). **Haze** (`fogPS`, every lit material, every preset): a violet veil hugging the *active* world's surface that grows with view depth (the curved horizon separates from the sky); belt fog violet from 30 m (was navy from 90 m). Frame globals (`sf_sunDir`, `sf_keyDir`, `sf_active`, `sf_haze`) set once per frame by RunWorld / TitleBackdrop. GLSL only (the device is WebGL2; WGSL materials keep the 17 shading). |
| `f8bfebc` rock edge wear, tendrils, sun halo | `boulder()`: per-vertex convexity (radius factor above its neighbours' mean) → protruding corners paler, hollows darker, interpolated across each flat facet (facet normals stay crisp). Colour only, no RNG draws. Network strands base emission 0.2 → 0.4, sheath 0.16 → 0.22 (brighter linking tendrils). A wide faint violet-rose halo around the sun disc. |
| `3824b95` composition | **Vista set dressing** (`SetDressing` role `vista`, own RNG `dressing-vista`, planned *after* everything else, so every 16c piece, vein and framing collider is bit-identical; unit-tested): dark chunky **rubble** in the lower corners of the first view, a broken **rim** of rubble / small amethyst clusters / glowing button mushrooms along the horizon arc (7.5–11 m: just past the 7–8 m horizon of an 18 m world, so they break the bald dome edge), a **glowing pod growth** rooted *inside* the nearest solid rock cluster in view (mid-ground feature; the rock already has collision), and a sparse low rim around every landing circle (arrival views on the other worlds). Free vista pieces are walk-over decor ≤ 0.8 m (the existing non-solid small fungi are 0.8 m), so they need no collision: kept off reserved circles (spawn ≥ 2.5 m), deposits (+1.1 m), the bearings of deposits within 14 m (sight lines), the terminal wedge and the walking corridors (rim). New models `dress.rubble/shards/buttons/pod` (far views skip them). **Decor crystals violet-blue amethyst** (`#6f4cf2`), deposits stay the only cyan. **Spawn pitch −6.9° → −11.5°** (eye height and FOV unchanged; on an 18 m world the horizon dips 23.6° below eye level, so the old pitch left the ground a thin band under the sky). Sun 24° → 19° up (visual only) so the disc and halo stay in frame. |
| `(captures)` | `qa/render-audit/18-*` stats, `qa/screenshots/m18-*.jpg` sheets |

Test-build switches (`localStorage['sporefall.renderDebug']`, compiled out of the shipped build): `shaderDetail`, `haze`, `vista`, `spawnPitch`.

### 38.2 Validation, one cause at a time (Medium, same build, `m18-ablation-first-view.jpg`, `m18-materials.jpg`)
| Switch | What it shows |
|---|---|
| `shaderDetail: 0` | ground back to flat purple; rocks lose strata / dust; caps lose speckle; crystals lose the fresnel rim. Draws ±0, triangles ±0 |
| `haze: false` | horizon rim darker, planetoids crisper and darker (less depth separation). Draws / tris ±0 |
| `vista: false` | lower corners empty, horizon rim bald; −7.0k scene triangles (Low / Medium), draws ±0 (merged into the existing dressing meshes) |
| `spawnPitch: −0.12` | more sky, thinner ground band |
| all off | ≈ the chunk-17 frame plus the CPU-side changes (edge wear, amethyst, tendrils, sun) |
| High at level 1 (`m18-materials.jpg`) | High's extras: ground / rock normal grit, crystal refraction and sparkle |

### 38.3 Cost per preset (before = `18-00-before`, chunk-17 code; after = `18-01-after`; 13 scenes per preset, `delta.mjs`)
| Preset | Draw calls, first view | Mean draws | Scene triangles, first view | Mean scene tris | SwiftShader median frame, 13-scene mean (relative only) |
|---|---|---|---|---|---|
| Low | 173 → 170 | 127 → 127 | 366k → 371k (+1.5 %) | 353k → 358k | 173 → 176 ms |
| Medium | 221 → 220 | 171 → 171 | 488k → 495k (+1.4 %) | 458k → 464k | 278 → 282 ms |
| High | 358 → 356 | 278 → 279 | 2.82M → 2.85M (+1.2 %) | 2.65M → 2.68M | 691 → 726 ms |
- Draw calls are unchanged (the vista pieces merge into the existing three dressing meshes; the shader detail is in-shader). The first-view count moved by −1…−3 because the lower pitch frames slightly different instanced groups.
- SwiftShader frame times move inside their own noise (same-build repeats of the Low first view: 167 / 183 / 183 ms; Medium shader detail on vs off over 6 scenes: 253 → 269 ms, haze on vs off: 275 → 269 ms). The Medium detail is ~3–6 value-noise evaluations (≈ 25–35 ALU each) per terrain pixel and no texture fetch; on the Iris Xe that is a small fraction of one shadow-map PCF sample per pixel — **estimated, not measured** (no GPU here; QA_REPORT known issue 9). High adds four more noise evaluations for the bump and two for the crystal refraction.
- Shader programs: the detail level is a define, so a quality change recompiles the lit programs once (as before for bloom / SSAO); the warm-up behind the deploy (17 F8) covers the run start.

### 38.4 Readability and accessibility
- Deposits stay the only cyan crystals and the brightest minable objects; decor crystals are violet amethyst (unit-tested hue rule) and the low vista pieces keep off every deposit's sight line from the spawn.
- Creatures: the ground detail is darker-mottled violet; creature silhouettes, hot spots and telegraphs are unchanged in colour and intensity (`m18-before-after-*.jpg` Skitter / Bulwark far). High contrast and reduced motion are untouched (high contrast still multiplies the creature material after `applySurface`; nothing in the detail animates with time — the crystal sparkle depends on the view direction only, so it is static while the camera is still). Release screenshots `m4-mixed-telegraphs.png`, `m6-hud-high-contrast-720.png`, `m6-enemy-*-far.png` recaptured on Medium (38.7).

### 38.5 E2E late-suite timing flakes (`ui` E11 / E13, `transfer` E05, `upgrades` E04, `enemies` wildlife damage)
Measured, not guessed: in a clean full run (59 passed) the flaky tests used a fraction of their budgets — transfer E05 28 s of 120 s, upgrades E04 30 s of 120 s, ui E13 102 s of 240 s. Two real causes:
1. **Wall-clock bounds on simulated durations.** The game clamps a frame's delta to 0.1 s; on SwiftShader (150–300 ms frames) game time runs at ~0.35–0.6× wall time. A reload (1.35 s), a walk to a pad, a launch, a landing or the extraction countdown waited 2–8 s *wall*; a GC, a shader compile or any background process stretched them past that although the game was on time. Fix: `helpers.pollSim` budgets those waits in **game seconds** (session ticks at 60 Hz) — the same numbers the specs always required, identical to wall time at 60 fps, with a wall cap that still fails a stalled simulation. Applied to the sim-duration waits in transfer E05, upgrades E04, ui E13 (beacon ready, countdown) and enemies (bites). Waits that test that the clock *resumes* stay wall-clock.
2. **Per-test budgets.** `run.spec` E11 ("FOV, sensitivity and invert Y …", the failure seen at 59.9 s) took ~66 s against the 60 s default: two boots, and its `localStorage.clear()` wiped the suite's seeded Low quality, so its run started on Medium. Split into two tests with every assertion kept (7.5 s + 26.9 s), the run part keeping Low. Default-budget tests that used 59–76 % of 60 s in a clean run (packaging iframe 45.5 s, quality High 41.7 s, enemies wildlife damage 39.4 s, player walk / HUD 35 s) get explicit 120 s budgets.
Ruled out with evidence: page reuse — the shared serial pages (`browser.newPage()`) *do* inherit the config's Low `storageState` (checked in a probe spec: fixture page, `browser.newPage()` and a project-options page all read `quality: low`).

### 38.6 What still differs from the reference (honest)
- **Scale of the world.** The reference looks across a wide valley from a large planet; Safehaven has an 18 m radius, so the horizon is 7–8 m away and dips 23.6° below eye level. The lower pitch, the rim silhouettes and the ground veil make the dome edge read less bald, but there is no receding lit valley floor and there cannot be one without bigger worlds (a gameplay / generation change, out of scope).
- **No new tall framing.** Under "collision identity green" every new piece is either walk-over decor (≤ 0.8 m) or rooted inside existing collision. The reference's tall cyan crystal walls on the right, giant mushrooms filling the left and the big foreground boulders in the lower corners would need new colliders on the start world (the 16b mechanism exists, but it changes the collision-world digests the owner asked to keep). The lower corners get low dark rubble instead; the left side of the Safehaven view still has the terminal and one outcrop only.
- **No arch.** The mid-ground feature is a glowing pod growth on an existing rock cluster; there is no arch carrying vein pods (an arch needs collision on its legs).
- **Materials are procedural noise, not painted texture.** Ground grit, dust and cracks, rock strata and wear, cap speckle, crystal fresnel / refraction / sparkle are all value noise in the shader; they add variation and grit but not the reference's hand-painted detail (gravel, chipped rock faces, gill fans). Cap gills keep their geometric ribs (no shader striping); the "translucency" is a wrap + back-light term, not subsurface scattering; creature speckle is subtle at Medium distances.
- **Cracks** are domain-warped noise isolines: they read as dark meandering veins more than sharp fractures, and close to the camera they can look like smooth curves.
- **Planetoids** got surface mottling (the far material uses the same detail), brighter tendrils and violet aerial haze, but no glowing crown beyond the 16c dressing.
- **SwiftShader only.** Every image and frame time here is headless Chromium + SwiftShader at 1280×720; the GPU cost of the Medium detail is an estimate. The owner should re-run `scripts/perf/fps.mjs` on the Iris Xe (Medium p95 was ≈ 33 ms at 1080p before this chunk) and the RTX.

### 38.7 Commands run and results (2026-12-13, idle machine, final code)
| Command | Result |
|---|---|
| `npm ci` | exit 0 (after a container restart; node_modules reinstalled) |
| `npm run typecheck` | exit 0 |
| `npm test` | **49 files passed, 1 skipped; 444 tests passed, 1 skipped** (+5 in `chunk18.test.ts`; `collisionIdentity.test.ts` green, digests not regenerated) — 124 s |
| `npm run build` | exit 0 (single-chunk size warning as before) |
| `npm run test:e2e -- --trace off` (suite default Low) | **59 passed, 0 failed, 13 skipped** in **two consecutive full runs** on the final code (26.4 min, 26.5 min); an earlier run with only the E11 split was also clean (26.6 min) |
| `npm run package` | exit 0; `release/sporefall-itch.zip` **888.3 KiB** (909,593 B) |

Release screenshots: `E2E_QUALITY=default QA_ART=1` (Medium). The first full run reached test 61 of 72 (53 passed, 2 failed: `adversarial` retry and `qa-art` heart/extraction/escape) before the container restarted. The rest (transfer, ui, upgrades, world) plus the two failures were rerun: adversarial, ui, upgrades and world passed. `qa-art` heart/extraction/escape failed twice on wall-clock waits for simulated steps (holdout start, boarding → escape) and once on its 7 min budget; after moving those waits to the game clock and a 12 min budget it **passed (9.9 min)**. **`transfer` E05 fails at Medium when run in a fresh browser**: the worst flight frame is 4.0–4.2 s against its < 3 s bound (it passed with 0.72 s inside the full Medium run, where earlier specs had already compiled the programs; chunk-17 code in the same isolated Medium run also fails E05, on its 60 ms prepare-slice bound, with a 0.92 s worst frame). See "What still differs" / QA_REPORT known issue 12. The committed `m0`–`m6` PNGs are this chunk's Medium captures (the Low gate runs rewrite them and they were restored from git after each).

Additional chunk-18 test changes found during the Medium run (opt-in `qa-art` only; no assertion weakened): its holdout-start, board-prompt and boarding → escape waits use `pollSim` (game clock), and the heart / extraction / escape capture has a 12 min budget.
