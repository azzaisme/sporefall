import { test, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gotoTitle, snap, startRun, waitForHooks } from './helpers';

/**
 * Chunk 17 render & geometry audit: deterministic A/B captures (opt-in `RENDER_AUDIT=1`).
 * Same seeds, same scenario hooks, same framing and FROZEN simulated time (`freezeTime`) for every
 * run, so a before/after pair differs only by the code change under test. Writes
 * `RA_OUT/<quality>-<scene>.png` (default `qa/render-audit/<RA_TAG>`) and `stats.json` with draw
 * calls, scene triangles / mesh instances, canvas backbuffer vs CSS size and a SwiftShader frame
 * time (relative only; not a GPU number). `RA_QUALITY=low,medium,high` picks presets (default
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

const DEBUG = process.env.RA_DEBUG ?? '';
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
    test.setTimeout(900_000);
    await begin(page, quality, 'CONTRACT-7');
    if (want('fp')) await capture(page, quality, 'fp');
    if (want('horizon')) {
      await lookHorizon(page, 0.3);
      await page.waitForTimeout(400);
      await capture(page, quality, 'horizon');
    }
    if (want('deposit')) {
      await api(page, 'approachDeposit', null, 1.9);
      await page.waitForTimeout(500);
      await capture(page, quality, 'deposit');
    }
    if (want('terminal')) {
      await api(page, 'approachTerminal', 3.2);
      await page.waitForTimeout(500);
      await capture(page, quality, 'terminal');
    }
    for (const [sp, d, az, h] of [['skitter', 2.4, 35, 0.9], ['bulwark', 3.6, 30, 1.4], ['sporeling', 3.4, 30, 1.3]] as const) {
      if (!want(sp)) continue;
      const id = await api<string>(page, 'spawnEnemy', sp, 7, { emerge: false, aggro: false });
      await page.waitForTimeout(500);
      await api(page, 'freezeEnemies', true);
      await api(page, 'frameEnemy', id, d, az, h);
      await page.waitForTimeout(400);
      await capture(page, quality, sp);
      await api(page, 'frameEnemy', id, 14, 10, 1.7);
      await page.waitForTimeout(300);
      await capture(page, quality, `${sp}-far`);
      await api(page, 'frameEnemy', null);
      await api(page, 'damageEnemy', id, 99999);
      await api(page, 'freezeEnemies', false);
      await page.waitForTimeout(1300);
    }
    if (want('fire')) {
      const id = await api<string>(page, 'spawnEnemy', 'bulwark', 7, { emerge: false, aggro: false });
      await page.waitForTimeout(400);
      await api(page, 'freezeEnemies', true);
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
    if (want('world')) {
      const other: string = (await s(page)).belt.worlds.map((w: Any) => w.id).find((wid: string) => wid !== 'S');
      await api(page, 'frameWorld', other, 40);
      await page.waitForTimeout(600);
      await capture(page, quality, 'world');
      await api(page, 'frameWorld', null);
    }
    if (want('belt')) {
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
