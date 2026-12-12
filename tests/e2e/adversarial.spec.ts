import { expect, test, type Page } from '@playwright/test';
import { ensureCaptured, gotoTitle, hook, releaseCapture, snap, startRun, waitForHooks, waitForOverlay, waitForPhase, watchPage, type Snapshot } from './helpers';

/**
 * Chunk 14a — §16.3 adversarial inputs that need the real browser (the gameplay-side ones run
 * headless in tests/unit/adversarial.test.ts):
 *  - toggle the map and the pause menu mid-flight, change the viewport while paused → the flight
 *    freezes and resumes, lands on the right world, the canvas follows the viewport;
 *  - hold movement + fire across death and a same-seed retry → the new run ignores the held keys;
 *  - refresh while the results screen is up → clean title, nothing left running, no errors.
 */

async function api<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => {
    const h = (window as unknown as { __SPOREFALL_TEST__: Record<string, (...x: unknown[]) => unknown> }).__SPOREFALL_TEST__;
    return h[n as string]!(...(a as unknown[]));
  }, [name, args] as const) as Promise<T>;
}

async function until(page: Page, pred: (s: Snapshot) => boolean, timeout: number, what: string): Promise<Snapshot> {
  const t0 = Date.now();
  for (;;) {
    const s = await snap(page);
    if (pred(s)) return s;
    if (Date.now() - t0 > timeout) throw new Error(`${what} not reached (phase ${s.phase}, overlay ${s.overlay})`);
    await page.waitForTimeout(50);
  }
}

test.describe('§16.3 adversarial (browser)', () => {
  test('map + pause mid-flight, viewport changes while paused: flight freezes, resumes and lands', async ({ page }) => {
    test.setTimeout(120_000);
    const watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page, { seed: '4242' });
    await api(page, 'setAmbientSpawning', false);
    const pad = await api<{ to: string } | null>(page, 'approachPad', null, 1.0);
    expect(pad).not.toBeNull();
    const to = pad!.to;
    await page.waitForTimeout(300);
    await page.keyboard.press('KeyE');
    const flying = await until(page, (s) => s.travel?.flying === true, 5_000, 'flight');
    expect(flying.travel!.flightTo).toBe(to);
    // Map (Tab) mid-flight: the run (and the flight) freeze.
    await page.waitForTimeout(250);
    await page.keyboard.press('Tab');
    await waitForOverlay(page, 'map');
    const inMap = await snap(page);
    expect(inMap.simulating).toBe(false);
    await page.waitForTimeout(700);
    expect((await snap(page)).travel!.progress).toBe(inMap.travel!.progress);
    await page.keyboard.press('Tab');
    await ensureCaptured(page);
    await waitForOverlay(page, 'none');
    // Pause (lock lost) mid-flight, resize twice while paused.
    await releaseCapture(page);
    await waitForOverlay(page, 'pause');
    const paused = await snap(page);
    expect(paused.travel!.flying).toBe(true);
    for (const vp of [{ width: 1024, height: 640 }, { width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(250);
      const css = await page.evaluate(() => {
        const c = document.getElementById('game-canvas') as HTMLCanvasElement;
        const r = c.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height), bw: c.width, bh: c.height };
      });
      expect(css.w).toBe(vp.width);
      expect(css.h).toBe(vp.height);
      expect(css.bw).toBeGreaterThan(0);
      expect(css.bh).toBeGreaterThan(0);
      // Drawing buffer keeps the viewport's aspect (render scale may shrink it).
      expect(Math.abs(css.bw / css.bh - vp.width / vp.height)).toBeLessThan(0.02);
      await expect(page.getByRole('button', { name: 'RESUME' })).toBeVisible();
      expect((await snap(page)).travel!.progress).toBe(paused.travel!.progress);
    }
    await page.getByRole('button', { name: 'RESUME' }).click();
    await ensureCaptured(page);
    await waitForOverlay(page, 'none');
    const landed = await until(page, (s) => (s.travel?.landings ?? 0) >= 1, 25_000, 'landing');
    expect(landed.travel!.activeWorldId).toBe(to);
    expect(landed.travel!.flights).toBe(1);
    expect(landed.travel!.lastFlight!.fallback).toBe(false);
    expect(landed.runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });

  test('keys held across death and a same-seed retry do nothing in the new run; refresh on results is clean', async ({ page }) => {
    test.setTimeout(120_000);
    const watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page, { seed: '777' });
    await api(page, 'setAmbientSpawning', false);
    // Hold W, Shift and fire (real keyboard / mouse), then die with them held.
    await page.keyboard.down('KeyW');
    await page.keyboard.down('ShiftLeft');
    await page.mouse.down({ button: 'left' });
    await page.waitForTimeout(400);
    await hook(page, 'damagePlayer', 9999);
    await waitForPhase(page, 'defeat', 20_000);
    const dead = await snap(page);
    expect(dead.player!.dead).toBe(true);
    const shots = dead.gameplay!.weapon.shotsFired;
    await page.waitForTimeout(500);
    expect((await snap(page)).gameplay!.weapon.shotsFired).toBe(shots);
    // Retry with everything still physically held.
    await page.getByRole('button', { name: 'RETRY SAME SEED' }).click();
    await waitForPhase(page, 'playing', 10_000);
    await ensureCaptured(page);
    await waitForOverlay(page, 'none');
    const fresh = await until(page, (s) => s.belt?.ready === true && s.simulating, 30_000, 'retry simulating');
    await page.waitForTimeout(800);
    const later = await snap(page);
    // The held keys / button from the previous run are not applied: no walking, no shots.
    expect(later.player!.tangentSpeed).toBeLessThan(0.05);
    expect(Math.hypot(...later.player!.position.map((v, i) => v - fresh.player!.position[i]!) as [number, number, number])).toBeLessThan(0.05);
    expect(later.gameplay!.weapon.shotsFired).toBe(0);
    await page.mouse.up({ button: 'left' });
    await page.keyboard.up('ShiftLeft');
    await page.keyboard.up('KeyW');
    // A fresh press after the release works again (input not stuck).
    await page.keyboard.down('KeyW');
    await until(page, (s) => (s.player?.tangentSpeed ?? 0) > 1, 5_000, 'walking after re-press');
    await page.keyboard.up('KeyW');
    // Die again → results, then refresh while the results are up.
    await hook(page, 'damagePlayer', 9999);
    await waitForPhase(page, 'defeat', 20_000);
    await expect(page.getByRole('heading', { name: 'CONTRACT FAILED' })).toBeVisible();
    await page.reload();
    await waitForPhase(page, 'title');
    await waitForHooks(page);
    const t = await snap(page);
    expect(t.liveSessions).toBe(0);
    expect(t.overlay).toBe('none');
    expect(t.runtimeErrors).toEqual([]);
    // The game still starts normally after the refresh.
    await startRun(page, { seed: '777' });
    expect((await snap(page)).player!.dead).toBe(false);
    expect(watch.problems).toEqual([]);
  });
});
