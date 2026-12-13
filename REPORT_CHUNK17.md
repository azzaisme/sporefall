# Chunk 17 report — global rendering and geometry quality audit

Branch `chunk/17-render-audit` (also pushed as `done/17-render-audit`). Full write-up: `IMPLEMENTATION_STATUS.md` §37. Everything below was measured in headless Chromium + SwiftShader at 1280×720 in a 4-vCPU container; **no real GPU was available**, so GPU costs are estimates from `qa/GPU_QA.md` and the owner should re-measure (QA_REPORT known issue 9, checklist).

## Gates (idle machine, final code)
| Command | Result |
|---|---|
| `npm ci` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm test` | **48 files passed, 1 skipped; 439 tests passed, 1 skipped** (+15 new: collision identity 2, render audit 13) |
| `npm run build` | exit 0 |
| `npm run test:e2e -- --trace off` | **58 passed, 0 failed, 13 skipped** (28.0 min, suite default Low); `quality.spec` draw calls Low 172 / Medium 220 / High 360 |
| `npm run package` | exit 0; `release/sporefall-itch.zip` **883.0 KiB** |

Honest history: before the last fix (F10, below), three full e2e runs each lost 1–3 *different* late-suite timing tests (ui E13, transfer E05, upgrades E04 — the trio 16c also hit), each green alone; the run above is the first fully green one after F10. The Medium release-screenshot run (`E2E_QUALITY=default QA_ART=1`) went 59 passed / 6 failed (SwiftShader timeouts) before F10; the failing specs passed on rerun after it.

## Root causes found by the audit (before any fix)
1. **No anti-aliasing on Medium / High.** The CameraFrame rendered the world into a single-sample HDR target (`rendering.samples = 1`); the device's MSAA only applied to the backbuffer the compose quad was drawn into.
2. **The viewmodel bypassed the post chain.** A second camera drew the gun after compose straight into the MSAA backbuffer: aliased world + MSAA gun, no bloom on the gun, two tone-mapping paths.
3. **Render scale shrank the canvas** (921×518 on Low, 1152×648 on Medium at 1280×720 CSS) and the browser upscaled the whole frame; DPR changes (zoom, other monitor) were never re-read.
4. **Low rasterised every mesh into a 4× MSAA backbuffer** — the likely reason Low was barely faster than Medium on the Iris Xe and why post-off was slower than post-on there (GPU_QA §5.2). SwiftShader agrees: Low first view 550 → 233 ms/frame once it went away.
5. **ACES fit rotated emissive hues by 14–17°** as they brightened (magenta caps 322° → 306°, gill orange 27° → 41°, hot spots 40° → 55°, Sporeling lime 84° → 67°) and washed crystal tops to white.
6. **Bloom threshold 0.85 with the engine's 0.5× soft knee** let everything above ~0.43 linear — plain sun-lit caps, stalks, ground — bloom.
7. **Specular**: every module set its own gloss (0.16–0.8) at full dielectric F0, and the sun rim light behind silhouettes added a grazing specular lobe → plastic edge streaks; materials differed by colour only.
8. **Normals not recomputed after displacement**: lathe ruffle / knobs / wobble / bend, ellipsoid jitter, tapered tubes, and High terrain micro-relief; High ground also had per-triangle hash grain (salt-and-pepper checkerboard).
9. **Stretched primitives**: creature limbs were flat-shaded tapered prisms; claws / fangs / strands were chains of separately capped prisms.
10. **Size-blind tessellation**: lathe / tube segment counts were the same for a 0.3 m sprout and a 2.5 m giant cap.
11. **No AO on props** (only the terrain's baked cavity term; SSAO on High only). **One shadow bias pair** sized for Low's 1024 map.
12. **LOD inversion on High**: a neighbour world's mid LOD (fixed f = 19) was coarser than its far LOD (f = 20).
13. **Lazy materials → first-use shader compiles**: first creature 2 programs (forward + shadow), first shot 1.
14. **Pre-existing collision bug found while recording the guard**: on High, `boulder()` / `lathe()` drew extra RNG values, so Glass Reef shelves and Marrow Knot spires got different collision capsules and footprints than on Low / Medium.

## Fixes (each through shared code, validated on its own)
| # | Fix | Validation |
|---|---|---|
| C1 | High draws the same RNG as base (local generator for extra detail) | `collisionIdentity.test.ts`: digests of every model / planet collision world / framing collider recorded from `8b0dbee`; High now equals base |
| F1 | `antialias:false`; native backbuffer (CSS × min(DPR, cap)), DPR media-query resync; HDR frame + **SMAA on every preset**; viewmodel rendered **inside** the frame (`ViewmodelPassEffect`); 3D scale as `renderTargetScale` | `m17-aa-isolation.jpg` (no AA / SMAA / SMAA + CAS / scale 1, one build); CAS sharpening rejected (re-created stair-steps) |
| F2 | **Neutral** tone mapping, exposure 1.5, bloom thresholds 1.6 / 1.5 | `m17-tonemap-bloom.jpg`; hue table; bright-pixel saturation 0.555 → 0.624 (Medium first view), 0 % clipped |
| F3 | `art/Surfaces.ts`: one gloss / specularity / metalness table for every lit material; rim light diffuse-only | `m17-materials.jpg` |
| F4 | `GeoBuilder.smoothNormals` after displacement (welded seams); High terrain normals from the displaced mesh, coherent grain, facet blend 0.22 | `m17-normals.jpg` (switch off / on, one build); seam unit test |
| F5 | `art/Organic.ts` sweeps (taper, bulge, bow, domed caps) for limbs / claws / strands; size-aware tessellation floor in multiples of the authored count | `m17-organic.jpg`, `m17-tessellation.jpg`; creature budgets kept (Skitter 3,806 → 3,696) |
| F6 | Baked contact AO in every prop / dressing model (RGB only); shadow bias per preset, High 4096 × 3 cascades | `m17-contact-ao.jpg`, `m17-shadows.jpg` (no acne; little visible change in these views because the key light is behind the camera) |
| F7 | Mid LOD never coarser than far LOD | unit test |
| F8 | Shader warm-up (species views + muzzle flashes, sub-pixel, 3 frames once the run camera renders) | hitch probe: first creature 2 → 0, first shot 1 → 0 programs |
| F10 | Software rasterisers (SwiftShader, llvmpipe): SMAA auto-off, and Low skips the HDR frame (QA / audit captures force them on); briefing countdown on wall-clock time (pre-existing bug: it counted the clamped 0.1 s frame delta, so on a slow device the "≤ 7 s" briefing lasted 20+ s) | measured SMAA ≈ 100–250 ms/frame on SwiftShader; failing Medium specs pass after it; final e2e green |
| F9 | Dynamic resolution on Medium / High (lowers the 3D scale only under sustained > 22 ms frames, recovers, never above the preset) | unit tests |
| H | Windows harness fixes from GPU_QA §2 (E02 cursor before lock, reduced-motion settle, vitest ≤ 4 workers, worldLook single expect) | suites green |

## Per preset (before → after, 13 identical scenes, `qa/render-audit/08-*`)
| Preset | First-view draws | Mean draws | First-view scene triangles | SwiftShader frame (relative only) |
|---|---|---|---|---|
| Low | 168 → 173 | 127 → 127 | 339k → 366k | mean 138 → 188 ms (first view 550 → 233 ms in the AA-only step) |
| Medium | 218 → 221 | 165 → 168 | 461k → 488k | 219 → 285 ms |
| High | 320 → 358 | 244 → 278 | 2.14M → 2.82M | 549 → 755 ms |
SwiftShader pays per pixel for SMAA's full-screen passes, so its Medium / High times rose; that is a CPU-rasteriser artefact, not a GPU estimate. GPU estimate: High +0.35 ms for the cascades (measured in GPU_QA) + SMAA (sub-millisecond); Medium on an iGPU gains SMAA and loses the MSAA backbuffer, with dynamic resolution as the safety net — **unmeasured**.

## Screenshots to view
- `qa/screenshots/m17-compare-reference.jpg` — target vs Medium / High after.
- `qa/screenshots/m17-before-after-medium.jpg`, `-high.jpg`, `-low.jpg`, `-world.jpg`, `-title.jpg` — same seed, framing, frozen time.
- Per cause: `m17-aa-isolation.jpg`, `m17-tonemap-bloom.jpg`, `m17-materials.jpg`, `m17-normals.jpg`, `m17-organic.jpg`, `m17-tessellation.jpg`, `m17-contact-ao.jpg`, `m17-shadows.jpg`.
- Release QA set recaptured on Medium: `qa/screenshots/m0`–`m6`, `m16b` PNGs (59 passed / 6 SwiftShader timeouts, failing specs rerun green after F10; the `m6-*` art captures force SMAA on).

## What still differs / open
- Still a faceted, untextured low-poly cousin of the painterly reference: no textures, subsurface, GI or volumetrics. The fixes remove the "shiny procedural primitive" tells; they do not add painterly material detail. On the default Medium first view the change is subtle; it is clearest up close and on High.
- No screen-space contact shadows (bias + High cascades only); SSAO cost on High unchanged.
- The first trip to another world still compiles one shader program.
- Nothing was measured on the owner's RTX 4060 / Iris Xe; please re-run `scripts/perf/fps.mjs` (checklist in QA_REPORT).
