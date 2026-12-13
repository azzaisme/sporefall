# Perf probes (chunk 14a)

Dev-only Playwright scripts used for the §29.2 measurements in `IMPLEMENTATION_STATUS.md`. They drive the
**test build** through `window.__SPOREFALL_TEST__` and print numbers; they are not part of any test suite.

```
npm run build:test
npx vite preview --mode test --outDir dist-test --host 127.0.0.1 --port 4174 --strictPort &
node scripts/perf/pad.mjs          # background destination-view build while walking to a pad
node scripts/perf/flight.mjs       # frame intervals > 300 ms during a real flight (pass `finish` to skip sliced generation)
node scripts/perf/gc.mjs           # JS allocation per simulation tick: idle / walk / combat
# heapprof.mjs needs the unminified dev server: npx vite --mode test --host 127.0.0.1 --port 4175 &
node scripts/perf/heapprof.mjs combat   # top allocation sites (sampling heap profiler), modes: idle | walk | combat
```

Headless Chromium renders with SwiftShader: use the CPU-side numbers (slices, allocation), not frame rates.

## Real-GPU probes (GPU QA pass, `qa/GPU_QA.md`)
Windows + hardware GPU. `gpu.mjs` holds the shared launch options (ANGLE/D3D11, discrete GPU, frame cap off).
```
node scripts/perf/gpuinfo.mjs                       # WebGL UNMASKED_RENDERER per launch mode (SwiftShader vs GPU)
node scripts/perf/fps.mjs low,medium,high 1920x1080,1280x720 60 --headed --json=out.json
                                                    # avg fps, 1% low, p50/p95/p99, worst frame, draw calls: safehaven, combat, map, flight
node scripts/perf/fps.mjs medium 1920x1080 30 --headed --lowpower   # integrated GPU on hybrid laptops
```
`E2E_GPU=1` (and `E2E_HEADED=1`) run the Playwright suite on the hardware GPU; unset keeps the cloud defaults.
