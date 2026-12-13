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
  belt: BeltSnap | null;
  player: PlayerSnap | null;
  gameplay: GameplaySnap | null;
  travel: TravelSnap | null;
  ui: UiSnap | null;
  audio: {
    state: string; contextsCreated: number; voices: number; loops: number; played: number; paused: boolean; hidden: boolean; dropped: number; stolen: number;
    ambience: string[];
    render: { progress: number; jobs: number; workerMs: number; maxIngestMs: number; readyMs: number };
    music: { state: string; stems: number; gains: Record<string, number>; transitions: number; menuLevel: number; ornaments: number; stings: number; ducks: number };
    limiterDb: number;
  };
  diagnosticsVisible: boolean;
  drawCalls: number;
}

export interface BeltSnap {
  seed: number;
  version: number;
  attempts: number;
  usedFallback: boolean;
  ready: boolean;
  progress: { completed: number; total: number; label: string; done: boolean };
  activeWorldId: string;
  issues: string[];
  generationMs: number;
  longestSliceMs: number;
  worstUnit: { label: string; ms: number };
  unitMaxMs: Record<string, number>;
  worlds: { id: string; name: string; role: string; radius: number; center: [number, number, number]; neighbors: string[]; generated: boolean; valid: boolean; generationMs: number; view: 'full' | 'distant' | 'hidden'; pads: number; landings: number }[];
  edges: { id: string; a: string; b: string; length: number; corridorMargin: number }[];
  firstView: { id: string; elevationDeg: number; azimuthDeg: number; distance: number }[];
  render: { worlds: number; distant: number; distantTriangles: number; distantDrawCalls: number; strands: number; strandTriangles: number };
}

export interface TravelSnap {
  activeWorldId: string;
  bodyId: string;
  flying: boolean;
  phase: string | null;
  progress: number;
  flightFrom: string | null;
  flightTo: string | null;
  protected: boolean;
  selectedPad: { to: string; index: number; name: string } | null;
  candidates: string[];
  holdTime: number;
  armed: boolean;
  locked: boolean;
  lockReason: string | null;
  requests: number;
  flights: number;
  landings: number;
  cancels: number;
  fallbacks: number;
  lastCancel: string | null;
  lastFlight: { from: string; to: string; seconds: number; maxOffset: number; fallback: boolean; fallbackReason: string | null; landing: [number, number, number] } | null;
  waypoint: string | null;
  guideTarget: string | null;
  route: string[] | null;
  nextPad: { to: string; index: number } | null;
  beckon: string | null;
  readyToTravel: boolean;
  pads: { to: string; index: number; foot: [number, number, number] }[];
  fullViews: string[];
  worldSwitches: number;
  lastPrepareMs: number;
  lastPrepareSyncMs: number;
  prepareSliceMaxMs: number;
  preparing: string | null;
  lastRebindMs: number;
  visited: string[];
  frames: { t: number; ms: number; mode: string }[];
}

export interface UiSnap {
  travelPrompt: string;
  notices: string[];
  markers: { id: string; kind: string; label: string; offscreen: boolean; muted: boolean; x: number; y: number }[];
  map: { nodes: { id: string; name: string; current: boolean; visited: boolean; available: boolean; status: string }[]; edges: string[]; route: string[]; nextPad: string | null };
  hudWorld: string;
}

export interface GameplaySnap {
  weapon: { id: string; name: string; ammo: number; magazine: number; reloading: boolean; reloadProgress: number | null; swapping: boolean; spreadDeg: number; shotsFired: number; owned: string[] };
  mining: { active: boolean; targetId: string | null; beamHit: boolean; beamDistance: number; ticks: number };
  currency: number;
  earned: number;
  pickups: { active: number; pending: number; credited: number; positions: [number, number, number][] };
  deposits: { id: string; tier: string; hp: number; maxHp: number; stage: number; depleted: boolean; centre: [number, number, number] }[];
  depletions: number;
  damage: { applied: number; ignored: number; kills: number };
  aim: { hit: boolean; distance: number; targetId: string | null; targetKind: string | null; depositTier: string | null; hp: number; maxHp: number; inMiningRange: boolean };
  fx: { quads: number; sprites: number; ribbons: number; chunks: number; pickups: number; tracers: number; impacts: number; shatters: number; muzzle: [number, number, number]; fromCamera: number } | null;
  depositView: { entities: number; cracked: number } | null;
}

export interface PlayerSnap {
  bodyId: string;
  position: [number, number, number];
  eye: [number, number, number];
  up: [number, number, number];
  forward: [number, number, number];
  velocity: [number, number, number];
  speed: number;
  tangentSpeed: number;
  radialSpeed: number;
  grounded: boolean;
  motionMode: string;
  yaw: number;
  pitch: number;
  sprinting: boolean;
  dashing: boolean;
  dashReady: boolean;
  dashCooldown: number;
  heightAboveTerrain: number;
  groundSlopeDeg: number;
  jumps: number;
  dashes: number;
  landings: number;
  steps: number;
  recoveries: number;
  ticks: number;
  health: number;
  maxHealth: number;
  shield: number;
  maxShield: number;
  dead: boolean;
  shieldRegenerating: boolean;
  mining: boolean;
  sprintMode: string;
  camera: { bob: number; dip: number; shake: number; shakes: number; overridden: boolean };
  viewmodel: { visible: boolean; triangles: number; recoil: number; landing: number; sway: number; stride: number };
}

type Hooks = {
  mouseMove(x: number, y: number): void;
  frameCamera(p: 'spawn-wide' | 'ridge' | 'orbit' | 'belt' | null): boolean;
  setBeltVisible(on: boolean): boolean;
  frameWorld(id: string | null, distance?: number): boolean;
  networkPulse(id: string): boolean;
  holdAction(a: string, down: boolean): boolean;
  tapAction(a: string): boolean;
  damagePlayer(n: number): number;
  poseViewmodel(p: null): boolean;
  setAmbientSpawning(on: boolean): boolean;
  approachPad(to: string | null, distance?: number): { to: string; index: number } | null;
  grantCurrency(n: number): number;
  finishBelt(): boolean;
};

/** Call a test hook by name inside the page. */
export async function hook<K extends keyof Hooks>(page: Page, name: K, ...args: Parameters<Hooks[K]>): Promise<ReturnType<Hooks[K]>> {
  return page.evaluate(([n, a]) => {
    const api = (window as unknown as { __SPOREFALL_TEST__: Record<string, (...x: unknown[]) => unknown> }).__SPOREFALL_TEST__;
    return api[n as string]!(...(a as unknown[]));
  }, [name, args] as const) as Promise<ReturnType<Hooks[K]>>;
}

export function dot3(a: readonly number[], b: readonly number[]): number {
  return (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0) + (a[2] ?? 0) * (b[2] ?? 0);
}

export function dist3(a: readonly number[], b: readonly number[]): number {
  return Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));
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

/**
 * Chunk 18 (late-suite timing flakes): poll `read()` until `pred` holds, with the budget in
 * SIMULATED seconds of the run (`sessionTicks` at the 60 Hz fixed step) instead of wall-clock
 * seconds. The game clamps every frame delta to 0.1 s, so on SwiftShader (150–300 ms frames) game
 * time runs at ~0.35–0.6× wall time, and a little extra CPU load (a GC, a shader compile, another
 * process) stretched waits for reloads, walks, launches and landings past their wall-clock
 * timeouts although the game itself was on time. The numbers stay the ones the specs always
 * required; they are just measured on the game's own clock (identical to wall time at 60 fps).
 * `wallCapMs` still fails a stalled simulation. Returns the value that satisfied `pred`.
 */
export async function pollSim<T>(page: Page, read: () => Promise<T>, pred: (v: T) => boolean, simSeconds: number, what: string, wallCapMs = 90_000): Promise<T> {
  const ticks = async (): Promise<number> => page.evaluate(() => (window as unknown as { __SPOREFALL_TEST__: { snapshot(): { sessionTicks: number } } }).__SPOREFALL_TEST__.snapshot().sessionTicks);
  const t0 = await ticks();
  const w0 = Date.now();
  let last: T;
  for (;;) {
    last = await read();
    if (pred(last)) return last;
    const sim = ((await ticks()) - t0) / 60;
    if (sim > simSeconds || Date.now() - w0 > wallCapMs) {
      throw new Error(`${what}: not reached within ${simSeconds} s of game time (${sim.toFixed(2)} s simulated, ${((Date.now() - w0) / 1000).toFixed(1)} s wall); last value ${JSON.stringify(last)}`);
    }
    await page.waitForTimeout(16);
  }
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
    // 8 s: under SwiftShader the first frames after deploy (shader compiles for the whole belt)
    // can delay the real pointer-lock grant by several seconds; emulating too early lets the late
    // real lock re-capture after a test has released it.
    await expect.poll(async () => (await snap(page)).captured, { timeout: 8_000, intervals: [16] }).toBe(true);
    const real = await page.evaluate(() => document.pointerLockElement?.id === 'game-canvas');
    return real ? 'real' : 'simulated';
  } catch {
    await page.evaluate(() => (window as unknown as { __SPOREFALL_TEST__: { simulateCapture(on: boolean): void } }).__SPOREFALL_TEST__.simulateCapture(true));
    await expect.poll(async () => (await snap(page)).captured).toBe(true);
    return 'simulated';
  }
}

/** Title → New contract → Start → skip briefing → playing with capture. */
export async function startRun(page: Page, opts: { difficulty?: 'easy' | 'normal' | 'hard'; seed?: string; slicedBelt?: boolean } = {}): Promise<'real' | 'simulated'> {
  await page.getByRole('button', { name: 'START CONTRACT' }).click();
  await waitForOverlay(page, 'newRun');
  if (opts.difficulty) await page.locator(`input[name="difficulty"][value="${opts.difficulty}"]`).check();
  if (opts.seed !== undefined) await page.locator('#seed-input').fill(opts.seed);
  await page.getByRole('button', { name: 'START', exact: true }).click();
  await waitForPhase(page, 'briefing');
  await page.getByRole('button', { name: /SKIP/ }).click();
  await waitForPhase(page, 'playing');
  // Suite speed: finish the belt synchronously (real RunSession path) instead of waiting ~6 s of
  // SwiftShader deploy frames per test; belt.spec covers the time-sliced generation itself.
  if (!opts.slicedBelt) await hook(page, 'finishBelt');
  const mode = await ensureCaptured(page);
  await waitForOverlay(page, 'none');
  await waitForBelt(page);
  return mode;
}

/**
 * Deploying never blocks on belt generation: the simulation is held until all seven worlds exist
 * (well under a second of generation work). Wait for that before measuring the run.
 */
export async function waitForBelt(page: Page): Promise<void> {
  try {
    await page.waitForFunction(() => {
      const api = (window as unknown as { __SPOREFALL_TEST__?: { snapshot(): { belt: { ready: boolean } | null } } }).__SPOREFALL_TEST__;
      return api?.snapshot().belt?.ready === true;
    }, null, { timeout: 30_000, polling: 16 });
  } catch (err) {
    throw new Error(`belt not ready: ${await stateLine(page)}`, { cause: err });
  }
}

/** One-line state summary for failure messages. */
export async function stateLine(page: Page): Promise<string> {
  const s = await snap(page);
  const extra = await page.evaluate(() => ({ visibility: document.visibilityState, focus: document.hasFocus(), lock: document.pointerLockElement?.id ?? null }));
  return JSON.stringify({ phase: s.phase, overlay: s.overlay, captured: s.captured, simulating: s.simulating, active: s.activeSeconds, steps: s.totalSteps, belt: s.belt ? { ready: s.belt.ready, label: s.belt.progress.label, gen: s.belt.generationMs } : null, ...extra });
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
export function regionStats(img: Image, x0: number, y0: number, x1: number, y1: number): { distinct: number; minLum: number; maxLum: number; meanLum: number } {
  const colours = new Set<number>();
  let minLum = 255;
  let maxLum = 0;
  let sumLum = 0;
  let n = 0;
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
      sumLum += lum;
      n++;
    }
  }
  return { distinct: colours.size, minLum, maxLum, meanLum: n > 0 ? sumLum / n : 0 };
}
