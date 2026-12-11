/** U07 (hit/damage part) — hitscan nearest hit, terrain occlusion, damage applied once. */
import { describe, expect, it } from 'vitest';
import { DamageSystem, HitTargetRegistry, type HitTarget } from '../../src/combat/DamageSystem';
import { createShotHit, Hitscan } from '../../src/combat/Hitscan';
import { WeaponFire } from '../../src/combat/WeaponFire';
import { addScaled, distance, normalize, sub, v3 } from '../../src/math/vec3';
import { computeWeaponStats } from '../../src/player/WeaponController';
import { CollisionLayer, RAY_MASK } from '../../src/world/CollisionWorld';
import { generatePlanet, safehavenSpec } from '../../src/world/Planet';
import { spawnPlayer } from './playerHarness';

function enemy(id: string, hp = 30): HitTarget {
  return { id, kind: 'enemy', hp, maxHp: hp, alive: true };
}

describe('Hitscan (U07)', () => {
  const pl = generatePlanet(safehavenSpec(4242));
  const C = pl.collision;

  it('nearest of several hitboxes wins and the player is never hit', () => {
    const reg = new HitTargetRegistry(C);
    const pc = spawnPlayer(pl);
    const eye = pc.eye;
    const dir = pc.frame.viewDir(v3());
    reg.register(enemy('far'));
    reg.register(enemy('near'));
    const pFar = addScaled(v3(), eye, dir, 3.2);
    const pNear = addScaled(v3(), eye, dir, 1.6);
    reg.addSphereHitbox('far', pFar, 0.4);
    reg.addSphereHitbox('near', pNear, 0.4);
    const hs = new Hitscan(C, reg);
    const out = hs.cast(eye, dir, 45, createShotHit());
    expect(out.hit).toBe(true);
    expect(out.target?.id).toBe('near');
    expect(out.distance).toBeCloseTo(1.2, 2);
    reg.unregister('near');
    expect(hs.cast(eye, dir, 45, createShotHit()).target?.id).toBe('far');
    reg.unregister('far');
    // Player capsule is not in the ray mask (PLAYER layer excluded from RAY_MASK).
    expect(RAY_MASK & CollisionLayer.PLAYER).toBe(0);
  });

  it('terrain occludes targets behind the planet and behind a ridge-height point', () => {
    const reg = new HitTargetRegistry(C);
    const pc = spawnPlayer(pl);
    const eye = pc.eye;
    // Target on the far side of the planet: the ray toward it must hit terrain first.
    const c = pl.spec.center;
    const anti = v3(c.x - (eye.x - c.x), c.y - (eye.y - c.y), c.z - (eye.z - c.z));
    reg.register(enemy('behind'));
    reg.addSphereHitbox('behind', anti, 1.0);
    const dir = normalize(v3(), sub(v3(), anti, eye));
    const out = new Hitscan(C, reg).cast(eye, dir, 200, createShotHit());
    expect(out.hit).toBe(true);
    expect(out.layer).toBe(CollisionLayer.TERRAIN);
    expect(out.target).toBeNull();
    expect(out.distance).toBeLessThan(distance(eye, anti) - 1);
  });

  it('props/deposits occlude: the first solid along the ray is returned', () => {
    const reg = new HitTargetRegistry(C);
    const dep = pl.layout.props.find((p) => p.category === 'deposit')!;
    const center = pl.spec.center;
    const base = v3(center.x + dep.position.x, center.y + dep.position.y, center.z + dep.position.z);
    const up = normalize(v3(), dep.dir);
    const mid = addScaled(v3(), base, up, 0.4);
    // Shoot horizontally through the deposit from 6 m away at a target placed behind it.
    const side = normalize(v3(), v3(up.y, -up.x, 0.3));
    const from = addScaled(v3(), mid, side, 6);
    const behind = addScaled(v3(), mid, side, -3);
    reg.register(enemy('hidden'));
    reg.addSphereHitbox('hidden', behind, 0.4);
    const dir = normalize(v3(), sub(v3(), behind, from));
    const out = new Hitscan(C, reg).cast(from, dir, 45, createShotHit());
    expect(out.hit).toBe(true);
    expect(out.target?.id ?? null).not.toBe('hidden');
    expect(out.distance).toBeLessThan(6.2);
  });
});

describe('DamageSystem (U07)', () => {
  const C = generatePlanet(safehavenSpec(31)).collision;

  it('applies each request exactly once, clamps, kills once, ignores dead targets', () => {
    const reg = new HitTargetRegistry(C);
    const ds = new DamageSystem(reg);
    let kills = 0;
    let damaged = 0;
    const t: HitTarget = { ...enemy('e1', 30), onKilled: () => kills++, onDamaged: () => damaged++ };
    reg.register(t);
    const events: number[] = [];
    ds.onDamage((e) => events.push(e.amount));
    const req = { source: 'rivetCarbine', sourceKind: 'weapon' as const, targetId: 'e1', amount: 14, position: v3() };
    ds.request(req);
    ds.request(req);
    expect(ds.resolve()).toBe(2);
    expect(t.hp).toBe(2);
    expect(ds.resolve()).toBe(0); // queue drained: nothing applied twice
    ds.request(req);
    ds.request(req); // overkill on a now-dead target is ignored
    ds.resolve();
    expect(t.hp).toBe(0);
    expect(t.alive).toBe(false);
    expect(kills).toBe(1);
    expect(damaged).toBe(3);
    expect(events).toEqual([14, 14, 2]);
    expect(ds.kills).toBe(1);
    // Invalid amounts dropped.
    ds.request({ ...req, amount: Number.NaN });
    ds.request({ ...req, amount: -5 });
    expect(ds.pending).toBe(0);
  });

  it('target-kind multipliers: mining 20 % vs enemies, weapons 25 % vs deposits, weakspot 1.5× crit', () => {
    const reg = new HitTargetRegistry(C);
    const ds = new DamageSystem(reg);
    const e = enemy('e', 100);
    const d: HitTarget = { id: 'd', kind: 'deposit', hp: 40, maxHp: 40, alive: true };
    reg.register(e);
    reg.register(d);
    const got: { amount: number; crit: boolean }[] = [];
    ds.onDamage((ev) => got.push({ amount: ev.amount, crit: ev.crit }));
    ds.request({ source: 'miningBeam', sourceKind: 'mining', targetId: 'e', amount: 4, position: v3() });
    ds.request({ source: 'rivetCarbine', sourceKind: 'weapon', targetId: 'd', amount: 14, position: v3() });
    ds.request({ source: 'rivetCarbine', sourceKind: 'weapon', targetId: 'e', amount: 14, weakspot: true, position: v3() });
    ds.request({ source: 'miningBeam', sourceKind: 'mining', targetId: 'd', amount: 4, position: v3() });
    ds.resolve();
    expect(got.map((g) => +g.amount.toFixed(4))).toEqual([0.8, 3.5, 21, 4]);
    expect(got[2]!.crit).toBe(true);
    expect(e.hp).toBeCloseTo(100 - 0.8 - 21, 9);
    expect(d.hp).toBeCloseTo(40 - 3.5 - 4, 9);
  });

  it('WeaponFire: one damage request per pellet that hits, with falloff and the hit target', () => {
    const pl = generatePlanet(safehavenSpec(777));
    const reg = new HitTargetRegistry(pl.collision);
    const ds = new DamageSystem(reg);
    const pc = spawnPlayer(pl);
    const dir = pc.frame.viewDir(v3());
    const t = enemy('dummy', 1000);
    reg.register(t);
    const p = addScaled(v3(), pc.eye, dir, 5);
    reg.addSphereHitbox('dummy', p, 0.6);
    const wf = new WeaponFire(new Hitscan(pl.collision, reg), ds, 99);
    const stats = computeWeaponStats('rivetCarbine');
    let hits = 0;
    for (let i = 0; i < 20; i++) {
      const rec = wf.fire(stats, i, 1.2, pc.eye, dir);
      expect(rec.pellets.length).toBe(1);
      if (rec.pellets[0]!.targetId === 'dummy') hits++;
    }
    expect(hits).toBe(20); // 1.2° cone at 5 m is ~10 cm: every shot hits a 0.6 m sphere
    expect(ds.resolve()).toBe(20);
    expect(t.hp).toBeCloseTo(1000 - 20 * 14, 6);
  });
});
