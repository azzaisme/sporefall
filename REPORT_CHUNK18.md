# Chunk 18 report — composition and material richness

Branch `chunk/18-composition-materials` (also pushed as `done/18-composition-materials`). Full write-up: `IMPLEMENTATION_STATUS.md` §38. Everything was measured in headless Chromium + SwiftShader at 1280×720 in a 4-vCPU container. **No real GPU was available**, so GPU costs are estimates. The owner should re-measure Medium on the Iris Xe (QA_REPORT known issue 11).

## Gates (idle machine, final code)
| Command | Result |
|---|---|
| `npm ci` | exit 0 (after a container restart; node_modules reinstalled) |
| `npm run typecheck` | exit 0 |
| `npm test` | **49 files passed, 1 skipped; 444 tests passed, 1 skipped** (+5 in `chunk18.test.ts`; `collisionIdentity.test.ts` green, digests not regenerated) — 124 s |
| `npm run build` | exit 0 (single-chunk size warning as before) |
| `npm run test:e2e -- --trace off` (suite default Low) | **59 passed, 0 failed, 13 skipped** in **two consecutive full runs** on the final code (26.4 min, 26.5 min); an earlier run with only the E11 split was also clean (26.6 min) |
| `npm run package` | exit 0; `release/sporefall-itch.zip` **888.3 KiB** (909,593 B) |

## The changes, each validated on its own
Deterministic captures (`tests/e2e/render-audit.spec.ts`, seed `CONTRACT-7`, frozen time, fixed framing). Before = `qa/render-audit/18-00-before` (chunk-17 code); after = `18-01-after`. Per-cause ablations come from one build with test-build switches (`renderDebug`: `shaderDetail`, `haze`, `vista`, `spawnPitch`). Stats are committed; the PNGs are git-ignored and the comparison sheets are in `qa/screenshots/m18-*.jpg`.

1. **Shared shader-generated surface detail** (`src/art/ShaderDetail.ts`, commit `208c71c`). It is installed by the shared `applySurface`, one GLSL set per surface class, so no object gets its own code, and nothing is a texture or a file.
   - **Ground:** three octaves of mottling with a warm/cool drift, pale grit and dark pebbles, lighter dust drifts on flat ground, and thin dark cracks. High adds a finer octave and normal grit.
   - **Rock:** radial strata, mottling and dust on the up-facing facets. High adds grit.
   - **Mushroom caps:** speckle plus fake translucency (wrap lighting and a warm back-light when the sun is behind a cap).
   - **Crystals and the glow class:** fresnel edges. High adds an inner refraction pattern and sparkle.
   - **Creatures:** bind-pose speckle and flecks (they do not swim when creatures move), a dorsal gradient, and wetter organ gloss.
   - **Levels:** Low = the chunk-17 shading; Medium = ALU-only albedo detail; High = everything.
   - **Validated by** `m18-materials.jpg` (on vs off; High vs High at the Medium level) and `m18-ablation-first-view.jpg`. Draw calls ±0, triangles ±0.
2. **Violet atmosphere** (same commit). A ground veil hugging the active world (shared fog chunk, every preset) and violet belt fog from 30 m. Validated by the `haze: false` ablation: the horizon separates from the sky and the planetoids gain depth. ±0 draws.
3. **Rock edge wear, brighter tendrils, sun halo** (`f8bfebc`). Per-vertex convexity wear in `boulder()` (colour only, no RNG draws), network strand emission 0.2 → 0.4, and a wide soft halo around the sun disc.
4. **First-view composition** (`3824b95`):
   - **Decorative-only "vista" set dressing**, planned last from its own RNG, so every existing piece, vein and framing collider is bit-identical (unit-tested). It adds dark chunky rubble in the lower corners, a broken rim of low rubble / amethyst / button-mushroom silhouettes along the horizon arc, a glowing pod growth rooted inside the nearest solid rock cluster in view, and a sparse low rim around every landing circle.
   - **Clearances:** all free pieces are walk-over (≤ 0.8 m) and stay clear of reserved circles, deposits and their sight lines, the terminal wedge and the corridors.
   - **Crystals:** decor crystals are now violet-blue amethyst; deposits stay the only cyan.
   - **Camera:** spawn pitch −6.9° → −11.5° (eye height and FOV unchanged); the sun sits 19° up so it stays in frame.
   - **Validated by** the `vista: false` and `spawnPitch: −0.12` ablations. `collisionIdentity.test.ts` is green, with the digests not regenerated.

## Cost per preset (13 scenes each; SwiftShader frame times are relative only)
| Preset | Draw calls, first view | Mean draws | Scene triangles, first view | SwiftShader median frame, 13-scene mean |
|---|---|---|---|---|
| Low | 173 → 170 | 127 → 127 | 366k → 371k (+1.5 %) | 173 → 176 ms |
| Medium | 221 → 220 | 171 → 171 | 488k → 495k (+1.4 %) | 278 → 282 ms |
| High | 358 → 356 | 278 → 279 | 2.82M → 2.85M (+1.2 %) | 691 → 726 ms |

- **Draw calls are unchanged.** The vista pieces merge into the existing dressing meshes, and the detail lives in the shaders.
- **Frame-time differences are inside SwiftShader noise.** Same-build repeats of the Low first view gave 167–183 ms; Medium detail on vs off gave 253 → 269 ms over 6 scenes.
- **Medium's per-pixel cost** is about 3–6 value-noise evaluations on the ground and no texture fetches: an estimate, not measured on a GPU.

## E2E late-suite timing flakes: cause and fix
- **The flaky tests were not near their test budgets.** Measured in a clean run: transfer E05 used 28 s of 120 s, upgrades E04 30 s of 120 s, ui E13 102 s of 240 s.
- **The real cause was wall-clock waits on simulated durations.** The game clamps the frame delta to 0.1 s, so under SwiftShader game time runs at about 0.35–0.6× wall time, and any extra CPU load pushed a reload, walk, launch, landing or countdown past a 2–8 s wall timeout.
  - **Fix:** `helpers.pollSim` budgets those waits in game seconds. The numbers are the same; a wall cap still catches a stalled simulation.
- **run.spec E11 really overran its budget:** about 66 s against the 60 s default. Its `localStorage.clear()` also wiped the seeded Low quality, so its run started on Medium.
  - **Fix:** split into two tests (7.5 s + 26.9 s) with every assertion kept.
- **Five default-budget tests used 59–76 % of 60 s** in a clean run (packaging iframe, quality High, enemies wildlife damage, two player tests). They now have explicit 120 s budgets.
- **Ruled out by a probe:** page reuse. The shared serial pages do inherit the Low `storageState`.
- **No assertion was weakened.**
- **Proof:** two consecutive full runs on the final code were both 59 passed / 0 failed / 13 skipped (26.4 min and 26.5 min). An earlier run with the E11 split only was also clean (26.6 min).

## Screenshots to view
- `qa/screenshots/m18-compare-reference.jpg`: reference | Medium first view | High first view | High Skitter.
- `qa/screenshots/m18-before-after-low.jpg`, `-medium.jpg`, `-high.jpg`: six scenes each, before vs after.
- `qa/screenshots/m18-ablation-first-view.jpg`: each change switched off on its own.
- `qa/screenshots/m18-materials.jpg`: shader detail on/off, and High vs High at the Medium level.
- Release set `qa/screenshots/m0`–`m6` recaptured on Medium: `E2E_QUALITY=default QA_ART=1` (Medium). The first full run reached test 61 of 72 (53 passed, 2 failed: `adversarial` retry and `qa-art` heart/extraction/escape) before the container restarted. The rest (transfer, ui, upgrades, world) plus the two failures were rerun: adversarial, ui, upgrades and world passed. `qa-art` heart/extraction/escape failed twice on wall-clock waits for simulated steps (holdout start, boarding → escape) and once on its 7 min budget; after moving those waits to the game clock and a 12 min budget it **passed (9.9 min)**. **`transfer` E05 fails at Medium when run in a fresh browser**: the worst flight frame is 4.0–4.2 s against its < 3 s bound (it passed with 0.72 s inside the full Medium run, where earlier specs had already compiled the programs; chunk-17 code in the same isolated Medium run also fails E05, on its 60 ms prepare-slice bound, with a 0.92 s worst frame). See "What still differs" / QA_REPORT known issue 12. The committed `m0`–`m6` PNGs are this chunk's Medium captures (the Low gate runs rewrite them and they were restored from git after each).

## What still differs from the reference (honest; §38.6)
- **World scale.** Safehaven has an 18 m radius, so the horizon is 7–8 m away. There is no wide lit valley receding into the distance, and there cannot be one without bigger worlds.
- **No new tall framing.** Keeping collision identity green means every new piece is walk-over or sits inside existing collision. So there are no tall crystal walls, no giant left-side mushrooms, no big corner boulders and no arch. The corners get low dark rubble, and the mid-ground feature is a pod growth on an existing rock.
- **Procedural noise, not painted texture.** The detail is value noise. The cracks read as meandering dark veins. Gill striping is still geometric. The "translucency" is a wrap + back-light term, not subsurface scattering. Creature speckle is subtle at Medium distances.
- **Planetoids** got mottling, haze and brighter tendrils, but no new glowing crowns.
- **Cold first flight at Medium (open issue).** In a fresh browser on SwiftShader at Medium, the first flight's worst frame is 4.0–4.2 s, against `transfer` E05's < 3 s bound. Inside the full suite it is 0.72 s, and every Low run passes. The flight compiles the same single program as chunk 17 (hitch probe `qa/render-audit/18-04-hitch`: first trip 1 program), so the program count did not grow; the larger detail shaders make that cold compile slower on a CPU rasterizer. The bound was left as it is. Next step: warm that program behind the deploy, as 17 F8 did for creatures, once it has been identified.
- **SwiftShader only.** No GPU timing. The Iris Xe Medium budget (p95 ≈ 33 ms at 1080p) needs re-measuring with `scripts/perf/fps.mjs`.
