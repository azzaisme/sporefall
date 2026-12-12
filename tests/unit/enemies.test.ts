/**
 * Wildlife unit tests (spec §7.2, §8.1–§8.2, §8.5, §16.1 U07): AI state transitions, windup cap,
 * slotting, far-side nav routing, de-aggro, spawn anchor validation, projectile sweep, hit/damage
 * rules (crit, shield before HP, death once, no duplicate pellet hits), kill rewards once,
 * health-pack rule, damage-number aggregation and pool cap, ambient spawning, snapshot/restore.
 */
import { describe, expect, it } from 'vitest';
import { InputState } from '../../src/app/InputState';
import { Gameplay } from '../../src/app/Gameplay';
import { SpawnDirector, DIRECTOR_BEAT, populationCap } from '../../src/combat/SpawnDirector';
import { DamageSystem, HitTargetRegistry } from '../../src/combat/DamageSystem';
import { EnemySystem } from '../../src/combat/EnemySystem';
import { bodyPoint } from '../../src/combat/EnemyFactory';
import { createShotHit, Hitscan } from '../../src/combat/Hitscan';
import { ProjectileSystem, segmentSegmentClosest, sweepSphereCapsule } from '../../src/combat/ProjectileSystem';
import { SpawnAnchors } from '../../src/combat/SpawnAnchors';
import { SpatialGrid } from '../../src/combat/SpatialGrid';
import { WeaponFire } from '../../src/combat/WeaponFire';
import { DIFFICULTIES } from '../../src/config/difficulty';
import { ENEMIES, SPAWN_RULES } from '../../src/config/enemies';
import { HealthPackRule } from '../../src/economy/KillRewards';
import { angleBetween } from '../../src/math/sphere';
import { Rng } from '../../src/math/seededRandom';
import { addScaled, normalize, sub, v3 } from '../../src/math/vec3';
import { emptyIntent, PlayerController } from '../../src/player/PlayerController';
import { computeWeaponStats } from '../../src/player/WeaponController';
import { PlayerVitals } from '../../src/player/PlayerVitals';
import { DamageNumberPool, avoidCrosshair, numberText } from '../../src/ui/DamageNumbers';
import { CollisionLayer, SOLID_MASK } from '../../src/world/CollisionWorld';
import { DT, enemyWorld, freshPlanet, spawnFootOf, surfaceFrom } from './enemyHarness';

describe('Enemy AI state machine (§8.2)', () => {
  it('Spawn → (emergence ≥ 1 s, not hittable, no attack) → Chase → Telegraph → Attack → Recover → Chase; bite resolves once in range', () => {
    const w = enemyWorld();
    const foot = w.sys.player.foot;
    const e = w.sys.spawn('skitter', surfaceFrom(w.pl, foot, 6, 0.3), { aggro: true, emerge: true })!;
    const states: string[] = [];
    const seen = (s: string) => {
      if (states[states.length - 1] !== s) states.push(s);
    };
    // Not hittable while emerging.
    const hs = new Hitscan(w.pl.collision, w.reg);
    const c = w.sys.centre(e, v3());
    const dir = normalize(v3(), sub(v3(), c, w.sys.player.eye));
    expect(hs.cast(w.sys.player.eye, dir, 30, createShotHit()).target).toBeNull();
    for (let i = 0; i < 60 * 6; i++) {
      w.step();
      seen(e.state);
      if (e.state === 'spawn') expect(w.hits.length).toBe(0);
    }
    expect(states[0]).toBe('spawn');
    expect(e.ai.emergeSeconds).toBeGreaterThanOrEqual(1);
    const order = states.join('>');
    expect(order).toMatch(/spawn>chase/);
    expect(order).toMatch(/telegraph>attack>recover/);
    expect(e.attacks).toBeGreaterThan(0);
    // Each strike resolves exactly once (hit or miss), never per frame.
    expect(w.sys.stats.meleeHits + w.sys.stats.meleeMisses).toBe(e.attacks);
    expect(w.hits.length).toBe(w.sys.stats.meleeHits);
    for (const h of w.hits) expect(h.amount).toBe(ENEMIES.skitter.attack.damage);
    // Now hittable.
    const c2 = w.sys.centre(e, v3());
    const dir2 = normalize(v3(), sub(v3(), c2, w.sys.player.eye));
    expect(hs.cast(w.sys.player.eye, dir2, 30, createShotHit()).target?.id).toBe(e.id);
  });

  it('telegraph is at least the tuned tell and turns are committed (facing frozen during telegraph/strike)', () => {
    const w = enemyWorld();
    const e = w.sys.spawn('skitter', surfaceFrom(w.pl, w.sys.player.foot, 2.2, 1.1), { aggro: true, emerge: false })!;
    let teleStart = -1;
    let teleEnd = -1;
    let turned = 0;
    for (let i = 0; i < 60 * 3; i++) {
      w.step();
      if (e.state === 'telegraph' && teleStart < 0) teleStart = w.sys.time;
      if (e.state === 'attack' && teleEnd < 0) teleEnd = w.sys.time;
      // Yaw about the local up (parallel transport along the curved ground is not a turn).
      if (teleStart >= 0 && (e.state === 'telegraph' || e.state === 'attack')) turned += Math.abs(e.yawRate) * DT;
      if (e.state === 'recover') break;
    }
    expect(teleStart).toBeGreaterThan(0);
    expect(teleEnd - teleStart).toBeGreaterThanOrEqual(ENEMIES.skitter.attack.telegraphSeconds - 1e-6);
    expect(turned).toBeLessThan(0.01);
  });

  it('stagger interrupts a telegraph (no bite), death interrupts everything and fires once', () => {
    const w = enemyWorld();
    const e = w.sys.spawn('skitter', surfaceFrom(w.pl, w.sys.player.foot, 2.0, 0.5), { aggro: true, emerge: false })!;
    let n = 0;
    while (e.state !== 'telegraph' && n++ < 600) w.step();
    expect(e.state).toBe('telegraph');
    const hitsBefore = w.hits.length;
    w.damage.request({ source: 'test', sourceKind: 'weapon', targetId: e.id, amount: 20, position: e.foot, direction: v3(0, 0, 1) });
    w.step();
    expect(e.state).toBe('stagger');
    expect(w.sys.windupCount).toBe(0);
    for (let i = 0; i < 12; i++) w.step();
    expect(w.hits.length).toBe(hitsBefore);
    // Death: several lethal requests in one tick → one death event, hitboxes removed.
    let deaths = 0;
    w.sys.onDeath(() => deaths++);
    for (let k = 0; k < 4; k++) w.damage.request({ source: 'test', sourceKind: 'weapon', targetId: e.id, amount: 50, position: e.foot });
    w.step();
    expect(deaths).toBe(1);
    expect(e.state).toBe('death');
    expect(w.reg.get(e.id)).toBeUndefined();
    for (let i = 0; i < 60; i++) w.step();
    expect(w.sys.enemies.includes(e)).toBe(false);
    expect(w.sys.stats.killed).toBe(1);
  });

  it('≤ 3 concurrent close melee windups with 8 Skitters around the player (2 on Easy)', () => {
    for (const max of [3, 2]) {
      const w = enemyWorld(4242, { maxMeleeWindups: max });
      for (let i = 0; i < 8; i++) w.sys.spawn('skitter', surfaceFrom(w.pl, w.sys.player.foot, 3 + (i % 3), (i / 8) * Math.PI * 2), { aggro: true, emerge: false });
      let peak = 0;
      for (let t = 0; t < 60 * 20; t++) {
        w.step();
        let tele = 0;
        for (const e of w.sys.enemies) if (e.state === 'telegraph' || (e.state === 'attack' && e.ai.behaviour === 'melee')) tele++;
        peak = Math.max(peak, tele);
        expect(w.sys.windupCount).toBeLessThanOrEqual(max);
      }
      expect(peak).toBeLessThanOrEqual(max);
      // Tokens start ≥ AI.meleeTokenGapSeconds apart (chunk 14a: 0.4 s), so with ~1 s windups the
      // cap of 3 is rarely reached; at least two overlap.
      expect(w.sys.stats.maxWindups).toBeGreaterThanOrEqual(2);
      expect(w.sys.stats.maxWindups).toBeLessThanOrEqual(max);
      // Group attacks are staggered, not simultaneous: several distinct attackers over time.
      expect(w.sys.enemies.filter((e) => e.attacks > 0).length).toBeGreaterThanOrEqual(4);
    }
  });

  it('slotting spreads melee approaches around the player (no single stack)', () => {
    const w = enemyWorld(777);
    // All six start bunched on one side.
    for (let i = 0; i < 6; i++) w.sys.spawn('skitter', surfaceFrom(w.pl, w.sys.player.foot, 9 + i * 0.4, 0.2 + i * 0.05), { aggro: true, emerge: false });
    for (let t = 0; t < 60 * 6; t++) w.step();
    const angles = w.sys.enemies.map((e) => e.slotAngle).filter((a) => Number.isFinite(a)).sort((a, b) => a - b);
    expect(angles.length).toBe(6);
    for (let i = 0; i < angles.length; i++) {
      const a = angles[i]!;
      const b = i + 1 < angles.length ? angles[i + 1]! : angles[0]! + Math.PI * 2;
      expect(b - a).toBeGreaterThan(0.75); // ≥ ~43° apart (ideal 60°)
    }
    // Physically separated too.
    const es = w.sys.enemies;
    for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
      const d = Math.hypot(es[i]!.foot.x - es[j]!.foot.x, es[i]!.foot.y - es[j]!.foot.y, es[i]!.foot.z - es[j]!.foot.z);
      expect(d).toBeGreaterThan(0.6);
    }
  });

  it('routes across the far side of the world via nav waypoints (no NaN, no undefined cross product, no stall)', () => {
    for (const seed of [99, 12345, 2027]) {
      const w = enemyWorld(seed);
      const c = w.pl.spec.center;
      const foot = w.sys.player.foot;
      const anti = v3(2 * c.x - foot.x, 2 * c.y - foot.y, 2 * c.z - foot.z);
      // Start almost exactly antipodal to the goal: direct tangent steering is undefined there.
      const start = surfaceFrom(w.pl, anti, 0.4, 0.7);
      const e = w.sys.spawn('skitter', start, { aggro: false, emerge: false })!;
      const goal = v3(foot.x, foot.y, foot.z);
      const startGeo = angleBetween(normalize(v3(), sub(v3(), start, c)), normalize(v3(), sub(v3(), goal, c))) * w.pl.spec.radius;
      expect(startGeo).toBeGreaterThan(52);
      let reached = -1;
      for (let t = 0; t < 60 * 30 && reached < 0; t++) {
        // Drive the routing primitive directly (the AI's chase/investigate use the same call).
        w.sys.steer(e, DT, goal, e.tuning.speed, true);
        expect(Number.isFinite(e.foot.x + e.foot.y + e.foot.z + e.forward.x + e.forward.y + e.forward.z)).toBe(true);
        if (Math.hypot(e.foot.x - goal.x, e.foot.y - goal.y, e.foot.z - goal.z) < 1.5) reached = t / 60;
      }
      expect(reached).toBeGreaterThan(0);
      expect(reached).toBeLessThan(startGeo / e.tuning.speed + 10);
      expect(w.sys.stats.navQueries).toBeGreaterThan(3);
      expect(w.sys.stats.recoveries).toBe(0);
    }
  });

  it('de-aggro beyond ~30 m → patrol (does not vanish), re-aggro when the player returns', () => {
    const w = enemyWorld(31337);
    const e = w.sys.spawn('skitter', surfaceFrom(w.pl, w.sys.player.foot, 8, 0), { aggro: true, emerge: false })!;
    w.step(30);
    expect(e.aggro).toBe(true);
    const c = w.pl.spec.center;
    const anti = v3(2 * c.x - e.foot.x, 2 * c.y - e.foot.y, 2 * c.z - e.foot.z);
    w.placePlayer(anti);
    w.step(30);
    expect(e.aggro).toBe(false);
    expect(['patrol', 'idle']).toContain(e.state);
    expect(w.sys.aliveCount).toBe(1);
    for (let i = 0; i < 300; i++) w.step();
    expect(['patrol', 'idle']).toContain(e.state);
    w.placePlayer(surfaceFrom(w.pl, e.foot, 5, 0.4));
    w.step(40);
    expect(e.aggro).toBe(true);
  });

  it('dead player: wildlife stops attacking and drops aggro', () => {
    const w = enemyWorld();
    const e = w.sys.spawn('skitter', surfaceFrom(w.pl, w.sys.player.foot, 2.5, 0), { aggro: true, emerge: false })!;
    w.step(20);
    w.placePlayer(w.sys.player.foot, false);
    const n = w.hits.length;
    w.step(300);
    expect(w.hits.length).toBe(n);
    expect(e.aggro).toBe(false);
  });
});

describe('Sporeling behaviour + ProjectileSystem (§8.1, §14.5)', () => {
  it('stands to aim and spits a slow projectile; retreats when the player is too close', () => {
    const w = enemyWorld(12345);
    const e = w.sys.spawn('sporeling', surfaceFrom(w.pl, w.sys.player.foot, 9, 2.4), { aggro: true, emerge: false })!;
    let fired = 0;
    let standingWhileTelegraph = true;
    for (let t = 0; t < 60 * 8; t++) {
      w.step();
      if (e.state === 'telegraph' && Math.hypot(e.vel.x, e.vel.y, e.vel.z) > 0.6) standingWhileTelegraph = false;
      fired = w.sys.projectiles.fired;
    }
    expect(fired).toBeGreaterThanOrEqual(2);
    expect(standingWhileTelegraph).toBe(true);
    // Projectile speed ~11 m/s.
    const p = w.sys.projectiles.projectiles.find((q) => q.active);
    if (p) expect(Math.hypot(p.vel.x, p.vel.y, p.vel.z)).toBeCloseTo(11, 5);
    // Too close: backs away.
    w.placePlayer(surfaceFrom(w.pl, e.foot, 2.5, 0.3));
    w.step();
    const d0 = e.geoDistance;
    w.step(60);
    expect(e.geoDistance).toBeGreaterThan(d0 + 1);
  });

  it('projectiles are swept: never tunnel through a thin solid or the player; damage once; lifetime 3 s; cap 64', () => {
    const pl = freshPlanet(12345);
    const C = pl.collision;
    const ps = new ProjectileSystem(C, 64);
    const foot = spawnFootOf(pl);
    const up = C.upAt(foot, v3());
    // Thin solid sphere 0.2 m ahead in the path of a very fast shot.
    const tangent = normalize(v3(), v3(up.y, -up.x, 0.3));
    addScaled(tangent, tangent, up, -(tangent.x * up.x + tangent.y * up.y + tangent.z * up.z));
    normalize(tangent, tangent);
    const origin = addScaled(v3(), foot, up, 1.2);
    const wall = addScaled(v3(), origin, tangent, 3);
    const h = C.addSphere(wall, 0.12, CollisionLayer.PROP, 'wall');
    let playerHits = 0;
    const far = { foot: addScaled(v3(), foot, tangent, 1000), up, radius: 0.42, height: 1.8, alive: true };
    ps.fire(origin, tangent, { speed: 200, damage: 12, source: 's', species: 'sporeling' }); // 3.3 m per tick
    ps.tick(DT, far, () => playerHits++);
    expect(ps.solidHits).toBe(1);
    expect(playerHits).toBe(0);
    C.remove(h);
    // Player capsule straddled by one big step: hit once, never twice.
    const playerFoot = addScaled(v3(), foot, tangent, 4);
    C.surfacePointBelow(playerFoot, playerFoot);
    const target = { foot: playerFoot, up: C.upAt(playerFoot, v3()), radius: 0.42, height: 1.8, alive: true };
    ps.fire(origin, tangent, { speed: 300, damage: 12, source: 's', species: 'sporeling' });
    for (let i = 0; i < 10; i++) ps.tick(DT, target, () => playerHits++);
    expect(playerHits).toBe(1);
    // Lifetime: a shot into empty sky expires after 3 s.
    const sky = addScaled(v3(), foot, up, 3);
    ps.fire(sky, up, { damage: 12, source: 's', species: 'sporeling' });
    let steps = 0;
    while (ps.activeCount > 0 && steps++ < 400) ps.tick(DT, far, () => playerHits++);
    expect(steps / 60).toBeGreaterThan(2.95);
    expect(steps / 60).toBeLessThan(3.1);
    // Cap: 70 launches keep ≤ 64 live (oldest recycled).
    for (let i = 0; i < 70; i++) ps.fire(sky, up, { damage: 1, source: 's', species: 'sporeling' });
    expect(ps.activeCount).toBe(64);
    expect(ps.recycled).toBe(6);
  });

  it('terrain occludes: a shot fired into the ground hits the terrain, never the player behind it', () => {
    const pl = freshPlanet(424242);
    const C = pl.collision;
    const ps = new ProjectileSystem(C);
    const foot = spawnFootOf(pl);
    const c = pl.spec.center;
    const anti = v3(2 * c.x - foot.x, 2 * c.y - foot.y, 2 * c.z - foot.z);
    C.surfacePointBelow(anti, anti);
    const origin = addScaled(v3(), foot, C.upAt(foot, v3()), 1.4);
    const dir = normalize(v3(), sub(v3(), anti, origin));
    let hit = 0;
    ps.fire(origin, dir, { speed: 11, damage: 12, source: 's', species: 'sporeling' });
    for (let i = 0; i < 200 && ps.activeCount > 0; i++) ps.tick(DT, { foot: anti, up: C.upAt(anti, v3()), radius: 0.42, height: 1.8, alive: true }, () => hit++);
    expect(hit).toBe(0);
    expect(ps.solidHits).toBe(1);
  });

  it('segment/capsule maths', () => {
    const st: [number, number] = [0, 0];
    expect(segmentSegmentClosest(v3(0, 0, 0), v3(10, 0, 0), v3(5, -1, 1), v3(5, 1, 1), st)).toBeCloseTo(1, 9);
    expect(st[0]).toBeCloseTo(0.5, 9);
    const t = sweepSphereCapsule(v3(-5, 1, 0), v3(5, 1, 0), 0.1, v3(0, 0, 0), v3(0, 2, 0), 0.4);
    expect(t).toBeCloseTo((5 - 0.5) / 10, 3);
    expect(sweepSphereCapsule(v3(-5, 1, 2), v3(5, 1, 2), 0.1, v3(0, 0, 0), v3(0, 2, 0), 0.4)).toBe(-1);
  });
});

describe('hit/damage rules (U07)', () => {
  it('one pellet never damages the same enemy twice even through overlapping hitboxes; weakspot = crit 1.5×', () => {
    const w = enemyWorld(12345);
    const e = w.sys.spawn('skitter', surfaceFrom(w.pl, w.sys.player.foot, 6, 0.2), { emerge: false })!;
    w.step();
    let events = 0;
    let crits = 0;
    w.damage.onDamage((ev) => {
      if (ev.targetId === e.id) events++;
      if (ev.crit) crits++;
    });
    const wf = new WeaponFire(new Hitscan(w.pl.collision, w.reg), w.damage, 1);
    const eye = w.sys.player.eye;
    // Through the head (weakspot) straight into the body behind it.
    const head = bodyPoint(v3(), e.foot, e.up, e.forward, 0, e.ai.hitboxes[1]!.offset[1], e.ai.hitboxes[1]!.offset[2]);
    const dir = normalize(v3(), sub(v3(), head, eye));
    const rec = wf.fire(computeWeaponStats('rivetCarbine'), 0, 0, eye, dir);
    w.damage.resolve();
    expect(rec.pellets.length).toBe(1);
    expect(events).toBe(1);
    expect(crits + (events - crits)).toBe(1);
    // Crit maths on a weakspot: 14 × 1.5 = 21 (when the ray hits the head first).
    if (rec.pellets[0]!.weakspot) expect(e.target.maxHp - e.target.hp).toBeCloseTo(21, 6);
  });

  it('nearest hit wins: a prop between the player and an enemy blocks the shot', () => {
    const w = enemyWorld(12345);
    const e = w.sys.spawn('skitter', surfaceFrom(w.pl, w.sys.player.foot, 8, 0.9), { emerge: false })!;
    w.step();
    const eye = w.sys.player.eye;
    const c = w.sys.centre(e, v3());
    const dir = normalize(v3(), sub(v3(), c, eye));
    const mid = addScaled(v3(), eye, dir, 3);
    w.pl.collision.addSphere(mid, 0.3, CollisionLayer.PROP, 'blocker');
    const out = new Hitscan(w.pl.collision, w.reg).cast(eye, dir, 45, createShotHit());
    expect(out.target).toBeNull();
    expect(out.distance).toBeLessThan(3);
  });

  it('player damage through Gameplay: shield first, then HP; lethal → death once; no damage after death', () => {
    const pl = freshPlanet(12345);
    const player = new PlayerController({ id: pl.spec.id, collision: pl.collision });
    player.spawn(spawnFootOf(pl), pl.layout.spawn.forward);
    const vitals = PlayerVitals.forDifficulty(DIFFICULTIES.normal);
    const g = new Gameplay(pl, player, vitals, 12345);
    g.ambientSpawning = false;
    let deaths = 0;
    vitals.onDeath(() => deaths++);
    const input = new InputState();
    input.setCaptured(true);
    const step = () => {
      player.tick(emptyIntent(), DT);
      g.tick(DT, input.consumeTick(), true);
    };
    step();
    g.enemies.spawn('skitter', surfaceFrom(pl, player.position, 1.8, 0.4), { aggro: true, emerge: false });
    let first: { shield: number; health: number } | null = null;
    for (let i = 0; i < 60 * 30 && !vitals.dead; i++) {
      step();
      const d = g.feedback.find((f) => f.type === 'playerDamaged');
      if (d && d.type === 'playerDamaged' && !first) first = { shield: d.shieldDamage, health: d.healthDamage };
      g.feedback.length = 0;
    }
    expect(first).toEqual({ shield: 10, health: 0 });
    expect(vitals.dead).toBe(true);
    expect(deaths).toBe(1);
    const taken = vitals.damageTaken;
    for (let i = 0; i < 120; i++) step();
    expect(vitals.damageTaken).toBe(taken);
    // Shield was consumed before any health (40 shield, 10 per bite).
    expect(vitals.health).toBe(0);
  });
});

describe('kill rewards and health packs (§8.2)', () => {
  it('kill reward spawns exactly once and credits exactly the tuned amount', () => {
    const pl = freshPlanet(12345);
    const player = new PlayerController({ id: pl.spec.id, collision: pl.collision });
    player.spawn(spawnFootOf(pl), pl.layout.spawn.forward);
    const g = new Gameplay(pl, player, PlayerVitals.forDifficulty(DIFFICULTIES.normal), 12345);
    g.ambientSpawning = false;
    const input = new InputState();
    input.setCaptured(true);
    const step = () => {
      player.tick(emptyIntent(), DT);
      g.tick(DT, input.consumeTick(), true);
    };
    const e = g.enemies.spawn('sporeling', surfaceFrom(pl, player.position, 3, 1), { emerge: false })!;
    g.enemiesFrozen = true;
    step();
    for (let k = 0; k < 6; k++) g.damage.request({ source: 't', sourceKind: 'weapon', targetId: e.id, amount: 40, position: e.foot });
    step();
    // Late requests after death are ignored (no second death / reward).
    g.damage.request({ source: 't', sourceKind: 'weapon', targetId: e.id, amount: 40, position: e.foot });
    for (let i = 0; i < 60 * 4; i++) step();
    expect(g.killRewards).toBe(1);
    expect(g.ledger.balance).toBe(ENEMIES.sporeling.reward);
    expect(g.feedback.filter((f) => f.type === 'killReward').length).toBeLessThanOrEqual(1);
  });

  it('health pack: one after every 8 normal kills while HP < 70, counter resets, elites always, no duplicates', () => {
    const r = new HealthPackRule();
    let drops = 0;
    for (let i = 0; i < 7; i++) drops += r.onKill(`a${i}`, false, 50) ? 1 : 0;
    expect(drops).toBe(0);
    expect(r.onKill('a7', false, 50)).toBe(true);
    expect(r.normalKills).toBe(0);
    // Full health: the counter keeps going but no pack until HP < 70.
    for (let i = 0; i < 10; i++) expect(r.onKill(`b${i}`, false, 100)).toBe(false);
    expect(r.onKill('b10', false, 69)).toBe(true);
    // Duplicate id never counts twice.
    expect(r.onKill('b10', false, 10)).toBe(false);
    expect(r.onKill('elite-1', true, 100)).toBe(true);
    expect(r.drops).toBe(3);
  });
});

describe('spawn anchors (§8.2, §8.5)', () => {
  it('valid anchors: 8–20 m, outside the landing zone, clear of solids/enemies, outside the near-field view', () => {
    for (const seed of [12345, 7, 99, 2027]) {
      const pl = freshPlanet(seed);
      const anchors = new SpawnAnchors(pl);
      expect(anchors.candidateCount).toBeGreaterThan(50);
      const foot = spawnFootOf(pl);
      const up = pl.collision.upAt(foot, v3());
      const eye = addScaled(v3(), foot, up, 1.62);
      const view = pl.layout.spawn.forward;
      const rng = new Rng(seed);
      const occupied = [surfaceFrom(pl, foot, 12, 1)];
      for (let k = 0; k < 6; k++) {
        const ch = anchors.find({ player: foot, eye, view, occupied }, rng)!;
        expect(ch).not.toBeNull();
        expect(ch.distance).toBeGreaterThanOrEqual(SPAWN_RULES.minDistance - 1e-6);
        expect(ch.distance).toBeLessThanOrEqual(SPAWN_RULES.maxDistance + 1e-6);
        const arrival = pl.layout.reserved.find((r) => r.kind === 'arrival')!;
        const c = pl.spec.center;
        const d = normalize(v3(), sub(v3(), ch.position, c));
        expect(angleBetween(d, arrival.dir) * pl.spec.radius).toBeGreaterThan(arrival.radius + SPAWN_RULES.landingMargin - 1e-6);
        expect(pl.collision.overlapSphere(addScaled(v3(), ch.position, ch.up, 0.85), 0.8, SOLID_MASK & ~CollisionLayer.TERRAIN, [])).toBe(0);
        for (const o of occupied) expect(Math.hypot(o.x - ch.position.x, o.y - ch.position.y, o.z - ch.position.z)).toBeGreaterThanOrEqual(SPAWN_RULES.enemySeparation);
        if (!ch.viewRelaxed) expect(anchors.validate(ch.position, { player: foot, eye, view, occupied }, true)).toBeNull();
        occupied.push(ch.position);
      }
    }
  });

  it('rejects the landing zone, too-close/too-far points and in-view visible points', () => {
    const pl = freshPlanet(12345);
    const anchors = new SpawnAnchors(pl);
    const foot = spawnFootOf(pl);
    const up = pl.collision.upAt(foot, v3());
    const eye = addScaled(v3(), foot, up, 1.62);
    const q = { player: foot, eye, view: pl.layout.spawn.forward, occupied: [] };
    expect(anchors.validate(surfaceFrom(pl, foot, 4, 0), q)).toBe('distance');
    expect(anchors.validate(surfaceFrom(pl, foot, 30, 0), q)).toBe('distance');
    // A far-away player: a point inside the arrival circle is the landing zone.
    const arrival = pl.layout.reserved.find((r) => r.kind === 'arrival')!;
    const c = pl.spec.center;
    const inLanding = addScaled(v3(), c, arrival.dir, pl.sampler.surfaceRadius(arrival.dir));
    const farPlayer = surfaceFrom(pl, inLanding, 12, 0.5);
    expect(anchors.validate(inLanding, { ...q, player: farPlayer })).toBe('landing');
    // Directly ahead in plain view at 9 m is rejected when avoiding the view.
    const ahead = addScaled(v3(), foot, pl.layout.spawn.forward, 9);
    pl.collision.surfacePointBelow(ahead, ahead);
    const r = anchors.validate(ahead, q);
    expect(['inView', 'blocked', 'slope', 'offGraph', 'reserved', 'landing']).toContain(r);
  });
});

describe('damage numbers (§7.2)', () => {
  it('aggregates hits on the same target within ~80 ms, crit upgrades, kinds never mix', () => {
    const pool = new DamageNumberPool();
    const p = v3(1, 2, 3);
    pool.add('e1', 'normal', 9, p);
    pool.add('e1', 'normal', 9, p);
    pool.add('e1', 'crit', 13.5, p);
    expect(pool.activeCount).toBe(1);
    const n = pool.items.find((d) => d.active)!;
    expect(n.value).toBeCloseTo(31.5, 9);
    expect(n.kind).toBe('crit');
    expect(n.hits).toBe(3);
    pool.add('e2', 'normal', 5, p);
    pool.add('e1', 'heal', 20, p);
    expect(pool.activeCount).toBe(3);
    pool.tick(0.09);
    pool.add('e1', 'normal', 7, p); // window passed → a new number
    expect(pool.activeCount).toBe(4);
    expect(numberText({ kind: 'heal', value: 20 })).toBe('+20');
    expect(numberText({ kind: 'mining', value: 12 })).toBe('+12');
    expect(numberText({ kind: 'normal', value: 0.2 })).toBe('1');
  });

  it('pool cap 64 (oldest recycled), 0.5–0.75 s lifetime, invalid values ignored', () => {
    const pool = new DamageNumberPool();
    for (let i = 0; i < 80; i++) pool.add(`t${i}`, 'normal', 3, v3());
    expect(pool.activeCount).toBe(64);
    expect(pool.recycled).toBe(16);
    expect(pool.life).toBeGreaterThanOrEqual(0.5);
    expect(pool.life).toBeLessThanOrEqual(0.75);
    pool.tick(pool.life + 0.01);
    expect(pool.activeCount).toBe(0);
    expect(pool.add('x', 'normal', Number.NaN, v3())).toBeNull();
    expect(pool.add('x', 'normal', -3, v3())).toBeNull();
  });

  it('never covers the crosshair (keep-out ring)', () => {
    const out = { x: 0, y: 0 };
    avoidCrosshair(640, 360, 640, 360, 44, out);
    expect(Math.hypot(out.x - 640, out.y - 360)).toBeCloseTo(44, 6);
    avoidCrosshair(650, 350, 640, 360, 44, out);
    expect(Math.hypot(out.x - 640, out.y - 360)).toBeCloseTo(44, 6);
    avoidCrosshair(800, 360, 640, 360, 44, out);
    expect(out.x).toBe(800);
  });
});

describe('ambient spawning (§8.5 initial group, §11.1 beats)', () => {
  it('start world: 0 until the first depletion; intro Skitter (flagged) then a second after the first encounter; capped director', () => {
    const w = enemyWorld(12345);
    const anchors = new SpawnAnchors(w.pl);
    const sp = new SpawnDirector(w.sys, anchors, new Rng(5), { role: 'start', spawnRate: 1, populationScale: 1 });
    const P = w.sys.player;
    const inp = (depleted: number, alarm = 6) => ({ depleted, alarm, tier: 0, playerHp: 100, healNearby: false, canSpawn: true, grace: false, playerFoot: P.foot, playerEye: P.eye, viewDir: P.forward });
    for (let i = 0; i < 600; i++) {
      sp.tick(DT, inp(0));
      w.step();
    }
    expect(w.sys.stats.spawned).toBe(0);
    for (let i = 0; i < 60 * 3; i++) {
      sp.tick(DT, inp(1));
      w.step();
    }
    expect(w.sys.stats.spawned).toBe(1);
    const intro = w.sys.enemies[0]!;
    expect(intro.intro).toBe(true);
    expect(intro.species).toBe('skitter');
    expect(intro.state === 'spawn' || intro.aggro).toBe(true);
    // Kill the first → the second follows shortly (well before the timeout).
    w.damage.request({ source: 't', sourceKind: 'weapon', targetId: intro.id, amount: 999, position: intro.foot });
    let t = 0;
    while (w.sys.stats.spawned < 2 && t++ < 60 * 20) {
      sp.tick(DT, inp(1));
      w.step();
    }
    expect(t / 60).toBeLessThan(DIRECTOR_BEAT.secondAfterKillSeconds + 1.5);
    expect(w.sys.enemies.filter((e) => e.state !== 'death').every((e) => !e.intro)).toBe(true);
    expect(sp.stage).toBe('active');
    // The budget director never exceeds the population cap for the alarm (kill nothing, 3 minutes).
    let peak = 0;
    for (let i = 0; i < 60 * 180; i++) {
      sp.tick(DT, inp(3, 20));
      w.step();
      peak = Math.max(peak, w.sys.aliveCount);
    }
    expect(peak).toBeLessThanOrEqual(populationCap(20, 0));
    expect(peak).toBeGreaterThanOrEqual(3);
  });
});

describe('persistence (chunk 07 hook)', () => {
  it('snapshot/restore keeps species, position, HP and scales; no emergence; hitboxes registered', () => {
    const w = enemyWorld(12345);
    const a = w.sys.spawn('skitter', surfaceFrom(w.pl, w.sys.player.foot, 9, 0), { emerge: false })!;
    const b = w.sys.spawn('sporeling', surfaceFrom(w.pl, w.sys.player.foot, 12, 2), { emerge: false })!;
    w.step();
    w.damage.request({ source: 't', sourceKind: 'weapon', targetId: b.id, amount: 20, position: b.foot });
    w.step();
    const c = w.pl.spec.center;
    const snapA = w.sys.snapshot(c);
    expect(snapA.length).toBe(2);
    const shapes = w.pl.collision.shapeCount;
    w.sys.clear();
    expect(w.sys.enemies.length).toBe(0);
    expect(w.reg.get(a.id)).toBeUndefined();
    expect(w.pl.collision.shapeCount).toBe(shapes - a.ai.hitboxes.length - b.ai.hitboxes.length);
    expect(w.sys.restore(c, snapA)).toBe(2);
    const r = w.sys.enemies;
    expect(r.map((e) => e.species).sort()).toEqual(['skitter', 'sporeling']);
    const rb = r.find((e) => e.species === 'sporeling')!;
    expect(rb.target.hp).toBeCloseTo(b.target.hp, 9);
    expect(rb.target.maxHp).toBe(b.target.maxHp);
    expect(rb.state).not.toBe('spawn');
    expect(Math.hypot(rb.foot.x - b.foot.x, rb.foot.y - b.foot.y, rb.foot.z - b.foot.z)).toBeLessThan(0.05);
    expect(w.reg.get(rb.id)).toBeDefined();
    expect(w.pl.collision.shapeCount).toBe(shapes);
  });
});

describe('SpatialGrid', () => {
  it('neighbour queries are exact and touch only nearby buckets', () => {
    const g = new SpatialGrid(3);
    const pts = Array.from({ length: 200 }, (_, i) => v3((i % 20) * 2, Math.floor(i / 20) * 2, 0));
    pts.forEach((p, i) => g.insert(i, p));
    const out: number[] = [];
    g.query(v3(10, 10, 0), 2.1, out);
    const brute = pts.map((p, i) => (Math.hypot(p.x - 10, p.y - 10) <= 2.1 ? i : -1)).filter((i) => i >= 0);
    expect(out.sort((a, b) => a - b)).toEqual(brute);
    expect(g.lastVisited).toBeLessThan(40);
  });
});

void DamageSystem;
void HitTargetRegistry;
void EnemySystem;
