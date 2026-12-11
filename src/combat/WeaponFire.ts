/**
 * WeaponFire — turns one weapon shot into hitscan rays and damage requests (spec §7.1).
 * Each pellet: centre camera ray deflected by a deterministic per-shot spread sample, nearest hit
 * through the CollisionWorld (terrain/props occlude), falloff by distance, weakspot flag from the
 * hitbox, one typed DamageRequest per pellet that hit a target (a pellet is one ray, so it can never
 * hit the same target twice). Results are recorded for presentation (tracers, impacts, markers).
 */
import { WEAPON_KNOCKBACK } from '../config/weapons';
import { copy, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { WeaponStats } from '../player/WeaponController';
import type { DamageSystem } from './DamageSystem';
import { createShotHit, falloffMultiplier, shotSpreadUV, spreadDirection, type Hitscan, type ShotHit } from './Hitscan';

export interface PelletRecord {
  readonly hit: boolean;
  readonly point: V3;
  readonly normal: V3;
  readonly distance: number;
  readonly layer: number;
  readonly targetId: string | null;
  readonly targetKind: string | null;
  readonly weakspot: boolean;
  /** Base damage requested (before the DamageSystem's target-kind multipliers). */
  readonly amount: number;
}

export interface ShotRecord {
  readonly weapon: string;
  readonly shotIndex: number;
  readonly origin: V3;
  readonly pellets: PelletRecord[];
}

export class WeaponFire {
  private readonly hit: ShotHit = createShotHit();
  private readonly dir = v3();

  constructor(private readonly hitscan: Hitscan, private readonly damage: DamageSystem, readonly seed: number) {}

  fire(stats: WeaponStats, shotIndex: number, spreadDeg: number, eye: ReadonlyV3, viewDir: ReadonlyV3): ShotRecord {
    const rec: ShotRecord = { weapon: stats.id, shotIndex, origin: v3(eye.x, eye.y, eye.z), pellets: [] };
    const half = (spreadDeg * Math.PI) / 180;
    for (let k = 0; k < stats.pellets; k++) {
      const [u, w] = shotSpreadUV(this.seed, shotIndex, k);
      spreadDirection(this.dir, viewDir, half, u, w);
      const h = this.hitscan.cast(eye, this.dir, stats.range, this.hit);
      const target = h.hit ? h.target : null;
      const amount = target ? stats.damage * falloffMultiplier(h.distance, stats.falloffStart, stats.range, stats.falloffMin) : 0;
      if (target) {
        this.damage.request({
          source: stats.id,
          sourceKind: 'weapon',
          targetId: target.id,
          amount,
          weakspot: h.weakspot,
          position: h.point,
          direction: h.dir,
          knockback: WEAPON_KNOCKBACK[stats.id],
        });
      }
      rec.pellets.push({
        hit: h.hit,
        point: copy(v3(), h.point),
        normal: copy(v3(), h.normal),
        distance: h.distance,
        layer: h.layer,
        targetId: target ? target.id : null,
        targetKind: target ? target.kind : null,
        weakspot: h.weakspot,
        amount,
      });
    }
    return rec;
  }
}
