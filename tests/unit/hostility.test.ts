/**
 * U11 (chunk 09) — local alarm, global tier, spawn director, spore pods, vein nodes, hazard pools.
 */
import { describe, expect, it } from 'vitest';
import { InputState } from '../../src/app/InputState';
import { Gameplay } from '../../src/app/Gameplay';
import { alarmBand, alarmLabel, clampAlarm, decayAlarm, GlobalHostility, initialAlarm, LocalAlarm, offworldAlarm } from '../../src/combat/Hostility';
import { budgetRate, populationCap, spawnCost, SpawnDirector, speciesUnlocked, VEIN_BUDGET } from '../../src/combat/SpawnDirector';
import { HAZARD, HazardSystem } from '../../src/combat/HazardSystem';
import { MAX_DETONATIONS_PER_TICK } from '../../src/combat/EnvironmentSystem';
import { SpawnAnchors } from '../../src/combat/SpawnAnchors';
import { DIFFICULTIES } from '../../src/config/difficulty';
import { ENEMIES, ENVIRONMENT } from '../../src/config/enemies';
import { ALARM, DIRECTOR } from '../../src/config/hostility';
import { Rng } from '../../src/math/seededRandom';
import { addScaled, v3, type V3 } from '../../src/math/vec3';
import { PlayerController } from '../../src/player/PlayerController';
import { PlayerVitals } from '../../src/player/PlayerVitals';
import { generatePlanet, type PlanetData, type PlanetSpec } from '../../src/world/Planet';
import { DT, enemyWorld, freshPlanet, spawnFootOf, surfaceFrom } from './enemyHarness';

function alarmRig(initial: number) {
  const st = { a: initial };
  const al = new LocalAlarm(() => st.a, (v) => (st.a = v));
  const quiet = { firing: false, mining: false, encounter: false, tier: 0 };
  return { st, al, quiet };
}

describe('local alarm (§8.3)', () => {
  it('initial values by role, clamp 0–100, bands with labels', () => {
    expect(initialAlarm('start')).toBe(0);
    expect(initialAlarm('resource')).toBe(10);
    expect(initialAlarm('heart')).toBe(20);
    expect(clampAlarm(-5)).toBe(0);
    expect(clampAlarm(140)).toBe(100);
    expect(clampAlarm(Number.NaN)).toBe(0);
    expect([0, 24, 25, 49, 50, 74, 75, 100].map(alarmBand)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect([10, 30, 60, 90].map(alarmLabel)).toEqual(['DORMANT', 'ALERT', 'AGITATED', 'HOSTILE']);
    const r = alarmRig(95);
    r.al.add(ALARM.depletionGain.rare, 'depletion');
    expect(r.st.a).toBe(100);
    r.al.add(-200, 'vein');
    expect(r.st.a).toBe(0);
  });

  it('decays 2/s only after 8 s of quiet, to the tier floor, never raising it', () => {
    const r = alarmRig(40);
    for (let i = 0; i < 60 * 8; i++) r.al.tick(DT, r.quiet);
    expect(r.st.a).toBeCloseTo(40, 6);
    for (let i = 0; i < 60 * 5; i++) r.al.tick(DT, r.quiet);
    expect(r.st.a).toBeCloseTo(30, 1);
    // Tier 2 floor = 16.
    for (let i = 0; i < 60 * 30; i++) r.al.tick(DT, { ...r.quiet, tier: 2 });
    expect(r.st.a).toBeCloseTo(16, 6);
    // Below the floor: decay never raises it.
    const low = alarmRig(5);
    for (let i = 0; i < 60 * 30; i++) low.al.tick(DT, { ...low.quiet, tier: 3 });
    expect(low.st.a).toBe(5);
    expect(decayAlarm(10, 100, 24)).toBe(10);
    // Mining / firing / encounters reset the quiet timer.
    const m = alarmRig(50);
    for (let i = 0; i < 60 * 20; i++) m.al.tick(DT, { ...m.quiet, mining: i % 400 === 0 });
    expect(m.st.a).toBeGreaterThan(49);
    const enc = alarmRig(50);
    for (let i = 0; i < 60 * 20; i++) enc.al.tick(DT, { ...enc.quiet, encounter: true });
    expect(enc.st.a).toBe(50);
  });

  it('+3 per 5 s of SUSTAINED combat (not per shot); isolated shots add nothing', () => {
    const r = alarmRig(10);
    // 8 shots/s for 10.1 s → two windows → +6 (one tick of combat time per tick).
    for (let i = 0; i < Math.round(60 * 10.1); i++) r.al.tick(DT, { ...r.quiet, firing: i % 8 === 0 });
    expect(r.st.a).toBeCloseTo(16, 6);
    const s = alarmRig(10);
    // One shot every 3 s for a minute: combat never sustained beyond 1.25 s per shot.
    for (let i = 0; i < 60 * 60; i++) s.al.tick(DT, { ...s.quiet, firing: i % 180 === 0 });
    expect(s.st.a).toBe(10);
  });

  it('heart arena floor 35 holds while active; inactive worlds decay by run time away', () => {
    const r = alarmRig(20);
    r.al.arenaFloor = ALARM.heartArenaFloor;
    for (let i = 0; i < 60 * 30; i++) r.al.tick(DT, r.quiet);
    expect(r.st.a).toBe(35);
    r.al.arenaFloor = null;
    expect(offworldAlarm(60, 8, 0)).toBe(60);
    expect(offworldAlarm(60, 18, 0)).toBeCloseTo(40, 6);
    expect(offworldAlarm(60, 1000, 2)).toBe(16);
    expect(offworldAlarm(10, 1000, 3)).toBe(10);
  });
});

describe('global hostility (§8.4)', () => {
  it('tier is monotonic, capped at 3, explains the cause, only test hook can lower it', () => {
    const h = new GlobalHostility();
    const seen: number[] = [];
    h.onChange((c) => seen.push(c.tier));
    expect(h.advanceTier('heart', 'A')).toBe(true);
    expect(h.raiseTo(0, 'x')).toBe(false);
    expect(h.tier).toBe(1);
    h.advanceTier('heart', 'B');
    h.advanceTier('heart', 'D');
    expect(h.advanceTier('heart', 'E')).toBe(false);
    expect(h.tier).toBe(3);
    expect(h.info.label).toBe('CRITICAL');
    expect(seen).toEqual([1, 2, 3]);
    expect(h.history[0]!.worldId).toBe('A');
    h.debugSetTier(1);
    expect(h.tier).toBe(1);
  });

  it('only NEW spawns get the tier multipliers (HP rounded once with difficulty)', () => {
    const pl = freshPlanet(4242);
    const player = new PlayerController({ id: pl.spec.id, collision: pl.collision });
    player.spawn(spawnFootOf(pl), pl.layout.spawn.forward);
    const g = new Gameplay(pl, player, PlayerVitals.forDifficulty(DIFFICULTIES.hard), 4242, DIFFICULTIES.hard);
    g.ambientSpawning = false;
    const at = surfaceFrom(pl, player.position, 8, 1);
    const a = g.enemies.spawn('bulwark', addScaled(v3(), at, player.up, 1), { emerge: false })!;
    expect(a.target.maxHp).toBe(Math.round(180 * 1.2));
    g.heartHarvested('A');
    g.heartHarvested('B');
    const b = g.enemies.spawn('bulwark', addScaled(v3(), surfaceFrom(pl, player.position, 9, 2), player.up, 1), { emerge: false })!;
    expect(b.target.maxHp).toBe(Math.round(180 * 1.2 * 1.2));
    expect(b.damageScale).toBeCloseTo(1.25 * 1.16, 9);
    expect(a.target.maxHp).toBe(216);
    expect(a.target.hp).toBe(216);
    expect(g.feedback.filter((f) => f.type === 'globalTier').length).toBe(2);
  });
});

describe('spawn director rules (§8.5)', () => {
  it('budget formula, costs, population cap clamp 6–18 (difficulty-adjusted), unlocks', () => {
    // Spec §8.5 formula shape with the chunk 14a balance values (0.10 / 0.32 / 0.11).
    expect(budgetRate(0, 0, 1)).toBeCloseTo(0.1, 9);
    expect(budgetRate(100, 3, 1)).toBeCloseTo(0.1 + 0.32 + 0.33, 9);
    expect(budgetRate(50, 1, 1.25)).toBeCloseTo((0.1 + 0.16 + 0.11) * 1.25, 9);
    expect(budgetRate(50, 1, 1, 0.25)).toBeCloseTo((0.1 + 0.16 + 0.11) * 0.75, 9);
    expect(budgetRate(50, 1, 1, 0.9)).toBeCloseTo((0.1 + 0.16 + 0.11) * 0.5, 9);
    expect(['skitter', 'sporeling', 'leaper', 'bulwark', 'nodekeeper'].map((s) => spawnCost(s as never))).toEqual([1, 2, 3, 4, 8]);
    expect(populationCap(0, 0)).toBe(6);
    expect(populationCap(34, 0)).toBe(6);
    expect(populationCap(35, 0)).toBe(7);
    expect(populationCap(100, 3)).toBe(17);
    expect(populationCap(100, 4)).toBe(18);
    expect(populationCap(0, 0, 0.8)).toBe(5);
    expect(populationCap(100, 3, 1.15)).toBe(20);
    expect(populationCap(100, 3, 5)).toBe(DIRECTOR.hardCap);
    expect(speciesUnlocked('sporeling', 0, 24, false)).toBe(false);
    expect(speciesUnlocked('sporeling', 0, 25, false)).toBe(true);
    expect(speciesUnlocked('sporeling', 0, 0, true)).toBe(true);
    expect(speciesUnlocked('leaper', 0, 100, true)).toBe(false);
    expect(speciesUnlocked('leaper', 1, 0, false)).toBe(true);
    expect(speciesUnlocked('bulwark', 1, 100, false)).toBe(false);
    expect(speciesUnlocked('bulwark', 2, 0, false)).toBe(true);
    expect(speciesUnlocked('nodekeeper', 2, 100, true)).toBe(false);
    expect(speciesUnlocked('nodekeeper', 3, 0, false)).toBe(true);
  });

  function directorRig(role: 'start' | 'resource' | 'heart' | 'extraction', seed = 12345) {
    const w = enemyWorld(seed);
    const d = new SpawnDirector(w.sys, new SpawnAnchors(w.pl), new Rng(seed), { role, spawnRate: 1, populationScale: 1 });
    const P = w.sys.player;
    const base = { alarm: 10, tier: 0, depleted: 1, playerHp: 100, healNearby: false, canSpawn: true, grace: false, playerFoot: P.foot, playerEye: P.eye, viewDir: P.forward };
    return { w, d, base };
  }

  it('initial ambient groups per role (resource 2–3, heart 3–4 with a sporeling, extraction 2), after the re-entry grace', () => {
    for (const [role, lo, hi] of [['resource', 2, 3], ['heart', 3, 4], ['extraction', 2, 2]] as const) {
      const { w, d, base } = directorRig(role);
      for (let i = 0; i < 60 * 2; i++) {
        d.tick(DT, { ...base, grace: true });
        w.step();
      }
      expect(w.sys.stats.spawned).toBe(0);
      d.tick(DT, base);
      expect(w.sys.stats.spawned).toBeGreaterThanOrEqual(lo);
      expect(w.sys.stats.spawned).toBeLessThanOrEqual(hi);
      expect(w.sys.enemies.every((e) => !e.aggro)).toBe(true);
      if (role === 'heart') expect(w.sys.enemies.some((e) => e.species === 'sporeling')).toBe(true);
      expect(d.stage).toBe('active');
    }
  });

  it('spends at most every 1.5 s, never exceeds cap − reserved, quiet when budget is low', () => {
    const { w, d, base } = directorRig('resource');
    d.tick(DT, base); // initial group
    const spawnTimes: number[] = [];
    let last = w.sys.stats.spawned;
    let peak = 0;
    d.reserveSlots('wave', 3);
    for (let i = 0; i < 60 * 240; i++) {
      d.tick(DT, { ...base, alarm: 90, tier: 2 });
      w.step();
      if (w.sys.stats.spawned > last) {
        spawnTimes.push(i * DT);
        last = w.sys.stats.spawned;
      }
      peak = Math.max(peak, w.sys.aliveCount);
    }
    expect(peak).toBeLessThanOrEqual(populationCap(90, 2) - 3);
    const uniq = [...new Set(spawnTimes.map((t) => Math.round(t * 1000)))].map((x) => x / 1000);
    for (let i = 1; i < uniq.length; i++) expect(uniq[i]! - uniq[i - 1]!).toBeGreaterThanOrEqual(DIRECTOR.spendIntervalSeconds - 1e-6);
    expect(d.budget).toBeLessThanOrEqual(DIRECTOR.budgetMax);
    // Low budget (alarm 0, tier 0): 0.12/s → first paid spawn needs ≥ ~8 s of quiet.
    const q = directorRig('resource', 777);
    q.d.tick(DT, { ...q.base, alarm: 0 });
    const after = q.w.sys.stats.spawned;
    for (let i = 0; i < 60 * 7; i++) q.d.tick(DT, { ...q.base, alarm: 0 });
    expect(q.w.sys.stats.spawned).toBe(after);
  });

  it('elite only at critical, max one ambient elite; species unlocks honoured over a long run', () => {
    const { w, d, base } = directorRig('resource', 99);
    d.tick(DT, base);
    const seen = new Set<string>();
    let elitesPeak = 0;
    for (let i = 0; i < 60 * 200; i++) {
      d.tick(DT, { ...base, alarm: 80, tier: 1 });
      w.step();
      for (const e of w.sys.enemies) seen.add(e.species);
      // Kill everything that emerged to keep the director spending.
      if (i % 120 === 0) for (const e of w.sys.enemies) if (e.state !== 'death' && e.state !== 'spawn') w.damage.request({ source: 't', sourceKind: 'weapon', targetId: e.id, amount: 9999, position: e.foot });
    }
    expect(seen.has('bulwark')).toBe(false);
    expect(seen.has('nodekeeper')).toBe(false);
    expect(seen.has('leaper')).toBe(true);
    for (let i = 0; i < 60 * 400; i++) {
      d.tick(DT, { ...base, alarm: 90, tier: 3 });
      w.step();
      elitesPeak = Math.max(elitesPeak, w.sys.enemies.filter((e) => e.species === 'nodekeeper' && e.state !== 'death').length);
      for (const e of w.sys.enemies) seen.add(e.species);
      if (i % 120 === 0) for (const e of w.sys.enemies) if (e.state !== 'death' && e.state !== 'spawn' && e.species !== 'nodekeeper') w.damage.request({ source: 't', sourceKind: 'weapon', targetId: e.id, amount: 9999, position: e.foot });
    }
    expect(seen.has('nodekeeper')).toBe(true);
    expect(elitesPeak).toBe(1);
  });

  it('encounter queue spawns regardless of freeze/grace/mercy/cap and substitutes at the hard cap', () => {
    const { w, d, base } = directorRig('resource');
    d.freezeAmbient('heart', true);
    d.reserveSlots('heart', 4);
    const got: { id: string; sub: boolean }[] = [];
    for (let i = 0; i < 4; i++) d.enqueue({ key: 'heart', species: i === 3 ? 'bulwark' : 'skitter', onSpawn: (e, sub) => got.push({ id: e.id, sub }) });
    for (let i = 0; i < 60 * 3; i++) {
      d.tick(DT, { ...base, grace: true, playerHp: 10 });
      w.step();
    }
    expect(got.length).toBe(4);
    expect(got.every((g) => !g.sub)).toBe(true);
    // Frozen: no ambient spawns even after a long time, and no budget gain.
    const b0 = d.budget;
    for (let i = 0; i < 60 * 20; i++) d.tick(DT, base);
    expect(w.sys.stats.spawned).toBe(4);
    expect(d.budget).toBe(b0);
    // Fill to the hard cap, then a scripted request adopts an ambient creature.
    const P = w.sys.player;
    let k = 0;
    while (w.sys.aliveCount < w.sys.hardCap && k++ < 200) w.sys.spawn('skitter', addScaled(v3(), surfaceFrom(w.pl, P.foot, 10 + (k % 10), k), P.up, 1), { emerge: false });
    expect(w.sys.aliveCount).toBe(24);
    d.enqueue({ key: 'heart', species: 'leaper', onSpawn: (e, sub) => got.push({ id: e.id, sub }) });
    d.tick(DT, base);
    expect(got.length).toBe(5);
    expect(got[4]!.sub).toBe(true);
    expect(d.isEncounterOwned(got[4]!.id)).toBe(true);
    expect(w.sys.aliveCount).toBe(24);
    d.releaseSlots('heart');
    d.freezeAmbient('heart', false);
    expect(d.reservedSlots).toBe(0);
    expect(d.frozen).toBe(false);
  });

  it('low-HP mercy: HP < 25 without heal nearby delays ambient spawns 6 s, once per 45 s', () => {
    const { w, d, base } = directorRig('resource');
    d.tick(DT, base);
    d.budget = 12;
    d.tick(DT, { ...base, playerHp: 20 });
    expect(d.mercyDelay).toBeCloseTo(6, 6);
    const n0 = w.sys.stats.spawned;
    for (let i = 0; i < 60 * 5.5; i++) d.tick(DT, { ...base, playerHp: 20, alarm: 100 });
    expect(w.sys.stats.spawned).toBe(n0);
    for (let i = 0; i < 60 * 3; i++) d.tick(DT, { ...base, playerHp: 20, alarm: 100 });
    expect(w.sys.stats.spawned).toBeGreaterThan(n0);
    expect(d.counters.mercyDelays).toBe(1);
    expect(d.mercyCooldown).toBeGreaterThan(30);
    // Heal pickup nearby → no mercy delay.
    const h = directorRig('resource', 4);
    h.d.tick(DT, h.base);
    h.d.tick(DT, { ...h.base, playerHp: 20, healNearby: true });
    expect(h.d.mercyDelay).toBe(0);
  });

  it('vein reduction −25 % for 45 s per node, capped at 50 %; frozen state persists', () => {
    const { d } = directorRig('resource');
    d.addVeinReduction();
    expect(d.veinReduction).toBe(VEIN_BUDGET.reduction);
    d.addVeinReduction();
    d.addVeinReduction();
    expect(d.veinReduction).toBe(VEIN_BUDGET.cap);
    const saved = d.state;
    const { d: d2 } = directorRig('resource');
    d2.setState(saved);
    expect(d2.veinReduction).toBe(0.5);
    for (let i = 0; i < 60 * 46; i++) d2.tick(DT, { alarm: 0, tier: 0, depleted: 0, playerHp: 100, healNearby: false, canSpawn: false, grace: false, playerFoot: v3(), playerEye: v3(), viewDir: v3(0, 0, 1) });
    expect(d2.veinReduction).toBe(0);
  });
});

describe('hazard pools (§7.3)', () => {
  it('cap 6, merge instead of carpets, 4–6 s life, 8 HP/s with one tick cooldown per target', () => {
    const hz = new HazardSystem();
    const up = v3(0, 1, 0);
    for (let i = 0; i < 10; i++) hz.add(v3(i * 5, 0, 0), up, 'test');
    expect(hz.pools.length).toBe(6);
    expect(hz.stats.refused).toBe(4);
    for (const p of hz.pools) {
      expect(p.life).toBeGreaterThanOrEqual(ENVIRONMENT.hazardPool.minSeconds);
      expect(p.life).toBeLessThanOrEqual(ENVIRONMENT.hazardPool.maxSeconds);
    }
    const hz2 = new HazardSystem();
    hz2.add(v3(0, 0, 0), up, 't');
    hz2.add(v3(0.5, 0, 0), up, 't');
    hz2.add(v3(1.2, 0, 0), up, 't');
    expect(hz2.pools.length).toBe(1);
    // Overlapping pools around the player do not stack damage: 8 HP/s total.
    const hz3 = new HazardSystem();
    hz3.add(v3(0, 0, 0), up, 't');
    hz3.add(v3(2, 0, 0), up, 't');
    let dmg = 0;
    let calls = 0;
    const target = { foot: v3(1, 0, 0), up, alive: true };
    for (let i = 0; i < 60 * 3; i++) hz3.tick(DT, target, (a) => { dmg += a; calls++; });
    // Armed after 0.35 s → ~2.65 s inside → ~21 HP, ticks every 0.5 s.
    expect(dmg).toBeGreaterThanOrEqual(8 * 2.5 - 4);
    expect(dmg).toBeLessThanOrEqual(8 * 3);
    expect(calls).toBeLessThanOrEqual(Math.ceil(3 / HAZARD.tickSeconds));
    for (let i = 0; i < 60 * 7; i++) hz3.tick(DT, target, () => {});
    expect(hz3.pools.length).toBe(0);
  });
});

/** A resource-world planet (has vein nodes and 4–6 pods). */
function resourcePlanet(seed = 3131): PlanetData {
  const spec: PlanetSpec = { id: 'G', templateKey: 'G', role: 'resource', name: 'Test', radius: 24, seed, center: v3(0, 0, 0), padCount: 2 };
  return generatePlanet(spec);
}

function gameplayOn(pl: PlanetData) {
  const player = new PlayerController({ id: pl.spec.id, collision: pl.collision });
  player.spawn(spawnFootOf(pl), pl.layout.spawn.forward);
  const vitals = PlayerVitals.forDifficulty(DIFFICULTIES.normal);
  const g = new Gameplay(pl, player, vitals, 99, DIFFICULTIES.normal);
  g.worldStates.initBelt([{ id: pl.spec.id, role: pl.spec.role }]);
  g.ambientSpawning = false;
  const input = new InputState();
  input.setCaptured(true);
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) g.tick(DT, input.consumeTick(), true);
  };
  return { g, player, vitals, tick };
}

describe('spore pods and vein nodes (§7.3)', () => {
  it('pod blast: 45 with falloff to enemies in 4 m, chains once with 0.12 s delay, capped per tick', () => {
    const pl = resourcePlanet();
    const { g, tick } = gameplayOn(pl);
    const env = g.environment;
    expect(env.pods.length).toBeGreaterThanOrEqual(4);
    const pod = env.pods[0]!;
    // Two enemies near the pod, one far.
    const near = g.enemies.spawn('bulwark', addScaled(v3(), surfaceFrom(pl, pod.base, 1.5, 0), pod.up, 1), { emerge: false })!;
    const far = g.enemies.spawn('skitter', addScaled(v3(), surfaceFrom(pl, pod.base, 7, 1), pod.up, 1), { emerge: false })!;
    // A second pod placed artificially close? Use real pods: count which are within 4 m.
    g.damage.request({ source: 'rivetCarbine', sourceKind: 'weapon', targetId: pod.target.id, amount: 30, position: pod.centre });
    tick();
    expect(pod.destroyed).toBe(true);
    expect(pod.detonated).toBe(true);
    expect(near.target.hp).toBeLessThan(near.target.maxHp);
    expect(near.target.maxHp - near.target.hp).toBeGreaterThan(ENVIRONMENT.sporePod.enemyDamage * 0.4 - 1e-6);
    expect(near.target.maxHp - near.target.hp).toBeLessThanOrEqual(ENVIRONMENT.sporePod.enemyDamage + 1e-6);
    expect(far.target.hp).toBe(far.target.maxHp);
    // Damage again: a detonated pod never detonates twice.
    const det = env.stats.detonations;
    tick(30);
    expect(env.stats.detonations).toBe(det);
    expect(g.worldStates.get('G').pods[pod.id]!.destroyed).toBe(true);
  });

  it('chain: pods within 4 m detonate after 0.12 s each; at most 3 detonations per tick', () => {
    const pl = resourcePlanet();
    const { g, tick } = gameplayOn(pl);
    const env = g.environment;
    // Move the real pods into a tight cluster (synthetic layout for the chain rule).
    const p0 = env.pods[0]!;
    const C = pl.collision;
    env.pods.forEach((p, i) => {
      if (i === 0) return;
      const at = surfaceFrom(pl, p0.base, 1.2 * i, i * 0.9);
      const up = C.upAt(at, v3());
      Object.assign(p.base, at);
      Object.assign(p.up, up);
      Object.assign(p.centre, addScaled(v3(), at, up, 0.55));
    });
    g.damage.request({ source: 'rivetCarbine', sourceKind: 'weapon', targetId: p0.target.id, amount: 30, position: p0.centre });
    let maxPerTick = 0;
    const times: number[] = [];
    for (let i = 0; i < 60; i++) {
      const before = env.stats.detonations;
      tick();
      maxPerTick = Math.max(maxPerTick, env.stats.detonations - before);
      for (let k = before; k < env.stats.detonations; k++) times.push(i);
    }
    expect(env.stats.detonations).toBeGreaterThanOrEqual(2);
    expect(env.stats.chained).toBe(env.stats.detonations - 1);
    expect(maxPerTick).toBeLessThanOrEqual(MAX_DETONATIONS_PER_TICK);
    // Chain delay: a chained pod goes off ≥ 0.12 s (7 ticks) after the one that destroyed it.
    expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(Math.floor(ENVIRONMENT.sporePod.chainDelay * 60));
    for (const p of env.pods) if (p.destroyed) expect(p.detonated).toBe(true);
  });

  it('player within 2 m takes 12 (cover blocks); vein node: −12 alarm, −25 % budget, 12 M, persists', () => {
    const pl = resourcePlanet();
    const { g, player, vitals, tick } = gameplayOn(pl);
    const env = g.environment;
    const pod = env.pods[1]!;
    // Stand 1.2 m from the pod.
    const at = surfaceFrom(pl, pod.base, 1.2, 0);
    player.spawn(at, player.frame.forward(v3()));
    tick();
    const before = vitals.shield + vitals.health;
    g.damage.request({ source: 'rivetCarbine', sourceKind: 'weapon', targetId: pod.target.id, amount: 30, position: pod.centre });
    tick();
    expect(before - (vitals.shield + vitals.health)).toBeCloseTo(ENVIRONMENT.sporePod.playerDamage, 6);
    // Vein.
    expect(env.veins.length).toBe(2);
    const st = g.worldStates.get('G');
    st.alarm = 40;
    const vein = env.veins[0]!;
    const earned0 = g.ledger.earned + g.pickups.pendingCurrency;
    g.damage.request({ source: 'rivetCarbine', sourceKind: 'weapon', targetId: vein.target.id, amount: 25, position: vein.centre });
    tick();
    expect(st.veins[vein.id]!.hp).toBe(35);
    g.damage.request({ source: 'rivetCarbine', sourceKind: 'weapon', targetId: vein.target.id, amount: 40, position: vein.centre });
    tick();
    expect(vein.destroyed).toBe(true);
    expect(st.alarm).toBeCloseTo(28, 0);
    expect(g.director.veinReduction).toBe(0.25);
    expect(g.ledger.earned + g.pickups.pendingCurrency - earned0).toBe(ENVIRONMENT.veinNode.reward);
    // Depart and come back: destroyed vein/pods stay destroyed, no hitboxes for them.
    g.departPlanet(10);
    g.arrivePlanet(pl, 12);
    expect(g.environment.veins[0]!.destroyed).toBe(true);
    expect(g.environment.pods[1]!.destroyed).toBe(true);
    expect(g.registry.get(vein.target.id)).toBeUndefined();
    expect(g.environment.veins[1]!.destroyed).toBe(false);
    expect(g.registry.get(g.environment.veins[1]!.target.id)).toBeDefined();
    expect(g.director.veinReduction).toBe(0.25);
  });

  it('revisits do not leak pod / vein collision shapes', () => {
    const pl = resourcePlanet(77);
    const { g } = gameplayOn(pl);
    const shapes0 = pl.collision.shapeCount;
    for (let i = 0; i < 5; i++) {
      g.departPlanet(i * 10);
      g.arrivePlanet(pl, i * 10 + 5);
    }
    expect(pl.collision.shapeCount).toBe(shapes0);
  });
});

describe('Gameplay alarm integration', () => {
  it('depletion raises the alarm by tier gain; offworld decay applied on return; band events', () => {
    const pl = resourcePlanet(55);
    const { g, tick } = gameplayOn(pl);
    const st = g.worldStates.get('G');
    expect(st.alarm).toBe(10);
    const dep = g.deposits.deposits.find((d) => d.tier === 'rare') ?? g.deposits.deposits[0]!;
    g.damage.request({ source: 't', sourceKind: 'mining', targetId: dep.id, amount: 999, position: dep.centre });
    tick();
    expect(st.alarm).toBe(10 + ALARM.depletionGain[dep.tier]);
    st.alarm = 60;
    tick();
    expect(g.feedback.some((f) => f.type === 'alarmBand' && f.band === 2)).toBe(true);
    g.departPlanet(100);
    g.arrivePlanet(pl, 128);
    expect(st.alarm).toBeCloseTo(60 - 2 * 20, 6);
    g.heartEncounterStarted();
    expect(st.alarm).toBeCloseTo(28, 6);
    expect(g.encounterActive).toBe(true);
  });
});

void ENEMIES;
void ({} as V3);
