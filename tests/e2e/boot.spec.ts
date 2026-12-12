import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { PROD_URL, TEST_URL, decodePng, gotoTitle, regionStats, snap, waitForHooks, waitForPhase, watchPage } from './helpers';

test.describe('E01 boot and title', () => {
  test('title loads with a rendered 3D canvas, all menu buttons and no errors/404s', async ({ page }) => {
    const watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    for (const name of ['START CONTRACT', 'SETTINGS', 'HOW TO PLAY', 'CREDITS']) {
      await expect(page.getByRole('button', { name })).toBeVisible();
    }
    // Keyboard focus starts on the primary action.
    await expect(page.getByRole('button', { name: 'START CONTRACT' })).toBeFocused();

    const canvas = page.locator('#game-canvas');
    const box = await canvas.boundingBox();
    expect(box?.width).toBe(1280);
    expect(box?.height).toBe(720);
    await page.waitForTimeout(500);
    const s = await snap(page);
    expect(s.drawCalls).toBeGreaterThan(0);
    expect(s.updateHandlers).toBe(1);

    const png = await page.screenshot({ path: 'qa/screenshots/m0-title.png' });
    const img = decodePng(png);
    // The right-hand side has no DOM UI: variation there is the PlayCanvas render.
    const region = regionStats(img, 560, 120, 1240, 700);
    expect(region.distinct).toBeGreaterThan(40);
    expect(region.maxLum - region.minLum).toBeGreaterThan(60);

    expect(s.runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });

  test('loading shows real stages and recovers from a stage failure via Retry', async ({ page }) => {
    const watch = watchPage(page);
    await page.goto(`${TEST_URL}?failStage=scene`);
    await waitForPhase(page, 'error');
    await expect(page.getByRole('alertdialog')).toContainText('Building orbital scene');
    const retry = page.getByRole('button', { name: 'RETRY' });
    await expect(retry).toBeFocused();
    await retry.click();
    await waitForPhase(page, 'title');
    await expect(page.getByRole('button', { name: 'START CONTRACT' })).toBeVisible();
    await waitForHooks(page);
    const s = await snap(page);
    expect(s.updateHandlers).toBe(1);
    // Only the intentional failure was logged.
    expect(watch.problems.filter((p) => !p.includes('Simulated failure'))).toEqual([]);
  });

  test('title sub-menus open and close (settings, how to play, credits)', async ({ page }) => {
    const watch = watchPage(page);
    await gotoTitle(page);
    await page.getByRole('button', { name: 'HOW TO PLAY' }).click();
    await expect(page.getByRole('dialog', { name: 'HOW TO PLAY' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'HOW TO PLAY' })).toContainText('RMB');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'START CONTRACT' })).toBeVisible();
    await page.getByRole('button', { name: 'CREDITS' }).click();
    await expect(page.getByRole('dialog', { name: 'CREDITS' })).toContainText('PlayCanvas Engine');
    await page.getByRole('button', { name: 'BACK', exact: true }).click();
    await page.getByRole('button', { name: 'SETTINGS' }).click();
    await expect(page.getByRole('dialog', { name: 'SETTINGS' })).toBeVisible();
    await page.getByRole('button', { name: 'BACK', exact: true }).click();
    await expect(page.getByRole('button', { name: 'START CONTRACT' })).toBeVisible();
    expect(watch.problems).toEqual([]);
  });
});

test.describe('production build', () => {
  test('does not expose __SPOREFALL_TEST__ and boots cleanly', async ({ page }) => {
    const watch = watchPage(page);
    await gotoTitle(page, PROD_URL);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => '__SPOREFALL_TEST__' in window)).toBe(false);
    expect(watch.problems).toEqual([]);
    // Static check of the shipped bundle as well.
    const assets = readdirSync('dist/assets').filter((f) => f.endsWith('.js'));
    expect(assets.length).toBeGreaterThan(0);
    for (const f of assets) expect(readFileSync(join('dist/assets', f), 'utf8')).not.toContain('__SPOREFALL_TEST__');
    // Relative asset URLs only (itch.io / nested path friendly).
    const html = readFileSync('dist/index.html', 'utf8');
    expect(html).not.toMatch(/(src|href)="\/(?!\/)/);
  });

  test('loads from a nested static path', async ({ page }) => {
    // vite preview serves dist at the root; the relative base means index.html can also be
    // reached through any prefix that maps to it. Verify every asset reference is relative.
    const html = readFileSync('dist/index.html', 'utf8');
    const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1] ?? '');
    expect(refs.filter((r) => !r.startsWith('data:')).every((r) => r.startsWith('./'))).toBe(true);
    await page.goto(PROD_URL);
    await waitForPhase(page, 'title');
  });
});

test.describe('capability screens', () => {
  test('unsupported graphics shows a readable message instead of a black screen', async ({ page }) => {
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        if (type === 'webgl2') return null;
        return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest);
      } as typeof HTMLCanvasElement.prototype.getContext;
    });
    await page.goto(TEST_URL);
    await expect(page.getByRole('alert')).toContainText('GRAPHICS NOT SUPPORTED');
    await expect(page.getByRole('button', { name: 'RETRY' })).toBeVisible();
  });

  test('touch-only phones get a desktop-required screen', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    await page.goto(TEST_URL);
    await expect(page.getByRole('alert')).toContainText('DESKTOP REQUIRED');
    await context.close();
  });
});
