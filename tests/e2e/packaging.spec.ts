/**
 * E14 — production packaging (spec §16.2, §17.1 step 2).
 *
 * Serves a PRODUCTION build from a nested static path (`/games/sporefall/`) on one origin and
 * embeds it in itch-like host pages served from a second origin (cross-origin iframe, as on
 * itch.io where the game lives on its own CDN host). Checks:
 *  - every request the game makes stays under the nested prefix (an absolute `/assets/...` URL
 *    would escape it and is recorded as a failure), no 404s, no external requests, no console
 *    errors, no `window.__SPOREFALL_TEST__`;
 *  - boot to title and into a real run (briefing → playing) both top-level and inside the iframe;
 *  - click-to-lock inside the iframe acquires a REAL pointer lock on the game canvas, keyboard
 *    input reaches the iframe after that click, and focus leaving the iframe pauses the run;
 *    RESUME re-locks;
 *  - fullscreen: with `allowfullscreen` the Settings button enters/leaves real fullscreen from
 *    inside the iframe and the canvas follows the new size; without it the button is disabled
 *    and the help text points at the host's fullscreen control.
 *
 * Production builds have no test hooks, so state is read from the DOM (`data-phase`,
 * `data-overlay` on <html>) and from `document.pointerLockElement` / `fullscreenElement`.
 *
 * Directory under test: `dist/` by default (part of `npm run test:e2e`), or the extracted
 * release ZIP via `SPOREFALL_PACKAGE_DIR` (`npm run package:smoke`).
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import type { AddressInfo } from 'node:net';
import { expect, test, type Frame, type Page } from '@playwright/test';

const PACKAGE_DIR = resolve(process.env.SPOREFALL_PACKAGE_DIR ?? 'dist');
const PREFIX = '/games/sporefall/';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

/** itch.io's embed attributes (the parts that matter for a WebGL game). */
const ITCH_ALLOW = 'autoplay; fullscreen *; gamepad; cross-origin-isolated';

interface Served {
  server: Server;
  origin: string;
  /** Every path requested from this server. */
  requests: string[];
  /** Requests that were outside the prefix or missing. */
  misses: string[];
}

function listen(handler: (req: IncomingMessage, res: ServerResponse, s: Served) => void): Promise<Served> {
  const s: Served = { server: undefined as unknown as Server, origin: '', requests: [], misses: [] };
  s.server = createServer((req, res) => {
    s.requests.push(req.url ?? '');
    handler(req, res, s);
  });
  return new Promise((done) => {
    s.server.listen(0, '127.0.0.1', () => {
      s.origin = `http://127.0.0.1:${(s.server.address() as AddressInfo).port}`;
      done(s);
    });
  });
}

function notFound(res: ServerResponse, s: Served, url: string): void {
  s.misses.push(url);
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('not found');
}

/** Static server: the build ONLY under PREFIX; anything else is a 404 and recorded. */
function serveGame(req: IncomingMessage, res: ServerResponse, s: Served): void {
  const url = new URL(req.url ?? '/', 'http://x');
  const path = decodeURIComponent(url.pathname);
  if (!path.startsWith(PREFIX)) return notFound(res, s, path);
  let rel = path.slice(PREFIX.length);
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const file = normalize(join(PACKAGE_DIR, rel));
  if (!file.startsWith(PACKAGE_DIR + sep) || !existsSync(file) || !statSync(file).isFile()) return notFound(res, s, path);
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(file));
}

function hostPage(gameUrl: string, iframeAttrs: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>host</title>
<style>body{margin:0;background:#222;color:#ddd;font:14px sans-serif}#frame{display:block;margin:24px;border:0;width:1280px;height:720px}</style></head>
<body><button id="outside">host page control</button>
<iframe id="frame" src="${gameUrl}" ${iframeAttrs} scrolling="no"></iframe></body></html>`;
}

let game: Served;
let host: Served;

test.beforeAll(async () => {
  expect(existsSync(join(PACKAGE_DIR, 'index.html')), `${PACKAGE_DIR}/index.html exists`).toBe(true);
  game = await listen(serveGame);
  host = await listen((req, res, s) => {
    const gameUrl = `${game.origin}${PREFIX}index.html`;
    const pages: Record<string, string> = {
      // itch.io embed: cross-origin iframe, fullscreen allowed.
      '/itch.html': hostPage(gameUrl, `allow="${ITCH_ALLOW}" allowfullscreen`),
      // A host that does not grant fullscreen.
      '/nofs.html': hostPage(gameUrl, 'allow="autoplay"'),
    };
    const body = pages[req.url ?? ''];
    if (!body) return notFound(res, s, req.url ?? '');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(body);
  });
});

test.afterAll(async () => {
  await Promise.all([game, host].filter(Boolean).map((s) => new Promise((done) => s.server.close(done))));
});

test.beforeEach(() => {
  game.requests.length = 0;
  game.misses.length = 0;
  host.misses.length = 0;
});

/** Console errors, page errors, failed requests, HTTP errors and requests to any third origin. */
function watch(page: Page): string[] {
  const problems: string[] = [];
  const allowed = () => [game.origin, host.origin];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console.error: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.url()} ${r.failure()?.errorText ?? ''}`));
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`);
  });
  page.on('request', (r) => {
    const url = r.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    if (!allowed().some((o) => url.startsWith(`${o}/`))) problems.push(`external request: ${url}`);
  });
  return problems;
}

type Ctx = Page | Frame;

async function phaseIs(ctx: Ctx, phase: string, timeout = 30_000): Promise<void> {
  await ctx.waitForFunction((p) => document.documentElement.dataset.phase === p, phase, { timeout });
}

async function overlayIs(ctx: Ctx, overlay: string, timeout = 10_000): Promise<void> {
  await ctx.waitForFunction((o) => document.documentElement.dataset.overlay === o, overlay, { timeout });
}

async function locked(ctx: Ctx): Promise<boolean> {
  return ctx.evaluate(() => document.pointerLockElement?.id === 'game-canvas');
}

/** Title → new-run → briefing → SKIP → playing, all by real clicks (the clicks are the gesture). */
async function deploy(ctx: Ctx): Promise<void> {
  await ctx.getByRole('button', { name: 'START CONTRACT' }).click();
  await overlayIs(ctx, 'newRun');
  await ctx.locator('#seed-input').fill('PACKAGE-1');
  await ctx.getByRole('button', { name: 'START', exact: true }).click();
  await phaseIs(ctx, 'briefing');
  await ctx.getByRole('button', { name: /SKIP/ }).click();
  await phaseIs(ctx, 'playing');
  // Production builds deploy on the first frames after generation; the lock comes from the click.
  await expect.poll(() => locked(ctx), { timeout: 15_000 }).toBe(true);
  await overlayIs(ctx, 'none', 30_000);
}

async function gameFrame(page: Page): Promise<Frame> {
  const handle = await page.waitForSelector('#frame');
  const frame = await handle.contentFrame();
  if (!frame) throw new Error('iframe has no content frame');
  await phaseIs(frame, 'title');
  return frame;
}

function assertCleanRequests(): void {
  expect(game.requests.length).toBeGreaterThan(2);
  // Every request the game made stayed under the nested prefix: no root-absolute URLs.
  expect(game.misses, 'requests outside the nested prefix or missing files').toEqual([]);
  expect(game.requests.filter((r) => !r.startsWith(PREFIX))).toEqual([]);
  expect(host.misses).toEqual([]);
}

test.describe('E14 production packaging', () => {
  test('static checks: relative asset paths, no source maps, no test hooks', () => {
    const html = readFileSync(join(PACKAGE_DIR, 'index.html'), 'utf8');
    const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1] ?? '');
    expect(refs.length).toBeGreaterThan(1);
    for (const r of refs) expect(r.startsWith('./') || r.startsWith('data:'), r).toBe(true);
    const assets = readdirAssets();
    expect(assets.some((f) => f.endsWith('.js'))).toBe(true);
    for (const f of assets) {
      expect(f.endsWith('.map'), f).toBe(false);
      if (!/\.(js|css|html)$/.test(f)) continue;
      const text = readFileSync(join(PACKAGE_DIR, 'assets', f), 'utf8');
      expect(text, f).not.toContain('__SPOREFALL_TEST__');
      expect(text, f).not.toContain('sourceMappingURL');
      // No root-absolute asset URLs baked into code or CSS.
      expect(text, f).not.toMatch(/["'(]\/assets\//);
    }
  });

  test('boots from a nested static path into a run with a real pointer lock', async ({ page }) => {
    const problems = watch(page);
    await page.goto(`${game.origin}${PREFIX}`);
    await phaseIs(page, 'title');
    expect(await page.evaluate(() => '__SPOREFALL_TEST__' in window)).toBe(false);
    for (const name of ['START CONTRACT', 'SETTINGS', 'HOW TO PLAY', 'CREDITS']) await expect(page.getByRole('button', { name })).toBeVisible();
    await deploy(page);
    // Losing the lock pauses (E10 in a production bundle); RESUME re-locks.
    await page.evaluate(() => document.exitPointerLock());
    await overlayIs(page, 'pause');
    await page.getByRole('button', { name: /RESUME/ }).click();
    await expect.poll(() => locked(page), { timeout: 10_000 }).toBe(true);
    await overlayIs(page, 'none');
    // The credits/licence file ships next to the game.
    const notices = await page.request.get(`${game.origin}${PREFIX}THIRD_PARTY_NOTICES.txt`);
    expect(notices.status()).toBe(200);
    expect(await notices.text()).toContain('PlayCanvas');
    assertCleanRequests();
    expect(problems).toEqual([]);
  });

  test('itch-like cross-origin iframe: boot, click-to-lock, keyboard focus, blur pause, fullscreen', async ({ page }) => {
    // Chunk 18: 45.5 s in a clean SwiftShader run against the 60 s default (a boot + belt generation
    // + the scenario); under background load it crossed 60 s. Legitimately long: explicit budget.
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1400, height: 860 });
    const problems = watch(page);
    await page.goto(`${host.origin}/itch.html`);
    const frame = await gameFrame(page);
    expect(await frame.evaluate(() => '__SPOREFALL_TEST__' in window)).toBe(false);
    expect(await frame.evaluate(() => window.top !== window)).toBe(true);

    // The canvas fills the iframe (not the host window).
    const size = await frame.evaluate(() => {
      const c = document.getElementById('game-canvas')!.getBoundingClientRect();
      return { w: Math.round(c.width), h: Math.round(c.height) };
    });
    expect(size).toEqual({ w: 1280, h: 720 });

    // Fullscreen from inside the iframe (Settings → Display), then back.
    await frame.getByRole('button', { name: 'SETTINGS' }).click();
    await frame.locator('#settings-tab-display').click();
    const fsButton = frame.getByRole('button', { name: 'ENTER FULLSCREEN' });
    await expect(fsButton).toBeEnabled();
    await fsButton.click();
    await expect.poll(() => frame.evaluate(() => document.fullscreenElement === document.documentElement)).toBe(true);
    // The host sees its iframe as the fullscreen element; the canvas follows the new size.
    expect(await page.evaluate(() => document.fullscreenElement?.id)).toBe('frame');
    await expect.poll(() => frame.evaluate(() => {
      const c = document.getElementById('game-canvas')!.getBoundingClientRect();
      return Math.round(c.width) === window.innerWidth && Math.round(c.height) === window.innerHeight && window.innerWidth > 1280;
    })).toBe(true);
    await frame.getByRole('button', { name: 'EXIT FULLSCREEN' }).click();
    await expect.poll(() => frame.evaluate(() => document.fullscreenElement === null)).toBe(true);
    await expect.poll(() => frame.evaluate(() => Math.round(document.getElementById('game-canvas')!.getBoundingClientRect().width))).toBe(1280);
    await frame.getByRole('button', { name: 'BACK', exact: true }).click();
    await overlayIs(frame, 'none');

    // Into a run inside the iframe; the click on SKIP is the gesture that locks the pointer.
    await deploy(frame);
    expect(await page.evaluate(() => document.pointerLockElement)).toBeNull();

    // Keyboard input reaches the iframe after the click: Tab opens the belt map.
    // The map only opens once the belt has finished its sliced generation (a few seconds of
    // SwiftShader frames after deploy), so retry the key until it does.
    await expect(async () => {
      await page.keyboard.press('Tab');
      await overlayIs(frame, 'map', 1_500);
    }).toPass({ timeout: 45_000 });
    await frame.getByRole('button', { name: 'RESUME' }).click();
    await expect.poll(() => locked(frame), { timeout: 10_000 }).toBe(true);
    await overlayIs(frame, 'none');

    // Focus leaving the iframe (the player clicks the host page) pauses the run.
    await frame.evaluate(() => document.exitPointerLock());
    await overlayIs(frame, 'pause');
    await page.locator('#outside').click();
    expect(await frame.evaluate(() => document.hasFocus())).toBe(false);
    await page.waitForTimeout(300);
    expect(await frame.evaluate(() => document.documentElement.dataset.overlay)).toBe('pause');
    // Clicking back into the game and RESUME continues with a real lock.
    await frame.getByRole('button', { name: /RESUME/ }).click();
    await expect.poll(() => locked(frame), { timeout: 10_000 }).toBe(true);
    await overlayIs(frame, 'none');
    expect(await frame.evaluate(() => document.documentElement.dataset.phase)).toBe('playing');

    assertCleanRequests();
    expect(problems).toEqual([]);
  });

  test('blur while playing (focus moves to the host page) pauses the run', async ({ page }) => {
    const problems = watch(page);
    await page.goto(`${host.origin}/itch.html`);
    const frame = await gameFrame(page);
    await deploy(frame);
    // Move focus to the host without going through the lock first (alt-tab / host UI).
    await page.evaluate(() => (document.getElementById('outside') as HTMLButtonElement).focus());
    await overlayIs(frame, 'pause');
    expect(await locked(frame)).toBe(false);
    assertCleanRequests();
    expect(problems).toEqual([]);
  });

  test('iframe without fullscreen permission: button disabled with guidance, game still runs', async ({ page }) => {
    const problems = watch(page);
    await page.goto(`${host.origin}/nofs.html`);
    const frame = await gameFrame(page);
    expect(await frame.evaluate(() => document.fullscreenEnabled)).toBe(false);
    await frame.getByRole('button', { name: 'SETTINGS' }).click();
    await frame.locator('#settings-tab-display').click();
    await expect(frame.getByRole('button', { name: 'ENTER FULLSCREEN' })).toBeDisabled();
    await expect(frame.locator('#set-fullscreen-help')).toContainText('host page');
    await frame.getByRole('button', { name: 'BACK', exact: true }).click();
    await deploy(frame);
    assertCleanRequests();
    expect(problems).toEqual([]);
  });
});

function readdirAssets(): string[] {
  return readdirSync(join(PACKAGE_DIR, 'assets'));
}
