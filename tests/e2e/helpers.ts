import { inflateSync } from 'node:zlib';
import { expect, type Page } from '@playwright/test';

export const TEST_URL = 'http://127.0.0.1:4174/';
export const PROD_URL = 'http://127.0.0.1:4173/';

export interface Snapshot {
  phase: string;
  overlay: string;
  captured: boolean;
  simulating: boolean;
  lockDenied: boolean;
  pauseReason: string;
  sessionId: number | null;
  sessionsCreated: number;
  sessionsDisposed: number;
  liveSessions: number;
  activeSeconds: number;
  sessionTicks: number;
  totalSteps: number;
  droppedSteps: number;
  entities: number;
  busListeners: number;
  domListeners: number;
  liveScopes: number;
  liveTimers: number;
  updateHandlers: number;
  rejectedTransitions: number;
  runtimeErrors: string[];
  view: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    fov: number;
    up: [number, number, number];
    heading: [number, number, number];
    altitude: number;
  } | null;
  world: {
    id: string;
    name: string;
    seed: number;
    radius: number;
    deposits: number;
    solidProps: number;
    decor: number;
    anchors: number;
    reserved: number;
    navNodes: number;
    navMain: number;
    valid: boolean;
    generationMs: number;
    terrainTriangles: number;
    propTriangles: number;
    instanceGroups: number;
    highLod: boolean;
  } | null;
  diagnosticsVisible: boolean;
  drawCalls: number;
}

/** Collects console errors, page errors, failed/404 requests and non-local requests. */
export function watchPage(page: Page): { problems: string[] } {
  const problems: string[] = [];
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
    if (!url.startsWith('http://127.0.0.1:') && !url.startsWith('data:') && !url.startsWith('blob:')) problems.push(`external request: ${url}`);
  });
  return { problems };
}

export async function snap(page: Page): Promise<Snapshot> {
  return page.evaluate(() => {
    const api = (window as unknown as { __SPOREFALL_TEST__?: { snapshot(): unknown } }).__SPOREFALL_TEST__;
    if (!api) throw new Error('test hooks missing');
    return api.snapshot();
  }) as Promise<Snapshot>;
}

export async function waitForHooks(page: Page): Promise<void> {
  await page.waitForFunction(() => '__SPOREFALL_TEST__' in window, null, { timeout: 20_000 });
}

export async function waitForPhase(page: Page, phase: string, timeout = 20_000): Promise<void> {
  await page.waitForFunction((p) => document.documentElement.dataset.phase === p, phase, { timeout });
}

export async function waitForOverlay(page: Page, overlay: string): Promise<void> {
  await page.waitForFunction((o) => document.documentElement.dataset.overlay === o, overlay, { timeout: 10_000 });
}

export async function gotoTitle(page: Page, url = TEST_URL): Promise<void> {
  await page.goto(url);
  await waitForPhase(page, 'title');
}

/** Distance between two snapshot camera positions. */
export function viewDistance(a: Snapshot['view'], b: Snapshot['view']): number {
  if (!a || !b) return NaN;
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** Ensure gameplay capture: real pointer lock when the browser grants it, else the test-build emulation. */
export async function ensureCaptured(page: Page): Promise<'real' | 'simulated'> {
  try {
    // Tight polling: capture is detected within a frame or two, so callers that measure the
    // active clock right after resuming are not skewed by poll back-off (see E10).
    await expect.poll(async () => (await snap(page)).captured, { timeout: 2_000, intervals: [16] }).toBe(true);
    const real = await page.evaluate(() => document.pointerLockElement?.id === 'game-canvas');
    return real ? 'real' : 'simulated';
  } catch {
    await page.evaluate(() => (window as unknown as { __SPOREFALL_TEST__: { simulateCapture(on: boolean): void } }).__SPOREFALL_TEST__.simulateCapture(true));
    await expect.poll(async () => (await snap(page)).captured).toBe(true);
    return 'simulated';
  }
}

/** Title → New contract → Start → skip briefing → playing with capture. */
export async function startRun(page: Page, opts: { difficulty?: 'easy' | 'normal' | 'hard'; seed?: string } = {}): Promise<'real' | 'simulated'> {
  await page.getByRole('button', { name: 'START CONTRACT' }).click();
  await waitForOverlay(page, 'newRun');
  if (opts.difficulty) await page.locator(`input[name="difficulty"][value="${opts.difficulty}"]`).check();
  if (opts.seed !== undefined) await page.locator('#seed-input').fill(opts.seed);
  await page.getByRole('button', { name: 'START', exact: true }).click();
  await waitForPhase(page, 'briefing');
  await page.getByRole('button', { name: /SKIP/ }).click();
  await waitForPhase(page, 'playing');
  const mode = await ensureCaptured(page);
  await waitForOverlay(page, 'none');
  return mode;
}

/** Simulate the browser releasing pointer lock (as Esc would), or the emulated equivalent. */
export async function releaseCapture(page: Page): Promise<void> {
  await page.evaluate(() => {
    if (document.pointerLockElement) document.exitPointerLock();
    else (window as unknown as { __SPOREFALL_TEST__: { simulateCapture(on: boolean): void } }).__SPOREFALL_TEST__.simulateCapture(false);
  });
}

// ------------------------------------------------------------------ minimal PNG decoder

export interface Image {
  width: number;
  height: number;
  channels: number;
  data: Uint8Array;
}

/** Decode an 8-bit, non-interlaced RGB/RGBA PNG (what Playwright screenshots produce). */
export function decodePng(buf: Buffer): Image {
  let off = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  const idat: Buffer[] = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const body = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (body[8] !== 8 || body[12] !== 0) throw new Error('unsupported PNG');
      colorType = body[9] ?? 0;
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  if (!channels) throw new Error(`unsupported PNG colour type ${colorType}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)] ?? 0;
    const src = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? (out[y * stride + x - channels] ?? 0) : 0;
      const b = y > 0 ? (out[(y - 1) * stride + x] ?? 0) : 0;
      const c = x >= channels && y > 0 ? (out[(y - 1) * stride + x - channels] ?? 0) : 0;
      const v = raw[src + x] ?? 0;
      let r: number;
      switch (filter) {
        case 0: r = v; break;
        case 1: r = v + a; break;
        case 2: r = v + b; break;
        case 3: r = v + ((a + b) >> 1); break;
        case 4: {
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
          break;
        }
        default: throw new Error(`bad PNG filter ${filter}`);
      }
      out[y * stride + x] = r & 0xff;
    }
  }
  return { width, height, channels, data: out };
}

/** Distinct quantised colours and luminance spread inside a region (proves a real 3D render). */
export function regionStats(img: Image, x0: number, y0: number, x1: number, y1: number): { distinct: number; minLum: number; maxLum: number } {
  const colours = new Set<number>();
  let minLum = 255;
  let maxLum = 0;
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const i = (y * img.width + x) * img.channels;
      const r = img.data[i] ?? 0;
      const g = img.data[i + 1] ?? 0;
      const b = img.data[i + 2] ?? 0;
      colours.add(((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3));
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      minLum = Math.min(minLum, lum);
      maxLum = Math.max(maxLum, lum);
    }
  }
  return { distinct: colours.size, minLum, maxLum };
}
