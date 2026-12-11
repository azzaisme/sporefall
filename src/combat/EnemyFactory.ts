/**
 * EnemyFactory — builds an `Enemy` record for a species (spec §8.1): HP/damage scaled by the
 * difficulty × global tier multipliers captured AT SPAWN (§8.4), a `HitTarget` registered with the
 * `HitTargetRegistry`, and one sphere hitbox per `SpeciesAi.hitboxes` entry placed in the model's
 * body frame (weakspots flagged), so hits land where the creature's parts are drawn.
 */
import { enemyMaxHp } from '../config/difficulty';
import { BULWARK, ENEMIES, ENEMY_SPECIALS, speciesAi, type EnemyId } from '../config/enemies';
import { addScaled, copy, cross, normalize, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { DamageRequest, HitTarget, HitTargetRegistry } from './DamageSystem';
import { createEnemyRecord, type Enemy } from './Enemy';

export interface EnemyScales {
  readonly hp: number;
  readonly damage: number;
  readonly speed: number;
}

export interface CreateEnemyOptions {
  readonly id: string;
  readonly serial: number;
  readonly species: EnemyId;
  readonly foot: ReadonlyV3;
  readonly up: ReadonlyV3;
  readonly forward: ReadonlyV3;
  readonly scales: EnemyScales;
  readonly bornAt: number;
  readonly seed: number;
  /** Restore: current HP (and max HP) from a snapshot instead of the scaled tuning value. */
  readonly hp?: number;
  readonly maxHp?: number;
}

const tmpR = v3();

/** World position of a body-frame offset (x right, y up, z forward) for an enemy pose. */
export function bodyPoint(out: V3, foot: ReadonlyV3, up: ReadonlyV3, forward: ReadonlyV3, x: number, y: number, z: number): V3 {
  cross(tmpR, forward, up); // right = forward × up  (right-handed: x right, y up, z forward)
  normalize(tmpR, tmpR);
  out.x = foot.x + tmpR.x * x + up.x * y + forward.x * z;
  out.y = foot.y + tmpR.y * x + up.y * y + forward.y * z;
  out.z = foot.z + tmpR.z * x + up.z * y + forward.z * z;
  return out;
}

export function createEnemy(o: CreateEnemyOptions, registry: HitTargetRegistry): Enemy {
  const tuning = ENEMIES[o.species];
  const ai = speciesAi(o.species);
  const maxHp = o.maxHp ?? enemyMaxHp(tuning.hp, o.scales.hp);
  const target: HitTarget = { id: o.id, kind: 'enemy', hp: Math.min(maxHp, o.hp ?? maxHp), maxHp, alive: true };
  if (o.species === 'nodekeeper') (target as { weakspotMultiplier?: number }).weakspotMultiplier = ENEMY_SPECIALS.nodekeeper.coreMultiplier;
  const e = createEnemyRecord({
    id: o.id, serial: o.serial, species: o.species, tuning, ai, target,
    damageScale: o.scales.damage, speedScale: o.scales.speed, bornAt: o.bornAt, seed: o.seed,
  });
  copy(e.foot, o.foot);
  copy(e.up, o.up);
  // Facing: tangent part of the hint (fallback: any tangent).
  const k = o.forward.x * o.up.x + o.forward.y * o.up.y + o.forward.z * o.up.z;
  const f = v3(o.forward.x - o.up.x * k, o.forward.y - o.up.y * k, o.forward.z - o.up.z * k);
  if (Math.hypot(f.x, f.y, f.z) < 1e-6) {
    if (Math.abs(o.up.y) < 0.9) f.y = 1;
    else f.x = 1;
    const kk = f.x * o.up.x + f.y * o.up.y + f.z * o.up.z;
    addScaled(f, f, o.up, -kk);
  }
  normalize(e.forward, f);
  copy(e.prevFoot, e.foot);
  copy(e.prevForward, e.forward);
  copy(e.prevUp, e.up);
  copy(e.lastValid, e.foot);
  copy(e.home, e.foot);
  copy(e.progressRef, e.foot);
  copy(e.attackDir, e.forward);
  if (o.species === 'bulwark') target.armourFor = (req) => bulwarkArmour(e, req);
  registry.register(target);
  const p = v3();
  for (const hb of ai.hitboxes) {
    bodyPoint(p, e.foot, e.up, e.forward, hb.offset[0], hb.offset[1], hb.offset[2]);
    e.hitboxes.push(registry.addSphereHitbox(o.id, p, hb.radius, { weakspot: !!hb.weakspot }));
  }
  return e;
}

const FRONT_COS = Math.cos((BULWARK.frontHalfAngleDeg * Math.PI) / 180);
const tmpA = v3();

/**
 * Bulwark front shell (spec §8.1): a hit whose travel direction comes at the creature's FRONT
 * (within ±70° of facing, measured in the tangent plane) is reduced by 55 %. Applied per request, so
 * per Scatter pellet and per Arc link (each carries its own direction). The exposed seam (weakspot)
 * is never armoured. Shots from straight above fall back to the hit position vs the body centre.
 */
export function isFrontalHit(foot: ReadonlyV3, up: ReadonlyV3, forward: ReadonlyV3, position: ReadonlyV3, direction: ReadonlyV3 | undefined): boolean {
  if (direction) {
    const k = direction.x * up.x + direction.y * up.y + direction.z * up.z;
    const tx = direction.x - up.x * k, ty = direction.y - up.y * k, tz = direction.z - up.z * k;
    const l = Math.hypot(tx, ty, tz);
    if (l > 0.2) return -(tx * forward.x + ty * forward.y + tz * forward.z) / l >= FRONT_COS;
  }
  tmpA.x = position.x - foot.x; tmpA.y = position.y - foot.y; tmpA.z = position.z - foot.z;
  return tmpA.x * forward.x + tmpA.y * forward.y + tmpA.z * forward.z > 0.15;
}

export function bulwarkArmour(e: Enemy, req: DamageRequest): number {
  if (req.weakspot) return 1;
  return isFrontalHit(e.foot, e.up, e.forward, req.position, req.direction) ? 1 - ENEMY_SPECIALS.bulwark.frontDamageReduction : 1;
}
