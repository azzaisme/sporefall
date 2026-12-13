import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: {
    __SPOREFALL_TEST_HOOKS__: 'false',
    __SPOREFALL_VERSION__: JSON.stringify('test'),
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    // GPU_QA §2.1: the default worker count oversubscribed a 16-thread hybrid CPU (E-cores) and
    // CPU-heavy tests missed their timeouts. Cap at 4 (cores − 1 on small machines).
    maxWorkers: Math.max(1, Math.min(4, availableParallelism() - 1)),
  },
});
