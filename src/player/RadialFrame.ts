/**
 * RadialFrame — the player's tangent heading on a spherical world (spec §4.3).
 *
 * The heading is a unit quaternion mapping the local frame (+X right, +Y up, −Z forward) to world
 * space. Its local +Y always equals the current radial up. When up changes, the heading is
 * parallel-transported by the shortest-arc rotation from the frame's current up to the new up
 * (antiparallel → π about the previous tangent right, deterministic), then re-orthonormalised from
 * its own transported forward, with the previous tangent forward as the fallback if that
 * projection ever degenerates. Yaw rotates about the local up; pitch is a separate scalar clamped
 * in local camera space (never folded into the heading), so looking straight up or down can never
 * corrupt the heading. Nothing here references a global axis.
 */
import { PLAYER } from '../config/player';
import { qAxisAngle, qCopy, qFromBasis, qFromTo, qIsFinite, qMul, qNormalize, qRotate, quat, type Q } from '../math/quat';
import { copy, cross, dot, isFiniteV3, normalize, set, v3, type ReadonlyV3, type V3 } from '../math/vec3';

const LOCAL_X: ReadonlyV3 = { x: 1, y: 0, z: 0 };
const LOCAL_Y: ReadonlyV3 = { x: 0, y: 1, z: 0 };
const LOCAL_FWD: ReadonlyV3 = { x: 0, y: 0, z: -1 };

export const PITCH_LIMIT_RAD = (PLAYER.pitchClampDeg * Math.PI) / 180;

export class RadialFrame {
  /** Heading quaternion (no pitch). */
  readonly q: Q = quat();
  /** Pitch in radians, clamped to ±pitchClampDeg. Positive looks up. */
  pitch = 0;
  /** Last transport rotation applied (identity if up did not change). */
  readonly lastTransport: Q = quat();
  /** Previous valid tangent forward (fallback for degenerate projections). */
  private readonly lastForward = v3(0, 0, -1);
  private readonly tUp = v3();
  private readonly tRight = v3();
  private readonly tFwd = v3();
  private readonly tBack = v3();
  private readonly tq = quat();

  constructor(up: ReadonlyV3 = LOCAL_Y, forward: ReadonlyV3 = LOCAL_FWD) {
    this.reset(up, forward);
  }

  /** Rebuild the heading from a unit `up` and any `forward` (projected onto the tangent plane). */
  reset(up: ReadonlyV3, forward: ReadonlyV3, pitch = 0): void {
    normalize(this.tUp, up);
    const d = dot(forward, this.tUp);
    set(this.tFwd, forward.x - this.tUp.x * d, forward.y - this.tUp.y * d, forward.z - this.tUp.z * d);
    if (!(Math.hypot(this.tFwd.x, this.tFwd.y, this.tFwd.z) > 1e-6)) anyTangent(this.tUp, this.tFwd);
    normalize(this.tFwd, this.tFwd);
    this.setBasis(this.tUp, this.tFwd);
    this.pitch = clampPitch(pitch);
    qCopy(this.lastTransport, { x: 0, y: 0, z: 0, w: 1 });
  }

  up(out: V3): V3 {
    return qRotate(out, this.q, LOCAL_Y);
  }

  right(out: V3): V3 {
    return qRotate(out, this.q, LOCAL_X);
  }

  forward(out: V3): V3 {
    return qRotate(out, this.q, LOCAL_FWD);
  }

  /** Unit view direction including pitch. */
  viewDir(out: V3): V3 {
    this.forward(this.tFwd);
    this.up(this.tUp);
    const c = Math.cos(this.pitch);
    const s = Math.sin(this.pitch);
    return set(out, this.tFwd.x * c + this.tUp.x * s, this.tFwd.y * c + this.tUp.y * s, this.tFwd.z * c + this.tUp.z * s);
  }

  /** Camera rotation = heading × pitch about local +X. */
  cameraQuat(out: Q): Q {
    qAxisAngle(this.tq, LOCAL_X, this.pitch);
    return qMul(out, this.q, this.tq);
  }

  /**
   * Parallel-transport the heading so its up becomes unit `newUp`. Returns the transport rotation
   * (also stored in `lastTransport`) so velocities can be carried along with the frame.
   */
  transportTo(newUp: ReadonlyV3): Q {
    const cur = this.up(this.tUp);
    const right = this.right(this.tRight);
    qFromTo(this.lastTransport, cur, newUp, right);
    qMul(this.q, this.lastTransport, this.q);
    qNormalize(this.q, this.q);
    // Re-orthonormalise with the exact new up (removes float drift).
    this.forward(this.tFwd);
    const d = dot(this.tFwd, newUp);
    set(this.tFwd, this.tFwd.x - newUp.x * d, this.tFwd.y - newUp.y * d, this.tFwd.z - newUp.z * d);
    if (!(Math.hypot(this.tFwd.x, this.tFwd.y, this.tFwd.z) > 1e-6)) {
      const k = dot(this.lastForward, newUp);
      set(this.tFwd, this.lastForward.x - newUp.x * k, this.lastForward.y - newUp.y * k, this.lastForward.z - newUp.z * k);
      if (!(Math.hypot(this.tFwd.x, this.tFwd.y, this.tFwd.z) > 1e-6)) anyTangent(newUp, this.tFwd);
    }
    normalize(this.tFwd, this.tFwd);
    this.setBasis(newUp, this.tFwd);
    return this.lastTransport;
  }

  /** Rotate the heading by `angle` radians about the local up (positive = turn left / CCW from above). */
  yaw(angle: number): void {
    if (angle === 0 || !Number.isFinite(angle)) return;
    this.up(this.tUp);
    qAxisAngle(this.tq, this.tUp, angle);
    qMul(this.q, this.tq, this.q);
    qNormalize(this.q, this.q);
    this.forward(this.lastForward);
  }

  addPitch(delta: number): void {
    if (!Number.isFinite(delta)) return;
    this.pitch = clampPitch(this.pitch + delta);
  }

  /** True if the heading is finite, unit length and its basis orthonormal. */
  isValid(): boolean {
    if (!qIsFinite(this.q) || !Number.isFinite(this.pitch)) return false;
    const l = Math.hypot(this.q.x, this.q.y, this.q.z, this.q.w);
    return Math.abs(l - 1) < 1e-6 && isFiniteV3(this.forward(this.tFwd));
  }

  private setBasis(up: ReadonlyV3, fwd: ReadonlyV3): void {
    cross(this.tRight, fwd, up);
    normalize(this.tRight, this.tRight);
    set(this.tBack, -fwd.x, -fwd.y, -fwd.z);
    qFromBasis(this.q, this.tRight, up, this.tBack);
    copy(this.lastForward, fwd);
  }
}

export function clampPitch(p: number): number {
  return Math.max(-PITCH_LIMIT_RAD, Math.min(PITCH_LIMIT_RAD, p));
}

/** Deterministic tangent for unit `up` (used only when no heading information exists). */
function anyTangent(up: ReadonlyV3, out: V3): V3 {
  if (Math.abs(up.y) < 0.9) set(out, -up.z, 0, up.x);
  else set(out, 0, up.z, -up.y);
  return normalize(out, out);
}
