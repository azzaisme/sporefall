#!/usr/bin/env node
/**
 * Smoke-test release/sporefall-itch.zip (spec §17.1 step 3): extract it into a fresh temp
 * directory, check the listing (index.html at the root, no source maps, nothing outside the
 * runtime set), then run tests/e2e/packaging.spec.ts against the EXTRACTED files — served from a
 * nested path (/games/sporefall/) and inside an itch-like cross-origin iframe, booted to the
 * title and into a run with Playwright. Run `npm run package` first.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const zipPath = join(root, 'release', 'sporefall-itch.zip');

function fail(msg) {
  console.error(`package:smoke: ${msg}`);
  process.exit(1);
}

if (!existsSync(zipPath)) fail('release/sporefall-itch.zip not found — run `npm run package` first.');
const files = unzipSync(readFileSync(zipPath));
const names = Object.keys(files).sort();
if (!names.includes('index.html')) fail('index.html is not at the ZIP root.');
const allowed = /^(index\.html|THIRD_PARTY_NOTICES\.txt|assets\/[A-Za-z0-9._-]+\.(js|css))$/;
const unexpected = names.filter((n) => !n.endsWith('/') && !allowed.test(n));
if (unexpected.length) fail(`unexpected files in the ZIP: ${unexpected.join(', ')}`);

const dir = mkdtempSync(join(tmpdir(), 'sporefall-zip-'));
for (const [name, data] of Object.entries(files)) {
  if (name.endsWith('/')) continue;
  const out = join(dir, name);
  if (!out.startsWith(dir)) fail(`unsafe path in ZIP: ${name}`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, data);
}
console.log(`package:smoke: ${(statSync(zipPath).size / 1024).toFixed(1)} KiB ZIP, ${names.length} entries, extracted to ${dir}`);
for (const n of names) console.log(`  ${n}`);

const r = spawnSync('npx', ['playwright', 'test', '-c', 'playwright.package.config.ts', '--trace', 'off'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, SPOREFALL_PACKAGE_DIR: dir },
});
rmSync(dir, { recursive: true, force: true });
if (r.status !== 0) fail(`Playwright smoke test failed (exit ${r.status}).`);
console.log('package:smoke: OK — the extracted ZIP boots from a nested path and inside an iframe.');
