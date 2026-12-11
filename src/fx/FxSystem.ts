/**
 * FxSystem — all pooled, capped gameplay VFX of a run (spec §6.1, §7.2, §12.4), render-only:
 *  - muzzle flash (viewmodel layer, star quads at the muzzle) + world tracer from the muzzle to the
 *    hit point, reconciled with the centre-ray hit and clipped against solids (no "through walls"),
 *  - impact sparks/dust/crystal shards by surface, impact flash,
 *  - mining beam: segmented jittering core + soft glow from the emitter to the first solid,
 *    intermittent mining sparks, end flare,
 *  - deposit shatter: tumbling crystal chunks along the tangent plane, expanding ring, burst,
 *  - Mycelite orbs / health packs (pooled entities) with halo, float bob and magnet streaks.
 * Consumes the simulation's `FeedbackEvent`s once per render; pauses with the simulation (dt 0).
 * Budgets: world quad batch 640, ≤ 48 chunks, ≤ 120 pickup entities.
 */
import { Color, Entity, Mat4, MeshInstance, Quat, StandardMaterial, Vec3, type AppBase } from 'playcanvas';
import type { FeedbackEvent, Gameplay } from '../app/Gameplay';
import type { ResourceScope } from '../app/ResourceScope';
import { GeoBuilder, rgb, shade, type P3, type RGBA } from '../art/GeoBuilder';
import { createMesh, createMeshWithUvs } from '../art/MeshFactory';
import { crystalPrism } from '../art/ProceduralModels';
import { CAMERA_FX } from '../config/player';
import { Rng } from '../math/seededRandom';
import { v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { RadialCamera } from '../player/RadialCamera';
import type { Viewmodel } from '../player/Viewmodel';
import { CollisionLayer, SOLID_MASK } from '../world/CollisionWorld';
import type { PlanetData } from '../world/Planet';
import type { PlanetView } from '../world/PlanetView';
import type { DepositView } from './DepositView';
import { additiveMaterial, FxBatch, glowTexture } from './FxBatch';

const CYAN: [number, number, number] = [0.35, 1, 1];
const TRACER: [number, number, number] = [1, 0.72, 0.38];

interface Chunk {
  readonly entity: Entity;
  readonly pos: Vec3;
  readonly vel: Vec3;
  readonly axis: Vec3;
  spin: number;
  angle: number;
  age: number;
  life: number;
  size: number;
  bounced: boolean;
  alive: boolean;
}

interface Ring {
  readonly centre: V3;
  readonly up: V3;
  readonly t1: V3;
  readonly t2: V3;
  age: number;
  life: number;
  radius: number;
  alive: boolean;
}

export class FxSystem {
  readonly world: FxBatch;
  private readonly flashEntity: Entity;
  private readonly flashMat: StandardMaterial;
  private flash = 0;
  private flashRoll = 0;
  private readonly chunks: Chunk[] = [];
  private readonly rings: Ring[] = [];
  private readonly orbEntities: Entity[] = [];
  private readonly orbKinds: ('currency' | 'health' | null)[] = [];
  private readonly orbTrail: Vec3[][] = [];
  private readonly rng = new Rng(0x5eed);
  private time = 0;
  reducedMotion = false;
  // scratch
  private readonly camPos = new Vec3();
  private readonly camRight = new Vec3();
  private readonly camUp = new Vec3();
  private readonly inv = new Mat4();
  private readonly tmp = new Vec3();
  private readonly muzzleWorld = v3();
  private readonly emitterWorld = v3();
  private readonly q = new Quat();
  private readonly qs = new Quat();
  private readonly ray = { hit: false, distance: 0, point: v3(), normal: v3(), layer: 0, handle: -1, owner: null as string | null };
  private beamOn = false;
  private beamFade = 0;
  /** Diagnostics counters. */
  tracers = 0;
  impacts = 0;
  shatters = 0;

  constructor(
    app: AppBase,
    scope: ResourceScope,
    parent: Entity,
    private planet: PlanetData,
    view: PlanetView,
    private readonly camera: RadialCamera,
    private readonly viewmodel: Viewmodel,
    private deposits: DepositView,
  ) {
    const device = app.graphicsDevice;
    this.world = new FxBatch(app, scope, parent, 'world', 640, 2.6);
    const c = planet.spec.center;
    this.world.gravityCenter.set(c.x, c.y, c.z);

    // Muzzle flash: three crossed soft quads + a forward star, viewmodel layer only.
    this.flashMat = additiveMaterial('muzzle-flash', glowTexture(device, scope), 3.2, scope);
    const fb = new GeoBuilder();
    const warm = rgb('#ffcf8a');
    const hot = rgb('#fff4dc');
    quadUV(fb, [-0.05, -0.05, 0], [0.05, -0.05, 0], [0.05, 0.05, 0], [-0.05, 0.05, 0], hot);
    quadUV(fb, [-0.025, 0, 0.005], [0.025, 0, 0.005], [0.025, 0, -0.16], [-0.025, 0, -0.16], warm);
    quadUV(fb, [0, -0.025, 0.005], [0, 0.025, 0.005], [0, 0.025, -0.16], [0, -0.025, -0.16], warm);
    const flashMesh = createMeshWithUvs(device, fb.build(), flashUvs(fb.vertexCount), scope);
    this.flashEntity = new Entity('muzzle-flash');
    this.flashEntity.addComponent('render', { meshInstances: [new MeshInstance(flashMesh, this.flashMat)], layers: [camera.viewmodelLayer.id], castShadows: false, receiveShadows: false });
    viewmodel.muzzleMount.addChild(this.flashEntity);
    this.flashEntity.enabled = false;

    // Crystal chunks (shards in the biome crystal palette, glow material).
    const pal = planet.biome.props.crystal;
    const shell = rgb(pal[0], 1), light = rgb(pal[1], 1), core = rgb(pal[2], 1);
    const shardMeshes = [0, 1, 2].map((i) => {
      const b = new GeoBuilder();
      const r = new Rng(77 + i);
      crystalPrism(b, r, { base: [0, 0.12, 0], dir: [r.range(-0.2, 0.2), 1, r.range(-0.2, 0.2)], r: 0.045 + i * 0.01, h: 0.1 + i * 0.04, sides: 5, shell, light, core });
      return createMesh(device, b.build(), scope);
    });
    for (let i = 0; i < 48; i++) {
      const e = new Entity(`chunk-${i}`);
      e.addComponent('render', { meshInstances: [new MeshInstance(shardMeshes[i % 3]!, view.materials.byClass.glow)], castShadows: false, receiveShadows: true });
      e.enabled = false;
      parent.addChild(e);
      this.chunks.push({ entity: e, pos: new Vec3(), vel: new Vec3(), axis: new Vec3(0, 1, 0), spin: 0, angle: 0, age: 0, life: 1, size: 1, bounced: false, alive: false });
    }
    for (let i = 0; i < 6; i++) this.rings.push({ centre: v3(), up: v3(), t1: v3(), t2: v3(), age: 0, life: 1, radius: 3, alive: false });

    // Pickup entities: Mycelite gem orbs and health packs.
    const orbMat = new StandardMaterial();
    orbMat.name = 'pickup-orb';
    orbMat.diffuse = new Color(0.1, 0.25, 0.3);
    orbMat.diffuseVertexColor = true;
    orbMat.vertexColorGamma = true;
    orbMat.emissive = new Color(1, 1, 1);
    orbMat.emissiveVertexColor = true;
    orbMat.emissiveVertexColorChannel = 'rgb';
    orbMat.emissiveIntensity = 1.6;
    orbMat.useMetalness = true;
    orbMat.metalness = 0;
    orbMat.gloss = 0.8;
    orbMat.update();
    scope.own(orbMat);
    const orbMesh = createMesh(device, buildOrb().build(), scope);
    const healthMesh = createMesh(device, buildHealthPack().build(), scope);
    for (let i = 0; i < 120; i++) {
      const e = new Entity(`pickup-${i}`);
      e.addComponent('render', { meshInstances: [new MeshInstance(orbMesh, orbMat), new MeshInstance(healthMesh, orbMat)], castShadows: false, receiveShadows: false });
      e.enabled = false;
      parent.addChild(e);
      this.orbEntities.push(e);
      this.orbKinds.push(null);
      this.orbTrail.push([new Vec3(), new Vec3(), new Vec3(), new Vec3()]);
    }
  }

  /**
   * Active world switched (transfer arrival): gravity centre, collision for tracer clipping, the
   * deposit view and the shard material follow the new world. Live chunks/rings are dropped.
   */
  rebind(planet: PlanetData, view: PlanetView, deposits: DepositView): void {
    this.planet = planet;
    this.deposits = deposits;
    const c = planet.spec.center;
    this.world.gravityCenter.set(c.x, c.y, c.z);
    for (const ch of this.chunks) {
      ch.alive = false;
      ch.entity.enabled = false;
      const mi = ch.entity.render?.meshInstances[0];
      if (mi) mi.material = view.materials.byClass.glow;
    }
    for (const r of this.rings) r.alive = false;
    this.beamOn = false;
    this.beamFade = 0;
  }

  /** Consume feedback, advance and rebuild every effect. `dt` = real seconds (0 when paused). */
  update(dt: number, events: readonly FeedbackEvent[], gameplay: Gameplay): void {
    this.time += dt;
    const cam = this.camera.entity;
    this.camPos.copy(cam.getPosition());
    const wt = cam.getWorldTransform();
    wt.getX(this.camRight).normalize();
    wt.getY(this.camUp).normalize();
    this.computeMounts();

    for (const e of events) this.onEvent(e, gameplay);

    // Muzzle flash: shown for the frame after a shot (even at low frame rates), then decays.
    if (this.flash > 0) {
      const f = this.flash;
      this.flashEntity.enabled = this.viewmodel.visible;
      const s = 0.65 + f * 0.6;
      this.flashEntity.setLocalScale(s, s, s * (0.8 + f * 0.5));
      this.flashEntity.setLocalEulerAngles(0, 0, this.flashRoll);
      this.flash = Math.max(0, this.flash - Math.min(dt, 0.05) * 22);
    } else this.flashEntity.enabled = false;

    this.updateBeam(dt, gameplay);
    this.updateChunks(dt);
    this.updateRings(dt);
    this.updatePickups(dt, gameplay);
    this.world.update(dt, this.camPos, this.camRight, this.camUp);
  }

  /** Muzzle position (world, FOV-reconciled) and its distance from the camera (diagnostics). */
  get muzzleInfo(): { muzzle: [number, number, number]; fromCamera: number } {
    const m = this.muzzleWorld;
    return { muzzle: [m.x, m.y, m.z], fromCamera: Math.hypot(m.x - this.camPos.x, m.y - this.camPos.y, m.z - this.camPos.z) };
  }

  get stats(): { quads: number; sprites: number; ribbons: number; chunks: number; pickups: number; tracers: number; impacts: number; shatters: number } {
    let chunks = 0;
    for (const c of this.chunks) if (c.alive) chunks++;
    let pickups = 0;
    for (const e of this.orbEntities) if (e.enabled) pickups++;
    return { quads: this.world.lastQuadCount, sprites: this.world.activeSprites, ribbons: this.world.activeRibbons, chunks, pickups, tracers: this.tracers, impacts: this.impacts, shatters: this.shatters };
  }

  clear(): void {
    this.world.clear();
    for (const c of this.chunks) {
      c.alive = false;
      c.entity.enabled = false;
    }
    for (const r of this.rings) r.alive = false;
    this.flash = 0;
  }

  // ---------------------------------------------------------------- events

  private onEvent(e: FeedbackEvent, gameplay: Gameplay): void {
    switch (e.type) {
      case 'shot': {
        this.flash = 1;
        this.flashRoll = this.rng.range(0, 360);
        const muzzle = this.muzzleWorld;
        for (const p of e.record.pellets) {
          this.tracer(muzzle, p.point, p.distance, gameplay);
          // Enemy hits get species ichor from CombatFx (driven by the resolved damage event).
          if (p.hit && p.targetKind !== 'enemy') this.impact(p.point, p.normal, p.layer, p.targetKind === 'deposit');
        }
        break;
      }
      case 'miningTick': {
        if (e.targetId) {
          this.sparks(e.point, e.normal, 7, CYAN, 4.2, 0.32, 0.06);
          this.world.spawn({ x: e.point.x, y: e.point.y, z: e.point.z, life: 0.12, size: 0.55, grow: 1.4, r: 0.4, g: 1, b: 1 });
        } else {
          this.sparks(e.point, e.normal, 4, [1, 0.6, 0.3], 3.2, 0.25, 0.05);
          this.dust(e.point, e.normal, 2);
        }
        break;
      }
      case 'depositHit':
        this.deposits.hit(e.id, e.sourceKind === 'mining' ? 0.45 : 1);
        break;
      case 'depositStage': {
        const rec = gameplay.deposits.get(e.id);
        if (rec) this.burst(rec.centre, rec.up, e.stage === 1 ? 10 : 16, 3.4);
        break;
      }
      case 'depositShatter': {
        const rec = gameplay.deposits.get(e.info.depositId);
        if (rec) this.shatter(rec.base, rec.centre, rec.up, rec.height, rec.tier === 'rare' ? 1.5 : rec.tier === 'rich' ? 1.25 : 1);
        break;
      }
      default:
        break;
    }
  }

  private tracer(muzzle: V3, hitPoint: V3, eyeDistance: number, gameplay: Gameplay): void {
    // Hugging a wall: the muzzle may be past the surface; never draw a tracer through it.
    if (eyeDistance < 1.1) return;
    const C = this.planet.collision;
    const dx = hitPoint.x - muzzle.x, dy = hitPoint.y - muzzle.y, dz = hitPoint.z - muzzle.z;
    const len = Math.hypot(dx, dy, dz);
    if (!(len > 0.3)) return;
    const dir = v3(dx / len, dy / len, dz / len);
    C.raycast(muzzle, dir, Math.max(0, len - 0.05), SOLID_MASK, this.ray);
    const end = this.ray.hit ? this.ray.point : hitPoint;
    // Short leading streak travelling to the target (visual lifetime 0.05–0.08 s).
    this.world.ribbon(muzzle, end, 0.02, 0.04, TRACER[0], TRACER[1], TRACER[2], 0.08, 1);
    this.tracers++;
    void gameplay;
  }

  private impact(p: V3, n: V3, layer: number, crystal: boolean): void {
    this.impacts++;
    this.world.spawn({ x: p.x + n.x * 0.03, y: p.y + n.y * 0.03, z: p.z + n.z * 0.03, life: 0.07, size: 0.42, grow: 1.6, r: 1, g: 0.85, b: 0.6 });
    if (crystal) {
      this.sparks(p, n, 8, CYAN, 4.5, 0.35, 0.065);
    } else if (layer === CollisionLayer.TERRAIN) {
      this.sparks(p, n, 4, [1, 0.62, 0.3], 4.0, 0.22, 0.05);
      this.dust(p, n, 4);
    } else {
      this.sparks(p, n, 7, [1, 0.66, 0.32], 5.0, 0.28, 0.055);
      this.dust(p, n, 2);
    }
  }

  private sparks(p: ReadonlyV3, n: ReadonlyV3, count: number, c: readonly [number, number, number], speed: number, life: number, size: number): void {
    const r = this.rng;
    for (let i = 0; i < count; i++) {
      const s = speed * r.range(0.4, 1);
      const vx = n.x * 0.8 + r.range(-0.7, 0.7), vy = n.y * 0.8 + r.range(-0.7, 0.7), vz = n.z * 0.8 + r.range(-0.7, 0.7);
      const l = Math.hypot(vx, vy, vz) || 1;
      this.world.spawn({ x: p.x, y: p.y, z: p.z, vx: (vx / l) * s, vy: (vy / l) * s, vz: (vz / l) * s, life: life * r.range(0.6, 1.2), size: size * r.range(0.7, 1.2), grow: 0.4, r: c[0], g: c[1], b: c[2], gravity: 9, drag: 1.5 });
    }
  }

  private dust(p: ReadonlyV3, n: ReadonlyV3, count: number): void {
    const r = this.rng;
    for (let i = 0; i < count; i++) {
      this.world.spawn({ x: p.x + n.x * 0.05, y: p.y + n.y * 0.05, z: p.z + n.z * 0.05, vx: n.x * 0.6 + r.range(-0.3, 0.3), vy: n.y * 0.6 + r.range(-0.3, 0.3), vz: n.z * 0.6 + r.range(-0.3, 0.3), life: r.range(0.35, 0.6), size: r.range(0.16, 0.26), grow: 2.2, r: 0.13, g: 0.12, b: 0.13, drag: 3 });
    }
  }

  private burst(c: ReadonlyV3, up: ReadonlyV3, count: number, speed: number): void {
    const r = this.rng;
    for (let i = 0; i < count; i++) {
      const vx = r.range(-1, 1) + up.x * 0.6, vy = r.range(-1, 1) + up.y * 0.6, vz = r.range(-1, 1) + up.z * 0.6;
      const l = Math.hypot(vx, vy, vz) || 1;
      const s = speed * r.range(0.4, 1);
      this.world.spawn({ x: c.x, y: c.y, z: c.z, vx: (vx / l) * s, vy: (vy / l) * s, vz: (vz / l) * s, life: r.range(0.3, 0.55), size: r.range(0.05, 0.09), grow: 0.5, r: CYAN[0], g: CYAN[1], b: CYAN[2], gravity: 8, drag: 1.2 });
    }
  }

  private shatter(base: V3, centre: V3, up: V3, height: number, scale: number): void {
    this.shatters++;
    const r = this.rng;
    // Flash + crystalline burst.
    this.world.spawn({ x: centre.x, y: centre.y, z: centre.z, life: 0.22, size: 2.4 * scale, grow: 1.5, r: 0.5, g: 1, b: 1, hold: 0.2 });
    this.burst(centre, up, Math.round(26 * scale), 5.5 * scale);
    // Tumbling chunks along the tangent plane.
    const t1 = v3();
    const t2 = v3();
    tangent(up, t1, t2);
    const n = Math.round(10 * scale);
    for (let i = 0; i < n; i++) {
      const c = this.chunks.find((k) => !k.alive) ?? this.chunks[i % this.chunks.length]!;
      const a = r.range(0, Math.PI * 2);
      const ts = r.range(2.2, 4.4) * scale;
      const us = r.range(2.2, 4.0);
      const h = r.range(0.15, 0.8) * height;
      c.pos.set(base.x + up.x * h, base.y + up.y * h, base.z + up.z * h);
      c.vel.set(
        (t1.x * Math.cos(a) + t2.x * Math.sin(a)) * ts + up.x * us,
        (t1.y * Math.cos(a) + t2.y * Math.sin(a)) * ts + up.y * us,
        (t1.z * Math.cos(a) + t2.z * Math.sin(a)) * ts + up.z * us,
      );
      c.axis.set(r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)).normalize();
      c.spin = r.range(6, 14) * (r.chance(0.5) ? 1 : -1);
      c.angle = r.range(0, 360);
      c.age = 0;
      c.life = r.range(1.1, 1.6);
      c.size = r.range(0.45, 0.85) * scale;
      c.bounced = false;
      c.alive = true;
      c.entity.enabled = true;
    }
    // Expanding ring on the ground.
    const ring = this.rings.find((k) => !k.alive) ?? this.rings[0]!;
    copyTo(ring.centre, base.x + up.x * 0.08, base.y + up.y * 0.08, base.z + up.z * 0.08);
    copyTo(ring.up, up.x, up.y, up.z);
    copyTo(ring.t1, t1.x, t1.y, t1.z);
    copyTo(ring.t2, t2.x, t2.y, t2.z);
    ring.age = 0;
    ring.life = 0.55;
    ring.radius = 3.2 * scale;
    ring.alive = true;
  }

  // ---------------------------------------------------------------- per-frame

  private updateBeam(dt: number, gameplay: Gameplay): void {
    const m = gameplay.mining;
    const target = m.active ? 1 : 0;
    this.beamFade += (target - this.beamFade) * Math.min(1, dt * (m.active ? 25 : 14));
    if (!m.active && this.beamFade < 0.02) {
      this.beamOn = false;
      return;
    }
    this.beamOn = true;
    const a = this.emitterWorld;
    const b = m.beam.hit ? m.beam.point : m.beam.point;
    if (!m.active && !m.beam.hit) return;
    const f = this.beamFade;
    const t = this.time;
    const rm = this.reducedMotion;
    // Soft glow.
    this.world.segment(a, b, 0.09 * f, 0.34 * f, 0.08 * f, 0.4 * f, 0.45 * f);
    // Segmented core with travelling jitter.
    const N = 7;
    let px = a.x, py = a.y, pz = a.z;
    const ux = this.camUp.x, uy = this.camUp.y, uz = this.camUp.z;
    const rx = this.camRight.x, ry = this.camRight.y, rz = this.camRight.z;
    for (let i = 1; i <= N; i++) {
      const k = i / N;
      const amp = i === N ? 0 : (rm ? 0.004 : 0.022) * Math.sin(k * Math.PI);
      const j1 = Math.sin(t * 47 + i * 2.1) * amp;
      const j2 = Math.cos(t * 39 + i * 1.7) * amp;
      const qx = a.x + (b.x - a.x) * k + ux * j1 + rx * j2;
      const qy = a.y + (b.y - a.y) * k + uy * j1 + ry * j2;
      const qz = a.z + (b.z - a.z) * k + uz * j1 + rz * j2;
      const pulse = 0.85 + 0.15 * Math.sin(t * 30 - i * 1.3);
      this.world.segment(v3(px, py, pz), v3(qx, qy, qz), 0.03 * f, 0.03 * f, 0.55 * f * pulse, 1 * f * pulse, 1 * f * pulse);
      px = qx; py = qy; pz = qz;
    }
    // End flare (hit) — one short-lived sprite per frame.
    if (m.beam.hit && dt > 0) this.world.spawn({ x: b.x, y: b.y, z: b.z, life: 0.05, size: 0.38 + 0.08 * Math.sin(t * 40), r: 0.45, g: 1, b: 1 });
  }

  private updateChunks(dt: number): void {
    const C = this.planet.collision;
    const cx = this.planet.spec.center.x, cy = this.planet.spec.center.y, cz = this.planet.spec.center.z;
    const p = v3();
    for (const c of this.chunks) {
      if (!c.alive) continue;
      c.age += dt;
      if (c.age >= c.life) {
        c.alive = false;
        c.entity.enabled = false;
        continue;
      }
      if (dt > 0) {
        let gx = cx - c.pos.x, gy = cy - c.pos.y, gz = cz - c.pos.z;
        const gl = Math.hypot(gx, gy, gz) || 1;
        gx /= gl; gy /= gl; gz /= gl;
        c.vel.x += gx * 12 * dt; c.vel.y += gy * 12 * dt; c.vel.z += gz * 12 * dt;
        c.pos.x += c.vel.x * dt; c.pos.y += c.vel.y * dt; c.pos.z += c.vel.z * dt;
        copyTo(p, c.pos.x, c.pos.y, c.pos.z);
        const h = C.terrainHeightAbove(p);
        if (h < 0.06) {
          // Land: push out, kill the radial part, slide along the tangent plane with friction.
          c.pos.x -= gx * (0.06 - h); c.pos.y -= gy * (0.06 - h); c.pos.z -= gz * (0.06 - h);
          const vr = -(c.vel.x * gx + c.vel.y * gy + c.vel.z * gz);
          if (vr < 0) {
            const bounce = c.bounced ? 0 : 0.35;
            c.vel.x += gx * vr * (1 + bounce); c.vel.y += gy * vr * (1 + bounce); c.vel.z += gz * vr * (1 + bounce);
            c.bounced = true;
          }
          const k = Math.max(0, 1 - 4 * dt);
          c.vel.mulScalar(k);
          c.spin *= Math.max(0, 1 - 3 * dt);
        }
        c.angle += c.spin * dt * 57.3;
      }
      const shrink = c.age > c.life - 0.35 ? Math.max(0, (c.life - c.age) / 0.35) : 1;
      const s = c.size * shrink;
      c.entity.setPosition(c.pos);
      this.q.setFromAxisAngle(c.axis, c.angle);
      c.entity.setRotation(this.q);
      c.entity.setLocalScale(s, s, s);
    }
  }

  private updateRings(dt: number): void {
    for (const r of this.rings) {
      if (!r.alive) continue;
      r.age += dt;
      if (r.age >= r.life) {
        r.alive = false;
        continue;
      }
      const t = r.age / r.life;
      const e = 1 - (1 - t) * (1 - t);
      const rad = 0.3 + (r.radius - 0.3) * e;
      const f = (1 - t) * (1 - t * 0.3);
      const N = 28;
      let prev: V3 | null = null;
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        const ca = Math.cos(a) * rad, sa = Math.sin(a) * rad;
        const p = v3(r.centre.x + r.t1.x * ca + r.t2.x * sa, r.centre.y + r.t1.y * ca + r.t2.y * sa, r.centre.z + r.t1.z * ca + r.t2.z * sa);
        // Keep the ring hugging the curved ground.
        const C = this.planet.collision;
        const h = C.terrainHeightAbove(p);
        const up = C.upAt(p, v3());
        p.x += up.x * (0.1 - h); p.y += up.y * (0.1 - h); p.z += up.z * (0.1 - h);
        if (prev) this.world.segment(prev, p, 0.16 * f, 0.16 * f, 0.35 * f, 1 * f, 1 * f);
        prev = p;
      }
    }
  }

  private updatePickups(dt: number, gameplay: Gameplay): void {
    const pool = gameplay.pickups.pool;
    const rm = this.reducedMotion;
    for (let i = 0; i < this.orbEntities.length; i++) {
      const e = this.orbEntities[i]!;
      const p = pool[i];
      if (!p || p.state === 'inactive') {
        if (e.enabled) e.enabled = false;
        this.orbKinds[i] = null;
        continue;
      }
      if (this.orbKinds[i] !== p.kind) {
        this.orbKinds[i] = p.kind;
        const mis = e.render?.meshInstances;
        if (mis) {
          mis[0]!.visible = p.kind === 'currency';
          mis[1]!.visible = p.kind === 'health';
        }
        for (const t of this.orbTrail[i]!) t.set(p.pos.x, p.pos.y, p.pos.z);
      }
      e.enabled = true;
      const bob = p.state === 'free' && p.grounded && !rm ? Math.sin(this.time * 2.6 + p.phase) * 0.06 : 0;
      const c = this.planet.spec.center;
      let ux = p.pos.x - c.x, uy = p.pos.y - c.y, uz = p.pos.z - c.z;
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul; uy /= ul; uz /= ul;
      const x = p.pos.x + ux * bob, y = p.pos.y + uy * bob, z = p.pos.z + uz * bob;
      e.setPosition(x, y, z);
      // Spin about the local up.
      this.tmp.set(ux, uy, uz);
      this.qs.setFromAxisAngle(this.tmp, (rm ? 0 : this.time * 90) + p.phase * 57.3);
      e.setRotation(this.qs.mul(alignUp(this.q, ux, uy, uz)));
      const size = p.kind === 'currency' ? 0.8 + Math.min(0.6, p.amount / 30) : 1;
      const magnetShrink = p.state === 'magnet' ? 1 - 0.5 * p.magnetT : 1;
      e.setLocalScale(size * magnetShrink, size * magnetShrink, size * magnetShrink);
      // Halo + streak.
      const halo = p.kind === 'currency' ? CYAN : ([0.45, 1, 0.55] as [number, number, number]);
      if (dt > 0) this.world.spawn({ x, y, z, life: 0.03, size: (p.state === 'magnet' ? 0.5 : 0.62) * size, r: halo[0] * 0.55, g: halo[1] * 0.55, b: halo[2] * 0.55 });
      const trail = this.orbTrail[i]!;
      if (p.state === 'magnet') {
        // Shift history and draw a tapering streak through it.
        for (let k = trail.length - 1; k > 0; k--) trail[k]!.copy(trail[k - 1]!);
        trail[0]!.set(x, y, z);
        for (let k = 0; k < trail.length - 1; k++) {
          const fa = 1 - k / trail.length;
          this.world.segment(trail[k]!, trail[k + 1]!, 0.07 * fa, 0.07 * (fa - 0.25), halo[0] * fa, halo[1] * fa, halo[2] * fa);
        }
      } else for (const t of trail) t.set(x, y, z);
    }
  }

  /** Muzzle / emitter world positions with the viewmodel FOV reconciled to the world FOV. */
  private computeMounts(): void {
    const cam = this.camera.entity;
    this.inv.copy(cam.getWorldTransform()).invert();
    const fovW = cam.camera?.fov ?? 75;
    const k = Math.tan((fovW * Math.PI) / 360) / Math.tan((CAMERA_FX.viewmodelFovDeg * Math.PI) / 360);
    const wt = cam.getWorldTransform();
    const conv = (src: Vec3, out: V3) => {
      this.inv.transformPoint(src, this.tmp);
      this.tmp.x *= k;
      this.tmp.y *= k;
      wt.transformPoint(this.tmp, this.tmp);
      copyTo(out, this.tmp.x, this.tmp.y, this.tmp.z);
    };
    conv(this.viewmodel.muzzleMount.getPosition(), this.muzzleWorld);
    conv(this.viewmodel.miningEmitterMount.getPosition(), this.emitterWorld);
  }

  get beamVisible(): boolean {
    return this.beamOn;
  }
}

function copyTo(o: V3, x: number, y: number, z: number): V3 {
  o.x = x;
  o.y = y;
  o.z = z;
  return o;
}

function tangent(up: ReadonlyV3, t1: V3, t2: V3): void {
  const ref = Math.abs(up.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0);
  copyTo(t1, ref.y * up.z - ref.z * up.y, ref.z * up.x - ref.x * up.z, ref.x * up.y - ref.y * up.x);
  const l = Math.hypot(t1.x, t1.y, t1.z) || 1;
  copyTo(t1, t1.x / l, t1.y / l, t1.z / l);
  copyTo(t2, up.y * t1.z - up.z * t1.y, up.z * t1.x - up.x * t1.z, up.x * t1.y - up.y * t1.x);
}

/** Rotation taking +Y to (ux,uy,uz). */
function alignUp(out: Quat, ux: number, uy: number, uz: number): Quat {
  const d = uy;
  if (d > 0.99999) return out.set(0, 0, 0, 1);
  if (d < -0.99999) return out.set(1, 0, 0, 0);
  // axis = Y × u
  const ax = uz, az = -ux;
  const s = Math.sqrt((1 + d) * 2);
  return out.set(ax / s, 0, az / s, s / 2).normalize();
}

function quadUV(b: GeoBuilder, a: P3, c1: P3, c2: P3, c3: P3, col: RGBA): void {
  b.flatTri(a, c1, c2, col);
  b.flatTri(a, c2, c3, col);
}

/** UVs for `quadUV` triangles: each quad = 6 vertices (a c1 c2, a c2 c3). */
function flashUvs(vertexCount: number): Float32Array {
  const uv = new Float32Array(vertexCount * 2);
  const q = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1];
  for (let i = 0; i < vertexCount / 6; i++) uv.set(q, i * 12);
  return uv;
}

/** Mycelite orb: a faceted gem (double pyramid) with a bright core band. */
function buildOrb(): GeoBuilder {
  const b = new GeoBuilder();
  const n = 6;
  const r = 0.085;
  const h = 0.12;
  const top: P3 = [0, h, 0];
  const bot: P3 = [0, -h, 0];
  const shell = rgb('#2ad9e7', 1);
  const light = rgb('#b5ffff', 1);
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    const p0: P3 = [Math.cos(a0) * r, 0, Math.sin(a0) * r];
    const p1: P3 = [Math.cos(a1) * r, 0, Math.sin(a1) * r];
    const k = 0.8 + (i % 3) * 0.1;
    b.flatTri(p1, p0, top, shade(shell, k), shade(shell, k), light);
    b.flatTri(p0, p1, bot, shade(shell, k * 0.8), shade(shell, k * 0.8), shade(shell, 0.6));
  }
  return b;
}

/** Health pack: chunky capsule-box body with a green cross on four faces (distinct from orbs). */
function buildHealthPack(): GeoBuilder {
  const b = new GeoBuilder();
  const body = rgb('#d9dee4', 0);
  const dark = rgb('#5d646d', 0);
  const green = rgb('#46f07a', 1);
  const w = 0.13, hh = 0.1, d = 0.13;
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: RGBA) => {
    const v = (x: number, y: number, z: number): P3 => [x, y, z];
    b.flatQuad(v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1), c);
    b.flatQuad(v(x1, y0, z0), v(x0, y0, z0), v(x0, y1, z0), v(x1, y1, z0), c);
    b.flatQuad(v(x1, y0, z1), v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1), c);
    b.flatQuad(v(x0, y0, z0), v(x0, y0, z1), v(x0, y1, z1), v(x0, y1, z0), c);
    b.flatQuad(v(x0, y1, z1), v(x1, y1, z1), v(x1, y1, z0), v(x0, y1, z0), shade(c, 1.1));
    b.flatQuad(v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1), shade(c, 0.7));
  };
  box(-w, -hh, -d, w, hh, d, body);
  box(-w * 1.04, -hh * 0.35, -d * 1.04, w * 1.04, -hh * 0.15, d * 1.04, dark);
  // Crosses: thin raised slabs on ±X and ±Z faces and the top.
  const t = 0.012, a = 0.075, s = 0.025;
  box(-a, -s, d, a, s, d + t, green);
  box(-s, -a, d, s, a, d + t, green);
  box(-a, -s, -d - t, a, s, -d, green);
  box(-s, -a, -d - t, s, a, -d, green);
  box(w, -s, -a, w + t, s, a, green);
  box(w, -a, -s, w + t, a, s, green);
  box(-w - t, -s, -a, -w, s, a, green);
  box(-w - t, -a, -s, -w, a, s, green);
  box(-a, hh, -s, a, hh + t, s, green);
  box(-s, hh, -a, s, hh + t, a, green);
  return b;
}
