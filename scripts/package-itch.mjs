#!/usr/bin/env node
/**
 * Package dist/ into release/sporefall-itch.zip with index.html at the ZIP ROOT (spec §17.1).
 *
 * Deterministic: files sorted by path, fixed timestamps, no source maps. The archive is read
 * back and verified (index.html at root, every file present and byte-identical) before exit.
 * Release checks before zipping: relative URLs only, no source maps or `sourceMappingURL`
 * comments, and no test hooks (`__SPOREFALL_TEST__` must not appear in any shipped file).
 * `npm run package` builds first; `npm run package:itch` zips an existing dist/.
 * Smoke test of the archive: `npm run package:smoke` (scripts/smoke-package.mjs).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync, zipSync } from 'fflate';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const outDir = join(root, 'release');
const outFile = join(outDir, 'sporefall-itch.zip');
const FIXED_MTIME = new Date('2026-01-01T00:00:00Z');
const EXCLUDE = [/\.map$/i, /(^|\/)\.DS_Store$/, /(^|\/)Thumbs\.db$/i];

function fail(msg) {
  console.error(`package:itch: ${msg}`);
  process.exit(1);
}

if (!existsSync(join(dist, 'index.html'))) fail('dist/index.html not found — run `npm run build` first.');

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const files = walk(dist)
  .map((full) => ({ full, path: relative(dist, full).split(sep).join('/') }))
  .filter(({ path }) => !EXCLUDE.some((re) => re.test(path)))
  .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

const html = readFileSync(join(dist, 'index.html'), 'utf8');
if (/(?:src|href)="\/(?!\/)/.test(html)) fail('dist/index.html contains root-absolute asset URLs; Vite base must be "./".');

for (const { full, path } of files) {
  if (!/\.(html|js|mjs|css|txt|json)$/i.test(path)) continue;
  const text = readFileSync(full, 'utf8');
  if (text.includes('__SPOREFALL_TEST__')) fail(`${path} contains test hooks (__SPOREFALL_TEST__) — build without --mode test.`);
  if (text.includes('sourceMappingURL')) fail(`${path} references a source map.`);
  if (/["'(]\/assets\//.test(text)) fail(`${path} contains a root-absolute /assets/ URL.`);
}

const entries = {};
for (const { full, path } of files) entries[path] = [new Uint8Array(readFileSync(full)), { mtime: FIXED_MTIME, level: 9 }];
const zipped = zipSync(entries);

mkdirSync(outDir, { recursive: true });
writeFileSync(outFile, zipped);

// Verify by reading the archive back.
const check = unzipSync(readFileSync(outFile));
const names = Object.keys(check).sort();
if (!names.includes('index.html')) fail('verification failed: index.html is not at the ZIP root.');
for (const { full, path } of files) {
  const a = check[path];
  const b = readFileSync(full);
  if (!a || a.length !== b.length || !Buffer.from(a).equals(b)) fail(`verification failed for ${path}`);
}

const total = files.reduce((n, f) => n + statSync(f.full).size, 0);
console.log(`package: wrote ${relative(root, outFile)} (${(zipped.length / 1024).toFixed(1)} KiB zipped, ${(total / 1024).toFixed(1)} KiB raw)`);
for (const n of names) console.log(`  ${n}`);
