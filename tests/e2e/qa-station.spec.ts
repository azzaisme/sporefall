import { test } from '@playwright/test';
import { gotoTitle, snap, startRun, waitForHooks } from './helpers';

// Ad-hoc QA framing (skipped unless QA_STATION=1): station close-ups for art iteration.
test.skip(!process.env.QA_STATION, 'QA only');
const OUT = process.env.QA_OUT ?? 'test-results';
type Api = Record<string, (...a: unknown[]) => unknown>;
test('station framing', async ({ page }) => {
  test.setTimeout(90_000);
  await gotoTitle(page);
  await waitForHooks(page);
  await startRun(page);
  const call = (n: string, ...a: unknown[]) => page.evaluate(([n2, a2]) => (window as unknown as { __SPOREFALL_TEST__: Api }).__SPOREFALL_TEST__[n2 as string]!(...(a2 as unknown[])), [n, a] as const);
  await call('setAmbientSpawning', false);
  await call('approachTerminal', 1.4);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/qa-station-near.png` });
  const s = (await snap(page)) as unknown as { terminal: { sites: { worldId: string; base: number[] }[] }; player: { up: number[]; position: number[] } };
  const b = s.terminal.sites.find((x) => x.worldId === 'S')!.base;
  const p = s.player.position, up = s.player.up;
  const d = [p[0]! - b[0]!, p[1]! - b[1]!, p[2]! - b[2]!];
  const l = Math.hypot(d[0]!, d[1]!, d[2]!);
  const f = d.map((x) => x / l);
  const side = [f[1]! * up[2]! - f[2]! * up[1]!, f[2]! * up[0]! - f[0]! * up[2]!, f[0]! * up[1]! - f[1]! * up[0]!];
  const tgt = [b[0]! + up[0]! * 1.1, b[1]! + up[1]! * 1.1, b[2]! + up[2]! * 1.1];
  for (const [name, k, sd, h] of [['front', 2.6, 0.8, 1.7], ['side', 1.2, 2.6, 1.5], ['high', 2.2, -1.2, 2.6]] as const) {
    const cam = [0, 1, 2].map((i) => b[i]! + f[i]! * k + side[i]! * sd + up[i]! * h);
    await call('frameAt', cam, tgt, up);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/qa-station-${name}.png` });
  }
  await call('frameAt', null);
});

test('weapon model framing', async ({ page }) => {
  test.setTimeout(90_000);
  await gotoTitle(page);
  await waitForHooks(page);
  await startRun(page);
  const call = (n: string, ...a: unknown[]) => page.evaluate(([n2, a2]) => (window as unknown as { __SPOREFALL_TEST__: Api }).__SPOREFALL_TEST__[n2 as string]!(...(a2 as unknown[])), [n, a] as const);
  await call('setAmbientSpawning', false);
  await call('approachTerminal', 1.2);
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => document.documentElement.dataset.overlay === 'upgrades');
  await call('grantCurrency', 200);
  await page.locator('.upgrade-tab[data-tab="suit"]').click();
  await page.locator('.upgrade-tab[data-tab="weapons"]').click();
  await page.locator('.upgrade-card[data-upgrade="unlockScatterDrill"] .upgrade-buy').click();
  await page.locator('.upgrade-card[data-upgrade="unlockArcDriver"] .upgrade-buy').click();
  await page.locator('.upgrade-screen').getByRole('button', { name: 'RESUME' }).click();
  await call('simulateCapture', true);
  await page.waitForTimeout(300);
  const s = (await snap(page)) as unknown as { player: { up: number[]; position: number[] } };
  const p = s.player.position, up = s.player.up;
  await call('lookAt', p[0]! + up[0]! * 30 + 5, p[1]! + up[1]! * 30, p[2]! + up[2]! * 30);
  for (const [key, id] of [['Digit1', 'carbine'], ['Digit2', 'scatter'], ['Digit3', 'arc']] as const) {
    await page.keyboard.press(key);
    await page.waitForTimeout(600);
    await call('poseViewmodel', { x: 0.02, y: -0.02, z: -0.62, pitch: 0, yaw: -90, roll: 0, scale: 0.9 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${OUT}/qa-vm-${id}-side.png` });
    await call('poseViewmodel', { x: 0.05, y: -0.05, z: -0.5, pitch: 10, yaw: -35, roll: 0, scale: 0.8 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${OUT}/qa-vm-${id}-34.png` });
    await call('poseViewmodel', null);
  }
});
