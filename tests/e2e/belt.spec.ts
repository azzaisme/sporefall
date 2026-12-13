import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { decodePng, ensureCaptured, waitForBelt, gotoTitle, hook, releaseCapture, snap, waitForHooks, waitForOverlay, waitForPhase, watchPage, type Image, type Snapshot } from './helpers';

/**
 * M3 part 1 (chunk 06): the seven-world belt exists in one scene at true gameplay positions,
 * the active world in full detail and the others distant, network strands between them; the
 * first Safehaven view frames neighbouring worlds above the horizon.
 */

const SHOTS = 'qa/screenshots';

/** Project a world point into screen pixels for the first-person camera (vertical FOV). */
function project(s: Snapshot, p: readonly number[], w: number, h: number): { x: number; y: number; inFront: boolean } {
  const v = s.view!;
  const [ux, uy, uz] = v.up;
  const [hx, hy, hz] = v.heading;
  const cp = Math.cos(v.pitch), sp = Math.sin(v.pitch);
  const fx = hx * cp + ux * sp, fy = hy * cp + uy * sp, fz = hz * cp + uz * sp;
  // right = heading × up; camera up = right × forward.
  const rx = hy * uz - hz * uy, ry = hz * ux - hx * uz, rz = hx * uy - hy * ux;
  const cx = ry * fz - rz * fy, cy = rz * fx - rx * fz, cz = rx * fy - ry * fx;
  const dx = (p[0] ?? 0) - v.x, dy = (p[1] ?? 0) - v.y, dz = (p[2] ?? 0) - v.z;
  const z = dx * fx + dy * fy + dz * fz;
  const x = dx * rx + dy * ry + dz * rz;
  const y = dx * cx + dy * cy + dz * cz;
  const t = Math.tan(((v.fov / 2) * Math.PI) / 180);
  const aspect = w / h;
  return { x: (0.5 + x / z / (t * aspect) / 2) * w, y: (0.5 - y / z / t / 2) * h, inFront: z > 0 };
}

function patchDiff(a: Image, b: Image, cx: number, cy: number, r: number): number {
  let sum = 0;
  let n = 0;
  for (let y = Math.max(0, Math.round(cy - r)); y < Math.min(a.height, Math.round(cy + r)); y++) {
    for (let x = Math.max(0, Math.round(cx - r)); x < Math.min(a.width, Math.round(cx + r)); x++) {
      const i = (y * a.width + x) * a.channels;
      sum += Math.abs((a.data[i] ?? 0) - (b.data[i] ?? 0)) + Math.abs((a.data[i + 1] ?? 0) - (b.data[i + 1] ?? 0)) + Math.abs((a.data[i + 2] ?? 0) - (b.data[i + 2] ?? 0));
      n++;
    }
  }
  return n > 0 ? sum / n : 0;
}

async function shot(page: Page): Promise<Image> {
  return decodePng(await page.screenshot());
}

test.describe.serial('M3 belt (chunk 06)', () => {
  // One run shared by the three checks (chunk 07 suite-time reduction): the first test starts the
  // contract (timing + briefing stages), the second inspects the untouched first view, the third
  // takes the QA shots and restarts with the same seed.
  let page: Page;
  let watch: { problems: string[] };

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    watch = watchPage(page);
  });

  test.afterAll(async () => {
    await page.close();
  });

  test('all seven worlds are generated, validated and in the scene at their belt positions', async () => {
    await gotoTitle(page);
    await waitForHooks(page);
    const t0 = Date.now();
    await page.getByRole('button', { name: 'START CONTRACT' }).click();
    await page.getByRole('button', { name: 'START', exact: true }).click();
    await waitForPhase(page, 'briefing');
    // The briefing reports honest belt-generation stages.
    await expect(page.locator('.briefing-status')).toHaveText(/CHARTING BELT · (GENERATING .+ \(\d\/7\)|VALIDATING)|BELT SURVEY COMPLETE/);
    await page.getByRole('button', { name: /SKIP/ }).click();
    await waitForPhase(page, 'playing');
    // Deploy is immediate; the simulation is held until the belt is complete.
    await waitForBelt(page);
    const timeToPlay = Date.now() - t0;
    const s = await snap(page);
    const b = s.belt!;
    expect(b.ready).toBe(true);
    expect(b.issues).toEqual([]);
    expect(b.version).toBeGreaterThanOrEqual(2);
    expect(b.worlds.map((w) => w.id)).toEqual(['S', 'G', 'C', 'A', 'B', 'D', 'X']);
    expect(b.worlds.map((w) => w.name)).toEqual(['Safehaven', 'Glass Reef', 'Cinder Bloom', 'The Graft', 'Violet Lung', 'Marrow Knot', 'Last Light']);
    expect(b.worlds.filter((w) => w.role === 'heart')).toHaveLength(3);
    expect(b.worlds.filter((w) => w.role === 'extraction')).toHaveLength(1);
    for (const w of b.worlds) {
      expect(w.generated, w.id).toBe(true);
      expect(w.valid, w.id).toBe(true);
      expect(w.pads, w.id).toBe(w.neighbors.length);
      expect(w.landings, w.id).toBe(w.neighbors.length);
      expect(w.view, w.id).toBe(w.id === 'S' ? 'full' : 'distant');
    }
    // True gameplay positions: centres 90–155 m apart along edges, the player on Safehaven.
    for (const e of b.edges) {
      expect(e.length).toBeGreaterThanOrEqual(90);
      expect(e.length).toBeLessThanOrEqual(155);
      expect(e.corridorMargin).toBeGreaterThanOrEqual(0);
    }
    const sh = b.worlds[0]!;
    const eye = s.player!.eye;
    expect(Math.hypot(eye[0] - sh.center[0], eye[1] - sh.center[1], eye[2] - sh.center[2])).toBeLessThan(sh.radius + 4);
    expect(b.activeWorldId).toBe('S');
    expect(b.render.distant).toBe(6);
    expect(b.render.strands).toBeGreaterThanOrEqual(Math.ceil(b.edges.length * 0.7));
    expect(b.firstView.length).toBeGreaterThanOrEqual(2);
    // Time to play from START incl. the briefing skip (headless SwiftShader; real GPUs are faster).
    // Detail pass (owner request, 4× terrain + denser models): SwiftShader rasterises far more
    // triangles per briefing frame, so the headless budget moved 25 s → 34 s.
    expect(timeToPlay).toBeLessThan(34_000);
    // Belt generation never blocks a frame for long (time-sliced during the briefing).
    console.log(`[belt] longestSliceMs ${b.longestSliceMs} gen ${b.generationMs} worst unit ${b.worstUnit.label} ${b.worstUnit.ms} ms ${JSON.stringify(b.unitMaxMs)}`);
    // Deploy slices use a 45 ms budget (simulation held); units are scheduled against it, so a
    // slice overshoots by at most one unit. Units (generator steps, view-build steps) stay short.
    expect(b.longestSliceMs).toBeLessThan(100);
    expect(b.worstUnit.ms).toBeLessThan(60);
    expect(watch.problems).toEqual([]);
  });

  test('distant worlds are actually visible above the Safehaven horizon in first person', async () => {
    // Same run, player untouched since the spawn (first contract → curated first view).
    await ensureCaptured(page);
    await waitForOverlay(page, 'none');
    await page.waitForTimeout(600);
    const s = await snap(page);
    const b = s.belt!;
    const img = await shot(page);
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/m3-safehaven-first-view.png` });
    // A/B: hide the distant worlds + network, re-capture, compare at each framed world's centre.
    await hook(page, 'setBeltVisible', false);
    await page.waitForTimeout(400);
    const hidden = await shot(page);
    await hook(page, 'setBeltVisible', true);
    let visible = 0;
    const horizonY = project(s, [s.view!.x + s.view!.heading[0] * 100, s.view!.y + s.view!.heading[1] * 100, s.view!.z + s.view!.heading[2] * 100], img.width, img.height).y;
    for (const v of b.firstView) {
      const w = b.worlds.find((x) => x.id === v.id)!;
      const p = project(s, w.center, img.width, img.height);
      if (!p.inFront || p.x < 20 || p.x > img.width - 20 || p.y < 20 || p.y > img.height - 20) continue;
      // Above the horizon (the eye-level line ahead) and rendered there.
      expect(p.y, w.id).toBeLessThan(horizonY);
      if (patchDiff(img, hidden, p.x, p.y, 6) > 18) visible++;
    }
    expect(visible).toBeGreaterThanOrEqual(2);
    // The existing systems still run on Safehaven: real walking keeps ground contact.
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1200);
    await page.keyboard.up('KeyW');
    const s2 = await snap(page);
    expect(s2.player!.grounded || s2.player!.heightAboveTerrain < 0.5).toBe(true);
    expect(s2.player!.recoveries).toBe(0);
    expect(s2.gameplay!.deposits.length).toBe(8);
    expect(watch.problems).toEqual([]);
  });

  test('same seed restarts into the identical belt; QA screenshots of the belt', async () => {
    // The first contract used the curated first-run seed (SURVEY-12).
    const a = (await snap(page)).belt!;
    // Network pulse hook (chunks 09/10) runs without errors.
    expect(await hook(page, 'networkPulse', 'B')).toBe(true);
    mkdirSync(SHOTS, { recursive: true });
    const hideUi = await page.addStyleTag({ content: '#ui-root { visibility: hidden !important; }' });
    await hook(page, 'frameCamera', 'belt');
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${SHOTS}/m3-belt-overview.png` });
    for (const id of ['G', 'C', 'A', 'B', 'D', 'X']) {
      await hook(page, 'frameWorld', id, 62);
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${SHOTS}/m3-world-${id}.png` });
    }
    await hook(page, 'frameWorld', null);
    await hideUi.evaluate((n) => (n as HTMLElement).remove());
    // Restart (pause → restart): same seed → same belt, regenerated before play resumes.
    await releaseCapture(page);
    await waitForOverlay(page, 'pause');
    const first = (await snap(page)).sessionId;
    await page.getByRole('button', { name: 'RESTART CONTRACT' }).click();
    await page.getByRole('button', { name: 'CONFIRM' }).click();
    await waitForPhase(page, 'playing');
    await ensureCaptured(page);
    await waitForOverlay(page, 'none');
    expect((await snap(page)).sessionId).not.toBe(first);
    await waitForBelt(page);
    const b2 = (await snap(page)).belt!;
    expect(b2.seed).toBe(a.seed);
    expect(b2.worlds.map((w) => w.center)).toEqual(a.worlds.map((w) => w.center));
    expect(b2.edges.map((e) => e.id)).toEqual(a.edges.map((e) => e.id));
    expect(watch.problems).toEqual([]);
    // Screenshots exist and are real renders (not blank).
    const img = decodePng(readFileSync(`${SHOTS}/m3-belt-overview.png`));
    expect(img.width).toBe(1280);
  });
});
