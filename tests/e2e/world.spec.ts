import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { decodePng, dot3, gotoTitle, hook, regionStats, releaseCapture, snap, startRun, waitForHooks, waitForOverlay, waitForPhase, watchPage } from './helpers';

/**
 * M1 (chunks 02–03): one real generated world in the running build, walked by the player.
 * The three checks share ONE run (chunk 07 suite-time reduction: one belt generation instead of
 * three, plus the deliberate same-seed regeneration in the last test).
 */
test.describe.serial('M1 Safehaven world', () => {
  let page: Page;
  let watch: { problems: string[] };
  let first: NonNullable<Awaited<ReturnType<typeof snap>>['world']>;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page, { seed: 'SAFEHAVEN' });
  });

  test.afterAll(async () => {
    await page.close();
  });

  test('generated world is valid; the player stands on the real surface and its up follows curvature', async () => {
    const s0 = await snap(page);
    const w = s0.world!;
    first = w;
    expect(w.name).toBe('Safehaven');
    expect(w.radius).toBe(18);
    expect(w.valid).toBe(true);
    expect(w.deposits).toBe(8);
    expect(w.solidProps).toBeGreaterThanOrEqual(10);
    expect(w.decor).toBeGreaterThanOrEqual(90);
    expect(w.navMain).toBeGreaterThan(w.navNodes * 0.9);
    expect(w.terrainTriangles).toBeLessThanOrEqual(90_000); // detail pass (was 20,480)
    expect(w.highLod).toBe(true);
    // Spawn: standing (grounded, surface mode) on the flat arrival circle, eye at 1.63 m.
    const p0 = s0.player!;
    expect(p0.grounded).toBe(true);
    expect(p0.motionMode).toBe('surface');
    expect(Math.abs(p0.heightAboveTerrain)).toBeLessThan(0.12);
    expect(s0.view!.altitude).toBeGreaterThan(1.5);
    expect(s0.view!.altitude).toBeLessThan(1.8);

    // Walk while turning for 3 s (real keyboard), sampling ground contact on the way.
    await page.keyboard.down('KeyW');
    for (let i = 0; i < 12; i++) {
      await hook(page, 'mouseMove', 18, 0);
      await page.waitForTimeout(250);
      const s = await snap(page);
      expect(s.player!.heightAboveTerrain).toBeGreaterThan(-0.12);
      expect(s.player!.recoveries).toBe(0);
    }
    await page.keyboard.up('KeyW');
    await page.waitForTimeout(400);
    // Local up follows the curved surface (radial), not world Y; still grounded.
    const s2 = await snap(page);
    const u0 = p0.up;
    const u2 = s2.player!.up;
    expect(Math.hypot(...u2)).toBeCloseTo(1, 5);
    expect(dot3(u0, u2)).toBeLessThan(0.999);
    expect(s2.player!.grounded).toBe(true);
    // The heading stays tangent to the sphere.
    expect(Math.abs(dot3(s2.player!.forward, u2))).toBeLessThan(1e-6);
    expect(s2.runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });

  test('QA screenshots: Safehaven from near the surface and from orbit', async () => {
    await page.waitForTimeout(600);
    const shots: [string, 'spawn-wide' | 'ridge' | 'orbit'][] = [
      ['qa/screenshots/m1-safehaven-surface.png', 'spawn-wide'],
      ['qa/screenshots/m1-safehaven-ridge.png', 'ridge'],
      ['qa/screenshots/m1-safehaven-orbit.png', 'orbit'],
    ];
    for (const [path, preset] of shots) {
      expect(await hook(page, 'frameCamera', preset)).toBe(true);
      await page.waitForTimeout(700);
      const s = await snap(page);
      expect(s.player!.camera.overridden).toBe(true);
      expect(s.player!.viewmodel.visible).toBe(false);
      await page.screenshot({ path });
      const img = decodePng(readFileSync(path));
      // A real 3D render: many colours and a wide luminance range across the frame.
      const all = regionStats(img, 0, 0, img.width, img.height);
      expect(all.distinct, path).toBeGreaterThan(150);
      expect(all.maxLum - all.minLum, path).toBeGreaterThan(80);
      if (preset === 'orbit') {
        // The planet fills the centre: brighter on average than the surrounding sky (mean, not
        // max: a single bright star in the sky region saturates the corner's maximum).
        const W = img.width;
        const H = img.height;
        const centre = regionStats(img, Math.floor(W * 0.42), Math.floor(H * 0.4), Math.floor(W * 0.58), Math.floor(H * 0.6));
        const corner = regionStats(img, 0, Math.floor(H * 0.3), Math.floor(W * 0.15), Math.floor(H * 0.5));
        expect(centre.meanLum).toBeGreaterThan(corner.meanLum);
        expect(s.world!.highLod).toBe(true);
      }
    }
    // Back to the first-person view.
    expect(await hook(page, 'frameCamera', null)).toBe(true);
    await page.waitForTimeout(200);
    const s = await snap(page);
    expect(s.player!.camera.overridden).toBe(false);
    expect(s.player!.viewmodel.visible).toBe(true);
    expect(s.runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });

  test('same seed regenerates the same world after returning to the menu', async () => {
    await releaseCapture(page);
    await waitForOverlay(page, 'pause');
    await page.getByRole('button', { name: 'MAIN MENU' }).click();
    await page.getByRole('button', { name: 'CONFIRM' }).click();
    await waitForPhase(page, 'title');
    await startRun(page, { seed: 'SAFEHAVEN' });
    const b = (await snap(page)).world!;
    // Everything but the measured generation time must match exactly.
    expect({ ...b, generationMs: 0 }).toEqual({ ...first, generationMs: 0 });
    expect(watch.problems).toEqual([]);
  });
});
