# SPOREFALL — QA report (1.0.0-rc.1)

This report covers the evidence collected before the owner's playtest. **Read the caveats first:**

- **No human has played, watched or listened to this build** (owner decision: the owner playtests the finished build). Everything below comes from automated tests, headless simulations and scripted bots.
- **Every browser measurement ran in headless Chromium with SwiftShader** (software OpenGL) in a 4-vCPU Linux container. SwiftShader is not a GPU, so its frame rates say nothing about real hardware. The report gives draw-call counts and CPU-side timings (milliseconds of JavaScript per frame), which carry over to a real machine of a similar CPU class. **No real-GPU measurement was possible.**
- **Balance numbers come from bots, not people.** The bot plays with real inputs through the real systems, limited by a human model (aim rate, aim error, reaction time, awareness cone, dwell times). It is still steadier than a person, never gets lost and has perfect map knowledge.

Detailed per-chunk evidence is in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md). A real-GPU pass (RTX 4060 Laptop + Iris Xe) was done on the 16c build: [`qa/GPU_QA.md`](qa/GPU_QA.md); the chunk 17 render audit (§37) used it to set budgets but was itself validated in SwiftShader only. The final matrix is in §3 and the release evidence in §31.

## 1. Environment
| | |
|---|---|
| Machine | Cloud container, 4 vCPU, Linux 6.18 |
| Node / npm | Node 22.23.5 |
| Browser | Playwright 1.63 Chromium (headless), WebGL 2 through SwiftShader |
| Build | `1.0.0-rc.1` on branch `chunk/14b-release` |

## 2. Release gates (final run, idle machine, 2026-12-12)
| Command | Result | Time |
|---|---|---|
| `npm ci` (clean `node_modules`) | exit 0 | 5 s |
| `npm run typecheck` | exit 0 | 1 s |
| `npm test` | **44 files passed, 1 skipped; 407 tests passed, 1 skipped** | 81 s |
| `npm run build` | exit 0 (only the known single-chunk size warning) | 2 s |
| `npm run test:e2e -- --trace off` | **58 passed, 0 failed, 9 skipped** (opt-in QA captures: `qa-art`, `qa-station`), 1 worker, quality Low | 22.5 min (22.6 min including both builds) |
| `npm run package` | `release/sporefall-itch.zip` written and verified: **850.1 KiB** (870,508 bytes), 3,033 KiB raw, 6 entries | 3 s |
| `npm run package:smoke` | extracted ZIP: **5 passed** (static, nested path, itch-like iframe, blur, iframe without fullscreen) | 86 s |

**Chunk 18 gate run (2026-12-13, final code):** `npm ci` / typecheck / build exit 0; `npm test` 49 files passed, 1 skipped — 444 tests passed, 1 skipped; `npm run test:e2e -- --trace off` **59 passed, 0 failed, 13 skipped** in two consecutive full runs (26.4 / 26.5 min); `npm run package` 888.3 KiB. Medium release screenshots recaptured (IMPLEMENTATION_STATUS §38.7: `transfer` E05 fails its worst-flight-frame bound at Medium in a fresh browser — known issue 12).

**Chunk 17 gate run (2026-12-13, final code):** `npm ci` / typecheck / build exit 0; `npm test` 48 files passed, 1 skipped — 439 tests passed, 1 skipped; `npm run test:e2e -- --trace off` **58 passed, 0 failed, 13 skipped** (28.0 min; earlier runs before the software-rasteriser rule lost 1–3 late-suite timing tests each, all green alone — IMPLEMENTATION_STATUS §37.8); `npm run package` 883.0 KiB. Medium release screenshots recaptured (`E2E_QUALITY=default QA_ART=1`).

Release screenshots (separate run, Medium quality, `E2E_QUALITY=default QA_ART=1`): 64 passed, 2 skipped and 1 failed (a test that assumed the seeded Low state; fixed, and `quality.spec` re-run 3/3 green at Medium). 35.1 min.

## 3. Test evidence
### 3.1 Spec §16.1 unit matrix (U01–U16) and §16.2 browser matrix (E01–E15)
Every item passes. The table names the test file(s) for each; the full descriptions are in IMPLEMENTATION_STATUS §3.

| ID | Test file(s) | | ID | Test file(s) |
|---|---|---|---|---|
| U01 | `seededRandom`, `belt`, `terrain`, `planet` | | E01 | `boot.spec` |
| U02 | `belt` (120 seeds) | | E02 | `run.spec`, `world.spec`, `player.spec`, `ui.spec` |
| U03 | `terrain`, `collision`, `planet` | | E03 | `mining.spec`, `enemies.spec` |
| U04 | `radialOrientation` | | E04 | `upgrades.spec` |
| U05 | `playerMovement`, `playerModes`, `playerSimulation` | | E05 | `transfer.spec` |
| U06 | `transfer`, `travelUi` | | E06 | `transfer.spec` |
| U07 | `combat`, `enemies`, `playerVitals`, `species` | | E07 | `contract.spec` |
| U08 | `weapons`, `arsenal` | | E08 | `contract.spec` |
| U09 | `economy`, `gameplay`, `transfer` | | E09 | `enemies.spec`, `adversarial.spec` |
| U10 | `upgrades`, `terminal`, `economy` | | E10 | `run.spec`, `mining.spec`, `ui.spec`, `packaging.spec` |
| U11 | `hostility`, `enemies`, `directorSoak*` | | E11 | `run.spec`, `player.spec`, `ui.spec` |
| U12 | `contract`, `contractSim` | | E12 | `run.spec` (10 restarts + 3 menu cycles) |
| U13 | `contract` | | E13 | `ui.spec`, `enemies.spec`, `adversarial.spec` |
| U14 | `results`, `stores` | | E14 | `packaging.spec` (+ `npm run package:smoke`), `boot.spec` |
| U15 | `stores` | | E15 | `boot.spec`, `run.spec`, `ui.spec` |
| U16 | `lifecycle`, `PhaseMachine`, `InputState`, `GameLoop`, `runTeardown` | | | |

Unit files are in `tests/unit/*.test.ts`; browser specs are in `tests/e2e/*.spec.ts`. There are extra suites beyond the spec's list: audio (`audio`, `music`, `audioMixer`), UI/onboarding (`ui`, `onboarding`), time-slicing (`slicing`), adversarial inputs (`adversarial.test`, `adversarial.spec`) and render quality (`quality.spec`).

Measured in the final run: E12 retained heap 40.6 MB after the first run, then 41.7 → 43.9 MB over 10 restarts. Belt generation's longest slice was 49 ms (worst unit 19 ms). In flight, the median frame was 92 ms and the maximum 646 ms (SwiftShader); the destination planet's full-view build took 145 ms in total, with the worst slice per frame 12 ms.

### 3.2 Packaging (E14) in detail
`tests/e2e/packaging.spec.ts` runs in the default e2e suite against `dist/`. `npm run package:smoke` runs it again against the **extracted release ZIP**. It starts two static servers on different origins: one serves the game only under `/games/sporefall/`, the other serves itch-like host pages that embed the game in a cross-origin `<iframe>`.
- **Static checks:** `index.html` refers to its assets only with `./` paths. No `.map` files, no `sourceMappingURL`, no `__SPOREFALL_TEST__` and no root-absolute `/assets/` URLs in any shipped file.
- **Nested path, top level:** boot to the title, then START → briefing → SKIP → playing with a **real pointer lock**. Losing the lock pauses, and RESUME re-locks. `THIRD_PARTY_NOTICES.txt` is served next to the game. Every request stays under `/games/sporefall/`, with no 404s, external requests or console errors.
- **itch-like cross-origin iframe** (`allow="autoplay; fullscreen *; …" allowfullscreen`, 1280 × 720):
  - The canvas fills the iframe.
  - Settings → Display → ENTER FULLSCREEN puts the iframe into real fullscreen (the host's `fullscreenElement` is the iframe, and the canvas follows the window size). EXIT returns it to 1280 × 720.
  - Clicking into a run acquires a real pointer lock inside the iframe.
  - Keyboard input reaches the iframe after the click (Tab opens the belt map), and RESUME re-locks.
  - Focus moving to the host page (a click outside, or programmatic focus) pauses the run.
  - No `__SPOREFALL_TEST__`, and every request is clean.
- **iframe without fullscreen permission:** the fullscreen button is disabled and its help text points at the host page's fullscreen control (this text is new in 14b). The run still starts.
- **Not testable here:** the real itch.io page (upload is the owner's step) and Firefox/Safari iframe policies.

### 3.3 Screenshots
The spec §16.3 list is satisfied by real captures in `qa/screenshots/`. **The release set was recaptured at Medium quality** (`E2E_QUALITY=default QA_ART=1 npx playwright test`) in chunk 14b:

| §16.3 item | File(s) |
|---|---|
| 1. Title with orbital backdrop | `m6-title.png`, `m0-title.png` |
| 2. First person on Safehaven (curvature, crystal, weapon, nearby planets) | `m6-safehaven-fp.png`, `m3-safehaven-first-view.png` |
| 3. Mining impact / loot pickup | `m6-mining.png`, `m2-mining-impact.png`, `m2-shatter-loot.png` |
| 4. Mixed wildlife combat with damage numbers | `m4-mixed-telegraphs.png`, `m2-wildlife-combat.png`, `m6-fire-*.png` |
| 5. Mid-flight with destination and previous world | `m3-transfer-midflight.png`, `m3-transfer-side.png`, `m6-hud-flight-720.png` |
| 6. Heart arena exposed / core / global pulse | `m6-heart-exposed.png`, `m6-heart-channel.png`, `m5-global-pulse.png` |
| 7. Upgrade menu and belt map | `m4-upgrade-menu.png`, `m3-belt-map.png` |
| 8. Critical extraction combat and shuttle | `m5-extraction-holdout.png`, `m6-hud-extraction-1080.png`, `m6-shuttle-ramp.png`, `m5-escape.png` |
| 9. Victory and defeat results | `m5-victory-results.png`, `m5-defeat-results.png` |

Each capture comes from a test that asserts the matching game state, so none is staged.

## 4. Performance (spec §14.6, SwiftShader; see the caveats above)
| Metric | Result | How measured |
|---|---|---|
| Draw calls, Safehaven first view | Low 172 · **Medium 220** (aim ≤ 250) · High 360 (chunk 17: HDR frame + SMAA on every preset, High 4096 × 3 cascades; 16c 171 / 220 / 327) | `quality.spec.ts` |
| Worst belt-generation slice while deploying (45 ms budget) | 55–58 ms (budget + one unit); worst indivisible unit 21–23 ms | `belt.spec.ts` (`belt.longestSliceMs`, `worstUnit`) |
| Building the destination planet near a launch pad | about 120–150 ms total, spread over frames; worst slice per frame 9–13 ms; 0 ms left at launch | `transfer.spec.ts` |
| Bundle | 3.1 MB raw; ZIP **883 KiB** (chunk 17) | `npm run package` |
| Runtime external requests | none | `watchPage` on every spec, packaging spec |
| Time to title (test build, headless) | ≈ 0.8–0.9 s | `startRun` profile |
| Enemy / projectile / particle caps | hard cap of 24 enemies, 64 projectiles, 120 pickups (merged), 64 pooled damage numbers; bots never saw more than 16 enemies alive after tuning | unit soaks, balance bot |
| 10 restarts | entities, listeners, scopes, timers and update handlers constant; one audio context; no ghost loops; retained heap +0.2 MB per restart (bounded at +12 MB) | `run.spec.ts` E12 |

Real-GPU frame rate, GPU memory and the real-hardware shader-compile hitch after deploy (4–9 s in SwiftShader) were **not measured**. They are on the owner checklist.

## 5. Balance (spec §16.4): bot method and results
**Method.** `tests/unit/balanceBot.ts` plays whole contracts on the real game systems with real inputs:
- walks the navigation graph, mines with a held RMB and fights with a held LMB while strafing;
- buys from the terminal by a build priority, routes to hearts, cuts tendrils, fights the waves, channels the core, flies real launches and extracts.

A human model limits it. These are assumptions, not measurements:
- aim turn rate 260°/s for an average player, 420°/s for a skilled one;
- aim error ±3.2° / ±1.6°;
- reaction time 0.4 / 0.25 s;
- an 80° / 100° awareness cone;
- dwell times at arrivals, pads and terminals.

Five seeds per row. Run it with `BOT_MATRIX=1 npm run balance`; the raw JSON is in `qa/balance/`, and `python3 qa/balance/table.py` prints the table.

| Set (after tuning) | Wins | Bot minutes | Earned M | Upgrades | Damage taken | Deaths |
|---|---|---|---|---|---|---|
| Easy, average | 5/5 | 9.4 | 1,169 | 14 | 151 | 0 |
| Normal, average | 5/5 | 10.3 | 1,241 | 14 | 351 | 0 |
| Hard, average | 5/5 | 11.0 | 1,442 | 14 | 606 | 0 |
| Normal, skilled | 5/5 | 8.3 | 1,182 | 14 | 255 | 0 |
| Normal, economy build | 5/5 | 11.2 | 1,845 | 12 | 509 | 0 |
| Normal, light route (3 deposits/world) | 5/5 | 9.7 | 1,072 | 14 | 261 | 0 |

- The first heart is feasible with the starting weapon plus one upgrade: 5/5 on Normal and Hard.
- First upgrade at about 0.6 min, first transfer at about 0.75 min (bot time).
- Chunk 14a changed the ambient spawn budget (−17 to −24 %), the kill rewards (to 3/5/7/9 M) and the melee-token gap (0.4 s). **No balance values changed in 14b** (they wait for the owner's playtest).

**Caveats.** Bot minutes are a lower bound on human time: the bot never hesitates, explores or gets lost. The 12–20 min target looks plausible but is unverified. The bot aims at body centres (no weak-spot play) and is steadier than a human under pressure. When walking stalls it teleports next to its target, about 1–4 times per run; these may be terrain snags a human would also hit.

## Known issues
1. **No human playtest and no real-GPU measurement** (see the caveats above).
2. **Slow e2e suite:** the suite takes about 22–25 minutes on a 4-vCPU machine with one worker. It must run on an idle machine, because background load starves SwiftShader and causes timeouts in the belt and start waits. Two workers fail on 4 vCPUs. On ≥ 8 cores, `--workers=2` or sharding is the realistic speed-up.
3. **High uses about 358 draw calls** in the first view (chunk 17: 4096 × 3 shadow cascades, +38 over 16c's 320), inside the ≤ 450 High budget set from the real-GPU pass (`qa/GPU_QA.md` §5.3). SSAO's depth prepass is still the biggest single cost; drop SSAO first if High struggles.
4. **The economy pays above the spec's 500–850 M band:** the bot earns about 1,070–1,450 M on Normal and buys its whole 14-item list (910 M). The spec's fixed rewards alone (hearts, tendrils, scripted waves) already pay about 570 M. If it feels too generous, the levers are fewer deposits per world (`CONTENT_BUDGETS`), lower wave-creature pay, or higher later-rank costs.
5. **Hard may be too forgiving:** average and skilled bots win 5/5, and the holdout minimum HP is 74–78 %. Easy is very forgiving (≤ 151 damage per run).
6. **Retained heap grows slightly across restarts:** about +0.2 MB per restart over 10 restarts (40.6 → 44 MB). It is bounded by the test and the cause has not been identified (candidates: V8 code/IC growth, the per-frequency topology cache).
7. **Shader compiles:** the first creature (2 programs) and the first shot (1) no longer compile mid-combat — they are warmed up as sub-pixel specks at the start of play (chunk 17, `render-audit` hitch probe). The **first trip to another world still compiles 1 program** (a material first used there); the initial deploy compile (4–9 s in SwiftShader) stays hidden behind the briefing.
8. **Browser coverage:** only headless Chromium was tested. Firefox, Safari and real Chrome/Edge were not.
9. **Chunk 17 render changes are judged in SwiftShader only.** SMAA, the HDR frame on Low, Neutral tone mapping, the 4096 × 3 High shadows and dynamic resolution have not been measured on the owner's RTX 4060 / Iris Xe. SwiftShader frame times rose on Medium / High (full-screen SMAA passes are expensive on a CPU rasterizer) and fell on the Low first view (550 → 233 ms without the MSAA backbuffer); neither is a GPU number. Re-run `scripts/perf/fps.mjs` on both GPUs (IMPLEMENTATION_STATUS §37.7).
10. **Hybrid laptops:** Chrome runs the game on the integrated GPU by default (qa/GPU_QA.md §5.1). Medium / High now lower their 3D resolution automatically under sustained slow frames; players can also set Chrome to "High performance" in Windows graphics settings (release notes).
11. **Chunk 18 shader detail is judged in SwiftShader only.** Medium adds ALU-only procedural albedo detail (≈ 3–6 value-noise evaluations per terrain pixel, no texture fetch, no extra draws) and a fog-chunk ground veil on every preset; High adds normal grit, crystal refraction and sparkle. Draw calls are unchanged, scene triangles +1.2–1.5 % (vista set dressing). The Iris Xe Medium budget (p95 ≈ 33 ms at 1080p) has not been re-measured: run `scripts/perf/fps.mjs` there (IMPLEMENTATION_STATUS §38.3, §38.6).
12. **Cold first flight at Medium on SwiftShader (chunk 18).** In a fresh browser at Medium, `transfer.spec` E05's worst flight frame is 4.0–4.2 s against its < 3 s bound. It is 0.72 s inside the full Medium run, and every Low gate run passes. The cause is the one program compiled on the first trip (known issue 7), which compiles more slowly with the larger chunk-18 detail shaders on a CPU rasterizer; the program count is unchanged. Fix: identify that material and add it to the deploy warm-up (IMPLEMENTATION_STATUS §38.7).

## Owner playtest checklist
Tick these on real hardware before publishing. F3 shows fps and draw calls.

- [ ] **Chunk 17 render pass on both GPUs** (RTX and Iris Xe): `node scripts/perf/fps.mjs low,medium,high 1920x1080,1280x720 60 --headed` (and `--lowpower`). Compare with `qa/gpu-perf/*.json`; check that Medium on the Iris Xe is not slower than before (dynamic resolution should hold it), that edges are smooth (no shimmering grass), that glowing colours keep their hue, and that nothing looks washed out or too dark (exposure 1.5).
- [ ] **Real-GPU performance on every preset:** Low, Medium (default) and High at 1280×720 and 1920×1080. Note fps at Safehaven, mid-flight, a heart wave and the extraction holdout. Note any hitch in the first seconds after deploy (shader compile) and when approaching a launch pad. If High struggles, try turning SSAO off in High.
- [ ] **Fullscreen:** the itch fullscreen button, Settings → Display → Fullscreen, Esc to leave, and pointer lock after re-entering. Check that the HUD scales correctly.
- [ ] **Embedded on itch.io** (after upload, before publishing): click to lock, Esc pauses, clicking outside the game pauses, resume works.
- [ ] **Keyboard-only pass:** every menu (title, new contract, settings tabs, how to play, credits, pause, upgrades, map, results) with Tab / arrows / Enter / Esc only.
- [ ] **High contrast and reduced motion:** play a few minutes with each. Check that ground telegraphs are readable among particles.
- [ ] **Remap, then play:** change Jump, Dash and Fire, and check that the hints and How to Play show the new keys.
- [ ] **Audio:** listen to the previews in `qa/audio/` (see its README), then play with sound. Check levels, positional cues, that the music follows alarm, hearts and holdout, that there are no ghost loops after pause, restart or death, and that mute works.
- [ ] **A full Normal run, timed:** is it within the 12–20 min target? Note the time to the first upgrade and the first transfer.
- [ ] **Balance feel:** do you end with too much money (~1,000–1,250 M and every upgrade)? Is Hard tense enough? Are Easy and Normal fair? Does the last holdout feel tense without unavoidable spam?
- [ ] **First 2 minutes on a fresh profile** (private window): do the onboarding hints make sense, and are the first deposit, the first enemy and the first pad visible?
- [ ] **A death and same-seed retry; an Easy and a Hard sample; revisit a world; all three weapons; every interaction.**
- [ ] **Walking stalls:** watch for spots where walking gets stuck on terrain or props (the bot needed teleports 1–4 times per run).
- [ ] **Store page:** fill in the real play time in `docs/ITCH_LISTING.md`, pick the screenshots, and check the jam and AI-disclosure rules.
