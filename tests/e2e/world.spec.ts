import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { decodePng, gotoTitle, regionStats, releaseCapture, snap, startRun, waitForHooks, waitForOverlay, waitForPhase, watchPage } from './helpers';

/** M1 part 1 (chunk 02): one real generated world in the running build. */
test.describe('M1 Safehaven world', () => {
  test('generated world is valid and the survey camera flies over the real surface without entering it', async ({ page }) => {
    const watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page, { seed: 'SAFEHAVEN' });
    const s0 = await snap(page);
    const w = s0.world!;
    expect(w.name).toBe('Safehaven');
    expect(w.radius).toBe(18);
    expect(w.valid).toBe(true);
    expect(w.deposits).toBe(8);
    expect(w.solidProps).toBeGreaterThanOrEqual(10);
    expect(w.decor).toBeGreaterThanOrEqual(90);
    expect(w.navMain).toBeGreaterThan(w.navNodes * 0.9);
    expect(w.terrainTriangles).toBeLessThanOrEqual(20480);
    expect(w.highLod).toBe(true);
    // Spawn: eye height above the flat arrival circle, level with the local radial up.
    expect(s0.view!.altitude).toBeGreaterThan(1.3);
    expect(s0.view!.altitude).toBeLessThan(2.0);

    // Dive straight down (Shift) for 1.5 s: collision keeps the camera body above the ground.
    await page.keyboard.down('ShiftLeft');
    await page.waitForTimeout(1500);
    await page.keyboard.up('ShiftLeft');
    const s1 = await snap(page);
    expect(s1.view!.altitude).toBeGreaterThan(0.25);
    expect(s1.view!.altitude).toBeLessThan(1.0);

    // Fly forward along the surface while pressing down: slides along the terrain, never below it.
    await page.keyboard.down('KeyW');
    await page.keyboard.down('ShiftLeft');
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(250);
      expect((await snap(page)).view!.altitude).toBeGreaterThan(0.2);
    }
    await page.keyboard.up('ShiftLeft');
    await page.keyboard.up('KeyW');
    // Local up follows the curved surface (radial), not world Y.
    const s2 = await snap(page);
    const u0 = s0.view!.up;
    const u2 = s2.view!.up;
    expect(Math.hypot(...u2)).toBeCloseTo(1, 5);
    expect(u0[0] * u2[0] + u0[1] * u2[1] + u0[2] * u2[2]).toBeLessThan(0.999);
    expect(s2.runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });

  test('same seed regenerates the same world after returning to the menu', async ({ page }) => {
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page, { seed: '424242' });
    const a = (await snap(page)).world!;
    await releaseCapture(page);
    await waitForOverlay(page, 'pause');
    await page.getByRole('button', { name: 'MAIN MENU' }).click();
    await page.getByRole('button', { name: 'CONFIRM' }).click();
    await waitForPhase(page, 'title');
    await startRun(page, { seed: '424242' });
    const b = (await snap(page)).world!;
    // Everything but the measured generation time must match exactly.
    expect({ ...b, generationMs: 0 }).toEqual({ ...a, generationMs: 0 });
  });

  test('QA screenshots: Safehaven from near the surface and from orbit', async ({ page }) => {
    const watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page, { seed: '12345' });
    await page.waitForTimeout(600);
    const shots: [string, 'spawn-wide' | 'ridge' | 'orbit' | null][] = [
      ['qa/screenshots/m1-safehaven-spawn.png', null],
      ['qa/screenshots/m1-safehaven-surface.png', 'spawn-wide'],
      ['qa/screenshots/m1-safehaven-ridge.png', 'ridge'],
      ['qa/screenshots/m1-safehaven-orbit.png', 'orbit'],
    ];
    for (const [path, preset] of shots) {
      if (preset) expect(await page.evaluate((p) => window.__SPOREFALL_TEST__!.frameCamera(p), preset)).toBe(true);
      await page.waitForTimeout(700);
      await page.screenshot({ path });
      const img = decodePng(readFileSync(path));
      // A real 3D render: many colours and a wide luminance range across the frame.
      const all = regionStats(img, 0, 0, img.width, img.height);
      expect(all.distinct, path).toBeGreaterThan(150);
      expect(all.maxLum - all.minLum, path).toBeGreaterThan(80);
      if (preset === 'orbit') {
        // The planet fills the centre: brighter than the surrounding sky.
        const W = img.width;
        const H = img.height;
        const centre = regionStats(img, Math.floor(W * 0.42), Math.floor(H * 0.4), Math.floor(W * 0.58), Math.floor(H * 0.6));
        const corner = regionStats(img, 0, Math.floor(H * 0.3), Math.floor(W * 0.15), Math.floor(H * 0.5));
        expect(centre.maxLum).toBeGreaterThan(corner.maxLum);
        expect((await snap(page)).world!.highLod).toBe(true);
      }
    }
    expect((await snap(page)).runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });
});
