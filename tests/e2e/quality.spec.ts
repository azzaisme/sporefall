import { expect, test, type Page } from '@playwright/test';
import { gotoTitle, snap, startRun, waitForHooks, watchPage } from './helpers';

/**
 * Render-quality smoke (chunk 14a). The rest of the test-build suite runs on quality LOW (see
 * playwright.config.ts) to keep SwiftShader time down; this spec proves the shipping default
 * (Medium: bloom, two shadow cascades) and High (bloom + SSAO) still start a run, render the
 * first view with their post chain active, and stay within the §14.6 draw-call aim (Medium
 * < 250 in the busy Safehaven first view; High is opt-in and reported — its SSAO depth prepass
 * redraws every opaque mesh once, see IMPLEMENTATION_STATUS §29).
 */

type Render = { quality: string; post: boolean; postFailure: string | null; cascades: number; drawCalls: number; fxBudget: number };

async function firstView(page: Page, quality: 'medium' | 'high' | 'ultra'): Promise<Render> {
  await page.addInitScript((q) => localStorage.setItem('sporefall.settings.v1', JSON.stringify({ version: 1, values: { quality: q } })), quality);
  await gotoTitle(page);
  await waitForHooks(page);
  await startRun(page);
  await page.waitForTimeout(1200);
  const samples: number[] = [];
  let r: Render | null = null;
  for (let i = 0; i < 5; i++) {
    r = ((await snap(page)) as unknown as { render: Render }).render;
    samples.push(r.drawCalls);
    await page.waitForTimeout(150);
  }
  const max = Math.max(...samples);
  console.log(`[quality] ${quality}: draw calls ${samples.join('/')} (max ${max}), post ${r!.post}, cascades ${r!.cascades}`);
  return { ...r!, drawCalls: max };
}

test.describe('render quality presets', () => {
  test('Medium (default preset): bloom on, first view under the draw-call aim', async ({ page }) => {
    const watch = watchPage(page);
    const r = await firstView(page, 'medium');
    expect(r.quality).toBe('medium');
    expect(r.postFailure).toBeNull();
    expect(r.post).toBe(true);
    expect(r.cascades).toBe(2);
    expect(r.fxBudget).toBe(1);
    expect(r.drawCalls).toBeGreaterThan(50);
    expect(r.drawCalls).toBeLessThan(250);
    expect(watch.problems).toEqual([]);
  });

  test('High: bloom + SSAO on, run starts and renders', async ({ page }) => {
    // Chunk 18: 41.7 s in a clean SwiftShader run against the 60 s default (a boot + belt generation
    // + the scenario); under background load it crossed 60 s. Legitimately long: explicit budget.
    test.setTimeout(120_000);
    const watch = watchPage(page);
    const r = await firstView(page, 'high');
    expect(r.quality).toBe('high');
    expect(r.postFailure).toBeNull();
    expect(r.post).toBe(true);
    expect(r.drawCalls).toBeGreaterThan(50);
    expect(r.drawCalls).toBeLessThan(400);
    expect(watch.problems).toEqual([]);
  });

  test('Ultra (chunk 19, opt-in): full chain on, run starts and renders', async ({ page }) => {
    test.setTimeout(180_000);
    const watch = watchPage(page);
    const r = await firstView(page, 'ultra');
    expect(r.quality).toBe('ultra');
    expect(r.postFailure).toBeNull();
    expect(r.post).toBe(true);
    expect(r.drawCalls).toBeGreaterThan(50);
    expect(r.drawCalls).toBeLessThan(450);
    expect(watch.problems).toEqual([]);
  });

  test('Low (suite default): no post, single cascade', async ({ page }) => {
    // Explicit, so the check also holds under E2E_QUALITY=default (no seeded storage state).
    await page.addInitScript(() => localStorage.setItem('sporefall.settings.v1', JSON.stringify({ version: 1, values: { quality: 'low' } })));
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page);
    await page.waitForTimeout(800);
    const r = ((await snap(page)) as unknown as { render: Render }).render;
    console.log(`[quality] low: draw calls ${r.drawCalls}`);
    expect(r.quality).toBe('low');
    expect(r.post).toBe(false);
    expect(r.cascades).toBe(1);
    expect(r.drawCalls).toBeLessThan(250);
  });
});
