/**
 * EnemyAI — the per-enemy state machine (spec §8.2):
 *
 *   Spawn → Idle/Patrol → Investigate → Chase/Strafe → Telegraph → Attack → Recover → Chase
 *   with Stagger and Death as interrupts.
 *
 * The machine is generic; what a species does while engaged and during its attack comes from a
 * `Behaviour` (data-driven by `SpeciesAi`). Chunk 09 adds Leaper/Bulwark/Nodekeeper by registering
 * new behaviours in `BEHAVIOURS` — the host (`EnemySystem`) already provides movement, nav,
 * slotting, windup tokens, projectiles and player damage.
 *
 * Rules enforced here: telegraph before every attack; facing/turns are COMMITTED from telegraph
 * start (no tracking during telegraph/strike); melee damage resolves once, at impact, only in range
 * and with line of sight (host); no attacks during spawn emergence or while dying.
 */
import type { BehaviourId } from '../config/enemies';
import { copy, type ReadonlyV3, type V3 } from '../math/vec3';
import { enemyRandom, type Enemy, type EnemyState } from './Enemy';
import type { EnemyEvent } from './EnemySystem';
import { CHARGE, ELITE, POUNCE } from './SpecialBehaviours';

/** What the AI needs from the owning system (EnemySystem implements it). */
export interface AiHost {
  readonly time: number;
  /** Player body (foot/up/chest) and whether it can be targeted. */
  readonly player: { readonly foot: ReadonlyV3; readonly up: ReadonlyV3; readonly chest: ReadonlyV3; readonly alive: boolean };
  setState(e: Enemy, s: EnemyState): void;
  /** Steer toward `goal` at `speed` (nav routing, avoidance, separation, ground constraint). */
  steer(e: Enemy, dt: number, goal: ReadonlyV3, speed: number, faceGoal: boolean): void;
  /** Move along the tangent direction `dir` at `speed` (retreat, lunge, creep). */
  drive(e: Enemy, dt: number, dir: ReadonlyV3, speed: number, turn: boolean): void;
  /** Brake to a stop (separation still applies). */
  hold(e: Enemy, dt: number): void;
  /** Smoothly turn the facing toward a world point (tangent). Returns the remaining angle (rad). */
  faceToward(e: Enemy, dt: number, point: ReadonlyV3): number;
  /** Surface distance between the enemy body and the player capsule (m). */
  reachDistance(e: Enemy): number;
  /** Melee windup tokens (≤ 3 concurrent on Normal). */
  requestToken(e: Enemy): boolean;
  releaseToken(e: Enemy): void;
  freeTokens(): number;
  /** Melee approach point at the enemy's slot angle and `radius` around the player. */
  slotPoint(e: Enemy, radius: number, out: V3): V3;
  /** Resolve a melee strike now (range + LOS checked by the host; damage once). */
  meleeImpact(e: Enemy): boolean;
  /** Release a projectile toward the player (LOS checked by the host). */
  fireProjectile(e: Enemy): boolean;
  emitTelegraph(e: Enemy): void;
  emitStrike(e: Enemy): void;
  /** Push a presentation/stat event. */
  emit(ev: EnemyEvent): void;
  /** Where the player will be in `seconds` (velocity lead, on the surface). */
  predictPlayer(seconds: number, lead: number, out: V3): V3;
  /** Commit a valid landing point near `target` (on the surface, clear of solids, ≤ max leap) into `e.land`. */
  commitLanding(e: Enemy, target: ReadonlyV3, maxLeap: number): void;
  /** Leaper flight: put the foot at fraction `t` of the great-circle hop launch → land. */
  placeOnArc(e: Enemy, t: number): void;
  /** Landing shock at the foot (radius + LOS, once). Returns true if the player was hit. */
  landingShock(e: Enemy, radius: number, damage: number): boolean;
  /** Bulwark rush along `dir` (no avoidance). Returns false when an obstacle / wall stopped it. */
  rush(e: Enemy, dt: number, dir: ReadonlyV3, speed: number): boolean;
  /** Turn the facing toward a point at an explicit rate (rad/s). Returns the remaining angle. */
  turnTowardAt(e: Enemy, dt: number, point: ReadonlyV3, rate: number): number;
  /** Nodekeeper attacks: expanding surface ring, fan of spores, summons (returns number spawned). */
  spawnWave(e: Enemy): void;
  fireFan(e: Enemy): number;
  summon(e: Enemy, count: number): number;
  /** How many creatures a summon may add right now (director cap + hard cap). */
  summonCapacity(): number;
}

export interface Behaviour {
  /** Engaged with the player (Chase/Strafe): move and decide whether to start a telegraph. */
  engage(e: Enemy, h: AiHost, dt: number): void;
  /** During telegraph (committed facing). */
  telegraph(e: Enemy, h: AiHost, dt: number): void;
  /** Strike became active (stateTime 0 of 'attack'). */
  beginStrike(e: Enemy, h: AiHost): void;
  /** During the active strike window. */
  strike(e: Enemy, h: AiHost, dt: number): void;
  /** Attack → Recover transition (e.g. expose a weakspot). */
  beginRecover?(e: Enemy, h: AiHost): void;
  /** During recovery (default: melee drifts, others hold). */
  recover?(e: Enemy, h: AiHost, dt: number): void;
}

const tmpGoal = { x: 0, y: 0, z: 0 };
const tmpDir = { x: 0, y: 0, z: 0 };

/** Skitter-style melee: ring slotting, ≤ 3 concurrent windups, creeping telegraph, lunge + bite. */
export const MELEE: Behaviour = {
  engage(e, h, dt) {
    const ai = e.ai;
    const speed = e.tuning.speed * e.speedScale;
    const reach = h.reachDistance(e);
    if (!e.los || e.sinceSeen > 0.5) {
      // Lost sight: go where it was last seen (nav handles occlusion / far side).
      h.setState(e, 'chase');
      h.steer(e, dt, e.lastKnown, speed, true);
      return;
    }
    if (e.cooldown <= 0 && reach <= ai.engageDistance && h.requestToken(e)) {
      e.telegraphDuration = e.tuning.attack.telegraphSeconds;
      h.setState(e, 'telegraph');
      return;
    }
    const tokensFree = h.freeTokens() > 0 && e.cooldown <= 0.25;
    if (tokensFree || reach > ai.ringRadius + 1.5) {
      // Close in on the slot (contact distance) — circles while closing because slots spread.
      h.setState(e, 'chase');
      h.slotPoint(e, tokensFree ? 0.6 : ai.ringRadius, tmpGoal);
      h.steer(e, dt, tmpGoal, speed, true);
    } else {
      // Hold the ring and orbit slowly until a windup token is free (staggered group attacks).
      h.setState(e, 'strafe');
      e.slotAngle += dt * 0.55 * (e.serial % 2 === 0 ? 1 : -1);
      h.slotPoint(e, ai.ringRadius, tmpGoal);
      h.steer(e, dt, tmpGoal, speed * 0.6, false);
      h.faceToward(e, dt, h.player.foot);
    }
  },
  telegraph(e, h, dt) {
    // Keep momentum (never stops dead) along the committed direction.
    h.drive(e, dt, e.attackDir, e.tuning.speed * e.speedScale * e.ai.telegraphMoveFraction, false);
  },
  beginStrike(e) {
    e.attackResolved = false;
  },
  strike(e, h, dt) {
    const reach = h.reachDistance(e);
    // Lunge forward along the committed direction; stop at contact.
    h.drive(e, dt, e.attackDir, reach > 0.05 ? e.ai.lungeSpeed : 0, false);
    if (!e.attackResolved && e.stateTime >= e.ai.activeSeconds * 0.5) {
      e.attackResolved = true;
      h.meleeImpact(e);
    }
  },
};

/** Sporeling-style ranged: keep a band, retreat when crowded, stand to aim, slow projectile. */
export const RANGED: Behaviour = {
  engage(e, h, dt) {
    const ai = e.ai;
    const speed = e.tuning.speed * e.speedScale;
    if (!e.los || e.sinceSeen > 0.3 || e.geoDistance > ai.preferredMax) {
      h.setState(e, 'chase');
      h.steer(e, dt, e.los ? h.player.foot : e.lastKnown, speed, true);
      return;
    }
    if (e.geoDistance < ai.retreatDistance) {
      // Too close: back away (tangent, away from the player), still facing the threat.
      h.setState(e, 'strafe');
      tmpDir.x = e.foot.x - h.player.foot.x;
      tmpDir.y = e.foot.y - h.player.foot.y;
      tmpDir.z = e.foot.z - h.player.foot.z;
      h.drive(e, dt, tmpDir, speed, false);
      h.faceToward(e, dt, h.player.foot);
      return;
    }
    if (e.geoDistance < ai.preferredMin && e.cooldown > 0.6) {
      h.setState(e, 'strafe');
      tmpDir.x = e.foot.x - h.player.foot.x;
      tmpDir.y = e.foot.y - h.player.foot.y;
      tmpDir.z = e.foot.z - h.player.foot.z;
      h.drive(e, dt, tmpDir, speed * 0.6, false);
      h.faceToward(e, dt, h.player.foot);
      return;
    }
    // In band with line of sight: stand, turn to aim, then telegraph.
    h.setState(e, 'strafe');
    h.hold(e, dt);
    const err = h.faceToward(e, dt, h.player.foot);
    if (e.cooldown <= 0 && err < 0.35) {
      e.telegraphDuration = e.tuning.attack.telegraphSeconds;
      h.setState(e, 'telegraph');
    }
  },
  telegraph(e, h, dt) {
    h.hold(e, dt);
  },
  beginStrike(e, h) {
    e.attackResolved = true;
    h.fireProjectile(e);
  },
  strike(e, h, dt) {
    h.hold(e, dt);
  },
};

export const BEHAVIOURS: Readonly<Record<BehaviourId, Behaviour>> = { melee: MELEE, ranged: RANGED, pounce: POUNCE, charge: CHARGE, elite: ELITE };

/** Advance one enemy's state machine by one fixed step (perception already updated by the host). */
export function updateEnemyAI(e: Enemy, h: AiHost, dt: number): void {
  const ai = e.ai;
  const b = BEHAVIOURS[ai.behaviour];
  const speed = e.tuning.speed * e.speedScale;
  switch (e.state) {
    case 'spawn':
      e.wantSpeed = 0;
      if (e.stateTime >= ai.emergeSeconds) h.setState(e, e.aggro ? 'chase' : 'idle');
      return;
    case 'death':
      e.wantSpeed = 0;
      return;
    case 'stagger':
      h.hold(e, dt);
      if (e.stateTime >= ai.staggerSeconds) h.setState(e, e.aggro ? 'chase' : 'patrol');
      return;
    case 'telegraph':
      e.telegraph = Math.min(1, e.stateTime / Math.max(0.01, e.telegraphDuration));
      b.telegraph(e, h, dt);
      if (e.stateTime >= e.telegraphDuration) {
        h.setState(e, 'attack');
        e.telegraph = 0;
        e.strikeTime = 0;
        e.cooldown = e.tuning.attack.cooldownSeconds;
        e.activeDuration = ai.activeSeconds;
        e.recoverDuration = ai.recoverSeconds;
        e.attacks++;
        h.emitStrike(e);
        b.beginStrike(e, h);
      }
      return;
    case 'attack':
      e.strikeTime = e.stateTime;
      b.strike(e, h, dt);
      if (e.state === 'attack' && e.stateTime >= e.activeDuration) {
        h.releaseToken(e);
        h.setState(e, 'recover');
        b.beginRecover?.(e, h);
      }
      return;
    case 'recover':
      e.strikeTime = e.stateTime + e.activeDuration;
      // Skitters keep drifting; others stand (or do their own recovery).
      if (b.recover) b.recover(e, h, dt);
      else if (ai.behaviour === 'melee') h.drive(e, dt, e.forward, speed * 0.3, false);
      else h.hold(e, dt);
      if (e.stateTime >= e.recoverDuration) {
        e.strikeTime = -1;
        h.setState(e, e.aggro && h.player.alive ? 'chase' : 'patrol');
      }
      return;
    default:
      break;
  }
  // Non-attack states: engagement / investigation / patrol.
  if (e.aggro && h.player.alive) {
    if (!e.los && e.sinceSeen > 4) {
      h.setState(e, 'investigate');
      h.steer(e, dt, e.lastKnown, speed * 0.8, true);
      return;
    }
    b.engage(e, h, dt);
    return;
  }
  if (e.state === 'chase' || e.state === 'strafe' || e.state === 'investigate') {
    if (e.hasLastKnown && e.state === 'investigate') {
      // Investigate the last known position, then give up and patrol.
      h.steer(e, dt, e.lastKnown, speed * 0.7, true);
      const dx = e.foot.x - e.lastKnown.x, dy = e.foot.y - e.lastKnown.y, dz = e.foot.z - e.lastKnown.z;
      if (dx * dx + dy * dy + dz * dz < 2.5 || e.stateTime > 8) h.setState(e, 'patrol');
      return;
    }
    h.setState(e, 'patrol');
  }
  if (e.state === 'idle') {
    h.hold(e, dt);
    if (e.stateTime >= e.patrolTimer) h.setState(e, 'patrol');
    return;
  }
  if (e.state === 'patrol') {
    h.steer(e, dt, e.goal, speed * 0.42, true);
    const dx = e.foot.x - e.goal.x, dy = e.foot.y - e.goal.y, dz = e.foot.z - e.goal.z;
    if (dx * dx + dy * dy + dz * dz < 1.0 || e.stateTime > 10) {
      e.patrolTimer = 1 + enemyRandom(e) * 2;
      h.setState(e, 'idle');
    }
    return;
  }
  // Any other state without aggro (e.g. restored) → idle.
  h.setState(e, 'idle');
}

/** Commit the attack direction at telegraph start (facing frozen until recovery). */
export function commitAttack(e: Enemy): void {
  copy(e.attackDir, e.forward);
}
