import { defineConfig } from 'vite';

/**
 * Vite configuration.
 *
 * - `base: './'` keeps every asset URL relative so the build runs from any nested path and inside
 *   the itch.io iframe (spec §14.1).
 * - `--mode test` builds a separate bundle (into `dist-test/`) with `__SPOREFALL_TEST_HOOKS__`
 *   defined as `true`; this is the only build that installs `window.__SPOREFALL_TEST__`. The
 *   production build defines it as `false`, so the hook module is dead code and is removed.
 */
export default defineConfig(({ mode }) => ({
  base: './',
  define: {
    __SPOREFALL_TEST_HOOKS__: JSON.stringify(mode === 'test'),
    __SPOREFALL_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.0.0'),
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 2500,
    assetsInlineLimit: 0,
  },
  server: {
    port: 5173,
  },
  preview: {
    port: 4173,
  },
}));
