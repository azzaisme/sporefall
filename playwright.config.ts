import { defineConfig, devices } from '@playwright/test';

/**
 * E2E tests run against BUILT bundles served by `vite preview`:
 *  - test build (dist-test, port 4174): exposes window.__SPOREFALL_TEST__ snapshots/hooks,
 *  - production build (dist, port 4173): must NOT expose any test hooks.
 * `npm run test:e2e` builds both first.
 */
export const TEST_URL = 'http://127.0.0.1:4174/';
export const PROD_URL = 'http://127.0.0.1:4173/';

/**
 * Render quality for the test build (port 4174): specs start on quality LOW (no bloom/SSAO, one
 * shadow cascade) through a seeded `sporefall.settings.v1`, because SwiftShader spends most of
 * the suite's time rendering post effects. Medium (the shipping default) is covered by every
 * production-URL spec (port 4173 has no seeded settings) and `quality.spec.ts`; High by
 * `quality.spec.ts`. `E2E_QUALITY=default` runs the whole suite on the app's default instead.
 */
const QUALITY_STATE = process.env.E2E_QUALITY === 'default' ? undefined : 'tests/e2e/low-quality.state.json';

/**
 * `E2E_GPU=1` (GPU QA pass, qa/GPU_QA.md): hardware WebGL through ANGLE/D3D11 instead of SwiftShader
 * (Windows; `--force_high_performance_gpu` picks the discrete GPU on hybrid laptops). `E2E_HEADED=1`
 * runs headed. Unset = Playwright defaults, as in the cloud runs.
 */
const GPU_LAUNCH = process.env.E2E_GPU === '1'
  ? { launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--force_high_performance_gpu'] } }
  : {};
const HEADED = process.env.E2E_HEADED === '1' ? { headless: false } : {};

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  outputDir: 'test-results',
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 720 },
    baseURL: TEST_URL,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    ...(QUALITY_STATE ? { storageState: QUALITY_STATE } : {}),
    ...GPU_LAUNCH,
    ...HEADED,
  },
  webServer: [
    {
      command: 'npx vite preview --mode test --outDir dist-test --host 127.0.0.1 --port 4174 --strictPort',
      url: TEST_URL,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: 'npx vite preview --outDir dist --host 127.0.0.1 --port 4173 --strictPort',
      url: PROD_URL,
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
