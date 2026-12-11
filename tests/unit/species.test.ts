/**
 * Chunk 09 wildlife (spec §8.1): Leaper commits its landing point and can miss; Bulwark front-shell
 * armour by hit direction (per Scatter pellet and per Arc link), obstacle impact stun exposing the
 * seam; Nodekeeper attack rotation (one telegraph at a time), summon respecting the cap, exposed
 * core ×1.5, enrage cadence, jumpable/outrunnable surface wave.
 */
import { describe, expect, it } from 'vitest';
import { bulwarkArmour, isFrontalHit } from '../../src/combat/EnemyFactory';
import { Hitscan } from '../../src/combat/Hitscan';
import { WeaponFire } from '../../src/combat/WeaponFire';
import type { DamageEvent } from '../../src/combat/DamageSystem';
import type { Enemy } from '../../src/combat/Enemy';
import type { EnemyEvent } from '../../src/combat/EnemySystem';
import { BULWARK, ENEMIES, ENEMY_SPECIALS, LEAPER, NODEKEEPER } from '../../src/config/enemies';
import { addScaled, copy, normalize, sub, v3, type V3 } from '../../src/math/vec3';
import { computeWeaponStats } from '../../src/player/WeaponController';
import { enemyWorld, surfaceFrom, type EnemyWorld } from './enemyHarness';
import { bodyPoint } from '../../src/combat/EnemyFactory';
import { CollisionLayer } from '../../src/world/CollisionWorld';

function spawnAhead(w: EnemyWorld, species: Enemy['species'], dist: number, angle = 0.3): Enemy {
  const p = surfaceFrom(w.pl, w.sys.player.foot, dist, angle);
  const e = w.sys.spawn(species, addScaled(v3(), p, w.sys.player.up, 1), { emerge: false, aggro: true, cooldown: 0 });
  if (!e) throw new Error('spawn failed');
  return e;
}

function drain(w: EnemyWorld, out: EnemyEvent[]): void {
  for (const e of w.sys.events) out.push(e);
  w.sys.events.length = 0;
}

/** A clear spot: player and creature on open ground (no props within the test radius). */
function openWorld(seed = 12345): EnemyWorld {
  const w = enemyWorld(seed);
  return w;
}

describe('Leaper pounce (§8.1)', () => {
  it('commits the landing point at telegraph start and never homes; a sidestep makes it miss', () => {
    const w = openWorld();
    const e = spawnAhead(w, 'leaper', 7);
    let land: V3 | null = null;
    let t = 0;
    while (e.state !== 'telegraph' && t++ < 600) w.step();
    expect(e.state).toBe('telegraph');
    land = copy(v3(), e.land);
    // The player dodges sideways 4.5 m right after the warning appears.
    const side = surfaceFrom(w.pl, w.sys.player.foot, 4.5, Math.PI / 2 + 0.3);
    w.placePlayer(side);
    let maxDrift = 0;
    let wasAirborne = false;
    t = 0;
    while (e.state !== 'recover' && t++ < 240) {
      w.step();
      maxDrift = Math.max(maxDrift, Math.hypot(e.land.x - land.x, e.land.y - land.y, e.land.z - land.z));
      if (e.airborne) wasAirborne = true;
      if (e.airborne) expect(e.lift).toBeGreaterThanOrEqual(0);
    }
    expect(wasAirborne).toBe(true);
    expect(maxDrift).toBe(0);
    expect(Math.hypot(e.foot.x - land.x, e.foot.y - land.y, e.foot.z - land.z)).toBeLessThan(0.6);
    expect(e.missed).toBe(true);
    expect(w.hits.length).toBe(0);
    expect(w.sys.stats.pounceMisses).toBeGreaterThanOrEqual(1);
    // Missed pounce = longer stumble (punish window).
    expect(e.recoverDuration).toBeCloseTo(LEAPER.recoverMiss, 5);
  });

  it('a standing target takes the 18-damage landing shock exactly once', () => {
    const w = openWorld();
    const e = spawnAhead(w, 'leaper', 6);
    let t = 0;
    while (e.attacks < 1 && t++ < 600) w.step();
    while (e.state !== 'recover' && t++ < 900) w.step();
    expect(w.hits.length).toBe(1);
    expect(w.hits[0]!.amount).toBe(ENEMIES.leaper.attack.damage);
    expect(w.hits[0]!.kind).toBe('shock');
    expect(e.missed).toBe(false);
  });

  it('telegraph lasts 0.65 s and the cooldown is 3.5 s', () => {
    const w = openWorld();
    const e = spawnAhead(w, 'leaper', 7);
    const ev: EnemyEvent[] = [];
    for (let i = 0; i < 60 * 10; i++) {
      w.step();
      drain(w, ev);
    }
    const tele = ev.filter((x) => x.type === 'telegraph').length;
    expect(tele).toBeGreaterThanOrEqual(2);
    expect(tele).toBeLessThanOrEqual(Math.ceil(10 / (ENEMIES.leaper.attack.cooldownSeconds)) + 1);
    expect(e.telegraphDuration).toBeCloseTo(0.65, 5);
  });
});

describe('Bulwark front shell (§8.1)', () => {
  it('armour by hit direction vs facing: −55 % from the front, full damage from behind / weakspot', () => {
    const w = openWorld();
    const e = spawnAhead(w, 'bulwark', 6);
    const f = e.forward;
    const front = { source: 't', sourceKind: 'weapon' as const, targetId: e.id, amount: 20, position: e.foot, direction: v3(-f.x, -f.y, -f.z) };
    expect(bulwarkArmour(e, front)).toBeCloseTo(0.45, 6);
    expect(bulwarkArmour(e, { ...front, direction: v3(f.x, f.y, f.z) })).toBe(1);
    expect(bulwarkArmour(e, { ...front, weakspot: true })).toBe(1);
    // ±70° cone.
    const side = v3();
    const right = normalize(v3(), v3(f.y * e.up.z - f.z * e.up.y, f.z * e.up.x - f.x * e.up.z, f.x * e.up.y - f.y * e.up.x));
    const ang = (65 * Math.PI) / 180;
    side.x = -f.x * Math.cos(ang) + right.x * Math.sin(ang); side.y = -f.y * Math.cos(ang) + right.y * Math.sin(ang); side.z = -f.z * Math.cos(ang) + right.z * Math.sin(ang);
    expect(isFrontalHit(e.foot, e.up, e.forward, e.foot, side)).toBe(true);
    const ang2 = (80 * Math.PI) / 180;
    side.x = -f.x * Math.cos(ang2) + right.x * Math.sin(ang2); side.y = -f.y * Math.cos(ang2) + right.y * Math.sin(ang2); side.z = -f.z * Math.cos(ang2) + right.z * Math.sin(ang2);
    expect(isFrontalHit(e.foot, e.up, e.forward, e.foot, side)).toBe(false);
    // Through the damage system: event flagged armoured, amount reduced; rear hit is not.
    const evs: DamageEvent[] = [];
    w.damage.onDamage((x) => evs.push(x));
    w.damage.request(front);
    w.damage.request({ ...front, direction: v3(f.x, f.y, f.z) });
    w.damage.resolve();
    expect(evs[0]!.armoured).toBe(true);
    expect(evs[0]!.amount).toBeCloseTo(9, 6);
    expect(evs[1]!.armoured).toBe(false);
    expect(evs[1]!.amount).toBeCloseTo(20, 6);
  });

  it('applies per Scatter pellet (front shots all armoured) and per Arc link direction', () => {
    const w = openWorld();
    w.sys.player.alive = false; // keep it still and passive
    const e = spawnAhead(w, 'bulwark', 6);
    // Face the creature toward the player exactly.
    const toPlayer = normalize(v3(), sub(v3(), w.sys.player.foot, e.foot));
    addScaled(toPlayer, toPlayer, e.up, -(toPlayer.x * e.up.x + toPlayer.y * e.up.y + toPlayer.z * e.up.z));
    normalize(e.forward, toPlayer);
    w.sys.tick(0); // hitboxes follow the pose
    const hitscan = new Hitscan(w.pl.collision, w.reg);
    const wf = new WeaponFire(hitscan, w.damage, 99, () => []);
    const evs: DamageEvent[] = [];
    w.damage.onDamage((x) => evs.push(x));
    const eye = w.sys.player.eye;
    const aim = normalize(v3(), sub(v3(), bodyPoint(v3(), e.foot, e.up, e.forward, 0, 0.78, 0.38), eye));
    const rec = wf.fire(computeWeaponStats('scatterDrill'), 0, 0, eye, aim);
    w.damage.resolve();
    const onBulwark = evs.filter((x) => x.targetId === e.id);
    expect(rec.pellets.filter((p) => p.targetId === e.id).length).toBeGreaterThanOrEqual(4);
    expect(onBulwark.length).toBe(rec.pellets.filter((p) => p.targetId === e.id).length);
    expect(onBulwark.every((x) => x.armoured || x.crit)).toBe(true);
    // An Arc link arriving from BEHIND (previous target on its rear side) is not armoured.
    evs.length = 0;
    const behind = bodyPoint(v3(), e.foot, e.up, e.forward, 0, 0.7, -3);
    const centre = bodyPoint(v3(), e.foot, e.up, e.forward, 0, 0.7, 0);
    const linkDir = normalize(v3(), sub(v3(), centre, behind));
    w.damage.request({ source: 'arcDriver', sourceKind: 'weapon', targetId: e.id, amount: 16, weakspot: false, position: centre, direction: linkDir });
    w.damage.request({ source: 'arcDriver', sourceKind: 'weapon', targetId: e.id, amount: 16, weakspot: false, position: centre, direction: v3(-linkDir.x, -linkDir.y, -linkDir.z) });
    w.damage.resolve();
    expect(evs[0]!.armoured).toBe(false);
    expect(evs[1]!.armoured).toBe(true);
  });

  it('a charge into an obstacle interrupts it and exposes the seam weakspot for 1.4 s', () => {
    const w = openWorld();
    const C = w.pl.collision;
    const c = w.pl.spec.center;
    // Find a solid prop that a 4 m run-up and the player's spot on its far side can use.
    let ok = false;
    for (const prop of w.pl.layout.props) {
      if (!prop.solid || prop.category !== 'cluster' || prop.footprint < 0.6) continue;
      const base = v3(c.x + prop.position.x, c.y + prop.position.y, c.z + prop.position.z);
      for (let a = 0; a < 6 && !ok; a++) {
        const start = surfaceFrom(w.pl, base, prop.footprint + 3.5, a);
        const playerAt = surfaceFrom(w.pl, base, prop.footprint + 2.5, a + Math.PI);
        const up = C.upAt(start, v3());
        const probe = addScaled(v3(), start, up, 0.9);
        if (C.overlapSphere(probe, 0.85, CollisionLayer.PROP | CollisionLayer.DEPOSIT, []) > 0) continue;
        w.placePlayer(playerAt);
        w.sys.player.alive = true;
        const e = w.sys.spawn('bulwark', addScaled(v3(), start, up, 1), { emerge: false, aggro: true, cooldown: 0, forward: sub(v3(), base, start) });
        if (!e) continue;
        // Wind up toward the player (who stands behind the prop) and release.
        w.sys.setState(e, 'telegraph');
        e.telegraphDuration = 0.05;
        const ev: EnemyEvent[] = [];
        let t = 0;
        while (e.state !== 'recover' && t++ < 200) {
          w.step();
          drain(w, ev);
        }
        if (!ev.some((x) => x.type === 'impact')) {
          e.target.alive = false;
          w.reg.unregister(e.id);
          w.sys.enemies.splice(w.sys.enemies.indexOf(e), 1);
          continue;
        }
        ok = true;
        expect(e.exposed).toBeGreaterThan(1.3);
        expect(e.recoverDuration).toBeCloseTo(ENEMY_SPECIALS.bulwark.weakspotExposeSeconds, 5);
        expect(w.hits.length).toBe(0);
        // The seam hitbox is live while exposed: a weakspot hit is a crit and ignores the shell.
        const evs: DamageEvent[] = [];
        w.damage.onDamage((x) => evs.push(x));
        w.damage.request({ source: 't', sourceKind: 'weapon', targetId: e.id, amount: 10, weakspot: true, position: e.foot, direction: v3(-e.forward.x, -e.forward.y, -e.forward.z) });
        w.damage.resolve();
        expect(evs[0]!.crit).toBe(true);
        expect(evs[0]!.armoured).toBe(false);
        expect(evs[0]!.amount).toBeCloseTo(15, 6);
        const seam = e.hitboxes[3]!;
        expect(C.getShape(seam)).toBeTruthy();
        // After the exposure the seam closes again.
        for (let i = 0; i < 100; i++) w.step();
        expect(e.exposed).toBe(0);
      }
      if (ok) break;
    }
    expect(ok).toBe(true);
  });

  it('a clean charge into the player slams once for 24', () => {
    const w = openWorld();
    const e = spawnAhead(w, 'bulwark', 5, 0.2);
    let t = 0;
    while (e.attacks < 1 && t++ < 900) w.step();
    while (e.state === 'attack' && t++ < 1200) w.step();
    expect(w.hits.length).toBe(1);
    expect(w.hits[0]!.amount).toBe(ENEMIES.bulwark.attack.damage);
    expect(BULWARK.chargeSpeed).toBeGreaterThan(ENEMIES.bulwark.speed);
  });
});

describe('Nodekeeper elite (§8.1)', () => {
  it('rotates wave / fan / root attacks, never two telegraphs at once, cooldown between attacks', () => {
    const w = openWorld();
    w.sys.summonLimit = () => 4;
    const e = spawnAhead(w, 'nodekeeper', 7);
    const ev: EnemyEvent[] = [];
    for (let i = 0; i < 60 * 40; i++) {
      w.step();
      drain(w, ev);
    }
    const seq = ev.filter((x) => (x.type === 'telegraph' || x.type === 'strike') && x.id === e.id);
    // Strict alternation telegraph → strike → telegraph …
    for (let i = 0; i < seq.length; i++) expect(seq[i]!.type).toBe(i % 2 === 0 ? 'telegraph' : 'strike');
    const kinds = seq.filter((x) => x.type === 'telegraph').map((x) => (x as { attack?: number }).attack);
    expect(new Set(kinds)).toEqual(new Set([0, 1, 2]));
    expect(w.sys.stats.waves).toBeGreaterThan(0);
    expect(w.sys.stats.fans).toBeGreaterThan(0);
    expect(w.sys.stats.summons).toBeGreaterThan(0);
  });

  it('summon respects the active cap (skipped at 0, partial at 1)', () => {
    const w = openWorld();
    w.sys.summonLimit = () => 0;
    const e = spawnAhead(w, 'nodekeeper', 7);
    const ev: EnemyEvent[] = [];
    for (let i = 0; i < 60 * 30; i++) {
      w.step();
      drain(w, ev);
    }
    expect(ev.some((x) => x.type === 'telegraph' && (x as { attack?: number }).attack === 2)).toBe(false);
    expect(w.sys.aliveCount).toBe(1);
    let room = 1;
    w.sys.summonLimit = () => room;
    expect(w.sys.summon(e, 2)).toBe(1);
    room = 0;
    expect(w.sys.summon(e, 2)).toBe(0);
  });

  it('core exposed only during recovery (×1.5), enrage below 50 % (+15 % cadence, event once)', () => {
    const w = openWorld();
    const e = spawnAhead(w, 'nodekeeper', 7);
    const C = w.pl.collision;
    const core = e.hitboxes[3]!;
    let sawExposed = false;
    for (let i = 0; i < 60 * 12; i++) {
      w.step();
      const enabled = (C.getShape(core) as unknown as { enabled?: boolean }) && e.exposed > 0;
      if (e.state === 'recover' && e.exposed > 0) sawExposed = true;
      if (e.state === 'telegraph') expect(e.exposed).toBe(0);
      void enabled;
    }
    expect(sawExposed).toBe(true);
    const evs: DamageEvent[] = [];
    w.damage.onDamage((x) => evs.push(x));
    w.damage.request({ source: 't', sourceKind: 'weapon', targetId: e.id, amount: 20, weakspot: true, position: e.foot });
    w.damage.resolve();
    expect(evs[0]!.amount).toBeCloseTo(20 * ENEMY_SPECIALS.nodekeeper.coreMultiplier, 6);
    // Enrage.
    const ev: EnemyEvent[] = [];
    drain(w, ev);
    w.damage.request({ source: 't', sourceKind: 'weapon', targetId: e.id, amount: e.target.hp - e.target.maxHp * 0.45, position: e.foot });
    w.damage.resolve();
    drain(w, ev);
    expect(e.enraged).toBe(true);
    w.damage.request({ source: 't', sourceKind: 'weapon', targetId: e.id, amount: 5, position: e.foot });
    w.damage.resolve();
    drain(w, ev);
    expect(ev.filter((x) => x.type === 'enrage').length).toBe(1);
    let t = 0;
    while (e.state !== 'telegraph' && t++ < 60 * 10) w.step();
    const base = [NODEKEEPER.waveTelegraph, NODEKEEPER.fanTelegraph, ENEMY_SPECIALS.nodekeeper.rootSeconds][e.attackKind]!;
    expect(e.telegraphDuration).toBeCloseTo(base / 1.15, 5);
    while (e.state !== 'attack' && t++ < 60 * 12) w.step();
    expect(e.cooldown).toBeLessThanOrEqual(ENEMIES.nodekeeper.attack.cooldownSeconds / 1.15 + 1e-6);
  });

  it('surface wave: a standing player is hit once; jumping over it or standing beyond 9 m avoids it', () => {
    for (const mode of ['stand', 'jump', 'far'] as const) {
      const w = openWorld();
      const e = spawnAhead(w, 'nodekeeper', mode === 'far' ? 10.5 : 6);
      w.sys.player.alive = false;
      w.sys.tick(0);
      w.sys.player.alive = true;
      e.geoDistance = 6;
      w.sys.spawnWave(e);
      e.state = 'idle';
      e.aggro = false;
      for (let i = 0; i < 120; i++) {
        if (mode === 'jump') {
          const P = w.sys.player;
          // Feet 1 m above the ground while the ring passes.
          const g = C0(w);
          addScaled(P.foot, g, P.up, 1);
        }
        w.sys.tick(1 / 60);
        w.damage.resolve();
        e.state = 'idle';
      }
      const waveHits = w.hits.filter((h) => h.kind === 'wave').length;
      expect(waveHits).toBe(mode === 'stand' ? 1 : 0);
    }
  });
});

function C0(w: EnemyWorld): V3 {
  const P = w.sys.player;
  const g = w.pl.collision.surfacePointBelow(addScaled(v3(), P.foot, P.up, 2), v3());
  return g;
}
