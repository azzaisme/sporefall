# Rendering and retry measurements for 0.20.0

## Same-seed retries

The old reset destroyed the belt. The new path keeps the current seed’s terrain, vegetation, low-detail meshes and shadow maps. It rebuilds actors from spawn data and resumes each planet’s random sequence at its post-generation checkpoint. Changing seeds still generates a new belt.

Five synchronous resets after simulated damage on all seven worlds took a median of **18.1 ms**, down from **1,108.9 ms** on c337678. The samples in milliseconds were 59.6, 18.1, 25.9, 14.2 and 14.9, compared with 1,208.6, 1,108.9, 1,181.3, 1,102.5 and 959.6. The comparison used the same development fixture, with the scenery identity expectation reversed for the old build and hierarchy-specific fields omitted there. These timings exclude the first rendered frame, page load and network transfer.

## Frame completion

Chromium with SwiftShader on a two-CPU cloud instance, 800 × 450, High, adaptive resolution disabled. Eight samples per pose after warmup. Each time spans a browser animation callback, submission and a WebGL fence. This includes scheduling and polling overhead. The run measures isolated frames with simulation paused. It cannot establish live gameplay FPS or hardware GPU time. With eight samples the reported p95 is the slowest observation.

| Scene | Median ms before → after | Change in time | p95 ms before → after | Draws before → after | Approx. triangles submitted before → after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Safehaven | 1,988 → 1,393 | -29.9% | 2,180 → 1,584 | 37 → 49 | 171,565 → 185,976 |
| First contact | 1,765 → 1,220 | -30.9% | 2,065 → 1,602 | 44 → 50 | 169,495 → 185,061 |
| Flight | 393 → 351 | -10.7% | 609 → 411 | 9 → 17 | 56,488 → 48,685 |
| Heart arena | 2,372 → 1,440 | -39.3% | 2,796 → 2,089 | 44 → 49 | 130,403 → 145,522 |

Smaller terrain and orbital batches allow frustum and horizon rejection. Closed objects use outward winding and back-face culling. Open surfaces keep reverse indices for their visible undersides. The extra indices and batches can increase submitted triangles and draw calls even when fewer pixels need shading. The creature dissolve shader is isolated and the lighting shader uses fixed lamp indices. A separate depth pass was tried and dropped after it increased geometry cost for little gain.

## Reproduce

Start the Vite development server with `npm run dev -- --port 5182`. In another terminal run `node audit-world.mjs` and `node perf.mjs sample`. Supply a Chromium executable through `CHROME` if needed. The latter writes JSON and four screenshots in `release/sample`. Use `BASE` for another server, `QUALITY=0` for Low, or `FRAMES=120` for a longer sample. To repeat the frame baseline, point the same script at a c337678 development server.

## Hardware sign-off

Run the packaged game on representative integrated and discrete GPUs. Measure cold navigation to an interactive title on the intended connection, sustained frame pacing through a full encounter, frame drops during first use of effects, and a long session with repeated seed changes. Target under five seconds to start, 16.7 ms per frame on mainstream hardware and 8.3 ms on high-end hardware. These targets remain unverified.

## 0.21.0 follow-up

The same four-pose development benchmark on SwiftShader at 800 × 450 High, fixed resolution and eight warm samples per pose, produced the following medians. The last column compares the new art and gameplay with 0.20.0. The timing is for isolated frames and includes browser scheduling.

| Scene | 0.19.0 ms | 0.20.0 ms | 0.21.0 ms | Change from 0.20.0 |
| --- | ---: | ---: | ---: | ---: |
| Safehaven | 1,988 | 1,393 | 1,536 | +10.3% |
| First contact | 1,765 | 1,220 | 1,280 | +4.9% |
| Flight | 393 | 351 | 341 | −2.9% |
| Heart arena | 2,372 | 1,440 | 1,608 | +11.6% |

See [the measured frames](evidence/release21/frames.json). The new surface detail carries a rendering cost. No hardware frame rate is implied. Adaptive resolution is excluded from these measurements. During ordinary play it responds to accumulated slow frames, so uneven frame pacing can trigger adjustment. It keeps the HUD at display resolution and gives the renderer a recovery interval before scaling up again.
