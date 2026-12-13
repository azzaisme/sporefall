import { expect, test, type Page } from '@playwright/test';
import { gotoTitle, pollSim, releaseCapture, snap, startRun, waitForHooks, waitForOverlay, waitForPhase, watchPage, type Snapshot } from './helpers';

/**
 * M2 gate (chunk 05) in a real browser, against the built test bundle:
 *  - E03 completion: mine a deposit → the intro Skitter emerges with a marker → shoot it with the
 *    real left mouse button → damage numbers → it dies → kill reward orbs credited once;
 *  - E09 (basic): wildlife damages the player shield-first then HP → lethal → defeat screen →
 *    retry same seed resets the run;
 *  - HUD readability at 1280×720 and 1920×1080 (weapon readout clear of the viewmodel);
 *  - QA screenshots: first contact, wildlife combat with numbers, enemy close-ups.
 * No console errors, page errors or failed requests.
 */

interface Enemy {
  id: string;
  species: string;
  state: string;
  hp: number;
  maxHp: number;
  aggro: boolean;
  intro: boolean;
  los: boolean;
  distance: number;
  foot: [number, number, number];
}
interface Combat {
  alive: number;
  spawned: number;
  killed: number;
  killRewards: number;
  healthPacks: number;
  projectiles: number;
  projectilesFired: number;
  spawner: string;
  playerHits: number;
}
type GSnap = Snapshot & { gameplay: Snapshot['gameplay'] & { enemies: Enemy[]; combat: Combat } };

async function s(page: Page): Promise<GSnap> {
  return (await snap(page)) as GSnap;
}

async function waitFor(page: Page, pred: (s: GSnap) => boolean, timeout = 30_000, what = 'condition'): Promise<GSnap> {
  const t0 = Date.now();
  for (;;) {
    const x = await s(page);
    if (pred(x)) return x;
    if (Date.now() - t0 > timeout) throw new Error(`${what} not reached; combat ${JSON.stringify(x.gameplay?.combat)} enemies ${JSON.stringify(x.gameplay?.enemies.map((e) => [e.species, e.state, e.hp, Math.round(e.distance)]))} player ${x.player?.health}/${x.player?.shield}`);
    await page.waitForTimeout(16);
  }
}

async function api<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => {
    const h = (window as unknown as { __SPOREFALL_TEST__: Record<string, (...x: unknown[]) => unknown> }).__SPOREFALL_TEST__;
    return h[n as string]!(...(a as unknown[]));
  }, [name, args] as const) as Promise<T>;
}

/** Mouse-button tests run under the test build's emulated capture (see mining.spec.ts). */
async function useEmulatedCapture(page: Page, mode: 'real' | 'simulated'): Promise<void> {
  if (mode !== 'real') return;
  await releaseCapture(page);
  await waitForOverlay(page, 'pause');
  await api(page, 'simulateCapture', true);
  await waitForOverlay(page, 'none');
}

async function visibleNumbers(page: Page): Promise<{ text: string; cls: string; x: number; y: number }[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.dmg-num')].filter((e) => !e.hidden).map((e) => {
      const r = e.getBoundingClientRect();
      return { text: e.textContent ?? '', cls: e.className, x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }));
}

test.describe('M2 wildlife: first contact, combat, rewards, damage and defeat', () => {
  test('mine → intro Skitter emerges (marker + cue) → shoot it → damage numbers → dies → loot credited once', async ({ page }) => {
    const watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    const mode = await startRun(page, { seed: '12345' });
    await useEmulatedCapture(page, mode);
    // Before any depletion the planet is quiet.
    await page.waitForTimeout(1500);
    expect((await s(page)).gameplay.combat.spawned).toBe(0);

    // Mine the nearest deposit with the real right mouse button.
    const dep = await api<{ id: string; distance: number } | null>(page, 'approachDeposit', null, 3.2);
    expect(dep).not.toBeNull();
    await waitFor(page, (x) => x.gameplay.aim.targetId === dep!.id, 10_000, 'aim at deposit');
    await page.mouse.down({ button: 'right' });
    const mined = await waitFor(page, (x) => x.gameplay.depletions === 1, 20_000, 'depletion');
    await page.mouse.up({ button: 'right' });
    const depositReward = 12;
    expect(mined.gameplay.combat.spawner).not.toBe('dormant');

    // The first Skitter emerges ≥ 8 m away, telegraphed by the threat marker.
    const spawned = await waitFor(page, (x) => x.gameplay.enemies.some((e) => e.intro), 20_000, 'intro spawn');
    const intro = spawned.gameplay.enemies.find((e) => e.intro)!;
    expect(intro.species).toBe('skitter');
    expect(intro.state).toBe('spawn');
    expect(spawned.gameplay.combat.spawned).toBe(1);
    await expect(page.locator('.threat-marker')).toBeVisible();
    await expect(page.locator('.threat-label')).toContainText(/SKITTER · \d+ m/);
    await page.waitForTimeout(250);
    await page.screenshot({ path: 'qa/screenshots/m2-first-contact.png' });
    const currencyBeforeKill = (await waitFor(page, (x) => x.gameplay.currency >= depositReward, 15_000, 'deposit credited')).gameplay.currency;
    expect(currencyBeforeKill).toBe(depositReward);

    // It emerges, hunts, and the LMB hint appears for first contact.
    await waitFor(page, (x) => x.gameplay.enemies.find((e) => e.id === intro.id)?.state !== 'spawn', 15_000, 'emergence');
    await expect(page.locator('.hud-hint')).toHaveText('LMB — FIRE');
    // Let it come closer, then shoot it with the real left button while tracking it.
    await waitFor(page, (x) => (x.gameplay.enemies.find((e) => e.id === intro.id)?.distance ?? 99) < 7, 20_000, 'approach');
    const seenNumbers: string[] = [];
    let shot = false;
    await page.mouse.down({ button: 'left' });
    const t0 = Date.now();
    for (;;) {
      const x = await s(page);
      const e = x.gameplay.enemies.find((q) => q.id === intro.id);
      if (!e || e.state === 'death') break;
      await api(page, 'aimAtEnemy', intro.id, false);
      for (const n of await visibleNumbers(page)) seenNumbers.push(`${n.text}|${n.cls}`);
      if (!shot && seenNumbers.length > 0) {
        shot = true;
        await page.screenshot({ path: 'qa/screenshots/m2-wildlife-combat.png' });
      }
      if (x.gameplay.weapon.ammo === 0) {
        await page.mouse.up({ button: 'left' });
        await page.keyboard.press('KeyR');
        await waitFor(page, (y) => y.gameplay.weapon.ammo === y.gameplay.weapon.magazine, 5_000, 'reload');
        await page.mouse.down({ button: 'left' });
      }
      if (Date.now() - t0 > 30_000) throw new Error('intro skitter never died');
      await page.waitForTimeout(30);
    }
    await page.mouse.up({ button: 'left' });
    for (let i = 0; i < 6; i++) {
      for (const n of await visibleNumbers(page)) seenNumbers.push(`${n.text}|${n.cls}`);
      await page.waitForTimeout(40);
    }
    expect(seenNumbers.length).toBeGreaterThan(0);
    expect(seenNumbers.some((n) => /^\d+\|dmg-num (normal|crit)/.test(n))).toBe(true);

    // Kill reward exactly once: the Skitter reward (3 M since the chunk 14a balance pass) magnetises to the player.
    const killed = await waitFor(page, (x) => x.gameplay.combat.killRewards >= 1, 5_000, 'kill reward');
    expect(killed.gameplay.combat.killed).toBeGreaterThanOrEqual(1);
    // Orbs dropped within magnet range are credited where we stand; any that landed farther
    // away are fetched with real input (look at the nearest orb, hold W) until all are credited.
    let paid = await waitFor(page, (x) => x.gameplay.pickups.active === 0 || x.gameplay.pickups.positions.length > 0, 8_000, 'orbs settled');
    const tFetch = Date.now();
    while (paid.gameplay.pickups.active > 0 && Date.now() - tFetch < 20_000) {
      const orb = paid.gameplay.pickups.positions[0];
      if (orb) {
        await api(page, 'lookAt', orb[0], orb[1], orb[2]);
        await page.keyboard.down('KeyW');
        await page.waitForTimeout(250);
        await page.keyboard.up('KeyW');
      }
      await page.waitForTimeout(150);
      paid = await s(page);
    }
    expect(paid.gameplay.currency - depositReward).toBe(paid.gameplay.combat.killRewards * 3 + paid.gameplay.combat.healthPacks * 0);
    expect(paid.gameplay.combat.killRewards).toBe(paid.gameplay.combat.killed);

    // A second Skitter follows the first encounter.
    await waitFor(page, (x) => x.gameplay.combat.spawned >= 2, 15_000, 'second skitter');
    const end = await s(page);
    expect(end.runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });

  test('wildlife damage: shield first, then HP, directional indicator; lethal → defeat → retry same seed', async ({ page }) => {
    // Chunk 18: two belt generations (start + same-seed retry) and a combat sequence: 39 s in a
    // clean SwiftShader run against the 60 s default — legitimately long, explicit budget.
    test.setTimeout(120_000);
    const watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    const mode = await startRun(page, { seed: '12345' });
    await useEmulatedCapture(page, mode);
    await api(page, 'setAmbientSpawning', false);
    const first = await s(page);
    expect(first.player!.shield).toBe(40);
    const id = await api<string>(page, 'spawnEnemy', 'skitter', 4, { aggro: true, emerge: false });
    expect(id).toBeTruthy();
    // First bite lands on the shield only. (Chunk 18: bite waits on the game clock, helpers.pollSim.)
    const bitten = await pollSim(page, () => s(page), (x) => x.gameplay.combat.playerHits >= 1, 20, 'first bite');
    expect(bitten.player!.shield).toBeLessThan(40);
    expect(bitten.player!.health).toBe(100);
    await expect(page.locator('.dmg-wedge:not([hidden])').first()).toBeAttached();
    // HP only drops once the shield is gone.
    const hurt = await pollSim(page, () => s(page), (x) => x.player!.health < 100, 30, 'hp damage');
    expect(hurt.player!.shield).toBeLessThan(1);
    await page.screenshot({ path: 'qa/screenshots/m2-player-damage.png' });
    // Bring HP low through the real vitals, then the Skitter's bite is lethal → short death beat
    // → defeat screen; simulation stops; mouse released.
    await api(page, 'damagePlayer', Math.max(0, (await s(page)).player!.health - 4));
    await waitForPhase(page, 'defeat', 20_000);
    await expect(page.getByRole('heading', { name: 'CONTRACT FAILED' })).toBeVisible();
    await expect(page.locator('.results-sub')).toContainText('SKITTER');
    const dead = await s(page);
    expect(dead.player!.dead).toBe(true);
    expect(dead.simulating).toBe(false);
    const ticks = dead.sessionTicks;
    await page.waitForTimeout(400);
    expect((await s(page)).sessionTicks).toBe(ticks);
    // E09 results (spec §10.3): outcome, seed, difficulty, hearts, time, accuracy (dash without
    // shots), score = formula, Retry / New Belt / Main Menu / Copy Seed all present and usable.
    await expect(page.locator('.results-seed')).toHaveValue('12345');
    await expect(page.getByRole('button', { name: 'NEW BELT' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'MAIN MENU' })).toBeVisible();
    await page.getByRole('button', { name: 'COPY SEED' }).click();
    await expect(page.locator('.results-copy-status')).not.toHaveText('');
    const res = (await snap(page) as unknown as { results: { results: { victory: boolean; hearts: number; score: number; kills: number; currencyEarned: number; accuracy: { ratio: number | null }; difficulty: string; seed: number } | null; outcome: { saved: boolean; debug: boolean } | null; shown: Record<string, string> } }).results;
    expect(res.results!.victory).toBe(false);
    expect(res.results!.hearts).toBe(0);
    expect(res.results!.score).toBe(res.results!.kills * 10 + res.results!.currencyEarned * 2);
    expect(res.shown.ACCURACY).toBe(res.results!.accuracy.ratio === null ? '—' : res.shown.ACCURACY);
    expect(res.shown.OUTCOME).toBe('DEFEAT');
    // Test builds never save scores.
    expect(res.outcome!.debug).toBe(true);
    expect(res.outcome!.saved).toBe(false);
    await page.screenshot({ path: 'qa/screenshots/m5-defeat-results.png' });
    // Retry: new session, same seed, full vitals, no wildlife carried over.
    const oldSession = dead.sessionId;
    await page.getByRole('button', { name: 'RETRY SAME SEED' }).click();
    await waitForPhase(page, 'playing', 10_000);
    const retry = await s(page);
    expect(retry.sessionId).not.toBe(oldSession);
    expect(retry.player!.health).toBe(100);
    expect(retry.player!.shield).toBe(40);
    expect(retry.player!.dead).toBe(false);
    expect(retry.gameplay.combat.alive).toBe(0);
    expect(retry.world!.seed).toBe(dead.world!.seed);
    // Same-seed retry resets the run (clock, currency, deposits, results) but keeps preferences.
    expect(retry.activeSeconds).toBeLessThan(2);
    expect(retry.gameplay.currency).toBe(0);
    expect(retry.gameplay.deposits.every((d) => !d.depleted)).toBe(true);
    expect((await snap(page) as unknown as { results: { results: unknown } }).results.results).toBeNull();
    expect(retry.liveSessions).toBe(1);
    expect(retry.runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });

  for (const vp of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
    test(`HUD readable at ${vp.width}×${vp.height}: weapon readout clear of the viewmodel; combat screenshot`, async ({ page }) => {
      await page.setViewportSize(vp);
      const watch = watchPage(page);
      await gotoTitle(page);
      await waitForHooks(page);
      const mode = await startRun(page, { seed: '12345' });
      await useEmulatedCapture(page, mode);
      await api(page, 'setAmbientSpawning', false);
      // The stacked readout sits right of the carbine (viewmodel spans to ~86 % of the width).
      const box = await page.locator('.hud-weapon').boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThan(vp.width * 0.86);
      expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width);
      const name = await page.locator('.weapon-name').boundingBox();
      expect(name!.x).toBeGreaterThan(vp.width * 0.86);
      // Mixed wildlife + numbers, then shoot.
      const a = await api<string>(page, 'spawnEnemy', 'skitter', 6, { aggro: true, emerge: false, lateral: -1.2 });
      await api<string>(page, 'spawnEnemy', 'sporeling', 9, { aggro: true, emerge: false, lateral: 2.5 });
      await page.waitForTimeout(300);
      let captured = false;
      await page.mouse.down({ button: 'left' });
      for (let i = 0; i < 80 && !captured; i++) {
        await api(page, 'aimAtEnemy', a, i % 4 === 0);
        const nums = await visibleNumbers(page);
        // Numbers never cover the crosshair.
        for (const n of nums) expect(Math.hypot(n.x - vp.width / 2, n.y - vp.height / 2)).toBeGreaterThan(30);
        if (nums.length >= 1) {
          await page.screenshot({ path: `qa/screenshots/m2-combat-hud-${vp.width}.png` });
          captured = true;
        }
        await page.waitForTimeout(30);
      }
      await page.mouse.up({ button: 'left' });
      expect(captured).toBe(true);
      expect(watch.problems).toEqual([]);
    });
  }

  test('QA screenshots: Skitter and Sporeling close-ups (procedural articulated models)', async ({ page }) => {
    const watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    const mode = await startRun(page, { seed: '12345' });
    await useEmulatedCapture(page, mode);
    await api(page, 'setAmbientSpawning', false);
    const sk = await api<string>(page, 'spawnEnemy', 'skitter', 7, { aggro: false, emerge: false });
    const sp = await api<string>(page, 'spawnEnemy', 'sporeling', 7, { aggro: false, emerge: false, lateral: 4 });
    await page.waitForTimeout(500);
    await api(page, 'freezeEnemies', true);
    await api(page, 'frameEnemy', sk, 2.4, 35, 0.9);
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'qa/screenshots/m2-skitter-closeup.png' });
    await api(page, 'frameEnemy', sp, 3.4, 30, 1.3);
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'qa/screenshots/m2-sporeling-closeup.png' });
    await api(page, 'frameEnemy', null);
    const x = await s(page);
    expect(x.runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });
});
