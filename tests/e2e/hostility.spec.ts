import { expect, test, type Page } from '@playwright/test';
import { gotoTitle, releaseCapture, snap, startRun, waitForHooks, waitForOverlay, watchPage, type Snapshot } from './helpers';

/**
 * M4 gate (chunk 09) in a real browser against the built test bundle — one run, lean:
 *  - spawn each new species (Leaper, Bulwark, Nodekeeper) via the test hook, close-up screenshot,
 *    kill it with the real fire input (Bulwark: front-shell hits show as armoured numbers);
 *  - mixed wildlife combat with live telegraphs (painted Leaper landing warning, Bulwark lane);
 *  - shoot a spore pod next to enemies → blast damages them;
 *  - set the global tier → a newly spawned enemy has scaled HP (existing ones unchanged), the HUD
 *    reads GLOBAL RESPONSE, the network strands change; Critical network screenshot;
 *  - local alarm HUD at Hostile (label + segments) screenshot;
 *  - fly to a neighbouring world, sever a vein node → alarm drops by 12 in the HUD.
 * No console errors, page errors or failed requests.
 */
const SHOTS = 'qa/screenshots';

interface Enemy { id: string; species: string; state: string; hp: number; maxHp: number; distance: number; foot: [number, number, number] }
interface Hostility {
  worldId: string; alarm: number; band: number; bandLabel: string; tier: number; tierLabel: string;
  pods: { id: string; destroyed: boolean; detonated: boolean }[]; veins: { id: string; destroyed: boolean; hp: number }[];
  env: { detonations: number; podsDestroyed: number; veinsSevered: number };
}
interface UiHost { band: string; value: number; reason: string | null; tier: string; banner: string | null; target: string; targetSub: string }
type HSnap = Snapshot & {
  gameplay: Snapshot['gameplay'] & { enemies: Enemy[]; hostility: Hostility; combat: { killed: number } };
  ui: Snapshot['ui'] & { hostility: UiHost };
  network: { tier: number; targetTier: number; intensity: number; pulseAge: number; veins: { alarm: number; tier: number; deadNodes: number } | null; podsVisible: number } | null;
  audioDucks: number;
};

async function s(page: Page): Promise<HSnap> {
  return (await snap(page)) as HSnap;
}

async function api<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => {
    const h = (window as unknown as { __SPOREFALL_TEST__: Record<string, (...x: unknown[]) => unknown> }).__SPOREFALL_TEST__;
    return h[n as string]!(...(a as unknown[]));
  }, [name, args] as const) as Promise<T>;
}

async function waitFor(page: Page, pred: (x: HSnap) => boolean, timeout: number, what: string): Promise<HSnap> {
  const t0 = Date.now();
  for (;;) {
    const x = await s(page);
    if (pred(x)) return x;
    if (Date.now() - t0 > timeout) throw new Error(`${what} not reached: ${JSON.stringify({ enemies: x.gameplay?.enemies.map((e) => [e.species, e.state, Math.round(e.hp)]), host: x.ui?.hostility, hp: x.player?.health })}`);
    await page.waitForTimeout(30);
  }
}

/** Kill a (frozen) creature with the real fire input, re-aiming between bursts. */
async function killWithFire(page: Page, id: string, weakspot = false): Promise<void> {
  await api(page, 'holdAction', 'fire', true);
  try {
    const t0 = Date.now();
    for (;;) {
      await api(page, 'aimAtEnemy', id, weakspot);
      const x = await s(page);
      if (!x.gameplay.enemies.some((e) => e.id === id && e.state !== 'death')) break;
      if (Date.now() - t0 > 40_000) throw new Error(`kill ${id} not reached: ${JSON.stringify(x.gameplay.enemies.map((e) => [e.id, e.species, e.state, Math.round(e.hp), Math.round(e.distance)]))}`);
      await page.waitForTimeout(250);
    }
  } finally {
    await api(page, 'holdAction', 'fire', false);
  }
}

test.describe('M4 hostility: new wildlife, environment, alarm, global tier', () => {
  test('species, pods, tier scaling, network, alarm HUD, vein severing', async ({ page }) => {
    test.setTimeout(300_000);
    const watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    const mode = await startRun(page, { seed: 'HOSTILE-9' });
    if (mode === 'real') {
      await releaseCapture(page);
      await waitForOverlay(page, 'pause');
      await api(page, 'simulateCapture', true);
      await waitForOverlay(page, 'none');
    }
    await api(page, 'setAmbientSpawning', false);
    const start = await s(page);
    expect(start.ui.hostility.band).toBe('DORMANT');
    expect(start.ui.hostility.tier).toBe('GLOBAL RESPONSE: DORMANT');

    // ---- each new species: spawn, close-up, kill with real fire
    const close: Record<string, [number, number, number]> = { leaper: [2.6, 35, 0.9], bulwark: [3.6, 30, 1.4], nodekeeper: [6.5, 25, 2.4] };
    for (const species of ['leaper', 'bulwark', 'nodekeeper'] as const) {
      const id = await api<string>(page, 'spawnEnemy', species, species === 'nodekeeper' ? 9 : 6, { emerge: false, aggro: false });
      expect(id).toBeTruthy();
      await api(page, 'freezeEnemies', true);
      const [d, az, h] = close[species]!;
      await api(page, 'frameEnemy', id, d, az, h);
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${SHOTS}/m4-${species}-closeup.png` });
      await api(page, 'frameEnemy', null);
      const before = (await s(page)).gameplay.enemies.find((e) => e.id === id)!;
      expect(before.maxHp).toBe({ leaper: 78, bulwark: 180, nodekeeper: 450 }[species]);
      if (species === 'bulwark') {
        // Front shell: the target bar names the armour rule; hits show as armoured numbers.
        await api(page, 'aimAtEnemy', id, false);
        await page.waitForTimeout(250);
        expect((await s(page)).ui.hostility.targetSub).toContain('FRONT SHELL');
        await api(page, 'holdAction', 'fire', true);
        await expect.poll(async () => page.evaluate(() => [...document.querySelectorAll('.dmg-num.armour')].some((e) => !(e as HTMLElement).hidden)), { timeout: 5_000, intervals: [30] }).toBe(true);
        await api(page, 'holdAction', 'fire', false);
      }
      await killWithFire(page, id);
      await api(page, 'freezeEnemies', false);
      await page.waitForTimeout(1600);
    }
    let x = await s(page);
    expect(x.gameplay.combat.killed).toBeGreaterThanOrEqual(3);

    // ---- mixed wildlife combat with telegraphs (tier 2 unlocks; real AI, then a frozen frame)
    await api(page, 'setGlobalTier', 2);
    await api(page, 'setAlarm', 60);
    const mixed = [
      await api<string>(page, 'spawnEnemy', 'leaper', 7, { emerge: false, aggro: true, lateral: -2 }),
      await api<string>(page, 'spawnEnemy', 'bulwark', 8, { emerge: false, aggro: true, lateral: 2.5 }),
      await api<string>(page, 'spawnEnemy', 'skitter', 10, { emerge: false, aggro: true, lateral: 0.5 }),
      await api<string>(page, 'spawnEnemy', 'sporeling', 13, { emerge: false, aggro: true, lateral: -4 }),
    ];
    // Fire into the pack so the frame has numbers too; wait for a painted telegraph.
    await api(page, 'aimAtEnemy', mixed[1], false);
    await api(page, 'tapAction', 'fire');
    x = await waitFor(page, (y) => y.gameplay.enemies.some((e) => (e.species === 'leaper' || e.species === 'bulwark') && e.state === 'telegraph'), 20_000, 'a leaper/bulwark telegraph');
    // Chunk 12: the score follows the alarm (60 = agitated band; engaged creatures can push it up).
    expect(['agitated', 'hostile']).toContain(x.audio.music.state);
    await page.waitForTimeout(220);
    await api(page, 'freezeEnemies', true);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${SHOTS}/m4-mixed-telegraphs.png` });
    await api(page, 'freezeEnemies', false);
    for (const id of mixed) {
      const e = (await s(page)).gameplay.enemies.find((q) => q.id === id && q.state !== 'death');
      if (!e) continue;
      await api(page, 'freezeEnemies', true);
      await killWithFire(page, id);
      await api(page, 'freezeEnemies', false);
    }

    // ---- spore pod next to enemies: one shot → blast damages them
    const pod = await api<{ id: string; distance: number } | null>(page, 'approachTarget', 'pod', 0, 7);
    expect(pod).not.toBeNull();
    const near = [
      await api<string>(page, 'spawnEnemy', 'skitter', 7.6, { emerge: false, aggro: false, lateral: 1.4 }),
      await api<string>(page, 'spawnEnemy', 'skitter', 7.6, { emerge: false, aggro: false, lateral: -1.4 }),
    ];
    await api(page, 'freezeEnemies', true);
    await api(page, 'approachTarget', 'pod', 0, 7);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/m4-spore-pod.png` });
    expect((await s(page)).ui.hostility.target).toBe('SPORE POD');
    const hpBefore = (await s(page)).gameplay.enemies.filter((e) => near.includes(e.id)).map((e) => e.hp);
    // Fire until the blast, then freeze the frame a few frames later (emulated capture loss →
    // render dt 0; the pause panel is hidden for the capture only) so the short VFX is in the shot.
    await page.evaluate(async () => {
      type Api = { snapshot(): { gameplay: { hostility: { env: { detonations: number } } } }; holdAction(a: string, d: boolean): boolean; simulateCapture(on: boolean): void };
      const t = (window as unknown as { __SPOREFALL_TEST__: Api }).__SPOREFALL_TEST__;
      t.holdAction('fire', true);
      await new Promise<void>((resolve) => {
        let after = -1;
        const check = () => {
          if (after < 0 && t.snapshot().gameplay.hostility.env.detonations >= 1) after = 0;
          if (after >= 0 && ++after >= 3) {
            t.holdAction('fire', false);
            t.simulateCapture(false);
            resolve();
          } else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      });
    });
    const style = await page.addStyleTag({ content: '.pause, .travel-prompt { visibility: hidden !important; }' });
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${SHOTS}/m4-pod-blast.png` });
    await style.evaluate((n) => (n as Element).remove());
    await api(page, 'simulateCapture', true);
    await waitForOverlay(page, 'none');
    x = await s(page);
    const after = near.map((id) => x.gameplay.enemies.find((e) => e.id === id && e.state !== 'death')?.hp ?? 0);
    expect(after.some((hp, i) => hp < hpBefore[i]!)).toBe(true);
    expect(x.gameplay.hostility.pods.filter((p) => p.detonated).length).toBeGreaterThanOrEqual(1);
    expect(x.network?.podsVisible).toBe(x.gameplay.hostility.pods.filter((p) => !p.destroyed).length);
    await api(page, 'freezeEnemies', false);
    for (const id of near) if ((await s(page)).gameplay.enemies.some((e) => e.id === id && e.state !== 'death')) {
      await api(page, 'freezeEnemies', true);
      await killWithFire(page, id);
      await api(page, 'freezeEnemies', false);
    }

    // ---- global tier: only NEW spawns are scaled; HUD + network respond
    await api(page, 'setGlobalTier', 0);
    const old = await api<string>(page, 'spawnEnemy', 'skitter', 6, { emerge: false, lateral: 2 });
    await api(page, 'freezeEnemies', true);
    expect((await s(page)).gameplay.enemies.find((e) => e.id === old)!.maxHp).toBe(42);
    const t1 = await api<number>(page, 'harvestHeart', 'A');
    expect(t1).toBe(1);
    const fresh = await api<string>(page, 'spawnEnemy', 'skitter', 6, { emerge: false, lateral: -2 });
    x = await s(page);
    expect(x.gameplay.enemies.find((e) => e.id === fresh)!.maxHp).toBe(Math.round(42 * 1.1));
    expect(x.gameplay.enemies.find((e) => e.id === old)!.maxHp).toBe(42);
    await expect.poll(async () => (await s(page)).ui.hostility.tier, { timeout: 3_000 }).toBe('GLOBAL RESPONSE: AWARE');
    x = await s(page);
    expect(x.ui.hostility.banner).toContain('AWARE');
    expect(x.network!.targetTier).toBe(1);
    expect(x.network!.pulseAge).toBeGreaterThanOrEqual(0);
    await expect.poll(async () => (await s(page)).network!.tier, { timeout: 15_000 }).toBeGreaterThan(0.5);
    expect((await s(page)).network!.intensity).toBeGreaterThan(1.1);
    // Monotonic: a harvest never lowers it; critical.
    await api(page, 'harvestHeart', 'B');
    await api(page, 'harvestHeart', 'D');
    await expect.poll(async () => (await s(page)).ui.hostility.tier, { timeout: 3_000 }).toBe('GLOBAL RESPONSE: CRITICAL');
    await api(page, 'freezeEnemies', false);
    for (const id of [old, fresh]) {
      await api(page, 'freezeEnemies', true);
      await killWithFire(page, id);
      await api(page, 'freezeEnemies', false);
    }
    await expect.poll(async () => (await s(page)).network!.tier, { timeout: 20_000 }).toBeGreaterThan(2.6);
    await api(page, 'frameCamera', 'belt');
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/m4-network-critical.png` });
    await api(page, 'frameCamera', null);

    // ---- fly to a neighbour (real E key), sever a vein node → HUD alarm drops by 12
    const r = await api<{ to: string } | null>(page, 'approachPad', null, 1.2);
    expect(r).not.toBeNull();
    await expect.poll(async () => (await s(page)).travel?.selectedPad?.to ?? null, { timeout: 8_000 }).toBe(r!.to);
    await api(page, 'tapAction', 'interact');
    await expect.poll(async () => (await s(page)).travel!.landings, { timeout: 30_000, intervals: [50] }).toBe(1);
    await expect.poll(async () => (await s(page)).player!.grounded, { timeout: 5_000 }).toBe(true);
    x = await s(page);
    expect(x.gameplay.hostility.worldId).toBe(r!.to);
    expect(x.gameplay.hostility.veins.length).toBeGreaterThanOrEqual(2);
    await api(page, 'setAmbientSpawning', false);
    await api(page, 'setAlarm', 50);
    const vein = await api<{ id: string } | null>(page, 'approachTarget', 'vein', 0, 4.5);
    expect(vein).not.toBeNull();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/m4-vein-node.png` });
    expect((await s(page)).ui.hostility.target).toBe('VEIN NODE');
    const alarmBefore = (await s(page)).gameplay.hostility.alarm;
    await api(page, 'holdAction', 'fire', true);
    x = await waitFor(page, (y) => y.gameplay.hostility.veins.some((v) => v.id === vein!.id && v.destroyed), 10_000, 'vein severed');
    await api(page, 'holdAction', 'fire', false);
    expect(x.gameplay.hostility.alarm).toBeLessThanOrEqual(alarmBefore - 12 + 3 + 1e-6);
    await expect.poll(async () => (await s(page)).ui.hostility.reason, { timeout: 3_000 }).toBe('VEIN SEVERED −12');
    await expect.poll(async () => (await s(page)).ui.hostility.value, { timeout: 3_000 }).toBeLessThanOrEqual(Math.round(alarmBefore - 9));
    expect((await s(page)).network!.veins!.deadNodes).toBeGreaterThanOrEqual(0);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${SHOTS}/m4-vein-severed.png` });

    // ---- local alarm HUD at Hostile (label + segmented meter) with the veins pulsing red/orange
    await api(page, 'approachTarget', 'vein', 0, 6);
    await api(page, 'setAlarm', 88);
    await expect.poll(async () => (await s(page)).ui.hostility.band, { timeout: 3_000 }).toBe('HOSTILE');
    await expect.poll(async () => (await s(page)).network!.veins!.alarm, { timeout: 8_000 }).toBeGreaterThan(0.9);
    await page.screenshot({ path: `${SHOTS}/m4-alarm-hostile.png` });
    const segs = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.alarm-seg-fill')].map((e) => parseFloat(e.style.width)));
    expect(segs.slice(0, 3).every((w) => w > 99)).toBe(true);
    expect(segs[3]).toBeGreaterThan(40);
    expect(segs[3]).toBeLessThan(60);

    expect(watch.problems).toEqual([]);
    expect((await s(page)).runtimeErrors).toEqual([]);
  });
});
