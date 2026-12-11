/** Shared helpers for wildlife tests: a fresh planet, an EnemySystem with a controllable player. */
import { HitTargetRegistry, DamageSystem } from '../../src/combat/DamageSystem';
import { EnemySystem } from '../../src/combat/EnemySystem';
import { offsetDirection, tangentBasis } from '../../src/math/sphere';
import { addScaled, copy, normalize, sub, v3, type ReadonlyV3, type V3 } from '../../src/math/vec3';
import { generatePlanet, safehavenSpec, type PlanetData } from '../../src/world/Planet';

export const DT = 1 / 60;

export function freshPlanet(seed = 12345): PlanetData {
  return generatePlanet(safehavenSpec(seed));
}

export function spawnFootOf(pl: PlanetData): V3 {
  const c = pl.spec.center;
  const s = pl.layout.spawn.position;
  return v3(c.x + s.x, c.y + s.y, c.z + s.z);
}

/** Surface point `dist` metres from `from` along tangent `angle` (radians in a fixed basis). */
export function surfaceFrom(pl: PlanetData, from: ReadonlyV3, dist: number, angle: number): V3 {
  const c = pl.spec.center;
  const dir = normalize(v3(), sub(v3(), from, c));
  const t1 = v3(), t2 = v3();
  tangentBasis(dir, t1, t2);
  const t = v3(t1.x * Math.cos(angle) + t2.x * Math.sin(angle), t1.y * Math.cos(angle) + t2.y * Math.sin(angle), t1.z * Math.cos(angle) + t2.z * Math.sin(angle));
  const d = offsetDirection(dir, t, dist, pl.spec.radius, v3());
  return addScaled(v3(), c, d, pl.sampler.surfaceRadius(d));
}

export interface EnemyWorld {
  pl: PlanetData;
  reg: HitTargetRegistry;
  damage: DamageSystem;
  sys: EnemySystem;
  hits: { amount: number; kind: string; species: string }[];
  /** Put the player's foot at a world point (on the surface) and refresh its body. */
  placePlayer(p: ReadonlyV3, alive?: boolean): void;
  step(n?: number): void;
}

export function enemyWorld(seed = 12345, opts: { maxMeleeWindups?: number } = {}): EnemyWorld {
  const pl = freshPlanet(seed);
  const reg = new HitTargetRegistry(pl.collision);
  const damage = new DamageSystem(reg);
  const sys = new EnemySystem(pl, reg, { seed, maxMeleeWindups: opts.maxMeleeWindups });
  const hits: EnemyWorld['hits'] = [];
  sys.onPlayerHit = (amount, src, _from, kind) => hits.push({ amount, kind, species: src.species });
  const C = pl.collision;
  const placePlayer = (p: ReadonlyV3, alive = true) => {
    const P = sys.player;
    C.surfacePointBelow(p, P.foot);
    C.upAt(P.foot, P.up);
    addScaled(P.chest, P.foot, P.up, 1.08);
    addScaled(P.eye, P.foot, P.up, 1.62);
    // Keep a continuous heading: project the previous forward onto the new tangent plane.
    const f = v3(P.forward.x, P.forward.y, P.forward.z);
    const k = f.x * P.up.x + f.y * P.up.y + f.z * P.up.z;
    addScaled(f, f, P.up, -k);
    if (Math.hypot(f.x, f.y, f.z) < 1e-3) tangentBasis(P.up, f, v3());
    normalize(P.forward, f);
    const r = v3(P.forward.y * P.up.z - P.forward.z * P.up.y, P.forward.z * P.up.x - P.forward.x * P.up.z, P.forward.x * P.up.y - P.forward.y * P.up.x);
    normalize(P.right, r);
    P.alive = alive;
  };
  placePlayer(spawnFootOf(pl));
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sys.tick(DT);
      damage.resolve();
    }
  };
  return { pl, reg, damage, sys, hits, placePlayer, step };
}

export function copyTo(out: V3, a: ReadonlyV3): V3 {
  return copy(out, a);
}
