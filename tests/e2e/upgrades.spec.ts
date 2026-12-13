import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { ensureCaptured, gotoTitle, hook, pollSim, snap, startRun, waitForHooks, waitForOverlay, watchPage, type Snapshot } from './helpers';

/**
 * M4 part 1 (chunk 08) — E04 upgrade terminal + the full arsenal, one shared run (lean suite):
 *  - walk to the Safehaven VANTA station with the real keyboard until the `E — UPGRADE TERMINAL`
 *    prompt shows (2.5 m + line of sight); real E opens the overlay: simulation frozen (active
 *    clock unchanged), mouse freed; unaffordable / maxed cards are disabled with their reason;
 *    clicking buys with an actual stat change; rapid clicks stay atomic; keyboard tab switching;
 *    Resume recaptures and the run continues;
 *  - Scatter Drill + Arc Driver unlock → equipped immediately and fire (pellets / arc chain VFX);
 *    switching by number keys and the mouse wheel; HUD weapon name / icon / owned chips;
 *  - QA screenshots: station, menu, each weapon in first person, scatter + arc firing VFX.
 */

const SHOTS = 'qa/screenshots';

type TestApi = Record<string, (...a: unknown[]) => unknown>;

async function api<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { __SPOREFALL_TEST__: TestApi }).__SPOREFALL_TEST__[n as string]!(...(a as unknown[])), [name, args] as const) as Promise<T>;
}

interface UpgradesUi { visible: boolean; tab: string; currency: string; status: string; cards: { id: string; label: string; disabled: boolean; rank: string; lines: string }[] }
interface TerminalSnap { sites: { id: string; worldId: string; base: [number, number, number] }[]; nearby: string | null; distance: number | null; inRange: boolean; lineOfSight: boolean; opens: number; purchases: { id: string; rank: number; cost: number }[]; rules: { difficulty: string; escapeSeconds: number; omitOneBasicPerWave: boolean; shieldRegenDelay: number; initialMaxHealth: number } }
type Snap = Snapshot & { terminal: TerminalSnap; ui: Snapshot['ui'] & { upgrades: UpgradesUi; weapon: { name: string; ammo: string; chips: string[]; equippedChip: string } }; gameplay: Snapshot['gameplay'] & { weapon: { displayed: string; damage: number; fireRate: number; ammoByWeapon: Record<string, number> }; fx: Record<string, number | string>; accuracy: { eligibleShots: number; enemyHitShots: number } } };

async function s8(page: Page): Promise<Snap> {
  return (await snap(page)) as Snap;
}

function card(s: Snap, id: string) {
  const c = s.ui.upgrades.cards.find((x) => x.id === id);
  if (!c) throw new Error(`card ${id} not visible (tab ${s.ui.upgrades.tab})`);
  return c;
}

/** Click a card's BUY button; `force` for deliberate clicks on a disabled (aria-disabled) card. */
async function buy(page: Page, id: string, force = false): Promise<void> {
  await page.locator(`.upgrade-card[data-upgrade="${id}"] .upgrade-buy`).click({ force });
}

async function resumeFromUpgrades(page: Page): Promise<void> {
  await page.locator('.upgrade-screen').getByRole('button', { name: 'RESUME' }).click();
  await expect.poll(async () => (await snap(page)).overlay).not.toBe('upgrades');
  const s = await snap(page);
  if (!s.captured) {
    expect(s.overlay).toBe('pause');
    await page.locator('.pause').getByRole('button', { name: /RESUME/ }).click();
  }
  await ensureCaptured(page);
  await waitForOverlay(page, 'none');
}

async function settleSwap(page: Page, weapon: string): Promise<void> {
  await expect.poll(async () => {
    const g = (await s8(page)).gameplay;
    return `${g.weapon.id}:${g.weapon.displayed}:${g.weapon.swapping}`;
  }, { timeout: 5_000, intervals: [30] }).toBe(`${weapon}:${weapon}:false`);
}

/**
 * Fire once and capture the shot's VFX: the arc / pellet effects live 0.07–0.18 s, about one
 * frame under headless SwiftShader, so the frame right after the shot's VFX is spawned is frozen
 * by pausing (emulated capture loss: render dt = 0, effects stay exactly as drawn), the pause
 * panel is hidden for the capture only, then the run resumes. Simulation and VFX are real.
 */
async function fireAndCapture(page: Page, counter: 'arcs' | 'pellets', path: string): Promise<void> {
  await page.evaluate(async (key) => {
    type Api = { snapshot(): { gameplay: { fx: Record<string, number> } }; tapAction(a: string): boolean; simulateCapture(on: boolean): void };
    const t = (window as unknown as { __SPOREFALL_TEST__: Api }).__SPOREFALL_TEST__;
    const before = t.snapshot().gameplay.fx[key]!;
    t.tapAction('fire');
    await new Promise<void>((resolve) => {
      const check = () => {
        if (t.snapshot().gameplay.fx[key]! > before) {
          t.simulateCapture(false);
          resolve();
        } else requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
    });
  }, counter);
  const style = await page.addStyleTag({ content: '.pause, .travel-prompt { visibility: hidden !important; }' });
  await page.waitForTimeout(250);
  await page.screenshot({ path });
  await style.evaluate((n) => (n as Element).remove());
  await api(page, 'simulateCapture', true);
  await waitForOverlay(page, 'none');
}

test.describe.serial('M4 part 1 — terminal, upgrades, arsenal (chunk 08)', () => {
  let page: Page;
  let watch: { problems: string[] };

  test.beforeAll(async ({ browser }) => {
    mkdirSync(SHOTS, { recursive: true });
    page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page);
    await hook(page, 'setAmbientSpawning', false);
  });

  test.afterAll(async () => {
    await page.close();
  });

  test('E04: walk to the Safehaven terminal, E opens the menu (frozen), buy with a real stat change, disabled reasons, atomic clicks, resume', async () => {
    test.setTimeout(120_000);
    let s = await s8(page);
    expect(s.terminal.sites.map((x) => x.worldId)).toContain('S');
    expect(s.terminal.rules).toMatchObject({ difficulty: 'normal', escapeSeconds: 45, omitOneBasicPerWave: false });
    // Stand 5 m in front of the station, looking at it; walk in with the real W key.
    const r = await api<{ worldId: string; distance: number } | null>(page, 'approachTerminal', 5);
    expect(r?.worldId).toBe('S');
    await page.waitForTimeout(500);
    s = await s8(page);
    expect(s.terminal.inRange).toBe(false);
    expect(s.ui!.travelPrompt).not.toContain('UPGRADE TERMINAL');
    await page.screenshot({ path: `${SHOTS}/m4-terminal-station.png` });
    await page.keyboard.down('KeyW');
    expect(await pollSim(page, async () => (await s8(page)).terminal.nearby, (v) => v === 'terminal-S', 8, '.terminal.nearby')).toBe('terminal-S');
    await page.keyboard.up('KeyW');
    expect(await pollSim(page, async () => (await snap(page)).player!.speed, (v) => v < 0.5, 5, '.player!.speed')).toBeLessThan(0.5);
    s = await s8(page);
    expect(s.terminal.distance!).toBeLessThanOrEqual(2.5);
    expect(s.terminal.lineOfSight).toBe(true);
    expect(s.ui!.travelPrompt).toContain('E — UPGRADE TERMINAL');
    await page.screenshot({ path: `${SHOTS}/m4-terminal-prompt.png` });

    // Real E opens the overlay with 0 M: every priced card is disabled with its reason.
    expect(s.gameplay!.currency).toBe(0);
    await page.keyboard.press('KeyE');
    await waitForOverlay(page, 'upgrades');
    s = await s8(page);
    expect(s.simulating).toBe(false);
    expect(s.captured).toBe(false);
    const t0 = s.activeSeconds;
    expect(s.ui.upgrades.visible).toBe(true);
    expect(s.ui.upgrades.tab).toBe('weapons');
    expect(s.ui.upgrades.cards.map((c) => c.id)).toEqual(['unlockScatterDrill', 'unlockArcDriver', 'weaponPower', 'cycleAccelerator', 'expandedMagazine', 'quickLoader']);
    expect(card(s, 'weaponPower')).toMatchObject({ disabled: true, rank: 'RANK 0 / 3' });
    expect(card(s, 'weaponPower').label).toContain('NEED 45 MORE');
    expect(card(s, 'weaponPower').lines).toMatch(/RIVET CARBINE DAMAGE\s*14 → 16\.8/);
    await buy(page, 'weaponPower', true); // denied (unaffordable)
    s = await s8(page);
    expect(s.ui.upgrades.status).toContain('NOT ENOUGH MYCELITE');
    expect(s.gameplay!.currency).toBe(0);
    expect(s.terminal.purchases).toEqual([]);

    // Fund the contract and refresh (tab click), then buy: actual stat change.
    await api(page, 'grantCurrency', 400);
    await page.locator('.upgrade-tab[data-tab="suit"]').click();
    s = await s8(page);
    expect(s.ui.upgrades.tab).toBe('suit');
    expect(card(s, 'emergencyRepair')).toMatchObject({ disabled: true, label: 'HP AND SHIELD FULL' });
    await page.locator('.upgrade-tab[data-tab="weapons"]').click();
    expect((await s8(page)).gameplay!.weapon.damage).toBeCloseTo(14, 6);
    await buy(page, 'weaponPower');
    s = await s8(page);
    expect(s.gameplay!.weapon.damage).toBeCloseTo(16.8, 6);
    expect(s.gameplay!.currency).toBe(355);
    expect(card(s, 'weaponPower').rank).toBe('RANK 1 / 3');
    expect(s.ui.upgrades.status).toContain('WEAPON POWER RANK 1 INSTALLED');
    expect(s.ui.upgrades.currency).toBe('355 M');
    // Max a two-rank upgrade → disabled "MAX RANK".
    await buy(page, 'cycleAccelerator');
    await buy(page, 'cycleAccelerator');
    s = await s8(page);
    expect(s.gameplay!.weapon.fireRate).toBeCloseTo(8 * 1.3, 6);
    expect(card(s, 'cycleAccelerator')).toMatchObject({ disabled: true, label: 'MAX RANK', rank: 'RANK 2 / 2' });
    await buy(page, 'cycleAccelerator', true); // maxed → refused, nothing spent
    expect((await s8(page)).gameplay!.currency).toBe(215);
    // Rapid clicks: five clicks with 215 M buy exactly ranks 2 and 3 (80 + 125), never below 0.
    const wp = page.locator('.upgrade-card[data-upgrade="weaponPower"] .upgrade-buy');
    await Promise.all([0, 1, 2, 3, 4].map(() => wp.click({ force: true }).catch(() => undefined)));
    for (let i = 0; i < 3; i++) await wp.click({ force: true });
    s = await s8(page);
    expect(s.gameplay!.currency).toBe(10);
    expect(card(s, 'weaponPower')).toMatchObject({ disabled: true, label: 'MAX RANK', rank: 'RANK 3 / 3' });
    expect(s.gameplay!.weapon.damage).toBeCloseTo(14 * 1.6, 6);
    expect(s.terminal.purchases.filter((p) => p.id === 'weaponPower').map((p) => p.rank)).toEqual([1, 2, 3]);
    // Paused the whole time: the active clock never moved.
    await page.waitForTimeout(600);
    expect((await s8(page)).activeSeconds).toBeCloseTo(t0, 6);
    // Keyboard: → switches tabs (SUIT), ← back.
    await page.keyboard.press('ArrowRight');
    expect((await s8(page)).ui.upgrades.tab).toBe('suit');
    await page.keyboard.press('ArrowLeft');
    expect((await s8(page)).ui.upgrades.tab).toBe('weapons');

    // Unlock both weapons: each equips immediately (the last one stays in the hands).
    await api(page, 'grantCurrency', 140);
    await page.locator('.upgrade-tab[data-tab="weapons"]').click();
    await buy(page, 'unlockScatterDrill');
    s = await s8(page);
    expect(s.gameplay!.weapon.id).toBe('scatterDrill');
    expect(card(s, 'unlockScatterDrill')).toMatchObject({ disabled: true, label: 'OWNED' });
    await buy(page, 'unlockArcDriver');
    s = await s8(page);
    expect(s.gameplay!.weapon.id).toBe('arcDriver');
    expect(s.gameplay!.weapon.owned).toEqual(['rivetCarbine', 'scatterDrill', 'arcDriver']);
    expect(s.gameplay!.currency).toBe(10);
    await page.locator('.upgrade-card[data-upgrade="unlockArcDriver"] .upgrade-buy').focus();
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${SHOTS}/m4-upgrade-menu.png` });
    await page.locator('.upgrade-tab[data-tab="suit"]').click();
    await page.waitForTimeout(100);
    await page.screenshot({ path: `${SHOTS}/m4-upgrade-menu-suit.png` });
    expect((await s8(page)).activeSeconds).toBeCloseTo(t0, 6);

    // Esc closes to the visible pause menu (never a hidden modal); Resume re-captures.
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await snap(page)).overlay).not.toBe('upgrades');
    s = await s8(page);
    if (!s.captured) {
      expect(s.overlay).toBe('pause');
      expect(s.simulating).toBe(false);
      await page.locator('.pause').getByRole('button', { name: /RESUME/ }).click();
    }
    await ensureCaptured(page);
    await waitForOverlay(page, 'none');
    await expect.poll(async () => (await snap(page)).activeSeconds, { timeout: 5_000 }).toBeGreaterThan(t0 + 0.2);
    // E again reopens it (still in reach); its Resume button closes and recaptures.
    await page.keyboard.press('KeyE');
    await waitForOverlay(page, 'upgrades');
    await resumeFromUpgrades(page);
    expect((await s8(page)).terminal.opens).toBe(2);
    expect((await snap(page)).runtimeErrors).toEqual([]);
  });

  test('E04: unlocked weapons fire, switch by number keys and the wheel; first-person + VFX screenshots', async () => {
    test.setTimeout(120_000);
    await settleSwap(page, 'arcDriver');
    let s = await s8(page);
    expect(s.ui.weapon.name).toBe('ARC DRIVER');
    expect(s.ui.weapon.chips).toEqual(['rivetCarbine', 'scatterDrill', 'arcDriver']);
    expect(s.ui.weapon.equippedChip).toBe('arcDriver');
    expect(s.player!.viewmodel).toMatchObject({ weapon: 'arcDriver' });

    // Turn away from the station toward open ground, frozen wildlife as targets.
    const base = s.terminal.sites.find((x) => x.worldId === 'S')!.base;
    const p = s.player!.position;
    const up = s.player!.up;
    const away = [p[0] - base[0], p[1] - base[1], p[2] - base[2]] as const;
    await api(page, 'lookAt', p[0] + away[0] * 4 + up[0] * 1.4, p[1] + away[1] * 4 + up[1] * 1.4, p[2] + away[2] * 4 + up[2] * 1.4);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/m4-fp-arc.png` });

    // Three skitters close together ahead: the arc strikes one and jumps to the others.
    const ids: string[] = [];
    for (const [d, lat] of [[7, 0], [7.6, 2.2], [6.6, -2.4]] as const) {
      const id = await api<string | null>(page, 'spawnEnemy', 'skitter', d, { lateral: lat, emerge: false, aggro: false });
      if (id) ids.push(id);
    }
    expect(ids.length).toBe(3);
    await api(page, 'freezeEnemies', true);
    await page.waitForTimeout(200);
    await api(page, 'aimAtEnemy', ids[0], false);
    const fx0 = (await s8(page)).gameplay.fx;
    await fireAndCapture(page, 'arcs', `${SHOTS}/m4-arc-fire.png`);
    expect(await pollSim(page, async () => (await s8(page)).gameplay.fx.arcs as number, (v) => v > (fx0.arcs as number), 3, '.gameplay.fx.arcs as number')).toBeGreaterThan(fx0.arcs as number);
    s = await s8(page);
    expect(s.gameplay!.weapon.ammo).toBe(9);
    expect(s.gameplay!.accuracy).toMatchObject({ eligibleShots: 1, enemyHitShots: 1 });
    expect(s.gameplay.fx.chainLinks as number).toBeGreaterThan(fx0.chainLinks as number);
    expect(s.gameplay.fx.flashWeapon).toBe('arcDriver');

    // Number key 2 → Scatter Drill (real keyboard), fires a pellet pattern.
    await page.keyboard.press('Digit2');
    await settleSwap(page, 'scatterDrill');
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${SHOTS}/m4-fp-scatter.png` });
    s = await s8(page);
    expect(s.ui.weapon.equippedChip).toBe('scatterDrill');
    const pellets0 = s.gameplay.fx.pellets as number;
    await api(page, 'aimAtEnemy', ids[1], false);
    await fireAndCapture(page, 'pellets', `${SHOTS}/m4-scatter-fire.png`);
    expect(await pollSim(page, async () => (await s8(page)).gameplay!.weapon.ammo, (v) => v === 5, 3, '.gameplay!.weapon.ammo')).toBe(5);
    s = await s8(page);
    expect(s.gameplay.fx.pellets as number).toBeGreaterThanOrEqual(pellets0 + 6);
    expect(s.gameplay.fx.flashWeapon).toBe('scatterDrill');
    expect(s.player!.viewmodel.recoil).not.toBe(0);
    // Reload interruption: R starts the 1.35 s reload, the wheel switches away at once → the
    // reload is cancelled and the 5-round magazine kept.
    await page.keyboard.press('KeyR');
    expect(await pollSim(page, async () => (await s8(page)).gameplay!.weapon.reloading, (v) => v === true, 2, '.gameplay!.weapon.reloading')).toBe(true);
    await page.mouse.wheel(0, 120);
    await settleSwap(page, 'arcDriver');
    s = await s8(page);
    expect(s.gameplay!.weapon.reloading).toBe(false);
    expect(s.gameplay!.weapon.ammoByWeapon).toMatchObject({ scatterDrill: 5 });
    // Wheel back; a full reload this time (screenshot mid-way: drum out, weapon canted).
    await page.mouse.wheel(0, -120);
    await settleSwap(page, 'scatterDrill');
    expect((await s8(page)).gameplay!.weapon.ammo).toBe(5);
    await page.keyboard.press('KeyR');
    expect(await pollSim(page, async () => (await s8(page)).gameplay!.weapon.reloadProgress ?? 0, (v) => v > 0.3, 3, '.gameplay!.weapon.reloadProgress ??')).toBeGreaterThan(0.3);
    await page.screenshot({ path: `${SHOTS}/m4-scatter-reload.png` });
    expect(await pollSim(page, async () => (await s8(page)).gameplay!.weapon.ammo, (v) => v === 6, 5, '.gameplay!.weapon.ammo')).toBe(6);
    await page.keyboard.press('Digit1');
    await settleSwap(page, 'rivetCarbine');
    s = await s8(page);
    expect(s.ui.weapon.equippedChip).toBe('rivetCarbine');
    expect(s.player!.viewmodel).toMatchObject({ weapon: 'rivetCarbine' });
    await page.mouse.wheel(0, 120);
    await settleSwap(page, 'scatterDrill');
    expect(s.runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });
});
