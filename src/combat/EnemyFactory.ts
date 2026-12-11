/**
 * EnemyFactory — builds an `Enemy` record for a species (spec §8.1): HP/damage scaled by the
 * difficulty × global tier multipliers captured AT SPAWN (§8.4), a `HitTarget` registered with the
 * `HitTargetRegistry`, and one sphere hitbox per `SpeciesAi.hitboxes` entry placed in the model's
 * body frame (weakspots flagged), so hits land where the creature's parts are drawn.
 */
import { enemyMaxHp } from '../config/difficulty';
import { ENEMIES, speciesAi, type EnemyId } from '../config/enemies';
import { addScaled, copy, cross, normalize, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { HitTarget, HitTargetRegistry } from './DamageSystem';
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
  registry.register(target);
  const p = v3();
  for (const hb of ai.hitboxes) {
    bodyPoint(p, e.foot, e.up, e.forward, hb.offset[0], hb.offset[1], hb.offset[2]);
    e.hitboxes.push(registry.addSphereHitbox(o.id, p, hb.radius, { weakspot: !!hb.weakspot }));
  }
  return e;
}
