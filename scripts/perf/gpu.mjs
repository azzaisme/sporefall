// Hardware-GPU launch options for Chromium (GPU QA pass). Only used when E2E_GPU=1 (playwright.config.ts)
// or by the perf probes in this folder; the default cloud runs keep Playwright's defaults (SwiftShader).
// --force_high_performance_gpu picks the discrete GPU on hybrid (Optimus) laptops.
export const GPU_ARGS = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--force_high_performance_gpu', '--disable-frame-rate-limit', '--disable-gpu-vsync'];

/** @param {{ headed?: boolean, uncapped?: boolean, lowPower?: boolean }} [o] lowPower: integrated GPU on hybrid laptops (Chromium's own default there). */
export function gpuLaunchOptions(o = {}) {
  let args = o.uncapped === false ? GPU_ARGS.filter((a) => a !== '--disable-frame-rate-limit' && a !== '--disable-gpu-vsync') : GPU_ARGS;
  if (o.lowPower) args = args.map((a) => (a === '--force_high_performance_gpu' ? '--force_low_power_gpu' : a));
  // channel 'chromium' = full Chrome for Testing (new headless / headed), closest to a player's Chrome.
  return { headless: !o.headed, channel: 'chromium', args };
}
