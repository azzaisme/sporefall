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

## 0.22.0 · Lighting cost

High quality, 800 × 450, Chromium with SwiftShader, adaptive resolution off. Eight timed frames per fixed view after warmup, with no route active. Each sample includes waiting for the WebGL fence. The median uses nearest rank. With only eight frames the reported p95 is the slowest sample.

| Scene | 0.21 median ms | 0.22 median ms | Change | Slowest ms, 0.21 → 0.22 |
| --- | ---: | ---: | ---: | ---: |
| Safehaven | 1535.8 | 1141.2 | −25.7% | 1766.1 → 1851.4 |
| First contact | 1279.9 | 968.8 | −24.3% | 1511.7 → 1148.1 |
| Flight | 340.6 | 291.3 | −14.5% | 389.7 → 471.5 |
| Heart arena | 1607.8 | 1346.2 | −16.3% | 1796.8 → 1829.3 |

The [previous samples](evidence/release21/frames.json) and [new samples](evidence/release22/frames.json) have matching draw and triangle counts. Distant bodies and emissive crystals now skip local lighting work. The flight screenshots matched pixel for pixel. Differences in Safehaven and the arena were concentrated in the updated HUD text. Three scenes had a slower worst frame. These short software runs show a reduction in median cost, with hardware frame pacing still to verify.

## 0.23.0 · From navigation to Safehaven

The orbital menu now uses the game’s orbital artwork with a CSS signal. Chromium submitted zero world draws while the menu was open. Reduced motion disables the signal animation. The selected belt is built after mouse capture, so visiting the menu no longer builds a disposable default belt.

| Median time, seconds | 0.22.0 | 0.23.0 |
| --- | ---: | ---: |
| Title button present, five launches | 3.64 | 1.21 |
| Two animation frames and a WebGL fence after the title appeared, five launches | 6.42 | 1.23 |
| Navigation through first gameplay frame, three playthroughs of the menus | 25.22 | 9.35 |
| Begin Descent through first gameplay frame, same three runs | 4.02 | 7.44 |

The two title measurements used separate launches from the gameplay test. The fence measures completion of previously submitted commands. It cannot measure display presentation. The new menu does no 3D scene work, so the first two rows reflect a change in what gets rendered. The gameplay test clicks through the menus as soon as Playwright can interact, waits for the gameplay HUD and then waits on a WebGL fence. Browser input scheduling affects the total. The first pair ran alongside other tests and there was CPU contention during the experiment. The new build reached gameplay sooner in each pair, with more work between Begin Descent and landing.

Chromium, SwiftShader, 800 × 450, fresh browser contexts, local production files. These are small samples taken during development, before final combat and results UI changes. They exclude internet transfer time and do not establish gaming GPU performance. To compare two locally served builds, run `node startup.mjs http://localhost:5197/old/ http://localhost:5197/new/`. The [raw samples](evidence/release23/startup.json) use milliseconds.
