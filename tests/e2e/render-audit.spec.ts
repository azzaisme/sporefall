import { test, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gotoTitle, snap, startRun, waitForHooks } from './helpers';

/**
 * Chunk 17 render & geometry audit: deterministic A/B captures (opt-in `RENDER_AUDIT=1`).
 * Same seeds, same scenario hooks, same framing and FROZEN simulated time (`freezeTime`) for every
 * run, so a before/after pair differs only by the code change under test. Writes
 * `RA_OUT/<quality>-<scene>.png` (default `qa/render-audit/<RA_TAG>`) and `stats.json` with draw
 * calls, scene triangles / mesh instances, canvas backbuffer vs CSS size and a SwiftShader frame
 * time (relative only; not a GPU number). `RA_QUALITY=low,medium,high,ultra` picks presets (default
 * medium,high); `RA_ONLY=fp,skitter,…` limits scenes.
 */
test.skip(!process.env.RENDER_AUDIT, 'render audit only');
const TAG = process.env.RA_TAG ?? 'current';
const OUT = process.env.RA_OUT ?? `qa/render-audit/${TAG}`;
const QUALITIES = (process.env.RA_QUALITY ?? 'medium,high').split(',').filter(Boolean);
const ONLY = (process.env.RA_ONLY ?? '').split(',').filter(Boolean);
const want = (g: string): boolean => ONLY.length === 0 || ONLY.includes(g);
mkdirSync(OUT, { recursive: true });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
type V = [number, number, number];
const sub = (a: readonly number[], b: readonly number[]): V => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const add = (a: readonly number[], b: readonly number[]): V => [a[0]! + b[0]!, a[1]! + b[1]!, a[2]! + b[2]!];
const scale = (a: readonly number[], k: number): V => [a[0]! * k, a[1]! * k, a[2]! * k];
const norm = (a: readonly number[]): V => scale(a, 1 / (Math.hypot(a[0]!, a[1]!, a[2]!) || 1));

async function api<T = Any>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => {
    const h = (window as unknown as { __SPOREFALL_TEST__: Record<string, (...x: unknown[]) => unknown> }).__SPOREFALL_TEST__;
    return h[n as string]!(...(a as unknown[]));
  }, [name, args] as const) as Promise<T>;
}
const s = async (page: Page): Promise<Any> => (await snap(page)) as Any;
async function waitFor(page: Page, pred: (x: Any) => boolean, timeout: number, what: string): Promise<Any> {
  const t0 = Date.now();
  for (;;) {
    const x = await s(page);
    if (pred(x)) return x;
    if (Date.now() - t0 > timeout) throw new Error(`${what} not reached`);
    await page.waitForTimeout(60);
  }
}

// Merged with an existing stats.json so partial reruns (RA_ONLY) keep earlier scenes.
/** Wait until no enemy is alive / visible (death animations finish at any frame rate). */
async function waitGone(page: Page): Promise<void> {
  const t0 = Date.now();
  while (Date.now() - t0 < 8000) {
    const x = await s(page);
    const n: number | null = Array.isArray(x.gameplay?.enemies) ? x.gameplay.enemies.length : null;
    if (n === 0) break;
    if (n === null) { await page.waitForTimeout(1500); break; }
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(300);
}

const stats: Record<string, unknown> = existsSync(`${OUT}/stats.json`) ? JSON.parse(readFileSync(`${OUT}/stats.json`, 'utf8')) : {};
async function frameMs(page: Page, frames = 24): Promise<number> {
  return page.evaluate((n) => new Promise<number>((resolve) => {
    const t: number[] = [];
    const step = (now: number) => {
      t.push(now);
      if (t.length > n) {
        const d = t.slice(1).map((v, i) => v - t[i]!).sort((a, b) => a - b);
        resolve(d[Math.floor(d.length / 2)]!);
      } else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }), frames);
}

async function capture(page: Page, quality: string, scene: string): Promise<void> {
  // RA_ONLY filters the SCREENSHOT only; every positioning step still runs, so a scene is framed
  // identically whatever subset is captured (deterministic A/B across runs).
  if (!want(scene.replace(/-far$/, ''))) return;
  await api(page, 'freezeTime', true);
  await page.waitForTimeout(350);
  const name = `${quality}-${scene}`;
  await page.screenshot({ path: `${OUT}/${name}.png` });
  const x = await s(page);
  const st = await api(page, 'sceneStats');
  stats[name] = { drawCalls: x.render?.drawCalls, triangles: st.triangles, meshInstances: st.meshInstances, canvas: st.canvas, pixelRatio: x.render?.pixelRatio, post: x.render?.post, medianFrameMs: await frameMs(page) };
  console.log(`audit ${name} ${JSON.stringify(stats[name])}`);
  await api(page, 'freezeTime', false);
  writeFileSync(`${OUT}/stats.json`, JSON.stringify(stats, null, 1));
}

// SMAA is forced on (it auto-disables on software renderers like SwiftShader, RenderQuality.ts),
// so captures show the GPU image; RA_DEBUG can still override it ({"smaa":false}).
const DEBUG = JSON.stringify({ smaa: true, ...(process.env.RA_DEBUG ? JSON.parse(process.env.RA_DEBUG) : {}) });
async function begin(page: Page, quality: string, seed: string): Promise<void> {
  await page.addInitScript((q) => localStorage.setItem('sporefall.settings.v1', JSON.stringify({ version: 1, values: { quality: q } })), quality);
  // Per-cause A/B (test build only): RA_DEBUG='{"smaa":false}' etc., see RenderQuality.renderDebug.
  await page.addInitScript((d) => { if (d) localStorage.setItem('sporefall.renderDebug', d); else localStorage.removeItem('sporefall.renderDebug'); }, DEBUG);
  await gotoTitle(page);
  await waitForHooks(page);
  await startRun(page, { seed, difficulty: 'easy' });
  await api(page, 'simulateCapture', true);
  await waitFor(page, (x) => x.simulating && !!x.belt?.ready, 40_000, 'belt');
  await api(page, 'setInvulnerable', true);
  await api(page, 'setAmbientSpawning', false);
  await page.addStyleTag({ content: '#ui-root { visibility: hidden !important; }' });
  await page.waitForTimeout(900);
}

/** Look along the local horizon toward the nearest other world (deterministic: positions are seeded). */
async function lookHorizon(page: Page, upTilt: number): Promise<void> {
  const x = await s(page);
  const p = x.player.position, up = x.player.up;
  const others = x.belt.worlds.filter((w: Any) => w.id !== x.travel.activeWorldId);
  let best = others[0].center, bd = -2;
  for (const w of others) {
    const d = norm(sub(w.center, p));
    const k = d[0] * up[0] + d[1] * up[1] + d[2] * up[2];
    if (k > bd) { bd = k; best = w.center; }
  }
  let d = norm(sub(best, p));
  const k = d[0] * up[0] + d[1] * up[1] + d[2] * up[2];
  d = norm(add(sub(d, scale(up, k)), scale(up, upTilt)));
  const t = add(p, scale(d, 50));
  await api(page, 'lookAt', t[0], t[1], t[2]);
}

for (const quality of QUALITIES) {
  test(`render audit ${quality}: Safehaven views, creatures, deposit, belt`, async ({ page }) => {
    // Chunk 19: Ultra / High at 2.9–3.6M scene triangles take ~1–2 s per SwiftShader frame.
    test.setTimeout(2_400_000);
    const SCENES = ['fp', 'horizon', 'deposit', 'terminal', 'skitter', 'bulwark', 'sporeling', 'fire', 'world', 'belt'];
    test.skip(ONLY.length > 0 && !ONLY.some((o) => SCENES.includes(o)), 'no scene selected');
    await begin(page, quality, 'CONTRACT-7');
    await capture(page, quality, 'fp');
    {
      await lookHorizon(page, 0.3);
      await page.waitForTimeout(400);
      await capture(page, quality, 'horizon');
    }
    {
      await api(page, 'approachDeposit', null, 1.9);
      await page.waitForTimeout(500);
      await capture(page, quality, 'deposit');
    }
    {
      await api(page, 'approachTerminal', 3.2);
      await page.waitForTimeout(500);
      await capture(page, quality, 'terminal');
    }
    for (const [sp, d, az, h] of [['skitter', 2.4, 35, 0.9], ['bulwark', 3.6, 30, 1.4], ['sporeling', 3.4, 30, 1.3]] as const) {
      const id = await api<string>(page, 'spawnEnemy', sp, 7, { emerge: false, aggro: false });
      // Freeze at once: wandering for a wall-clock wait made the pose depend on SwiftShader speed.
      await api(page, 'freezeEnemies', true);
      await page.waitForTimeout(500);
      await api(page, 'frameEnemy', id, d, az, h);
      await page.waitForTimeout(400);
      await capture(page, quality, sp);
      await api(page, 'frameEnemy', id, 14, 10, 1.7);
      await page.waitForTimeout(300);
      await capture(page, quality, `${sp}-far`);
      await api(page, 'frameEnemy', null);
      await api(page, 'damageEnemy', id, 99999);
      await api(page, 'freezeEnemies', false);
      await waitGone(page);
    }
    {
      const id = await api<string>(page, 'spawnEnemy', 'bulwark', 7, { emerge: false, aggro: false });
      await api(page, 'freezeEnemies', true);
      await page.waitForTimeout(400);
      await api(page, 'aimAtEnemy', id, false);
      await page.waitForTimeout(250);
      await api(page, 'holdAction', 'fire', true);
      await page.waitForTimeout(70);
      await capture(page, quality, 'fire');
      await api(page, 'holdAction', 'fire', false);
      await api(page, 'damageEnemy', id, 99999);
      await api(page, 'freezeEnemies', false);
      await page.waitForTimeout(800);
    }
    {
      const other: string = (await s(page)).belt.worlds.map((w: Any) => w.id).find((wid: string) => wid !== 'S');
      await api(page, 'frameWorld', other, 40);
      await page.waitForTimeout(600);
      await capture(page, quality, 'world');
      await api(page, 'frameWorld', null);
    }
    {
      await api(page, 'frameCamera', 'belt');
      await page.waitForTimeout(900);
      await capture(page, quality, 'belt');
      await api(page, 'frameCamera', null);
    }
  });
}

test('render audit: title', async ({ page }) => {
  test.skip(!want('title'));
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem('sporefall.settings.v1', JSON.stringify({ version: 1, values: { quality: 'medium' } })));
  await gotoTitle(page);
  await waitForHooks(page);
  await page.waitForTimeout(2500);
  await api(page, 'freezeTime', true);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/medium-title.png` });
  await api(page, 'freezeTime', false);
});

/**
 * First-use hitches (GPU_QA §3.3): the worst frame while each species first appears and the
 * carbine first fires, vs the same event repeated. SwiftShader compiles shaders on the CPU, so
 * cold-vs-warm differences show here too (absolute times are not GPU numbers).
 */
test('render audit: first-use hitches', async ({ page }) => {
  test.skip(!want('hitch'));
  test.setTimeout(600_000);
  const quality = process.env.RA_HITCH_QUALITY ?? 'medium';
  await begin(page, quality, '12345');
  const out: Record<string, number> = {};
  /** Worst frame (ms) and shader programs compiled while `fn`'s event plays out. */
  const worst = async (fn: () => Promise<void>, ms: number, key?: string): Promise<number> => {
    const sh0 = (await api(page, 'sceneStats')).shaders as number;
    await page.evaluate(() => {
      const w = window as unknown as { __raT: number[]; __raOn: boolean };
      w.__raT = [];
      w.__raOn = true;
      const step = (t: number) => { if (!w.__raOn) return; w.__raT.push(t); requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
    await fn();
    await page.waitForTimeout(ms);
    return page.evaluate(() => {
      const w = window as unknown as { __raT: number[]; __raOn: boolean };
      w.__raOn = false;
      const t = w.__raT;
      let m = 0;
      for (let i = 1; i < t.length; i++) m = Math.max(m, t[i]! - t[i - 1]!);
      return Math.round(m);
    }).then(async (m) => {
      if (key) {
        const st = await api(page, 'sceneStats');
        const n = (st.shaders as number) - sh0;
        out[`${key}-shaders`] = n;
        if (n > 0) console.log(`audit hitch ${key} compiled: ${(st.shaderNames as string[]).slice(-n).join(' | ')} :: ${(await api<string[]>(page, 'shaderOwners', n)).join(' || ')}`);
      }
      return m;
    });
  };
  out.idle = await worst(async () => {}, 1500);
  for (const sp of ['skitter', 'sporeling', 'leaper', 'bulwark', 'nodekeeper']) {
    let id = '';
    out[`first-${sp}`] = await worst(async () => { id = await api<string>(page, 'spawnEnemy', sp, 6, { emerge: false, aggro: false }); }, 1500, `first-${sp}`);
    await api(page, 'damageEnemy', id, 99999);
    await page.waitForTimeout(1200);
    out[`second-${sp}`] = await worst(async () => { id = await api<string>(page, 'spawnEnemy', sp, 6, { emerge: false, aggro: false }); }, 1500, `second-${sp}`);
    await api(page, 'damageEnemy', id, 99999);
    await page.waitForTimeout(1200);
  }
  const target = await api<string>(page, 'spawnEnemy', 'bulwark', 7, { emerge: false, aggro: false });
  await api(page, 'freezeEnemies', true);
  await api(page, 'aimAtEnemy', target, false);
  out['first-fire'] = await worst(async () => { await api(page, 'holdAction', 'fire', true); }, 1200, 'first-fire');
  await api(page, 'holdAction', 'fire', false);
  await page.waitForTimeout(800);
  out['second-fire'] = await worst(async () => { await api(page, 'holdAction', 'fire', true); }, 1200, 'second-fire');
  await api(page, 'holdAction', 'fire', false);
  // First travel to another world (accelerated real depart / arrive path) and the way back.
  const worlds: string[] = (await s(page)).belt.worlds.map((w: Any) => w.id);
  const startId: string = (await s(page)).travel.activeWorldId;
  const other = worlds.find((w) => w !== startId)!;
  out['first-warp'] = await worst(async () => { await api(page, 'warpTo', other); }, 2500, 'first-warp');
  out['return-warp'] = await worst(async () => { await api(page, 'warpTo', startId); }, 2500, 'return-warp');
  stats[`hitch-${quality}`] = out;
  console.log(`audit hitch-${quality} ${JSON.stringify(out)}`);
  writeFileSync(`${OUT}/stats.json`, JSON.stringify(stats, null, 1));
});
