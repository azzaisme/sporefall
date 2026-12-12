import { expect, test, type Page } from '@playwright/test';
import { gotoTitle, releaseCapture, snap, startRun, waitForHooks, waitForOverlay, watchPage, type Snapshot } from './helpers';

/**
 * E03 (partial, chunk 04) in a real browser: aim at a deposit, hold the mining beam with the real
 * right mouse button → fissures, shatter, orbs fly in, currency increments, HUD numbers; fire with
 * the left button → ammo decrements, R reloads; audio context only after a user gesture; the beam
 * loop stops on release and on pause; no firing from menu clicks. QA screenshots for inspection.
 */

async function waitFor(page: Page, pred: (s: Snapshot) => boolean, timeout = 20_000): Promise<Snapshot> {
  const t0 = Date.now();
  for (;;) {
    const s = await snap(page);
    if (pred(s)) return s;
    if (Date.now() - t0 > timeout) throw new Error(`condition not reached; last gameplay ${JSON.stringify(s.gameplay?.weapon)} ${JSON.stringify(s.gameplay?.mining)}`);
    await page.waitForTimeout(16);
  }
}

/**
 * Headless Chromium reports synthetic mouse BUTTON events under a REAL pointer lock together with a
 * bogus movement of up to ±600 px (verified: a right-press turned the view by 1.32 rad), the same
 * synthetic-input quirk chunk 03 documented for moves. Mouse-button tests therefore run under the
 * test build's emulated capture: still real DOM mousedown/mouseup events through InputManager →
 * InputState → gameplay, just without the browser lock.
 */
async function useEmulatedCapture(page: Page, mode: 'real' | 'simulated'): Promise<void> {
  if (mode !== 'real') return;
  await releaseCapture(page);
  await waitForOverlay(page, 'pause');
  await page.evaluate(() => (window as unknown as { __SPOREFALL_TEST__: { simulateCapture(on: boolean): void } }).__SPOREFALL_TEST__.simulateCapture(true));
  await waitForOverlay(page, 'none');
}

async function approach(page: Page, distance: number): Promise<{ id: string; distance: number }> {
  const r = await page.evaluate((d) => (window as unknown as { __SPOREFALL_TEST__: { approachDeposit(id: string | null, d: number): { id: string; distance: number } | null } }).__SPOREFALL_TEST__.approachDeposit(null, d), distance);
  if (!r) throw new Error('no deposit');
  return r;
}

/** Hold a mouse button through real DOM events (falls back to the hook if the browser drops it). */
async function mouseButton(page: Page, button: 'left' | 'right', down: boolean): Promise<void> {
  if (down) await page.mouse.down({ button });
  else await page.mouse.up({ button });
}

test.describe('E03 mining, loot, currency and the Rivet Carbine', () => {
  test('mine a deposit to depletion, collect orbs, fire and reload — real input, no console errors', async ({ page }) => {
    const watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    // No AudioContext before any user gesture (autoplay policy).
    const pre = await snap(page);
    expect(pre.audio.state).toBe('none');
    expect(pre.audio.contextsCreated).toBe(0);

    const mode = await startRun(page, { seed: '12345' });
    console.log(`[e2e] pointer capture mode: ${mode}`);
    const s0 = await snap(page);
    expect(s0.audio.contextsCreated).toBe(1);
    // The context resumes asynchronously once the simulation runs (resume() is a promise).
    await expect.poll(async () => (await snap(page)).audio.state, { timeout: 3_000 }).toBe('running');
    // Chunk 12: the procedural bank + score render off the main thread (no Start hitch), the
    // exploration score and the biome ambience play, and positional audio pans in the camera's
    // radial frame (real PannerNode, OfflineAudioContext probe).
    const sound = await waitFor(page, (s) => s.audio.render.progress === 1 && s.audio.music.stems === 5 && s.audio.music.state === 'explore', 30_000);
    console.log(`[e2e] audio render: ${sound.audio.render.jobs} jobs, worker ${sound.audio.render.workerMs} ms, ready ${sound.audio.render.readyMs} ms after the gesture, max main-thread ingest ${sound.audio.render.maxIngestMs.toFixed(1)} ms`);
    expect(sound.audio.render.maxIngestMs).toBeLessThan(30);
    expect(sound.audio.ambience).toEqual(expect.arrayContaining(['ambDrone', 'ambSun']));
    expect(sound.audio.ambience.some((a) => a.startsWith('bed'))).toBe(true);
    const pan = await page.evaluate(() => (window as unknown as { __SPOREFALL_TEST__: { audioPanProbe(): Promise<{ right: { l: number; r: number }; left: { l: number; r: number }; front: { l: number; r: number }; up: number[] }> } }).__SPOREFALL_TEST__.audioPanProbe());
    console.log(`[e2e] pan probe (camera up ${pan.up.map((v) => v.toFixed(2)).join(', ')}): right L/R ${pan.right.l.toFixed(3)}/${pan.right.r.toFixed(3)}, left ${pan.left.l.toFixed(3)}/${pan.left.r.toFixed(3)}`);
    expect(pan.right.r).toBeGreaterThan(pan.right.l * 4 + 0.01);
    expect(pan.left.l).toBeGreaterThan(pan.left.r * 4 + 0.01);
    expect(Math.abs(pan.front.l - pan.front.r)).toBeLessThan(0.01);
    expect(s0.gameplay!.currency).toBe(0);
    expect(s0.gameplay!.weapon.ammo).toBe(24);
    await expect(page.locator('.currency-value')).toHaveText('0');
    await expect(page.locator('.ammo-value')).toHaveText('24');
    await expect(page.locator('.weapon-name')).toHaveText('RIVET CARBINE');
    await useEmulatedCapture(page, mode);

    // Aim at the nearest deposit from inside beam range: HUD shows rarity + HP and the hint.
    const dep = await approach(page, 3.2);
    expect(dep.distance).toBeLessThan(9);
    const aimed = await waitFor(page, (s) => s.gameplay!.aim.targetId === dep.id);
    const target = aimed.gameplay!.deposits.find((d) => d.id === dep.id)!;
    await expect(page.locator('.target-bar')).toBeVisible();
    await expect(page.locator('.target-label')).toContainText('DEPOSIT');
    await expect(page.locator('.target-value')).toHaveText(`${target.maxHp} / ${target.maxHp}`);
    await expect(page.locator('.hud-hint')).toHaveText('HOLD RMB — EXTRACT');

    // Hold the real right mouse button: beam on, loop sound on, fissures after the first tick.
    await mouseButton(page, 'right', true);
    let mining = await waitFor(page, (s) => s.gameplay!.mining.active && (s.gameplay!.deposits.find((d) => d.id === dep.id)!.stage >= 1));
    expect(mining.player!.mining).toBe(true);
    expect(mining.audio.loops).toBe(1);
    await expect(page.locator('.crosshair2')).toHaveClass(/mining/);
    mining = await waitFor(page, (s) => s.gameplay!.deposits.find((d) => d.id === dep.id)!.stage >= 2);
    await page.screenshot({ path: 'qa/screenshots/m2-mining-impact.png' });

    // Depletes exactly once; orbs spawn; shatter VFX.
    const broke = await waitFor(page, (s) => s.gameplay!.depletions === 1);
    expect(broke.gameplay!.deposits.find((d) => d.id === dep.id)!.depleted).toBe(true);
    expect(broke.gameplay!.fx!.shatters).toBe(1);
    await page.waitForTimeout(120);
    await page.screenshot({ path: 'qa/screenshots/m2-shatter-loot.png' });
    await mouseButton(page, 'right', false);
    const released = await waitFor(page, (s) => !s.gameplay!.mining.active);
    expect(released.player!.mining).toBe(false);
    await expect.poll(async () => (await snap(page)).audio.loops).toBe(0);

    // Orbs magnetise and credit exactly the deposit reward; HUD shows the number and a +N M popup.
    const reward = target.tier === 'standard' ? 12 : target.tier === 'rich' ? 24 : 42;
    const paid = await waitFor(page, (s) => s.gameplay!.currency === reward && s.gameplay!.pickups.active === 0);
    expect(paid.gameplay!.earned).toBe(reward);
    await expect(page.locator('.currency-value')).toHaveText(String(reward));
    await expect(page.locator('.reward-pop.currency').first()).toContainText(/\+\d+ M/);
    // Mining the empty spot afterwards never pays again.
    await mouseButton(page, 'right', true);
    await page.waitForTimeout(600);
    await mouseButton(page, 'right', false);
    expect((await snap(page)).gameplay!.depletions).toBe(1);

    // Fire: real left button, ammo decrements, tracers/impacts render, HUD updates.
    await approach(page, 7);
    await mouseButton(page, 'left', true);
    const firing = await waitFor(page, (s) => s.gameplay!.weapon.ammo <= 20);
    await page.screenshot({ path: 'qa/screenshots/m2-firing.png' });
    await mouseButton(page, 'left', false);
    expect(firing.gameplay!.fx!.tracers).toBeGreaterThan(0);
    expect(firing.gameplay!.weapon.shotsFired).toBeGreaterThanOrEqual(4);
    const ammoAfter = (await waitFor(page, (s) => s.gameplay!.weapon.ammo === 24 - s.gameplay!.weapon.shotsFired)).gameplay!.weapon.ammo;
    await expect(page.locator('.ammo-value')).toHaveText(String(ammoAfter));

    // R reloads (real key): progress bar, then a full magazine.
    await page.keyboard.press('KeyR');
    await waitFor(page, (s) => s.gameplay!.weapon.reloading);
    await expect(page.locator('.reload-bar')).toBeVisible();
    await waitFor(page, (s) => !s.gameplay!.weapon.reloading && s.gameplay!.weapon.ammo === 24);
    await expect(page.locator('.ammo-value')).toHaveText('24');

    const end = await snap(page);
    expect(end.runtimeErrors).toEqual([]);
    expect(end.audio.played).toBeGreaterThan(10);
    expect(watch.problems).toEqual([]);
  });

  test('pause stops the beam and its loop; menu clicks never fire; audio resumes with the game', async ({ page }) => {
    const watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    const mode = await startRun(page, { seed: 'GLASS REEF' });
    await useEmulatedCapture(page, mode);
    await approach(page, 4);
    await page.mouse.down({ button: 'right' });
    await waitFor(page, (s) => s.gameplay!.mining.active && s.audio.loops === 1);
    // Pointer unlock → pause: simulation frozen, beam off, loop stopped, context suspended.
    await releaseCapture(page);
    await waitForOverlay(page, 'pause');
    const paused = await waitFor(page, (s) => !s.gameplay!.mining.active);
    expect(paused.audio.loops).toBe(0);
    expect(paused.audio.paused).toBe(true);
    // Menu pause: gameplay sound stopped (no ambience), music attenuated, context still running.
    expect(paused.audio.ambience).toEqual([]);
    expect(paused.audio.music.menuLevel).toBeLessThan(1);
    expect(paused.player!.mining).toBe(false);
    await page.mouse.up({ button: 'right' });
    // Clicking around the pause menu never fires the weapon.
    const ammo0 = paused.gameplay!.weapon.ammo;
    await page.mouse.click(200, 200);
    await page.mouse.click(1100, 600);
    await page.waitForTimeout(300);
    expect((await snap(page)).gameplay!.weapon.ammo).toBe(ammo0);
    expect((await snap(page)).gameplay!.weapon.shotsFired).toBe(0);
    // Resume (real click): audio un-paused, no ghost loop.
    await page.getByRole('button', { name: /RESUME|CLICK TO RESUME/ }).click();
    try {
      await waitForOverlay(page, 'none');
    } catch {
      await page.evaluate(() => (window as unknown as { __SPOREFALL_TEST__: { simulateCapture(on: boolean): void } }).__SPOREFALL_TEST__.simulateCapture(true));
      await waitForOverlay(page, 'none');
    }
    const resumed = await waitFor(page, (s) => s.simulating && !s.audio.paused);
    expect(resumed.audio.loops).toBe(0);
    expect(resumed.audio.music.menuLevel).toBe(1);
    expect(resumed.gameplay!.weapon.shotsFired).toBe(0);
    expect(resumed.audio.contextsCreated).toBe(1);
    expect(watch.problems).toEqual([]);
  });

  test('QA screenshot: first-person view with the re-posed Rivet Carbine', async ({ page }) => {
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page, { seed: '12345' });
    // Pitch down toward the ground ahead: on an 18 m planet the horizon dips ~23° below eye level.
    const p = (await snap(page)).player!;
    const tx = p.eye[0] + p.forward[0] * 8 - p.up[0] * 4;
    const ty = p.eye[1] + p.forward[1] * 8 - p.up[1] * 4;
    const tz = p.eye[2] + p.forward[2] * 8 - p.up[2] * 4;
    await page.evaluate(([x, y, z]) => (window as unknown as { __SPOREFALL_TEST__: { lookAt(x: number, y: number, z: number): boolean } }).__SPOREFALL_TEST__.lookAt(x!, y!, z!), [tx, ty, tz]);
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'qa/screenshots/m2-fp-carbine.png' });
    await approach(page, 5.5);
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'qa/screenshots/m2-fp-deposit-target.png' });
  });
});
