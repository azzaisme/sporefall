/**
 * HazardSystem — temporary spore pools on the active planet (spec §7.3):
 *  - created by appropriate attacks (Nodekeeper spore fan splashes, Sporeling spores on Agitated+
 *    worlds), lifetime 4–6 s, radius ~1.4 m, visible edge from the moment they appear;
 *  - 8 HP/s to the player while standing in one (shield first, then health — normal player damage),
 *    applied in discrete ticks with ONE cooldown per target across all pools, so overlapping pools
 *    never stack and damage is never applied every frame;
 *  - at most 6 active; a new pool overlapping an existing one refreshes it instead (no carpet), and
 *    a short arming delay means a pool forming under the player is always escapable.
 * Enemies are immune to their own pools. Pure simulation.
 */
import { ENVIRONMENT } from '../config/enemies';
import { copy, v3, type ReadonlyV3, type V3 } from '../math/vec3';

export const HAZARD = {
  radius: 1.4,
  armSeconds: 0.35,
  tickSeconds: 0.5,
  /** New pool centres closer than this × radius to an existing pool refresh it instead. */
  mergeFactor: 1.1,
} as const;

export interface HazardPool {
  readonly id: number;
  readonly pos: V3;
  readonly up: V3;
  readonly radius: number;
  readonly life: number;
  age: number;
  readonly source: string;
}

export type HazardEvent =
  | { readonly type: 'poolSpawn'; readonly id: number; readonly position: V3; readonly up: V3; readonly radius: number }
  | { readonly type: 'poolExpire'; readonly id: number; readonly position: V3 }
  | { readonly type: 'poolTick'; readonly id: number; readonly amount: number; readonly position: V3 };

export interface HazardTarget {
  readonly foot: ReadonlyV3;
  readonly up: ReadonlyV3;
  readonly alive: boolean;
}

export class HazardSystem {
  readonly pools: HazardPool[] = [];
  readonly events: HazardEvent[] = [];
  /** Per-target tick cooldown (the player is the only target). */
  playerCooldown = 0;
  private serial = 0;
  readonly stats = { spawned: 0, refreshed: 0, refused: 0, ticks: 0, damage: 0 };

  constructor(readonly maxActive: number = ENVIRONMENT.hazardPool.maxActive) {}

  /** Lifetime of pool `n` (4–6 s, deterministic). */
  static lifeFor(n: number): number {
    const { minSeconds, maxSeconds } = ENVIRONMENT.hazardPool;
    return minSeconds + ((n * 0.618034) % 1) * (maxSeconds - minSeconds);
  }

  /** Try to create a pool. Returns the pool, the refreshed pool, or null when capped. */
  add(pos: ReadonlyV3, up: ReadonlyV3, source: string, radius: number = HAZARD.radius): HazardPool | null {
    for (const p of this.pools) {
      const d = Math.hypot(p.pos.x - pos.x, p.pos.y - pos.y, p.pos.z - pos.z);
      if (d < (p.radius + radius) * 0.5 * HAZARD.mergeFactor) {
        p.age = Math.min(p.age, HAZARD.armSeconds);
        this.stats.refreshed++;
        return p;
      }
    }
    if (this.pools.length >= this.maxActive) {
      this.stats.refused++;
      return null;
    }
    const id = ++this.serial;
    const pool: HazardPool = { id, pos: copy(v3(), pos), up: copy(v3(), up), radius, life: HazardSystem.lifeFor(id), age: 0, source };
    this.pools.push(pool);
    this.stats.spawned++;
    this.events.push({ type: 'poolSpawn', id, position: copy(v3(), pos), up: copy(v3(), up), radius });
    return pool;
  }

  /** Is the target standing inside an armed pool? */
  inside(t: HazardTarget): HazardPool | null {
    for (const p of this.pools) {
      if (p.age < HAZARD.armSeconds) continue;
      const dx = t.foot.x - p.pos.x, dy = t.foot.y - p.pos.y, dz = t.foot.z - p.pos.z;
      const vert = dx * p.up.x + dy * p.up.y + dz * p.up.z;
      const horiz2 = dx * dx + dy * dy + dz * dz - vert * vert;
      if (vert > -0.6 && vert < 0.6 && horiz2 <= p.radius * p.radius) return p;
    }
    return null;
  }

  /** Advance pools; `damage(amount, pool)` is called at most once per tick interval for the player. */
  tick(dt: number, target: HazardTarget, damage: (amount: number, pool: HazardPool) => void): void {
    this.playerCooldown = Math.max(0, this.playerCooldown - dt);
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const p = this.pools[i]!;
      p.age += dt;
      if (p.age >= p.life) {
        this.pools.splice(i, 1);
        this.events.push({ type: 'poolExpire', id: p.id, position: copy(v3(), p.pos) });
      }
    }
    if (!target.alive || this.playerCooldown > 0) return;
    const pool = this.inside(target);
    if (!pool) return;
    const amount = ENVIRONMENT.hazardPool.damagePerSecond * HAZARD.tickSeconds;
    this.playerCooldown = HAZARD.tickSeconds;
    this.stats.ticks++;
    this.stats.damage += amount;
    this.events.push({ type: 'poolTick', id: pool.id, amount, position: copy(v3(), target.foot) });
    damage(amount, pool);
  }

  clear(): void {
    this.pools.length = 0;
    this.events.length = 0;
    this.playerCooldown = 0;
  }
}
