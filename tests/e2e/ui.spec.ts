import { expect, test, type Page } from '@playwright/test';
import { ensureCaptured, gotoTitle, pollSim, releaseCapture, snap, startRun, waitForHooks, waitForOverlay, waitForPhase, watchPage, type Snapshot } from './helpers';

/**
 * Chunk 13 (M6 UI) in a real browser against the built test bundle:
 *  E13  automated HUD overlap check — bounding boxes of every HUD text block (corner columns,
 *       status, notifications, target bar, prompt, hint, reminder) never intersect and stay inside
 *       the viewport — across representative states (onboarding, mining, elite combat, low HP,
 *       upgrade prompt, post-harvest notifications, flight, extraction countdown) at 1280×720,
 *       1920×1080 and a small desktop (1024×640), resizing live; results panel padding; menus
 *       fully on screen at the small size.
 *  E11  every setting applies live, persists across reload and resets: volume + mute (bus gains),
 *       sensitivity / invert, FOV, quality, render scale, damage numbers, reduced motion, high
 *       contrast (HUD + 3D telegraphs), hints, system messages, sprint mode, key bindings (real
 *       keys through the remapped binding; hints and How to Play follow).
 *  E10  menus: rebinding inside pause → settings never reaches the game, no shots in menus,
 *       keyboard tabs/arrows, resume without a time jump.
 *  E15  storage unavailable → visible warning, settings still apply for the session, run starts.
 * Runs on quality Low to keep the suite lean. Screenshots → qa/screenshots/m6-ui-*, m6-hud-*.
 */
const SHOTS = 'qa/screenshots';
const VIEWPORTS = [
  { w: 1280, h: 720, tag: '720' },
  { w: 1920, h: 1080, tag: '1080' },
  { w: 1024, h: 640, tag: 'small' },
] as const;

interface UiX {
  hudNotices: { kind: string; title: string; text: string }[];
  tutorial: { hint: string; reminder: string };
  bindings: Record<string, string>;
  flags: Record<string, boolean | number | string>;
  contract: { objective: string; detail: string; story: string; status: string; statusSub: string };
  hostility: { band: string; tier: string; banner: string | null; target: string; targetSub: string };
  travelPrompt: string;
}
type X = Snapshot & {
  storageAvailable: boolean;
  ui: Snapshot['ui'] & UiX;
  contract: { harvested: number; hearts: { worldId: string; harvested: boolean }[]; extraction: { status: string; worldId: string | null }; prompt: { kind: string } | null };
  render: { quality: string; pixelRatio: number; telegraphContrast: string };
  audio: Snapshot['audio'] & { bus: { master: number; music: number; sfx: number } | null };
};

async function x(page: Page): Promise<X> {
  return (await snap(page)) as X;
}

async function api<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => {
    const h = (window as unknown as { __SPOREFALL_TEST__: Record<string, (...v: unknown[]) => unknown> }).__SPOREFALL_TEST__;
    return h[n as string]!(...(a as unknown[]));
  }, [name, args] as const) as Promise<T>;
}

async function until(page: Page, pred: (s: X) => boolean, timeout: number, what: string): Promise<X> {
  const t0 = Date.now();
  for (;;) {
    const s = await x(page);
    if (pred(s)) return s;
    if (Date.now() - t0 > timeout) throw new Error(`${what} not reached: ${JSON.stringify({ phase: s.phase, overlay: s.overlay, notices: s.ui?.hudNotices, prompt: s.ui?.travelPrompt, tut: s.ui?.tutorial })}`);
    await page.waitForTimeout(60);
  }
}

/** HUD text blocks checked for overlap (world-space markers / damage numbers are excluded). */
const HUD_BLOCKS = [
  '.hud-world', '.hud-clock', '.hud-alarm', '.hud-objective-block', '.hud-tier', '.hud-seed',
  '.contract-status', '.notice', '.target-bar', '.travel-prompt', '.hud-hint', '.tutorial-reminder',
  '.hud-vitals', '.hud-dash', '.hud-weapon-block', '.belt-charting',
  // Chunk 16b blocks: wordmark, resources panel, weapon slot cards, belt-map key chip.
  '.hud-brand', '.hud-resources', '.hud-slots', '.hud-keychip',
];

/** Visible HUD blocks, pairwise intersections (> 1 px) and anything outside the viewport. */
async function overlapReport(page: Page): Promise<{ blocks: string[]; problems: string[] }> {
  return page.evaluate((selectors) => {
    const W = window.innerWidth, H = window.innerHeight;
    const items: { name: string; el: Element; r: DOMRect }[] = [];
    for (const sel of selectors) {
      document.querySelectorAll(sel).forEach((el, i) => {
        if (!(el instanceof HTMLElement)) return;
        if (el.closest('[hidden]') || getComputedStyle(el).visibility === 'hidden' || Number(getComputedStyle(el).opacity) === 0) return;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return;
        items.push({ name: `${sel}${i ? `#${i}` : ''} "${(el.textContent ?? '').trim().slice(0, 40)}"`, el, r });
      });
    }
    const problems: string[] = [];
    for (const a of items) {
      if (a.r.left < -1 || a.r.top < -1 || a.r.right > W + 1 || a.r.bottom > H + 1) problems.push(`clipped ${a.name} [${a.r.left.toFixed(0)},${a.r.top.toFixed(0)} ${a.r.right.toFixed(0)}×${a.r.bottom.toFixed(0)}] in ${W}×${H}`);
    }
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i]!, b = items[j]!;
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (ox > 1 && oy > 1) problems.push(`overlap ${a.name} × ${b.name} (${ox.toFixed(0)}×${oy.toFixed(0)} px)`);
      }
    }
    return { blocks: items.map((i) => i.name), problems };
  }, HUD_BLOCKS);
}

/** Run the overlap check at every viewport (live resize), optionally screenshotting each. */
async function checkAllViewports(page: Page, state: string, shots: Partial<Record<(typeof VIEWPORTS)[number]['tag'], string>> = {}, expectBlocks: string[] = []): Promise<void> {
  for (const v of VIEWPORTS) {
    await page.setViewportSize({ width: v.w, height: v.h });
    await page.waitForTimeout(260); // HUD text refreshes at 10 Hz
    const rep = await overlapReport(page);
    console.log(`[ui] ${state} @${v.w}×${v.h}: ${rep.blocks.length} blocks`);
    expect(rep.problems, `${state} @${v.w}×${v.h}\n${rep.blocks.join('\n')}`).toEqual([]);
    for (const b of expectBlocks) expect(rep.blocks.some((n) => n.startsWith(b)), `${state}: ${b} visible @${v.w}×${v.h}`).toBe(true);
    const shot = shots[v.tag];
    if (shot) await page.screenshot({ path: `${SHOTS}/${shot}` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
}

/** Quality Low + no stored tutorial progress for every page load of these tests. */
async function lowQuality(page: Page): Promise<void> {
  await page.addInitScript(() => {
    try {
      if (!localStorage.getItem('sporefall.settings.v1')) localStorage.setItem('sporefall.settings.v1', JSON.stringify({ version: 1, values: { quality: 'low' } }));
    } catch { /* storage-failure test */ }
  });
}

test.describe('E13 HUD layout: no overlapping text across states and viewports', () => {
  test('onboarding → mining → elite combat → low HP → terminal → harvest notices → flight → extraction → results', async ({ page }) => {
    test.setTimeout(240_000);
    const watch = watchPage(page);
    await lowQuality(page);
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page, { difficulty: 'easy', seed: 'HUD-13' });
    await api(page, 'setAmbientSpawning', false);
    await api(page, 'setInvulnerable', true);

    // Onboarding: the move/look hint (real first-minute beat) on a fresh profile.
    await until(page, (s) => s.ui.tutorial.hint.includes('MOVE'), 10_000, 'move hint');
    await expect(page.locator('.hud-hint')).toHaveText('WASD — MOVE · MOUSE — LOOK · SPACE — JUMP');
    await checkAllViewports(page, 'onboarding', { '720': 'm6-hud-onboarding-720.png', '1080': 'm6-hud-onboarding-1080.png', small: 'm6-hud-onboarding-small.png' }, ['.hud-hint', '.hud-objective-block', '.hud-tier']);
    // The movement hint collapses to the small reminder after 8 s without movement + look.
    await until(page, (s) => s.ui.tutorial.reminder.includes('MOVE'), 20_000, 'reminder');
    await checkAllViewports(page, 'reminder', {}, ['.tutorial-reminder']);
    // Real movement + look dismiss it.
    await page.keyboard.down('KeyW');
    for (let i = 0; i < 6; i++) {
      await api(page, 'mouseMove', 25, 0);
      await page.waitForTimeout(120);
    }
    await page.keyboard.up('KeyW');
    await until(page, (s) => s.ui.tutorial.reminder === '' && s.ui.tutorial.hint === '', 8_000, 'move learned');

    // Mining target: deposit target bar + HOLD RMB — EXTRACT.
    await api(page, 'approachDeposit', null, 4);
    await until(page, (s) => s.ui.tutorial.hint === 'HOLD RMB — EXTRACT', 5_000, 'extract hint');
    await checkAllViewports(page, 'mining', {}, ['.target-bar', '.hud-hint']);

    // Elite combat: long name + ELITE tag + armour sub-line, never wrapping into the bar.
    await api(page, 'freezeEnemies', true);
    // Off the deposit axis; if a prop or the horizon blocks the aim, try another spot.
    let nk = '';
    for (const lateral of [7, -7, 4, -4, 0]) {
      nk = await api<string>(page, 'spawnEnemy', 'nodekeeper', 8, { emerge: false, aggro: false, lateral });
      await page.waitForTimeout(200);
      await api(page, 'aimAtEnemy', nk, false);
      try {
        await until(page, (s) => s.ui.hostility.target === 'NODEKEEPER', 2_500, 'nodekeeper target');
        break;
      } catch {
        await api(page, 'damageEnemy', nk, 9999);
        await page.waitForTimeout(300);
      }
    }
    await until(page, (s) => s.ui.hostility.target === 'NODEKEEPER', 3_000, 'nodekeeper target');
    await expect(page.locator('.target-bar .target-tag')).toBeVisible();
    const tb = await page.locator('.target-bar').evaluate((el) => {
      const head = el.querySelector('.target-head')!.getBoundingClientRect();
      const track = el.querySelector('.target-track')!.getBoundingClientRect();
      const sub = el.querySelector('.target-sub')!.getBoundingClientRect();
      const line = parseFloat(getComputedStyle(el.querySelector('.target-head')!).lineHeight) || 16;
      return { headH: head.height, line, headBottom: head.bottom, trackTop: track.top, trackBottom: track.bottom, subTop: sub.top };
    });
    expect(tb.headH).toBeLessThan(tb.line * 1.5); // one line
    expect(tb.headBottom).toBeLessThanOrEqual(tb.trackTop + 0.5);
    expect(tb.trackBottom).toBeLessThanOrEqual(tb.subTop + 0.5);
    await checkAllViewports(page, 'elite target', { '720': 'm6-fix-target-bar-720.png', small: 'm6-fix-target-bar-small.png' }, ['.target-bar']);
    // Bulwark where the Nodekeeper stood (the view already points away from the deposit).
    await api(page, 'damageEnemy', nk, 9999);
    await page.waitForTimeout(400);
    const bw = await api<string>(page, 'spawnEnemy', 'bulwark', 7, { emerge: false, aggro: false });
    await page.waitForTimeout(150);
    await api(page, 'aimAtEnemy', bw, false);
    await until(page, (s) => s.ui.hostility.target === 'BULWARK' && s.ui.hostility.targetSub.includes('FRONT SHELL'), 5_000, 'bulwark sub-line');
    await checkAllViewports(page, 'bulwark target', {}, ['.target-bar']);
    await api(page, 'damageEnemy', bw, 9999);

    // Low HP: tags + red health; nothing overlaps the vitals block.
    await api(page, 'setInvulnerable', false);
    await api(page, 'damagePlayer', 130);
    await api(page, 'setInvulnerable', true);
    await until(page, (s) => (s.player?.health ?? 100) / (s.player?.maxHealth ?? 100) < 0.3, 5_000, 'low hp');
    await expect(page.locator('.hud-health')).toHaveClass(/low/);
    await expect(page.locator('.hud-health .hud-meter-tag')).toHaveText('LOW');
    await checkAllViewports(page, 'low HP', { '720': 'm6-hud-lowhp-720.png' });

    // Upgrade beat: enough currency → tutorial note + marker; at the station → terminal prompt.
    await api(page, 'grantCurrency', 120);
    await until(page, (s) => s.ui.hudNotices.some((n) => n.text.includes('UPGRADE AVAILABLE')), 6_000, 'upgrade note');
    await until(page, (s) => s.ui.markers.some((m) => m.label === 'UPGRADE AVAILABLE'), 4_000, 'terminal marker');
    await checkAllViewports(page, 'upgrade note', {}, ['.notice']);
    await api(page, 'approachTerminal', 1.6);
    await until(page, (s) => s.ui.travelPrompt.startsWith('E — UPGRADE TERMINAL'), 6_000, 'terminal prompt');
    await checkAllViewports(page, 'terminal prompt', { '720': 'm6-hud-terminal-720.png' }, ['.travel-prompt']);

    // Harvest a heart (real harvest path): story line + global-response banner share the queue.
    const st = await x(page);
    const hearts = st.contract.hearts.map((h) => h.worldId);
    await api(page, 'contractHarvest', hearts[0]);
    const both = await until(page, (s) => s.ui.hudNotices.some((n) => n.kind === 'story') && s.ui.hudNotices.some((n) => n.kind === 'tier') && s.ui.contract.objective === 'FUNGAL HEARTS • 1/3', 6_000, 'story + tier + objective');
    expect(both.ui.hudNotices.length).toBeLessThanOrEqual(2);
    expect(both.ui.contract.objective).toBe('FUNGAL HEARTS • 1/3');
    await checkAllViewports(page, 'harvest notices', { '720': 'm6-fix-notices-720.png', '1080': 'm6-fix-notices-1080.png', small: 'm6-fix-notices-small.png' }, ['.notice', '.hud-objective-block', '.hud-tier']);

    // Flight: launch from a pad with the real E key → steering prompt mid-flight.
    await api(page, 'approachPad', null, 1.0);
    await until(page, (s) => s.ui.travelPrompt.startsWith('E — JUMP TO'), 6_000, 'pad prompt');
    await checkAllViewports(page, 'pad prompt', { '720': 'm6-hud-pad-720.png' }, ['.travel-prompt']);
    await page.keyboard.press('KeyE');
    await until(page, (s) => !!s.travel?.flying && s.ui.travelPrompt.includes('STEER'), 8_000, 'flight steer prompt');
    await checkAllViewports(page, 'flight', { '720': 'm6-hud-flight-720.png' }, ['.travel-prompt']);
    await until(page, (s) => !s.travel?.flying, 15_000, 'landed');

    // Extraction countdown: the remaining hearts through the real harvest path, beacon, holdout.
    await api(page, 'contractHarvest', hearts[1]);
    await api(page, 'contractHarvest', hearts[2]);
    // Chunk 18: game-clock budgets for simulated durations (helpers.pollSim).
    const ready = await pollSim(page, () => x(page), (s) => s.contract.extraction.status === 'ready', 8, 'beacon ready');
    const xid = ready.contract.extraction.worldId!;
    await api(page, 'warpTo', xid);
    await until(page, (s) => s.travel?.activeWorldId === xid, 10_000, 'arrive extraction');
    await api(page, 'approachExtraction', 'beacon', 0.5);
    await until(page, (s) => s.contract.prompt?.kind === 'beacon', 10_000, 'beacon prompt');
    await api(page, 'tapAction', 'interact');
    await pollSim(page, () => x(page), (s) => /EXTRACTION IN \d+s/.test(s.ui.contract.status), 15, 'countdown');
    await checkAllViewports(page, 'extraction countdown', { '720': 'm6-hud-extraction-720.png', '1080': 'm6-hud-extraction-1080.png', small: 'm6-hud-extraction-small.png' }, ['.contract-status']);

    // High contrast during the holdout (HUD backings + warning-yellow telegraphs).
    await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('sporefall.settings.v1') ?? '{}');
      return s;
    });
    await releaseCapture(page);
    await waitForOverlay(page, 'pause');
    await page.getByRole('button', { name: 'SETTINGS' }).click();
    await page.getByRole('tab', { name: 'ACCESSIBILITY' }).click();
    await page.locator('#set-highContrast').check();
    await page.keyboard.press('Escape');
    await waitForOverlay(page, 'pause');
    await page.getByRole('button', { name: 'RESUME' }).click();
    await ensureCaptured(page);
    await waitForOverlay(page, 'none');
    const hc = await until(page, (s) => s.render.telegraphContrast === 'threat', 4_000, 'contrast telegraphs');
    expect(hc.ui.flags.highContrast).toBe(true);
    await checkAllViewports(page, 'high contrast', { '720': 'm6-hud-high-contrast-720.png' }, ['.contract-status']);

    // Defeat → results: the panel content has inner padding (defect fix).
    await api(page, 'setInvulnerable', false);
    await api(page, 'damagePlayer', 9999);
    await waitForPhase(page, 'defeat', 10_000);
    await expect(page.getByRole('heading', { name: 'CONTRACT FAILED' })).toBeVisible();
    for (const v of VIEWPORTS) {
      await page.setViewportSize({ width: v.w, height: v.h });
      await page.waitForTimeout(200);
      const pad = await page.locator('.results-panel').evaluate((el) => {
        const r = el.getBoundingClientRect();
        const kids = [...el.querySelectorAll('h2, .results-score, .results-seed-row, .results-grid, .results-actions')].map((k) => k.getBoundingClientRect());
        return {
          left: Math.min(...kids.map((k) => k.left)) - r.left, right: r.right - Math.max(...kids.map((k) => k.right)),
          top: Math.min(...kids.map((k) => k.top)) - r.top, inView: r.left >= 0 && r.right <= window.innerWidth,
        };
      });
      expect(pad.left, `results left padding @${v.tag}`).toBeGreaterThanOrEqual(14);
      expect(pad.right, `results right padding @${v.tag}`).toBeGreaterThanOrEqual(14);
      expect(pad.top, `results top padding @${v.tag}`).toBeGreaterThanOrEqual(14);
      expect(pad.inView).toBe(true);
      if (v.tag !== 'small') await page.screenshot({ path: `${SHOTS}/m6-fix-results-${v.tag}.png` });
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    expect((await x(page)).runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });

  test('menus fit a small desktop (1024×640) and survive resizing; screenshots of every screen', async ({ page }) => {
    test.setTimeout(120_000);
    const watch = watchPage(page);
    await lowQuality(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await gotoTitle(page);
    await waitForHooks(page);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/m6-ui-title-720.png` });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/m6-ui-title-1080.png` });

    /** Every visible button/input/select of the current menu is inside the viewport (scrolling allowed only inside panels). */
    const fits = async (what: string): Promise<void> => {
      const bad = await page.evaluate(() => {
        const W = window.innerWidth, H = window.innerHeight;
        const out: string[] = [];
        document.querySelectorAll('#ui-root .menu:not([hidden]) button, #ui-root .menu:not([hidden]) input, #ui-root .menu:not([hidden]) select').forEach((el) => {
          if (!(el instanceof HTMLElement) || el.closest('[hidden]')) return;
          el.scrollIntoView({ block: 'nearest' });
          const r = el.getBoundingClientRect();
          if (r.width < 1) return;
          if (r.left < 0 || r.right > W || r.top < 0 || r.bottom > H) out.push(`${el.tagName} "${(el.textContent || el.id).trim().slice(0, 30)}" [${r.left.toFixed(0)},${r.top.toFixed(0)},${r.right.toFixed(0)},${r.bottom.toFixed(0)}]`);
          const st = getComputedStyle(el);
          if (parseFloat(st.fontSize) < 11) out.push(`font too small ${el.tagName} ${st.fontSize}`);
        });
        return out;
      });
      expect(bad, what).toEqual([]);
    };

    for (const v of [VIEWPORTS[2], VIEWPORTS[0]]) {
      await page.setViewportSize({ width: v.w, height: v.h });
      await page.waitForTimeout(200);
      await fits(`title @${v.tag}`);
      if (v.tag === 'small') await page.screenshot({ path: `${SHOTS}/m6-ui-title-small.png` });
      await page.getByRole('button', { name: 'START CONTRACT' }).click();
      await waitForOverlay(page, 'newRun');
      await fits(`new contract @${v.tag}`);
      await page.screenshot({ path: `${SHOTS}/m6-ui-newrun-${v.tag}.png` });
      await page.getByRole('button', { name: 'BACK', exact: true }).click();
      await page.getByRole('button', { name: 'SETTINGS' }).click();
      for (const tab of ['AUDIO', 'CONTROLS', 'DISPLAY', 'ACCESSIBILITY']) {
        await page.getByRole('tab', { name: tab }).click();
        await fits(`settings ${tab} @${v.tag}`);
        await page.screenshot({ path: `${SHOTS}/m6-ui-settings-${tab.toLowerCase()}-${v.tag}.png` });
      }
      await page.getByRole('button', { name: 'BACK', exact: true }).click();
      await page.getByRole('button', { name: 'HOW TO PLAY' }).click();
      await fits(`how to play @${v.tag}`);
      await page.screenshot({ path: `${SHOTS}/m6-ui-howto-${v.tag}.png` });
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'CREDITS' }).click();
      await expect(page.getByRole('dialog', { name: 'CREDITS' })).toContainText('PlayCanvas Engine 2.24.4');
      await expect(page.getByRole('dialog', { name: 'CREDITS' })).toContainText('generated procedurally');
      await fits(`credits @${v.tag}`);
      await page.screenshot({ path: `${SHOTS}/m6-ui-credits-${v.tag}.png` });
      await page.getByRole('button', { name: 'BACK', exact: true }).click();
    }

    // Pause menu during a run, at every viewport (resized while paused).
    await startRun(page, { seed: 'HUD-13' });
    await releaseCapture(page);
    await waitForOverlay(page, 'pause');
    for (const v of VIEWPORTS) {
      await page.setViewportSize({ width: v.w, height: v.h });
      await page.waitForTimeout(250);
      await fits(`pause @${v.tag}`);
      await page.screenshot({ path: `${SHOTS}/m6-ui-pause-${v.tag}.png` });
    }
    await expect(page.locator('.pause-objective')).toContainText('RECOVER 3 CORES');
    await expect(page.locator('.pause-controls')).toContainText('W A S D');
    // Keyboard navigation: Tab moves focus through real buttons with a visible focus ring.
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.keyboard.press('Tab');
    const ring = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      return a ? { tag: a.tagName, outline: getComputedStyle(a).outlineStyle, width: parseFloat(getComputedStyle(a).outlineWidth) } : null;
    });
    expect(ring?.tag).toBe('BUTTON');
    expect(ring?.outline).toBe('solid');
    expect(ring?.width).toBeGreaterThanOrEqual(3);
    expect(watch.problems).toEqual([]);
  });
});

test.describe('E11 settings: every setting applies, persists across reload and resets', () => {
  test('audio, controls + key bindings, display, accessibility', async ({ page }) => {
    test.setTimeout(150_000);
    const watch = watchPage(page);
    await lowQuality(page);
    await gotoTitle(page);
    await waitForHooks(page);
    await page.getByRole('button', { name: 'SETTINGS' }).click();
    await waitForOverlay(page, 'settings');
    // The click unlocked audio: the buses exist.
    await until(page, (s) => !!s.audio.bus, 5_000, 'audio buses');

    // AUDIO: master slider → master bus gain; mute → 0 without losing the slider.
    await page.locator('#set-masterVolume').fill('40');
    const a40 = (await until(page, (s) => (s.audio.bus?.master ?? 1) < 0.6, 3_000, 'master 40')).audio.bus!;
    expect(a40.master).toBeGreaterThan(0);
    await page.locator('#set-sfxVolume').fill('20');
    await page.locator('#set-musicVolume').fill('10');
    const mix = (await until(page, (s) => (s.audio.bus?.music ?? 1) < (s.audio.bus?.sfx ?? 0), 3_000, 'music < sfx')).audio.bus!;
    expect(mix.music).toBeLessThan(mix.sfx);
    await page.locator('#set-muted').check();
    expect((await until(page, (s) => s.audio.bus?.master === 0, 3_000, 'muted')).audio.bus!.master).toBe(0);
    await expect(page.locator('#set-masterVolume')).toHaveValue('40');
    await page.locator('#set-muted').uncheck();
    await until(page, (s) => (s.audio.bus?.master ?? 0) > 0, 3_000, 'unmuted');

    // CONTROLS: sprint mode, sensitivity, and remap Jump → F through the real UI (keyboard).
    await page.getByRole('tab', { name: 'CONTROLS' }).click();
    await page.locator('#set-sprintMode').selectOption('toggle');
    await page.locator('#set-sensitivity').fill('1.5');
    await page.getByRole('button', { name: 'Jump / launch (hold on pad): change key' }).click();
    await expect(page.locator('.bind-key.listening')).toHaveText('PRESS A KEY…');
    await page.keyboard.press('Escape'); // cancels the capture only — settings stay open
    await expect(page.locator('.bind-key.listening')).toHaveCount(0);
    await waitForOverlay(page, 'settings');
    await page.getByRole('button', { name: 'Jump / launch (hold on pad): change key' }).click();
    await page.keyboard.press('Tab'); // reserved
    await expect(page.locator('.settings-note')).toContainText('reserved');
    await page.keyboard.press('KeyF');
    await expect(page.getByRole('button', { name: 'Jump / launch (hold on pad): change key' })).toHaveText('F');
    // Taking R (reload) for Dash swaps them, with an explanation.
    await page.getByRole('button', { name: 'Dash: change key' }).click();
    await page.keyboard.press('KeyR');
    await expect(page.locator('.settings-note')).toContainText('swapped');
    await expect(page.getByRole('button', { name: 'Reload: change key' })).toHaveText('Q');

    // DISPLAY: FOV, quality, render scale, damage numbers, shake, head bob.
    await page.getByRole('tab', { name: 'DISPLAY' }).click();
    await page.locator('#set-fov').fill('78');
    await page.locator('#set-quality').selectOption('high');
    const hi = await until(page, (s) => s.render.quality === 'high', 3_000, 'quality high');
    await page.locator('#set-renderScale').fill('0.7');
    const scaled = await until(page, (s) => s.render.pixelRatio < hi.render.pixelRatio, 3_000, 'render scale');
    expect(scaled.render.pixelRatio).toBeGreaterThan(0);
    await page.locator('#set-quality').selectOption('low');
    await page.locator('#set-damageNumbers').uncheck();
    await page.locator('#set-cameraShake').uncheck();
    await page.locator('#set-headBob').uncheck();

    // ACCESSIBILITY: reduced motion, high contrast, hints off, system messages off.
    await page.getByRole('tab', { name: 'ACCESSIBILITY' }).click();
    await page.locator('#set-reducedMotion').check();
    await page.locator('#set-highContrast').check();
    await page.locator('#set-hints').uncheck();
    await page.locator('#set-systemMessages').uncheck();
    await expect(page.locator('html')).toHaveClass(/high-contrast/);
    await expect(page.locator('html')).toHaveClass(/reduced-motion/);
    await page.screenshot({ path: `${SHOTS}/m6-ui-settings-high-contrast.png` });

    // Persisted, validated, versioned.
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('sporefall.settings.v1') ?? '{}'));
    expect(stored.version).toBe(1);
    expect(stored.values).toMatchObject({ masterVolume: 40, sfxVolume: 20, musicVolume: 10, muted: false, sprintMode: 'toggle', sensitivity: 1.5, fov: 78, quality: 'low', renderScale: 0.7, damageNumbers: false, cameraShake: false, headBob: false, reducedMotion: true, highContrast: true, hints: false, systemMessages: false });
    expect(stored.values.bindings).toMatchObject({ jump: 'KeyF', dash: 'KeyR', reload: 'KeyQ' });

    // Reload: everything survives.
    await page.reload();
    await waitForPhase(page, 'title');
    await waitForHooks(page);
    await expect(page.locator('html')).toHaveClass(/high-contrast/);
    await page.getByRole('button', { name: 'SETTINGS' }).click();
    await page.getByRole('tab', { name: 'CONTROLS' }).click();
    await expect(page.getByRole('button', { name: 'Jump / launch (hold on pad): change key' })).toHaveText('F');
    await expect(page.locator('#set-sprintMode')).toHaveValue('toggle');
    await page.getByRole('tab', { name: 'ACCESSIBILITY' }).click();
    await expect(page.locator('#set-systemMessages')).not.toBeChecked();
    await page.getByRole('button', { name: 'BACK', exact: true }).click();
    // How to Play shows the remapped keys.
    await page.getByRole('button', { name: 'HOW TO PLAY' }).click();
    await expect(page.locator('.controls')).toContainText('F');
    await page.keyboard.press('Escape');

    // In a run: every setting is in effect.
    await startRun(page, { seed: 'SETTINGS-13' });
    await api(page, 'setAmbientSpawning', false);
    const s0 = await x(page);
    expect(s0.view?.fov).toBe(78);
    expect(s0.player?.sprintMode).toBe('toggle');
    expect(s0.render.quality).toBe('low');
    expect(s0.render.telegraphContrast).toBe('threat');
    expect(s0.ui.flags).toMatchObject({ damageNumbers: false, highContrast: true, reducedMotion: true, hintsEnabled: false, systemMessages: false });
    expect(s0.ui.bindings.jump).toBe('F');
    // Hints off: no onboarding hint even on a fresh profile.
    await page.waitForTimeout(800);
    await expect(page.locator('.hud-hint')).toBeHidden();
    expect((await x(page)).ui.tutorial.hint).toBe('');
    // Sensitivity 1.5: 50 px of mouse → 50 × 0.0022 × 1.5 rad of pitch (down = look down).
    await api(page, 'mouseMove', 0, 50);
    await page.waitForTimeout(150);
    const s1 = await x(page);
    expect((s1.view!.pitch) - (s0.view!.pitch)).toBeCloseTo(-50 * 0.0022 * 1.5, 3);
    // Remapped jump: F jumps, Space no longer does.
    const j0 = s1.player!.jumps;
    await page.keyboard.press('Space');
    await page.waitForTimeout(400);
    expect((await x(page)).player!.jumps).toBe(j0);
    await page.keyboard.press('KeyF');
    await until(page, (s) => s.player!.jumps === j0 + 1, 3_000, 'jump on F');
    // Reduced motion + shake off: firing never shakes the camera.
    await api(page, 'holdAction', 'fire', true);
    await page.waitForTimeout(250);
    await api(page, 'holdAction', 'fire', false);
    expect((await x(page)).player!.camera.shake).toBe(0); // and no requests were accepted:
    expect((await x(page)).player!.camera.shakes).toBe(0);
    // System messages off: the harvest story line and tier banner never show; the objective does.
    const hearts = (await x(page)).contract.hearts.map((h) => h.worldId);
    await api(page, 'contractHarvest', hearts[0]);
    const after = await until(page, (s) => s.ui.contract.objective === 'FUNGAL HEARTS • 1/3', 5_000, 'objective after harvest');
    await page.waitForTimeout(600);
    const quiet = await x(page);
    expect(quiet.ui.hudNotices.filter((n) => n.kind === 'story' || n.kind === 'tier')).toEqual([]);
    expect(quiet.ui.contract.story).toBe('');
    expect(Number(quiet.ui.flags.noticesFiltered)).toBeGreaterThan(0);
    expect(after.ui.hostility.tier).toContain('GLOBAL RESPONSE');

    // Reset defaults from the pause menu: everything back, live.
    await releaseCapture(page);
    await waitForOverlay(page, 'pause');
    await page.getByRole('button', { name: 'SETTINGS' }).click();
    await page.getByRole('button', { name: 'RESET DEFAULTS' }).click();
    await expect(page.locator('html')).not.toHaveClass(/high-contrast/);
    const r = await x(page);
    expect(r.render.quality).toBe('medium');
    expect(r.view?.fov).toBe(65);
    expect(r.render.telegraphContrast).toBe('none');
    expect(r.ui.bindings.jump).toBe('SPACE');
    expect(r.ui.flags).toMatchObject({ damageNumbers: true, reducedMotion: false, hintsEnabled: true, systemMessages: true });
    const def = await page.evaluate(() => JSON.parse(localStorage.getItem('sporefall.settings.v1') ?? '{}').values);
    expect(def).toMatchObject({ fov: 65, quality: 'medium', hints: true, systemMessages: true, highContrast: false, muted: false });
    expect(def.bindings.jump).toBe('Space');

    // Camera shake and head bob, each on its own (reduced motion off): defaults move the camera,
    // the single toggle stops it.
    const resume = async () => {
      await page.keyboard.press('Escape');
      await waitForOverlay(page, 'pause');
      await page.getByRole('button', { name: 'RESUME' }).click();
      await ensureCaptured(page);
      await waitForOverlay(page, 'none');
    };
    const maxOver = async (key: 'bob', act: () => Promise<void>): Promise<number> => {
      await act();
      let m = 0;
      for (let i = 0; i < 8; i++) {
        await page.waitForTimeout(50);
        m = Math.max(m, Math.abs((await x(page)).player!.camera[key]));
      }
      return m;
    };
    const walk = async () => {
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(500);
    };
    await resume();
    // Recoil shake from real weapon fire (the test damage hook bypasses the gameplay feedback).
    const fire = async () => {
      await api(page, 'holdAction', 'fire', true);
      await page.waitForTimeout(250);
      await api(page, 'holdAction', 'fire', false);
    };
    const sh0 = (await x(page)).player!.camera.shakes;
    await fire();
    expect((await x(page)).player!.camera.shakes).toBeGreaterThan(sh0);
    expect(await maxOver('bob', walk)).toBeGreaterThan(0.002);
    await page.keyboard.up('KeyW');
    await releaseCapture(page);
    await waitForOverlay(page, 'pause');
    await page.getByRole('button', { name: 'SETTINGS' }).click();
    await page.getByRole('tab', { name: 'DISPLAY' }).click();
    await page.locator('#set-cameraShake').uncheck();
    await page.locator('#set-headBob').uncheck();
    await resume();
    const sh1 = (await x(page)).player!.camera.shakes;
    await fire();
    await page.waitForTimeout(200);
    expect((await x(page)).player!.camera.shakes).toBe(sh1);
    expect(await maxOver('bob', walk)).toBe(0);
    await page.keyboard.up('KeyW');
    expect((await x(page)).runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });
});

test.describe('E10 menus and focus', () => {
  test('rebinding and menu clicks never reach the game; no shots in menus; resume without a time jump', async ({ page }) => {
    test.setTimeout(90_000);
    await lowQuality(page);
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page, { seed: 'MENUS-13' });
    await api(page, 'setAmbientSpawning', false);
    await page.waitForTimeout(300);
    await releaseCapture(page);
    await waitForOverlay(page, 'pause');
    const paused = await x(page);
    const shots0 = paused.gameplay!.weapon.shotsFired;
    // Clicks in menus (LMB = fire) and a rebind to LMB inside settings never fire the weapon.
    await page.getByRole('button', { name: 'SETTINGS' }).click();
    await page.getByRole('tab', { name: 'CONTROLS' }).click();
    // Keyboard: arrows move between tabs.
    await page.getByRole('tab', { name: 'CONTROLS' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'DISPLAY' })).toBeFocused();
    await expect(page.getByRole('tab', { name: 'DISPLAY' })).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowLeft');
    const mine = page.getByRole('button', { name: 'Mine (hold): change key' });
    await mine.click();
    await mine.click({ button: 'middle' });
    await expect(mine).toHaveText('MMB');
    await page.getByRole('button', { name: 'RESET KEYS' }).click();
    await expect(mine).toHaveText('RMB');
    await page.keyboard.press('Escape');
    await waitForOverlay(page, 'pause');
    await page.waitForTimeout(500);
    const still = await x(page);
    expect(still.gameplay!.weapon.shotsFired).toBe(shots0);
    expect(still.activeSeconds).toBe(paused.activeSeconds);
    expect(still.simulating).toBe(false);
    const clicked = Date.now();
    await page.getByRole('button', { name: 'RESUME' }).click();
    await ensureCaptured(page);
    await waitForOverlay(page, 'none');
    const resumed = await x(page);
    expect(resumed.activeSeconds - paused.activeSeconds).toBeLessThanOrEqual((Date.now() - clicked) / 1000 + 0.05);
    expect(resumed.gameplay!.weapon.shotsFired).toBe(shots0);
  });
});

test.describe('E15 storage unavailable', () => {
  test('a visible warning, settings still apply for the session, a contract starts', async ({ page }) => {
    const watch = watchPage(page);
    await page.addInitScript(() => {
      const deny = () => { throw new DOMException('denied (test)', 'SecurityError'); };
      Object.defineProperty(window, 'localStorage', { configurable: true, get: deny });
    });
    await gotoTitle(page);
    await waitForHooks(page);
    await expect(page.locator('.storage-warning')).toBeVisible();
    await expect(page.locator('.storage-warning')).toContainText('will not be saved');
    await page.screenshot({ path: `${SHOTS}/m6-ui-storage-warning.png` });
    await page.getByRole('button', { name: 'SETTINGS' }).click();
    await page.getByRole('tab', { name: 'DISPLAY' }).click();
    await page.locator('#set-quality').selectOption('low');
    await page.locator('#set-fov').fill('70');
    await page.getByRole('button', { name: 'BACK', exact: true }).click();
    await startRun(page);
    const s = await x(page);
    expect(s.storageAvailable).toBe(false);
    expect(s.view?.fov).toBe(70);
    expect(s.render.quality).toBe('low');
    expect(s.runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });
});
