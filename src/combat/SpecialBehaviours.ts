/**
 * Behaviours of the late-game wildlife (spec §8.1), registered in `EnemyAI.BEHAVIOURS`:
 *
 *  POUNCE (Leaper) — keeps a 3–9.5 m band with line of sight, crouches (0.65 s) while a landing
 *    warning is painted on the surface at a landing point predicted from the player's velocity and
 *    COMMITTED at telegraph start; then hops along a curved arc over the great circle to that point.
 *    No homing in mid-air: a sidestep makes it miss (longer stumble = punish window). Landing shock
 *    18 within ~2 m, once.
 *  CHARGE (Bulwark) — slow turn while winding up (0.95 s, facing keeps tracking at a low rate), then a
 *    tangent rush along the committed direction. Contact slams once (24). Hitting a prop/deposit/wall
 *    interrupts the charge and exposes the seam weakspot for 1.4 s. The front shell's damage
 *    reduction is applied per hit in `EnemyFactory` (`armourFor`, by hit direction vs facing).
 *  ELITE (Nodekeeper) — holds a 5–11 m band and rotates three attacks with cooldowns: surface wave
 *    ring (8 m/s to 9 m, jumpable / outrunnable), fan of five slow spores, root (1.1 s) then summon two
 *    Skitters if under the active cap. One attack (and so one telegraph) at a time by construction.
 *    The core is exposed for 1.6 s in every recovery (×1.5); below 50 % HP the cadence is +15 % and
 *    the creature glows brighter. No invulnerability except the emergence.
 */
import { BULWARK, ENEMY_SPECIALS, LEAPER, NODEKEEPER } from '../config/enemies';
import { copy, v3, type V3 } from '../math/vec3';
import type { Enemy } from './Enemy';
import type { AiHost, Behaviour } from './EnemyAI';

const tmp = v3();
const tmpDir: V3 = v3();

/** Shared "lost sight / too far: go to it" step. Returns true if it handled the tick. */
function pursue(e: Enemy, h: AiHost, dt: number, maxBand: number, speedK = 1): boolean {
  const speed = e.tuning.speed * e.speedScale * speedK;
  if (!e.los || e.sinceSeen > 0.4 || e.geoDistance > maxBand) {
    h.setState(e, 'chase');
    h.steer(e, dt, e.los ? h.player.foot : e.lastKnown, speed, true);
    return true;
  }
  return false;
}

function awayFromPlayer(e: Enemy, h: AiHost): V3 {
  tmpDir.x = e.foot.x - h.player.foot.x;
  tmpDir.y = e.foot.y - h.player.foot.y;
  tmpDir.z = e.foot.z - h.player.foot.z;
  return tmpDir;
}

// ---------------------------------------------------------------- Leaper

export const POUNCE: Behaviour = {
  engage(e, h, dt) {
    if (pursue(e, h, dt, LEAPER.maxLeap)) return;
    const speed = e.tuning.speed * e.speedScale;
    if (e.geoDistance < e.ai.retreatDistance) {
      // Too close to leap: spring back out (still facing the target).
      h.setState(e, 'strafe');
      h.drive(e, dt, awayFromPlayer(e, h), speed * 0.8, false);
      h.faceToward(e, dt, h.player.foot);
      return;
    }
    const err = h.faceToward(e, dt, h.player.foot);
    if (e.cooldown <= 0 && e.geoDistance >= LEAPER.minLeap - 0.5 && err < 0.5 && h.requestToken(e)) {
      // Commit the landing point NOW (painted warning during the crouch); never updated later.
      const flight = Math.min(LEAPER.maxFlight, Math.max(LEAPER.minFlight, e.geoDistance / LEAPER.flightSpeed));
      h.predictPlayer(e.tuning.attack.telegraphSeconds + flight, LEAPER.lead, tmp);
      h.commitLanding(e, tmp, LEAPER.maxLeap);
      e.telegraphDuration = e.tuning.attack.telegraphSeconds;
      e.missed = false;
      h.setState(e, 'telegraph');
      return;
    }
    // Circle at hop range while the cooldown runs (keeps it a moving target).
    h.setState(e, 'strafe');
    const side = e.serial % 2 === 0 ? 1 : -1;
    h.slotPoint(e, Math.max(LEAPER.minLeap + 1, Math.min(6, e.geoDistance)), tmp);
    e.slotAngle += dt * 0.5 * side;
    h.steer(e, dt, tmp, speed * 0.55, false);
    h.faceToward(e, dt, h.player.foot);
  },
  telegraph(e, h, dt) {
    h.hold(e, dt);
    h.turnTowardAt(e, dt, e.land, 8);
    copy(e.attackDir, e.forward);
  },
  beginStrike(e) {
    copy(e.launch, e.foot);
    const d = Math.hypot(e.land.x - e.foot.x, e.land.y - e.foot.y, e.land.z - e.foot.z);
    e.airborne = true;
    e.airTime = 0;
    e.airDuration = Math.min(LEAPER.maxFlight, Math.max(LEAPER.minFlight, d / LEAPER.flightSpeed));
    e.apex = LEAPER.apexBase + d * LEAPER.apexPerMetre;
    e.activeDuration = e.airDuration + 0.05;
    e.attackResolved = false;
  },
  strike(e, h, dt) {
    if (e.attackResolved) {
      h.hold(e, dt);
      return;
    }
    e.airTime += dt;
    const t = Math.min(1, e.airTime / e.airDuration);
    h.placeOnArc(e, t);
    e.lift = 4 * e.apex * t * (1 - t);
    if (t >= 1) {
      e.attackResolved = true;
      e.airborne = false;
      e.lift = 0;
      const hit = h.landingShock(e, ENEMY_SPECIALS.leaper.landingShockRadius, e.tuning.attack.damage * e.damageScale);
      e.missed = !hit;
      e.recoverDuration = hit ? LEAPER.recoverHit : LEAPER.recoverMiss;
    }
  },
  recover(e, h, dt) {
    h.hold(e, dt);
  },
};

// ---------------------------------------------------------------- Bulwark

export const CHARGE: Behaviour = {
  engage(e, h, dt) {
    if (pursue(e, h, dt, BULWARK.chargeTrigger + 1.5)) return;
    const speed = e.tuning.speed * e.speedScale;
    const err = h.faceToward(e, dt, h.player.foot);
    if (e.cooldown <= 0 && e.geoDistance <= BULWARK.chargeTrigger && h.requestToken(e)) {
      e.telegraphDuration = e.tuning.attack.telegraphSeconds;
      h.setState(e, 'telegraph');
      return;
    }
    // Plod toward the intruder, shell forward.
    h.setState(e, 'chase');
    if (e.geoDistance > 2.2) h.steer(e, dt, h.player.foot, speed * (err > 0.8 ? 0.5 : 1), false);
    else h.hold(e, dt);
  },
  telegraph(e, h, dt) {
    // Slow turn during the windup, digging in; the rush direction is whatever it faces at release.
    h.hold(e, dt);
    h.turnTowardAt(e, dt, h.player.foot, BULWARK.windupTurnRate);
    copy(e.attackDir, e.forward);
  },
  beginStrike(e) {
    e.chargeTravel = 0;
    e.attackResolved = false;
    e.activeDuration = BULWARK.chargeMaxSeconds;
    e.recoverDuration = BULWARK.recover;
  },
  strike(e, h, dt) {
    const speed = BULWARK.chargeSpeed * e.speedScale;
    const before = h.reachDistance(e);
    if (!e.attackResolved && before <= 0.35) {
      e.attackResolved = true;
      h.meleeImpact(e);
      e.activeDuration = e.stateTime; // slam ends the rush
      return;
    }
    const moved = h.rush(e, dt, e.attackDir, speed);
    e.chargeTravel += speed * dt;
    if (!e.attackResolved && h.reachDistance(e) <= 0.35) {
      e.attackResolved = true;
      h.meleeImpact(e);
      e.activeDuration = e.stateTime;
      return;
    }
    if (!moved) {
      // Obstacle impact: interrupted, stunned, seam exposed.
      e.exposed = ENEMY_SPECIALS.bulwark.weakspotExposeSeconds;
      e.recoverDuration = ENEMY_SPECIALS.bulwark.weakspotExposeSeconds;
      e.activeDuration = e.stateTime;
      h.emit({ type: 'impact', id: e.id, species: e.species, position: v3(e.foot.x, e.foot.y, e.foot.z) });
      return;
    }
    if (e.chargeTravel >= BULWARK.chargeDistance) e.activeDuration = e.stateTime;
  },
  beginRecover(e) {
    // Dig the shell in: the rush stops within a stride instead of sliding.
    e.vel.x *= 0.15;
    e.vel.y *= 0.15;
    e.vel.z *= 0.15;
  },
  recover(e, h, dt) {
    h.hold(e, dt);
  },
};

// ---------------------------------------------------------------- Nodekeeper

const ATTACK_TELEGRAPH = [NODEKEEPER.waveTelegraph, NODEKEEPER.fanTelegraph, ENEMY_SPECIALS.nodekeeper.rootSeconds] as const;

/** Cadence multiplier (durations / cooldowns are divided by it). */
export function eliteCadence(e: Enemy): number {
  return e.enraged ? 1 + ENEMY_SPECIALS.nodekeeper.enrageCadenceBonus : 1;
}

/** Pick the next attack in the rotation that is valid now (wave in range, summon only under cap). */
export function nextEliteAttack(e: Enemy, h: Pick<AiHost, 'summonCapacity'>): number {
  for (let k = 0; k < 3; k++) {
    const kind = (e.rotation + k) % 3;
    if (kind === 0 && e.geoDistance > ENEMY_SPECIALS.nodekeeper.waveRange - 0.5) continue;
    if (kind === 2 && h.summonCapacity() < 1) continue;
    return kind;
  }
  return 1;
}

export const ELITE: Behaviour = {
  engage(e, h, dt) {
    if (pursue(e, h, dt, NODEKEEPER.bandMax + 4, 1)) return;
    const speed = e.tuning.speed * e.speedScale;
    h.setState(e, 'strafe');
    if (e.geoDistance > NODEKEEPER.bandMax) h.steer(e, dt, h.player.foot, speed, false);
    else if (e.geoDistance < NODEKEEPER.bandMin) h.drive(e, dt, awayFromPlayer(e, h), speed * 0.6, false);
    else h.hold(e, dt);
    const err = h.faceToward(e, dt, h.player.foot);
    if (e.cooldown <= 0 && err < 0.5) {
      const kind = nextEliteAttack(e, h);
      e.attackKind = kind;
      e.rotation = kind + 1;
      e.telegraphDuration = ATTACK_TELEGRAPH[kind]! / eliteCadence(e);
      h.setState(e, 'telegraph');
    }
  },
  telegraph(e, h, dt) {
    h.hold(e, dt);
    if (e.attackKind === 1) {
      h.turnTowardAt(e, dt, h.player.foot, 1.2);
      copy(e.attackDir, e.forward);
    }
  },
  beginStrike(e, h) {
    const cad = eliteCadence(e);
    e.cooldown = e.tuning.attack.cooldownSeconds / cad;
    e.recoverDuration = ENEMY_SPECIALS.nodekeeper.coreExposeSeconds;
    e.attackResolved = true;
    if (e.attackKind === 0) h.spawnWave(e);
    else if (e.attackKind === 1) h.fireFan(e);
    else h.summon(e, ENEMY_SPECIALS.nodekeeper.summonCount);
  },
  strike(e, h, dt) {
    h.hold(e, dt);
  },
  beginRecover(e) {
    // Core exposed for the whole recovery (1.6 s, ×1.5 damage).
    e.exposed = e.recoverDuration;
  },
  recover(e, h, dt) {
    h.hold(e, dt);
    if (e.stateTime >= e.recoverDuration) e.attackKind = -1;
  },
};
