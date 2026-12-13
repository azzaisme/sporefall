import { test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { gotoTitle, pollSim, snap, startRun, waitForHooks } from './helpers';

/**
 * Art-pass QA captures (chunk 11, spec §12 / §16.3). Opt-in (QA_ART=1): not part of the normal
 * suite. Captures `m6-*` views of every major area into QA_OUT (default qa/screenshots) using the
 * same scenario/framing hooks the other specs use. `QA_ART_ONLY=title,biomes,…` limits the groups.
 */
test.skip(!process.env.QA_ART, 'QA only');
const OUT = process.env.QA_OUT ?? 'qa/screenshots';
const ONLY = (process.env.QA_ART_ONLY ?? '').split(',').filter(Boolean);
const want = (g: string): boolean => ONLY.length === 0 || ONLY.includes(g);
mkdirSync(OUT, { recursive: true });
const QUALITY = process.env.QA_QUALITY;
test.beforeEach(async ({ page }) => {
  if (QUALITY) await page.addInitScript((q) => localStorage.setItem('sporefall.settings.v1', JSON.stringify({ version: 1, values: { quality: q } })), QUALITY);
  // Chunk 17: SMAA auto-disables on software renderers (SwiftShader); the art captures force it on
  // (test build only) so they show the image a GPU renders.
  await page.addInitScript(() => localStorage.setItem('sporefall.renderDebug', JSON.stringify({ smaa: true })));
});

type V = [number, number, number];
const sub = (a: readonly number[], b: readonly number[]): V => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const add = (a: readonly number[], b: readonly number[]): V => [a[0]! + b[0]!, a[1]! + b[1]!, a[2]! + b[2]!];
const scale = (a: readonly number[], k: number): V => [a[0]! * k, a[1]! * k, a[2]! * k];
const norm = (a: readonly number[]): V => scale(a, 1 / (Math.hypot(a[0]!, a[1]!, a[2]!) || 1));
const cross = (a: readonly number[], b: readonly number[]): V => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const perp = (u: readonly number[]): V => norm(cross(u, Math.abs(u[1]!) < 0.9 ? [0, 1, 0] : [1, 0, 0]));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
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
const shot = async (page: Page, name: string) => {
  await page.screenshot({ path: `${OUT}/${name}.png` });
  const r = (await s(page)).render;
  if (r) console.log(`perf ${name} draw=${r.drawCalls}`);
};
async function hideUi(page: Page): Promise<() => Promise<void>> {
  const tag = await page.addStyleTag({ content: '#ui-root { visibility: hidden !important; }' });
  return async () => { await tag.evaluate((n) => (n as HTMLElement).remove()); };
}

async function begin(page: Page, seed = 'CONTRACT-7', ambient = false): Promise<void> {
  await gotoTitle(page);
  await waitForHooks(page);
  await startRun(page, { seed, difficulty: 'easy' });
  await api(page, 'simulateCapture', true);
  await waitFor(page, (x) => x.simulating && !!x.belt?.ready, 30_000, 'belt');
  await api(page, 'setInvulnerable', true);
  if (!ambient) await api(page, 'setAmbientSpawning', false);
}

/** Look along the local horizon from the player (slightly up), toward the nearest other world. */
async function lookHorizon(page: Page, upTilt = 0.25): Promise<void> {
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

test('title', async ({ page }) => {
  test.skip(!want('title'));
  await gotoTitle(page);
  await page.waitForTimeout(2500);
  console.log('render title', JSON.stringify((await s(page)).render));
  await shot(page, 'm6-title');
  await page.waitForTimeout(4000);
  await shot(page, 'm6-title-later');
});

test('safehaven, sky, belt', async ({ page }) => {
  test.skip(!want('safehaven'));
  test.setTimeout(240_000);
  await begin(page);
  await page.waitForTimeout(800);
  console.log('render', JSON.stringify((await s(page)).render));
  await shot(page, 'm6-safehaven-fp');
  await lookHorizon(page, 0.55);
  await page.waitForTimeout(400);
  await shot(page, 'm6-sky');
  await api(page, 'approachPad', null, 4.5);
  await page.waitForTimeout(200);
  await api(page, 'mouseMove', 0, -260);
  await page.waitForTimeout(400);
  await shot(page, 'm6-launch-pad');
  const show = await hideUi(page);
  await api(page, 'frameCamera', 'belt');
  await page.waitForTimeout(900);
  await shot(page, 'm6-belt-overview');
  await api(page, 'setGlobalTier', 3);
  await page.waitForTimeout(1500);
  await shot(page, 'm6-belt-critical');
  await api(page, 'setGlobalTier', 0);
  await api(page, 'frameCamera', null);
  await show();
});

test('biomes', async ({ page }) => {
  test.skip(!want('biomes'));
  test.setTimeout(240_000);
  await begin(page);
  const ids: string[] = (await s(page)).belt.worlds.map((w: Any) => w.id).filter((id: string) => id !== 'S');
  for (const id of ids) {
    await api(page, 'warpTo', id);
    await waitFor(page, (x) => x.travel?.activeWorldId === id, 10_000, `arrive ${id}`);
    await page.waitForTimeout(700);
    await lookHorizon(page, -0.08);
    await page.waitForTimeout(300);
    await shot(page, `m6-biome-${id}`);
    const h = await hideUi(page);
    await api(page, 'frameWorld', id, 62);
    await page.waitForTimeout(500);
    await shot(page, `m6-world-${id}`);
    await api(page, 'frameWorld', null);
    await h();
  }
});

test('enemies', async ({ page }) => {
  test.skip(!want('enemies'));
  test.setTimeout(120_000);
  await begin(page, '12345');
  const close: Record<string, [number, number, number, number]> = { skitter: [7, 2.4, 35, 0.9], sporeling: [7, 3.4, 30, 1.3], leaper: [6, 2.6, 35, 0.9], bulwark: [6, 3.6, 30, 1.4], nodekeeper: [9, 6.5, 25, 2.4] };
  for (const [sp, [dist, d, az, h]] of Object.entries(close)) {
    const id = await api<string>(page, 'spawnEnemy', sp, dist, { emerge: false, aggro: false });
    await page.waitForTimeout(400);
    await api(page, 'freezeEnemies', true);
    await api(page, 'frameEnemy', id, d, az, h);
    await page.waitForTimeout(400);
    await shot(page, `m6-enemy-${sp}`);
    // Gameplay distance (~14 m) silhouette check.
    await api(page, 'frameEnemy', id, 14, 10, 1.7);
    await page.waitForTimeout(300);
    await shot(page, `m6-enemy-${sp}-far`);
    await api(page, 'frameEnemy', null);
    await api(page, 'damageEnemy', id, 99999);
    await api(page, 'freezeEnemies', false);
    await page.waitForTimeout(1200);
  }
});

test('weapons', async ({ page }) => {
  test.skip(!want('weapons'));
  test.setTimeout(150_000);
  await begin(page, '12345');
  await api(page, 'approachTerminal', 1.2);
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => document.documentElement.dataset.overlay === 'upgrades');
  await api(page, 'grantCurrency', 400);
  await page.locator('.upgrade-tab[data-tab="suit"]').click();
  await page.locator('.upgrade-tab[data-tab="weapons"]').click();
  await page.locator('.upgrade-card[data-upgrade="unlockScatterDrill"] .upgrade-buy').click();
  await page.locator('.upgrade-card[data-upgrade="unlockArcDriver"] .upgrade-buy').click();
  await page.locator('.upgrade-screen').getByRole('button', { name: 'RESUME' }).click();
  await api(page, 'simulateCapture', true);
  await page.waitForTimeout(300);
  // Open ground: the first landing circle of a neighbour world.
  const other: string = (await s(page)).belt.worlds.map((w: Any) => w.id).find((id: string) => id !== 'S');
  await api(page, 'warpTo', other);
  await waitFor(page, (x) => x.travel?.activeWorldId === other, 10_000, 'arrive');
  await page.waitForTimeout(500);
  for (const [key, w] of [['Digit1', 'carbine'], ['Digit2', 'scatter'], ['Digit3', 'arc']] as const) {
    await page.keyboard.press(key);
    await page.waitForTimeout(500);
    const id = await api<string>(page, 'spawnEnemy', 'bulwark', 7, { emerge: false, aggro: false });
    await page.waitForTimeout(300);
    await api(page, 'freezeEnemies', true);
    await api(page, 'aimAtEnemy', id, false);
    await page.waitForTimeout(250);
    await shot(page, `m6-fp-${w}`);
    await api(page, 'holdAction', 'fire', true);
    await page.waitForTimeout(w === 'arc' ? 90 : 60);
    await shot(page, `m6-fire-${w}`);
    await page.waitForTimeout(400);
    await shot(page, `m6-fire-${w}-b`);
    await api(page, 'holdAction', 'fire', false);
    await api(page, 'damageEnemy', id, 99999);
    await api(page, 'freezeEnemies', false);
    await page.waitForTimeout(800);
  }
  // Mining beam.
  await page.keyboard.press('Digit1');
  await api(page, 'approachDeposit', null, 2.6);
  await page.waitForTimeout(300);
  await api(page, 'holdAction', 'mine', true);
  await page.waitForTimeout(900);
  await shot(page, 'm6-mining');
  await api(page, 'holdAction', 'mine', false);
});

test('heart states, extraction, escape', async ({ page }) => {
  test.skip(!want('heart'));
  // Chunk 18: opt-in art capture of three hearts, extraction, the shuttle and the escape with SMAA
  // forced on; on SwiftShader at Medium it reached the last shuttle shots at 7 min. Legitimately
  // long (dozens of screenshots, ~0.3-0.5 s frames): 12 min budget.
  test.setTimeout(720_000);
  await begin(page, 'CONTRACT-7', true);
  const hearts: string[] = (await s(page)).contract.hearts.map((h: Any) => h.worldId);
  const h1 = hearts[0]!;
  await api(page, 'warpTo', h1);
  await waitFor(page, (x) => x.travel?.activeWorldId === h1, 10_000, 'arrive h1');
  const heart = (x: Any) => x.contract.hearts.find((h: Any) => h.worldId === h1);
  const ext = async (name: string, dist = 9, height = 3.2) => {
    const x = await s(page);
    const h = heart(x);
    const up = norm(sub(h.core, h.base));
    const side = perp(up);
    const hide = await hideUi(page);
    await api(page, 'frameAt', add(h.base, add(scale(side, dist), scale(up, height))), add(h.base, scale(up, 1.8)), up);
    await page.waitForTimeout(350);
    await shot(page, name);
    await api(page, 'frameAt', null);
    await hide();
  };
  await api(page, 'approachHeart', 5);
  await page.waitForTimeout(600);
  await shot(page, 'm6-heart-shielded-fp');
  await ext('m6-heart-shielded');
  for (let i = 0; i < 2; i++) {
    await api(page, 'approachTendril', i, 4.5);
    await api(page, 'holdAction', 'fire', true);
    try { await waitFor(page, (x) => heart(x).tendrils[i] === true, 45_000, 'tendril'); } finally { await api(page, 'holdAction', 'fire', false); }
  }
  await page.waitForTimeout(1500);
  await api(page, 'approachHeart', 3);
  await page.waitForTimeout(400);
  await shot(page, 'm6-heart-exposed-fp');
  await ext('m6-heart-exposed');
  await api(page, 'approachHeart', 1.8);
  await page.waitForTimeout(150);
  await api(page, 'tapAction', 'interact');
  await waitFor(page, (x) => x.contract.encounter?.worldId === h1, 10_000, 'encounter');
  for (const t0 = Date.now(); ;) {
    if (Date.now() - t0 > 120_000) throw new Error('waves stuck');
    const x = await s(page);
    const enc = x.contract.encounter;
    if (!enc || enc.stage === 'channel') break;
    for (const e of x.gameplay.enemies) if (e.state !== 'death' && e.state !== 'spawn') await api(page, 'damageEnemy', e.id, 5000);
    await page.waitForTimeout(150);
  }
  await api(page, 'approachHeart', 1.8);
  await api(page, 'holdAction', 'interact', true);
  await waitFor(page, (x) => (x.contract.encounter?.channel ?? 0) > 1.1, 20_000, 'channel');
  await shot(page, 'm6-heart-channel');
  await waitFor(page, (x) => heart(x).harvested, 30_000, 'harvest');
  await api(page, 'holdAction', 'interact', false);
  await page.waitForTimeout(2500);
  await ext('m6-heart-husk');
  for (const id of hearts.slice(1)) await api(page, 'contractHarvest', id);
  await extraction(page);
});

test('escape only', async ({ page }) => {
  test.skip(!want('escape'));
  test.setTimeout(240_000);
  await begin(page, 'CONTRACT-7', true);
  for (const h of (await s(page)).contract.hearts) await api(page, 'contractHarvest', h.worldId);
  await extraction(page);
});

async function extraction(page: Page): Promise<void> {
  const x0 = await waitFor(page, (x) => x.contract.extraction.status === 'ready', 10_000, 'beacon ready');
  const xid = x0.contract.extraction.worldId;
  await api(page, 'warpTo', xid);
  await waitFor(page, (x) => x.travel?.activeWorldId === xid, 10_000, 'arrive X');
  await api(page, 'approachExtraction', 'beacon', 2.5);
  await page.waitForTimeout(500);
  await shot(page, 'm6-beacon');
  await api(page, 'approachExtraction', 'beacon', 0.5);
  // Chunk 18: simulated waits on the game clock (helpers.pollSim).
  await pollSim(page, () => s(page), (x) => x.contract.prompt?.kind === 'beacon', 10, 'beacon prompt');
  await api(page, 'tapAction', 'interact');
  await pollSim(page, () => s(page), (x) => x.contract.extraction.status === 'holdout', 10, 'holdout');
  let took = false;
  for (;;) {
    const x = await s(page);
    if (x.contract.extraction.status === 'open') break;
    for (const e of x.gameplay.enemies) if (e.state !== 'death' && e.state !== 'spawn') await api(page, 'damageEnemy', e.id, 5000);
    if (!took && x.contract.extraction.descent > 0.55) {
      took = true;
      const b = x.contract.extraction.beacon;
      const center = x.belt.worlds.find((w: Any) => w.id === xid).center;
      const bu = norm(sub(b, center));
      await api(page, 'frameAt', add(b, add(scale(bu, 4.5), scale(perp(bu), 13))), add(b, scale(bu, 6)), bu);
      await page.waitForTimeout(200);
      await shot(page, 'm6-shuttle-descent');
      await api(page, 'frameAt', null);
    }
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(1500);
  {
    const x = await s(page);
    const b = x.contract.extraction.beacon;
    const center = x.belt.worlds.find((w: Any) => w.id === xid).center;
    const bu = norm(sub(b, center));
    const hide = await hideUi(page);
    for (const [n, side, h] of [['a', 9, 2.4], ['b', -8, 4], ['c', 3, 1.6]] as const) {
      await api(page, 'frameAt', add(b, add(scale(bu, h), scale(perp(bu), side))), add(b, scale(bu, 1.2)), bu);
      await page.waitForTimeout(250);
      await shot(page, `m6-shuttle-${n}`);
    }
    await api(page, 'frameAt', null);
    await hide();
  }
  await api(page, 'approachExtraction', 'shuttle', 2.5);
  await page.waitForTimeout(500);
  await shot(page, 'm6-shuttle-ramp');
  await api(page, 'approachExtraction', 'shuttle', 0.6);
  await pollSim(page, () => s(page), (x) => x.contract.prompt?.kind === 'shuttle', 10, 'board prompt');
  await api(page, 'tapAction', 'interact');
  // Boarding → escape is simulated (game clock); the escape cinematic then runs on its own clock.
  await pollSim(page, () => s(page), (x) => x.phase === 'escape', 10, 'escape phase');
  for (const t of [0.8, 1.6, 2.4, 3.2, 4.0, 4.8]) {
    const ex = await waitFor(page, (x) => x.results.escapeTime > t, 15_000, 'escape');
    console.log('render escape', t, JSON.stringify(ex.results.escapeShuttle));
    await shot(page, `m6-escape-${t.toFixed(1)}`);
  }
}
