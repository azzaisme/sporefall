import { expect, test, type Page } from '@playwright/test';
import { gotoTitle, releaseCapture, snap, startRun, waitForHooks, waitForOverlay, waitForPhase, watchPage, type Snapshot } from './helpers';

/**
 * M5 gate (chunk 10) in a real browser against the built test bundle — ONE contract run, serial:
 *  E07  heart 1: cut both tendrils with the real fire input → shield collapses → E (real input) →
 *       launch locked with the reason → real waves (2 s telegraph, required-only HUD count) killed
 *       with real fire → hold E (real input) 2.2 s → harvested: +80 M, tier 1, story message,
 *       objective `FUNGAL HEARTS • 1/3`, husk, core collision removed, launch unlocked; abort +
 *       retry on heart 2 never pays a slot twice; returning to a prior world shows the changed
 *       network (tier + dimming).
 *  E08  hearts 2 and 3 through the same encounter logic (wave creatures removed via the real
 *       DamageSystem to keep the suite lean; travel accelerated by the warp hook), beacon active →
 *       extraction holdout (Easy 35 s), shuttle lands, board (real E, 1 s) → escape cinematic →
 *       victory results → New Belt starts the next run.
 * Scenario hooks only set up positions / travel and keep the player alive; every encounter,
 * extraction and results rule runs the real game code. No console errors or failed requests.
 */
const SHOTS = 'qa/screenshots';

interface HeartSnap { worldId: string; name: string; status: string; harvested: boolean; tendrils: boolean[]; attempts: number; ordinal: number | null; base: [number, number, number]; core: [number, number, number]; nodes: [number, number, number][]; coreSolid: boolean }
interface ContractSnap {
  harvested: number;
  harvestOrder: string[];
  hearts: HeartSnap[];
  encounter: { worldId: string; ordinal: number; attempt: number; wave: number; waves: number; stage: string; remaining: number; channel: number; members: string[]; species: string[] } | null;
  nearHeart: string | null;
  abortConfirm: number;
  stats: { encounters: number; aborts: number; harvests: number; unpaidSpawns: number; wavesCleared: number };
  extraction: { status: string; timer: number; countdown: number; holdoutSeconds: number; worldId: string | null; descent: number; nearBeacon: boolean; nearShuttle: boolean; shuttleSolid: boolean; beacon: [number, number, number] | null; stats: { holdoutSpawns: number; waves: number } };
  objective: { title: string; detail: string; hearts: number };
  prompt: { main: string; sub: string; kind: string } | null;
  story: string[];
  terminalsLocked: boolean;
  immune: boolean;
}
type CSnap = Snapshot & {
  contract: ContractSnap;
  gameplay: Snapshot['gameplay'] & { enemies: { id: string; species: string; state: string; hp: number }[]; hostility: { tier: number }; earned: number };
  ui: Snapshot['ui'] & { contract: { objective: string; detail: string; story: string; status: string; statusSub: string }; hostility: { banner: string | null } };
  network: { tier: number; targetTier: number; dim: number; sync: number; pulseAge: number } | null;
  results: { results: { victory: boolean; hearts: number; score: number; kills: number; currencyEarned: number; activeSeconds: number; worldsVisited: number; seedLabel: string; difficulty: string; accuracy: { ratio: number | null } } | null; outcome: { saved: boolean; debug: boolean } | null; escapeTime: number; shown: Record<string, string>; contractView: Record<string, number | boolean> | null };
};

async function s(page: Page): Promise<CSnap> {
  return (await snap(page)) as CSnap;
}

async function api<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(([n, a]) => {
    const h = (window as unknown as { __SPOREFALL_TEST__: Record<string, (...x: unknown[]) => unknown> }).__SPOREFALL_TEST__;
    return h[n as string]!(...(a as unknown[]));
  }, [name, args] as const) as Promise<T>;
}

async function waitFor(page: Page, pred: (x: CSnap) => boolean, timeout: number, what: string): Promise<CSnap> {
  const t0 = Date.now();
  for (;;) {
    const x = await s(page);
    if (pred(x)) return x;
    if (Date.now() - t0 > timeout) throw new Error(`${what} not reached: ${JSON.stringify({ phase: x.phase, enc: x.contract?.encounter, ex: x.contract?.extraction?.status, prompt: x.contract?.prompt, near: x.contract?.nearHeart })}`);
    await page.waitForTimeout(50);
  }
}

const heartOf = (x: CSnap, id: string): HeartSnap => x.contract.hearts.find((h) => h.worldId === id)!;

/** Cut both tendrils of the active heart with the real fire input. */
async function cutTendrils(page: Page, worldId: string): Promise<void> {
  for (let i = 0; i < 2; i++) {
    if (heartOf(await s(page), worldId).tendrils[i]) continue;
    await api(page, 'approachTendril', i, 4.5);
    await api(page, 'holdAction', 'fire', true);
    try {
      await waitFor(page, (x) => heartOf(x, worldId).tendrils[i] === true, 45_000, `tendril ${i} cut`);
    } finally {
      await api(page, 'holdAction', 'fire', false);
    }
  }
}

/** Clear the current encounter's waves: real fire (aim + hold) or the real DamageSystem. */
async function clearWaves(page: Page, mode: 'fire' | 'damage'): Promise<void> {
  const t0 = Date.now();
  for (;;) {
    const x = await s(page);
    const enc = x.contract.encounter;
    if (!enc) throw new Error('encounter ended unexpectedly');
    if (enc.stage === 'channel') break;
    if (Date.now() - t0 > 150_000) throw new Error(`waves not cleared: ${JSON.stringify(enc)}`);
    const live = enc.members.filter((id) => x.gameplay.enemies.some((e) => e.id === id && e.state !== 'spawn' && e.state !== 'death'));
    if (live.length === 0) {
      await page.waitForTimeout(120);
      continue;
    }
    if (mode === 'damage') {
      for (const id of live) await api(page, 'damageEnemy', id, 2000);
      await page.waitForTimeout(80);
    } else {
      await api(page, 'aimAtEnemy', live[0]!, false);
      await api(page, 'holdAction', 'fire', true);
      await page.waitForTimeout(220);
      await api(page, 'aimAtEnemy', live[0]!, false);
      await page.waitForTimeout(220);
      await api(page, 'holdAction', 'fire', false);
    }
  }
  await api(page, 'holdAction', 'fire', false);
}

/** Hold E at the heart until harvested (real held interact). */
async function channel(page: Page, worldId: string, shot?: string): Promise<CSnap> {
  await api(page, 'approachHeart', 1.8);
  await api(page, 'holdAction', 'interact', true);
  try {
    if (shot) {
      await waitFor(page, (x) => (x.contract.encounter?.channel ?? 0) > 1.1, 20_000, 'channel progress');
      await page.screenshot({ path: `${SHOTS}/${shot}` });
    }
    return await waitFor(page, (x) => heartOf(x, worldId).harvested, 30_000, 'harvest');
  } finally {
    await api(page, 'holdAction', 'interact', false);
  }
}

async function beginEncounter(page: Page, worldId: string): Promise<CSnap> {
  await api(page, 'approachHeart', 1.8);
  await page.waitForTimeout(150);
  await api(page, 'tapAction', 'interact');
  return waitFor(page, (x) => x.contract.encounter?.worldId === worldId, 10_000, 'encounter start');
}

test.describe.serial('M5 contract: hearts, extraction, escape, results', () => {
  let page: Page;
  let watch: { problems: string[] };
  let hearts: string[] = [];

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    watch = watchPage(page);
    await gotoTitle(page);
    await waitForHooks(page);
    const mode = await startRun(page, { seed: 'CONTRACT-7', difficulty: 'easy' });
    if (mode === 'real') {
      await releaseCapture(page);
      await waitForOverlay(page, 'pause');
    }
    await api(page, 'simulateCapture', true);
    await waitFor(page, (x) => x.simulating && !!x.belt?.ready && x.contract.hearts.length === 3, 30_000, 'belt + hearts');
    await api(page, 'setInvulnerable', true);
    hearts = (await s(page)).contract.hearts.map((h) => h.worldId);
  });

  test.afterAll(async () => {
    await page.close();
  });

  test('E07: tendrils, waves, channel, harvest → tier, story, objective, network', async () => {
    test.setTimeout(240_000);
    const first = await s(page);
    expect(first.ui.contract.objective).toBe('RECOVER 3 CORES • 0/3');
    expect(first.ui.contract.detail).toMatch(/NEAREST HEART: .+ — \d JUMPS?/);
    const h1 = hearts[0]!;
    expect(await api(page, 'warpTo', h1)).toBe(true);
    await waitFor(page, (x) => x.travel?.activeWorldId === h1, 10_000, 'arrive heart 1');
    // Shielded: the heart takes no weapon damage, the prompt explains the shield.
    await api(page, 'approachHeart', 1.2);
    const shielded = await waitFor(page, (x) => x.contract.prompt?.kind === 'heartLocked', 10_000, 'shielded prompt');
    expect(shielded.contract.prompt!.main).toBe('HEART SHIELDED');
    expect(shielded.ui.contract.detail).toContain('CUT THE TENDRILS 0/2');
    await api(page, 'holdAction', 'fire', true);
    await page.waitForTimeout(500);
    await api(page, 'holdAction', 'fire', false);
    await api(page, 'tapAction', 'interact');
    await page.waitForTimeout(200);
    expect((await s(page)).contract.encounter).toBeNull();
    // Orbit-scale framing of the shielded heart (membrane, arcs, halo).
    const hb = heartOf(shielded, h1);
    const up = norm(sub(hb.base, (shielded.belt!.worlds.find((w) => w.id === h1)!.center)));
    await api(page, 'frameAt', add(hb.base, add(scale(up, 3.2), scale(perp(up), 7.5))), add(hb.base, scale(up, 1.6)), up);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/m5-heart-shielded.png` });
    await api(page, 'frameAt', null);

    // Cut both tendrils with the real weapon: 10 M each, shield collapses.
    const before = await s(page);
    await cutTendrils(page, h1);
    const exposed = await waitFor(page, (x) => heartOf(x, h1).status === 'exposed', 5_000, 'exposed');
    expect(exposed.gameplay.earned).toBeGreaterThanOrEqual(before.gameplay.earned);

    // E → encounter (real input); launch locked with the reason; +8 alarm etc.
    await api(page, 'approachHeart', 1.8);
    const ready = await waitFor(page, (x) => x.contract.prompt?.kind === 'heart', 10_000, 'begin prompt');
    expect(ready.ui!.travelPrompt).toContain('E — BEGIN EXTRACTION');
    await page.screenshot({ path: `${SHOTS}/m5-heart-exposed.png` });
    const started = await beginEncounter(page, h1);
    expect(started.contract.encounter!.ordinal).toBe(0);
    expect(started.contract.encounter!.waves).toBe(2);
    expect(started.travel!.locked).toBe(true);
    expect(started.travel!.lockReason).toContain('HEART ENCOUNTER IN PROGRESS');
    const tel = await waitFor(page, (x) => /WAVE 1\/2/.test(x.ui.contract.status), 5_000, 'wave HUD');
    // Chunk 12: the heart-battle layer takes over while the encounter runs.
    await waitFor(page, (x) => x.audio.music.state === 'heart', 3_000, 'music: heart');
    expect(tel.ui.contract.status).toMatch(/WAVE 1\/2 (INCOMING|· \d HOSTILES? LEFT)/);
    // Wave 1 with the real weapon; the HUD counts only required creatures.
    const fighting = await waitFor(page, (x) => x.contract.encounter?.stage === 'fighting' && x.contract.encounter.members.length > 0, 15_000, 'wave 1 spawned');
    expect(fighting.contract.encounter!.species.every((sp) => sp === 'skitter')).toBe(true);
    await page.screenshot({ path: `${SHOTS}/m5-heart-wave.png` });
    await clearWaves(page, 'fire');
    const ch = await waitFor(page, (x) => x.contract.encounter?.stage === 'channel', 10_000, 'channel stage');
    expect(ch.audio.music.state).toBe('channel');
    expect(ch.contract.stats.wavesCleared).toBe(2);
    expect(ch.travel!.locked).toBe(true);
    // Hold E 2.2 s at the heart (screenshot mid-channel), harvest.
    const earned0 = (await s(page)).gameplay.earned;
    const done = await channel(page, h1, 'm5-heart-channel.png');
    const h = heartOf(done, h1);
    expect(h.harvested).toBe(true);
    expect(h.ordinal).toBe(0);
    expect(h.coreSolid).toBe(false);
    expect(done.gameplay.earned - earned0).toBeGreaterThanOrEqual(80);
    expect(done.gameplay.hostility.tier).toBe(1);
    expect(done.travel!.locked).toBe(false);
    expect(done.contract.encounter).toBeNull();
    const told = await waitFor(page, (x) => x.ui.contract.story.length > 0, 5_000, 'story message');
    expect(told.ui.contract.story).toBe('BIOLOGICAL SIGNAL DETECTED. ALL BODIES RESPONDING.');
    expect(told.ui.contract.objective).toBe('FUNGAL HEARTS • 1/3');
    expect(told.ui!.hostility.banner).toContain('GLOBAL RESPONSE: AWARE');
    // Global pulse leaving the harvested world (belt framing a moment after the harvest).
    await api(page, 'frameCamera', 'belt');
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${SHOTS}/m5-global-pulse.png` });
    await api(page, 'frameCamera', null);
    // Husk close-up.
    await api(page, 'frameAt', add(h.base, add(scale(up, 2.6), scale(perp(up), 6))), add(h.base, scale(up, 1.4)), up);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/m5-heart-husk.png` });
    await api(page, 'frameAt', null);
    // A harvested heart is never interactable again.
    await api(page, 'approachHeart', 1.0);
    await api(page, 'tapAction', 'interact');
    await page.waitForTimeout(250);
    const after = await s(page);
    expect(after.contract.encounter).toBeNull();
    expect(after.contract.prompt).toBeNull();
    expect(after.contract.stats.harvests).toBe(1);
    // Return to the prior world: the network shows the changed tier and dims around the harvest.
    expect(await api(page, 'warpTo', 'S')).toBe(true);
    const back = await waitFor(page, (x) => x.travel?.activeWorldId === 'S' && (x.network?.dim ?? 0) > 0.15, 15_000, 'network changed');
    expect(back.network!.targetTier).toBe(1);
    expect(back.ui.contract.detail).toMatch(/NEAREST HEART/);
    expect(watch.problems).toEqual([]);
  });

  test('E08: abort/retry, hearts 2–3, extraction holdout, boarding, escape, victory results, next run', async () => {
    test.setTimeout(420_000);
    // Heart 2 (second ordinal): abort once mid-waves, then retry — slots never pay twice.
    const h2 = hearts[1]!;
    await api(page, 'warpTo', h2);
    await waitFor(page, (x) => x.travel?.activeWorldId === h2, 10_000, 'arrive heart 2');
    await cutTendrils(page, h2);
    const st = await beginEncounter(page, h2);
    expect(st.contract.encounter!.ordinal).toBe(1);
    expect(st.contract.encounter!.waves).toBe(3);
    await waitFor(page, (x) => x.contract.encounter?.stage === 'fighting' && x.contract.encounter.members.length > 0, 15_000, 'h2 wave 1');
    await api(page, 'approachHeart', 1.0);
    await api(page, 'tapAction', 'interact');
    const armed = await waitFor(page, (x) => x.contract.abortConfirm > 0, 5_000, 'abort armed');
    expect(armed.contract.prompt!.main).toContain('CONFIRM ABORT');
    await api(page, 'tapAction', 'interact');
    const aborted = await waitFor(page, (x) => x.contract.encounter === null, 5_000, 'aborted');
    expect(heartOf(aborted, h2).status).toBe('exposed');
    expect(heartOf(aborted, h2).tendrils).toEqual([true, true]);
    expect(aborted.travel!.locked).toBe(false);
    // Retry: same composition; the already-claimed wave-1 slots carry no currency now.
    await beginEncounter(page, h2);
    await waitFor(page, (x) => x.contract.encounter?.stage === 'fighting' && x.contract.encounter.members.length > 0, 15_000, 'retry wave 1');
    await clearWaves(page, 'damage');
    const retried = await s(page);
    expect(retried.contract.stats.unpaidSpawns).toBeGreaterThan(0);
    await channel(page, h2);
    // Heart 3 (third ordinal: Nodekeeper wave).
    const h3 = hearts[2]!;
    await api(page, 'warpTo', h3);
    await waitFor(page, (x) => x.travel?.activeWorldId === h3, 10_000, 'arrive heart 3');
    await cutTendrils(page, h3);
    const st3 = await beginEncounter(page, h3);
    expect(st3.contract.encounter!.ordinal).toBe(2);
    await clearWaves(page, 'damage');
    const three = await channel(page, h3);
    expect(three.contract.harvested).toBe(3);
    expect(three.gameplay.hostility.tier).toBe(3);
    const critical = await waitFor(page, (x) => x.ui.contract.story === 'NETWORK RESPONSE: CRITICAL. EXTRACTION BEACON ACTIVE.' || x.contract.story.length === 3, 8_000, 'critical story');
    expect(critical.contract.story).toEqual(['BIOLOGICAL SIGNAL DETECTED. ALL BODIES RESPONDING.', 'CLASSIFICATION ERROR: BELT IS A SINGLE ORGANISM.', 'NETWORK RESPONSE: CRITICAL. EXTRACTION BEACON ACTIVE.']);
    expect(critical.contract.extraction.status).toBe('ready');
    const xid = critical.contract.extraction.worldId!;
    expect(critical.travel!.guideTarget).toBe(xid);
    expect(critical.ui.contract.detail).toContain('EXTRACTION BEACON ACTIVE');

    // Extraction world: beacon → arming → holdout (Easy 35 s) → shuttle → board → escape.
    await api(page, 'warpTo', xid);
    await waitFor(page, (x) => x.travel?.activeWorldId === xid, 10_000, 'arrive extraction');
    await api(page, 'approachExtraction', 'beacon', 0.5);
    const atBeacon = await waitFor(page, (x) => x.contract.prompt?.kind === 'beacon', 10_000, 'beacon prompt');
    expect(atBeacon.ui!.travelPrompt).toContain('ACTIVATE EXTRACTION BEACON');
    await api(page, 'tapAction', 'interact');
    await waitForPhase(page, 'extraction', 10_000);
    const hold = await waitFor(page, (x) => x.contract.extraction.status === 'holdout', 10_000, 'holdout');
    await waitFor(page, (x) => x.audio.music.state === 'holdout' || x.audio.music.state === 'countdown', 3_000, 'music: holdout');
    expect(hold.contract.extraction.holdoutSeconds).toBe(35);
    expect(hold.travel!.locked).toBe(true);
    expect(hold.travel!.lockReason).toContain('CONTRACT LOCKED');
    expect(hold.contract.terminalsLocked).toBe(true);
    await waitFor(page, (x) => /EXTRACTION IN \d+s/.test(x.ui.contract.status), 5_000, 'countdown HUD');
    // Keep the holdout lean: wildlife removed through the real DamageSystem as it arrives.
    let shot = false;
    for (;;) {
      const x = await s(page);
      if (x.contract.extraction.status === 'open') break;
      if (x.phase === 'defeat') throw new Error('died during holdout');
      for (const e of x.gameplay.enemies) if (e.state !== 'death' && e.state !== 'spawn' && Math.random() < 0.5) await api(page, 'damageEnemy', e.id, 5000);
      if (!shot && x.contract.extraction.descent > 0.55) {
        shot = true;
        const b = x.contract.extraction.beacon!;
        const center = x.belt!.worlds.find((w) => w.id === xid)!.center;
        const bu = norm(sub(b, center));
        await api(page, 'frameAt', add(b, add(scale(bu, 4.5), scale(perp(bu), 13))), add(b, scale(bu, 6)), bu);
        await page.waitForTimeout(200);
        await page.screenshot({ path: `${SHOTS}/m5-extraction-holdout.png` });
        await api(page, 'frameAt', null);
      }
      await page.waitForTimeout(250);
    }
    const open = await s(page);
    expect(open.contract.extraction.stats.waves).toBeGreaterThanOrEqual(3);
    expect(open.phase).toBe('extraction');
    await api(page, 'approachExtraction', 'shuttle', 0.6);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/m5-shuttle-ramp.png` });
    await waitFor(page, (x) => x.contract.prompt?.kind === 'shuttle', 10_000, 'board prompt');
    await api(page, 'tapAction', 'interact');
    await waitForPhase(page, 'escape', 10_000);
    const esc = await s(page);
    expect(esc.contract.immune).toBe(true);
    // The director reads the phase on the next frame.
    await waitFor(page, (x) => x.audio.music.state === 'escape', 2_000, 'music: escape');
    expect(esc.simulating).toBe(false);
    const ticks = esc.sessionTicks;
    await waitFor(page, (x) => x.results.escapeTime > 1.5, 15_000, 'escape lift-off');
    await page.screenshot({ path: `${SHOTS}/m5-escape-liftoff.png` });
    await waitFor(page, (x) => x.results.escapeTime > 3.2, 15_000, 'escape mid');
    await page.screenshot({ path: `${SHOTS}/m5-escape.png` });
    await expect(page.locator('.escape-text')).toHaveText('CONTRACT COMPLETE. ORGANISM STATUS: UNKNOWN.');
    await waitForPhase(page, 'victory', 15_000);
    const vic = await s(page);
    expect(vic.sessionTicks).toBe(ticks);
    // Success sting on the music bus; the score drops out for the results.
    expect(vic.audio.music.stings).toBeGreaterThanOrEqual(1);
    expect(vic.audio.music.state).toBe('results');
    expect(vic.audio.loops).toBe(0);
    const r = vic.results.results!;
    expect(r.victory).toBe(true);
    expect(r.hearts).toBe(3);
    expect(r.difficulty).toBe('easy');
    expect(r.seedLabel).toBe('CONTRACT-7');
    expect(r.score).toBe(3000 + r.kills * 10 + r.currencyEarned * 2 + 2000 + Math.max(0, 1200 - Math.floor(r.activeSeconds)));
    expect(vic.results.outcome!.debug).toBe(true);
    await expect(page.getByRole('heading', { name: 'CONTRACT COMPLETE' })).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/m5-victory-results.png` });
    // Next run: New Belt → a new seed, fresh session, briefing → play.
    const oldSession = vic.sessionId;
    await page.getByRole('button', { name: 'NEW BELT' }).click();
    await waitForPhase(page, 'briefing', 10_000);
    const next = await s(page);
    expect(next.sessionId).not.toBe(oldSession);
    expect(next.liveSessions).toBe(1);
    expect(next.contract.harvested).toBe(0);
    expect(next.results.results).toBeNull();
    expect(next.runtimeErrors).toEqual([]);
    expect(watch.problems).toEqual([]);
  });
});

// ---- tiny vector helpers (test-side framing only)
type V = [number, number, number];
function sub(a: readonly number[], b: readonly number[]): V { return [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!]; }
function add(a: readonly number[], b: readonly number[]): V { return [a[0]! + b[0]!, a[1]! + b[1]!, a[2]! + b[2]!]; }
function scale(a: readonly number[], k: number): V { return [a[0]! * k, a[1]! * k, a[2]! * k]; }
function norm(a: readonly number[]): V { const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1; return [a[0]! / l, a[1]! / l, a[2]! / l]; }
function perp(u: readonly number[]): V { const t: V = Math.abs(u[1]!) < 0.9 ? [u[2]!, 0, -u[0]!] : [0, -u[2]!, u[1]!]; return norm(t); }
