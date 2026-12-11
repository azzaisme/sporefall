/**
 * Viewmodel — the first-person Rivet Carbine and gloved hands (spec §12.3, §12.4), rendered by a
 * dedicated camera on a dedicated layer that contains ONLY the viewmodel (and its own two lights),
 * so it never clips into terrain/props and never renders the world. The geometry is purely
 * cosmetic and never takes part in gameplay raycasts (§14.5).
 *
 * Animation (render-time, real dt; frozen while the simulation is paused):
 *  - idle breathe, movement sway from look rate, stride bob from ground speed, landing dip —
 *    all disabled under reduced motion (a tiny static pose remains);
 *  - API for chunk 04: `kick()` recoil spring, `setReloadProgress()` magazine drop/insert + bolt
 *    pull pose, `setSwapProgress()` lower/raise, `setMining()` emitter extend/vibrate/glow,
 *    `flashMuzzle()`; mount points `muzzleMount` and `miningEmitterMount`.
 */
import { Color, Entity, MeshInstance, StandardMaterial, Vec3, type AppBase } from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import { createMesh } from '../art/MeshFactory';
import { buildRivetCarbine, type VmMaterial, type VmPart } from '../art/ViewmodelModels';

/**
 * Rest pose of the weapon root in viewmodel-camera space (chunk 04 re-pose): lower-right corner,
 * pushed back so perspective no longer stands the long receiver up vertically, barrel yawed a
 * couple of degrees in and pitched slightly up so it points toward the crosshair. Covers roughly
 * the lower-right quarter at 16:9 and never the aim point.
 */
const REST_POS = new Vec3(0.265, -0.188, -0.48);
const REST_EULER = new Vec3(1.5, 2, -5);
/** Uniform scale of the viewmodel in its camera space. */
const REST_SCALE = 0.55;

/** A rest pose in viewmodel-camera space (metres, degrees). */
export interface ViewmodelPose {
  x: number;
  y: number;
  z: number;
  pitch: number;
  yaw: number;
  roll: number;
  scale: number;
}

export interface ViewmodelMotionInput {
  /** Real seconds since the last rendered frame (0 when paused). */
  dt: number;
  /** Ground-tangent speed (m/s) and whether grounded. */
  speed: number;
  grounded: boolean;
  /** Look rates (rad/s) for sway. Positive yaw = turning left, positive pitch = looking up. */
  yawRate: number;
  pitchRate: number;
  /** Radial speed (m/s): rising/falling tilt. */
  radialSpeed: number;
}

/** Critically damped spring toward 0. */
class Spring {
  x = 0;
  v = 0;
  constructor(public omega: number) {}
  step(dt: number, target = 0): number {
    // Semi-implicit, sub-stepped for stability at low frame rates.
    let left = dt;
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 120);
      const a = -this.omega * this.omega * (this.x - target) - 2 * this.omega * this.v;
      this.v += a * h;
      this.x += this.v * h;
      left -= h;
    }
    return this.x;
  }
}

function vmMaterial(name: string, scope: ResourceScope, o: { metalness: number; gloss: number; emissive?: number }): StandardMaterial {
  const m = new StandardMaterial();
  m.name = name;
  m.diffuse = new Color(1, 1, 1);
  m.diffuseVertexColor = true;
  m.vertexColorGamma = true;
  m.useMetalness = true;
  m.metalness = o.metalness;
  m.gloss = o.gloss;
  if (o.emissive !== undefined) {
    m.emissive = new Color(1, 1, 1);
    m.emissiveVertexColor = true;
    m.emissiveVertexColorChannel = 'rgb';
    m.emissiveIntensity = o.emissive;
  }
  m.update();
  scope.own(m);
  return m;
}

export class Viewmodel {
  /** Root placed in viewmodel-camera space (swap/sway/bob offsets applied here). */
  readonly root: Entity;
  /** Weapon node (recoil applied here). */
  readonly weapon: Entity;
  readonly magazine: Entity;
  readonly bolt: Entity;
  readonly emitter: Entity;
  readonly leftHand: Entity;
  readonly rightHand: Entity;
  /** Mount points (chunk 04 attaches muzzle flash / tracer origin and the mining beam here). */
  readonly muzzleMount: Entity;
  readonly miningEmitterMount: Entity;
  readonly triangleCount: number;

  reducedMotion = false;
  /** Visible only while the player view is active (QA framing hides it). */
  private shown = true;

  private readonly lensMat: StandardMaterial;
  private readonly muzzleMat: StandardMaterial;
  private readonly magazineRest: Vec3;
  private readonly boltRest: Vec3;
  private readonly emitterRest: Vec3;
  private readonly leftRest: Vec3;
  private time = 0;
  private stride = 0;
  private strideWeight = 0;
  private readonly swayX = new Spring(10);
  private readonly swayY = new Spring(10);
  private readonly landing = new Spring(13);
  private readonly recoilZ = new Spring(22);
  private readonly recoilPitch = new Spring(18);
  private reload: number | null = null;
  private swap = 1;
  private mining = 0;
  private miningTarget = 0;
  private muzzle = 0;
  private lastLens = -1;
  private lastMuzzle = -1;
  private readonly tmpPos = new Vec3();
  /** QA-only pose override (test hooks): replaces the rest pose; animation still layered on. */
  private poseOverride: ViewmodelPose | null = null;

  constructor(scope: ResourceScope, app: AppBase, parent: Entity, layerId: number) {
    const device = app.graphicsDevice;
    const model = buildRivetCarbine();
    this.triangleCount = model.triangleCount;
    const mats: Record<VmMaterial, StandardMaterial> = {
      metal: vmMaterial('vm-metal', scope, { metalness: 0.08, gloss: 0.55 }),
      matte: vmMaterial('vm-matte', scope, { metalness: 0, gloss: 0.3 }),
      glow: vmMaterial('vm-glow', scope, { metalness: 0, gloss: 0.7, emissive: 1.6 }),
    };
    this.lensMat = vmMaterial('vm-lens', scope, { metalness: 0, gloss: 0.8, emissive: 0.6 });
    this.muzzleMat = vmMaterial('vm-muzzle', scope, { metalness: 0, gloss: 0.8, emissive: 0.0 });

    const build = (part: VmPart, parentEntity: Entity, override?: StandardMaterial): Entity => {
      const e = new Entity(`vm-${part.name}`);
      e.setLocalPosition(part.pivot[0], part.pivot[1], part.pivot[2]);
      const instances: MeshInstance[] = [];
      for (const k of ['metal', 'matte', 'glow'] as VmMaterial[]) {
        const g = part.mesh[k];
        if (g.triangleCount === 0) continue;
        const mi = new MeshInstance(createMesh(device, g.build(), scope), override ?? mats[k]);
        mi.castShadow = false;
        instances.push(mi);
      }
      if (instances.length > 0) e.addComponent('render', { meshInstances: instances, layers: [layerId], castShadows: false, receiveShadows: false });
      parentEntity.addChild(e);
      return e;
    };

    this.root = scope.own(new Entity('viewmodel'));
    this.root.setLocalScale(REST_SCALE, REST_SCALE, REST_SCALE);
    parent.addChild(this.root);
    this.weapon = new Entity('vm-weapon');
    this.root.addChild(this.weapon);
    build(model.body, this.weapon);
    this.magazine = build(model.magazine, this.weapon);
    this.bolt = build(model.bolt, this.weapon);
    this.emitter = build(model.emitter, this.weapon);
    build(model.lens, this.emitter, this.lensMat).setLocalPosition(0, 0, 0);
    build(model.muzzleGlow, this.weapon, this.muzzleMat);
    this.rightHand = build(model.rightHand, this.weapon);
    this.leftHand = build(model.leftHand, this.weapon);
    this.muzzleMount = new Entity('vm-muzzle-mount');
    this.muzzleMount.setLocalPosition(model.muzzle[0], model.muzzle[1], model.muzzle[2]);
    this.weapon.addChild(this.muzzleMount);
    this.miningEmitterMount = new Entity('vm-mining-mount');
    const tip = model.emitterTip;
    this.miningEmitterMount.setLocalPosition(tip[0] - model.emitter.pivot[0], tip[1] - model.emitter.pivot[1], tip[2] - model.emitter.pivot[2]);
    this.emitter.addChild(this.miningEmitterMount);
    this.magazineRest = this.magazine.getLocalPosition().clone();
    this.boltRest = this.bolt.getLocalPosition().clone();
    this.emitterRest = this.emitter.getLocalPosition().clone();
    this.leftRest = this.leftHand.getLocalPosition().clone();
    this.applyPose();
  }

  // ---------------------------------------------------------------- API (chunk 04 drives these)

  /** Fire recoil impulse (1 = a Rivet Carbine shot). Visual only; the crosshair stays centred. */
  kick(strength = 1): void {
    const k = this.reducedMotion ? 0.5 : 1;
    this.recoilZ.v += 0.9 * strength * k;
    this.recoilPitch.v += 0.45 * strength * k;
    this.flashMuzzle(strength);
  }

  /** Muzzle glow pulse (decays over ~0.1 s). */
  flashMuzzle(strength = 1): void {
    this.muzzle = Math.min(1.5, this.muzzle + strength);
  }

  /**
   * Reload pose: `progress` 0→1 over the actual reload duration (magazine drops out, a new one is
   * inserted, the bolt is pulled), or null when not reloading.
   */
  setReloadProgress(progress: number | null): void {
    this.reload = progress === null || !Number.isFinite(progress) ? null : Math.max(0, Math.min(1, progress));
  }

  /** Weapon swap: 0 = fully lowered out of view, 1 = raised (ready). */
  setSwapProgress(progress: number): void {
    if (Number.isFinite(progress)) this.swap = Math.max(0, Math.min(1, progress));
  }

  /** Mining beam state: the emitter extends, vibrates and its lens glows. */
  setMining(active: boolean, intensity = 1): void {
    this.miningTarget = active ? Math.max(0, Math.min(1, intensity)) : 0;
  }

  /** Landing response (impact speed m/s). */
  landingImpulse(speed: number): void {
    if (this.reducedMotion || !(speed > 0)) return;
    this.landing.v -= Math.min(0.9, speed * 0.075);
  }

  /** QA (test hooks only): override the rest pose to inspect the model; null restores it. */
  setPoseOverride(pose: ViewmodelPose | null): void {
    this.poseOverride = pose ? { ...pose } : null;
    const sc = pose ? pose.scale : REST_SCALE;
    this.root.setLocalScale(sc, sc, sc);
    this.applyPose();
  }

  setVisible(visible: boolean): void {
    this.shown = visible;
    this.root.enabled = visible;
  }

  get visible(): boolean {
    return this.shown;
  }

  /** Read-only animation state (tests / diagnostics). */
  get state(): { recoil: number; landing: number; sway: number; stride: number; reload: number | null; swap: number; mining: number } {
    return { recoil: this.recoilZ.x, landing: this.landing.x, sway: Math.hypot(this.swayX.x, this.swayY.x), stride: this.strideWeight, reload: this.reload, swap: this.swap, mining: this.mining };
  }

  // ---------------------------------------------------------------- per-frame

  update(m: ViewmodelMotionInput, walkSpeed: number): void {
    const dt = Math.min(Math.max(m.dt, 0), 0.1);
    if (dt > 0) {
      this.time += dt;
      const rm = this.reducedMotion;
      // Sway: weapon lags behind look rotation (clamped).
      const sx = rm ? 0 : clamp(m.yawRate * 0.0035, -0.018, 0.018);
      const sy = rm ? 0 : clamp(-m.pitchRate * 0.003, -0.014, 0.014) + (rm ? 0 : clamp(-m.radialSpeed * 0.0012, -0.008, 0.008));
      this.swayX.step(dt, sx);
      this.swayY.step(dt, sy);
      // Stride bob.
      const target = !rm && m.grounded ? Math.min(1.4, m.speed / walkSpeed) : 0;
      this.strideWeight += (target - this.strideWeight) * Math.min(1, dt * 8);
      if (m.grounded) this.stride += (m.speed * dt * Math.PI * 2) / 3.2;
      this.landing.step(dt);
      this.recoilZ.step(dt);
      this.recoilPitch.step(dt);
      this.mining += (this.miningTarget - this.mining) * Math.min(1, dt * 10);
      this.muzzle = Math.max(0, this.muzzle - dt * 10);
    }
    this.applyPose();
  }

  private applyPose(): void {
    const rm = this.reducedMotion;
    const t = this.time;
    const breathe = rm ? 0 : Math.sin(t * 1.35);
    const w = this.strideWeight;
    const bobX = Math.sin(this.stride) * 0.0065 * w;
    const bobY = -Math.abs(Math.cos(this.stride)) * 0.0055 * w + 0.0028 * w;
    const lower = 1 - easeInOut(this.swap);
    const o = this.poseOverride;
    const px = o ? o.x : REST_POS.x;
    const py = o ? o.y : REST_POS.y;
    const pz = o ? o.z : REST_POS.z;
    // Root: rest + sway + bob + breathe + landing + swap lowering.
    this.root.setLocalPosition(
      px + this.swayX.x + bobX,
      py + this.swayY.x + bobY + breathe * 0.0012 + this.landing.x * 0.05 - lower * 0.22,
      pz + Math.abs(this.landing.x) * 0.01,
    );
    this.root.setLocalEulerAngles(
      (o ? o.pitch : REST_EULER.x) + breathe * 0.25 - this.swayY.x * 60 + this.landing.x * 4 - lower * 35,
      (o ? o.yaw : REST_EULER.y) + this.swayX.x * 90,
      (o ? o.roll : REST_EULER.z) + bobX * 40 * (rm ? 0 : 1) - lower * 8,
    );
    // Recoil on the weapon node (kick back + muzzle rise).
    this.weapon.setLocalPosition(0, this.recoilPitch.x * 0.004, this.recoilZ.x * 0.035);
    this.weapon.setLocalEulerAngles(this.recoilPitch.x * 5, 0, 0);
    this.applyReload();
    // Mining emitter: extends forward and vibrates.
    const vib = rm ? 0 : this.mining * 0.0008;
    this.emitter.setLocalPosition(
      this.emitterRest.x + Math.sin(t * 91) * vib,
      this.emitterRest.y + Math.cos(t * 77) * vib,
      this.emitterRest.z - this.mining * 0.018,
    );
    const lens = 0.6 + this.mining * 3.2 + (rm ? 0 : this.mining * 0.4 * Math.sin(t * 30));
    if (Math.abs(lens - this.lastLens) > 0.03) {
      this.lensMat.emissiveIntensity = lens;
      this.lensMat.update();
      this.lastLens = lens;
    }
    const mz = this.muzzle * 6;
    if (Math.abs(mz - this.lastMuzzle) > 0.05) {
      this.muzzleMat.emissiveIntensity = mz;
      this.muzzleMat.update();
      this.lastMuzzle = mz;
    }
  }

  /** Reload choreography from progress p (magazine out 0.08–0.38, in 0.5–0.78, bolt 0.82–1). */
  private applyReload(): void {
    const p = this.reload;
    const mag = this.tmpPos.copy(this.magazineRest);
    let left = 0;
    let bolt = 0;
    if (p !== null) {
      const out = smoothBand(p, 0.08, 0.38) * (1 - smoothBand(p, 0.5, 0.78));
      mag.y -= out * 0.16;
      mag.z += out * 0.03;
      left = smoothBand(p, 0.02, 0.2) * (1 - smoothBand(p, 0.8, 0.95));
      bolt = smoothBand(p, 0.82, 0.9) * (1 - smoothBand(p, 0.92, 1));
      this.magazine.setLocalEulerAngles(out * 25, 0, out * 10);
    } else this.magazine.setLocalEulerAngles(0, 0, 0);
    this.magazine.setLocalPosition(mag);
    // Left hand leaves the foregrip to fetch the magazine.
    this.leftHand.setLocalPosition(this.leftRest.x + left * 0.02, this.leftRest.y - left * 0.11, this.leftRest.z + left * 0.12);
    this.bolt.setLocalPosition(this.boltRest.x, this.boltRest.y, this.boltRest.z + bolt * 0.04);
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function easeInOut(t: number): number {
  return t * t * (3 - 2 * t);
}

/** 0 before a, 1 after b, smooth in between. */
function smoothBand(t: number, a: number, b: number): number {
  return easeInOut(clamp((t - a) / (b - a), 0, 1));
}
