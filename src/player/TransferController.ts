/**
 * TransferController — the `transfer` → `capture` → `surface` flight between worlds (spec §4.4),
 * installed on the PlayerController through its `ExternalMotion` hook. Pure simulation (no GPU).
 *
 *  launch   (first LAUNCH_WINDOW s): the outward impulse along the pad's radial up. The player's
 *           actual start offset from the route start (≤ 3 m beside the pad, maybe mid-jump) eases
 *           out, so the motion is continuous. Still hittable by nearby projectiles.
 *  transit  deterministic cubic route (TransferRoute) with a Hermite speed profile; protected.
 *           WASD steers a bounded tangent offset (±3 m, envelope 0 at launch → 1 mid-flight →
 *           small entering capture). Mouse look stays live. The radial up blends from the
 *           departure up to the landing up (slerp; via a stable mid vector when nearly opposite);
 *           at ARRIVE_FRACTION the tracked gravity body switches to the destination.
 *  capture  radial descent onto the landing circle; steering offset damped to 0; the descent is
 *           swept against the destination's solids — any obstruction / invalid state places the
 *           player on the verified landing circle (capture failure, no penalty). On touchdown the
 *           motion completes slightly above the ground with a small downward velocity, so the
 *           normal controller lands (landing event, camera dip) and gravity resumes.
 *
 * Reduced motion: the up blend is spread over a wider window with a gentler (smootherstep)
 * curve, so the horizon rotates slower and never snaps.
 */
import { BELT } from '../config/world';
import { qAxisAngle, qRotate, quat } from '../math/quat';
import { addScaled, copy, cross, dot, length, normalize, scale, set, sub, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { SOLID_MASK, createSweepHit } from '../world/CollisionWorld';
import {
  bezier, bezierTangent, captureFraction, paramAtFraction, transferFraction, type TransferRoute,
} from '../world/TransferRoute';
import type { ExternalMotion, GravityBody, PlayerController, PlayerIntent } from './PlayerController';

export type TransferPhase = 'launch' | 'transit' | 'capture' | 'landed';

export type TransferEvent =
  | { readonly type: 'launch' }
  | { readonly type: 'depart' }
  | { readonly type: 'arrive' }
  | { readonly type: 'captureStart' }
  | { readonly type: 'land'; readonly fallback: boolean; readonly reason: string | null };

/** Seconds after launch during which the player can still be hit (spec "nearby projectile may hit during launch"). */
export const LAUNCH_WINDOW = 0.35;
/** Transit fraction at which the gravity body / active world switches to the destination. */
export const ARRIVE_FRACTION = 0.55;
/** Steering: lateral acceleration (m/s²) and passive damping (1/s). */
const STEER_ACCEL = 9;
const STEER_DAMP = 0.9;
const CAPTURE_DAMP = 6;
/** Start offset (player vs route start) eases out over this many seconds. */
const START_BLEND = 0.7;
/** Final touch-down: position this far above the ground, moving down at this speed. */
const TOUCHDOWN_HEIGHT = 0.03;
const TOUCHDOWN_VELOCITY = 2.4;
/** Capture: steep downward views relax toward this pitch (rad) at this rate (rad/s). */
const CAPTURE_MIN_PITCH = -0.35;
const PITCH_RELAX_RATE = 1.6;
/** Look assist only when the view is within this angle of the destination (rad). */
const ASSIST_CONE = (50 * Math.PI) / 180;

export interface TransferOptions {
  readonly reducedMotion?: boolean;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function smootherstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export class TransferController implements ExternalMotion {
  phase: TransferPhase = 'launch';
  /** Seconds since launch. */
  time = 0;
  readonly events: TransferEvent[] = [];
  arrived = false;
  departed = false;
  fallbackUsed = false;
  fallbackReason: string | null = null;
  /** Current steering offset (world, ⟂ route tangent). */
  readonly offset = v3();
  /** Largest steering offset magnitude seen (tests). */
  maxOffset = 0;
  private readonly startOffset = v3();
  private readonly upStart = v3();
  private readonly upEnd = v3();
  private readonly upMid = v3();
  private readonly viaMid: boolean;
  private readonly reducedMotion: boolean;
  // scratch
  private readonly base = v3();
  private readonly tan = v3();
  private readonly pos = v3();
  private readonly prev = v3();
  private readonly right = v3();
  private readonly lift = v3();
  private readonly tmp = v3();
  private readonly newUp = v3();
  private readonly q = quat();
  private readonly hit = createSweepHit();

  constructor(
    readonly route: TransferRoute,
    player: PlayerController,
    readonly target: GravityBody,
    opts: TransferOptions = {},
  ) {
    this.reducedMotion = !!opts.reducedMotion;
    sub(this.startOffset, player.position, route.p0);
    // Never inherit more than the launch zone allows (route validated for a 3 m offset).
    const l = length(this.startOffset);
    const maxStart = BELT.launchApproachRange + 2;
    if (l > maxStart) scale(this.startOffset, this.startOffset, maxStart / l);
    copy(this.upStart, player.up);
    copy(this.upEnd, route.landing.up);
    // Nearly opposite ups (the usual case: the destination is overhead): rotate through a stable
    // mid vector — the heading forward (the player pitches "nose over" toward where they face,
    // landing feet-first) made perpendicular to both ends — instead of an ill-defined shortest arc.
    const d = dot(this.upStart, this.upEnd);
    this.viaMid = d < -0.2;
    if (this.viaMid) {
      player.frame.forward(this.upMid);
      addScaled(this.upMid, this.upMid, this.upStart, -dot(this.upMid, this.upStart));
      addScaled(this.upMid, this.upMid, this.upEnd, -0.5 * dot(this.upMid, this.upEnd));
      if (!(length(this.upMid) > 1e-3)) {
        // Degenerate heading: any perpendicular from the route chord / a fixed axis.
        sub(this.tmp, route.p3, route.p0);
        cross(this.upMid, this.upStart, this.tmp);
        if (!(length(this.upMid) > 1e-3)) cross(this.upMid, this.upStart, Math.abs(this.upStart.x) < 0.6 ? v3(1, 0, 0) : v3(0, 0, 1));
      }
      normalize(this.upMid, this.upMid);
    }
    this.events.push({ type: 'launch' });
  }

  get mode(): 'transfer' | 'capture' {
    return this.phase === 'capture' || this.phase === 'landed' ? 'capture' : 'transfer';
  }

  /** Protected transit/capture: no enemy damage (bounded: only while flying). */
  get protected(): boolean {
    return this.phase !== 'launch';
  }

  get totalSeconds(): number {
    return this.route.transferSeconds + this.route.captureSeconds;
  }

  /** 0 … 1 over the whole flight. */
  get progress(): number {
    return Math.min(1, this.time / this.totalSeconds);
  }

  /** Current speed along the path (m/s) — presentation (speed lines, rush loop). */
  speed = 0;
  /** Look-assist weight this tick (0 = off). */
  private lookAssist = 0;

  step(p: PlayerController, intent: PlayerIntent, dt: number): 'continue' | 'complete' | 'abort' {
    const r = this.route;
    copy(this.prev, p.position);
    this.time += dt;
    const T = r.transferSeconds;
    if (this.phase === 'launch' && this.time >= LAUNCH_WINDOW) {
      this.phase = 'transit';
      this.departed = true;
      this.events.push({ type: 'depart' });
    }
    if (this.phase === 'launch' || this.phase === 'transit') {
      const u = Math.min(1, this.time / T);
      const tb = paramAtFraction(r, transferFraction(r, Math.min(this.time, T)));
      bezier(this.base, r, tb);
      normalize(this.tan, bezierTangent(this.tan, r, tb));
      // Start offset eases out (continuity with where the player actually launched from).
      const k = 1 - smoothstep(0, START_BLEND, this.time);
      addScaled(this.base, this.base, this.startOffset, k);
      this.steer(p, intent, dt, u, false);
      addScaled(this.pos, this.base, this.offset, 1);
      this.blendUp(u, this.newUp);
      this.lookAssist = this.phase === 'transit' && Math.abs(intent.yawDelta) + Math.abs(intent.pitchDelta) < 1e-9 ? 1 - smoothstep(0.55, 0.8, u) : 0;
      if (!this.arrived && u >= ARRIVE_FRACTION) {
        this.arrived = true;
        p.setBody(this.target);
        this.events.push({ type: 'arrive' });
      }
      if (this.time >= T) {
        this.phase = 'capture';
        p.mode = 'capture';
        this.events.push({ type: 'captureStart' });
      }
    } else if (this.phase === 'capture') {
      const tc = Math.min(this.time - T, r.captureSeconds);
      const f = captureFraction(r, tc);
      addScaled(this.base, r.p3, r.landing.up, -f * distanceAlong(r));
      this.steer(p, intent, dt, 1, true);
      addScaled(this.pos, this.base, this.offset, 1);
      copy(this.newUp, r.landing.up);
      // Level out for the landing: a view pitched steeply down eases up to −20° (no snap).
      if (p.frame.pitch < CAPTURE_MIN_PITCH) p.frame.addPitch(Math.min(CAPTURE_MIN_PITCH - p.frame.pitch, PITCH_RELAX_RATE * dt));
      // Obstruction check on the destination's solids (capture failure → verified pad).
      const C = this.target.collision;
      sub(this.tmp, this.pos, this.prev);
      if (length(this.tmp) > 1e-6) {
        addScaled(this.lift, this.prev, this.newUp, 0.9);
        if (C.sweepSphere(this.lift, this.tmp, 0.4, SOLID_MASK, this.hit)) {
          this.placeOnLanding(p, 'capture obstructed');
          return 'complete';
        }
      }
      if (this.time - T >= r.captureSeconds) {
        // Touch down: just above the landing circle, moving down → the controller lands normally.
        addScaled(this.pos, r.landing.foot, r.landing.up, TOUCHDOWN_HEIGHT);
        addScaled(this.pos, this.pos, this.offset, 1);
        copy(p.position, this.pos);
        p.orientExternal(this.newUp, intent);
        set(p.velocity, -r.landing.up.x * TOUCHDOWN_VELOCITY, -r.landing.up.y * TOUCHDOWN_VELOCITY, -r.landing.up.z * TOUCHDOWN_VELOCITY);
        this.phase = 'landed';
        this.events.push({ type: 'land', fallback: false, reason: null });
        if (C.terrainHeightAbove(p.position) < -0.5) {
          this.placeOnLanding(p, 'touchdown below terrain');
        }
        return 'complete';
      }
    } else return 'complete';

    if (!Number.isFinite(this.pos.x + this.pos.y + this.pos.z) || !Number.isFinite(this.newUp.x + this.newUp.y + this.newUp.z)) return 'abort';
    copy(p.position, this.pos);
    p.orientExternal(this.newUp, intent);
    // Look assist (transit, no mouse input this tick, view already roughly on the destination):
    // ease the view onto the destination so it stays framed while it grows; never fights the
    // mouse, never turns a player who looks elsewhere (> ASSIST_CONE), off under reduced motion
    // it is gentler. Fades out before capture.
    if (this.lookAssist > 0) {
      const c = this.target.collision.center;
      set(this.tmp, c.x - p.position.x, c.y - p.position.y, c.z - p.position.z);
      normalize(this.tmp, this.tmp);
      const v = p.frame.viewDir(this.lift);
      if (Math.acos(Math.max(-1, Math.min(1, dot(v, this.tmp)))) < ASSIST_CONE) {
        p.turnViewToward(this.tmp, (this.reducedMotion ? 0.35 : 0.8) * this.lookAssist * dt);
      }
    }
    // Velocity from the motion itself (camera, viewmodel, audio read it).
    set(p.velocity, (this.pos.x - this.prev.x) / dt, (this.pos.y - this.prev.y) / dt, (this.pos.z - this.prev.z) / dt);
    this.speed = length(p.velocity);
    return 'continue';
  }

  /** Abort / invalid state: place on the verified landing circle of the destination (no penalty). */
  recover(p: PlayerController, reason: string): boolean {
    this.placeOnLanding(p, reason);
    return true;
  }

  private placeOnLanding(p: PlayerController, reason: string): void {
    const r = this.route;
    if (p.body.id !== this.target.id) p.setBody(this.target);
    if (!this.arrived) {
      this.arrived = true;
      this.events.push({ type: 'arrive' });
    }
    if (!this.departed) {
      this.departed = true;
      this.events.push({ type: 'depart' });
    }
    this.fallbackUsed = true;
    this.fallbackReason = reason;
    set(this.offset, 0, 0, 0);
    const fwd = p.frame.forward(this.tmp);
    const pitch = Number.isFinite(p.frame.pitch) ? p.frame.pitch : 0;
    // Forward must be tangent at the landing: project, else any tangent (spawn handles it).
    const fw = isFinite(fwd.x + fwd.y + fwd.z) ? fwd : v3(1, 0, 0);
    p.spawn(addScaled(v3(), r.landing.foot, r.landing.up, 0.4), fw, pitch);
    this.phase = 'landed';
    this.events.push({ type: 'land', fallback: true, reason });
  }

  /** Bounded WASD steering offset ⟂ the route tangent. */
  private steer(p: PlayerController, intent: PlayerIntent, dt: number, u: number, capture: boolean): void {
    const o = this.offset;
    // Keep the offset perpendicular to the current tangent.
    addScaled(o, o, this.tan, -dot(o, this.tan));
    if (capture) {
      scale(o, o, Math.exp(-CAPTURE_DAMP * dt));
    } else {
      const env = smoothstep(0.06, 0.3, u) * (1 - 0.75 * smoothstep(0.72, 1, u));
      // Steering basis from the view: right ⟂ tangent, "lift" = tangent × right.
      p.frame.right(this.right);
      addScaled(this.right, this.right, this.tan, -dot(this.right, this.tan));
      if (length(this.right) < 1e-3) cross(this.right, this.tan, p.up);
      normalize(this.right, this.right);
      cross(this.lift, this.right, this.tan);
      normalize(this.lift, this.lift);
      const mx = Math.max(-1, Math.min(1, intent.moveX || 0));
      const my = Math.max(-1, Math.min(1, intent.moveY || 0));
      addScaled(o, o, this.right, mx * STEER_ACCEL * dt * env);
      addScaled(o, o, this.lift, my * STEER_ACCEL * dt * env);
      scale(o, o, Math.exp(-STEER_DAMP * dt));
      const lim = BELT.transferSteerOffset * env;
      const l = length(o);
      if (l > lim) scale(o, o, lim / l);
    }
    this.maxOffset = Math.max(this.maxOffset, length(o));
  }

  /** Radial up for transit fraction u: departure up → landing up (stable, deterministic). */
  private blendUp(u: number, out: V3): V3 {
    const w = this.reducedMotion ? smootherstep(0.12, 0.97, u) : smoothstep(0.22, 0.9, u);
    if (!this.viaMid) return slerpUnit(out, this.upStart, this.upEnd, w, this.q);
    if (w < 0.5) return slerpUnit(out, this.upStart, this.upMid, w * 2, this.q);
    return slerpUnit(out, this.upMid, this.upEnd, w * 2 - 1, this.q);
  }
}

/** Length of the capture column (= CAPTURE_HEIGHT, measured so callers can't drift). */
function distanceAlong(r: TransferRoute): number {
  const dx = r.p3.x - r.landing.foot.x, dy = r.p3.y - r.landing.foot.y, dz = r.p3.z - r.landing.foot.z;
  return Math.hypot(dx, dy, dz);
}

/** Slerp between unit vectors a → b by t (shortest arc; callers keep the arc < 180°). */
function slerpUnit(out: V3, a: ReadonlyV3, b: ReadonlyV3, t: number, q: ReturnType<typeof quat>): V3 {
  const c = Math.max(-1, Math.min(1, dot(a, b)));
  const ang = Math.acos(c);
  if (ang < 1e-6) return copy(out, b);
  cross(out, a, b);
  const l = length(out);
  if (l < 1e-9) return copy(out, t < 0.5 ? a : b);
  set(out, out.x / l, out.y / l, out.z / l);
  qAxisAngle(q, out, ang * t);
  return normalize(out, qRotate(out, q, a));
}
