import { expect, test } from '@playwright/test';
import { dist3, ensureCaptured, gotoTitle, releaseCapture, snap, waitForBelt, startRun, viewDistance, waitForHooks, waitForOverlay, waitForPhase, watchPage } from './helpers';

test.describe('E02 start contract', () => {
  test('difficulty + seed → briefing → skip → playing; look and move respond', async ({ page }) => {
    const watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    // Park the cursor BEFORE capture: under a real pointer lock (Windows, GPU_QA §2.2) a mouse jump
    // after locking turns into a large real movementX that outweighs the scripted turn below.
    await page.mouse.move(700, 380);
    const mode = await startRun(page, { difficulty: 'hard', seed: 'glass reef' });
    test.info().annotations.push({ type: 'capture', description: mode });
    console.log(`[e2e] pointer capture mode: ${mode}`);
    await expect(page.locator('.hud-objective')).toHaveText('RECOVER 3 CORES • 0/3');
    await expect(page.locator('.hud-objective-detail')).toContainText('NEAREST HEART');
    await expect(page.locator('.hud-seed')).toContainText('SEED GLASS REEF · EXTINCTION');

    const before = await snap(page);
    expect(before.phase).toBe('playing');
    expect(before.simulating).toBe(true);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(500);
    await page.keyboard.up('KeyW');
    await page.evaluate(() => (window as unknown as { __SPOREFALL_TEST__: { mouseMove(x: number, y: number): void } }).__SPOREFALL_TEST__.mouseMove(150, 0));
    await page.waitForTimeout(200);
    const after = await snap(page);
    expect(after.activeSeconds).toBeGreaterThan(before.activeSeconds);
    // Walked forward along the initial heading on the real planet, staying on the ground.
    const b = before.view!;
    const a = after.view!;
    const moved = [after.player!.position[0] - before.player!.position[0], after.player!.position[1] - before.player!.position[1], after.player!.position[2] - before.player!.position[2]] as const;
    expect(viewDistance(a, b)).toBeGreaterThan(1);
    expect(moved[0] * b.heading[0] + moved[1] * b.heading[1] + moved[2] * b.heading[2]).toBeGreaterThan(1);
    expect(after.player!.grounded).toBe(true);
    expect(a.yaw).toBeLessThan(b.yaw); // turned right
    await page.keyboard.press('F3');
    await expect(page.locator('#diagnostics')).toContainText('draw calls');
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'qa/screenshots/m1-ingame-diagnostics.png' });
    await page.keyboard.press('F3');
    await expect(page.locator('#diagnostics')).toBeHidden();
    expect((await snap(page)).runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });

  test('keyboard-only start: Enter through menus and briefing', async ({ page }) => {
    await gotoTitle(page);
    await waitForHooks(page);
    await expect(page.getByRole('button', { name: 'START CONTRACT' })).toBeFocused();
    await page.keyboard.press('Enter');
    await waitForOverlay(page, 'newRun');
    await expect(page.getByRole('button', { name: 'START', exact: true })).toBeFocused();
    await expect(page.locator('input[name="difficulty"][value="normal"]')).toBeChecked();
    await page.keyboard.press('Enter');
    await waitForPhase(page, 'briefing');
    await page.keyboard.press('Enter');
    await waitForPhase(page, 'playing');
    // Either the keydown gesture captured the mouse, or the deploy prompt asks for a click.
    const s = await snap(page);
    if (!s.captured) {
      await waitForOverlay(page, 'pause');
      await expect(page.getByRole('heading', { name: 'READY TO DEPLOY' })).toBeVisible();
      await page.getByRole('button', { name: /CLICK TO DEPLOY|CLICK TO RESUME/ }).click();
      await ensureCaptured(page);
      await waitForOverlay(page, 'none');
    }
    expect((await snap(page)).phase).toBe('playing');
  });

  test('briefing auto-advances after at most 7 s', async ({ page }) => {
    await gotoTitle(page);
    await waitForHooks(page);
    await page.getByRole('button', { name: 'START CONTRACT' }).click();
    await page.getByRole('button', { name: 'START', exact: true }).click();
    await waitForPhase(page, 'briefing');
    const t0 = Date.now();
    await waitForPhase(page, 'playing', 9_000);
    expect(Date.now() - t0).toBeLessThan(8_500);
    // Without a gesture there is no capture: the deploy prompt is shown and nothing simulates.
    await waitForOverlay(page, 'pause');
    const s = await snap(page);
    expect(s.pauseReason).toBe('deploy');
    expect(s.simulating).toBe(false);
    expect(s.activeSeconds).toBe(0);
  });
});

test.describe('E10 pause semantics', () => {
  test('pointer unlock pauses, simulation and clock freeze, explicit click resumes', async ({ page }) => {
    const watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page);
    await page.waitForTimeout(300);
    await page.keyboard.down('KeyD'); // held across the pause
    await releaseCapture(page);
    await waitForOverlay(page, 'pause');
    await expect(page.getByRole('heading', { name: 'PAUSED' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'RESUME' })).toBeFocused();
    const paused = await snap(page);
    expect(paused.simulating).toBe(false);
    await page.waitForTimeout(1200);
    const later = await snap(page);
    expect(later.activeSeconds).toBe(paused.activeSeconds);
    expect(later.sessionTicks).toBe(paused.sessionTicks);
    expect(later.view).toEqual(paused.view);

    const clickedAt = Date.now();
    await page.getByRole('button', { name: 'RESUME' }).click();
    await ensureCaptured(page);
    await waitForOverlay(page, 'none');
    const resumed = await snap(page);
    const wall = (Date.now() - clickedAt) / 1000;
    // No time debt: only real time since the resume click can have been simulated (plus one
    // frame of slack) — never the 1.2 s spent paused. Bounding by measured wall time keeps
    // this robust when the browser grants pointer lock slowly.
    const advanced = resumed.activeSeconds - paused.activeSeconds;
    expect(advanced).toBeLessThanOrEqual(wall + 0.05);
    expect(advanced).toBeLessThan(1.0);
    // The key held through the pause is not still applied: any momentum from before the pause
    // decays within ~0.2 s and the player then stays put (no input drives it).
    await page.waitForTimeout(400);
    const p1 = (await snap(page)).player!;
    await page.waitForTimeout(300);
    const p2 = (await snap(page)).player!;
    expect(dist3(p1.position, p2.position)).toBeLessThan(0.005);
    expect(p2.tangentSpeed).toBeLessThan(0.01);
    await page.keyboard.up('KeyD');
    expect((await snap(page)).activeSeconds).toBeGreaterThan(resumed.activeSeconds);
    expect(watch.problems).toEqual([]);
  });

  test('window blur and hidden tab pause the game', async ({ page }) => {
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await waitForOverlay(page, 'pause');
    expect((await snap(page)).simulating).toBe(false);
    // Pausing always releases the real pointer lock so the menu is clickable.
    await expect.poll(() => page.evaluate(() => document.pointerLockElement === null)).toBe(true);
    await page.getByRole('button', { name: 'RESUME' }).click();
    await ensureCaptured(page);
    await waitForOverlay(page, 'none');
    expect((await snap(page)).simulating).toBe(true);

    // Hidden tab: emulate visibilityState = hidden.
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitForOverlay(page, 'pause');
    const hidden = await snap(page);
    expect(hidden.simulating).toBe(false);
    await page.waitForTimeout(500);
    expect((await snap(page)).activeSeconds).toBe(hidden.activeSeconds);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.getByRole('button', { name: 'RESUME' }).click();
    await ensureCaptured(page);
    await waitForOverlay(page, 'none');
    expect((await snap(page)).simulating).toBe(true);
  });

  test('pause sub-menus return to pause; restart and main menu need confirmation', async ({ page }) => {
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page);
    await releaseCapture(page);
    await waitForOverlay(page, 'pause');
    await page.getByRole('button', { name: 'SETTINGS' }).click();
    await waitForOverlay(page, 'settings');
    await page.keyboard.press('Escape');
    await waitForOverlay(page, 'pause');
    await page.getByRole('button', { name: 'HOW TO PLAY' }).click();
    await waitForOverlay(page, 'howTo');
    await page.getByRole('button', { name: 'BACK', exact: true }).click();
    await waitForOverlay(page, 'pause');

    const first = (await snap(page)).sessionId;
    await page.getByRole('button', { name: 'RESTART CONTRACT' }).click();
    await expect(page.getByRole('alertdialog')).toContainText('Restart this contract?');
    await page.getByRole('button', { name: 'CANCEL' }).click();
    expect((await snap(page)).sessionId).toBe(first);

    await page.getByRole('button', { name: 'MAIN MENU' }).click();
    await page.getByRole('button', { name: 'CONFIRM' }).click();
    await waitForPhase(page, 'title');
    const s = await snap(page);
    expect(s.sessionId).toBeNull();
    expect(s.liveSessions).toBe(0);
    expect(s.captured).toBe(false);
  });
});

test.describe('E12 repeated restarts', () => {
  test('restart 10× and menu cycles without listener/entity/loop/audio/heap growth', async ({ page }) => {
    // 13 runs, each regenerating the seven-world belt (chunk 06) under headless SwiftShader.
    test.setTimeout(300_000);
    const cdp = await page.context().newCDPSession(page);
    const heapMb = async (): Promise<number> => {
      await cdp.send('HeapProfiler.collectGarbage');
      const h = (await cdp.send('Runtime.getHeapUsage')) as { usedSize: number };
      return h.usedSize / 1048576;
    };
    const watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    const titleBaseline = await snap(page);
    await startRun(page, { seed: '12345' });
    const base = await snap(page);
    expect(base.liveSessions).toBe(1);
    expect(base.updateHandlers).toBe(1);
    const heap0 = await heapMb();
    const heaps: number[] = [];

    for (let i = 0; i < 10; i++) {
      await releaseCapture(page);
      await waitForOverlay(page, 'pause');
      await page.getByRole('button', { name: 'RESTART CONTRACT' }).click();
      await page.getByRole('button', { name: 'CONFIRM' }).click();
      await waitForPhase(page, 'playing');
      await ensureCaptured(page);
      await waitForOverlay(page, 'none');
      await waitForBelt(page);
      await page.waitForTimeout(150);
      const s = await snap(page);
      expect(s.sessionId).toBe((base.sessionId ?? 0) + i + 1);
      expect(s.liveSessions).toBe(1);
      expect(s.entities).toBe(base.entities);
      expect(s.domListeners).toBe(base.domListeners);
      expect(s.busListeners).toBe(base.busListeners);
      expect(s.liveScopes).toBe(base.liveScopes);
      expect(s.liveTimers).toBe(base.liveTimers);
      expect(s.updateHandlers).toBe(1);
      expect(s.activeSeconds).toBeLessThan(2); // fresh clock
      // Audio (E12 ghost sounds): one context ever, no looping voices carried over.
      expect(s.audio.contextsCreated).toBe(1);
      expect(s.audio.loops).toBeLessThanOrEqual(base.audio.loops);
      expect(s.audio.voices).toBeLessThanOrEqual(Math.max(8, base.audio.voices));
      heaps.push(await heapMb());
    }
    // Retained JS heap after GC stays flat across restarts (pools are reused, sessions released).
    console.log(`[e2e] heap after GC: first run ${heap0.toFixed(1)} MB, restarts ${heaps.map((h) => h.toFixed(1)).join(' / ')} MB`);
    expect(heaps[heaps.length - 1]! - heaps[1]!).toBeLessThan(12);
    expect(Math.max(...heaps)).toBeLessThan(heap0 + 40);

    // Main menu → new contract cycles.
    for (let i = 0; i < 3; i++) {
      await releaseCapture(page);
      await waitForOverlay(page, 'pause');
      await page.getByRole('button', { name: 'MAIN MENU' }).click();
      await page.getByRole('button', { name: 'CONFIRM' }).click();
      await waitForPhase(page, 'title');
      const t = await snap(page);
      expect(t.entities).toBe(titleBaseline.entities);
      expect(t.domListeners).toBe(titleBaseline.domListeners);
      expect(t.liveScopes).toBe(titleBaseline.liveScopes);
      expect(t.liveSessions).toBe(0);
      await startRun(page);
      const s = await snap(page);
      expect(s.entities).toBe(base.entities);
      expect(s.domListeners).toBe(base.domListeners);
    }
    const end = await snap(page);
    expect(end.sessionsCreated - end.sessionsDisposed).toBe(1);
    expect(end.runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });
});

/**
 * E11 settings. Chunk 18: the old single test (two boots + a full belt generation) took ~66 s on
 * SwiftShader against the 60 s default budget and timed out late in full runs. Split in two, every
 * assertion kept: (1) the UI writes and persists the values across a reload, (2) values persisted
 * that same way apply to the camera in a run and reset live. (2) gets an explicit budget because a
 * run start alone is 20–40 s here.
 */
test.describe('E11 settings', () => {
  test('FOV, sensitivity and invert Y are stored and persist across reload', async ({ page }) => {
    await gotoTitle(page);
    await waitForHooks(page);
    await page.evaluate(() => localStorage.clear());
    await page.getByRole('button', { name: 'SETTINGS' }).click();
    await page.getByRole('tab', { name: 'DISPLAY' }).click();
    await page.locator('#set-fov').fill('80');
    await page.getByRole('tab', { name: 'CONTROLS' }).click();
    await page.locator('#set-sensitivity').fill('2');
    await page.locator('#set-invertY').check();
    await page.getByRole('tab', { name: 'DISPLAY' }).click();
    await expect(page.locator('#set-fov + .setting-value')).toHaveText('80°');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('sporefall.settings.v1') ?? '{}') as { version: number; values: { fov: number; sensitivity: number; invertY: boolean } });
    expect(stored.version).toBe(1);
    expect(stored.values).toMatchObject({ fov: 80, sensitivity: 2, invertY: true });

    await page.reload();
    await waitForPhase(page, 'title');
    await waitForHooks(page);
    await page.getByRole('button', { name: 'SETTINGS' }).click();
    await expect(page.locator('#set-fov')).toHaveValue('80');
    await page.getByRole('tab', { name: 'CONTROLS' }).click();
    await expect(page.locator('#set-invertY')).toBeChecked();
    await page.getByRole('tab', { name: 'CONTROLS' }).click();
    await expect(page.locator('#set-sensitivity')).toHaveValue('2');
  });

  test('persisted FOV, sensitivity and invert Y apply to the camera; reset defaults restores them live', async ({ page }) => {
    test.setTimeout(120_000);
    await gotoTitle(page);
    await waitForHooks(page);
    // Persist through the real settings UI (as in the test above), then reload so the run reads
    // them from storage. The suite's seeded quality (Low) is kept: the old test cleared storage,
    // so its run started on Medium — a third of its time on SwiftShader.
    await page.getByRole('button', { name: 'SETTINGS' }).click();
    await page.getByRole('tab', { name: 'DISPLAY' }).click();
    await page.locator('#set-fov').fill('80');
    await page.getByRole('tab', { name: 'CONTROLS' }).click();
    await page.locator('#set-sensitivity').fill('2');
    await page.locator('#set-invertY').check();
    await page.reload();
    await waitForPhase(page, 'title');
    await waitForHooks(page);
    await page.getByRole('button', { name: 'SETTINGS' }).click();
    await expect(page.locator('#set-fov')).toHaveValue('80');
    await page.getByRole('button', { name: 'BACK', exact: true }).click();

    await startRun(page);
    const s0 = await snap(page);
    expect(s0.view?.fov).toBe(80);
    await page.evaluate(() => (window as unknown as { __SPOREFALL_TEST__: { mouseMove(x: number, y: number): void } }).__SPOREFALL_TEST__.mouseMove(0, 50));
    await page.waitForTimeout(100);
    const s1 = await snap(page);
    // Inverted Y: moving the mouse down pitches up; sensitivity 2 doubles the rate.
    expect((s1.view?.pitch ?? 0) - (s0.view?.pitch ?? 0)).toBeCloseTo(50 * 0.0022 * 2, 3);

    // Reset defaults from the pause menu restores 65° live.
    await releaseCapture(page);
    await waitForOverlay(page, 'pause');
    await page.getByRole('button', { name: 'SETTINGS' }).click();
    await page.getByRole('button', { name: 'RESET DEFAULTS' }).click();
    await page.getByRole('tab', { name: 'DISPLAY' }).click();
    await expect(page.locator('#set-fov')).toHaveValue('65');
    expect((await snap(page)).view?.fov).toBe(65);
  });

  test('corrupt stored settings fall back to defaults without errors', async ({ page }) => {
    const watch = watchPage(page);
    await page.addInitScript(() => {
      localStorage.setItem('sporefall.settings.v1', '{"values":{"fov":9999,"sensitivity":"fast"');
      localStorage.setItem('sporefall.scores.v1', 'not json at all');
    });
    await gotoTitle(page);
    await page.getByRole('button', { name: 'SETTINGS' }).click();
    await page.getByRole('tab', { name: 'DISPLAY' }).click();
    await expect(page.locator('#set-fov')).toHaveValue('65');
    await page.getByRole('tab', { name: 'CONTROLS' }).click();
    await expect(page.locator('#set-sensitivity')).toHaveValue('1');
    expect(watch.problems).toEqual([]);
  });
});

test.describe('E15 pointer-lock denial', () => {
  test('denied lock shows "Click to resume" and never simulates without capture', async ({ page }) => {
    const watch = watchPage(page);
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.requestPointerLock = function () {
        queueMicrotask(() => document.dispatchEvent(new Event('pointerlockerror')));
        return Promise.reject(new DOMException('Pointer lock denied (test)', 'NotAllowedError'));
      } as typeof HTMLCanvasElement.prototype.requestPointerLock;
    });
    await gotoTitle(page);
    await waitForHooks(page);
    await page.getByRole('button', { name: 'START CONTRACT' }).click();
    await page.getByRole('button', { name: 'START', exact: true }).click();
    await page.getByRole('button', { name: /SKIP/ }).click();
    await waitForPhase(page, 'playing');
    await waitForOverlay(page, 'pause');
    await expect(page.getByRole('button', { name: 'CLICK TO RESUME' })).toBeVisible();
    await expect(page.locator('.pause-note')).toContainText('did not grant mouse capture');
    const s = await snap(page);
    expect(s.lockDenied).toBe(true);
    expect(s.simulating).toBe(false);
    // Clicking again retries (still denied here) and the UI stays usable.
    await page.getByRole('button', { name: 'CLICK TO RESUME' }).click();
    await expect(page.getByRole('button', { name: 'CLICK TO RESUME' })).toBeVisible();
    await page.getByRole('button', { name: 'MAIN MENU' }).click();
    await page.getByRole('button', { name: 'CONFIRM' }).click();
    await waitForPhase(page, 'title');
    // Rejected lock promises are handled, so no unhandled rejections or console errors.
    expect((await snap(page)).runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });
});
