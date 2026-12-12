import { defineConfig, devices } from '@playwright/test';

/**
 * Release smoke test (`npm run package:smoke`): runs only `packaging.spec.ts` against the
 * extracted release ZIP (`SPOREFALL_PACKAGE_DIR`, set by scripts/smoke-package.mjs). The spec
 * starts its own static servers (nested path + itch-like cross-origin iframe host), so no
 * preview servers are needed here.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: 'packaging.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  outputDir: 'test-results/package',
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 720 },
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
});
