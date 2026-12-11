import { defineConfig, devices } from '@playwright/test';

/**
 * E2E tests run against BUILT bundles served by `vite preview`:
 *  - test build (dist-test, port 4174): exposes window.__SPOREFALL_TEST__ snapshots/hooks,
 *  - production build (dist, port 4173): must NOT expose any test hooks.
 * `npm run test:e2e` builds both first.
 */
export const TEST_URL = 'http://127.0.0.1:4174/';
export const PROD_URL = 'http://127.0.0.1:4173/';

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
