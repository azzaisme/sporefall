/**
 * ProjectileSystem — pooled enemy projectiles (spec §8.1 Sporeling spore, §14.5, §14.6 budget 64).
 *
 * Every tick each projectile is SWEPT from its previous to its next position (never frame
 * overlap only): `CollisionWorld.sweepSphere` against terrain/props/deposits gives the earliest
 * solid contact; an exact segment-vs-capsule test gives the earliest player contact; the nearer
 * wins. A player hit applies damage exactly once through the callback and retires the shot.
 * Lifetime 3 s; when the pool (64) is full the OLDEST shot is expired to make room.
 * Pure simulation (no rendering); presentation reads `projectiles` and drains `events`.
 */
import { PROJECTILES } from '../config/enemies';
import { addScaled, copy, normalize, scale, set, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { createSweepHit, SOLID_MASK, type CollisionWorld } from '../world/CollisionWorld';

export interface Projectile {
  active: boolean;
  serial: number;
  readonly pos: V3;
  readonly prev: V3;
  readonly vel: V3;
  age: number;
  life: number;
  damage: number;
  radius: number;
  source: string;
  sourceSpecies: string;
  /** Leaves a hazard pool where it splashes on the ground (Nodekeeper spores, agitated Sporelings). */
  pool: boolean;
}

/** The player as a capsule (foot + up, radius, height) for projectile tests. */
export interface ProjectileTarget {
  readonly foot: ReadonlyV3;
  readonly up: ReadonlyV3;
  readonly radius: number;
  readonly height: number;
  readonly alive: boolean;
}

export type ProjectileEvent =
  | { readonly type: 'fired'; readonly serial: number; readonly position: V3; readonly dir: V3; readonly species: string }
  | { readonly type: 'impact'; readonly serial: number; readonly position: V3; readonly normal: V3; readonly hitPlayer: boolean; readonly species: string; readonly pool: boolean }
  | { readonly type: 'expired'; readonly serial: number; readonly position: V3 };

export type PlayerHitHandler = (p: Projectile, point: V3) => void;

const tmpA = v3();
const tmpB = v3();
const tmpD = v3();
const tmpST: [number, number] = [0, 0];

/**
 * Closest points between segments p1→q1 and p2→q2. Returns squared distance; `out[0]` = s on the
 * first segment, `out[1]` = t on the second (both in [0,1]).
 */
export function segmentSegmentClosest(p1: ReadonlyV3, q1: ReadonlyV3, p2: ReadonlyV3, q2: ReadonlyV3, out: [number, number]): number {
  const d1x = q1.x - p1.x, d1y = q1.y - p1.y, d1z = q1.z - p1.z;
  const d2x = q2.x - p2.x, d2y = q2.y - p2.y, d2z = q2.z - p2.z;
  const rx = p1.x - p2.x, ry = p1.y - p2.y, rz = p1.z - p2.z;
  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;
  let s: number;
  let t: number;
  const EPS = 1e-12;
  if (a <= EPS && e <= EPS) {
    s = 0;
    t = 0;
  } else if (a <= EPS) {
    s = 0;
    t = Math.min(1, Math.max(0, f / e));
  } else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= EPS) {
      t = 0;
      s = Math.min(1, Math.max(0, -c / a));
    } else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const denom = a * e - b * b;
      s = denom > EPS ? Math.min(1, Math.max(0, (b * f - c * e) / denom)) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = Math.min(1, Math.max(0, -c / a));
      } else if (t > 1) {
        t = 1;
        s = Math.min(1, Math.max(0, (b - c) / a));
      }
    }
  }
  out[0] = s;
  out[1] = t;
  const cx = p1.x + d1x * s - (p2.x + d2x * t);
  const cy = p1.y + d1y * s - (p2.y + d2y * t);
  const cz = p1.z + d1z * s - (p2.z + d2z * t);
  return cx * cx + cy * cy + cz * cz;
}

/**
 * Earliest fraction t ∈ [0,1] along a→b at which a sphere of radius `r` touches the capsule
 * (c0→c1, radius `cr`), or -1. Bisection on the monotone-at-first-contact distance function,
 * started from the closest approach (exact to < 1 mm).
 */
export function sweepSphereCapsule(a: ReadonlyV3, b: ReadonlyV3, r: number, c0: ReadonlyV3, c1: ReadonlyV3, cr: number): number {
  const st = tmpST;
  const R = r + cr;
  const d2 = segmentSegmentClosest(a, b, c0, c1, st);
  if (d2 > R * R) return -1;
  // Is the start already touching?
  if (pointSegmentDist2(a, c0, c1) <= R * R) return 0;
  let lo = 0;
  let hi = st[0];
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) * 0.5;
    tmpD.x = a.x + (b.x - a.x) * mid;
    tmpD.y = a.y + (b.y - a.y) * mid;
    tmpD.z = a.z + (b.z - a.z) * mid;
    if (pointSegmentDist2(tmpD, c0, c1) <= R * R) hi = mid;
    else lo = mid;
  }
  return hi;
}

export function pointSegmentDist2(p: ReadonlyV3, a: ReadonlyV3, b: ReadonlyV3): number {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const l2 = abx * abx + aby * aby + abz * abz;
  let t = l2 > 0 ? ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / l2 : 0;
  t = Math.min(1, Math.max(0, t));
  const dx = p.x - (a.x + abx * t), dy = p.y - (a.y + aby * t), dz = p.z - (a.z + abz * t);
  return dx * dx + dy * dy + dz * dz;
}

export class ProjectileSystem {
  readonly projectiles: Projectile[] = [];
  readonly events: ProjectileEvent[] = [];
  private serial = 0;
  private readonly sweep = createSweepHit();
  private readonly next = v3();
  private readonly delta = v3();
  private readonly c0 = v3();
  private readonly c1 = v3();
  /** Counters (tests / diagnostics). */
  fired = 0;
  playerHits = 0;
  solidHits = 0;
  expired = 0;
  recycled = 0;

  constructor(private readonly collision: CollisionWorld, readonly cap: number = PROJECTILES.cap) {
    for (let i = 0; i < cap; i++) {
      this.projectiles.push({ active: false, serial: 0, pos: v3(), prev: v3(), vel: v3(), age: 0, life: 0, damage: 0, radius: PROJECTILES.radius, source: '', sourceSpecies: '', pool: false });
    }
  }

  get activeCount(): number {
    let n = 0;
    for (const p of this.projectiles) if (p.active) n++;
    return n;
  }

  /** Launch from `origin` along `dir` (normalised here). Recycles the oldest shot if full. */
  fire(origin: ReadonlyV3, dir: ReadonlyV3, o: { speed?: number; damage: number; source: string; species: string; life?: number; radius?: number; pool?: boolean }): Projectile {
    let slot: Projectile | null = null;
    let oldest: Projectile | null = null;
    for (const p of this.projectiles) {
      if (!p.active) {
        slot = p;
        break;
      }
      if (!oldest || p.serial < oldest.serial) oldest = p;
    }
    if (!slot) {
      slot = oldest!;
      this.recycled++;
      this.expired++;
      this.events.push({ type: 'expired', serial: slot.serial, position: v3(slot.pos.x, slot.pos.y, slot.pos.z) });
    }
    const d = normalize(tmpA, dir);
    slot.active = true;
    slot.serial = ++this.serial;
    copy(slot.pos, origin);
    copy(slot.prev, origin);
    scale(slot.vel, d, o.speed ?? PROJECTILES.speed);
    slot.age = 0;
    slot.life = o.life ?? PROJECTILES.lifetime;
    slot.damage = o.damage;
    slot.radius = o.radius ?? PROJECTILES.radius;
    slot.source = o.source;
    slot.sourceSpecies = o.species;
    slot.pool = !!o.pool;
    this.fired++;
    this.events.push({ type: 'fired', serial: slot.serial, position: v3(origin.x, origin.y, origin.z), dir: v3(d.x, d.y, d.z), species: o.species });
    return slot;
  }

  /** Advance every live shot by one fixed step with swept collision. */
  tick(dt: number, player: ProjectileTarget, onPlayerHit: PlayerHitHandler): void {
    const C = this.collision;
    for (const p of this.projectiles) {
      if (!p.active) continue;
      copy(p.prev, p.pos);
      p.age += dt;
      scale(this.delta, p.vel, dt);
      addScaled(this.next, p.pos, this.delta, 1);
      // Solid contact (terrain, props, deposits).
      let tSolid = 2;
      if (C.sweepSphere(p.pos, this.delta, p.radius, SOLID_MASK, this.sweep)) tSolid = this.sweep.t;
      // Player capsule contact.
      let tPlayer = 2;
      if (player.alive) {
        addScaled(this.c0, player.foot, player.up, player.radius);
        addScaled(this.c1, player.foot, player.up, Math.max(player.radius, player.height - player.radius));
        const t = sweepSphereCapsule(p.pos, this.next, p.radius, this.c0, this.c1, player.radius);
        if (t >= 0) tPlayer = t;
      }
      if (tPlayer <= 1 && tPlayer <= tSolid) {
        const point = addScaled(v3(), p.pos, this.delta, tPlayer);
        p.active = false;
        this.playerHits++;
        onPlayerHit(p, point);
        const n = normalize(v3(), set(tmpB, -p.vel.x, -p.vel.y, -p.vel.z));
        this.events.push({ type: 'impact', serial: p.serial, position: point, normal: n, hitPlayer: true, species: p.sourceSpecies, pool: false });
        continue;
      }
      if (tSolid <= 1) {
        const point = addScaled(v3(), p.pos, this.delta, tSolid);
        p.active = false;
        this.solidHits++;
        this.events.push({ type: 'impact', serial: p.serial, position: point, normal: v3(this.sweep.normal.x, this.sweep.normal.y, this.sweep.normal.z), hitPlayer: false, species: p.sourceSpecies, pool: p.pool });
        continue;
      }
      copy(p.pos, this.next);
      if (p.age >= p.life || !Number.isFinite(p.pos.x + p.pos.y + p.pos.z)) {
        p.active = false;
        this.expired++;
        this.events.push({ type: 'expired', serial: p.serial, position: v3(p.pos.x, p.pos.y, p.pos.z) });
      }
    }
    if (this.events.length > 256) this.events.splice(0, this.events.length - 256);
  }

  /** Expire everything (planet deactivated / run reset): shots never travel through space. */
  clear(): void {
    for (const p of this.projectiles) p.active = false;
  }
}
