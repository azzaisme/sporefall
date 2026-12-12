/**
 * U12 (encounters) + U13 (extraction) — the real Contract (HeartSystem + ExtractionSystem) on a
 * fully generated belt with the real Gameplay / PlayerController / TravelSystem / InputState,
 * ticked in RunSession order (see contractHarness.ts).
 */
import { describe, expect, it } from 'vitest';
import { HEART, HEART_WAVES, EXTRACTION } from '../../src/config/hostility';
import { DIFFICULTIES } from '../../src/config/difficulty';
import type { EnemyId } from '../../src/config/enemies';
import type { WorldId } from '../../src/config/world';
import { applyWaveRule, waveSize } from '../../src/app/HeartSystem';
import { scaledSchedule } from '../../src/app/ExtractionSystem';
import { v3 } from '../../src/math/vec3';
import type { PlanetData } from '../../src/world/Planet';
import { channelHarvest, contractRig, standAtHeart, standNear, type ContractRig } from './contractHarness';
import { DT, tap } from './travelHarness';

const SEED = 7;

/** Accelerated travel (depart → arrive → activate), as the warp test hook does. */
function warp(rig: ContractRig, id: WorldId): void {
  if (rig.travel.worldId === id) return;
  const planet = rig.planets.get(id) as PlanetData;
  rig.gameplay.departPlanet(rig.time);
  rig.gameplay.arrivePlanet(planet, rig.time);
  rig.travel.bindActiveWorld();
  rig.player.setBody({ id: planet.spec.id, collision: planet.collision });
  const landing = planet.layout.reserved.find((r) => r.kind === 'landing')!;
  const c = planet.spec.center;
  const r = planet.sampler.surfaceRadius(landing.dir);
  const foot = v3(c.x + landing.dir.x * (r + 1), c.y + landing.dir.y * (r + 1), c.z + landing.dir.z * (r + 1));
  planet.collision.surfacePointBelow(foot, foot);
  rig.player.spawn(foot, Math.abs(landing.dir.y) < 0.9 ? v3(landing.dir.z, 0, -landing.dir.x) : v3(0, -landing.dir.z, landing.dir.y));
  rig.step(5);
}

const heartIds = (rig: ContractRig): WorldId[] => rig.belt.worlds.filter((w) => w.role === 'heart').map((w) => w.id);

/** Apply lethal weapon damage to targets through the real DamageSystem (resolved next tick). */
function hit(rig: ContractRig, targetId: string, amount: number): void {
  rig.gameplay.damage.request({ source: 'test', sourceKind: 'weapon', targetId, amount, position: rig.player.eye });
}

function cutWithDamage(rig: ContractRig, index: number): void {
  hit(rig, `${rig.travel.worldId}-tendril-${index}`, 500);
  rig.step(2);
}

/** Kill every living required creature of the current wave (real damage requests). */
function killWave(rig: ContractRig): void {
  for (const id of rig.contract.hearts.waveMembers()) {
    const e = rig.gameplay.enemies.get(id)!;
    hit(rig, e.target.id, 5000);
  }
  rig.step(1);
}

/** Run waves to the channel stage with damage requests (emerging creatures wait). */
function clearAllWaves(rig: ContractRig, maxSeconds = 120): void {
  const hs = rig.contract.hearts;
  const deadline = rig.time + maxSeconds;
  while (hs.encounter && hs.encounter.stage !== 'channel' && rig.time < deadline) {
    const live = hs.waveMembers().filter((id) => rig.gameplay.enemies.get(id)?.state !== 'spawn');
    if (live.length > 0) killWave(rig);
    else rig.step(5);
  }
}

function beginAtHeart(rig: ContractRig): void {
  standAtHeart(rig);
  tap(rig, 'KeyE');
}

describe('U12 heart encounters', () => {
  it('needs both tendrils; the heart itself never takes weapon damage; each tendril pays 10 M once', () => {
    const rig = contractRig(SEED, { invulnerable: true });
    const id = heartIds(rig)[0]!;
    warp(rig, id);
    const rec = rig.contract.hearts.hearts.get(id)!;
    expect(rec.state.encounterStatus).toBe('shielded');
    // No hit target on the heart: shots at the core hit solid geometry, not a damageable target.
    standAtHeart(rig, 3);
    rig.input.mouseDown(0);
    rig.step(40);
    rig.input.mouseUp(0);
    expect(rig.gameplay.registry.get(`${id}-heart`)).toBeUndefined();
    expect(rig.contract.hearts.harvestedCount).toBe(0);
    beginAtHeart(rig);
    expect(rig.contract.hearts.encounter).toBeNull();
    // One tendril is not enough.
    const ledger0 = rig.gameplay.ledger.earned;
    cutWithDamage(rig, 0);
    expect(rec.state.tendrilsDestroyed).toEqual([true, false]);
    expect(rec.state.encounterStatus).toBe('shielded');
    beginAtHeart(rig);
    expect(rig.contract.hearts.encounter).toBeNull();
    // Partial damage persists (no regeneration), across a revisit too.
    hit(rig, `${id}-tendril-1`, 30);
    rig.step(2);
    expect(rec.state.tendrilHp[1]).toBe(ENVIRONMENT_HP - 30);
    warp(rig, 'S');
    rig.step(120);
    warp(rig, id);
    expect(rig.gameplay.registry.get(`${id}-tendril-1`)?.hp).toBe(ENVIRONMENT_HP - 30);
    expect(rig.gameplay.registry.get(`${id}-tendril-0`)).toBeUndefined();
    cutWithDamage(rig, 1);
    expect(rec.state.encounterStatus).toBe('exposed');
    expect(rig.contract.events.some((e) => e.type === 'heart' && e.ev.type === 'shieldBreak')).toBe(true);
    // Tendril orbs (10 M each) collected by standing on them.
    for (const t of rec.frame.tendrils) {
      standNear(rig, t.node, 0.5, t.nodeUp);
      rig.step(90);
    }
    expect(rig.gameplay.ledger.earned - ledger0).toBe(20);
  });

  it('waves: 2 s telegraph, required-only count, 2–3 s between waves, launch locked, channel then exactly one harvest', () => {
    const rig = contractRig(SEED, { invulnerable: true });
    const id = heartIds(rig)[0]!;
    warp(rig, id);
    cutWithDamage(rig, 0);
    cutWithDamage(rig, 1);
    const alarm0 = rig.gameplay.worldStates.get(id).alarm;
    beginAtHeart(rig);
    const hs = rig.contract.hearts;
    const enc = hs.encounter!;
    expect(enc).not.toBeNull();
    expect(enc.ordinal).toBe(0);
    expect(enc.waves).toEqual(HEART_WAVES[0]);
    expect(rig.travel.pads.locked).toBe(true);
    expect(rig.gameplay.encounterActive).toBe(true);
    expect(rig.gameplay.alarm.arenaFloor).toBe(35);
    expect(rig.gameplay.worldStates.get(id).alarm).toBeGreaterThanOrEqual(Math.min(100, Math.max(alarm0 + 8, 35)) - 0.5);
    expect(rig.gameplay.director.frozen).toBe(true);
    // Telegraph: nothing spawns for 2 s.
    rig.step(Math.floor(1.9 / DT));
    expect(enc.stage).toBe('telegraph');
    expect(hs.waveMembers()).toHaveLength(0);
    rig.step(Math.ceil(0.2 / DT) + 4);
    expect(enc.stage).toBe('fighting');
    expect(enc.spawned).toBe(4);
    expect(hs.waveSpecies().every((s) => s === 'skitter')).toBe(true);
    // An ambient creature does not count toward the wave.
    rig.gameplay.enemies.spawn('skitter', rig.player.position, { emerge: false });
    expect(hs.waveRemaining).toBe(4);
    rig.step(80);
    killWave(rig);
    expect(enc.stage).toBe('interval');
    expect(enc.timer).toBeGreaterThanOrEqual(HEART.interWaveSeconds[0] - DT * 2);
    expect(enc.timer).toBeLessThanOrEqual(HEART.interWaveSeconds[1]);
    // Wave 2 (2 Skitters + 2 Sporelings).
    clearAllWaves(rig);
    expect(enc.stage).toBe('channel');
    expect(rig.travel.pads.locked).toBe(true);
    const heartCredits: number[] = [];
    rig.gameplay.ledger.onChange((c) => c.reason === 'heart' && heartCredits.push(c.delta));
    const hp0 = (rig.vitals.health = 1000);
    expect(channelHarvest(rig)).toBe(true);
    const rec = hs.hearts.get(id)!;
    expect(rec.state.harvested).toBe(true);
    expect(heartCredits).toEqual([80]);
    expect(rig.vitals.health - hp0).toBeLessThanOrEqual(25);
    expect(rig.gameplay.globalTier).toBe(1);
    expect(rig.travel.pads.locked).toBe(false);
    expect(rig.gameplay.encounterActive).toBe(false);
    expect(rig.gameplay.director.frozen).toBe(false);
    expect(rig.gameplay.spawnGrace).toBeGreaterThan(0);
    expect(rec.planet.heartShapes!.core).toBe(-1);
    // Never twice.
    beginAtHeart(rig);
    rig.input.keyDown('KeyE');
    rig.step(200);
    rig.input.keyUp('KeyE');
    expect(hs.encounter).toBeNull();
    expect(hs.stats.harvests).toBe(1);
    expect(rig.gameplay.globalTier).toBe(1);
    expect(heartCredits).toEqual([80]);
  });

  it('abort + retry: waves and channel reset, tendrils stay cut, launch unlocks, a slot pays at most once', () => {
    const rig = contractRig(SEED, { invulnerable: true });
    const id = heartIds(rig)[1]!;
    warp(rig, id);
    cutWithDamage(rig, 0);
    cutWithDamage(rig, 1);
    beginAtHeart(rig);
    const hs = rig.contract.hearts;
    rig.step(Math.ceil(2.1 / DT) + 4);
    expect(hs.encounter!.stage).toBe('fighting');
    rig.step(80);
    // Kill two of the four wave-1 Skitters (paid), then abort with the confirm press.
    const members = hs.waveMembers();
    const killed0 = rig.gameplay.killRewards;
    for (const m of members.slice(0, 2)) hit(rig, rig.gameplay.enemies.get(m)!.target.id, 5000);
    rig.step(2);
    expect(rig.gameplay.killRewards - killed0).toBe(2);
    standAtHeart(rig);
    tap(rig, 'KeyE');
    expect(hs.abortConfirm).toBeGreaterThan(0);
    expect(hs.encounter).not.toBeNull();
    tap(rig, 'KeyE');
    expect(hs.encounter).toBeNull();
    const rec = hs.hearts.get(id)!;
    expect(rec.state.encounterStatus).toBe('exposed');
    expect(rec.state.tendrilsDestroyed).toEqual([true, true]);
    expect(rig.travel.pads.locked).toBe(false);
    expect(rig.gameplay.director.frozen).toBe(false);
    expect(rig.gameplay.director.pendingEncounterSpawns).toBe(0);
    expect(rig.gameplay.alarm.arenaFloor).toBeNull();
    // The two survivors stay (ambient threat remains) and still pay once when killed later.
    const survivors = members.slice(2).filter((m) => rig.gameplay.enemies.get(m)?.state !== 'death');
    expect(survivors.length).toBe(2);
    // Retry: wave 1 again — its four slots were all claimed → the new creatures carry no currency.
    beginAtHeart(rig);
    expect(hs.encounter!.attempt).toBe(2);
    rig.step(Math.ceil(2.1 / DT) + 4);
    rig.step(80);
    const retryMembers = hs.waveMembers();
    expect(retryMembers.length).toBe(4);
    const k1 = rig.gameplay.killRewards;
    killWave(rig);
    expect(rig.gameplay.killRewards).toBe(k1);
    expect(hs.stats.unpaidSpawns).toBe(4);
    // Survivors from the aborted attempt still pay their (first) claim.
    for (const m of survivors) hit(rig, rig.gameplay.enemies.get(m)!.target.id, 5000);
    rig.step(2);
    expect(rig.gameplay.killRewards - k1).toBe(2);
    // Wave 2 is fresh in this ordinal → paid.
    const k2 = rig.gameplay.killRewards;
    while (hs.encounter && hs.encounter.wave === 0) rig.step(5);
    rig.step(Math.ceil(2.2 / DT));
    rig.step(80);
    const w2 = hs.waveMembers().length;
    killWave(rig);
    expect(rig.gameplay.killRewards - k2).toBe(w2);
  });

  it('channel: moving away, firing, taking damage or releasing E interrupts and resets', () => {
    const rig = contractRig(SEED, { invulnerable: true });
    const id = heartIds(rig)[2]!;
    warp(rig, id);
    cutWithDamage(rig, 0);
    cutWithDamage(rig, 1);
    beginAtHeart(rig);
    clearAllWaves(rig);
    const hs = rig.contract.hearts;
    const enc = hs.encounter!;
    expect(enc.stage).toBe('channel');
    const hold = (sec: number) => {
      rig.input.keyDown('KeyE');
      rig.step(Math.round(sec / DT));
    };
    // Fire.
    standAtHeart(rig);
    hold(1);
    expect(enc.channel).toBeGreaterThan(0.9);
    rig.input.mouseDown(0);
    rig.step(2);
    rig.input.mouseUp(0);
    expect(enc.channel).toBeLessThan(0.1);
    rig.input.keyUp('KeyE');
    rig.step(30);
    // Damage.
    standAtHeart(rig);
    hold(1);
    expect(enc.channel).toBeGreaterThan(0.9);
    rig.vitals.damage(1, 'test');
    rig.step(1);
    expect(enc.channel).toBeLessThan(0.1);
    rig.input.keyUp('KeyE');
    rig.step(2);
    // Moving out of range.
    standAtHeart(rig);
    hold(1);
    standNear(rig, rec(rig, id).frame.base, HEART.interactRange + 4, rec(rig, id).frame.up);
    expect(enc.channel).toBe(0);
    rig.input.keyUp('KeyE');
    // Releasing E.
    standAtHeart(rig);
    hold(1.5);
    rig.input.keyUp('KeyE');
    rig.step(2);
    expect(enc.channel).toBe(0);
    expect(hs.stats.channelInterrupts).toBeGreaterThanOrEqual(4);
    expect(rec(rig, id).state.harvested).toBe(false);
    // Uninterrupted 2.2 s completes.
    standAtHeart(rig);
    hold(HEART.channelSeconds + 0.1);
    rig.input.keyUp('KeyE');
    expect(rec(rig, id).state.harvested).toBe(true);
  });

  it('all six heart orders: the ORDINAL decides each encounter (not the world), Easy omits one basic per wave', () => {
    const perms = (a: WorldId[]): WorldId[][] => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
    const base = contractRig(SEED);
    const orders = perms(heartIds(base));
    expect(orders).toHaveLength(6);
    for (const [k, order] of orders.entries()) {
      const rig = contractRig(SEED, { invulnerable: true, difficulty: k === 5 ? 'easy' : 'normal' });
      const d = rig.gameplay.difficulty;
      order.forEach((id, ordinal) => {
        warp(rig, id);
        cutWithDamage(rig, 0);
        cutWithDamage(rig, 1);
        beginAtHeart(rig);
        const enc = rig.contract.hearts.encounter!;
        expect(enc.ordinal).toBe(ordinal);
        expect(enc.waves).toEqual(HEART_WAVES[ordinal]!.map((w) => applyWaveRule(d, w)));
        // Every wave actually spawns its (difficulty-adjusted) composition.
        const seen: Partial<Record<EnemyId, number>>[] = [];
        while (rig.contract.hearts.encounter && rig.contract.hearts.encounter.stage !== 'channel') {
          const e = rig.contract.hearts.encounter;
          if (e.stage === 'fighting' && e.spawned === e.expected && !seen[e.wave]) {
            const c: Partial<Record<EnemyId, number>> = {};
            for (const s of rig.contract.hearts.waveSpecies()) c[s] = (c[s] ?? 0) + 1;
            seen[e.wave] = c;
          }
          const live = rig.contract.hearts.waveMembers().filter((m) => rig.gameplay.enemies.get(m)?.state !== 'spawn');
          if (live.length > 0 && seen[e.wave]) killWave(rig);
          else rig.step(5);
        }
        expect(seen).toEqual(enc.waves.map((w) => Object.fromEntries(Object.entries(w).filter(([, n]) => (n ?? 0) > 0))));
        expect(channelHarvest(rig)).toBe(true);
        expect(rig.gameplay.globalTier).toBe(ordinal + 1);
      });
      expect(rig.contract.hearts.harvestOrder).toEqual(order);
      expect(rig.contract.extraction.status).toBe('ready');
    }
  }, 120_000);

  it('Easy omits exactly one basic creature per wave, never below one', () => {
    const easy = DIFFICULTIES.easy;
    expect(applyWaveRule(easy, { skitter: 4 })).toEqual({ skitter: 3 });
    expect(applyWaveRule(easy, { skitter: 2, sporeling: 2 })).toEqual({ skitter: 1, sporeling: 2 });
    expect(applyWaveRule(easy, { bulwark: 2, leaper: 2 })).toEqual({ bulwark: 2, leaper: 2 });
    expect(applyWaveRule(easy, { bulwark: 1, sporeling: 1 })).toEqual({ bulwark: 1, sporeling: 1 });
    expect(applyWaveRule(easy, { nodekeeper: 1, skitter: 2 })).toEqual({ nodekeeper: 1, skitter: 1 });
    expect(applyWaveRule(DIFFICULTIES.normal, { skitter: 4 })).toEqual({ skitter: 4 });
    for (const set of HEART_WAVES) for (const w of set) expect(waveSize(applyWaveRule(easy, w))).toBeGreaterThanOrEqual(waveSize(w) - 1);
  });

  it('a wave creature that makes no progress for 8 s burrows out near the fight (same creature, no new reward)', () => {
    const rig = contractRig(SEED, { invulnerable: true });
    const id = heartIds(rig)[0]!;
    warp(rig, id);
    cutWithDamage(rig, 0);
    cutWithDamage(rig, 1);
    beginAtHeart(rig);
    rig.step(Math.ceil(2.1 / DT) + 4);
    rig.step(90);
    const hs = rig.contract.hearts;
    const mid = hs.waveMembers()[0]!;
    const e = rig.gameplay.enemies.get(mid)!;
    // Strand it far away and freeze its AI (unreachable / stuck).
    const pl = rig.planets.get(id)!;
    const far = v3(pl.spec.center.x * 2 - rig.player.position.x, pl.spec.center.y * 2 - rig.player.position.y, pl.spec.center.z * 2 - rig.player.position.z);
    pl.collision.surfacePointBelow(far, far);
    rig.gameplay.enemies.burrowRelocate(e, far);
    const spawned0 = rig.gameplay.totals.spawned;
    // Let it emerge over there, then freeze its AI (stranded / unreachable).
    rig.step(Math.ceil(1.6 / DT));
    rig.gameplay.enemiesFrozen = true;
    rig.step(Math.ceil((HEART.stuckRelocateSeconds + 1) / DT));
    rig.gameplay.enemiesFrozen = false;
    expect(hs.stats.relocations).toBeGreaterThanOrEqual(1);
    expect(rig.gameplay.enemies.get(mid)).toBe(e);
    const d = Math.hypot(e.foot.x - rig.player.position.x, e.foot.y - rig.player.position.y, e.foot.z - rig.player.position.z);
    expect(d).toBeLessThan(25);
    expect(rig.gameplay.totals.spawned).toBe(spawned0);
    const k = rig.gameplay.killRewards;
    rig.step(80);
    hit(rig, e.target.id, 5000);
    rig.step(2);
    expect(rig.gameplay.killRewards - k).toBe(1);
  });
});

const ENVIRONMENT_HP = 90;
const rec = (rig: ContractRig, id: WorldId) => rig.contract.hearts.hearts.get(id)!;

/** Harvest the three hearts quickly (damage requests) and return the rig on the extraction world. */
function threeHearts(difficulty: 'easy' | 'normal' | 'hard' = 'normal'): ContractRig {
  const rig = contractRig(SEED, { invulnerable: true, difficulty });
  for (const id of heartIds(rig)) {
    warp(rig, id);
    cutWithDamage(rig, 0);
    cutWithDamage(rig, 1);
    beginAtHeart(rig);
    clearAllWaves(rig);
    if (!channelHarvest(rig)) throw new Error('harvest failed');
  }
  return rig;
}

describe('U13 extraction', () => {
  it('the beacon activates only after three hearts (wherever the player is)', () => {
    const rig = contractRig(SEED, { invulnerable: true });
    const ex = rig.contract.extraction;
    const xid = ex.worldId!;
    warp(rig, xid);
    standNear(rig, ex.beacon!.front, 0.4, ex.beacon!.up);
    rig.player.lookAt(ex.beacon!.console);
    rig.step(2);
    expect(ex.nearBeacon).toBe(true);
    expect(rig.contract.prompt?.kind).toBe('beaconOffline');
    tap(rig, 'KeyE');
    expect(ex.status).toBe('dormant');
    const ids = heartIds(rig);
    for (const [i, id] of ids.entries()) {
      warp(rig, id);
      cutWithDamage(rig, 0);
      cutWithDamage(rig, 1);
      beginAtHeart(rig);
      clearAllWaves(rig);
      channelHarvest(rig);
      expect(ex.status).toBe(i < 2 ? 'dormant' : 'ready');
    }
    expect(rig.travel.worldId).not.toBe(xid);
    expect(rig.contract.objective(rig.travel.worldId, false).detail).toContain('EXTRACTION BEACON ACTIVE');
  }, 60_000);

  it('countdown and schedule by difficulty: 35 / 45 / 55 s, waves scaled proportionally, last wave before the timer', () => {
    for (const [d, secs] of [['easy', 35], ['normal', 45], ['hard', 55]] as const) {
      const sched = scaledSchedule(DIFFICULTIES[d], secs);
      expect(DIFFICULTIES[d].escapeSeconds).toBe(secs);
      sched.forEach((w, i) => expect(w.at).toBeCloseTo((EXTRACTION.schedule[i]!.atSeconds * secs) / 45, 9));
      expect(sched[sched.length - 1]!.at).toBeLessThan(secs);
    }
  });

  it('holdout → shuttle → boarding only after the timer; damage / leaving interrupts; victory only on boarding', () => {
    const rig = threeHearts('easy');
    const ex = rig.contract.extraction;
    warp(rig, ex.worldId!);
    const b = ex.beacon!;
    standNear(rig, b.front, 0.4, b.up);
    rig.player.lookAt(b.console);
    rig.step(2);
    tap(rig, 'KeyE');
    expect(ex.status).toBe('arming');
    expect(rig.phases).toEqual(['extraction']);
    expect(rig.travel.pads.locked).toBe(true);
    expect(rig.terminalsLocked).toBe(true);
    rig.step(Math.ceil(2 / DT) + 1);
    expect(ex.status).toBe('holdout');
    expect(ex.timer).toBeGreaterThan(34);
    // Boarding is refused during the holdout (no shuttle yet).
    standNear(rig, b.rampFoot, 0.5, b.landingUp);
    tap(rig, 'KeyE');
    expect(ex.status).toBe('holdout');
    // The timer alone never wins.
    let guard = 0;
    while (ex.status === 'holdout' && guard++ < 60 * 60) {
      for (const e of rig.gameplay.enemies.enemies) if (e.state !== 'death' && e.state !== 'spawn') hit(rig, e.target.id, 9999);
      rig.step(10);
    }
    expect(ex.status).toBe('open');
    expect(ex.stats.waves).toBeGreaterThanOrEqual(3);
    rig.step(120);
    expect(rig.phases).toEqual(['extraction']);
    expect(rig.gameplay.director.frozen).toBe(false);
    // Board: E within 2.5 m → 1 s channel; damage interrupts.
    standNear(rig, b.rampFoot, 0.5, b.landingUp);
    tap(rig, 'KeyE');
    expect(ex.status).toBe('boarding');
    rig.step(20);
    rig.vitals.damage(1, 'test');
    rig.step(1);
    expect(ex.status).toBe('open');
    // Leaving the range interrupts.
    tap(rig, 'KeyE');
    expect(ex.status).toBe('boarding');
    standNear(rig, b.rampFoot, 6, b.landingUp);
    expect(ex.status).toBe('open');
    expect(ex.stats.boardingInterrupts).toBe(2);
    // Complete.
    standNear(rig, b.rampFoot, 0.5, b.landingUp);
    tap(rig, 'KeyE');
    rig.step(Math.ceil(1 / DT) + 1);
    expect(ex.status).toBe('boarded');
    expect(rig.phases).toEqual(['extraction', 'escape']);
    expect(rig.gameplay.enemiesFrozen).toBe(true);
    // Immune after boarding.
    rig.vitals.immune = rig.vitals.immune; // set by Gameplay.setPlayerImmune
    expect(rig.vitals.damage(50, 'test').ignored).toBe(true);
  }, 60_000);

  it('defeat wins over a same-tick boarding / harvest', () => {
    const rig = threeHearts('easy');
    const ex = rig.contract.extraction;
    warp(rig, ex.worldId!);
    const b = ex.beacon!;
    standNear(rig, b.front, 0.4, b.up);
    rig.player.lookAt(b.console);
    rig.step(2);
    tap(rig, 'KeyE');
    while (ex.status !== 'open') {
      for (const e of rig.gameplay.enemies.enemies) if (e.state !== 'death' && e.state !== 'spawn') hit(rig, e.target.id, 9999);
      rig.step(10);
    }
    standNear(rig, b.rampFoot, 0.5, b.landingUp);
    tap(rig, 'KeyE');
    rig.vitals.maxHealth = 100;
    rig.vitals.health = 10;
    // Run until the boarding channel's last tick, then make that tick lethal (damage resolved
    // inside the tick, before the contract decides).
    while (ex.timer > DT * 1.5) rig.step(1);
    const after = rig.afterGameplay!;
    rig.afterGameplay = (snap, info) => {
      rig.vitals.damage(9999, 'test');
      after(snap, { ...info, dead: rig.vitals.dead, damaged: true });
    };
    rig.step(2);
    rig.afterGameplay = after;
    expect(rig.vitals.dead).toBe(true);
    expect(ex.status).not.toBe('boarded');
    expect(rig.phases).not.toContain('escape');
  }, 60_000);
});
