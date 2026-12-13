# SPOREFALL — real-GPU QA pass (2026-12-13)

First measurements on real graphics hardware. Every earlier number in `QA_REPORT.md` and `IMPLEMENTATION_STATUS.md` §29/§34 came from headless Chromium + **SwiftShader** on a 4-vCPU cloud container. This pass is **measurement only**: no game code changed. The committed changes are an env-gated launch option in `playwright.config.ts`, three perf probes in `scripts/perf/`, the raw numbers in `qa/gpu-perf/` and the GPU screenshot set in `qa/screenshots-gpu/`.

Commit under test: `main` @ `0919556` (16c: IMPLEMENTATION_STATUS §34 …).

## 1. Hardware and software
| | |
|---|---|
| Machine | Gaming laptop (owner's), Windows 11 Home 10.0.26300, on AC power, "Balanced" power plan |
| CPU | Intel Core i5-12500H (12 cores: 4P + 8E, 16 threads), 15.7 GB RAM |
| GPU (discrete) | **NVIDIA GeForce RTX 4060 Laptop GPU**, driver 32.0.15.9159. WebGL: `ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU (0x000028A0) Direct3D11 vs_5_0 ps_5_0, D3D11)` |
| GPU (integrated) | Intel Iris Xe Graphics, driver 32.0.101.7082. WebGL: `ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A6) Direct3D11 vs_5_0 ps_5_0, D3D11)` |
| Display | 1920×1080 @ 144 Hz, device pixel ratio 1 in all runs |
| Browser | Playwright 1.63.0 → Chrome for Testing **153.0.8010.12** (ANGLE / D3D11) |
| Node | 22.24.0 (portable copy inside the clone; the system Node is 20.12, below the project's ≥ 22.12) |

How the GPU was confirmed: `node scripts/perf/gpuinfo.mjs` prints `UNMASKED_RENDERER_WEBGL` per launch mode. Playwright defaults → SwiftShader (`ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)) …)`), `E2E_GPU=1` → the RTX 4060, headless and headed. A throwaway spec run through `playwright.config.ts` printed the same strings with and without `E2E_GPU=1`.

### 1.1 Harness changes (env-gated, cloud defaults unchanged)
- `playwright.config.ts`: `E2E_GPU=1` adds `--use-angle=d3d11 --enable-gpu --ignore-gpu-blocklist --enable-gpu-rasterization --force_high_performance_gpu`; `E2E_HEADED=1` runs headed. Unset → exactly the previous config.
- `scripts/perf/gpu.mjs` (shared launch options; `lowPower` swaps in `--force_low_power_gpu`), `gpuinfo.mjs` (renderer per launch mode), `fps.mjs` (frame-time probe, §3).
- Setup notes for Windows: the Playwright downloader timed out from Node on this network (curl was fine), so the same official Chrome for Testing 153.0.8010.12 / headless-shell archives were fetched with curl into `node_modules/playwright-core/.local-browsers` (`PLAYWRIGHT_BROWSERS_PATH=0`). Nothing was installed system-wide.

## 2. Test suites
### 2.1 Unit tests (`npm test`, no GPU involved)
| Run | Result | Time |
|---|---|---|
| `npm test` (vitest default: 15 workers on 16 threads) | **12 failed**, 406 passed, 1 skipped — 11 × `Test timed out in 5000ms` (contract, hostility, results, runTeardown, slicing, terrain, worldLook) + 1 timing bound (`slicing.test`: `G: expected 68.96 to be less than 40`) | 125 s |
| `npx vitest run --maxWorkers=4` (×2) | **1 failed**, 417 passed, 1 skipped — the same test both times | 105 s |
| that test alone | `worldLook.test.ts` › "keeps reserved circles, deposits, the terminal sight line and the first-view centre clear" takes **13–15 s** (also at High priority pinned to P-cores) vs the 5 s default timeout | — |
Cloud reference: 418 passed in 81 s. Reading: the default worker count oversubscribes this hybrid CPU (E-cores) and CPU-heavy tests miss 5 s timeouts. The worldLook test is genuinely slow here (thousands of `expect` calls in nested loops); not a game bug. Left unchanged (test change = owner's call): raise its timeout or hoist the checks into plain comparisons with one `expect`.

### 2.2 E2E suite on the RTX 4060 (`E2E_GPU=1`, quality Low as in the cloud)
| Run | Passed | Failed | Skipped | Wall time |
|---|---|---|---|---|
| `npm run test:e2e -- --trace off`, 1 worker | 56 | 2 | 9 | **11.3 min** (tests) |
| `--workers=2` | 56 | 2 (same) | 9 | **5.9 min** |
| `--workers=4` | 51 | 4 (same 2 + 2 CPU-contention) | 9 | 3.4 min |
| `E2E_QUALITY=default QA_ART=1`, 1 worker (screenshots, Medium) | 63 | 2 (same) | 2 | **14.7 min** |
SwiftShader reference (cloud, 4 vCPU): 22.5–26.3 min at Low, 35.1–48.5 min for the Medium QA run. So the real GPU is ≈ 2× faster with one worker and ≈ 4× with two. **`--workers=2` is clean here** (same result as one worker); 4 workers add contention failures: `belt.spec` longest slice 102 ms (bound < 100; worst unit `gen:C` 88 ms) and `contract.spec` E07 objective text not updated in time.

**The 2 failures (all runs, deterministic). Both are test assumptions, not game bugs:**
1. `run.spec.ts:5` E02 — `expect(a.yaw).toBeLessThan(b.yaw)` gets `0.805 < 0` (fails 3/3 **also under SwiftShader** on this Windows box). Windows grants a **real pointer lock** (`[e2e] pointer capture mode: real`). The test then calls `page.mouse.move(700, 380)` before the hook's `mouseMove(150, 0)`, and the real lock turns the cursor jump into a large real `movementX` to the left. That outweighs the hook's turn to the right. Repro: Windows, `npx playwright test run.spec.ts:5` (with or without `E2E_GPU=1`). Fix idea (harness): drop the `page.mouse.move` or move the mouse before capture.
2. `player.spec.ts:174` reduced motion — `expect(stride).toBeLessThan(0.05)` gets 0.12–0.42 on the GPU only (passes 3/3 under SwiftShader here). `stride` is `Viewmodel.strideWeight`. With reduced motion its target is 0 and it decays with a ~0.125 s time constant (`dt * 8`), so reduced motion works. On a real GPU the first sample comes ~60 ms after RESUME, while the remainder of the earlier walk is still decaying. Under SwiftShader, slow frames let it decay before the first sample. Fix idea (harness): wait ~0.5 s after resume, or assert that the stride stops rising instead of a fixed bound.

Other suite numbers on the GPU (1 worker): `quality.spec` draw calls Low 172 / Medium 220 / High 327 (identical to SwiftShader). Belt longest slice 53–65 ms (cloud 49–58), worst unit 21 ms. `transfer.spec` flight frames median 17 ms (60 Hz pacing), max 496–523 ms (first-flight shader compile, §3.3), full-view build 260 ms with worst slice 15–16 ms. E12 heap 45.8 MB after the first run, 46.9 → 49.3 MB over 10 restarts: **≈ +0.35 MB per restart** (cloud: 40.6 MB, ≈ +0.2 MB), within the +12 MB bound.

## 3. Performance on the RTX 4060
Method: `node scripts/perf/fps.mjs low,medium,high 1920x1080,1280x720 60 --headed` against the test build (port 4174). It uses a **headed** Chrome window (like a player), vsync and the frame cap off so frame times show headroom, and `requestAnimationFrame` intervals.
Per preset and size, one run: deploy (SKIP → belt ready), then four scenes of 60 s each:
- **safehaven**: first view, standing, ambient spawning off.
- **combat**: carbine held on a mixed group (2 Skitters, Sporeling, Leaper, Bulwark), dead ones replaced every second, ambient on, invulnerable.
- **map**: Tab belt map open.
- **flight**: in-flight frames only, chained pad launches (15 flights).

1% low = the average fps over the slowest 1 % of frames. "Internal scale" is the preset's `renderScale` × DPR: Low renders 0.72×, Medium 0.9×, High 1.0× of the viewport.

**Read before the table:** the 1920×1080 run came first for each preset in a fresh browser, so its *worst frame* column includes the **cold shader/pipeline compiles** (first combat, first flight). The 1280×720 rows are warm. A reversed-order run (`qa/gpu-perf/rtx4060-headless-order-check-30s.json`) moved those 430–580 ms hitches to 720p. The 1080p viewport in a headed window is also larger than this 1920×1080 desktop (window partly off-screen); the headless order-check shows the same 1080p-vs-720p trends.

| Preset | Size | Scene | avg fps | 1% low fps | p50 ms | p95 ms | p99 ms | worst frame ms | draw calls |
|---|---|---|---|---|---|---|---|---|---|
| low | 1920x1080 | safehaven | 496.7 | 67.4 | 1.6 | 3.8 | 12.1 | 25.6 | 171–172 |
| low | 1920x1080 | combat | 416.5 | 74.5 | 2.2 | 4 | 7.2 | 304 | 165–166 |
| low | 1920x1080 | map | 541.1 | 59.6 | 1.5 | 3.3 | 14.4 | 21.9 | 132 |
| low | 1920x1080 | flight | 477.8 | 66.4 | 1.7 | 4.1 | 10.9 | 324.3 | 168–194 |
| low | 1280x720 | safehaven | 556.1 | 145.2 | 1.6 | 3.3 | 5.4 | 12.2 | 171–172 |
| low | 1280x720 | combat | 415.4 | 141.6 | 2.3 | 3.8 | 5.3 | 72.3 | 165 |
| low | 1280x720 | map | 603.6 | 160.2 | 1.6 | 2.8 | 4.8 | 12.4 | 110 |
| low | 1280x720 | flight | 511.9 | 125.5 | 1.8 | 3.5 | 6 | 71.7 | 168–194 |
| medium | 1920x1080 | safehaven | 406.1 | 54.4 | 2.1 | 4.2 | 14.5 | 24.8 | 220 |
| medium | 1920x1080 | combat | 350.3 | 53 | 2.4 | 5.8 | 13.6 | 342.1 | 217–218 |
| medium | 1920x1080 | map | 424.8 | 49.2 | 1.9 | 4.4 | 16.5 | 109.7 | 155 |
| medium | 1920x1080 | flight | 366.7 | 49.8 | 2.2 | 5.8 | 13.7 | 515.2 | 250–267 |
| medium | 1280x720 | safehaven | 430.5 | 102.9 | 2.1 | 4.3 | 7.7 | 21.3 | 220 |
| medium | 1280x720 | combat | 356.2 | 112.5 | 2.6 | 4.6 | 6.7 | 74.3 | 217–218 |
| medium | 1280x720 | map | 457.9 | 116.8 | 2 | 3.9 | 6.9 | 13.9 | 197 |
| medium | 1280x720 | flight | 419.7 | 99.6 | 2.1 | 4.5 | 8 | 87.9 | 250–266 |
| high | 1920x1080 | safehaven | 271.8 | 44.1 | 2.9 | 9 | 17.6 | 27.4 | 329 |
| high | 1920x1080 | combat | 260.5 | 41.9 | 3.2 | 8 | 16.7 | 343.4 | 315 |
| high | 1920x1080 | map | 277 | 42.5 | 2.9 | 6.8 | 21 | 32.7 | 289 |
| high | 1920x1080 | flight | 283.5 | 40.3 | 2.8 | 7.7 | 17.6 | 406.2 | 331–379 |
| high | 1280x720 | safehaven | 374.3 | 90.9 | 2.3 | 4.9 | 9.1 | 31.2 | 327 |
| high | 1280x720 | combat | 308.8 | 81.6 | 2.9 | 6.1 | 9.6 | 71.5 | 313–314 |
| high | 1280x720 | map | 342 | 89.5 | 2.6 | 5.6 | 9.6 | 17.4 | 273 |
| high | 1280x720 | flight | 342.5 | 79.8 | 2.5 | 5.8 | 9.9 | 88.7 | 330–374 |

### 3.1 Draw calls (real GPU = SwiftShader; the counts are renderer-independent)
| View | Low | Medium (aim ≤ 250) | High |
|---|---|---|---|
| Safehaven first view | 171–172 | **220** | 327–329 |
| Combat (5 enemies, firing) | 165 | 217–218 | 313–315 |
| Belt map open | 110–132 | 155–197 | 273–289 |
| Mid-flight | 168–196 | **250–267** | 329–379 |
Mid-flight Medium reaches **250–267**, slightly over the §14.6 aim of 250. The aim was defined for the first view (220) and the flight count was never measured before. At these frame times it has no visible cost.

### 3.2 Deploy (SKIP → playing)
| Preset | Size | internal scale | SKIP → belt ready ms | worst deploy frame ms | deploy frames > 100 ms |
|---|---|---|---|---|---|
| low | 1920x1080 (cold) | 0.72 | 3009 | 791 | 3 |
| low | 1280x720 | 0.72 | 2354 | 298 | 1 |
| medium | 1920x1080 (cold) | 0.9 | 3162 | 747 | 3 |
| medium | 1280x720 | 0.9 | 2392 | 274 | 1 |
| high | 1920x1080 (cold) | 1 | 3478 | 880 | 3 |
| high | 1280x720 | 1 | 2495 | 305 | 2 |
SwiftShader needed 4–9 s just for SKIP → `playing`. On the RTX the whole deploy (sliced belt generation included) is 2.4–3.5 s, and the worst single frame is **0.75–0.88 s on a cold start**, 0.27–0.31 s warm. That frame is hidden behind the deploy transition.

### 3.3 Hitches (the main real-hardware finding)
- **First combat and first flight stall for 0.3–0.6 s on the RTX and 0.4–0.9 s on the Iris Xe**, once per session per preset: combat 304–483 ms, flight 324–580 ms on the RTX. Warm repeats are 70–90 ms. The reversed-order run shows the stall follows whichever run comes first, so it is first-use shader/pipeline compilation (enemy, projectile and FX materials; the flight/destination view), not resolution or preset. Players see it at the first enemy contact and the first launch. Real Chrome keeps a disk shader cache, so later sessions are likely shorter (not measured: Playwright uses a fresh profile).
- Medium map at 1080p had one 110 ms frame (cold). Otherwise warm worst frames are ≤ 31 ms everywhere.

### 3.4 CPU- vs GPU-bound
- **Low and Medium are CPU/driver-bound on the RTX.** p50 is 1.6–2.6 ms at both 1080p and 720p, and average fps barely changes with resolution (Medium safehaven 406 vs 431). The floor is ≈ 1.6–2 ms of JS + submission per frame.
- **High at 1080p is partly GPU-bound**: 272 vs 374 fps at 720p (p95 9.0 vs 4.9 ms). SSAO accounts for most of the difference (§5).
- 1% lows are about 2× worse at 1080p than at 720p for every preset (e.g. Low safehaven 67 vs 145), from p99 spikes of 12–21 ms. They are still above 44 fps and far above any refresh rate as averages.

## 4. Visual comparison: GPU vs SwiftShader (`qa/screenshots-gpu/` vs `qa/screenshots/`)
161 of the 175 committed captures were re-rendered on the RTX at Medium. Not re-rendered: 9 hand-assembled comparison JPEGs and 5 PNGs from tests that did not run (`m0-ingame`, `m1-ingame-diagnostics`, `m6-compare-*`) or that failed. Per-image luminance diff (script in §7):
- **Static views are pixel-close**: belt overview, world close-ups, shuttle, title, Safehaven first view (`m3-safehaven-first-view` mean |Δ| 2.6 / 255, `m6-safehaven-fp` 2.9, `m6-world-*` / `m3-belt-overview` 0.2–0.5). Bloom intensity, tone mapping, sky gradients and shadow edges match. **No banding, precision or SSAO artefacts** on the RTX (the set is Medium, so SSAO is not in it; High was checked live in the probes).
- **Large differences are timing, not rendering**: enemy close-ups, low-HP HUD, heart husk and escape frames (mean |Δ| 20–49) show different moments. Creatures are posed or placed differently, the camera is at a different yaw, the global-pulse shell is present in one capture and absent in the other (`m5-heart-husk` vs `m6-heart-husk` swap which side has it), and the HUD timers differ (00:14 vs 00:16). On a fast GPU the same wall-clock waits cover more simulated frames.
- **HUD typography differs**: `--font-display` resolves to **Segoe UI** on Windows instead of the Linux fallback, and `--font-mono` to **Consolas**. No webfont is bundled, so HUD and menus look slightly different per OS. Not a bug, but the owner should judge the HUD on Windows (16b restyle).
- Readability note (already in §34.8): in `m6-hud-lowhp-720.png` (GPU) the top-right objective lines sit over bright orange mushroom caps and are hard to read. That is a framing coincidence of this capture, the known 16b HUD-panel issue.

## 5. Headroom & recommendations
### 5.1 Margin above 60 / 144 Hz (RTX 4060, averages, 1080p)
| Preset | worst-scene avg fps | margin over 144 Hz | frame time p95 | verdict |
|---|---|---|---|---|
| Low | 417 | 2.9× | ≤ 4.1 ms | huge |
| Medium | 350 | 2.4× | ≤ 5.8 ms | huge |
| High | 261 | 1.8× | ≤ 9.0 ms | large on average, but p95 6.8–9.0 ms is at or just over the 6.9 ms budget for 144 Hz (vsync'd 144 Hz would drop some frames, mostly from SSAO) |
The RTX 4060 is far from the limit. **The integrated GPU is the real constraint.** On this laptop, Chrome gives the game the Iris Xe by default even though the game asks for `powerPreference: 'high-performance'` (verified: the game canvas's context reports the Iris Xe without the forcing flag). A typical player on a hybrid laptop therefore gets these numbers:

| Iris Xe (default GPU for Chrome on this laptop) | 1080p avg fps (p95 ms) | 720p avg fps (p95 ms) |
|---|---|---|
| Low | 65–93 (16–23) | 98–132 (12–15) |
| Medium | 55–63 (**32–35**) | 82–89 (14–22) |
| High | 33–39 (34–50) | 54–58 (35–36) |
(Full table: `qa/gpu-perf/irisxe-headed-30s.json`; worst cold hitches 0.6–0.9 s.) Medium at 1080p averages ~60 fps, but **p95 ≈ 33 ms** means frequent 30 fps-class frames, so the default preset has **no headroom** on an integrated GPU at 1080p. High is not viable there. Medium at 720p is comfortable.

### 5.2 Where High's cost goes (RTX 4060, 1080p, 30 s each, temporary local build, §7)
| Variant (High unless noted) | Safehaven avg fps → frame ms | Δ vs base | Combat avg fps | Draw calls |
|---|---|---|---|---|
| High as shipped | 313 → 3.19 | — | 305 | 329 / 315 |
| SSAO off | 391 → 2.56 | **−0.64 ms (−20 %)** | 379 | **224** / 223 |
| SSAO + bloom off (post off) | 404 → 2.47 | −0.72 ms (bloom HQ ≈ 0.08 ms) | 389 | 204 |
| 1 shadow cascade (asked for 0; the engine clamps to 1) | 294 → 3.40 | ≈ 0 (noise) | 306 | 299 / 278 |
| Shadow map 4096 | 289 → 3.46 | +0.27 ms | 286 | 329 |
| Shadow map 4096, 3 cascades, 70 m | 283 → 3.54 | +0.35 ms | 274 | **364** / 353 |
| Set dressing ×2 (every piece drawn twice, offset) | 283 → 3.54 | +0.35 ms | 290 | 329 (merged, +0) |
| Set dressing ×3 | 278 → 3.60 | +0.41 ms | 284 | 329 |
| FX budget ×2 (`fxBudget` 2) | 290 → 3.45 | +0.26 ms (5-enemy combat only) | 290 | 315 |
| Medium as shipped | 428 → 2.34 | — | 377 | 220 |
| Medium, dressing ×2 | 413 → 2.42 | +0.08 ms | 365 | 220 |
| Medium, shadow 4096 | 420 → 2.38 | +0.04 ms | 365 | 220 |
| Medium with High's bloom + renderScale 1.0 | 374 → 2.68 | +0.34 ms | 343 | 223 |
Run-to-run noise is about ±10 % (High base: 313 here vs 272 in the 60 s matrix), so only SSAO is clearly separable on the RTX. **SSAO is ~80 % of High's extra GPU cost and all of its extra draw calls** (the depth prepass, as predicted in §29). Shadows, dressing density and FX are each ≤ 0.4 ms there.

Same variants on the **Iris Xe** (Medium, 30 s, `qa/gpu-perf/irisxe-headroom-variants-30s.json`):
| Variant | 1080p safehaven avg / p95 | 720p safehaven avg / p95 |
|---|---|---|
| Medium as shipped | 61 / 32 ms | 88 / 13.7 ms |
| dressing ×2 | 57.5 / 34 ms (−6 %) | 82.8 / 14.9 ms (−6 %) |
| shadow 4096 | 58.6 / 33 ms (−4 %) | — |
| **post off** | **44 / 27 ms (−28 % avg)** | — |
| High without SSAO (720p) | — | 78.7 / 16.8 ms |
Unexpected: turning post off makes the iGPU **slower** (61 → 44 fps). That also explains why Low is barely faster than Medium at 1080p on the Iris Xe (65 vs 61). Likely cause (not confirmed): the device is created with `antialias: true`. Without the CameraFrame the scene renders through the engine's multisampled backbuffer, while the post path renders with `samples = 1`. On an iGPU at 1080p that MSAA resolve costs more than the whole bloom chain. **Worth a look before raising anything**: Low may be leaving most of its intended savings on the table.

### 5.3 Concrete budgets we could raise (keep Low as the safe preset)
Assumption: Medium must stay playable on an integrated GPU (Iris Xe class, Chrome's default on hybrid laptops); High targets discrete GPUs.
| Budget | Low | Medium (default) | High |
|---|---|---|---|
| Draw calls (first view / flight) | keep ≤ 180 / 200 | raise aim **250 → 300** (CPU cost is ~1.6–2.6 ms total on a 12th-gen i5; draw calls are not the iGPU bottleneck) | aim **≤ 450** (now 329–379) |
| Set-dressing triangles per active world (≈ 17–45k now on Medium) | keep the essential range | **up to 2× (≈ 35–90k)**: +0.08 ms RTX, −6 % on the iGPU | **up to 3×** (+0.41 ms RTX) |
| Shadow map | 1024 × 1 cascade | keep 2048 × 2 (4096 = −4 % iGPU for little visible gain at 1080p) | **4096 × 3 cascades, 70 m** (+0.35 ms RTX, +35 draws) |
| Particles / FX (`fxBudget`) | 0.4 | 1 (iGPU combat p95 already 35 ms) | **2** (+0.26 ms RTX) |
| Post | off; check the MSAA cost above first | bloom as is; **do not add SSAO** | keep SSAO, raise bloom freely; consider SSAO at half res if the iGPU ever matters for High |
| Render scale | 0.72 | 0.9 (iGPU at 1080p is at its limit; do not raise) | 1.0; DPR cap 1.5 is fine on the RTX |
Order to spend the RTX headroom for the target look (High first): (1) dressing density ×2–3 and bigger groves, (2) 3 cascades / 4096 shadows, (3) FX budget ×2, (4) heavier bloom. Re-measure on an iGPU before moving any of these into Medium. Also fix the first-use compile stalls (§3.3: pre-warm enemy/FX/flight materials behind the briefing or deploy) before adding new materials, since every new shader adds to that stall.

## 6. Bugs and issues found (not fixed; game code untouched)
1. **First-use stalls**, 0.3–0.6 s (RTX) and 0.4–0.9 s (Iris Xe), at the first enemy combat and the first pad launch in a session. Repro: fresh browser profile, start a run, fight the first enemy or launch from the first pad (`node scripts/perf/fps.mjs medium 1280x720 30 --headed`, then see `worst frame ms` in the first combat/flight row). Likely shader/pipeline compilation on first use.
2. **Chrome uses the integrated GPU on hybrid laptops despite `powerPreference: 'high-performance'`.** Repro: this laptop, Chrome without flags, read `UNMASKED_RENDERER_WEBGL` from `#game-canvas`'s context → Iris Xe. Not fixable in the game. Add a line to the store page / help ("set Chrome to High performance in Windows Graphics settings") and to the owner checklist.
3. **No-post path slower than post on the iGPU** (Medium post-off 44 vs 61 fps at 1080p; Low ≈ Medium). Repro: §5.2 Iris variants. Suspect the multisampled backbuffer (`antialias: true`); needs a profiler capture to confirm.
4. **Flight draw calls on Medium are 250–267**, slightly over the 250 aim (first view is 220). Informational.
5. **Test harness on Windows**: E02 real pointer-lock `page.mouse.move` (fails on Windows with either renderer), reduced-motion stride bound (fails on fast frames), `worldLook` reserved-circles test 13–15 s vs 5 s timeout, vitest default worker count oversubscribes a 16-thread hybrid CPU. Repro and fix ideas in §2.
6. **Retained heap per restart is ≈ +0.35 MB here** (cloud ≈ +0.2 MB), still bounded by the test. Informational.

## 7. How to reproduce
```
# GPU e2e (Windows, discrete GPU)
$env:E2E_GPU='1'; npm run test:e2e -- --trace off            # add --workers=2 for ~6 min
$env:E2E_QUALITY='default'; $env:QA_ART='1'; npx playwright test --trace off   # screenshots (writes qa/screenshots/)
node scripts/perf/gpuinfo.mjs                                 # which GPU each launch mode gets
# fps probe: build + serve the test build on 4174 (scripts/perf/README.md), then
node scripts/perf/fps.mjs low,medium,high 1920x1080,1280x720 60 --headed --json=out.json
node scripts/perf/fps.mjs medium 1920x1080 30 --headed --lowpower      # integrated GPU
```
- The headroom variants (§5.2) used a **temporary, uncommitted** local build. `src/scene/RenderQuality.ts` read a partial profile override from `localStorage['sporefall.perf']`, and `src/world/SetDressing.ts` appended every dressing piece N times, offset 2.5 m along its right axis, so the triangle and vertex cost is real but the placement is not. It was built with `vite build --mode test --outDir dist-perf` and served on port 4176; both source files were restored right after the build. `fps.mjs --url=… --override='{…}'` drives it. The shipped and test builds ignore that key.
- Image diff: per-pixel luminance |Δ| between `qa/screenshots/X.png` and `qa/screenshots-gpu/X.png`, decoded in Chromium (a temporary script, not committed).
- Raw data: `qa/gpu-perf/*.json` (every row above, plus the headless order check and all variants).
