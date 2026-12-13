import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { ensureCaptured, gotoTitle, hook, pollSim, snap, startRun, waitForHooks, waitForOverlay, watchPage, type Snapshot } from './helpers';

/**
 * M3 part 2 (chunk 07): E05 transfer + E06 map with real input, one run shared by the serial
 * tests (one belt generation for the whole file — keeps the suite lean).
 *  - E05: walk onto a launch pad (real W), the prompt names the destination, real E launches an
 *    actual flight: the destination grows on screen (angular size from the camera), no scene reload,
 *    lands on the correct world (HUD name, gravity body, landing circle); back again with a real
 *    held Space — the deposit mined before leaving is still depleted.
 *  - E06: real Tab opens the belt map (paused, mouse freed): seven named nodes + every edge;
 *    clicking a heart sets a waypoint → route + next pad named on the map and marked in the world;
 *    the active clock is frozen while open; Tab / Esc close it and the run resumes only with capture.
 */

const SHOTS = 'qa/screenshots';

type TestApi = Record<string, (...a: unknown[]) => unknown>;

async function api<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => (window as unknown as { __SPOREFALL_TEST__: TestApi }).__SPOREFALL_TEST__[n as string]!(...(a as unknown[])), [name, args] as const) as Promise<T>;
}

/** Angular radius (degrees) of a world as seen from the camera in a snapshot. */
function angularRadius(s: Snapshot, id: string): number {
  const w = s.belt!.worlds.find((x) => x.id === id)!;
  const v = s.view!;
  const d = Math.hypot(w.center[0] - v.x, w.center[1] - v.y, w.center[2] - v.z);
  return (Math.asin(Math.min(1, w.radius / d)) * 180) / Math.PI;
}

/** Walk onto the pad toward `to` with the real keyboard (W), wait for its launch prompt. */
async function walkOntoPad(page: Page, to: string, shot?: string): Promise<void> {
  const r = await api<{ to: string } | null>(page, 'approachPad', to, 5.5);
  expect(r?.to).toBe(to);
  // Look at the springcap while walking up to it (as a player would).
  const s = await snap(page);
  const pad = s.travel!.pads.find((p) => p.to === to)!;
  const up = s.player!.up;
  await api(page, 'lookAt', pad.foot[0] + up[0] * 0.3, pad.foot[1] + up[1] * 0.3, pad.foot[2] + up[2] * 0.3);
  if (shot) {
    await page.waitForTimeout(400);
    await page.screenshot({ path: shot });
  }
  await page.keyboard.down('KeyW');
  expect(await pollSim(page, async () => (await snap(page)).travel?.selectedPad?.to ?? null, (v) => v === to, 8, '.travel?.selectedPad?.to ?? null')).toBe(to);
  await page.keyboard.up('KeyW');
  expect(await pollSim(page, async () => (await snap(page)).player!.speed, (v) => v < 0.5, 5, '.player!.speed')).toBeLessThan(0.5);
}

/** Aim at a world's centre (the "projected target" of the pad). */
async function aimAtWorld(page: Page, id: string): Promise<void> {
  const w = (await snap(page)).belt!.worlds.find((x) => x.id === id)!;
  await api(page, 'lookAt', w.center[0], w.center[1], w.center[2]);
}

async function waitLanded(page: Page, landings: number): Promise<Snapshot> {
  expect(await pollSim(page, async () => (await snap(page)).travel?.landings ?? 0, (v) => v === landings, 25, '.travel?.landings ??')).toBe(landings);
  // Settle a moment on the ground.
  expect(await pollSim(page, async () => (await snap(page)).player?.motionMode, (v) => v === 'surface', 5, '.player?.motionMode')).toBe('surface');
  return snap(page);
}

test.describe.serial('M3 transfer + map (chunk 07)', () => {
  let page: Page;
  let watch: { problems: string[] };
  let from = 'S';
  let to = '';
  let minedId = '';
  let sessionId = 0;

  test.beforeAll(async ({ browser }) => {
    mkdirSync(SHOTS, { recursive: true });
    page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    await startRun(page);
    await hook(page, 'setAmbientSpawning', false);
  });

  test.afterAll(async () => {
    await page.close();
  });

  test('E05: launch from a pad with real input, fly to the neighbour, land; fly back — mined deposit still depleted', async () => {
    test.setTimeout(120_000);
    let s = await snap(page);
    sessionId = s.sessionId!;
    expect(s.travel!.activeWorldId).toBe('S');
    // Mine a deposit on Safehaven first (real beam through the input state).
    const dep = await api<{ id: string } | null>(page, 'approachDeposit', null, 3.2);
    expect(dep).not.toBeNull();
    minedId = dep!.id;
    await hook(page, 'holdAction', 'mine', true);
    expect(await pollSim(page, async () => (await snap(page)).gameplay!.deposits.find((d) => d.id === minedId)!.depleted, (v) => v === true, 20, '!.depleted')).toBe(true);
    await hook(page, 'holdAction', 'mine', false);

    // Walk onto the pad toward the first neighbour; the prompt names it (real binding text).
    to = s.travel!.pads[0]!.to;
    const toName = s.belt!.worlds.find((w) => w.id === to)!.name.toUpperCase();
    await walkOntoPad(page, to, `${SHOTS}/m3-launch-pad.png`);
    s = await snap(page);
    expect(s.ui!.travelPrompt).toContain(`E — JUMP TO ${toName}`);
    expect(s.ui!.travelPrompt).toMatch(/\d+ m · .*OR HOLD SPACE/);
    // An ordinary jump on the pad does not transfer.
    await page.keyboard.press('Space');
    await page.waitForTimeout(400);
    expect((await snap(page)).travel!.flights).toBe(0);
    expect(await pollSim(page, async () => (await snap(page)).player!.grounded, (v) => v === true, 5, '.player!.grounded')).toBe(true);

    // Aim at the destination (path preview + target), launch with the real interact key.
    await aimAtWorld(page, to);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/m3-launch-aim.png` });
    await page.keyboard.press('KeyE');
    expect(await pollSim(page, async () => (await snap(page)).travel!.flying, (v) => v === true, 3, '.travel!.flying')).toBe(true);
    const sizes: { p: number; r: number; d: number }[] = [];
    let midShot = false;
    let sideShot = false;
    for (let i = 0; i < 400; i++) {
      s = await snap(page);
      const t = s.travel!;
      if (!t.flying) break;
      expect(s.player!.motionMode === 'transfer' || s.player!.motionMode === 'capture').toBe(true);
      if (!sideShot) sizes.push({ p: t.progress, r: angularRadius(s, to), d: angularRadius(s, from) });
      if (!midShot && t.progress >= 0.4) {
        midShot = true;
        await page.screenshot({ path: `${SHOTS}/m3-transfer-midflight.png` });
      } else if (midShot && !sideShot && t.progress >= 0.5) {
        // QA establishing shot (camera only, simulation untouched): beside the route, both worlds framed.
        sideShot = true;
        const A = s.belt!.worlds.find((w) => w.id === from)!.center;
        const B = s.belt!.worlds.find((w) => w.id === to)!.center;
        const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
        const c = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
        const L = Math.hypot(c[0]!, c[1]!, c[2]!);
        let perp = [c[2]!, 0, -c[0]!];
        const pl = Math.hypot(perp[0]!, perp[1]!, perp[2]!) || 1;
        perp = perp.map((x) => x / pl);
        const cam: [number, number, number] = [mid[0]! + perp[0]! * L * 0.95, mid[1]! + L * 0.25, mid[2]! + perp[2]! * L * 0.95];
        await api(page, 'frameAt', cam, [mid[0], mid[1], mid[2]], [0, 1, 0]);
        await page.waitForTimeout(150);
        await page.screenshot({ path: `${SHOTS}/m3-transfer-side.png` });
        await api(page, 'frameAt', null);
      }
      await page.waitForTimeout(40);
    }
    expect(midShot).toBe(true);
    // The destination grows on screen and the departure world shrinks.
    const early = sizes.find((x) => x.p > 0.1)!;
    const late = sizes[sizes.length - 1]!;
    expect(late.p).toBeGreaterThan(0.4);
    expect(late.r).toBeGreaterThan(early.r * 1.6);
    expect(late.d).toBeLessThan(early.d);

    s = await waitLanded(page, 1);
    const toWorld = s.belt!.worlds.find((w) => w.id === to)!;
    expect(s.travel!.activeWorldId).toBe(to);
    expect(s.player!.bodyId).toBe(to);
    expect(s.belt!.activeWorldId).toBe(to);
    expect(s.travel!.lastFlight!.to).toBe(to);
    expect(s.travel!.lastFlight!.fallback).toBe(false);
    expect(s.travel!.lastFlight!.seconds).toBeGreaterThanOrEqual(2.45);
    expect(s.travel!.lastFlight!.seconds).toBeLessThanOrEqual(4.55);
    expect(Math.abs(s.player!.heightAboveTerrain)).toBeLessThan(0.15);
    expect(s.ui!.hudWorld).toBe(`SPOREFALL / ${toWorld.name.toUpperCase()}`);
    expect(s.world!.id).toBe(to);
    expect(s.belt!.worlds.find((w) => w.id === to)!.view).toBe('full');
    // Same session, same scene: no reload, no extra run.
    expect(s.sessionId).toBe(sessionId);
    expect(s.sessionsCreated).toBe(1);
    expect(s.travel!.visited).toEqual(expect.arrayContaining(['S', to]));
    // Frame intervals around the switch stay bounded (no multi-second hitch, SwiftShader).
    const frames = s.travel!.frames.map((f) => f.ms);
    const sorted = frames.slice().sort((a, b) => a - b);
    console.log(`[e2e] flight frames n=${frames.length} median=${sorted[Math.floor(sorted.length / 2)]!.toFixed(0)} p95=${sorted[Math.floor(sorted.length * 0.95)]!.toFixed(0)} max=${sorted[sorted.length - 1]!.toFixed(0)} ms; full-view build ${s.travel!.lastPrepareMs} ms (worst frame slice ${s.travel!.prepareSliceMaxMs} ms, at launch ${s.travel!.lastPrepareSyncMs} ms), gameplay rebind ${s.travel!.lastRebindMs} ms, full views ${s.travel!.fullViews.join(',')}`);
    expect(frames.length).toBeGreaterThan(10);
    // SwiftShader rasterises two full-detail worlds (+ shadows) in software mid-flight: single
    // frames of 1.0–1.9 s occur on this container with the pre-chunk-14a build too (measured), so
    // the wall-clock frame check only guards against gross stalls; the CPU-side hitch is asserted
    // below (background prepare slices), which is what transfers to real hardware.
    expect(sorted[Math.floor(sorted.length / 2)]!).toBeLessThan(400);
    expect(Math.max(...frames)).toBeLessThan(3000);
    // §14.6: the destination's full view was built in the background while walking to the pad
    // (a few ms per frame), not in one synchronous block at the launch.
    expect(s.travel!.prepareSliceMaxMs).toBeLessThan(60);
    expect(s.travel!.lastPrepareSyncMs).toBeLessThan(60);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/m3-transfer-landing.png` });

    // Back to Safehaven with a real held Space (≥ 0.25 s on the pad).
    from = to;
    to = 'S';
    await walkOntoPad(page, 'S');
    await aimAtWorld(page, 'S');
    await page.waitForTimeout(800);
    await page.keyboard.down('Space');
    expect(await pollSim(page, async () => (await snap(page)).travel!.flying, (v) => v === true, 3, '.travel!.flying')).toBe(true);
    await page.keyboard.up('Space');
    s = await waitLanded(page, 2);
    expect(s.travel!.activeWorldId).toBe('S');
    expect(s.player!.bodyId).toBe('S');
    expect(s.travel!.flights).toBe(2);
    const mined = s.gameplay!.deposits.find((d) => d.id === minedId)!;
    expect(mined.depleted).toBe(true);
    expect(mined.hp).toBe(0);
    expect(s.gameplay!.depletions).toBe(1);
    expect(s.sessionsCreated).toBe(1);
    expect(s.runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });

  test('E06: Tab map — seven named nodes + edges, heart waypoint → route + next pad guidance, pause semantics, re-lock to resume', async () => {
    test.setTimeout(90_000);
    let s = await snap(page);
    const belt = s.belt!;
    await page.keyboard.press('Tab');
    await waitForOverlay(page, 'map');
    s = await snap(page);
    const t0 = s.activeSeconds;
    expect(s.simulating).toBe(false);
    expect(s.captured).toBe(false);
    const map = s.ui!.map;
    expect(map.nodes.map((n) => n.name)).toEqual(belt.worlds.map((w) => w.name));
    expect(map.edges.sort()).toEqual(belt.edges.map((e) => e.id).sort());
    expect(map.nodes.find((n) => n.current)!.id).toBe('S');
    for (const n of map.nodes) expect(n.status.length).toBeGreaterThan(0);
    expect(map.nodes.filter((n) => /HEART (INTACT|HARVESTED)/.test(n.status))).toHaveLength(3);
    expect(map.nodes.find((n) => n.id === 'X')!.status).toContain('EXTRACTION');
    // DOM: seven node groups and one line per edge.
    await expect(page.locator('.map-node')).toHaveCount(7);
    await expect(page.locator('.map-edge')).toHaveCount(belt.edges.length);
    // Choose the farthest heart (≥ 2 jumps when possible) by clicking its list entry.
    const hearts = belt.worlds.filter((w) => w.role === 'heart');
    await page.locator('.map-heart', { hasText: hearts[hearts.length - 1]!.name.toUpperCase() }).click();
    s = await snap(page);
    const target = s.travel!.waypoint!;
    expect(hearts.map((h) => h.id)).toContain(target);
    const route = s.travel!.route!;
    expect(route[0]).toBe('S');
    expect(route[route.length - 1]).toBe(target);
    expect(s.ui!.map.route).toEqual(route);
    expect(s.travel!.nextPad?.to).toBe(route[1]);
    const nextName = belt.worlds.find((w) => w.id === route[1])!.name.toUpperCase();
    await expect(page.locator('.map-next')).toHaveText(`NEXT PAD: JUMP TO ${nextName}`);
    await expect(page.locator('.map-edge.route')).toHaveCount(route.length - 1);
    // Paused: the active clock does not advance while the map is open.
    await page.waitForTimeout(700);
    expect((await snap(page)).activeSeconds).toBeCloseTo(t0, 5);
    await page.screenshot({ path: `${SHOTS}/m3-belt-map.png` });

    // Tab closes it; the run only resumes with capture (real lock, else the pause menu + Resume).
    await page.keyboard.press('Tab');
    await expect.poll(async () => (await snap(page)).overlay).not.toBe('map');
    s = await snap(page);
    if (!s.captured) {
      expect(s.overlay).toBe('pause');
      expect(s.simulating).toBe(false);
      await page.getByRole('button', { name: /RESUME/ }).click();
    }
    await ensureCaptured(page);
    await waitForOverlay(page, 'none');
    await expect.poll(async () => (await snap(page)).activeSeconds, { timeout: 5_000 }).toBeGreaterThan(t0 + 0.2);
    // In-world guidance: the next pad and the waypoint are marked (pads/worlds only, no wildlife).
    await expect.poll(async () => (await snap(page)).ui!.markers.map((m) => m.kind).sort().join(','), { timeout: 5_000 }).toContain('pad');
    s = await snap(page);
    const markers = s.ui!.markers;
    expect(markers.length).toBeLessThanOrEqual(3);
    expect(markers.find((m) => m.kind === 'pad')!.label).toContain(nextName);
    expect(markers.find((m) => m.kind === 'waypoint')!.label).toContain(belt.worlds.find((w) => w.id === target)!.name.toUpperCase());
    expect(markers.every((m) => !m.id.includes('enemy'))).toBe(true);

    // Esc from the map → pause menu; Resume re-captures.
    await page.keyboard.press('Tab');
    await waitForOverlay(page, 'map');
    await page.keyboard.press('Escape');
    await waitForOverlay(page, 'pause');
    expect((await snap(page)).simulating).toBe(false);
    await page.getByRole('button', { name: /RESUME/ }).click();
    await ensureCaptured(page);
    await waitForOverlay(page, 'none');
    // Pad lock API (chunk 10 hook): a locked pad explains itself and never launches.
    await api(page, 'lockLaunch', 'heart', 'Heart encounter in progress');
    await walkOntoPad(page, route[1]!);
    s = await snap(page);
    expect(s.ui!.travelPrompt).toContain('LAUNCH LOCKED');
    expect(s.ui!.travelPrompt).toContain('HEART ENCOUNTER IN PROGRESS');
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(300);
    expect((await snap(page)).travel!.flying).toBe(false);
    await api(page, 'lockLaunch', 'heart', null);
    expect((await snap(page)).runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });
});
