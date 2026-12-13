/**
 * RadialCamera — first-person camera driven by the PlayerController's simulation states
 * (spec §4.3): eye position and camera rotation are interpolated between the last two fixed ticks
 * with the loop's render alpha (one tick of latency at most; nothing is smoothed beyond that, so
 * aiming never lags). The rotation comes from the radial frame, so the only "roll" is the world's
 * own curvature. Near clip 0.05 m, far 1200 m, FOV from settings.
 *
 * Presentation effects — all subtle, all off under reduced motion or their own settings toggle:
 *  - head bob (stride-driven, `headBob`), landing dip (`headBob`), shake API (`cameraShake`).
 * A dedicated viewmodel camera (child of this camera, its own layer, depth cleared) renders the
 * weapon so it never clips into the world; that layer contains nothing else.
 *
 * QA framing: `setOverride(pos, target)` detaches the view to a world pose for screenshots
 * (test builds only call it); the viewmodel is hidden while overridden.
 */
import { Color, Entity, GAMMA_SRGB, Layer, Quat, Vec3, type AppBase } from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import { CAMERA_FX, PLAYER } from '../config/player';
import { qFromBasis, qSlerp, quat, type Q } from '../math/quat';
import { cross, normalize, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { PlayerController } from './PlayerController';
import { TONE_MAPPING } from '../scene/RenderQuality';

export interface CameraFxSettings {
  reducedMotion: boolean;
  headBob: boolean;
  cameraShake: boolean;
  /** High-contrast colour mode (telegraph decals; the camera ignores it). */
  highContrast?: boolean;
}

export interface CameraState {
  x: number;
  y: number;
  z: number;
  fov: number;
  bob: number;
  dip: number;
  shake: number;
  shakes: number;
  overridden: boolean;
}

export class RadialCamera {
  readonly entity: Entity;
  readonly viewmodelCamera: Entity;
  readonly viewmodelLayer: Layer;
  /** Viewmodel-only lights (live on the viewmodel layer). */
  private readonly vmKey: Entity;
  private readonly vmFill: Entity;
  private fx: CameraFxSettings = { reducedMotion: false, headBob: true, cameraShake: true };
  // Effects state.
  private strideTime = 0;
  private bobWeight = 0;
  private dipTime = Number.POSITIVE_INFINITY;
  private dipDepth = 0;
  private trauma = 0;
  private shakeTime = 0;
  private bobOffset = 0;
  private dipOffset = 0;
  private shakeAngle = 0;
  private override: { pos: Vec3; target: Vec3; up: Vec3 } | null = null;
  // Scratch.
  private readonly q: Q = quat();
  private readonly pq = new Quat();
  private readonly shakeQ = new Quat();
  private readonly pos = new Vec3();
  private readonly up = v3();
  private readonly right = v3();

  constructor(app: AppBase, scope: ResourceScope, parent: Entity, clearColor: Color, sunDir: ReadonlyV3) {
    this.entity = scope.own(new Entity('player-camera'));
    this.entity.addComponent('camera', {
      clearColor,
      fov: PLAYER.defaultFovDeg,
      nearClip: PLAYER.nearClip,
      farClip: PLAYER.farClip,
      toneMapping: TONE_MAPPING,
      gammaCorrection: GAMMA_SRGB,
      priority: 0,
    });
    parent.addChild(this.entity);

    // Dedicated viewmodel layer + camera (depth cleared, colour kept, renders ONLY this layer).
    this.viewmodelLayer = new Layer({ name: 'Viewmodel' });
    const layers = app.scene.layers;
    layers.push(this.viewmodelLayer);
    scope.add(() => layers.remove(this.viewmodelLayer));
    this.viewmodelCamera = new Entity('viewmodel-camera');
    this.viewmodelCamera.addComponent('camera', {
      layers: [this.viewmodelLayer.id],
      clearColorBuffer: false,
      clearDepthBuffer: true,
      clearStencilBuffer: false,
      fov: CAMERA_FX.viewmodelFovDeg,
      nearClip: 0.01,
      farClip: 4,
      toneMapping: TONE_MAPPING,
      gammaCorrection: GAMMA_SRGB,
      priority: 1,
    });
    this.entity.addChild(this.viewmodelCamera);

    // Viewmodel lights (viewmodel layer only): a key along the world sun direction, so the weapon
    // shades consistently with the world as the player turns, plus a soft camera-relative fill
    // from the upper left so its silhouette never drops to black when facing away from the sun.
    this.vmKey = new Entity('vm-key');
    this.vmKey.addComponent('light', { type: 'directional', color: new Color(1, 0.9, 0.77), intensity: 2.6, castShadows: false, layers: [this.viewmodelLayer.id] });
    this.vmKey.setRotation(rotationWithUp(sunDir));
    parent.addChild(this.vmKey);
    this.vmFill = new Entity('vm-fill');
    this.vmFill.addComponent('light', { type: 'directional', color: new Color(0.78, 0.82, 0.92), intensity: 1.35, castShadows: false, layers: [this.viewmodelLayer.id] });
    // Shines down −Y of this entity: from above-left-behind the camera toward the weapon.
    this.vmFill.setLocalEulerAngles(35, 0, 40);
    this.entity.addChild(this.vmFill);
  }

  setFov(fovDeg: number): void {
    if (this.entity.camera) this.entity.camera.fov = fovDeg;
  }

  get fov(): number {
    return this.entity.camera?.fov ?? 0;
  }

  /** Shake requests accepted (tests: the camera-shake setting gates real shake sources). */
  shakesApplied = 0;

  setFx(fx: CameraFxSettings): void {
    this.fx = { ...fx };
    if (fx.reducedMotion || !fx.cameraShake) this.trauma = 0;
  }

  /** Camera shake request (0..1 intensity). Ignored under reduced motion / shake disabled. */
  addShake(intensity: number): void {
    if (this.fx.reducedMotion || !this.fx.cameraShake || !(intensity > 0)) return;
    this.trauma = Math.min(1, this.trauma + intensity);
    this.shakesApplied++;
  }

  /** Landing dip from impact speed (m/s). Ignored under reduced motion / head bob disabled. */
  landingImpulse(speed: number): void {
    if (this.fx.reducedMotion || !this.fx.headBob || !(speed > 2)) return;
    this.dipDepth = Math.min(CAMERA_FX.landingDipMax, speed * CAMERA_FX.landingDipPerSpeed);
    this.dipTime = 0;
  }

  setOverride(pos: Vec3 | null, target?: Vec3, up?: Vec3): void {
    this.override = pos && target ? { pos: pos.clone(), target: target.clone(), up: (up ?? Vec3.UP).clone() } : null;
  }

  get overridden(): boolean {
    return this.override !== null;
  }

  /**
   * Place the camera for this frame. `alpha` is the fixed-step interpolation factor; `dt` is real
   * frame time while simulating (0 while paused, which freezes all effects).
   */
  render(player: PlayerController, alpha: number, dt: number): void {
    const e = this.entity;
    if (this.override) {
      e.setPosition(this.override.pos);
      e.lookAt(this.override.target, this.override.up);
      return;
    }
    const a = Math.max(0, Math.min(1, alpha));
    const pe = player.prevEye;
    const ce = player.eye;
    this.pos.set(pe.x + (ce.x - pe.x) * a, pe.y + (ce.y - pe.y) * a, pe.z + (ce.z - pe.z) * a);
    qSlerp(this.q, player.prevCameraQ, player.cameraQ, a);
    this.updateEffects(player, Math.max(0, Math.min(dt, 0.1)));
    // Offsets along the radial up and the frame right (never along a global axis).
    player.frame.up(this.up);
    player.frame.right(this.right);
    const lateral = this.bobOffset * 0.55 * Math.sign(Math.sin(this.strideTime * Math.PI));
    const vertical = -Math.abs(this.bobOffset) + this.dipOffset;
    this.pos.x += this.up.x * vertical + this.right.x * lateral;
    this.pos.y += this.up.y * vertical + this.right.y * lateral;
    this.pos.z += this.up.z * vertical + this.right.z * lateral;
    e.setPosition(this.pos);
    this.pq.set(this.q.x, this.q.y, this.q.z, this.q.w);
    if (this.shakeAngle !== 0) {
      // Pitch/yaw jitter only (no roll).
      const t = this.shakeTime;
      this.shakeQ.setFromEulerAngles(Math.sin(t * 47.3) * this.shakeAngle * 57.3, Math.sin(t * 39.1 + 1.7) * this.shakeAngle * 57.3, 0);
      this.pq.mul(this.shakeQ);
    }
    e.setRotation(this.pq);
  }

  private updateEffects(player: PlayerController, dt: number): void {
    const fx = this.fx;
    const bobOn = !fx.reducedMotion && fx.headBob;
    const speed = player.grounded ? player.tangentSpeed : 0;
    const target = bobOn && player.grounded ? Math.min(1.3, speed / PLAYER.walkSpeed) : 0;
    this.bobWeight += (target - this.bobWeight) * Math.min(1, dt * 7);
    if (dt > 0 && player.grounded) this.strideTime += (speed * dt) / (CAMERA_FX.strideLength * 0.5);
    this.bobOffset = bobOn ? Math.sin(this.strideTime * Math.PI) * CAMERA_FX.bobVertical * this.bobWeight : 0;
    // Landing dip: fast drop, eased return (t/τ · e^(1−t/τ)), τ = 0.09 s.
    if (bobOn && Number.isFinite(this.dipTime)) {
      this.dipTime += dt;
      const k = this.dipTime / 0.09;
      this.dipOffset = -this.dipDepth * k * Math.exp(1 - k);
      if (this.dipTime > 0.8) {
        this.dipTime = Number.POSITIVE_INFINITY;
        this.dipOffset = 0;
      }
    } else this.dipOffset = 0;
    // Shake (trauma², decays ~1.8/s).
    if (!fx.reducedMotion && fx.cameraShake && this.trauma > 0) {
      this.shakeTime += dt;
      this.trauma = Math.max(0, this.trauma - dt * 1.8);
      this.shakeAngle = CAMERA_FX.shakeMaxAngle * this.trauma * this.trauma;
    } else this.shakeAngle = 0;
  }

  /** World position of the camera this frame. */
  get worldPosition(): Vec3 {
    return this.entity.getPosition();
  }

  /** View direction (world, unit) this frame. */
  viewDir(out: V3): V3 {
    const f = this.entity.forward;
    return normalize(out, v3(f.x, f.y, f.z));
  }

  get state(): CameraState {
    const p = this.entity.getPosition();
    return { x: p.x, y: p.y, z: p.z, fov: this.fov, bob: this.bobOffset, dip: this.dipOffset, shake: this.shakeAngle, shakes: this.shakesApplied, overridden: this.override !== null };
  }
}

/** Rotation whose +Y axis points along unit `dir` (directional lights shine down −Y). */
function rotationWithUp(dir: ReadonlyV3): Quat {
  const y = normalize(v3(), dir);
  const ref: V3 = Math.abs(y.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0);
  const x = normalize(v3(), cross(v3(), ref, y));
  const z = cross(v3(), x, y);
  const q = qFromBasis(quat(), x, y, z);
  return new Quat(q.x, q.y, q.z, q.w);
}
