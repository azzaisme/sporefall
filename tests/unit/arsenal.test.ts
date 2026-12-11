/**
 * U08 (chunk 08) — the full arsenal: Scatter Drill and Arc Driver rates, magazines, reloads,
 * switching among owned weapons (keys + wheel), Expanded Magazine capacity, scatter pattern
 * determinism + falloff, a pellet never hitting the same enemy twice, arc chain rules (alive,
 * ≤ 5 m hops, line of sight, no repeats, max 2, no mining chain, damage once), accuracy stats.
 */
import { describe, expect, it } from 'vitest';
import { InputState } from '../../src/app/InputState';
import { Gameplay } from '../../src/app/Gameplay';
import { DIFFICULTIES } from '../../src/config/difficulty';
import { SCATTER_PATTERN, WEAPONS, WEAPON_STATE, type WeaponId } from '../../src/config/weapons';
import { falloffMultiplier } from '../../src/combat/Hitscan';
import { scatterPelletDirection } from '../../src/combat/WeaponFire';
import type { DamageEvent } from '../../src/combat/DamageSystem';
import { angleBetween } from '../../src/math/sphere';
import { addScaled, normalize, sub, v3, type V3 } from '../../src/math/vec3';
import { emptyIntent, PlayerController } from '../../src/player/PlayerController';
import { PlayerVitals } from '../../src/player/PlayerVitals';
import { computeWeaponStats, emptyWeaponInput, WeaponController, type WeaponInput } from '../../src/player/WeaponController';
import { CollisionLayer, SOLID_MASK } from '../../src/world/CollisionWorld';
import { generatePlanet, safehavenSpec } from '../../src/world/Planet';
import { surfaceFrom } from './enemyHarness';

const DT = 1 / 60;
const CTX = { canAct: true, moving: false, mining: false };

function rig(owned: WeaponId[]) {
  const shots: { t: number; weapon: WeaponId }[] = [];
  let t = 0;
  const wc = new WeaponController((st) => shots.push({ t, weapon: st.id }), owned);
  const step = (input: Partial<WeaponInput> = {}, ctx = CTX) => {
    wc.tick(DT, { ...emptyWeaponInput(), ...input }, ctx);
    t += DT;
  };
  const settle = () => { for (let i = 0; i < 30; i++) step(); };
  return { wc, shots, step, settle, get t() { return t; } };
}

describe('Scatter Drill / Arc Driver weapon state (U08)', () => {
  for (const id of ['scatterDrill', 'arcDriver'] as const) {
    const T = WEAPONS[id];
    it(`${T.name}: semi-auto ${T.fireRate}/s — holding fires once, mashing is capped at the rate`, () => {
      const r = rig([id]);
      r.settle();
      for (let i = 0; i < 120; i++) r.step({ fireHeld: true, firePressed: i === 0 });
      expect(r.shots.length).toBe(1);
      // Mash every tick for 3 s (plenty of ammo for the arc; scatter empties at 6 then reloads).
      const r2 = rig([id]);
      r2.settle();
      for (let i = 0; i < 180; i++) r2.step({ fireHeld: true, firePressed: true });
      const ts = r2.shots.map((s) => s.t);
      for (let i = 1; i < ts.length; i++) {
        const gap = ts[i]! - ts[i - 1]!;
        expect(gap).toBeGreaterThanOrEqual(1 / T.fireRate - DT - 1e-9);
      }
      // A 3 s window at the rate (minus reload time for the 6-round drill).
      const expected = id === 'arcDriver' ? Math.floor(3 * T.fireRate) : T.magazine;
      expect(ts.length).toBeGreaterThanOrEqual(expected - 1);
      expect(ts.length).toBeLessThanOrEqual(expected + 1);
    });

    it(`${T.name}: magazine ${T.magazine}, ${T.reloadSeconds} s reload (auto on empty), no firing until complete`, () => {
      const r = rig([id]);
      r.settle();
      expect(r.wc.ammo()).toBe(T.magazine);
      let fired = 0;
      for (let i = 0; i < 600 && fired < T.magazine; i++) {
        const before = r.shots.length;
        r.step({ firePressed: true, fireHeld: true });
        fired += r.shots.length - before;
        if (fired >= T.magazine) break;
        for (let k = 0; k < Math.ceil(60 / T.fireRate); k++) r.step();
      }
      expect(r.wc.ammo()).toBe(0);
      expect(r.wc.reloading).toBe(true);
      const startT = r.t - DT;
      while (r.wc.reloading) {
        const n = r.shots.length;
        r.step({ firePressed: true, fireHeld: true });
        if (r.wc.reloading) expect(r.shots.length).toBe(n); // nothing fires mid-reload
      }
      expect(r.t - startT).toBeCloseTo(T.reloadSeconds, 1);
      // Refilled on the completing tick (the buffered trigger may fire right after it).
      expect(r.wc.ammo()).toBeGreaterThanOrEqual(T.magazine - 1);
    });
  }

  it('reload interruption: switching weapons cancels the reload and keeps both magazines', () => {
    const r = rig(['rivetCarbine', 'scatterDrill', 'arcDriver']);
    r.settle();
    r.step({ select: 'scatterDrill' });
    for (let i = 0; i < 30; i++) r.step();
    r.step({ firePressed: true, fireHeld: true });
    expect(r.wc.ammo('scatterDrill')).toBe(5);
    r.step({ reloadPressed: true });
    expect(r.wc.reloading).toBe(true);
    for (let i = 0; i < 20; i++) r.step();
    r.step({ select: 'arcDriver' });
    expect(r.wc.reloading).toBe(false);
    expect(r.wc.equipped).toBe('arcDriver');
    expect(r.wc.ammo('scatterDrill')).toBe(5);
    expect(r.wc.ammo('arcDriver')).toBe(10);
    const ev = r.wc.drainEvents([]);
    expect(ev.some((e) => e.type === 'reloadCancelled')).toBe(true);
  });

  it('switching: 1/2/3 select owned weapons only, the wheel cycles owned in order, swap < 0.25 s blocks fire', () => {
    const r = rig(['rivetCarbine', 'arcDriver']);
    r.settle();
    r.step({ select: 'scatterDrill' }); // not owned → ignored
    expect(r.wc.equipped).toBe('rivetCarbine');
    r.step({ cycle: 1 });
    expect(r.wc.equipped).toBe('arcDriver');
    expect(r.wc.displayed).toBe('rivetCarbine'); // old weapon still lowering
    expect(WEAPON_STATE.swapSeconds).toBeLessThan(0.25);
    r.step({ firePressed: true, fireHeld: true });
    expect(r.shots.length).toBe(0);
    let n = 0;
    while (r.wc.swapping) { r.step(); n++; }
    expect(n * DT).toBeLessThan(0.25);
    expect(r.wc.displayed).toBe('arcDriver');
    r.step({ cycle: 1 });
    for (let i = 0; i < 20; i++) r.step();
    expect(r.wc.equipped).toBe('rivetCarbine'); // wraps
    r.step({ cycle: -1 });
    for (let i = 0; i < 20; i++) r.step();
    expect(r.wc.equipped).toBe('arcDriver');
    r.step({ select: 'rivetCarbine' });
    for (let i = 0; i < 20; i++) r.step();
    expect(r.wc.equipped).toBe('rivetCarbine');
  });

  it('own(id, equip): a terminal unlock adds the weapon with a full magazine and equips it', () => {
    const r = rig(['rivetCarbine']);
    r.settle();
    r.wc.own('scatterDrill', true);
    expect(r.wc.owned).toEqual(['rivetCarbine', 'scatterDrill']);
    expect(r.wc.equipped).toBe('scatterDrill');
    expect(r.wc.ammo('scatterDrill')).toBe(6);
    for (let i = 0; i < 20; i++) r.step();
    r.step({ firePressed: true });
    expect(r.shots.at(-1)?.weapon).toBe('scatterDrill');
  });

  it('Expanded Magazine: capacity rounds up per weapon; rounds are not conjured — the next reload fills', () => {
    const r = rig(['rivetCarbine', 'scatterDrill', 'arcDriver']);
    r.settle();
    let mag = 1;
    r.wc.modifiers = () => ({ damage: 1, fireRate: 1, magazine: mag, reload: 1 });
    mag = 1.25;
    expect(computeWeaponStats('rivetCarbine', r.wc.modifiers()).magazine).toBe(30);
    expect(computeWeaponStats('scatterDrill', r.wc.modifiers()).magazine).toBe(8); // ceil(7.5)
    expect(computeWeaponStats('arcDriver', r.wc.modifiers()).magazine).toBe(13); // ceil(12.5)
    mag = 1.5;
    expect(computeWeaponStats('scatterDrill', r.wc.modifiers()).magazine).toBe(9);
    expect(r.wc.ammo('rivetCarbine')).toBe(24);
    r.step({ reloadPressed: true });
    expect(r.wc.reloading).toBe(true);
    while (r.wc.reloading) r.step();
    expect(r.wc.ammo('rivetCarbine')).toBe(36);
  });
});

describe('scatter pattern + falloff (U08)', () => {
  it('falloff: 100 % within 8 m, linear to 45 % at 20 m', () => {
    const T = WEAPONS.scatterDrill;
    const f = (d: number) => falloffMultiplier(d, T.falloff.start, T.range, T.falloff.minFraction);
    expect(f(2)).toBe(1);
    expect(f(8)).toBe(1);
    expect(f(14)).toBeCloseTo(0.725, 6);
    expect(f(20)).toBeCloseTo(0.45, 6);
  });

  it('8 pellets in a deterministic ~10° pattern: same (seed, shot) → same rays; inside the cone; well spread', () => {
    const dir = normalize(v3(), v3(0.2, 0.3, -1));
    const half = (WEAPONS.scatterDrill.spreadDeg[0] * Math.PI) / 180;
    expect(WEAPONS.scatterDrill.pellets).toBe(8);
    expect(SCATTER_PATTERN.points.length).toBe(8);
    const shot = (seed: number, i: number) => Array.from({ length: 8 }, (_, k) => scatterPelletDirection(v3(), dir, half, seed, i, k));
    const a = shot(77, 3), b = shot(77, 3), c = shot(77, 4);
    for (let k = 0; k < 8; k++) {
      expect(a[k]!.x).toBe(b[k]!.x);
      expect(a[k]!.z).toBe(b[k]!.z);
      expect(angleBetween(a[k]!, dir)).toBeLessThanOrEqual(half + 1e-9);
    }
    expect(a.some((p, k) => angleBetween(p, c[k]!) > 1e-4)).toBe(true);
    // Spread: total cone ≈ 10° (max pair ≥ 7°), no two pellets nearly coincident (≥ 1°).
    let maxPair = 0, minPair = Infinity;
    for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) {
      const ang = (angleBetween(a[i]!, a[j]!) * 180) / Math.PI;
      maxPair = Math.max(maxPair, ang);
      minPair = Math.min(minPair, ang);
    }
    expect(maxPair).toBeGreaterThan(7);
    expect(maxPair).toBeLessThanOrEqual(10 + 1e-6);
    expect(minPair).toBeGreaterThan(1);
  });
});

// ---------------------------------------------------------------- integration on a real planet

function world(seed = 4242) {
  const pl = generatePlanet(safehavenSpec(seed));
  const player = new PlayerController({ id: pl.spec.id, collision: pl.collision });
  const c = pl.spec.center;
  const s = pl.layout.spawn;
  player.spawn(v3(c.x + s.position.x, c.y + s.position.y, c.z + s.position.z), s.forward);
  const vitals = PlayerVitals.forDifficulty(DIFFICULTIES.normal);
  const g = new Gameplay(pl, player, vitals, seed);
  g.ambientSpawning = false;
  g.enemiesFrozen = true;
  const events: DamageEvent[] = [];
  g.damage.onDamage((e) => events.push(e));
  const input = new InputState();
  input.setCaptured(true);
  return { pl, player, g, events, input };
}

/** Find a direction from the player where a creature at `dist` m is in clear view. */
function clearSpot(w: ReturnType<typeof world>, dist: number, extraCheck?: (foot: V3) => boolean): V3 {
  for (let k = 0; k < 64; k++) {
    const foot = surfaceFrom(w.pl, w.player.position, dist, (k / 64) * Math.PI * 2);
    const up = w.pl.collision.upAt(foot, v3());
    const centre = addScaled(v3(), foot, up, 0.5);
    if (w.g.hitscan.blockedFraction(w.player.eye, centre, SOLID_MASK) < 1) continue;
    if (extraCheck && !extraCheck(foot)) continue;
    return foot;
  }
  throw new Error('no clear spot');
}

describe('scatter pellets on real hitboxes (U07/U08)', () => {
  it('point-blank: every pellet hits at most one target; one request per hitting pellet; falloff by distance', () => {
    const w = world();
    const foot = clearSpot(w, 4);
    const e = w.g.enemies.spawn('skitter', foot, { emerge: false })!;
    const centre = w.g.enemies.centre(e, v3());
    w.player.lookAt(centre);
    const dir = w.player.frame.viewDir(v3());
    const stats = computeWeaponStats('scatterDrill');
    const rec = w.g.weaponFire.fire(stats, 0, stats.spreadStillDeg, w.player.eye, dir);
    w.g.damage.resolve();
    const hitting = rec.pellets.filter((p) => p.targetId);
    expect(rec.pellets.length).toBe(8);
    expect(hitting.length).toBeGreaterThan(0);
    // One damage event per hitting pellet (never two for one pellet, never more than 8).
    const onEnemy = w.events.filter((ev) => ev.targetId === e.id);
    expect(onEnemy.length).toBe(Math.min(hitting.filter((p) => p.targetId === e.id).length, onEnemy.length));
    expect(onEnemy.length).toBeLessThanOrEqual(8);
    for (const p of hitting) expect(p.amount).toBeCloseTo(stats.damage * falloffMultiplier(p.distance, 8, 20, 0.45), 6);
    expect(rec.hitEnemy).toBe(true);
  });
});

describe('Arc Driver chain (U08)', () => {
  it('35 to the struck enemy + 16 to up to two more: alive, ≤ 5 m hops, line of sight, no repeats, damage once', () => {
    const w = world(4243);
    const pf = clearSpot(w, 9);
    const primary = w.g.enemies.spawn('skitter', pf, { emerge: false })!;
    const P = w.g.enemies.centre(primary, v3());
    // Candidates around the primary.
    const near = (d: number, a: number) => surfaceFrom(w.pl, pf, d, a);
    const b = w.g.enemies.spawn('skitter', near(3, 0.4), { emerge: false })!;
    const c = w.g.enemies.spawn('sporeling', surfaceFrom(w.pl, w.g.enemies.centre(b, v3()), 4, 0.4 + 0.3), { emerge: false })!;
    const far = w.g.enemies.spawn('skitter', near(9, 2.4), { emerge: false })!; // > 5 m from everyone
    const fourth = w.g.enemies.spawn('skitter', near(2.5, 3.6), { emerge: false })!; // in range but chain is capped at 2
    const dead = w.g.enemies.spawn('skitter', near(2, 5.2), { emerge: false })!;
    dead.target.alive = false;
    w.player.lookAt(P);
    const stats = computeWeaponStats('arcDriver');
    const rec = w.g.weaponFire.fire(stats, 0, 0, w.player.eye, w.player.frame.viewDir(v3()));
    w.g.damage.resolve();
    expect(rec.pellets[0]!.targetId).toBe(primary.id);
    expect(rec.chain.length).toBeLessThanOrEqual(2);
    expect(rec.chain.length).toBeGreaterThanOrEqual(1);
    const ids = [primary.id, ...rec.chain.map((l) => l.targetId)];
    expect(new Set(ids).size).toBe(ids.length); // no repeats
    expect(ids).not.toContain(far.id);
    expect(ids).not.toContain(dead.id);
    let prev = P;
    for (const l of rec.chain) {
      expect(Math.hypot(l.to.x - prev.x, l.to.y - prev.y, l.to.z - prev.z)).toBeLessThanOrEqual(5 + 1e-6);
      expect(l.amount).toBe(16);
      prev = l.to;
    }
    // Damage applied exactly once per target: 35 primary, 16 each chained.
    const byTarget = new Map<string, number>();
    for (const ev of w.events) byTarget.set(ev.targetId, (byTarget.get(ev.targetId) ?? 0) + 1);
    for (const id of ids) expect(byTarget.get(id)).toBe(1);
    expect(w.events.find((ev) => ev.targetId === primary.id)!.rawAmount).toBeCloseTo(35, 6);
    for (const l of rec.chain) expect(w.events.find((ev) => ev.targetId === l.targetId)!.rawAmount).toBeCloseTo(16, 6);
    void c; void fourth;
  });

  it('a wall between two enemies blocks the jump (line of sight)', () => {
    const w = world(4244);
    const pf = clearSpot(w, 8);
    const primary = w.g.enemies.spawn('skitter', pf, { emerge: false })!;
    const P = w.g.enemies.centre(primary, v3());
    let other = null as ReturnType<typeof w.g.enemies.spawn>;
    for (let k = 0; k < 24 && !other; k++) {
      const f = surfaceFrom(w.pl, pf, 3.2, (k / 24) * Math.PI * 2);
      const up = w.pl.collision.upAt(f, v3());
      if (w.g.hitscan.blockedFraction(P, addScaled(v3(), f, up, 0.45), SOLID_MASK) < 1) continue;
      if (w.g.hitscan.blockedFraction(w.player.eye, addScaled(v3(), f, up, 0.45), SOLID_MASK) < 1) continue;
      const e2 = w.g.enemies.spawn('skitter', f, { emerge: false })!;
      if (w.g.hitscan.blockedFraction(P, w.g.enemies.centre(e2, v3()), SOLID_MASK) === 1) other = e2;
      else e2.target.alive = false;
    }
    if (!other) throw new Error('no clear neighbour');
    const O = w.g.enemies.centre(other, v3());
    const shoot = () => {
      w.events.length = 0;
      w.player.lookAt(P);
      const stats = computeWeaponStats('arcDriver');
      const rec = w.g.weaponFire.fire(stats, 1, 0, w.player.eye, w.player.frame.viewDir(v3()));
      w.g.damage.resolve();
      return rec;
    };
    const open = shoot();
    expect(open.pellets[0]!.targetId).toBe(primary.id);
    expect(w.g.hitscan.blockedFraction(P, O, SOLID_MASK), `LOS ${JSON.stringify(P)} ${JSON.stringify(O)} d=${Math.hypot(P.x - O.x, P.y - O.y, P.z - O.z)} st=${other.state}`).toBe(1);
    expect(open.chain.map((l) => l.targetId)).toContain(other.id);
    // Revive HP for a clean second shot and put a solid slab between them.
    primary.target.hp = primary.target.maxHp;
    other.target.hp = other.target.maxHp;
    const mid = v3((P.x + O.x) / 2, (P.y + O.y) / 2, (P.z + O.z) / 2);
    const ax = normalize(v3(), sub(v3(), O, P));
    const up = w.pl.collision.upAt(mid, v3());
    const side = normalize(v3(), v3(ax.y * up.z - ax.z * up.y, ax.z * up.x - ax.x * up.z, ax.x * up.y - ax.y * up.x));
    const upO = normalize(v3(), v3(side.y * ax.z - side.z * ax.y, side.z * ax.x - side.x * ax.z, side.x * ax.y - side.y * ax.x));
    w.pl.collision.addBox(mid, ax, upO, side, v3(0.1, 1.5, 1.5), CollisionLayer.PROP, 'test-wall');
    const blocked = shoot();
    expect(blocked.pellets[0]!.targetId).toBe(primary.id);
    expect(blocked.chain.map((l) => l.targetId)).not.toContain(other.id);
  });

  it('no mining chain: striking a deposit never jumps to nearby enemies', () => {
    const w = world(4245);
    const dep = w.g.deposits.deposits.find((d) => !d.depleted)!;
    w.g.enemies.spawn('skitter', surfaceFrom(w.pl, dep.base, 2, 0.5), { emerge: false });
    // Stand 4 m from the deposit, aim at it.
    const away = normalize(v3(), sub(v3(), w.player.position, dep.base));
    const k = away.x * dep.up.x + away.y * dep.up.y + away.z * dep.up.z;
    const t = normalize(v3(), v3(away.x - dep.up.x * k, away.y - dep.up.y * k, away.z - dep.up.z * k));
    const foot = addScaled(v3(), dep.base, t, 4);
    w.pl.collision.surfacePointBelow(addScaled(v3(), foot, dep.up, 1), foot);
    w.player.spawn(foot, v3(-t.x, -t.y, -t.z));
    w.player.lookAt(addScaled(v3(), dep.base, dep.up, Math.min(0.45, dep.height * 0.35)));
    const stats = computeWeaponStats('arcDriver');
    const rec = w.g.weaponFire.fire(stats, 2, 0, w.player.eye, w.player.frame.viewDir(v3()));
    expect(rec.pellets[0]!.targetKind).toBe('deposit');
    expect(rec.chain.length).toBe(0);
    expect(rec.hitEnemy).toBe(false);
  });
});

describe('accuracy stats hook (§10.3)', () => {
  it('eligible shots count every hitscan shot; hits count shots with ≥ 1 enemy struck', () => {
    const w = world(4246);
    const foot = clearSpot(w, 5);
    const e = w.g.enemies.spawn('skitter', foot, { emerge: false })!;
    e.target.hp = 1e6;
    (e.target as { maxHp: number }).maxHp = 1e6;
    const centre = w.g.enemies.centre(e, v3());
    const intent = emptyIntent();
    const tick = () => { w.player.tick(intent, DT); w.g.tick(DT, w.input.consumeTick(), true); };
    expect(w.g.state.accuracy.ratio).toBeNull();
    // Two shots at the creature, one at the sky.
    for (let s = 0; s < 2; s++) {
      w.player.lookAt(centre);
      w.input.mouseDown(0); tick(); w.input.mouseUp(0);
      for (let i = 0; i < 10; i++) tick();
    }
    w.player.lookAt(addScaled(v3(), w.player.eye, w.player.up, 50));
    w.input.mouseDown(0); tick(); w.input.mouseUp(0); tick();
    const acc = w.g.state.accuracy;
    expect(acc.eligibleShots).toBe(3);
    expect(acc.enemyHitShots).toBe(2);
    expect(acc.ratio).toBeCloseTo(2 / 3, 6);
    expect(acc.byWeapon.rivetCarbine).toEqual({ shots: 3, hits: 2 });
  });
});
