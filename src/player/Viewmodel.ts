/**
 * Viewmodel — the three first-person weapons and gloved hands (spec §12.3, §12.4), rendered by a
 * dedicated camera on a dedicated layer that contains ONLY the viewmodel (and its own two lights),
 * so it never clips into terrain/props and never renders the world. The geometry is purely
 * cosmetic and never takes part in gameplay raycasts (§14.5).
 *
 * Animation (render-time, real dt; frozen while the simulation is paused):
 *  - idle breathe, movement sway from look rate, stride bob from ground speed, landing dip —
 *    all disabled under reduced motion (a tiny static pose remains);
 *  - API for chunk 04: `kick()` recoil spring, `setReloadProgress()` magazine drop/insert + bolt
 *    pull pose, `setSwapProgress()` lower/raise, `setMining()` emitter extend/vibrate/glow,
 *    `flashMuzzle()`; mount points `muzzleMount` and `miningEmitterMount` (of the shown weapon).
 *  - Chunk 08: one rig per weapon (Rivet Carbine, Scatter Drill, Arc Driver), only the weapon in the
 *    hands is shown (`setWeapon`, switched at the bottom of the swap). Each rig has its own moving
 *    reload parts and choreography matching the REAL reload duration (phase fractions shared with
 *    the audio cues): carbine magazine + bolt; scatter drum slides out, two shells, drum home, pump
 *    rack, drill head spins on fire; arc capacitor cell ejects up/back and re-seats, prongs flare
 *    and coils glow with the charge.
 */
import { Color, Entity, MeshInstance, StandardMaterial, Vec3, type AppBase } from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import { createMesh } from '../art/MeshFactory';
import { buildWeaponRig, type VmMaterial, type VmPart } from '../art/ViewmodelModels';
import { WEAPON_ORDER, type WeaponId } from '../config/weapons';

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

/** Per-weapon recoil kick and camera shake (the Scatter Drill's is pronounced, §7.1). */
export const WEAPON_RECOIL: Readonly<Record<WeaponId, { kick: number; shake: number; pitch: number }>> = {
  rivetCarbine: { kick: 1, shake: 0.08, pitch: 1 },
  scatterDrill: { kick: 2.7, shake: 0.3, pitch: 1.9 },
  arcDriver: { kick: 1.35, shake: 0.12, pitch: 0.9 },
};

interface Rig {
  readonly id: WeaponId;
  /** Recoil node (child of root). */
  readonly weapon: Entity;
  readonly parts: Map<string, Entity>;
  readonly rest: Map<string, Vec3>;
  readonly muzzleMount: Entity;
  readonly emitterMount: Entity;
  readonly triangles: number;
}

export class Viewmodel {
  /** Root placed in viewmodel-camera space (swap/sway/bob offsets applied here). */
  readonly root: Entity;
  private readonly rigs = new Map<WeaponId, Rig>();
  private rig: Rig;
  reducedMotion = false;
  /** Visible only while the player view is active (QA framing hides it). */
  private shown = true;

  private readonly lensMat: StandardMaterial;
  private readonly muzzleMat: StandardMaterial;
  /** Arc Driver coil / cell glow (pulses with the charge, dims while the cell is out). */
  private readonly coilMat: StandardMaterial;
  private time = 0;
  private stride = 0;
  private strideWeight = 0;
  private readonly swayX = new Spring(10);
  private readonly swayY = new Spring(10);
  private readonly landing = new Spring(13);
  private readonly recoilZ = new Spring(22);
  private readonly recoilPitch = new Spring(18);
  /** Scatter drum index and drill spin; arc prong flare + coil flash. */
  private drillSpin = 0;
  private drillAngle = 0;
  private drumIndex = 0;
  private drumAngle = 0;
  private readonly prongFlare = new Spring(16);
  private coilFlash = 0;
  private reload: number | null = null;
  private swap = 1;
  private mining = 0;
  private miningTarget = 0;
  private muzzle = 0;
  private lastLens = -1;
  private lastMuzzle = -1;
  private lastCoil = -1;
  private readonly tmpPos = new Vec3();
  /** QA-only pose override (test hooks): replaces the rest pose; animation still layered on. */
  private poseOverride: ViewmodelPose | null = null;

  constructor(scope: ResourceScope, app: AppBase, parent: Entity, layerId: number) {
    const device = app.graphicsDevice;
    const mats: Record<VmMaterial, StandardMaterial> = {
      metal: vmMaterial('vm-metal', scope, { metalness: 0.08, gloss: 0.55 }),
      matte: vmMaterial('vm-matte', scope, { metalness: 0, gloss: 0.3 }),
      glow: vmMaterial('vm-glow', scope, { metalness: 0, gloss: 0.7, emissive: 1.6 }),
    };
    this.lensMat = vmMaterial('vm-lens', scope, { metalness: 0, gloss: 0.8, emissive: 0.6 });
    this.muzzleMat = vmMaterial('vm-muzzle', scope, { metalness: 0, gloss: 0.8, emissive: 0.0 });
    this.coilMat = vmMaterial('vm-arc-coil', scope, { metalness: 0, gloss: 0.7, emissive: 1.4 });

    const build = (part: VmPart, parentEntity: Entity, override?: StandardMaterial, glowOverride?: StandardMaterial): Entity => {
      const e = new Entity(`vm-${part.name}`);
      e.setLocalPosition(part.pivot[0], part.pivot[1], part.pivot[2]);
      const instances: MeshInstance[] = [];
      for (const k of ['metal', 'matte', 'glow'] as VmMaterial[]) {
        const g = part.mesh[k];
        if (g.triangleCount === 0) continue;
        const mi = new MeshInstance(createMesh(device, g.build(), scope), override ?? (k === 'glow' && glowOverride ? glowOverride : mats[k]));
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
    for (const id of WEAPON_ORDER) {
      const model = buildWeaponRig(id);
      const weapon = new Entity(`vm-weapon-${id}`);
      this.root.addChild(weapon);
      const parts = new Map<string, Entity>();
      const rest = new Map<string, Vec3>();
      for (const part of model.parts) {
        const parentEntity = part.parent ? (parts.get(part.parent) ?? weapon) : weapon;
        const override = part.name === 'lens' ? this.lensMat : part.name === 'muzzleGlow' ? this.muzzleMat : undefined;
        const glowOverride = id === 'arcDriver' && (part.name === 'coils' || part.name === 'cell') ? this.coilMat : undefined;
        const e = build(part, parentEntity, override, glowOverride);
        parts.set(part.name, e);
        rest.set(part.name, e.getLocalPosition().clone());
      }
      const muzzleMount = new Entity(`vm-muzzle-mount-${id}`);
      muzzleMount.setLocalPosition(model.muzzle[0], model.muzzle[1], model.muzzle[2]);
      weapon.addChild(muzzleMount);
      const emitter = parts.get('emitter')!;
      const ep = emitter.getLocalPosition();
      const emitterMount = new Entity(`vm-mining-mount-${id}`);
      emitterMount.setLocalPosition(model.emitterTip[0] - ep.x, model.emitterTip[1] - ep.y, model.emitterTip[2] - ep.z);
      emitter.addChild(emitterMount);
      weapon.enabled = id === WEAPON_ORDER[0];
      this.rigs.set(id, { id, weapon, parts, rest, muzzleMount, emitterMount, triangles: model.triangleCount });
    }
    this.rig = this.rigs.get(WEAPON_ORDER[0]!)!;
    this.applyPose();
  }

  // ---------------------------------------------------------------- API

  /** Mount points of the weapon currently in the hands. */
  get muzzleMount(): Entity {
    return this.rig.muzzleMount;
  }

  get miningEmitterMount(): Entity {
    return this.rig.emitterMount;
  }

  /** Muzzle mount of a specific weapon (muzzle flashes are parented per weapon). */
  mountFor(id: WeaponId): Entity {
    return this.rigs.get(id)!.muzzleMount;
  }

  get weaponId(): WeaponId {
    return this.rig.id;
  }

  /** Triangles of the weapon in the hands (diagnostics). */
  get triangleCount(): number {
    return this.rig.triangles;
  }

  /** Triangles per rig (tests: each weapon within the §12.3 viewmodel budget). */
  get rigTriangles(): Record<WeaponId, number> {
    const out = {} as Record<WeaponId, number>;
    for (const [id, r] of this.rigs) out[id] = r.triangles;
    return out;
  }

  /** Show the weapon in the hands (called every frame; switching happens while lowered). */
  setWeapon(id: WeaponId): void {
    if (id === this.rig.id) return;
    const next = this.rigs.get(id);
    if (!next) return;
    this.rig.weapon.enabled = false;
    next.weapon.enabled = true;
    this.rig = next;
    this.muzzle = 0;
    this.applyPose();
  }

  /** Fire recoil impulse (1 = a Rivet Carbine shot). Visual only; the crosshair stays centred. */
  kick(strength = 1, pitchScale = 1): void {
    const k = this.reducedMotion ? 0.5 : 1;
    this.recoilZ.v += 0.9 * strength * k;
    this.recoilPitch.v += 0.45 * strength * k * pitchScale;
    this.flashMuzzle(Math.min(1.5, 0.7 + strength * 0.3));
    if (this.rig.id === 'scatterDrill') {
      this.drillSpin = Math.min(3000, this.drillSpin + 2200);
      this.drumIndex += 60;
    } else if (this.rig.id === 'arcDriver') {
      this.prongFlare.v += 6;
      this.coilFlash = 1;
    }
  }

  /** Muzzle glow pulse (decays over ~0.1 s). */
  flashMuzzle(strength = 1): void {
    this.muzzle = Math.min(1.5, this.muzzle + strength);
  }

  /**
   * Reload pose: `progress` 0→1 over the actual reload duration, or null when not reloading.
   * The choreography of the weapon in the hands is keyed to the same fractions as its audio cues.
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
  get state(): { recoil: number; landing: number; sway: number; stride: number; reload: number | null; swap: number; mining: number; weapon: WeaponId } {
    return { recoil: this.recoilZ.x, landing: this.landing.x, sway: Math.hypot(this.swayX.x, this.swayY.x), stride: this.strideWeight, reload: this.reload, swap: this.swap, mining: this.mining, weapon: this.rig.id };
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
      this.prongFlare.step(dt);
      this.mining += (this.miningTarget - this.mining) * Math.min(1, dt * 10);
      this.muzzle = Math.max(0, this.muzzle - dt * 10);
      this.coilFlash = Math.max(0, this.coilFlash - dt * 6);
      this.drillAngle = (this.drillAngle + this.drillSpin * dt) % 360;
      this.drillSpin *= Math.exp(-dt * 3.2);
      this.drumAngle += (this.drumIndex - this.drumAngle) * Math.min(1, dt * 18);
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
    // Recoil on the weapon node (kick back + muzzle rise), plus the reload cant.
    const rig = this.rig;
    const cant = this.reloadCant();
    rig.weapon.setLocalPosition(0, this.recoilPitch.x * 0.004, this.recoilZ.x * 0.035);
    rig.weapon.setLocalEulerAngles(this.recoilPitch.x * 5 + cant[0], cant[1], cant[2]);
    if (rig.id === 'scatterDrill') this.applyScatter();
    else if (rig.id === 'arcDriver') this.applyArc();
    else this.applyCarbine();
    // Mining emitter: extends forward and vibrates.
    const em = rig.parts.get('emitter')!;
    const er = rig.rest.get('emitter')!;
    const vib = rm ? 0 : this.mining * 0.0008;
    em.setLocalPosition(er.x + Math.sin(t * 91) * vib, er.y + Math.cos(t * 77) * vib, er.z - this.mining * 0.018);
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

  /** Whole-weapon tilt during a reload so the moving parts face the player (pitch, yaw, roll °). */
  private reloadCant(): [number, number, number] {
    const p = this.reload;
    if (p === null) return [0, 0, 0];
    const k = smoothBand(p, 0, 0.12) * (1 - smoothBand(p, 0.86, 1));
    switch (this.rig.id) {
      case 'scatterDrill': return [6 * k, -10 * k, -18 * k];
      case 'arcDriver': return [-8 * k, 6 * k, 10 * k];
      default: return [0, 0, 0];
    }
  }

  private part(name: string): { e: Entity; rest: Vec3 } {
    return { e: this.rig.parts.get(name)!, rest: this.rig.rest.get(name)! };
  }

  /** Carbine reload (magazine out 0.08–0.38, in 0.5–0.78, bolt 0.82–1). */
  private applyCarbine(): void {
    const p = this.reload;
    const magazine = this.part('magazine');
    const bolt = this.part('bolt');
    const leftHand = this.part('leftHand');
    const mag = this.tmpPos.copy(magazine.rest);
    let left = 0;
    let boltK = 0;
    if (p !== null) {
      const out = smoothBand(p, 0.08, 0.38) * (1 - smoothBand(p, 0.5, 0.78));
      mag.y -= out * 0.16;
      mag.z += out * 0.03;
      left = smoothBand(p, 0.02, 0.2) * (1 - smoothBand(p, 0.8, 0.95));
      boltK = smoothBand(p, 0.82, 0.9) * (1 - smoothBand(p, 0.92, 1));
      magazine.e.setLocalEulerAngles(out * 25, 0, out * 10);
    } else magazine.e.setLocalEulerAngles(0, 0, 0);
    magazine.e.setLocalPosition(mag);
    // Left hand leaves the foregrip to fetch the magazine.
    leftHand.e.setLocalPosition(leftHand.rest.x + left * 0.02, leftHand.rest.y - left * 0.11, leftHand.rest.z + left * 0.12);
    bolt.e.setLocalPosition(bolt.rest.x, bolt.rest.y, bolt.rest.z + boltK * 0.04);
  }

  /**
   * Scatter Drill reload (cues: drum open 0.06, shells 0.3 / 0.55, drum home 0.84): the drum swings
   * out on its hinge 0.04–0.2, the left hand thumbs two shells in (the drum indexes 60° each),
   * swings it home 0.72–0.84, then racks the pump 0.86–1. Firing spins the drill head and indexes
   * the drum one chamber.
   */
  private applyScatter(): void {
    const p = this.reload;
    const drum = this.part('drum');
    const drill = this.part('drill');
    const pump = this.part('pump');
    const leftHand = this.part('leftHand');
    let open = 0, left = 0, rack = 0, spin = 0;
    if (p !== null) {
      open = smoothBand(p, 0.04, 0.2) * (1 - smoothBand(p, 0.72, 0.84));
      left = smoothBand(p, 0.14, 0.28) * (1 - smoothBand(p, 0.66, 0.8));
      spin = 60 * (smoothBand(p, 0.3, 0.38) + smoothBand(p, 0.55, 0.63));
      rack = smoothBand(p, 0.86, 0.92) * (1 - smoothBand(p, 0.93, 1));
    }
    drum.e.setLocalPosition(drum.rest.x - open * 0.012, drum.rest.y + open * 0.004, drum.rest.z);
    drum.e.setLocalEulerAngles(0, 0, open * 62 + spin + this.drumAngle);
    drill.e.setLocalEulerAngles(0, 0, this.drillAngle);
    pump.e.setLocalPosition(pump.rest.x, pump.rest.y, pump.rest.z + rack * 0.06);
    // Left hand: from the pump to the open drum (shell feed bob), back to the pump for the rack.
    const feed = left * (0.006 * Math.sin((p ?? 0) * Math.PI * 8));
    leftHand.e.setLocalPosition(leftHand.rest.x - left * 0.085, leftHand.rest.y + left * 0.03 + feed, leftHand.rest.z + left * 0.15 + rack * 0.06);
    leftHand.e.setLocalEulerAngles(0, left * 25, -left * 20);
  }

  /**
   * Arc Driver reload (cues: cell out 0.08, cell in 0.5, charge 0.78): the capacitor cell ejects
   * up and back 0.06–0.3 (left hand takes it), a charged one seats 0.42–0.56, then the prongs open
   * and the coils ramp up 0.7–0.9 before closing. Firing flares the prongs and flashes the coils.
   */
  private applyArc(): void {
    const p = this.reload;
    const cell = this.part('cell');
    const prongL = this.part('prongL');
    const prongR = this.part('prongR');
    const leftHand = this.part('leftHand');
    let out = 0, left = 0, charge = 0;
    if (p !== null) {
      out = smoothBand(p, 0.06, 0.3) * (1 - smoothBand(p, 0.42, 0.56));
      left = smoothBand(p, 0.04, 0.2) * (1 - smoothBand(p, 0.6, 0.76));
      charge = smoothBand(p, 0.7, 0.8) * (1 - smoothBand(p, 0.88, 1));
    }
    cell.e.setLocalPosition(cell.rest.x - out * 0.02, cell.rest.y + out * 0.075, cell.rest.z + out * 0.05);
    cell.e.setLocalEulerAngles(-out * 28, 0, out * 12);
    const flare = Math.max(-2, Math.min(18, this.prongFlare.x * 6 + charge * 14));
    prongL.e.setLocalEulerAngles(0, flare, 0);
    prongR.e.setLocalEulerAngles(0, -flare, 0);
    leftHand.e.setLocalPosition(leftHand.rest.x - left * 0.02, leftHand.rest.y + left * 0.12, leftHand.rest.z + left * 0.12);
    leftHand.e.setLocalEulerAngles(left * 30, 0, -left * 15);
    // Coil / cell glow: dim while the cell is out, ramps with the charge, flashes on fire.
    const rm = this.reducedMotion;
    const base = p !== null ? 0.25 + (1 - out) * 0.9 * (1 - smoothBand(p, 0.06, 0.2) * (1 - smoothBand(p, 0.5, 0.6))) : 1.4;
    const coil = base + charge * 3.2 + this.coilFlash * 2.4 + (rm ? 0 : 0.15 * Math.sin(this.time * 7));
    if (Math.abs(coil - this.lastCoil) > 0.04) {
      this.coilMat.emissiveIntensity = coil;
      this.coilMat.update();
      this.lastCoil = coil;
    }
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
