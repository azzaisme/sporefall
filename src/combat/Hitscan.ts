/**
 * Hitscan (spec §7.1): the shot ray is the centre camera ray (eye + view direction, current
 * tick), deflected by the weapon spread. One CollisionWorld raycast against terrain, props,
 * deposits and enemy hitboxes returns the NEAREST intersection, so terrain/props occlude targets
 * behind them and enemies cannot be shot through the planet. The player is never in the ray mask.
 * Spread is sampled uniformly inside the cone from a deterministic per-shot RNG.
 */
import { addScaled, copy, cross, dot, normalize, set, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { fmix32, mulberry32 } from '../math/seededRandom';
import { createRayHit, RAY_MASK, type CollisionWorld, type RayHit } from '../world/CollisionWorld';
import type { HitTarget, HitTargetRegistry } from './DamageSystem';

export interface ShotHit {
  hit: boolean;
  distance: number;
  readonly point: V3;
  readonly normal: V3;
  layer: number;
  /** Hit target (deposit/enemy/…) or null for terrain/props/miss. */
  target: HitTarget | null;
  weakspot: boolean;
  /** Final (spread-deflected) unit direction. */
  readonly dir: V3;
}

export function createShotHit(): ShotHit {
  return { hit: false, distance: 0, point: v3(), normal: v3(), layer: 0, target: null, weakspot: false, dir: v3() };
}

const tmpA = v3();
const tmpB = v3();

/**
 * Deflect `dir` by a random angle inside a cone of half-angle `halfAngleRad` (uniform over the
 * cone's disc), using two uniform numbers `u`, `v` in [0, 1).
 */
export function spreadDirection(out: V3, dir: ReadonlyV3, halfAngleRad: number, u: number, v: number): V3 {
  if (!(halfAngleRad > 0)) return normalize(out, dir);
  // Basis perpendicular to dir.
  const ref = Math.abs(dir.y) < 0.9 ? set(tmpA, 0, 1, 0) : set(tmpA, 1, 0, 0);
  const right = normalize(tmpB, cross(tmpB, dir, ref));
  const up = cross(tmpA, right, dir);
  const r = Math.tan(halfAngleRad) * Math.sqrt(u);
  const th = Math.PI * 2 * v;
  const ox = Math.cos(th) * r;
  const oy = Math.sin(th) * r;
  set(out, dir.x + right.x * ox + up.x * oy, dir.y + right.y * ox + up.y * oy, dir.z + right.z * ox + up.z * oy);
  return normalize(out, out);
}

/** Damage multiplier for range: 1 up to `start`, linear to `minFraction` at `range`. */
export function falloffMultiplier(distance: number, start: number, range: number, minFraction: number): number {
  if (!(distance > start) || !(range > start)) return 1;
  const t = Math.min(1, (distance - start) / (range - start));
  return 1 + (minFraction - 1) * t;
}

export class Hitscan {
  private readonly ray: RayHit = createRayHit();

  constructor(private readonly collision: CollisionWorld, private readonly targets: HitTargetRegistry | null, private readonly mask = RAY_MASK) {}

  /** Cast from `origin` along unit `dir` up to `range`; nearest terrain/prop/deposit/enemy hit. */
  cast(origin: ReadonlyV3, dir: ReadonlyV3, range: number, out: ShotHit): ShotHit {
    copy(out.dir, dir);
    const r = this.ray;
    this.collision.raycast(origin, dir, range, this.mask, r);
    out.hit = r.hit;
    out.target = null;
    out.weakspot = false;
    out.layer = r.layer;
    if (!r.hit) {
      out.distance = range;
      addScaled(out.point, origin, dir, range);
      set(out.normal, -dir.x, -dir.y, -dir.z);
      return out;
    }
    out.distance = r.distance;
    copy(out.point, r.point);
    copy(out.normal, r.normal);
    if (dot(out.normal, dir) > 0) set(out.normal, -out.normal.x, -out.normal.y, -out.normal.z);
    if (this.targets && r.handle >= 0) {
      const t = this.targets.lookup(r.handle);
      if (t && t.target.alive) {
        out.target = t.target;
        out.weakspot = t.weakspot;
      }
    }
    return out;
  }

  /** True if the straight segment a→b is blocked by a solid (visual reconciliation helper). */
  blockedFraction(a: ReadonlyV3, b: ReadonlyV3, solidMask: number): number {
    const d = v3(b.x - a.x, b.y - a.y, b.z - a.z);
    const len = Math.hypot(d.x, d.y, d.z);
    if (!(len > 1e-4)) return 1;
    normalize(d, d);
    this.collision.raycast(a, d, len, solidMask, this.ray);
    return this.ray.hit ? this.ray.distance / len : 1;
  }
}

/**
 * Deterministic per-shot spread sample: two uniforms from (run seed, shot index, pellet) only —
 * independent of frame timing, other RNG streams or how many shots hit.
 */
export function shotSpreadUV(seed: number, shotIndex: number, pellet: number): [number, number] {
  const r = mulberry32(fmix32((seed ^ Math.imul(shotIndex + 1, 0x9e3779b1) ^ Math.imul(pellet + 1, 0x85ebca6b)) >>> 0));
  return [r(), r()];
}
