/**
 * PlayerController — kinematic radial-gravity first-person controller (spec §4.2, §4.3, §4.4).
 *
 * Pure simulation (no PlayCanvas): runs at the fixed 1/60 s step against a `CollisionWorld` and is
 * fully testable in node. One tick:
 *   1. up = radial up of the tracked gravity body at the foot; parallel-transport heading AND
 *      velocity with the same shortest-arc rotation (momentum follows the curved surface).
 *   2. Yaw about local up, pitch clamped in camera space.
 *   3. Timers (jump buffer, coyote, dash cooldown, shot lockout).
 *   4. Tangential velocity: dash (fixed speed, limited air steering), ground accel/decel toward the
 *      normalised wish vector × target speed (walk/sprint, mining 75 %, shot-while-sprinting →
 *      walk), or air acceleration that never brakes. Radial velocity: gravity, jump.
 *   5. Tangential move (along the ground plane when grounded) with step-up and "steep slopes are
 *      walls" while grounded, then the radial move; velocity clipped by contact normals so steep
 *      surfaces make the player slide.
 *   6. Ground probe + snap only when not ascending (an intentional jump is never cancelled);
 *      landing event once per touchdown.
 *   7. Validation → `recovery` (non-finite / out of bounds / deep under terrain) returns to the
 *      last valid ground position with zero velocity, without penalty.
 *
 * Motion modes: `surface`, `localAir`, `recovery` (one tick), and `transfer` / `capture`, which
 * delegate the whole step to an `ExternalMotion` installed by the transfer system (chunk 07).
 */
import { PLAYER, type PlayerTuning } from '../config/player';
import { qCopy, qRotate, quat, type Q } from '../math/quat';
import { addScaled, copy, cross, dot, isFiniteV3, length, normalize, scale, set, sub, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { FOOTPRINT_SCALE } from '../world/NavigationGraph';
import { CollisionLayer, createMoveResult, createSweepHit, SOLID_MASK, type CollisionWorld, type MoveResult } from '../world/CollisionWorld';
import { clampPitch, RadialFrame } from './RadialFrame';

export type MotionMode = 'surface' | 'localAir' | 'transfer' | 'capture' | 'recovery';
export type SprintMode = 'hold' | 'toggle';

/** A body the player can be attached to (its collision world provides centre + terrain). */
export interface GravityBody {
  readonly id: string;
  readonly collision: CollisionWorld;
}

/** One tick of player intent (already converted from raw input). */
export interface PlayerIntent {
  /** Strafe (−1 left … +1 right) and forward (−1 back … +1 forward). */
  moveX: number;
  moveY: number;
  /** Radians; positive yaw turns left (CCW seen from above), positive pitch looks up. */
  yawDelta: number;
  pitchDelta: number;
  jumpPressed: boolean;
  jumpHeld: boolean;
  sprintHeld: boolean;
  sprintPressed: boolean;
  dashPressed: boolean;
}

export function emptyIntent(): PlayerIntent {
  return { moveX: 0, moveY: 0, yawDelta: 0, pitchDelta: 0, jumpPressed: false, jumpHeld: false, sprintHeld: false, sprintPressed: false, dashPressed: false };
}

/** Hook for chunk 07: transfer flight / capture own the whole step while installed. */
export interface ExternalMotion {
  readonly mode: 'transfer' | 'capture';
  /** Advance the player; return 'complete' to hand control back, 'abort' to trigger recovery. */
  step(player: PlayerController, intent: PlayerIntent, dt: number): 'continue' | 'complete' | 'abort';
  /**
   * Optional safe placement when the motion aborts or leaves an invalid state (e.g. a transfer
   * places the player on the verified landing circle of its destination). Return true if handled;
   * otherwise the controller's generic recovery (last valid ground position) runs.
   */
  recover?(player: PlayerController, reason: string): boolean;
}

/** Bound on the distance from the tracked body's centre during transfer/capture (m). */
const EXTERNAL_MAX_DISTANCE = 1500;

export interface PlayerListener {
  onJump?(): void;
  onLand?(impactSpeed: number): void;
  onDash?(): void;
  onStep?(height: number): void;
  onRecovery?(reason: string): void;
}

export interface PlayerSnapshot {
  bodyId: string;
  position: [number, number, number];
  eye: [number, number, number];
  up: [number, number, number];
  forward: [number, number, number];
  velocity: [number, number, number];
  speed: number;
  tangentSpeed: number;
  radialSpeed: number;
  grounded: boolean;
  motionMode: MotionMode;
  yaw: number;
  pitch: number;
  sprinting: boolean;
  dashing: boolean;
  dashReady: boolean;
  dashCooldown: number;
  heightAboveTerrain: number;
  groundSlopeDeg: number;
  jumps: number;
  dashes: number;
  landings: number;
  steps: number;
  recoveries: number;
  ticks: number;
}

const SPHERE_OFFSETS_EPS = 1e-6;
/** Ground probe sphere is this much smaller than the capsule (m). */
const PROBE_SHRINK = 0.03;
/** Minimum forward advance of a step-up attempt (m). */
const STEP_MIN_ADVANCE = 0.1;


export class PlayerController {
  readonly tuning: PlayerTuning;
  body: GravityBody;
  /** Authoritative state. `position` is the capsule FOOT (world). */
  readonly position = v3();
  readonly velocity = v3();
  readonly up = v3(0, 1, 0);
  readonly frame = new RadialFrame();
  readonly groundNormal = v3(0, 1, 0);
  grounded = false;
  /** CollisionLayer bit of the surface stood on (0 when airborne). */
  groundLayer = 0;
  mode: MotionMode = 'surface';
  /** Accumulated yaw (radians) for diagnostics/tests (heading itself lives in `frame`). */
  yawTotal = 0;
  sprintMode: SprintMode = 'hold';

  // ---- movement modifier flags (set by mining / weapon systems) ----
  /** True while the mining beam is active: movement target speed × miningMoveMultiplier. */
  mining = false;
  /** Upgrade multipliers (Sprint Actuator / Dash Capacitor, §10.1), recomputed from ranks. */
  speedMultiplier = 1;
  dashCooldownMultiplier = 1;

  // ---- timers ----
  jumpBufferLeft = 0;
  coyoteLeft = 0;
  dashLeft = 0;
  dashCooldownLeft = 0;
  shotLockoutLeft = 0;
  private sprintLatched = false;
  private airSprint = false;
  private sprintingNow = false;
  private readonly dashDir = v3();

  // ---- counters ----
  jumps = 0;
  dashes = 0;
  landings = 0;
  steps = 0;
  recoveries = 0;
  ticks = 0;
  lastLandingSpeed = 0;
  lastRecoveryReason = '';

  // ---- last valid ground state (recovery target) ----
  readonly lastValidPosition = v3();
  readonly lastValidUp = v3(0, 1, 0);
  readonly lastValidForward = v3(0, 0, -1);

  // ---- render interpolation state (eye + camera rotation, previous and current tick) ----
  readonly eye = v3();
  readonly prevEye = v3();
  readonly cameraQ: Q = quat();
  readonly prevCameraQ: Q = quat();
  /** Eye lag after a step-up (m), decays at stepSmoothRate. */
  stepOffset = 0;

  listener: PlayerListener | null = null;
  private external: ExternalMotion | null = null;

  // scratch
  private readonly move: MoveResult = createMoveResult();
  private readonly probe = createSweepHit();
  private readonly fwd = v3();
  private readonly right = v3();
  private readonly wish = v3();
  private readonly vt = v3();
  private readonly tdisp = v3();
  private readonly rdisp = v3();
  private readonly start = v3();
  private readonly p1 = v3();
  private readonly tmp = v3();
  private readonly tmp2 = v3();
  private readonly nrm = v3();
  private readonly sd = v3();
  private readonly sc = v3();
  private readonly sn = v3();
  private readonly pn = v3();
  private readonly cosMaxSlope: number;
  private readonly tanMaxSlope: number;

  constructor(body: GravityBody, tuning: PlayerTuning = PLAYER) {
    this.tuning = tuning;
    this.body = body;
    const walkable = ((tuning.maxSlopeDeg + tuning.slopeToleranceDeg) * Math.PI) / 180;
    this.cosMaxSlope = Math.cos(walkable);
    this.tanMaxSlope = Math.tan(walkable);
  }

  get collision(): CollisionWorld {
    return this.body.collision;
  }

  get externalMotion(): ExternalMotion | null {
    return this.external;
  }

  // ------------------------------------------------------------------ placement

  /** Place the player standing at world `foot` facing tangent `forward`; snaps to the ground. */
  spawn(foot: ReadonlyV3, forward: ReadonlyV3, pitch = 0): void {
    copy(this.position, foot);
    this.collision.upAt(this.position, this.up);
    this.frame.reset(this.up, forward, pitch);
    set(this.velocity, 0, 0, 0);
    this.grounded = false;
    this.mode = 'surface';
    this.dashLeft = 0;
    this.jumpBufferLeft = 0;
    this.coyoteLeft = 0;
    this.stepOffset = 0;
    // Resolve any overlap, then settle onto the ground.
    this.collision.moveCapsule(this.position, set(this.tmp, 0, 0, 0), this.up, this.tuning.capsuleRadius, this.tuning.capsuleHeight, SOLID_MASK, this.move);
    copy(this.position, this.move.position);
    this.groundProbe(this.tuning.stepHeight + 0.5);
    this.recordValid();
    this.computeView();
    this.snapInterpolation();
  }

  /**
   * Aim the view at a world point (heading toward its tangent projection + clamped pitch).
   * Scenario/QA helper for tests (equivalent to the player turning with the mouse).
   */
  lookAt(point: ReadonlyV3): void {
    const d = sub(this.tmp, point, this.eye);
    const len = length(d);
    if (!(len > 1e-6)) return;
    const vr = dot(d, this.up) / len;
    this.frame.reset(this.up, d, Math.asin(Math.max(-1, Math.min(1, vr))));
    this.computeView();
    this.snapInterpolation();
  }

  /** Switch the tracked gravity body (transfer/capture, chunk 07). */
  setBody(body: GravityBody): void {
    this.body = body;
  }

  /** Install / remove an external motion (transfer flight, capture). */
  beginExternal(motion: ExternalMotion): void {
    this.external = motion;
    this.mode = motion.mode;
    this.grounded = false;
    this.dashLeft = 0;
  }

  endExternal(): void {
    this.external = null;
    this.mode = this.grounded ? 'surface' : 'localAir';
  }

  /**
   * External-motion helpers (transfer/capture): rotate the heading + radial up to `newUp`
   * (parallel transport, deterministic antiparallel fallback) and apply this tick's look input.
   */
  orientExternal(newUp: ReadonlyV3, intent: PlayerIntent, keepView = true): void {
    this.frame.yaw(intent.yawDelta);
    if (Number.isFinite(intent.yawDelta)) this.yawTotal += intent.yawDelta;
    this.frame.addPitch(intent.pitchDelta);
    if (!keepView) {
      this.frame.transportTo(newUp);
      copy(this.up, newUp);
      return;
    }
    // Keep the world-space view direction while the radial up blends: the camera does not turn
    // by itself in flight (only the player's mouse turns it), so the destination stays where it
    // was aimed and the horizon never swings. Heading/pitch are re-derived around the new up.
    const v = this.frame.viewDir(this.tmp2);
    this.frame.transportTo(newUp);
    copy(this.up, newUp);
    const s = dot(v, newUp);
    set(this.sd, v.x - newUp.x * s, v.y - newUp.y * s, v.z - newUp.z * s);
    if (length(this.sd) > 1e-3) this.frame.reset(newUp, this.sd, Math.asin(Math.max(-1, Math.min(1, s))));
    else this.frame.pitch = clampPitch(Math.sign(s) * Math.PI / 2);
  }

  /**
   * Turn the view toward unit world direction `dir` by at most `maxAngle` radians (heading + pitch
   * re-derived around the current up; pitch stays clamped). External-motion look assist.
   */
  turnViewToward(dir: ReadonlyV3, maxAngle: number): void {
    const v = this.frame.viewDir(this.tmp2);
    const c = Math.max(-1, Math.min(1, dot(v, dir)));
    const ang = Math.acos(c);
    if (!(ang > 1e-5) || !(maxAngle > 0)) return;
    const k = Math.min(1, maxAngle / ang);
    // Slerp v → dir by k.
    const s0 = Math.sin((1 - k) * ang) / Math.sin(ang);
    const s1 = Math.sin(k * ang) / Math.sin(ang);
    set(this.sd, v.x * s0 + dir.x * s1, v.y * s0 + dir.y * s1, v.z * s0 + dir.z * s1);
    normalize(this.sd, this.sd);
    const up = this.up;
    const s = dot(this.sd, up);
    const vy = s;
    set(this.sd, this.sd.x - up.x * s, this.sd.y - up.y * s, this.sd.z - up.z * s);
    if (length(this.sd) > 1e-3) this.frame.reset(up, this.sd, Math.asin(Math.max(-1, Math.min(1, vy))));
  }

  /** Recompute the eye/camera from the current position, up and heading (external motions). */
  refreshView(): void {
    this.computeView();
  }

  private recoverFrom(motion: ExternalMotion, reason: string): void {
    if (motion.recover?.(this, reason)) {
      this.recoveries++;
      this.lastRecoveryReason = reason;
      this.mode = 'recovery';
      this.listener?.onRecovery?.(reason);
      this.computeView();
      this.snapInterpolation();
      return;
    }
    this.recover(reason);
  }

  /** Weapon hook: a shot fired this tick (sprint drops to walk for that shot). */
  notifyShotFired(): void {
    this.shotLockoutLeft = this.tuning.sprintShotLockout;
  }

  /** Copy current view state into the previous slot (no interpolation streak after teleports). */
  snapInterpolation(): void {
    copy(this.prevEye, this.eye);
    qCopy(this.prevCameraQ, this.cameraQ);
  }

  // ------------------------------------------------------------------ simulation

  tick(intent: PlayerIntent, dt: number): void {
    this.ticks++;
    copy(this.prevEye, this.eye);
    qCopy(this.prevCameraQ, this.cameraQ);

    if (this.external) {
      const motion = this.external;
      const r = motion.step(this, intent, dt);
      if (r === 'complete') this.endExternal();
      else if (r === 'abort') {
        this.external = null;
        this.recoverFrom(motion, 'external motion aborted');
        return;
      }
      if (!this.isStateValid()) {
        this.external = null;
        this.recoverFrom(motion, 'invalid state after external motion');
        return;
      }
      this.computeView();
      return;
    }

    if (!this.isStateValid()) {
      this.recover('invalid state');
      return;
    }
    if (this.mode === 'recovery') this.mode = this.grounded ? 'surface' : 'localAir';

    const T = this.tuning;
    const C = this.collision;
    const wasGrounded = this.grounded;

    // 1. Orientation: transport heading + velocity to the new radial up.
    C.upAt(this.position, this.tmp);
    const transport = this.frame.transportTo(this.tmp);
    copy(this.up, this.tmp);
    qRotate(this.velocity, transport, this.velocity);
    qRotate(this.dashDir, transport, this.dashDir);
    qRotate(this.groundNormal, transport, this.groundNormal);
    // 2. Look.
    this.frame.yaw(intent.yawDelta);
    if (Number.isFinite(intent.yawDelta)) this.yawTotal += intent.yawDelta;
    this.frame.addPitch(intent.pitchDelta);

    // 3. Timers.
    this.jumpBufferLeft = intent.jumpPressed ? T.jumpBuffer : countDown(this.jumpBufferLeft, dt);
    this.dashCooldownLeft = countDown(this.dashCooldownLeft, dt);
    this.shotLockoutLeft = countDown(this.shotLockoutLeft, dt);
    this.coyoteLeft = wasGrounded ? T.coyoteTime : countDown(this.coyoteLeft, dt);

    // Wish direction (diagonal input normalised; analogue magnitudes ≤ 1 kept).
    const up = this.up;
    this.frame.forward(this.fwd);
    this.frame.right(this.right);
    const mx = clampUnit(intent.moveX);
    const my = clampUnit(intent.moveY);
    set(this.wish, this.fwd.x * my + this.right.x * mx, this.fwd.y * my + this.right.y * mx, this.fwd.z * my + this.right.z * mx);
    let wishLen = length(this.wish);
    if (wishLen > 1) {
      scale(this.wish, this.wish, 1 / wishLen);
      wishLen = 1;
    }

    // Sprint (hold / toggle). Toggle latch clears when forward input stops.
    if (this.sprintMode === 'toggle') {
      if (intent.sprintPressed) this.sprintLatched = !this.sprintLatched;
      if (my <= 0) this.sprintLatched = false;
    } else this.sprintLatched = false;
    const sprintInput = this.sprintMode === 'toggle' ? this.sprintLatched : intent.sprintHeld;
    this.sprintingNow = sprintInput && my > 0 && this.shotLockoutLeft <= 0;

    // 4. Velocity.
    let vr = dot(this.velocity, up);
    addScaled(this.vt, this.velocity, up, -vr);

    if (intent.dashPressed && this.dashCooldownLeft <= 0 && this.dashLeft <= 0) {
      if (wishLen > 0.1) normalize(this.dashDir, this.wish);
      else copy(this.dashDir, this.fwd);
      this.dashLeft = T.dashDuration;
      this.dashCooldownLeft = T.dashCooldown * this.dashCooldownMultiplier;
      if (vr < 0) vr = 0; // an air dash briefly holds altitude instead of continuing the fall
      this.dashes++;
      this.listener?.onDash?.();
    }

    if (this.dashLeft > 0) {
      // Keep the dash direction tangent; airborne: limited correction toward the move input.
      addScaled(this.dashDir, this.dashDir, up, -dot(this.dashDir, up));
      normalize(this.dashDir, this.dashDir, this.fwd);
      if (!wasGrounded && wishLen > 0.1) steerToward(this.dashDir, this.wish, up, T.dashAirSteerRate * dt, this.tmp);
      scale(this.vt, this.dashDir, T.dashSpeed);
      this.dashLeft -= dt;
      if (this.dashLeft <= 1e-9) {
        this.dashLeft = 0;
        // Exit: shed the dash surplus down to the fastest normal speed.
        const cap = T.sprintSpeed * this.speedMultiplier;
        const s = length(this.vt);
        if (s > cap) scale(this.vt, this.vt, cap / s);
      }
    } else if (wasGrounded) {
      let target = (this.sprintingNow ? T.sprintSpeed : T.walkSpeed) * this.speedMultiplier;
      if (this.mining) target *= T.miningMoveMultiplier;
      scale(this.tmp, this.wish, target);
      const rate = wishLen > 0.01 ? T.groundAcceleration : T.groundDeceleration;
      moveToward(this.vt, this.tmp, rate * dt);
    } else if (wishLen > 0.01) {
      // Air control: accelerate toward the wish direction; never brakes momentum beyond the
      // target (dash/sprint carry is preserved), never adds speed beyond the air target.
      let target = (this.airSprint ? T.sprintSpeed : T.walkSpeed) * this.speedMultiplier;
      if (this.mining) target *= T.miningMoveMultiplier;
      const cur = length(this.vt);
      scale(this.tmp, this.wish, Math.max(target * wishLen, cur) / wishLen);
      moveToward(this.vt, this.tmp, T.airAcceleration * dt);
    }

    // Radial: jump, gravity. The radial displacement uses the average of the start and end
    // radial speeds (exact parabola: apex v²/2g and air time 2v/g independent of the step).
    if (wasGrounded) vr = 0;
    let jumped = false;
    if (this.jumpBufferLeft > 0 && (wasGrounded || this.coyoteLeft > 0)) {
      vr = T.jumpSpeed;
      jumped = true;
      this.jumpBufferLeft = 0;
      this.coyoteLeft = 0;
      this.grounded = false;
      this.airSprint = this.sprintingNow;
      this.jumps++;
      this.listener?.onJump?.();
    }
    if (wasGrounded && !jumped) this.airSprint = this.sprintingNow;
    const vr0 = vr;
    if (!(wasGrounded && !jumped) && this.dashLeft <= 0) vr -= T.surfaceGravity * dt;

    // 5. Move: tangential part, then radial part.
    const onGround = wasGrounded && !jumped;
    scale(this.tdisp, this.vt, dt);
    if (onGround) {
      // Follow the ground plane (preserve speed) so walkable slopes are walked, not bumped.
      const n = this.groundNormal;
      const along = dot(this.tdisp, n);
      const len0 = length(this.tdisp);
      addScaled(this.tdisp, this.tdisp, n, -along);
      const len1 = length(this.tdisp);
      if (len1 > 1e-9) scale(this.tdisp, this.tdisp, len0 / len1);
    }
    this.moveTangent(onGround, dt);
    scale(this.rdisp, up, (vr0 + vr) * 0.5 * dt);
    const fallSpeed = Math.max(0, -vr);
    vr = this.moveRadial(vr);

    // Recompose velocity.
    addScaled(this.velocity, this.vt, up, vr);

    // 6. Ground probe / snap (only when not ascending).
    const ascending = vr > 1e-4;
    if (!ascending) {
      const speed = length(this.vt);
      const snap = onGround ? T.stepHeight + speed * dt * this.tanMaxSlope + T.groundSkin : T.groundSkin * 2 + 0.03;
      const landed = this.groundProbe(snap);
      if (landed && !wasGrounded) {
        const impact = fallSpeed;
        this.landings++;
        this.lastLandingSpeed = impact;
        this.listener?.onLand?.(impact);
      }
      if (this.grounded) {
        const vrNow = dot(this.velocity, this.up);
        addScaled(this.velocity, this.velocity, this.up, -vrNow);
      }
    } else {
      this.grounded = false;
      this.groundLayer = 0;
    }
    this.mode = this.grounded ? 'surface' : 'localAir';

    // 7. Validate.
    if (!this.isStateValid()) {
      this.recover('invalid state');
      return;
    }
    if (this.grounded) this.recordValid();
    if (this.stepOffset > 0) this.stepOffset = Math.max(0, this.stepOffset - T.stepSmoothRate * dt);
    this.computeView();
  }

  /** Tangential move with step-up and steep-slope-as-wall handling. */
  private moveTangent(onGround: boolean, dt: number): void {
    const T = this.tuning;
    const C = this.collision;
    const want = length(this.tdisp);
    if (want < 1e-7) return;
    const up = this.up;
    copy(this.start, this.position);
    C.moveCapsule(this.start, this.tdisp, up, T.capsuleRadius, T.capsuleHeight, SOLID_MASK, this.move);
    copy(this.position, this.move.position);
    if (!this.move.hit) return;
    this.refineMoveNormals();

    let steep = false;
    for (let i = 0; i < this.move.normalCount; i++) {
      const n = this.move.normals[i] as V3;
      if (dot(n, up) < this.cosMaxSlope) steep = true;
    }
    sub(this.tmp, this.position, this.start);
    const progress = dot(this.tmp, this.tdisp) / want;
    const rise = dot(this.tmp, up);

    // Blocked while grounded: try to step up. This also resolves walkable-but-concave ground
    // (a slope that steepens ahead), where sliding along the contact plane makes no progress.
    if (onGround && progress < want * 0.8) {
      const r = this.tryStep(want, progress, !steep);
      if (r === 'stepped') return;
      if (r === 'lip') return; // keep pushing: next tick clears the lip (velocity kept)
    }
    if (!steep) {
      this.finishTangent(onGround, dt);
      return;
    }
    if (onGround) {
      // Steep slope acting as a wall: never let the slide carry the player up it.
      const allowed = Math.max(0, progress) * this.tanMaxSlope + 0.01;
      if (rise > allowed) {
        copy(this.tmp2, this.tdisp);
        for (let i = 0; i < this.move.normalCount; i++) {
          const n = this.move.normals[i] as V3;
          if (dot(n, up) >= this.cosMaxSlope) continue;
          // Horizontalised wall normal.
          addScaled(this.nrm, n, up, -dot(n, up));
          if (length(this.nrm) < 1e-6) continue;
          normalize(this.nrm, this.nrm);
          const into = dot(this.tmp2, this.nrm);
          if (into < 0) addScaled(this.tmp2, this.tmp2, this.nrm, -into);
        }
        C.moveCapsule(this.start, this.tmp2, up, T.capsuleRadius, T.capsuleHeight, SOLID_MASK, this.move);
        copy(this.position, this.move.position);
        this.refineMoveNormals();
      }
    }
    this.finishTangent(onGround, dt);
  }

  /**
   * After a blocked tangential move: clip velocity against walls and, on the ground, never report
   * more tangential speed than was actually achieved (pressing into an obstacle reads as ~0 m/s,
   * so speed readouts, head bob and footsteps never animate a player who is not moving).
   */
  private finishTangent(onGround: boolean, dt: number): void {
    this.clipTangent();
    if (!onGround) return;
    const up = this.up;
    addScaled(this.tmp2, this.tdisp, up, -dot(this.tdisp, up));
    const planned = length(this.tmp2);
    sub(this.tmp, this.position, this.start);
    addScaled(this.tmp, this.tmp, up, -dot(this.tmp, up));
    const got = length(this.tmp);
    if (got >= planned * 0.95) return;
    const vmax = length(this.vt);
    scale(this.vt, this.tmp, 1 / dt);
    const v = length(this.vt);
    if (v > vmax && v > 1e-9) scale(this.vt, this.vt, vmax / v);
  }

  /** Remove tangential velocity driving into walls (steep contacts, horizontalised normals). */
  private clipTangent(): void {
    const up = this.up;
    for (let i = 0; i < this.move.normalCount; i++) {
      const n = this.move.normals[i] as V3;
      const nu = dot(n, up);
      if (nu >= this.cosMaxSlope) continue; // walkable: handled by ground following
      addScaled(this.nrm, n, up, -nu);
      if (length(this.nrm) < 1e-6) continue;
      normalize(this.nrm, this.nrm);
      const into = dot(this.vt, this.nrm);
      if (into < 0) addScaled(this.vt, this.vt, this.nrm, -into);
    }
  }

  /**
   * Step-up attempt (spec §4.2 step height): lift by stepHeight, advance (at least
   * STEP_MIN_ADVANCE so a slow approach can still clear the capsule's rounded bottom), settle down.
   * 'stepped' → moved onto the step. 'lip' → a ledge within step height is ahead but the rounded
   * capsule bottom is not yet far enough over it: stay at the plain move result but keep the
   * velocity so the next tick clears it. 'no' → a wall (plain move result kept).
   */
  private tryStep(want: number, progress: number, slopeOnly: boolean): 'stepped' | 'lip' | 'no' {
    const T = this.tuning;
    const C = this.collision;
    const up = this.up;
    // Lift.
    scale(this.tmp, up, T.stepHeight);
    C.moveCapsule(this.start, this.tmp, up, T.capsuleRadius, T.capsuleHeight, SOLID_MASK, this.move);
    copy(this.p1, this.move.position);
    sub(this.tmp, this.p1, this.start);
    const lift = dot(this.tmp, up);
    if (lift < 0.05) {
      this.restoreFirstMove();
      return 'no';
    }
    // Forward.
    scale(this.tmp2, this.tdisp, Math.max(want, STEP_MIN_ADVANCE) / want);
    C.moveCapsule(this.p1, this.tmp2, up, T.capsuleRadius, T.capsuleHeight, SOLID_MASK, this.move);
    copy(this.p1, this.move.position);
    // Settle down onto walkable ground.
    const r = T.capsuleRadius;
    addScaled(this.tmp, this.p1, up, r);
    scale(this.tmp2, up, -(lift + T.groundSkin + 0.02));
    const hit = C.sweepSphere(this.tmp, this.tmp2, r, SOLID_MASK, this.probe);
    if (!hit) {
      this.restoreFirstMove();
      return 'no';
    }
    // Height of the supporting contact point: a step is only taken onto support no higher than
    // stepHeight (the rounded capsule bottom could otherwise perch on taller ledge edges).
    addScaled(this.tmp, this.probe.position, this.probe.normal, -r);
    sub(this.tmp, this.tmp, this.start);
    const supportH = dot(this.tmp, up);
    addScaled(this.p1, this.probe.position, up, -r + T.groundSkin);
    sub(this.tmp, this.p1, this.start);
    const height = dot(this.tmp, up);
    const progress2 = dot(this.tmp, this.tdisp) / want;
    // Terrain is a height field (no perching on edges): only props are limited by support height.
    const maxSupport = this.probe.layer === CollisionLayer.TERRAIN ? lift + T.groundSkin + 0.02 : T.stepHeight + T.groundSkin;
    const sn = this.probeNormal(0, this.pn);
    if (dot(sn, up) < this.cosMaxSlope) {
      this.restoreFirstMove();
      return supportH > 0.03 && supportH <= maxSupport && progress2 > progress ? 'lip' : 'no';
    }
    if (progress2 <= progress + 0.005 || height < 0.03 || supportH > maxSupport) {
      this.restoreFirstMove();
      return 'no';
    }
    copy(this.position, this.p1);
    copy(this.groundNormal, sn);
    if (!slopeOnly) {
      // A real step (a ledge, not just steepening ground): count it and smooth the eye.
      this.steps++;
      this.stepOffset = Math.min(T.stepHeight, this.stepOffset + height);
      this.listener?.onStep?.(height);
    }
    return 'stepped';
  }

  /** Redo the plain tangential move (after a failed step attempt clobbered `move`). */
  private restoreFirstMove(): void {
    const T = this.tuning;
    this.collision.moveCapsule(this.start, this.tdisp, this.up, T.capsuleRadius, T.capsuleHeight, SOLID_MASK, this.move);
    copy(this.position, this.move.position);
    this.refineMoveNormals();
  }

  /** Radial move; returns the clipped radial speed. Steep contacts convert fall into slide. */
  private moveRadial(vr: number): number {
    const T = this.tuning;
    if (length(this.rdisp) < 1e-9) return vr;
    const up = this.up;
    this.collision.moveCapsule(this.position, this.rdisp, up, T.capsuleRadius, T.capsuleHeight, SOLID_MASK, this.move);
    copy(this.position, this.move.position);
    if (!this.move.hit) return vr;
    this.refineMoveNormals();
    for (let i = 0; i < this.move.normalCount; i++) {
      const n = this.move.normals[i] as V3;
      const nu = dot(n, up);
      if (vr > 0 && nu < -0.3) vr = 0; // ceiling
      else if (vr < 0 && nu > 0) {
        if (nu >= this.cosMaxSlope) vr = 0; // walkable: landing (probe confirms)
        else {
          // Steep: the fall becomes a slide along the surface.
          set(this.tmp, this.vt.x + up.x * vr, this.vt.y + up.y * vr, this.vt.z + up.z * vr);
          const into = dot(this.tmp, n);
          if (into < 0) addScaled(this.tmp, this.tmp, n, -into);
          vr = dot(this.tmp, up);
          addScaled(this.vt, this.tmp, up, -vr);
        }
      }
    }
    return vr;
  }

  /**
   * Sweep the bottom sphere down by `dist`. Walkable hit → grounded, snapped to `groundSkin`.
   * The probe sphere is shrunk by PROBE_SHRINK so a wall the capsule is merely touching sideways
   * (left at the slide skin) is not reported as a t = 0 steep "ground" contact.
   * Returns true when grounded.
   */
  private groundProbe(dist: number): boolean {
    const T = this.tuning;
    const r = T.capsuleRadius;
    const up = this.up;
    addScaled(this.tmp, this.position, up, r);
    scale(this.tmp2, up, -(dist + PROBE_SHRINK));
    const hit = this.collision.sweepSphere(this.tmp, this.tmp2, r - PROBE_SHRINK, SOLID_MASK, this.probe);
    if (hit) this.probeNormal(PROBE_SHRINK, this.pn);
    if (hit && dot(this.pn, up) >= this.cosMaxSlope) {
      addScaled(this.position, this.probe.position, up, -r + PROBE_SHRINK + T.groundSkin);
      copy(this.groundNormal, this.pn);
      this.grounded = true;
      this.groundLayer = this.probe.layer;
      return true;
    }
    if (hit) copy(this.groundNormal, this.pn);
    this.grounded = false;
    this.groundLayer = 0;
    return false;
  }

  /**
   * Terrain normal smoothed over the capsule footprint (central differences at ±FOOT_SCALE),
   * used to classify walkability of TERRAIN contacts. The raw 5 cm normal sees narrow terrace
   * faces a 0.84 m-wide capsule rides over; navigation samples slope at a similar scale.
   */
  private smoothTerrainNormal(p: ReadonlyV3, out: V3): V3 {
    const C = this.collision;
    return C.sampler.footprintNormal(C.upAt(p, this.sd), FOOTPRINT_SCALE, out);
  }

  /** Replace raw-steep terrain contact normals of the last move by their footprint-smoothed normal when that is walkable. */
  private refineMoveNormals(): void {
    if (!(this.move.layers & CollisionLayer.TERRAIN)) return;
    const up = this.up;
    const r = this.tuning.capsuleRadius;
    for (let i = 0; i < this.move.normalCount; i++) {
      const n = this.move.normals[i] as V3;
      if (dot(n, up) >= this.cosMaxSlope) continue;
      // Contact point estimate on the bottom sphere; only terrain contacts are refined.
      addScaled(this.sc, this.position, up, r);
      addScaled(this.sc, this.sc, n, -r);
      if (Math.abs(this.collision.terrainHeightAbove(this.sc)) > 0.06) continue;
      this.smoothTerrainNormal(this.sc, this.sn);
      if (dot(this.sn, up) >= this.cosMaxSlope) copy(n, this.sn);
    }
  }

  /** Effective normal of a probe hit: smoothed for terrain contacts, raw otherwise. */
  private probeNormal(shrink: number, out: V3): V3 {
    if (this.probe.layer !== CollisionLayer.TERRAIN) return copy(out, this.probe.normal);
    addScaled(this.sc, this.probe.position, this.probe.normal, -(this.tuning.capsuleRadius - shrink));
    return this.smoothTerrainNormal(this.sc, out);
  }

  // ------------------------------------------------------------------ validity / recovery

  isStateValid(): boolean {
    if (!isFiniteV3(this.position) || !isFiniteV3(this.velocity) || !this.frame.isValid()) return false;
    const C = this.collision;
    sub(this.tmp, this.position, C.center);
    const r = length(this.tmp);
    if (!(r > SPHERE_OFFSETS_EPS)) return false;
    // In flight the player is legitimately far from the tracked body (between worlds).
    if (this.mode === 'transfer' || this.mode === 'capture') return r < EXTERNAL_MAX_DISTANCE;
    if (r > C.sampler.maxRadius + this.tuning.recoveryMaxAltitude) return false;
    return C.terrainHeightAbove(this.position) > -this.tuning.recoveryMaxDepth;
  }

  /** Return safely to the last valid ground position (no penalty). */
  recover(reason: string): void {
    this.recoveries++;
    this.lastRecoveryReason = reason;
    this.external = null;
    copy(this.position, this.lastValidPosition);
    set(this.velocity, 0, 0, 0);
    this.collision.upAt(this.position, this.up);
    const pitch = Number.isFinite(this.frame.pitch) ? this.frame.pitch : 0;
    this.frame.reset(this.up, this.lastValidForward, pitch);
    this.dashLeft = 0;
    this.jumpBufferLeft = 0;
    this.stepOffset = 0;
    this.groundProbe(this.tuning.stepHeight + 0.5);
    this.mode = 'recovery';
    this.listener?.onRecovery?.(reason);
    this.computeView();
    this.snapInterpolation();
  }

  private recordValid(): void {
    copy(this.lastValidPosition, this.position);
    copy(this.lastValidUp, this.up);
    this.frame.forward(this.lastValidForward);
  }

  // ------------------------------------------------------------------ view

  private computeView(): void {
    addScaled(this.eye, this.position, this.up, this.tuning.cameraHeight - this.stepOffset);
    this.frame.cameraQuat(this.cameraQ);
  }

  // ------------------------------------------------------------------ queries

  get speed(): number {
    return length(this.velocity);
  }

  get tangentSpeed(): number {
    const vr = dot(this.velocity, this.up);
    return Math.sqrt(Math.max(0, dot(this.velocity, this.velocity) - vr * vr));
  }

  get radialSpeed(): number {
    return dot(this.velocity, this.up);
  }

  get sprinting(): boolean {
    return this.sprintingNow;
  }

  get dashing(): boolean {
    return this.dashLeft > 0;
  }

  get dashReady(): boolean {
    return this.dashCooldownLeft <= 0;
  }

  /** Signed height of the foot above the terrain directly below. */
  get heightAboveTerrain(): number {
    return this.collision.terrainHeightAbove(this.position);
  }

  snapshot(): PlayerSnapshot {
    const f = this.frame.forward(v3());
    const C = this.collision;
    const n = C.terrainNormalAt(this.position, v3());
    return {
      bodyId: this.body.id,
      position: [this.position.x, this.position.y, this.position.z],
      eye: [this.eye.x, this.eye.y, this.eye.z],
      up: [this.up.x, this.up.y, this.up.z],
      forward: [f.x, f.y, f.z],
      velocity: [this.velocity.x, this.velocity.y, this.velocity.z],
      speed: this.speed,
      tangentSpeed: this.tangentSpeed,
      radialSpeed: this.radialSpeed,
      grounded: this.grounded,
      motionMode: this.mode,
      yaw: this.yawTotal,
      pitch: this.frame.pitch,
      sprinting: this.sprintingNow,
      dashing: this.dashing,
      dashReady: this.dashReady,
      dashCooldown: this.dashCooldownLeft,
      heightAboveTerrain: this.heightAboveTerrain,
      groundSlopeDeg: (Math.acos(Math.max(-1, Math.min(1, dot(n, this.up)))) * 180) / Math.PI,
      jumps: this.jumps,
      dashes: this.dashes,
      landings: this.landings,
      steps: this.steps,
      recoveries: this.recoveries,
      ticks: this.ticks,
    };
  }
}

/** Layers the player collides with. */
export const PLAYER_COLLISION_MASK = SOLID_MASK;

/** Timer countdown that lands exactly on 0 (no float residue keeping a cooldown alive). */
function countDown(t: number, dt: number): number {
  const r = t - dt;
  return r > 1e-9 ? r : 0;
}

function clampUnit(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(-1, Math.min(1, v));
}

/** Move vector `v` toward `target` by at most `maxDelta` (in place). */
function moveToward(v: V3, target: ReadonlyV3, maxDelta: number): void {
  const dx = target.x - v.x;
  const dy = target.y - v.y;
  const dz = target.z - v.z;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d <= maxDelta || d < 1e-12) {
    set(v, target.x, target.y, target.z);
    return;
  }
  const k = maxDelta / d;
  set(v, v.x + dx * k, v.y + dy * k, v.z + dz * k);
}

/** Rotate unit tangent `dir` toward `target` about `up` by at most `maxAngle` radians. */
function steerToward(dir: V3, target: ReadonlyV3, up: ReadonlyV3, maxAngle: number, scratch: V3): void {
  const t = normalize(scratch, target);
  const c = Math.max(-1, Math.min(1, dot(dir, t)));
  const ang = Math.acos(c);
  if (ang < 1e-6) return;
  const s = Math.sign(dot(cross(scratch, dir, t), up)) || 1;
  const a = Math.min(ang, maxAngle) * s;
  // Rotate dir about up by a.
  const left = cross(scratch, up, dir);
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  set(dir, dir.x * ca + left.x * sa, dir.y * ca + left.y * sa, dir.z * ca + left.z * sa);
  normalize(dir, dir);
}
