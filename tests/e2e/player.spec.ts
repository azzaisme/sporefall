import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { decodePng, dist3, dot3, gotoTitle, hook, regionStats, snap, startRun, waitForHooks, waitForOverlay, watchPage, releaseCapture, ensureCaptured, stateLine, type Snapshot } from './helpers';

/**
 * M1 gate in a real browser (spec §15, §16.2): real keyboard + mouse drive the radial player
 * controller (walk, turn, jump, dash, sprint), the first-person camera + viewmodel render, the
 * HUD shows real vitals/dash values, reduced motion disables bob/sway, and QA screenshots of the
 * first-person view are captured for inspection.
 */

/**
 * Poll until `pred` holds. Generous wall-clock timeout: headless Chromium renders with SwiftShader
 * at low fps, and the fixed-step loop's catch-up cap then runs the simulation slower than real time.
 */
async function waitFor(page: Page, pred: (s: Snapshot) => boolean, timeout = 12_000): Promise<Snapshot> {
  const t0 = Date.now();
  for (;;) {
    const s = await snap(page);
    if (pred(s)) return s;
    if (Date.now() - t0 > timeout) throw new Error(`condition not reached: ${await stateLine(page)}`);
    await page.waitForTimeout(16);
  }
}

test.describe('M1 player controller (real input)', () => {
  test('keyboard walks, sprints, jumps and dashes; mouse turns; all on the real planet', async ({ page }) => {
    const watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    const mode = await startRun(page, { seed: '12345' });
    console.log(`[e2e] pointer capture mode: ${mode}`);
    const s0 = await snap(page);
    expect(s0.player!.grounded).toBe(true);

    // Mouse: real DOM mouse events turn the player. Headless Chromium reports synthetic mouse
    // moves under REAL pointer lock as (+x, −x) pairs (net zero, verified separately), so the
    // mouse is measured under the test build's emulated capture: the same DOM mousemove listener
    // → InputState → intent → controller path, just without the browser's lock recentring.
    if (mode === 'real') {
      await releaseCapture(page);
      await waitForOverlay(page, 'pause');
      await page.evaluate(() => (window as unknown as { __SPOREFALL_TEST__: { simulateCapture(on: boolean): void } }).__SPOREFALL_TEST__.simulateCapture(true));
      await waitForOverlay(page, 'none');
    }
    await page.mouse.move(400, 360);
    await page.waitForTimeout(150);
    const yaw0 = (await snap(page)).player!.yaw;
    for (let i = 1; i <= 10; i++) await page.mouse.move(400 + i * 12, 360);
    const turned = await waitFor(page, (s) => s.player!.yaw < yaw0 - 0.2);
    // Mouse right → turn right, exactly 0.0022 rad per pixel at sensitivity 1.
    expect(turned.player!.yaw).toBeCloseTo(yaw0 - 120 * 0.0022, 3);
    // Mouse down → look down.
    const pitch0 = turned.player!.pitch;
    await page.mouse.move(520, 400);
    const looked = await waitFor(page, (s) => s.player!.pitch < pitch0 - 0.05);
    expect(looked.player!.pitch).toBeCloseTo(pitch0 - 40 * 0.0022, 3);

    // Face a heading verified clear of props for 28 m on this seed (80° left of the spawn facing,
    // found with the unit harness' clearHeading), level the view, then walk/sprint/jump along it.
    const yawNow = looked.player!.yaw;
    const px = -(1.396 - yawNow) / 0.0022;
    await hook(page, 'mouseMove', px / 2, 20);
    await hook(page, 'mouseMove', px / 2, 20);
    await waitFor(page, (s) => Math.abs(s.player!.yaw - 1.396) < 0.01);

    // Walk forward (W) 0.6 s: moves along the heading at walk speed, grounded throughout.
    const a = (await snap(page)).player!;
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(600);
    const mid = (await snap(page)).player!;
    expect(mid.grounded).toBe(true);
    expect(mid.tangentSpeed).toBeGreaterThan(7);
    expect(mid.tangentSpeed).toBeLessThanOrEqual(8.5 + 1e-6);
    expect(dot3([mid.position[0] - a.position[0], mid.position[1] - a.position[1], mid.position[2] - a.position[2]], a.forward)).toBeGreaterThan(2);

    // Sprint (hold Shift) raises the speed to 12.5 m/s.
    await page.keyboard.down('ShiftLeft');
    const sprint = await waitFor(page, (s) => s.player!.tangentSpeed > 12);
    expect(sprint.player!.sprinting).toBe(true);
    expect(sprint.player!.tangentSpeed).toBeLessThanOrEqual(12.5 + 1e-6);
    await page.keyboard.up('ShiftLeft');

    // Jump (Space): leaves the ground, rises ~1.6 m, lands once.
    const j0 = (await snap(page)).player!;
    await page.keyboard.press('Space');
    const air = await waitFor(page, (s) => !s.player!.grounded && s.player!.heightAboveTerrain > 1.0);
    expect(air.player!.motionMode).toBe('localAir');
    expect(air.player!.jumps).toBe(j0.jumps + 1);
    const landed = await waitFor(page, (s) => s.player!.grounded && s.player!.landings > j0.landings);
    expect(landed.player!.landings).toBe(j0.landings + 1);
    expect(landed.player!.motionMode).toBe('surface');
    await page.keyboard.up('KeyW');

    // Dash (Q): 19 m/s burst, then a 2 s cooldown shown on the HUD.
    await page.keyboard.press('KeyQ');
    const dash = await waitFor(page, (s) => s.player!.dashes === 1);
    expect(dash.player!.dashReady).toBe(false);
    await expect(page.locator('.hud-dash')).toContainText(/DASH \d\.\ds/);
    // A second press during the cooldown does nothing.
    await page.keyboard.press('KeyQ');
    await page.waitForTimeout(150);
    expect((await snap(page)).player!.dashes).toBe(1);
    await waitFor(page, (s) => s.player!.dashReady);
    await expect(page.locator('.hud-dash')).toHaveText('DASH READY');

    const end = await snap(page);
    expect(end.player!.recoveries).toBe(0);
    expect(end.player!.heightAboveTerrain).toBeGreaterThan(-0.12);
    expect(end.runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });

  test('a long walk around the planet keeps the player grounded and the radial up turning', async ({ page }) => {
    // Chunk 18: 35.2 s in a clean SwiftShader run against the 60 s default (a boot + belt generation
    // + the scenario); under background load it crossed 60 s. Legitimately long: explicit budget.
    test.setTimeout(120_000);
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page, { seed: 'SAFEHAVEN' });
    const s0 = (await snap(page)).player!;
    // Hold W + sprint and steer gently for 6 s; jump every 1.5 s to hop small obstacles.
    await page.keyboard.down('KeyW');
    await page.keyboard.down('ShiftLeft');
    let minDot = 1;
    let travelled = 0;
    let prev = s0.position;
    for (let i = 0; i < 24; i++) {
      if (i % 6 === 3) await page.keyboard.press('Space');
      await hook(page, 'mouseMove', i % 8 < 4 ? 14 : -14, 0);
      await page.waitForTimeout(250);
      const p = (await snap(page)).player!;
      expect(p.heightAboveTerrain).toBeGreaterThan(-0.12);
      expect(p.recoveries).toBe(0);
      minDot = Math.min(minDot, dot3(s0.up, p.up));
      travelled += dist3(prev, p.position);
      prev = p.position;
    }
    await page.keyboard.up('ShiftLeft');
    await page.keyboard.up('KeyW');
    expect(travelled).toBeGreaterThan(20);
    // Walked a good way around an 18 m world: the local up turned by > 40°.
    expect(minDot).toBeLessThan(Math.cos((40 * Math.PI) / 180));
  });

  test('HUD shows real shield/health values; damage goes shield-first and the shield regenerates', async ({ page }) => {
    // Chunk 18: 35.4 s in a clean SwiftShader run against the 60 s default (a boot + belt generation
    // + the scenario); under background load it crossed 60 s. Legitimately long: explicit budget.
    test.setTimeout(120_000);
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page, { difficulty: 'easy' });
    await expect(page.locator('.hud-world')).toHaveText('SPOREFALL / SAFEHAVEN');
    await expect(page.locator('.hud-shield .hud-meter-value')).toHaveText('40/40');
    await expect(page.locator('.hud-health .hud-meter-value')).toHaveText('120/120'); // Surveyor +20 HP
    const tBefore = (await snap(page)).activeSeconds; // ≤ the hit's simulated time
    expect(await hook(page, 'damagePlayer', 50)).toBe(50);
    await expect(page.locator('.hud-shield .hud-meter-value')).toHaveText('0/40');
    await expect(page.locator('.hud-health .hud-meter-value')).toHaveText('110/120');
    const s = await snap(page);
    expect(s.player!.shield).toBe(0);
    expect(s.player!.health).toBe(110);
    // Surveyor shield delay is 3 s of SIMULATED time, then 12/s.
    // Simulated-time waits: allow 30 s wall clock (SwiftShader under a full-suite load can run the
    // fixed-step sim at ~0.2× real time).
    const before = await waitFor(page, (x) => x.activeSeconds > tBefore + 2.7, 30_000);
    expect(before.player!.shield).toBe(0);
    const r1 = await waitFor(page, (x) => x.player!.shieldRegenerating && x.player!.shield > 2, 30_000);
    const r2 = await waitFor(page, (x) => x.activeSeconds > r1.activeSeconds + 1, 30_000);
    expect((r2.player!.shield - r1.player!.shield) / (r2.activeSeconds - r1.activeSeconds)).toBeCloseTo(12, 0);
    await expect(page.locator('.hud-shield .hud-meter-fill')).toHaveClass(/regen/);
    // Pause freezes regeneration (simulation stopped).
    await releaseCapture(page);
    await waitForOverlay(page, 'pause');
    const paused = (await snap(page)).player!.shield;
    await page.waitForTimeout(600);
    expect((await snap(page)).player!.shield).toBe(paused);
  });

  test('reduced motion disables head bob and weapon sway; defaults animate them', async ({ page }) => {
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page, { seed: '12345' });
    // Default: walking produces head bob and viewmodel stride.
    await page.keyboard.down('KeyS'); // back away from the facing deposit
    let maxBob = 0;
    let maxStride = 0;
    for (let i = 0; i < 10; i++) {
      await page.waitForTimeout(60);
      const p = (await snap(page)).player!;
      maxBob = Math.max(maxBob, Math.abs(p.camera.bob));
      maxStride = Math.max(maxStride, p.viewmodel.stride);
    }
    await page.keyboard.up('KeyS');
    expect(maxBob).toBeGreaterThan(0.005);
    expect(maxStride).toBeGreaterThan(0.3);

    // Enable reduced motion from the pause menu settings.
    await releaseCapture(page);
    await waitForOverlay(page, 'pause');
    await page.getByRole('button', { name: 'SETTINGS' }).click();
    await page.getByRole('tab', { name: 'ACCESSIBILITY' }).click();
    await page.locator('#set-reducedMotion').check();
    await page.keyboard.press('Escape');
    await waitForOverlay(page, 'pause');
    await page.getByRole('button', { name: 'RESUME' }).click();
    await ensureCaptured(page);
    await waitForOverlay(page, 'none');
    // Let the pre-toggle stride finish decaying first (GPU_QA §2.2: on a fast GPU the first sample
    // came ~60 ms after RESUME, while the earlier walk was still settling).
    for (let i = 0; i < 50 && (await snap(page)).player!.viewmodel.stride >= 0.02; i++) await page.waitForTimeout(60);
    await page.keyboard.down('KeyW');
    let bob = 0;
    let stride = 0;
    let sway = 0;
    for (let i = 0; i < 10; i++) {
      await hook(page, 'mouseMove', 40, 0);
      await page.waitForTimeout(60);
      const p = (await snap(page)).player!;
      bob = Math.max(bob, Math.abs(p.camera.bob));
      stride = Math.max(stride, p.viewmodel.stride);
      sway = Math.max(sway, p.viewmodel.sway);
    }
    await page.keyboard.up('KeyW');
    expect(bob).toBe(0);
    expect(stride).toBeLessThan(0.05); // decays to 0 from the pre-toggle walk
    expect(sway).toBeLessThan(1e-6); // only the decaying remainder of the pre-toggle spring
  });

  test('QA screenshots: first-person view on Safehaven with the viewmodel and curved horizon', async ({ page }) => {
    const watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page, { seed: '12345' });
    await page.waitForTimeout(700);
    // Spawn view: faces the guaranteed deposit with the landmark over the horizon.
    await page.screenshot({ path: 'qa/screenshots/m1-safehaven-spawn.png' });
    // Turn a little and look slightly down at the crystals, then shoot again.
    await hook(page, 'mouseMove', -260, 40);
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'qa/screenshots/m1-fp-crystals.png' });
    // Walk to a new spot and look along the horizon.
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(900);
    await page.keyboard.up('KeyW');
    await hook(page, 'mouseMove', 300, -60);
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'qa/screenshots/m1-fp-horizon.png' });
    for (const path of ['qa/screenshots/m1-safehaven-spawn.png', 'qa/screenshots/m1-fp-crystals.png', 'qa/screenshots/m1-fp-horizon.png']) {
      const img = decodePng(readFileSync(path));
      const all = regionStats(img, 0, 0, img.width, img.height);
      expect(all.distinct, path).toBeGreaterThan(150);
      // Viewmodel present in the lower-right quadrant: detailed, varied pixels.
      const vm = regionStats(img, Math.floor(img.width * 0.62), Math.floor(img.height * 0.6), img.width, img.height);
      expect(vm.distinct, `${path} viewmodel`).toBeGreaterThan(60);
    }
    const s = await snap(page);
    expect(s.player!.viewmodel.visible).toBe(true);
    expect(s.player!.viewmodel.triangles).toBeGreaterThan(4000);
    expect(s.player!.viewmodel.triangles).toBeLessThan(10000);
    expect(s.runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });
});
