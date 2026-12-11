/**
 * Shared helpers for the player tests: cached generated planets, spawning, exact ground-gap
 * measurement, solid-overlap checks and a waypoint pilot that drives the controller through its
 * real intent (yaw + move) inputs.
 */
import { PLAYER } from '../../src/config/player';
import { hashString } from '../../src/math/seededRandom';
import { tangentBasis } from '../../src/math/sphere';
import { addScaled, cross, distance, dot, length, normalize, set, sub, v3, type ReadonlyV3, type V3 } from '../../src/math/vec3';
import { emptyIntent, PlayerController, type PlayerIntent } from '../../src/player/PlayerController';
import { CollisionLayer, type CollisionWorld } from '../../src/world/CollisionWorld';
import { generatePlanet, safehavenSpec, type PlanetData } from '../../src/world/Planet';

export const DT = 1 / 60;

const cache = new Map<number, PlanetData>();

/** Generated Safehaven for a run seed (number or text seed hashed like the New Contract screen). */
export function planet(seed: number | string): PlanetData {
  const n = typeof seed === 'number' ? seed : hashString(seed.trim().toUpperCase());
  let p = cache.get(n);
  if (!p) {
    p = generatePlanet(safehavenSpec(n));
    cache.set(n, p);
  }
  return p;
}

export function spawnFoot(pl: PlanetData): V3 {
  const c = pl.spec.center;
  const s = pl.layout.spawn.position;
  return v3(c.x + s.x, c.y + s.y, c.z + s.z);
}

export function spawnPlayer(pl: PlanetData): PlayerController {
  const pc = new PlayerController({ id: pl.spec.id, collision: pl.collision });
  pc.spawn(spawnFoot(pl), pl.layout.spawn.forward);
  return pc;
}

/** World point on the surface at unit direction `dir` (+ optional height). */
export function surfaceAt(pl: PlanetData, dir: ReadonlyV3, height = 0): V3 {
  const r = pl.sampler.surfaceRadius(dir) + height;
  const c = pl.spec.center;
  return v3(c.x + dir.x * r, c.y + dir.y * r, c.z + dir.z * r);
}

/**
 * Exact signed gap between the capsule's bottom sphere and the terrain surface (hover > 0,
 * penetration < 0): minimum distance from the sphere centre to densely sampled surface points,
 * minus the radius. Independent of the controller's clearance approximation.
 */
export function exactTerrainGap(C: CollisionWorld, foot: ReadonlyV3, r = PLAYER.capsuleRadius): number {
  const up = C.upAt(foot, v3());
  const s = addScaled(v3(), foot, up, r);
  const t1 = v3();
  const t2 = v3();
  tangentBasis(up, t1, t2);
  const R = C.sampler.radius;
  const d = v3();
  const p = v3();
  let bestA = 0;
  let bestB = 0;
  let best = Infinity;
  const evalAt = (a: number, b: number): number => {
    set(d, up.x + (t1.x * a + t2.x * b) / R, up.y + (t1.y * a + t2.y * b) / R, up.z + (t1.z * a + t2.z * b) / R);
    normalize(d, d);
    const rr = C.sampler.surfaceRadius(d);
    set(p, C.center.x + d.x * rr, C.center.y + d.y * rr, C.center.z + d.z * rr);
    return distance(p, s);
  };
  let half = 0.9;
  let step = 0.1;
  for (let level = 0; level < 4; level++) {
    const ca = bestA;
    const cb = bestB;
    for (let a = -half; a <= half + 1e-9; a += step) {
      for (let b = -half; b <= half + 1e-9; b += step) {
        const v = evalAt(ca + a, cb + b);
        if (v < best) {
          best = v;
          bestA = ca + a;
          bestB = cb + b;
        }
      }
    }
    half = step;
    step /= 4;
  }
  return best - r;
}

/** True if any capsule sphere (shrunk by `shrink`) overlaps a solid prop/deposit. */
export function overlapsSolid(C: CollisionWorld, foot: ReadonlyV3, shrink = 0.05): boolean {
  const up = C.upAt(foot, v3());
  const r = PLAYER.capsuleRadius;
  const h = PLAYER.capsuleHeight;
  const out: number[] = [];
  for (const off of [r, h * 0.5, h - r]) {
    const c = addScaled(v3(), foot, up, off);
    if (C.overlapSphere(c, r - shrink, CollisionLayer.PROP | CollisionLayer.DEPOSIT, out) > 0) return true;
  }
  return false;
}

/** Signed angle (radians) from unit tangent `a` to `b` about `up` (positive = CCW / left). */
export function signedAngle(a: ReadonlyV3, b: ReadonlyV3, up: ReadonlyV3): number {
  const c = cross(v3(), a, b);
  return Math.atan2(dot(c, up), dot(a, b));
}

/**
 * Path-following pilot: tracks a polyline of world waypoints (e.g. nav-graph nodes) by steering,
 * through yaw intent only (max `turnRate` rad/s), toward a carrot `lookahead` metres further
 * along the path from the closest point on the current segment, holding forward. `index` is the
 * index of the waypoint currently being approached.
 */
export class Pilot {
  index = 1;
  readonly intent: PlayerIntent = emptyIntent();
  /** Jumps the pilot used to get over a blocked spot (like a player would). */
  unstickJumps = 0;
  private blockedTicks = 0;
  constructor(readonly points: readonly V3[], readonly lookahead = 1.0, readonly turnRate = 9) {}

  get done(): boolean {
    return this.index >= this.points.length;
  }

  next(pc: PlayerController, dt: number): PlayerIntent {
    const it = this.intent;
    it.moveX = 0;
    it.moveY = 0;
    it.yawDelta = 0;
    it.jumpPressed = false;
    it.dashPressed = false;
    // Advance past segments whose end the player has passed (projection beyond the end).
    const closest = v3();
    for (;;) {
      if (this.done) return it;
      const a = this.points[this.index - 1] as V3;
      const b = this.points[this.index] as V3;
      const ab = sub(v3(), b, a);
      const len2 = dot(ab, ab);
      const t = len2 > 1e-12 ? dot(sub(v3(), pc.position, a), ab) / len2 : 1;
      if (t >= 1 || distance(pc.position, b) < 0.35) {
        this.index++;
        continue;
      }
      addScaled(closest, a, ab, Math.max(0, t));
      break;
    }
    // Carrot: walk `lookahead` metres along the polyline from the closest point.
    let remaining = this.lookahead;
    const carrot = v3(closest.x, closest.y, closest.z);
    for (let i = this.index; i < this.points.length && remaining > 0; i++) {
      const b = this.points[i] as V3;
      const d = distance(carrot, b);
      if (d >= remaining) {
        addScaled(carrot, carrot, normalize(v3(), sub(v3(), b, carrot)), remaining);
        remaining = 0;
      } else {
        carrot.x = b.x;
        carrot.y = b.y;
        carrot.z = b.z;
        remaining -= d;
      }
    }
    const to = sub(v3(), carrot, pc.position);
    addScaled(to, to, pc.up, -dot(to, pc.up));
    if (length(to) < 1e-6) return it;
    normalize(to, to);
    const fwd = pc.frame.forward(v3());
    const ang = signedAngle(fwd, to, pc.up);
    const maxTurn = this.turnRate * dt;
    it.yawDelta = Math.max(-maxTurn, Math.min(maxTurn, ang));
    it.moveY = Math.abs(ang) > 1.2 ? 0.2 : 1;
    // A player pressing forward without moving for 0.5 s jumps.
    this.blockedTicks = pc.grounded && it.moveY === 1 && pc.tangentSpeed < 1.5 ? this.blockedTicks + 1 : 0;
    if (this.blockedTicks > 30) {
      it.jumpPressed = true;
      this.unstickJumps++;
      this.blockedTicks = 0;
    }
    return it;
  }
}

/** Run `ticks` fixed steps with an intent function. */
export function run(pc: PlayerController, ticks: number, intentFor: (tick: number, it: PlayerIntent) => void, each?: (tick: number) => void): void {
  const it = emptyIntent();
  for (let i = 0; i < ticks; i++) {
    const keepPitch = 0;
    it.moveX = 0;
    it.moveY = 0;
    it.yawDelta = 0;
    it.pitchDelta = keepPitch;
    it.jumpPressed = false;
    it.jumpHeld = false;
    it.sprintHeld = false;
    it.sprintPressed = false;
    it.dashPressed = false;
    intentFor(i, it);
    pc.tick(it, DT);
    each?.(i);
  }
}

/**
 * Yaw (radians, CCW about the spawn up from the spawn forward) of a straight, walkable,
 * solid-free path of `length` metres from the spawn (capsule + `margin` clearance, slope ≤ 35°).
 */
export function clearHeading(pl: PlanetData, length: number, margin = 0.35): number {
  const sp = pl.layout.spawn;
  const C = pl.collision;
  const left = cross(v3(), sp.dir, sp.forward);
  const out: number[] = [];
  for (let k = 0; k < 72; k++) {
    const yaw = (k * Math.PI * 2) / 72;
    const t = normalize(v3(), v3(sp.forward.x * Math.cos(yaw) + left.x * Math.sin(yaw), sp.forward.y * Math.cos(yaw) + left.y * Math.sin(yaw), sp.forward.z * Math.cos(yaw) + left.z * Math.sin(yaw)));
    let ok = true;
    for (let d = 0; d <= length && ok; d += 0.25) {
      const ang = d / pl.spec.radius;
      const dir = normalize(v3(), v3(sp.dir.x * Math.cos(ang) + t.x * Math.sin(ang), sp.dir.y * Math.cos(ang) + t.y * Math.sin(ang), sp.dir.z * Math.cos(ang) + t.z * Math.sin(ang)));
      if (pl.sampler.slopeDeg(dir) > 35) ok = false;
      const foot = surfaceAt(pl, dir);
      for (const off of [PLAYER.capsuleRadius, PLAYER.capsuleHeight * 0.5, PLAYER.capsuleHeight - PLAYER.capsuleRadius]) {
        const c = addScaled(v3(), foot, dir, off);
        if (C.overlapSphere(c, PLAYER.capsuleRadius + margin, CollisionLayer.PROP | CollisionLayer.DEPOSIT, out) > 0) ok = false;
      }
    }
    if (ok) return yaw;
  }
  throw new Error(`no clear ${length} m heading from spawn`);
}
