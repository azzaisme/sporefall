import { defineConfig } from 'vitest/config';

/**
 * Balance bot runs (chunk 14a, spec §16.4) — not part of `npm test` (minutes of simulation).
 *   npm run balance                       # default seeds × Easy/Normal/Hard
 *   BOT_SEEDS=7,11 BOT_DIFF=normal BOT_BUILD=economy npm run balance
 */
export default defineConfig({
  define: {
    __SPOREFALL_TEST_HOOKS__: 'false',
    __SPOREFALL_VERSION__: JSON.stringify('test'),
  },
  test: {
    include: ['tests/balance/**/*.test.ts'],
    environment: 'node',
    testTimeout: 3_600_000,
  },
});
