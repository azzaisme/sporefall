import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: {
    __SPOREFALL_TEST_HOOKS__: 'false',
    __SPOREFALL_VERSION__: JSON.stringify('test'),
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
