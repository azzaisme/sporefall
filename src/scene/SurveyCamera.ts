/**
 * TEMPORARY SURVEY CAMERA — replaced by chunk 03 (radial player controller + RadialCamera).
 *
 * A free-fly camera that stays level with the planet's local radial up so the real generated
 * world can be inspected near the surface or from orbit: mouse looks (yaw about local up, pitch
 * clamped), WASD flies along the view/right axes, Space/Shift rise/fall along radial up. The
 * tangent heading is parallel-transported as up changes (no global-Y assumptions), and the
 * camera body is a 0.35 m sphere moved through `CollisionWorld.moveSphere`, so it slides over
 * terrain and props instead of passing through them. Speed scales with altitude for orbit views.
 */
import { Color, Entity, GAMMA_SRGB, TONEMAP_ACES, Vec3 } from 'playcanvas';
import { PLAYER } from '../config/player';
import type { InputSnapshot } from '../app/InputState';
import { addScaled, copy, cross, dot, length, normalize, set, sub, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { createMoveResult, SOLID_MASK, type CollisionWorld } from '../world/CollisionWorld';

/** Radians per pixel of mouse movement at sensitivity 1 (e2e asserts this constant). */
export const LOOK_RADIANS_PER_PIXEL = 0.0022;
const BASE_SPEED = 8.5;
const BODY_RADIUS = 0.35;
const MAX_ALTITUDE = 160;
const PITCH_LIMIT = (PLAYER.pitchClampDeg * Math.PI) / 180;

export interface SurveyLook {
  sensitivity: number;
  invertY: boolean;
}

export class SurveyCamera {
  readonly camera: Entity;
  /** Authoritative simulation state. */
  readonly position = v3();
  /** Unit tangent heading (perpendicular to up). */
  readonly heading = v3(0, 0, -1);
  readonly up = v3(0, 1, 0);
  /** Accumulated yaw (radians, for diagnostics/tests) and clamped pitch. */
  yaw = 0;
  pitch = -0.12;
  private readonly prevPosition = v3();
  private readonly prevView = v3();
  private readonly prevUp = v3();
  private readonly view = v3();
  private readonly move = createMoveResult();
  private readonly tmp = v3();
  private readonly tmp2 = v3();
  private readonly delta = v3();
  private readonly rPos = new Vec3();
  private readonly rTarget = new Vec3();
  private readonly rUp = new Vec3();

  constructor(root: Entity, private readonly world: CollisionWorld, clearColor: Color) {
    this.camera = new Entity('survey-camera');
    this.camera.addComponent('camera', {
      clearColor,
      fov: PLAYER.defaultFovDeg,
      nearClip: PLAYER.nearClip,
      farClip: PLAYER.farClip,
      toneMapping: TONEMAP_ACES,
      gammaCorrection: GAMMA_SRGB,
    });
    root.addChild(this.camera);
  }

  /** Place the camera (world position) facing a tangent `forward` with `pitch` radians. */
  place(position: ReadonlyV3, forward: ReadonlyV3, pitch: number): void {
    copy(this.position, position);
    this.world.upAt(this.position, this.up);
    this.setHeading(forward);
    this.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch));
    this.snapshot();
    this.render(1);
  }

  /** Aim the camera from its current position at a world point (used for framed QA shots). */
  lookAt(target: ReadonlyV3): void {
    sub(this.tmp, target, this.position);
    const along = dot(this.tmp, this.up);
    addScaled(this.tmp2, this.tmp, this.up, -along);
    const horiz = length(this.tmp2);
    if (horiz > 1e-6) this.setHeading(this.tmp2);
    this.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, Math.atan2(along, horiz)));
    this.snapshot();
    this.render(1);
  }

  private setHeading(forward: ReadonlyV3): void {
    const d = dot(forward, this.up);
    set(this.heading, forward.x - this.up.x * d, forward.y - this.up.y * d, forward.z - this.up.z * d);
    normalize(this.heading, this.heading, this.fallbackHeading());
  }

  private fallbackHeading(): V3 {
    // Any tangent (deterministic) if the projection degenerates.
    const ref = Math.abs(this.up.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0);
    return normalize(v3(), cross(v3(), ref, this.up));
  }

  setFov(fovDeg: number): void {
    if (this.camera.camera) this.camera.camera.fov = fovDeg;
  }

  private snapshot(): void {
    copy(this.prevPosition, this.position);
    this.viewDir(this.prevView);
    copy(this.prevUp, this.up);
  }

  private viewDir(out: V3): V3 {
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    return set(out, this.heading.x * cp + this.up.x * sp, this.heading.y * cp + this.up.y * sp, this.heading.z * cp + this.up.z * sp);
  }

  get altitude(): number {
    return this.world.terrainHeightAbove(this.position);
  }

  /** One fixed simulation step. */
  tick(dt: number, input: InputSnapshot, look: SurveyLook): void {
    this.snapshot();
    const k = LOOK_RADIANS_PER_PIXEL * look.sensitivity;
    const yawDelta = -input.lookX * k;
    this.yaw += yawDelta;
    this.pitch -= input.lookY * k * (look.invertY ? -1 : 1);
    this.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, this.pitch));
    // Yaw: rotate heading about local up.
    if (yawDelta !== 0) {
      const c = Math.cos(yawDelta);
      const s = Math.sin(yawDelta);
      cross(this.tmp, this.up, this.heading); // left
      set(this.heading, this.heading.x * c + this.tmp.x * s, this.heading.y * c + this.tmp.y * s, this.heading.z * c + this.tmp.z * s);
      normalize(this.heading, this.heading);
    }
    // Movement.
    this.viewDir(this.view);
    const right = cross(this.tmp, this.heading, this.up);
    normalize(right, right);
    const fwd = (input.down('moveForward') ? 1 : 0) - (input.down('moveBack') ? 1 : 0);
    const strafe = (input.down('moveRight') ? 1 : 0) - (input.down('moveLeft') ? 1 : 0);
    const rise = (input.down('jump') ? 1 : 0) - (input.down('sprint') ? 1 : 0);
    set(this.delta, 0, 0, 0);
    addScaled(this.delta, this.delta, this.view, fwd);
    addScaled(this.delta, this.delta, right, strafe);
    addScaled(this.delta, this.delta, this.up, rise);
    const len = length(this.delta);
    if (len > 0) {
      const alt = Math.max(0, this.altitude);
      const speed = BASE_SPEED * Math.min(5, Math.max(1, alt / 6));
      normalize(this.delta, this.delta);
      const step = speed * dt;
      this.delta.x *= step;
      this.delta.y *= step;
      this.delta.z *= step;
      this.world.moveSphere(this.position, this.delta, BODY_RADIUS, SOLID_MASK, this.move);
      copy(this.position, this.move.position);
      // Altitude ceiling.
      const r = length(sub(this.tmp2, this.position, this.world.center));
      const maxR = this.world.sampler.radius + MAX_ALTITUDE;
      if (r > maxR) addScaled(this.position, this.world.center, normalize(this.tmp2, this.tmp2), maxR);
    }
    // Parallel-transport the heading into the new tangent plane.
    this.world.upAt(this.position, this.tmp2);
    const d = dot(this.heading, this.tmp2);
    copy(this.up, this.tmp2);
    set(this.heading, this.heading.x - this.up.x * d, this.heading.y - this.up.y * d, this.heading.z - this.up.z * d);
    normalize(this.heading, this.heading, this.fallbackHeading());
  }

  /** Interpolated camera transform between the last two simulation states. */
  render(alpha: number): void {
    const p = this.position;
    const q = this.prevPosition;
    this.rPos.set(q.x + (p.x - q.x) * alpha, q.y + (p.y - q.y) * alpha, q.z + (p.z - q.z) * alpha);
    this.viewDir(this.view);
    const vx = this.prevView.x + (this.view.x - this.prevView.x) * alpha;
    const vy = this.prevView.y + (this.view.y - this.prevView.y) * alpha;
    const vz = this.prevView.z + (this.view.z - this.prevView.z) * alpha;
    this.rTarget.set(this.rPos.x + vx, this.rPos.y + vy, this.rPos.z + vz);
    this.rUp.set(this.prevUp.x + (this.up.x - this.prevUp.x) * alpha, this.prevUp.y + (this.up.y - this.prevUp.y) * alpha, this.prevUp.z + (this.up.z - this.prevUp.z) * alpha);
    this.camera.setPosition(this.rPos);
    // Up is the local radial up (not a fixed axis); view never aligns with it (pitch ≤ 85°).
    this.camera.lookAt(this.rTarget, this.rUp);
  }

  get worldPosition(): Vec3 {
    return this.rPos;
  }
}
