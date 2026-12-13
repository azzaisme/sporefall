/**
 * EnemyView — renders and animates the wildlife (spec §8.1, §12.4), render-only.
 *
 * Each species model (`EnemyModels`) is uploaded once as a rigidly SKINNED mesh (PlayCanvas
 * `Skin` / `SkinInstance`, bone palette on the GPU): every creature is one draw call whatever
 * its number of articulated parts. Views are pooled per species and bound to live `Enemy` records
 * each frame; nothing here changes simulation state.
 *
 * Procedural animation from the simulation state (interpolated between ticks):
 *  - ground-aligned leg cycles: tripod / diagonal gait driven by distance walked (and turning),
 *    analytic two-bone IK to foot targets lifted/lowered onto the real terrain height;
 *  - body bob and terrain tilt, head look, mandible / spitter / sac motion;
 *  - anticipation crouch + glow flare on telegraph, lunge/bite or spit pose on the strike,
 *    follow-through on recovery, flinch + hit flash (< 80 ms) on damage, stagger jolt;
 *  - spawn: burrow emergence from below with scrabbling legs (≥ 1 s, matches the sim);
 *  - death: legs curl, body collapses and shrinks while dissolving into spores (0.85–0.95 s).
 */
import {
  BoundingBox, Color, Entity, GraphNode, Mat4, MeshInstance, SEMANTIC_BLENDINDICES, SEMANTIC_BLENDWEIGHT, Skin, SkinInstance,
  SHADERLANGUAGE_GLSL,
  SHADERLANGUAGE_WGSL,
  StandardMaterial, TYPE_UINT8, Vec3, type AppBase, type Mesh,
} from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import { enemyModel, HOT_MAX, HOT_MIN, type EnemyModelDef, type LegDef } from '../art/EnemyModels';
import { createMesh } from '../art/MeshFactory';
import type { Enemy } from '../combat/Enemy';
import type { EnemyId } from '../config/enemies';
import { qAxisAngle, qFromBasis, qFromTo, qMul, qNormalize, qRotate, quat, qSet, type Q } from '../math/quat';
import { Rng } from '../math/seededRandom';
import { addScaled, cross, dot, lerp, normalize, set, sub, v3, type V3 } from '../math/vec3';
import type { CollisionWorld } from '../world/CollisionWorld';
import type { FxBatch } from './FxBatch';
import { setPlanetUniform } from '../art/ShaderDetail';
import { applySurface } from '../art/Surfaces';

interface SpeciesAsset {
  readonly def: EnemyModelDef;
  readonly mesh: Mesh;
  readonly skin: Skin;
}

interface View {
  readonly species: EnemyId;
  readonly entity: Entity;
  readonly bones: GraphNode[];
  readonly material: StandardMaterial;
  readonly asset: SpeciesAsset;
  enemyId: string | null;
  /** Smoothed visual facing (world). */
  readonly face: V3;
  readonly bodyUp: V3;
  flinch: number;
  readonly flinchDir: V3;
  lastHitSeen: number;
  emitAcc: number;
}

const DOWN = { x: 0, y: -1, z: 0 };
/**
 * Chunk 16c: species glow × vertex alpha as before, except for vertices whose alpha sits in the
 * HOT band (`EnemyModels.HOT_ALPHA`): those emit their own vertex colour (orange-yellow spots,
 * glowing maws) so every species carries the hot spots while keeping its signature glow colour.
 */
const HOT_EMISSIVE_GLSL = `
uniform vec3 material_emissive;
uniform float material_emissiveIntensity;
void getEmission() {
    float a = saturate(vVertexColor.a);
    float hotMask = step(${HOT_MIN.toFixed(3)}, a) * step(a, ${HOT_MAX.toFixed(3)});
    dEmission = mix(material_emissive * a, vVertexColor.rgb * 0.85, hotMask) * material_emissiveIntensity;
}
`;
const HOT_EMISSIVE_WGSL = `
uniform material_emissive: vec3f;
uniform material_emissiveIntensity: f32;
fn getEmission() {
    let a = saturate(vVertexColor.a);
    let hotMask = step(${HOT_MIN.toFixed(3)}, a) * step(a, ${HOT_MAX.toFixed(3)});
    dEmission = mix(uniform.material_emissive * a, vVertexColor.rgb * 0.85, hotMask) * uniform.material_emissiveIntensity;
}
`;
function hotSpotEmission(m: StandardMaterial): void {
  m.getShaderChunks(SHADERLANGUAGE_GLSL).set('emissivePS', HOT_EMISSIVE_GLSL);
  m.getShaderChunks(SHADERLANGUAGE_WGSL).set('emissivePS', HOT_EMISSIVE_WGSL);
}

const BASE_GLOW: Readonly<Record<EnemyId, number>> = { skitter: 1.4, sporeling: 1.25, leaper: 1.5, bulwark: 1.2, nodekeeper: 1.6 };
const boneIndexCache = new WeakMap<EnemyModelDef, Map<string, number>>();
/** Bone index by name (cached per model). */
function bi(def: EnemyModelDef, name: string): number {
  let m = boneIndexCache.get(def);
  if (!m) {
    m = new Map(def.bones.map((b, i) => [b.name, i]));
    boneIndexCache.set(def, m);
  }
  return m.get(name) ?? 0;
}

export class EnemyView {
  private readonly assets = new Map<EnemyId, SpeciesAsset>();
  private readonly pool: View[] = [];
  private readonly byEnemy = new Map<string, View>();
  private readonly root: Entity;
  reducedMotion = false;
  /**
   * High-contrast setting (chunk 16c): creatures render brighter (diffuse lift) with stronger
   * organ / hot-spot glow, so they separate from magenta mushrooms and the purple ground.
   */
  highContrast = false;
  /** Diagnostics. */
  visibleCount = 0;
  // scratch
  private readonly pos = v3();
  private readonly up = v3();
  private readonly fwd = v3();
  private readonly left = v3();
  private readonly tmp = v3();
  private readonly tmp2 = v3();
  private readonly q = quat();
  private readonly q2 = quat();
  private readonly q3 = quat();
  private readonly qInv = quat();
  // Leg IK scratch (solveLeg).
  private readonly ikHip = v3();
  private readonly ikKneeRest = v3();
  private readonly ikFootRest = v3();
  private readonly ikH = v3();
  private readonly ikK0 = v3();
  private readonly ikF0 = v3();
  private readonly ikA = v3();
  private readonly ikB = v3();
  private readonly ikC = v3();
  private readonly ikDir = v3();
  private readonly ikBend = v3();
  private readonly ikK = v3();
  private readonly ikTc = v3();
  private readonly ikSide = v3(0, 1, 0);
  private readonly ikQ1 = quat();
  private readonly ikQd = quat();
  private readonly ikQabs = quat();
  private readonly ikQinv = quat();
  private readonly ikQ2 = quat();
  private readonly pcVec = new Vec3();
  private readonly rng = new Rng(0xe11e);
  private readonly rnd = (): number => this.rng.next();

  constructor(private readonly app: AppBase, private readonly scope: ResourceScope, parent: Entity, private collision: CollisionWorld) {
    this.root = new Entity('enemy-views');
    parent.addChild(this.root);
  }

  /** Active world switched: foot IK / ground checks use the new world's terrain. */
  setCollision(collision: CollisionWorld): void {
    this.collision = collision;
  }

  private asset(species: EnemyId): SpeciesAsset {
    let a = this.assets.get(species);
    if (a) return a;
    const def = enemyModel(species);
    const device = this.app.graphicsDevice;
    const mesh = createMesh(device, def.mesh, this.scope);
    const n = def.boneIndices.length;
    const idx = new Uint8Array(n * 4);
    const w = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      idx[i * 4] = def.boneIndices[i]!;
      w[i * 4] = 1;
    }
    mesh.setVertexStream(SEMANTIC_BLENDINDICES, idx, 4, n, TYPE_UINT8, false);
    mesh.setVertexStream(SEMANTIC_BLENDWEIGHT, w, 4, n);
    mesh.update();
    const ibp = def.bones.map((b) => new Mat4().setTranslate(-b.pivot[0], -b.pivot[1], -b.pivot[2]));
    const skin = new Skin(device, ibp, def.bones.map((b) => b.name));
    mesh.skin = skin;
    a = { def, mesh, skin };
    this.assets.set(species, a);
    return a;
  }

  private acquire(species: EnemyId): View {
    const free = this.pool.find((v) => v.enemyId === null && v.species === species);
    if (free) return free;
    const asset = this.asset(species);
    const def = asset.def;
    const entity = new Entity(`enemy-${species}-${this.pool.length}`);
    const bones: GraphNode[] = [];
    for (const b of def.bones) {
      const node = new GraphNode(b.name);
      const parent = b.parent >= 0 ? def.bones[b.parent]! : null;
      node.setLocalPosition(b.pivot[0] - (parent ? parent.pivot[0] : 0), b.pivot[1] - (parent ? parent.pivot[1] : 0), b.pivot[2] - (parent ? parent.pivot[2] : 0));
      (b.parent >= 0 ? bones[b.parent]! : entity).addChild(node);
      bones.push(node);
    }
    const material = new StandardMaterial();
    material.name = `enemy-${species}`;
    material.diffuse = new Color(1, 1, 1);
    material.diffuseVertexColor = true;
    material.vertexColorGamma = true;
    applySurface(material, 'creature');
    material.emissive = new Color(def.glow[0], def.glow[1], def.glow[2]);
    material.emissiveVertexColor = true;
    material.emissiveVertexColorChannel = 'a';
    material.emissiveIntensity = BASE_GLOW[species];
    hotSpotEmission(material);
    // Chunk 18: dorsal gradient scale of the bind-pose carapace detail (art/ShaderDetail.ts).
    setPlanetUniform(material, { x: 0, y: 0, z: 0 }, 1 / Math.max(0.2, def.extent));
    material.update();
    this.scope.own(material);
    const mi = new MeshInstance(asset.mesh, material);
    const si = new SkinInstance(asset.skin);
    si.bones = bones;
    si.rootBone = entity;
    mi.skinInstance = si;
    this.scope.add(() => si.destroy());
    entity.addComponent('render', { meshInstances: [mi], castShadows: true, receiveShadows: true });
    // Fixed local bounds (skinned AABBs would otherwise be derived from vertex data per bone).
    if (entity.render) entity.render.customAabb = new BoundingBox(new Vec3(0, def.extent * 0.5, 0), new Vec3(def.extent, def.extent, def.extent));
    entity.enabled = false;
    this.root.addChild(entity);
    const view: View = {
      species, entity, bones, material, asset, enemyId: null, face: v3(0, 0, 1), bodyUp: v3(0, 1, 0),
      flinch: 0, flinchDir: v3(), lastHitSeen: Number.NEGATIVE_INFINITY, emitAcc: 0,
    };
    this.pool.push(view);
    return view;
  }

  private release(v: View): void {
    if (v.enemyId) this.byEnemy.delete(v.enemyId);
    v.enemyId = null;
    v.entity.enabled = false;
  }

  /** Total triangles of the currently visible creatures (diagnostics). */
  get triangles(): number {
    let t = 0;
    for (const v of this.pool) if (v.enemyId) t += v.asset.def.triangles;
    return t;
  }

  private readonly warming: View[] = [];
  private warmFrames = 0;

  /**
   * Chunk 17 shader warm-up (GPU_QA §3.3: first contact stalled 0.3–0.9 s on real GPUs). Creates
   * the pooled view + material of every species now and draws it for a few frames, scaled to a
   * sub-pixel speck at `at` (in front of the camera, inside the shadow range), so the forward and
   * shadow programs compile behind the deploy instead of at the first enemy. The views go back to
   * the pool afterwards (a real spawn may take one over meanwhile).
   */
  warmUp(at: V3, frames = 3): void {
    for (const species of ['skitter', 'sporeling', 'leaper', 'bulwark', 'nodekeeper'] as const) {
      const v = this.acquire(species);
      v.entity.setPosition(at.x, at.y, at.z);
      v.entity.setLocalScale(0.002, 0.002, 0.002);
      v.entity.enabled = true;
      this.warming.push(v);
    }
    this.warmFrames = frames;
  }

  private tickWarm(): void {
    if (this.warming.length === 0 || --this.warmFrames > 0) return;
    for (const v of this.warming) {
      v.entity.setLocalScale(1, 1, 1);
      if (!v.enemyId) v.entity.enabled = false;
    }
    this.warming.length = 0;
  }

  /** Bind views to the live enemies and animate them for this frame. */
  update(enemies: readonly Enemy[], alpha: number, dt: number, simTime: number, cam: V3, fx: FxBatch | null): void {
    this.tickWarm();
    // Release views whose enemy is gone.
    for (const v of this.pool) {
      if (!v.enemyId) continue;
      if (!enemies.some((e) => e.id === v.enemyId)) this.release(v);
    }
    let visible = 0;
    for (const e of enemies) {
      let v = this.byEnemy.get(e.id);
      if (!v) {
        v = this.acquire(e.species);
        v.enemyId = e.id;
        v.lastHitSeen = e.lastHitAt;
        v.flinch = 0;
        this.byEnemy.set(e.id, v);
        normalize(v.face, e.forward);
        normalize(v.bodyUp, e.up);
        v.entity.enabled = true;
      }
      this.animate(v, e, alpha, dt, simTime, cam, fx);
      visible++;
    }
    this.visibleCount = visible;
  }

  // ---------------------------------------------------------------- animation

  private animate(v: View, e: Enemy, alpha: number, dt: number, simTime: number, cam: V3, fx: FxBatch | null): void {
    const def = v.asset.def;
    const pos = lerp(this.pos, e.prevFoot, e.foot, alpha);
    const up = normalize(this.up, lerp(this.up, e.prevUp, e.up, alpha));
    const fwd = lerp(this.fwd, e.prevForward, e.forward, alpha);
    addScaled(fwd, fwd, up, -dot(fwd, up));
    normalize(fwd, fwd, v.face);
    // Smooth the visual facing a little more (sim already turns at a limited rate).
    const kf = dt > 0 ? Math.min(1, dt * 18) : 1;
    lerp(v.face, v.face, fwd, kf);
    addScaled(v.face, v.face, up, -dot(v.face, up));
    normalize(v.face, v.face, fwd);
    // Body tilt toward the terrain normal (ground aligned), smoothed.
    const n = this.collision.terrainNormalAt(pos, this.tmp);
    const tilt = lerp(this.tmp2, up, n, 0.55);
    normalize(tilt, tilt);
    lerp(v.bodyUp, v.bodyUp, tilt, dt > 0 ? Math.min(1, dt * 10) : 1);
    normalize(v.bodyUp, v.bodyUp, up);

    const ent = v.entity;
    const time = simTime;
    const dying = e.state === 'death';
    const deathT = dying ? Math.min(1, (time - e.diedAt) / e.ai.deathSeconds) : 0;
    const spawning = e.state === 'spawn';
    const emergeT = spawning ? Math.min(1, e.stateTime / e.ai.emergeSeconds) : 1;

    // Root transform: radial frame at the foot (+X = up × forward, +Y up, +Z forward).
    cross(this.left, up, v.face);
    normalize(this.left, this.left);
    qFromBasis(this.q, this.left, up, v.face);
    // Emergence: rise out of the ground; death: sink slightly.
    const sink = (spawning ? (1 - easeOutCubic(emergeT)) * (e.ai.height + 0.25) : dying ? smooth(0.35, 1, deathT) * 0.25 : 0) - e.lift;
    ent.setPosition(pos.x - up.x * sink, pos.y - up.y * sink, pos.z - up.z * sink);
    ent.setRotation(this.q.x, this.q.y, this.q.z, this.q.w);
    const s = spawning ? 0.7 + 0.3 * emergeT : dying ? Math.max(0.02, 1 - smooth(0.4, 1, deathT)) : 1;
    ent.setLocalScale(s, s, s);

    // Local-frame velocity (for gait direction).
    const sp = Math.hypot(e.vel.x, e.vel.y, e.vel.z);
    const lvx = dot(e.vel, this.left);
    const lvz = dot(e.vel, v.face);

    // Hit flash (< 80 ms) + flinch impulse.
    if (e.lastHitAt > v.lastHitSeen) {
      v.lastHitSeen = e.lastHitAt;
      v.flinch = 1;
      set(v.flinchDir, dot(e.lastHitDir, this.left), 0, dot(e.lastHitDir, v.face));
    }
    v.flinch = Math.max(0, v.flinch - dt * 7);
    const flashAge = time - e.lastHitAt;
    const flash = flashAge >= 0 && flashAge < 0.075 && !dying;
    const m = v.material;
    const baseGlow = BASE_GLOW[v.species] * (e.enraged ? 1.7 + Math.sin(time * 9) * 0.25 : 1) * (this.highContrast ? 1.6 : 1);
    const fade = dying ? 1 - deathT : 1;
    const d = flash ? 2.8 : (dying ? 1 - deathT * 0.55 : 1) * (this.highContrast ? 1.3 : 1);
    m.diffuse.set(d, d * (dying ? 0.95 : 1), d * (dying ? 0.9 : 1));
    const exposedGlow = e.exposed > 0 ? 1.6 + Math.sin(time * 14) * 0.5 : 0;
    m.emissiveIntensity = (baseGlow + e.telegraph * 3.2 + exposedGlow + (flash ? 2 : 0)) * fade;
    m.update();

    // Terrain-height for feet (only near the camera; distant creatures keep rest feet).
    const near = Math.hypot(cam.x - pos.x, cam.y - pos.y, cam.z - pos.z) < 28;

    if (v.species === 'skitter') this.poseSkitter(v, e, def, time, sp, lvx, lvz, near, deathT, emergeT, ent);
    else if (v.species === 'sporeling') this.poseSporeling(v, e, def, time, sp, lvx, lvz, near, deathT, emergeT, ent);
    else if (v.species === 'leaper') this.poseLeaper(v, e, def, time, sp, lvx, lvz, near, deathT, emergeT, ent);
    else if (v.species === 'bulwark') this.poseBulwark(v, e, def, time, sp, lvx, lvz, near, deathT, emergeT, ent);
    else this.poseNodekeeper(v, e, def, time, sp, lvx, lvz, near, deathT, emergeT, ent);

    // Spores while emerging / dissolving (render-only particles, capped by the batch).
    if (fx && (spawning || dying)) {
      v.emitAcc += dt * (spawning ? 26 : 60);
      const glow = def.glow;
      while (v.emitAcc >= 1) {
        v.emitAcc -= 1;
        const r = this.rnd;
        const a = r() * Math.PI * 2;
        const rad = (spawning ? 0.5 : 0.35) + r() * 0.4;
        const ox = this.left.x * Math.cos(a) * rad + v.face.x * Math.sin(a) * rad;
        const oy = this.left.y * Math.cos(a) * rad + v.face.y * Math.sin(a) * rad;
        const oz = this.left.z * Math.cos(a) * rad + v.face.z * Math.sin(a) * rad;
        const hgt = spawning ? 0.05 : 0.2 + r() * e.ai.height * 0.6;
        const rise = spawning ? 1.2 + r() * 1.6 : 0.5 + r() * 1.2;
        if (spawning && r() < 0.5) {
          // dirt
          fx.spawn({ x: pos.x + ox + up.x * hgt, y: pos.y + oy + up.y * hgt, z: pos.z + oz + up.z * hgt, vx: up.x * rise + ox * 1.5, vy: up.y * rise + oy * 1.5, vz: up.z * rise + oz * 1.5, life: 0.6 + r() * 0.4, size: 0.12 + r() * 0.1, grow: 1.6, r: 0.32, g: 0.26, b: 0.24, gravity: 6, drag: 1.5, hold: 0.3 });
        } else {
          const k = 0.35 + r() * 0.4;
          fx.spawn({ x: pos.x + ox + up.x * hgt, y: pos.y + oy + up.y * hgt, z: pos.z + oz + up.z * hgt, vx: up.x * rise + ox * 0.4, vy: up.y * rise + oy * 0.4, vz: up.z * rise + oz * 0.4, life: 0.7 + r() * 0.6, size: 0.08 + r() * 0.08, grow: 2.2, r: glow[0] * k + 0.25, g: glow[1] * k + 0.2, b: glow[2] * k + 0.18, gravity: -0.6, drag: 1.2, hold: 0.2 });
        }
      }
    } else v.emitAcc = 0;
  }

  /** Bone rotation helper: set node local rotation from a quaternion. */
  private setRot(node: GraphNode, q: Q): void {
    node.setLocalRotation(q.x, q.y, q.z, q.w);
  }

  private poseSkitter(v: View, e: Enemy, def: EnemyModelDef, time: number, sp: number, lvx: number, lvz: number, near: boolean, deathT: number, emergeT: number, ent: Entity): void {
    const b = v.bones;
    const rootPivot = def.bones[0]!.pivot;
    const run = Math.min(1, sp / 5.8);
    const phase = e.gait / def.stride + (e.state === 'spawn' ? time * 3 : 0) + Math.abs(e.yawRate) * time * 0.05;
    const tele = e.telegraph;
    const strike = e.strikeTime >= 0 ? e.strikeTime : -1;
    const lunge = strike >= 0 ? Math.sin(Math.min(1, strike / Math.max(0.01, e.ai.activeSeconds)) * Math.PI) : 0;
    const recoverK = e.state === 'recover' ? Math.max(0, 1 - e.stateTime / e.ai.recoverSeconds) : 0;
    const stagger = e.state === 'stagger' ? Math.sin(Math.min(1, e.stateTime / e.ai.staggerSeconds) * Math.PI) : 0;
    const motion = this.reducedMotion ? 0.5 : 1;

    // Root (thorax): bob, crouch, lunge pitch, flinch, stagger, death roll.
    const bob = Math.sin(phase * Math.PI * 4) * 0.022 * run * motion;
    const crouch = tele * 0.11 + recoverK * 0.03;
    const fl = v.flinch;
    const rx = v.flinchDir.x * -0.06 * fl, rz = v.flinchDir.z * -0.06 * fl - stagger * 0.12;
    const deathDrop = deathT * 0.3;
    b[0]!.setLocalPosition(rootPivot[0] + rx, rootPivot[1] + bob - crouch - deathDrop, rootPivot[2] + rz + lunge * 0.12);
    const pitch = tele * 0.18 - lunge * 0.22 + stagger * -0.35 + fl * 0.08;
    qAxisAngle(this.q, X_AXIS, pitch);
    qAxisAngle(this.q2, Z_AXIS, deathT * 0.55 + Math.sin(phase * Math.PI * 2) * 0.03 * run * motion);
    qMul(this.q, this.q2, this.q);
    this.setRot(b[0]!, this.q);
    const rootRot = this.q3;
    qSet(rootRot, this.q.x, this.q.y, this.q.z, this.q.w);

    // Head: idle twitch, pull back on telegraph, thrust on the strike.
    const twitch = Math.sin(time * 3.1 + e.serial) * 0.08 * (1 - run) * motion;
    qAxisAngle(this.q, Y_AXIS, twitch);
    qAxisAngle(this.q2, X_AXIS, tele * -0.3 + lunge * 0.25 - deathT * 0.4);
    qMul(this.q, this.q, this.q2);
    this.setRot(b[1]!, this.q);
    const hp = def.bones[1]!.pivot;
    b[1]!.setLocalPosition(hp[0] - rootPivot[0], hp[1] - rootPivot[1], hp[2] - rootPivot[2] - tele * 0.05 + lunge * 0.1);
    // Mandibles: chatter, gape on telegraph, snap shut at impact.
    const chatter = (Math.sin(time * 17 + e.serial * 3) * 0.5 + 0.5) * 0.18 * motion;
    const open = Math.max(0, chatter * (1 - tele) + tele * 0.75 - lunge * 0.9 + deathT * 0.5);
    qAxisAngle(this.q, Y_AXIS, open);
    this.setRot(b[2]!, this.q);
    qAxisAngle(this.q, Y_AXIS, -open);
    this.setRot(b[3]!, this.q);
    // Abdomen: sway and breath.
    qAxisAngle(this.q, Y_AXIS, Math.sin(phase * Math.PI * 2) * 0.1 * run * motion);
    qAxisAngle(this.q2, X_AXIS, -0.06 + Math.sin(time * 2.2 + e.serial) * 0.035 * motion - tele * 0.12 + deathT * 0.3);
    qMul(this.q, this.q, this.q2);
    this.setRot(b[4]!, this.q);

    // Legs.
    for (const leg of def.legs) {
      this.solveLeg(v, e, leg, rootPivot, rootRot, phase, run, lvx, lvz, sp, near, deathT, emergeT, ent, 0.13, 1.6);
    }
  }

  private poseSporeling(v: View, e: Enemy, def: EnemyModelDef, time: number, sp: number, lvx: number, lvz: number, near: boolean, deathT: number, emergeT: number, ent: Entity): void {
    const b = v.bones;
    const byName = (name: string) => b[def.bones.findIndex((x) => x.name === name)]!;
    const rootPivot = def.bones[0]!.pivot;
    const run = Math.min(1, sp / 3.7);
    const phase = e.gait / def.stride + (e.state === 'spawn' ? time * 1.6 : 0) + Math.abs(e.yawRate) * time * 0.04;
    const tele = e.telegraph;
    const strike = e.strikeTime >= 0 ? e.strikeTime : -1;
    const spit = strike >= 0 ? Math.max(0, 1 - strike / 0.35) : 0;
    const stagger = e.state === 'stagger' ? Math.sin(Math.min(1, e.stateTime / e.ai.staggerSeconds) * Math.PI) : 0;
    const motion = this.reducedMotion ? 0.5 : 1;
    const fl = v.flinch;

    const bob = Math.abs(Math.sin(phase * Math.PI * 2)) * 0.04 * run * motion;
    b[0]!.setLocalPosition(rootPivot[0] + v.flinchDir.x * -0.05 * fl, rootPivot[1] + bob - tele * 0.06 - deathT * 0.35, rootPivot[2] + v.flinchDir.z * -0.05 * fl - stagger * 0.1);
    qAxisAngle(this.q, Z_AXIS, Math.sin(phase * Math.PI * 2) * 0.05 * run * motion + deathT * 0.5);
    this.setRot(b[0]!, this.q);
    const rootRot = this.q3;
    qSet(rootRot, this.q.x, this.q.y, this.q.z, this.q.w);

    // Torso: lean back to inhale on the telegraph, jolt forward when spitting.
    const torso = byName('torso');
    qAxisAngle(this.q, X_AXIS, -tele * 0.28 + spit * 0.32 - stagger * 0.3 + fl * 0.1 + deathT * 0.6 + Math.sin(time * 1.7 + e.serial) * 0.03 * motion);
    this.setRot(torso, this.q);
    // Head aims; spitter tube extends and flares.
    qAxisAngle(this.q, X_AXIS, -tele * 0.12 + spit * 0.1 + Math.sin(time * 2.3 + e.serial) * 0.04 * (1 - tele) * motion);
    this.setRot(byName('head'), this.q);
    const jaw = byName('jaw');
    const jp = def.bones[def.bones.findIndex((x) => x.name === 'jaw')]!.pivot;
    const hpv = def.bones[def.bones.findIndex((x) => x.name === 'head')]!.pivot;
    jaw.setLocalPosition(jp[0] - hpv[0], jp[1] - hpv[1], jp[2] - hpv[2] + tele * 0.05 - spit * 0.06);
    const js = 1 + tele * 0.35 + spit * 0.2;
    jaw.setLocalScale(js, js, 1 + tele * 0.2);
    // Cap lags behind movement; sacs breathe and swell on the telegraph, deflate on the spit.
    const cap = byName('cap');
    qAxisAngle(this.q, X_AXIS, -lvz * 0.02 - tele * 0.1 + spit * 0.12);
    qAxisAngle(this.q2, Z_AXIS, lvx * 0.03 + Math.sin(phase * Math.PI * 2) * 0.04 * run * motion);
    qMul(this.q, this.q, this.q2);
    this.setRot(cap, this.q);
    for (let i = 0; i < 3; i++) {
      const sac = byName(`sac${i}`);
      const breathe = 1 + Math.sin(time * 2.6 + i * 1.7 + e.serial) * 0.05 * motion;
      const k = breathe * (1 + tele * 0.38) * (1 - spit * 0.25) * (1 - deathT * 0.6);
      sac.setLocalScale(k, k, k);
    }

    for (const leg of def.legs) {
      this.solveLeg(v, e, leg, rootPivot, rootRot, phase, run, lvx, lvz, sp, near, deathT, emergeT, ent, 0.1, 1.2);
    }
  }


  private poseLeaper(v: View, e: Enemy, def: EnemyModelDef, time: number, sp: number, lvx: number, lvz: number, near: boolean, deathT: number, emergeT: number, ent: Entity): void {
    const b = v.bones;
    const rootPivot = def.bones[0]!.pivot;
    const run = Math.min(1, sp / 6.5);
    const phase = e.gait / def.stride + (e.state === 'spawn' ? time * 3 : 0) + Math.abs(e.yawRate) * time * 0.05;
    const tele = e.telegraph;
    const motion = this.reducedMotion ? 0.5 : 1;
    const airT = e.airborne && e.airDuration > 0 ? Math.min(1, e.airTime / e.airDuration) : -1;
    const air = airT >= 0 ? Math.sin(Math.min(1, airT * 1.4) * Math.PI * 0.5) : 0;
    const recover = e.state === 'recover' ? Math.max(0, 1 - e.stateTime / Math.max(0.1, e.recoverDuration)) : 0;
    const stumble = e.missed && e.state === 'recover' ? Math.sin(e.stateTime * 18) * recover : 0;
    const stagger = e.state === 'stagger' ? Math.sin(Math.min(1, e.stateTime / e.ai.staggerSeconds) * Math.PI) : 0;
    const fl = v.flinch;
    // Crouch (spring compression) on the telegraph, landing squash in the recovery.
    const crouch = tele * 0.26 + (e.state === 'recover' ? recover * 0.16 : 0);
    const bob = Math.abs(Math.sin(phase * Math.PI * 2)) * 0.05 * run * motion;
    b[0]!.setLocalPosition(rootPivot[0] + v.flinchDir.x * -0.05 * fl, rootPivot[1] + bob - crouch - deathT * 0.4, rootPivot[2] + v.flinchDir.z * -0.05 * fl);
    // Pitch: rear up on the crouch, nose-up at take-off, nose-down into the landing.
    const flightPitch = airT >= 0 ? (0.5 - airT) * 0.9 : 0;
    qAxisAngle(this.q, X_AXIS, tele * -0.22 - flightPitch + stagger * -0.3 + fl * 0.1 + deathT * 0.4);
    qAxisAngle(this.q2, Z_AXIS, stumble * 0.25 + deathT * 0.7 + Math.sin(phase * Math.PI * 2) * 0.04 * run * motion);
    qMul(this.q, this.q2, this.q);
    this.setRot(b[0]!, this.q);
    const rootRot = this.q3;
    qSet(rootRot, this.q.x, this.q.y, this.q.z, this.q.w);
    // Spring coil compresses on the crouch, stretches in the air.
    const spine = b[bi(def, 'spine')]!;
    const k = 1 - tele * 0.22 + air * 0.18;
    spine.setLocalScale(1, 1 - tele * 0.08, k);
    // Head tracks; crest flares magenta on the telegraph and stays raised in flight.
    const head = b[bi(def, 'head')]!;
    qAxisAngle(this.q, X_AXIS, -tele * 0.25 + air * 0.2 + Math.sin(time * 2.7 + e.serial) * 0.05 * (1 - tele) * motion - deathT * 0.4);
    this.setRot(head, this.q);
    const crest = b[bi(def, 'crest')]!;
    const flare = 1 + tele * 0.55 + air * 0.35 + Math.sin(time * 5 + e.serial) * 0.04 * motion;
    crest.setLocalScale(flare, flare, 1);
    qAxisAngle(this.q, X_AXIS, -tele * 0.3 - air * 0.2);
    this.setRot(crest, this.q);
    for (const leg of def.legs) this.solveLeg(v, e, leg, rootPivot, rootRot, phase, run, lvx, lvz, sp, near, deathT, emergeT, ent, 0.14, 1.4, air, tele * 0.6);
  }

  private poseBulwark(v: View, e: Enemy, def: EnemyModelDef, time: number, sp: number, lvx: number, lvz: number, near: boolean, deathT: number, emergeT: number, ent: Entity): void {
    const b = v.bones;
    const rootPivot = def.bones[0]!.pivot;
    const charging = e.state === 'attack';
    const run = Math.min(1, sp / (charging ? 6 : 2.9));
    const phase = e.gait / def.stride + (e.state === 'spawn' ? time * 1.4 : 0) + Math.abs(e.yawRate) * time * 0.06;
    const tele = e.telegraph;
    const motion = this.reducedMotion ? 0.5 : 1;
    const stun = e.exposed > 0 && e.state === 'recover' ? Math.min(1, e.exposed / 0.3) : 0;
    const fl = v.flinch;
    const shiver = tele * Math.sin(time * 40) * 0.012 * motion;
    // Windup: dig in, front low; charge: head down, heavy bob; stun: rocked back, wobbling.
    const bob = Math.abs(Math.sin(phase * Math.PI * 2)) * (charging ? 0.07 : 0.03) * run * motion;
    b[0]!.setLocalPosition(rootPivot[0] + shiver + v.flinchDir.x * -0.03 * fl, rootPivot[1] + bob - tele * 0.12 - deathT * 0.4, rootPivot[2] - tele * 0.08);
    const pitch = tele * 0.16 + (charging ? 0.12 : 0) - stun * 0.22 + fl * 0.05 + deathT * 0.25;
    qAxisAngle(this.q, X_AXIS, pitch);
    qAxisAngle(this.q2, Z_AXIS, stun * Math.sin(time * 9) * 0.08 + Math.sin(phase * Math.PI * 2) * 0.03 * run * motion + deathT * 0.6);
    qMul(this.q, this.q2, this.q);
    this.setRot(b[0]!, this.q);
    const rootRot = this.q3;
    qSet(rootRot, this.q.x, this.q.y, this.q.z, this.q.w);
    // Shell lifts at the front edge when stunned (seam exposed), clamps down on the windup.
    const shell = b[bi(def, 'shell')]!;
    qAxisAngle(this.q, X_AXIS, -stun * 0.42 + tele * 0.04 + Math.sin(time * 1.3 + e.serial) * 0.015 * motion);
    this.setRot(shell, this.q);
    const head = b[bi(def, 'head')]!;
    qAxisAngle(this.q, X_AXIS, tele * 0.25 + (charging ? 0.2 : 0) - stun * 0.3 + Math.sin(time * 2 + e.serial) * 0.04 * motion - deathT * 0.3);
    qAxisAngle(this.q2, Y_AXIS, Math.sin(time * 1.4 + e.serial) * 0.1 * (1 - tele) * (1 - run) * motion);
    qMul(this.q, this.q2, this.q);
    this.setRot(head, this.q);
    for (const leg of def.legs) this.solveLeg(v, e, leg, rootPivot, rootRot, phase, run, lvx, lvz, sp, near, deathT, emergeT, ent, 0.12, charging ? 1.8 : 1.1, 0, tele);
  }

  private poseNodekeeper(v: View, e: Enemy, def: EnemyModelDef, time: number, sp: number, lvx: number, lvz: number, near: boolean, deathT: number, emergeT: number, ent: Entity): void {
    const b = v.bones;
    const rootPivot = def.bones[0]!.pivot;
    const run = Math.min(1, sp / 3.4);
    const phase = e.gait / def.stride + (e.state === 'spawn' ? time * 0.8 : 0) + Math.abs(e.yawRate) * time * 0.04;
    const tele = e.telegraph;
    const motion = this.reducedMotion ? 0.5 : 1;
    const kind = e.attackKind;
    const strike = e.strikeTime >= 0 && e.state === 'attack' ? Math.max(0, 1 - e.stateTime / 0.35) : 0;
    const open = e.exposed > 0 ? Math.min(1, e.exposed / 0.25, (e.recoverDuration - e.stateTime + 0.25) / 0.25) : 0;
    const fl = v.flinch;
    const pulse = Math.sin(time * (e.enraged ? 6 : 3.2) + e.serial) * 0.5 + 0.5;
    // Wave: crouch then slam; root: sink into the ground; fan: lean back.
    const wave = kind === 0 ? tele : 0;
    const root = kind === 2 ? tele : 0;
    const fan = kind === 1 ? tele : 0;
    const drop = wave * 0.35 + root * 0.3 - (kind === 0 ? strike * 0.35 : 0);
    const sway = Math.sin(time * 1.1 + e.serial) * 0.03 * motion;
    b[0]!.setLocalPosition(rootPivot[0] + v.flinchDir.x * -0.04 * fl, rootPivot[1] - drop - deathT * 0.8 + Math.abs(Math.sin(phase * Math.PI * 2)) * 0.04 * run * motion, rootPivot[2] + v.flinchDir.z * -0.04 * fl);
    qAxisAngle(this.q, X_AXIS, -fan * 0.25 + (kind === 1 ? strike * 0.3 : 0) + fl * 0.05 + deathT * 0.5);
    qAxisAngle(this.q2, Z_AXIS, sway + deathT * 0.4);
    qMul(this.q, this.q2, this.q);
    this.setRot(b[0]!, this.q);
    const rootRot = this.q3;
    qSet(rootRot, this.q.x, this.q.y, this.q.z, this.q.w);
    const torso = b[bi(def, 'torso')]!;
    qAxisAngle(this.q, Y_AXIS, root * Math.sin(time * 20) * 0.04 * motion + Math.sin(time * 0.7 + e.serial) * 0.05 * motion);
    this.setRot(torso, this.q);
    // Core: breathes (faster when enraged), swells on telegraphs.
    const core = b[bi(def, 'core')]!;
    const cs = (1 + pulse * 0.08 * motion + tele * 0.15 + open * 0.12) * (1 - deathT * 0.7);
    core.setLocalScale(cs, cs, cs);
    // Cage petals open during the recovery (core exposed), clench on telegraphs.
    const pa = open * 0.95 - tele * 0.12;
    qAxisAngle(this.q, Y_AXIS, pa);
    this.setRot(b[bi(def, 'petalL')]!, this.q);
    qAxisAngle(this.q, Y_AXIS, -pa);
    this.setRot(b[bi(def, 'petalR')]!, this.q);
    qAxisAngle(this.q, X_AXIS, -pa);
    this.setRot(b[bi(def, 'petalT')]!, this.q);
    qAxisAngle(this.q, X_AXIS, pa);
    this.setRot(b[bi(def, 'petalB')]!, this.q);
    // Crown: spreads on the fan telegraph, rotates slowly.
    const crown = b[bi(def, 'crown')]!;
    const spread = 1 + fan * 0.3 + (kind === 1 ? strike * 0.15 : 0);
    crown.setLocalScale(spread, 1 + fan * 0.12, spread);
    qAxisAngle(this.q, Y_AXIS, time * 0.25 * motion);
    qAxisAngle(this.q2, X_AXIS, -fan * 0.3);
    qMul(this.q, this.q2, this.q);
    this.setRot(crown, this.q);
    for (const leg of def.legs) this.solveLeg(v, e, leg, rootPivot, rootRot, phase, run, lvx, lvz, sp, near, deathT, emergeT, ent, 0.18, 1, 0, Math.max(root, wave));
  }

  /**
   * Gait foot target + analytic two-bone IK in the root bone's space.
   * `lift` = swing height (m), `reach` = stride scale.
   */
  private solveLeg(v: View, e: Enemy, leg: LegDef, rootPivot: readonly number[], rootRot: Q, phase: number, run: number, lvx: number, lvz: number, sp: number, near: boolean, deathT: number, emergeT: number, ent: Entity, lift: number, reach: number, air = 0, plant = 0): void {
    const def = v.asset.def;
    // Scratch (no per-leg allocations: this runs for every leg of every creature each frame).
    const hip = set(this.ikHip, leg.hipPos[0]!, leg.hipPos[1]!, leg.hipPos[2]!);
    const kneeRest = set(this.ikKneeRest, leg.kneePos[0]!, leg.kneePos[1]!, leg.kneePos[2]!);
    const footRest = set(this.ikFootRest, leg.footPos[0]!, leg.footPos[1]!, leg.footPos[2]!);
    // Step vector (model XZ): along the local velocity; turning adds a tangential sweep.
    const amp = def.stride * 0.5 * reach * Math.min(1, run * 1.2 + (e.state === 'spawn' ? 0.6 : 0));
    let sx = 0, sz = 0;
    if (sp > 0.05) {
      sx = (lvx / sp) * amp;
      sz = (lvz / sp) * amp;
    } else if (e.state === 'spawn') sz = amp;
    const turn = Math.max(-1, Math.min(1, e.yawRate / 4));
    sx += -footRest.z * turn * 0.25;
    sz += footRest.x * turn * 0.25;
    const p = (((phase + leg.phase) % 1) + 1) % 1;
    let off: number, up: number;
    if (p < 0.5) {
      const t = p / 0.5;
      off = -1 + 2 * easeInOut(t);
      up = Math.sin(Math.PI * t) * lift * Math.min(1, Math.hypot(sx, sz) * 6 + 0.001);
    } else {
      off = 1 - 2 * ((p - 0.5) / 0.5);
      up = 0;
    }
    const foot = this.tmp;
    set(foot, footRest.x + sx * off, footRest.y + up, footRest.z + sz * off);
    // Death: legs curl in toward the body.
    if (deathT > 0) {
      const c = smooth(0, 0.6, deathT);
      foot.x += (hip.x * 1.1 - foot.x) * c * 0.65;
      foot.y += (hip.y + 0.15 - foot.y) * c * 0.8;
      foot.z += (hip.z - foot.z) * c * 0.4;
    }
    // Emergence: scrabbling claws reach up and out of the burrow.
    if (emergeT < 1) foot.y += Math.max(0, Math.sin(p * Math.PI * 2)) * 0.25 * (1 - emergeT);
    // Airborne (Leaper hop): legs trail/stretch instead of stepping.
    if (air > 0) {
      foot.y = footRest.y + 0.12 * air;
      foot.z = footRest.z + (footRest.z < 0 ? -0.32 : 0.22) * air;
    }
    // Planted stance (Bulwark windup / Nodekeeper rooting): feet spread out and dig in.
    if (plant > 0) {
      foot.x = footRest.x * (1 + 0.12 * plant);
      foot.z = footRest.z * (1 + 0.12 * plant);
      foot.y = footRest.y - 0.05 * plant;
    }
    // Ground alignment: lower/raise to the real terrain under the foot.
    if (near && deathT === 0 && emergeT >= 1 && air === 0) {
      const w = ent.getWorldTransform();
      this.pcVec.set(foot.x, foot.y, foot.z);
      w.transformPoint(this.pcVec, this.pcVec);
      const h = this.collision.terrainHeightAbove({ x: this.pcVec.x, y: this.pcVec.y, z: this.pcVec.z });
      if (Number.isFinite(h)) foot.y -= Math.max(-0.25, Math.min(0.25, h - up));
    }
    // Into root-bone space: T = R⁻¹ (foot − rootPos) where rootPos = current root bone position.
    const rootNode = v.bones[0]!;
    const rp = rootNode.getLocalPosition();
    set(this.tmp2, foot.x - rp.x, foot.y - rp.y, foot.z - rp.z);
    this.qInv.x = -rootRot.x; this.qInv.y = -rootRot.y; this.qInv.z = -rootRot.z; this.qInv.w = rootRot.w;
    const T = qRotate(this.tmp2, this.qInv, this.tmp2);
    const H = set(this.ikH, hip.x - rootPivot[0]!, hip.y - rootPivot[1]!, hip.z - rootPivot[2]!);
    const K0 = set(this.ikK0, kneeRest.x - rootPivot[0]!, kneeRest.y - rootPivot[1]!, kneeRest.z - rootPivot[2]!);
    const F0 = set(this.ikF0, footRest.x - rootPivot[0]!, footRest.y - rootPivot[1]!, footRest.z - rootPivot[2]!);
    const L1 = Math.hypot(K0.x - H.x, K0.y - H.y, K0.z - H.z);
    const L2 = Math.hypot(F0.x - K0.x, F0.y - K0.y, F0.z - K0.z);
    const dv = sub(this.ikA, T, H);
    let dist = Math.hypot(dv.x, dv.y, dv.z);
    const dmax = (L1 + L2) * 0.995, dmin = Math.abs(L1 - L2) + 0.02;
    dist = Math.max(dmin, Math.min(dmax, dist));
    const dir = normalize(this.ikDir, dv, DOWN);
    // Pole: the rest bend direction.
    const restDir = normalize(this.ikB, sub(this.ikB, F0, H));
    const restBend = sub(this.ikC, K0, H);
    addScaled(restBend, restBend, restDir, -dot(restBend, restDir));
    const bend = addScaled(this.ikBend, restBend, dir, -dot(restBend, dir));
    this.ikSide.x = leg.side;
    normalize(bend, bend, this.ikSide);
    const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const K = set(this.ikK, H.x + dir.x * a + bend.x * h, H.y + dir.y * a + bend.y * h, H.z + dir.z * a + bend.z * h);
    const Tc = set(this.ikTc, H.x + dir.x * dist, H.y + dir.y * dist, H.z + dir.z * dist);
    // Upper: rest (K0−H) → (K−H). Lower: absolute rotation taking q1·(F0−K0) to (Tc−K), local = q1⁻¹·abs.
    const q1 = qFromTo(this.ikQ1, normalize(this.ikA, sub(this.ikA, K0, H)), normalize(this.ikB, sub(this.ikB, K, H)));
    const restLower = qRotate(this.ikC, q1, normalize(this.ikA, sub(this.ikA, F0, K0)));
    const qd = qFromTo(this.ikQd, restLower, normalize(this.ikB, sub(this.ikB, Tc, K)));
    const abs2 = qMul(this.ikQabs, qd, q1);
    const q1inv = qSet(this.ikQinv, -q1.x, -q1.y, -q1.z, q1.w);
    const q2 = qNormalize(this.ikQ2, qMul(this.ikQ2, q1inv, abs2));
    this.setRot(v.bones[leg.hip]!, q1);
    this.setRot(v.bones[leg.knee]!, q2);
  }
}

const X_AXIS = { x: 1, y: 0, z: 0 };
const Y_AXIS = { x: 0, y: 1, z: 0 };
const Z_AXIS = { x: 0, y: 0, z: 1 };

function smooth(a: number, b: number, t: number): number {
  const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}
