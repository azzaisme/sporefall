/**
 * ContractView — what the player sees of the contract (spec §9, §12.3 heart / industry rows, §12.4
 * heart bullet). Render-only: reads the Contract's authoritative state + its events every frame.
 *
 * Hearts (one per heart world, parented to the run root so they stay visible from orbit — with a
 * steady pink halo — not only inside the planet's full-detail view):
 *  - shielded: dark root cage with pulsing luminous seams, a translucent membrane around the core,
 *    shield arcs crackling from each living tendril into the membrane, slow organic breath;
 *  - a tendril hit flashes its sac; a cut tendril bursts and lies grey and limp;
 *  - shield break: the membrane bulges and shatters into bright shards, the core brightens;
 *  - encounter: the arena edge is painted on the ground, wave telegraphs pulse it, the core beats;
 *  - channel / harvest: bright fragments stream from the core into the player; on completion a
 *    flash, the core is consumed and the cage dries to a grey husk with a shrivelled core.
 * Extraction (Last Light): the beacon (dim offline; warm, pulsing and topped by a light pillar once
 * active), the 2 s radio burst, the painted landing zone with a countdown progress ring, the shuttle
 * descending on its thrusters, landing dust and the ramp lowering. A plain fallback hull is used if
 * the detailed shuttle build fails (boarding never depends on art).
 */
import { BLEND_ADDITIVE, Color, CULLFACE_NONE, Entity, LIGHTFALLOFF_LINEAR, MeshInstance, Quat, StandardMaterial, Vec3, type AppBase } from 'playcanvas';
import type { WarmMaterial } from '../scene/ShaderWarmup';
import type { ResourceScope } from '../app/ResourceScope';
import type { Contract, ContractEvent } from '../app/Contract';
import type { Gameplay } from '../app/Gameplay';
import type { WorldId } from '../config/world';
import { createMesh } from '../art/MeshFactory';
import { buildHeartModel, buildTendril } from '../art/HeartModel';
import { buildBeaconModel, buildFallbackShuttle, buildShuttleModel, type ModelParts, type ShuttleParts } from '../art/ExtractionModels';
import type { GeoBuilder, P3 } from '../art/GeoBuilder';
import { qFromBasis, quat } from '../math/quat';
import { cross, normalize, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { mulberry32 } from '../math/seededRandom';
import type { PlanetData } from '../world/Planet';
import type { CollisionWorld } from '../world/CollisionWorld';
import { BEACON_DIMENSIONS, HEART_DIMENSIONS, type BeaconFrame, type HeartFrame } from '../world/ContractSites';
import { FxBatch } from './FxBatch';
import { GroundDecals } from './GroundDecals';
import type { RadialCamera } from '../player/RadialCamera';
import { applySurface, type SurfaceName } from '../art/Surfaces';

const PINK: [number, number, number] = [0.84, 0.29, 0.54];
const PINK_HOT: [number, number, number] = [1, 0.71, 0.84];
const WARM: [number, number, number] = [1, 0.62, 0.26];
const WARM_HOT: [number, number, number] = [1, 0.86, 0.6];
const ARENA_RADIUS = 9;

function vcMaterial(name: string, surface: SurfaceName, scope: ResourceScope, emissive = false): StandardMaterial {
  const m = new StandardMaterial();
  m.name = name;
  m.diffuse = new Color(1, 1, 1);
  m.diffuseVertexColor = true;
  m.vertexColorGamma = true;
  applySurface(m, surface);
  if (emissive) {
    m.emissive = new Color(1, 1, 1);
    m.emissiveVertexColor = true;
    m.emissiveVertexColorChannel = 'rgb';
    m.emissiveIntensity = 1;
  }
  m.update();
  scope.own(m);
  return m;
}

/** Frame basis → quaternion (model +Z = facing, +Y = up). */
function frameRotation(up: ReadonlyV3, facing: ReadonlyV3): Quat {
  const x = normalize(v3(), cross(v3(), up, facing));
  const q = qFromBasis(quat(), x, up, facing);
  return new Quat(q.x, q.y, q.z, q.w);
}

interface LocalFrame {
  readonly base: ReadonlyV3;
  readonly x: V3;
  readonly up: ReadonlyV3;
  readonly z: ReadonlyV3;
}

function toLocal(f: LocalFrame, p: ReadonlyV3): P3 {
  const dx = p.x - f.base.x, dy = p.y - f.base.y, dz = p.z - f.base.z;
  return [dx * f.x.x + dy * f.x.y + dz * f.x.z, dx * f.up.x + dy * f.up.y + dz * f.up.z, dx * f.z.x + dy * f.z.y + dz * f.z.z];
}

function render(entity: Entity, parts: readonly { geo: GeoBuilder; material: StandardMaterial }[], app: AppBase, scope: ResourceScope, shadows = true): void {
  const mis: MeshInstance[] = [];
  for (const p of parts) if (p.geo.triangleCount > 0) mis.push(new MeshInstance(createMesh(app.graphicsDevice, p.geo.build(), scope), p.material));
  entity.addComponent('render', { meshInstances: mis, castShadows: shadows, receiveShadows: true });
}

interface TendrilVisual {
  readonly alive: Entity;
  readonly dead: Entity;
  readonly node: V3;
  readonly tip: V3;
  flash: number;
}

interface HeartVisual {
  readonly worldId: WorldId;
  readonly frame: HeartFrame;
  readonly root: Entity;
  readonly cage: Entity;
  readonly core: Entity;
  readonly membrane: Entity;
  readonly husk: Entity;
  readonly tendrils: TendrilVisual[];
  readonly glow: StandardMaterial;
  readonly membraneMat: StandardMaterial;
  time: number;
  /** Membrane collapse animation (−1 = none). */
  shatter: number;
  flash: number;
  telegraph: number;
  harvested: boolean;
}

interface BeaconVisual {
  readonly frame: BeaconFrame;
  readonly root: Entity;
  readonly glow: StandardMaterial;
  readonly shuttle: Entity;
  readonly ramp: Entity;
  readonly shuttleGlow: StandardMaterial;
  readonly fallback: boolean;
  radio: number;
  landedAge: number;
  dust: boolean;
}

export class ContractView {
  readonly root: Entity;
  readonly fx: FxBatch;
  readonly decals: GroundDecals;
  private readonly hearts = new Map<WorldId, HeartVisual>();
  /** Expanding halos after a harvest: the harvested world first, then each world by hop (spec §8.4). */
  private readonly pulses: { centre: V3; radius: number; delay: number; age: number }[] = [];
  /** Belt worlds (centre, radius, hop distance from a world) for the harvest pulse. */
  worlds: { id: WorldId; centre: V3; radius: number }[] = [];
  hops: ((from: WorldId) => Map<WorldId, number>) | null = null;
  beacon: BeaconVisual | null = null;
  private readonly matte: StandardMaterial;
  private readonly rng = mulberry32(0xc0de);
  private time = 0;
  private readonly camPos = new Vec3();
  private readonly camRight = new Vec3();
  private readonly camUp = new Vec3();
  reducedMotion = false;
  /** Test hook: build the plain fallback shuttle (asset-failure path). */
  static forceShuttleFallback = false;
  /** The escape cinematic owns the shuttle transform while true. */
  shuttleExternal = false;
  readonly stats = { hearts: 0, heartTriangles: 0, beaconTriangles: 0, shuttleTriangles: 0, shuttleFallback: false, fragments: 0, shatters: 0 };

  constructor(private readonly app: AppBase, private readonly scope: ResourceScope, parent: Entity, private readonly camera: RadialCamera, collision: CollisionWorld) {
    this.root = scope.own(new Entity('contract'));
    parent.addChild(this.root);
    this.fx = new FxBatch(app, scope, this.root, 'contract', 1400, 1.6);
    this.decals = new GroundDecals(app, scope, this.root, collision, 400);
    this.matte = vcMaterial('contract-matte', 'rock', scope);
    // One local light for the heart the player is at (spec §12.2: "local point light for heart …
    // only if affordable" — a single unshadowed omni, moved to the active heart).
    this.heartLight = new Entity('heart-light');
    this.heartLight.addComponent('light', { type: 'omni', color: new Color(1, 0.42, 0.68), intensity: 1, range: 6.5, castShadows: false, falloffMode: LIGHTFALLOFF_LINEAR });
    this.heartLight.enabled = false;
    this.root.addChild(this.heartLight);
  }

  /**
   * Chunk 19: materials of the contract visuals for the deploy-time shader warm-up — the shared
   * matte (cages, tendrils: forward + shadow) and a heart glow / shell variant (built per world
   * later, as the belt generates).
   */
  warmMaterials(): WarmMaterial[] {
    return [
      { material: this.matte, castShadows: true },
      { material: vcMaterial('warm-heart-glow', 'membrane', this.scope, true), castShadows: true },
    ];
  }

  private readonly heartLight: Entity;
  private heartLightUsed = false;

  setCollision(c: CollisionWorld): void {
    this.decals.setCollision(c);
  }

  /** A world finished generating: build its heart or the beacon/shuttle. */
  addWorld(planet: PlanetData): void {
    const id = planet.spec.id as WorldId;
    if (planet.heart && !this.hearts.has(id)) this.buildHeart(id, planet.heart);
    if (planet.beacon && !this.beacon) this.buildBeacon(planet.beacon);
  }

  private buildHeart(id: WorldId, f: HeartFrame): void {
    const app = this.app;
    const scope = this.scope;
    const parts = buildHeartModel(id.charCodeAt(0) * 31 + 7);
    const glow = vcMaterial(`heart-glow-${id}`, 'membrane', scope, true);
    const shell = vcMaterial(`heart-shell-${id}`, 'membrane', scope, true);
    shell.emissiveIntensity = 0.55;
    shell.update();
    const membraneMat = new StandardMaterial();
    membraneMat.name = `heart-membrane-${id}`;
    membraneMat.useLighting = false;
    membraneMat.useFog = false;
    membraneMat.diffuse = new Color(0, 0, 0);
    membraneMat.emissive = new Color(1, 1, 1);
    membraneMat.emissiveVertexColor = true;
    membraneMat.emissiveVertexColorChannel = 'rgb';
    membraneMat.emissiveIntensity = 0.35;
    membraneMat.blendType = BLEND_ADDITIVE;
    membraneMat.depthWrite = false;
    membraneMat.cull = CULLFACE_NONE;
    membraneMat.update();
    scope.own(membraneMat);

    const root = new Entity(`heart-${id}`);
    root.setPosition(f.base.x, f.base.y, f.base.z);
    root.setRotation(frameRotation(f.up, f.facing));
    this.root.addChild(root);
    const cage = new Entity('cage');
    render(cage, [{ geo: parts.cage, material: this.matte }, { geo: parts.seams, material: glow }], app, scope);
    root.addChild(cage);
    const core = new Entity('core');
    // Pivot at the core centre so the breath scales around it.
    core.setLocalPosition(0, HEART_DIMENSIONS.coreHeight, 0);
    const coreGeo = new Entity('core-geo');
    coreGeo.setLocalPosition(0, -HEART_DIMENSIONS.coreHeight, 0);
    render(coreGeo, [{ geo: parts.shell, material: shell }, { geo: parts.inner, material: glow }], app, scope, false);
    core.addChild(coreGeo);
    root.addChild(core);
    const membrane = new Entity('membrane');
    membrane.setLocalPosition(0, HEART_DIMENSIONS.coreHeight, 0);
    const memGeo = new Entity('membrane-geo');
    memGeo.setLocalPosition(0, -HEART_DIMENSIONS.coreHeight, 0);
    render(memGeo, [{ geo: parts.membrane, material: membraneMat }], app, scope, false);
    membrane.addChild(memGeo);
    root.addChild(membrane);
    const husk = new Entity('husk');
    render(husk, [{ geo: parts.cageHusk, material: this.matte }, { geo: parts.coreHusk, material: this.matte }], app, scope);
    husk.enabled = false;
    root.addChild(husk);

    const lf: LocalFrame = { base: f.base, x: normalize(v3(), cross(v3(), f.up, f.facing)), up: f.up, z: f.facing };
    const tendrils: TendrilVisual[] = [];
    let tris = parts.triangleCount;
    for (const t of f.tendrils) {
      const path = t.path.map((p) => toLocal(lf, p));
      const node = toLocal(lf, t.node);
      const g = buildTendril(path, node);
      const alive = new Entity(`tendril-${t.index}`);
      render(alive, [{ geo: g.body, material: this.matte }, { geo: g.vein, material: glow }, { geo: g.bulb, material: glow }], app, scope);
      root.addChild(alive);
      const dead = new Entity(`tendril-${t.index}-dead`);
      render(dead, [{ geo: g.dead, material: this.matte }], app, scope);
      dead.enabled = false;
      root.addChild(dead);
      const last = t.path[t.path.length - 1]!;
      tendrils.push({ alive, dead, node: v3(t.node.x, t.node.y, t.node.z), tip: v3(last.x, last.y, last.z), flash: 0 });
      tris += g.body.triangleCount + g.vein.triangleCount + g.bulb.triangleCount;
    }
    this.hearts.set(id, { worldId: id, frame: f, root, cage, core, membrane, husk, tendrils, glow, membraneMat, time: this.rng() * 10, shatter: -1, flash: 0, telegraph: 0, harvested: false });
    this.stats.hearts++;
    this.stats.heartTriangles = Math.max(this.stats.heartTriangles, tris);
  }

  private buildBeacon(f: BeaconFrame): void {
    const app = this.app;
    const scope = this.scope;
    const glow = vcMaterial('beacon-glow', 'glass', scope, true);
    const parts = buildBeaconModel();
    const root = new Entity('last-light-beacon');
    root.setPosition(f.base.x, f.base.y, f.base.z);
    root.setRotation(frameRotation(f.up, f.facing));
    render(root, [{ geo: parts.matte, material: this.matte }, { geo: parts.glow, material: glow }], app, scope);
    this.root.addChild(root);
    let sp: ShuttleParts;
    try {
      if (ContractView.forceShuttleFallback) throw new Error('forced shuttle fallback (test)');
      sp = buildShuttleModel();
    } catch {
      sp = buildFallbackShuttle();
    }
    const shuttleGlow = vcMaterial('shuttle-glow', 'glass', scope, true);
    const shuttle = new Entity('extraction-shuttle');
    const hullE = new Entity('hull');
    const addParts = (e: Entity, p: ModelParts) => render(e, [{ geo: p.matte, material: this.matte }, { geo: p.glow, material: shuttleGlow }], app, scope);
    addParts(hullE, sp.hull);
    shuttle.addChild(hullE);
    const ramp = new Entity('ramp');
    ramp.setLocalPosition(sp.hinge[0], sp.hinge[1], sp.hinge[2]);
    addParts(ramp, sp.ramp);
    shuttle.addChild(ramp);
    // Hull model +X along the hull axis, +Z toward the ramp (beacon) side.
    const q = qFromBasis(quat(), f.hullAxis, f.landingUp, f.rampDir);
    shuttle.setRotation(new Quat(q.x, q.y, q.z, q.w));
    shuttle.setPosition(f.landing.x, f.landing.y, f.landing.z);
    shuttle.enabled = false;
    this.root.addChild(shuttle);
    this.beacon = { frame: f, root, glow, shuttle, ramp, shuttleGlow, fallback: sp.fallback, radio: 0, landedAge: -1, dust: false };
    this.stats.beaconTriangles = parts.triangleCount;
    this.stats.shuttleTriangles = sp.hull.triangleCount + sp.ramp.triangleCount;
    this.stats.shuttleFallback = sp.fallback;
  }

  // ---------------------------------------------------------------- per frame

  update(dt: number, contract: Contract, events: readonly ContractEvent[], eye: ReadonlyV3, gameplay: Gameplay): void {
    this.time += dt;
    for (const e of events) this.onEvent(e, eye);
    this.heartLightUsed = false;
    const hs = contract.hearts;
    for (const [id, h] of this.hearts) {
      const rec = hs.hearts.get(id);
      if (!rec) continue;
      this.updateHeart(dt, h, rec.state.encounterStatus, rec.state.tendrilsDestroyed, hs.encounter?.heart === rec ? hs.encounter : null, eye, gameplay.planet.spec.id === id && !gameplay.detached);
    }
    if (this.heartLight.enabled !== this.heartLightUsed) this.heartLight.enabled = this.heartLightUsed;
    if (this.beacon) this.updateBeacon(dt, this.beacon, contract, gameplay);
    const cam = this.camera.entity;
    this.camPos.copy(cam.getPosition());
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i]!;
      p.age += dt;
      const t = (p.age - p.delay) / 2.2;
      if (t >= 1) {
        this.pulses.splice(i, 1);
        continue;
      }
      if (t < 0) continue;
      const k = (this.reducedMotion ? 0.5 : Math.sin(t * Math.PI)) * (p.delay === 0 ? 0.6 : 0.35);
      this.halo(p.centre, p.radius * (2 + 2.4 * t), k, this.camPos);
    }
    const wt = cam.getWorldTransform();
    wt.getX(this.camRight).normalize();
    wt.getY(this.camUp).normalize();
    this.fx.update(dt, this.camPos, this.camRight, this.camUp);
    this.decals.flush();
  }

  private onEvent(e: ContractEvent, eye: ReadonlyV3): void {
    if (e.type === 'heart') {
      const ev = e.ev;
      const h = this.hearts.get(ev.worldId);
      if (!h) return;
      switch (ev.type) {
        case 'tendrilHit': {
          const t = h.tendrils.find((x) => Math.hypot(x.node.x - ev.position.x, x.node.y - ev.position.y, x.node.z - ev.position.z) < 1.2);
          if (t) t.flash = 1;
          break;
        }
        case 'tendrilCut':
          this.burst(ev.position, ev.up, PINK_HOT, 22, 4.5, 0.9);
          this.burst(ev.position, ev.up, [0.45, 0.4, 0.42], 10, 2.2, 1.2);
          break;
        case 'shieldBreak':
          h.shatter = 0;
          h.flash = 1;
          this.stats.shatters++;
          this.burst(ev.position, ev.up, PINK_HOT, 48, 7, 1.1);
          this.burst(ev.position, ev.up, PINK, 30, 4, 1.4);
          break;
        case 'waveTelegraph':
          h.telegraph = ev.seconds;
          break;
        case 'harvest': {
          h.flash = 1.5;
          // Visible world pulse leaving the harvested world, distant worlds answering hop by hop.
          const hops = this.hops?.(ev.worldId);
          for (const w of this.worlds) {
            const hop = w.id === ev.worldId ? 0 : (hops?.get(w.id) ?? 3);
            this.pulses.push({ centre: w.centre, radius: w.radius, delay: hop * 1.1, age: 0 });
          }
          for (let i = 0; i < 46; i++) this.fragment(ev.position, eye, 1.3 + this.rng() * 0.6);
          this.burst(ev.position, ev.up, PINK_HOT, 40, 6, 0.8);
          break;
        }
        case 'abort':
          h.telegraph = 0;
          break;
        case 'relocate':
          this.burst(ev.position, this.upAt(h, ev.position), [0.55, 0.45, 0.3], 14, 2.4, 0.9);
          break;
        default:
          break;
      }
    } else if (e.type === 'extraction') {
      const b = this.beacon;
      if (!b) return;
      if (e.ev.type === 'arming') b.radio = 2;
      else if (e.ev.type === 'shuttleLanded') {
        b.landedAge = 0;
        this.burst(e.ev.position, e.ev.up, [0.75, 0.68, 0.6], 40, 5, 1.6);
      }
    }
  }

  private upAt(h: HeartVisual, _p: ReadonlyV3): V3 {
    return v3(h.frame.up.x, h.frame.up.y, h.frame.up.z);
  }

  private burst(p: ReadonlyV3, up: ReadonlyV3, c: readonly [number, number, number], n: number, speed: number, life: number): void {
    const r = this.rng;
    for (let i = 0; i < n; i++) {
      const vx = (r() - 0.5) * 2, vy = (r() - 0.5) * 2, vz = (r() - 0.5) * 2;
      const l = Math.hypot(vx, vy, vz) || 1;
      const s = speed * (0.4 + r() * 0.6);
      this.fx.spawn({ x: p.x, y: p.y, z: p.z, vx: (vx / l) * s + up.x * speed * 0.4, vy: (vy / l) * s + up.y * speed * 0.4, vz: (vz / l) * s + up.z * speed * 0.4, life: life * (0.6 + r() * 0.4), size: 0.1 + r() * 0.18, grow: 1.5, r: c[0], g: c[1], b: c[2], drag: 1.6, hold: 0.25 });
    }
  }

  /** A bright fragment flying from `from` into the player (harvest / channel). */
  private fragment(from: ReadonlyV3, eye: ReadonlyV3, life: number): void {
    const r = this.rng;
    const sx = (r() - 0.5) * 0.9, sy = (r() - 0.5) * 0.9, sz = (r() - 0.5) * 0.9;
    const px = from.x + sx, py = from.y + sy, pz = from.z + sz;
    const k = 1 / life;
    this.fx.spawn({ x: px, y: py, z: pz, vx: (eye.x - px) * k + sx * 2, vy: (eye.y - py) * k + sy * 2, vz: (eye.z - pz) * k + sz * 2, life, size: 0.08 + r() * 0.12, grow: 0.6, r: PINK_HOT[0], g: PINK_HOT[1], b: PINK_HOT[2], hold: 0.7 });
    this.stats.fragments++;
  }

  private updateHeart(dt: number, h: HeartVisual, status: string, cut: readonly boolean[], enc: Contract['hearts']['encounter'], eye: ReadonlyV3, active: boolean): void {
    h.time += dt;
    const f = h.frame;
    const harvested = status === 'harvested';
    if (harvested !== h.harvested) {
      h.harvested = harvested;
      h.cage.enabled = !harvested;
      h.core.enabled = !harvested;
      h.husk.enabled = harvested;
      for (const t of h.tendrils) t.alive.enabled = false;
    }
    h.tendrils.forEach((t, i) => {
      const dead = !!cut[i];
      if (!harvested) t.alive.enabled = !dead;
      t.dead.enabled = dead;
      t.flash = Math.max(0, t.flash - dt * 5);
    });
    h.flash = Math.max(0, h.flash - dt * 1.5);
    if (harvested) {
      // Dead husk: no glow; a faint grey dust drifts now and then.
      if (active && dt > 0 && this.rng() < dt * 0.8) this.fx.spawn({ x: f.core.x, y: f.core.y - 0.4, z: f.core.z, vx: f.up.x * 0.3, vy: f.up.y * 0.3, vz: f.up.z * 0.3, life: 2.5, size: 0.25, grow: 2.5, r: 0.12, g: 0.11, b: 0.11, drag: 0.5, hold: 0.3 });
      return;
    }
    // Slow organic breath (~0.33 Hz); faster heartbeat while the encounter runs.
    const rm = this.reducedMotion;
    const breath = 0.5 + 0.5 * Math.sin(h.time * Math.PI * 2 * 0.33);
    const beat = enc ? Math.pow(0.5 + 0.5 * Math.sin(h.time * Math.PI * 2 * (enc.stage === 'channel' ? 1.6 : 1.05)), 4) : 0;
    const channel = enc && enc.stage === 'channel' ? enc.channel / 2.2 : 0;
    const shielded = status === 'shielded';
    const base = shielded ? 1.0 : 1.6;
    h.glow.emissiveIntensity = base + 0.5 * breath + 1.1 * beat + 1.2 * channel + 1.5 * h.flash;
    h.glow.update();
    if (active) {
      // Local pink light: the cage, ground roots and nearby wildlife pick up the core's glow.
      this.heartLightUsed = true;
      const c = f.core;
      this.heartLight.setPosition(c.x + f.up.x * 0.2, c.y + f.up.y * 0.2, c.z + f.up.z * 0.2);
      const L = this.heartLight.light;
      if (L) L.intensity = (shielded ? 0.9 : 1.4) + 0.35 * breath + 1.0 * beat + 1.0 * channel + 1.5 * h.flash;
    }
    const s = 1 + (rm ? 0.015 : 0.045) * breath + 0.05 * beat;
    h.core.setLocalScale(s, s, s);
    // Membrane: translucent while shielded; bulges and shatters on the shield break.
    if (h.shatter >= 0) {
      h.shatter += dt;
      const k = Math.min(1, h.shatter / 0.55);
      const ms = 1 + 0.22 * k;
      h.membrane.setLocalScale(ms, ms, ms);
      h.membraneMat.emissiveIntensity = 0.9 * (1 - k);
      h.membraneMat.update();
      if (k >= 1) {
        h.membrane.enabled = false;
        h.shatter = -1;
      }
    } else {
      h.membrane.enabled = shielded;
      if (shielded) {
        const ms = 1 + 0.025 * breath;
        h.membrane.setLocalScale(ms, ms, ms);
        h.membraneMat.emissiveIntensity = 0.2 + 0.08 * breath;
        h.membraneMat.update();
      }
    }
    // Recognisable from orbit: a steady pink halo around the core (brighter once exposed).
    const halo = (shielded ? 4.2 : 5.4) + 1.2 * breath + 2 * beat + 3 * h.flash;
    this.fx.point(f.core, halo, PINK[0] * 0.55, PINK[1] * 0.55, PINK[2] * 0.55);
    this.fx.point(f.core, halo * 0.35, PINK_HOT[0] * 0.8, PINK_HOT[1] * 0.8, PINK_HOT[2] * 0.8);
    if (!active) return;
    // Tendril sacs glow; shield arcs crackle from each living tendril into the membrane.
    for (const t of h.tendrils) {
      if (t.dead.enabled) continue;
      this.fx.point(t.node, 1.2 + 0.4 * breath + 1.6 * t.flash, PINK[0] * 0.6, PINK[1] * 0.6, PINK[2] * 0.6);
      if (shielded && dt > 0) {
        const mr = HEART_DIMENSIONS.membraneRadius;
        for (let k = 0; k < 2; k++) {
          const jitter = (this.rng() - 0.5) * 0.9;
          const toCore = v3(f.core.x - t.tip.x, f.core.y - t.tip.y, f.core.z - t.tip.z);
          const d = Math.hypot(toCore.x, toCore.y, toCore.z) || 1;
          const end = v3(f.core.x - (toCore.x / d) * mr + f.up.x * jitter, f.core.y - (toCore.y / d) * mr + f.up.y * jitter, f.core.z - (toCore.z / d) * mr + f.up.z * jitter);
          const mid = v3((t.tip.x + end.x) * 0.5 + (this.rng() - 0.5) * 0.5, (t.tip.y + end.y) * 0.5 + (this.rng() - 0.5) * 0.5, (t.tip.z + end.z) * 0.5 + (this.rng() - 0.5) * 0.5);
          this.fx.segment(t.tip, mid, 0.06, 0.05, PINK_HOT[0] * 0.8, PINK_HOT[1] * 0.8, PINK_HOT[2] * 0.8);
          this.fx.segment(mid, end, 0.05, 0.03, PINK_HOT[0] * 0.8, PINK_HOT[1] * 0.8, PINK_HOT[2] * 0.8);
        }
      }
    }
    // Encounter: the arena edge on the ground; wave telegraphs pulse it brighter.
    if (enc) {
      h.telegraph = Math.max(0, h.telegraph - dt);
      const tel = h.telegraph > 0 ? 0.5 + 0.5 * Math.sin(this.time * 18) : 0;
      const k = 0.35 + 0.65 * tel;
      this.decals.ring(f.base, f.up, ARENA_RADIUS, 0.35, PINK[0] * k, PINK[1] * k, PINK[2] * k, 48, 0.6, this.time * 0.15);
      if (tel > 0) this.decals.ring(f.base, f.up, ARENA_RADIUS + 1.4, 0.6, WARM[0] * 0.5 * tel, WARM[1] * 0.3 * tel, WARM[2] * 0.2 * tel, 48, 0.4, -this.time * 0.3);
      if (enc.stage === 'channel') this.decals.ring(f.base, f.up, HEART_DIMENSIONS.cageRadius + 2.8, 0.18, PINK_HOT[0] * 0.5, PINK_HOT[1] * 0.5, PINK_HOT[2] * 0.5, 40, 0.5, this.time * 0.6);
      // Channel: fragments stream from the core into the player.
      if (channel > 0 && dt > 0 && this.rng() < dt * 40) this.fragment(f.core, eye, 0.55 + this.rng() * 0.25);
    }
  }

  private updateBeacon(dt: number, b: BeaconVisual, contract: Contract, gameplay: Gameplay): void {
    const ex = contract.extraction;
    const f = b.frame;
    const st = ex.status;
    const on = st !== 'dormant';
    const pulse = 0.5 + 0.5 * Math.sin(this.time * Math.PI * 2 * (st === 'holdout' ? 1.2 : 0.5));
    b.radio = Math.max(0, b.radio - dt);
    const radio = b.radio > 0 ? 0.5 + 0.5 * Math.sin(this.time * 40) : 0;
    b.glow.emissiveIntensity = on ? 1.1 + 0.6 * pulse + 1.5 * radio : 0.22;
    b.glow.update();
    const top = v3(f.base.x + f.up.x * (BEACON_DIMENSIONS.mastHeight + 0.05) - f.facing.x * 0.2, f.base.y + f.up.y * (BEACON_DIMENSIONS.mastHeight + 0.05) - f.facing.y * 0.2, f.base.z + f.up.z * (BEACON_DIMENSIONS.mastHeight + 0.05) - f.facing.z * 0.2);
    if (on) {
      // Warm lamp + a light pillar readable from across the belt.
      this.fx.point(top, 2.6 + 1.2 * pulse + 3 * radio, WARM[0] * 0.7, WARM[1] * 0.7, WARM[2] * 0.7);
      const sky = v3(top.x + f.up.x * 70, top.y + f.up.y * 70, top.z + f.up.z * 70);
      this.fx.segment(top, sky, 0.9 + 0.3 * pulse, 0.15, WARM[0] * 0.35, WARM[1] * 0.3, WARM[2] * 0.22);
      this.fx.segment(top, sky, 0.3, 0.05, WARM_HOT[0] * 0.5, WARM_HOT[1] * 0.5, WARM_HOT[2] * 0.5);
      if (b.radio > 0 && dt > 0 && this.rng() < dt * 10) this.fx.spawn({ x: top.x, y: top.y, z: top.z, life: 0.6, size: 1, grow: 7, r: WARM_HOT[0] * 0.5, g: WARM_HOT[1] * 0.5, b: WARM_HOT[2] * 0.5 });
    } else this.fx.point(top, 0.9, 0.25, 0.16, 0.08);
    const here = !gameplay.detached && gameplay.planet.spec.id === ex.worldId;
    if (here && ex.engaged && st !== 'boarded') {
      // Landing zone + countdown progress ring.
      const zr = f.zoneRadius;
      const z = st === 'holdout' ? 0.55 + 0.45 * pulse : 0.6;
      this.decals.ring(f.landing, f.landingUp, zr, 0.3, WARM[0] * z, WARM[1] * z, WARM[2] * z, 48, 0.55, this.time * 0.2);
      const prog = st === 'holdout' ? 1 - ex.countdown / ex.holdoutSeconds : st === 'arming' ? 0 : 1;
      this.decals.arc(f.landing, f.landingUp, zr + 0.75, 0.45, prog, WARM_HOT[0] * 0.8, WARM_HOT[1] * 0.75, WARM_HOT[2] * 0.6, 60);
      this.decals.blob(f.landing, f.landingUp, zr * 0.9, 0.18 * z, 0.12 * z, 0.05 * z);
    }
    // Shuttle: descent on thrusters → landed → ramp lowers.
    const descent = ex.shuttleDescent;
    const show = descent > 0 || this.shuttleExternal;
    b.shuttle.enabled = show;
    if (!show) return;
    b.shuttleGlow.emissiveIntensity = 1 + 0.4 * pulse;
    b.shuttleGlow.update();
    if (this.shuttleExternal) return;
    const h = Math.pow(1 - descent, 2) * 85;
    const side = Math.pow(1 - descent, 2) * 30;
    b.shuttle.setPosition(f.landing.x + f.landingUp.x * h + f.hullAxis.x * side, f.landing.y + f.landingUp.y * h + f.hullAxis.y * side, f.landing.z + f.landingUp.z * h + f.hullAxis.z * side);
    if (descent < 1 && dt > 0) {
      for (const x of [-1.2, 0.9]) {
        const p = v3(f.landing.x + f.landingUp.x * (h + 0.4) + f.hullAxis.x * (side + x), f.landing.y + f.landingUp.y * (h + 0.4) + f.hullAxis.y * (side + x), f.landing.z + f.landingUp.z * (h + 0.4) + f.hullAxis.z * (side + x));
        this.fx.spawn({ x: p.x, y: p.y, z: p.z, vx: -f.landingUp.x * 9, vy: -f.landingUp.y * 9, vz: -f.landingUp.z * 9, life: 0.35, size: 0.6, grow: 2.5, r: WARM_HOT[0] * 0.7, g: WARM_HOT[1] * 0.6, b: WARM_HOT[2] * 0.4, drag: 1.5 });
      }
    }
    // Ramp: closed (up against the door) until the shuttle is down, then lowers over 1.2 s.
    const open = st === 'open' || st === 'boarding' || st === 'boarded' ? Math.min(1, ex.openAge / 1.2) : 0;
    const ang = -80 + (80 + 18) * (open * open * (3 - 2 * open));
    b.ramp.setLocalEulerAngles(ang, 0, 0);
  }

  /** Escape cinematic: world pose of the shuttle (null = back to the landing logic). */
  setShuttlePose(pos: ReadonlyV3, rot?: Quat): void {
    const b = this.beacon;
    if (!b) return;
    this.shuttleExternal = true;
    b.shuttle.enabled = true;
    b.shuttle.setPosition(pos.x, pos.y, pos.z);
    if (rot) b.shuttle.setRotation(rot);
  }

  /** Thruster trail behind the escaping shuttle. */
  thrust(p: ReadonlyV3, back: ReadonlyV3, strength: number): void {
    this.fx.spawn({ x: p.x, y: p.y, z: p.z, vx: back.x * 14, vy: back.y * 14, vz: back.z * 14, life: 0.5, size: 0.9 * strength, grow: 2.2, r: WARM_HOT[0] * 0.8, g: WARM_HOT[1] * 0.7, b: WARM_HOT[2] * 0.5, drag: 0.8 });
  }

  /**
   * Glow halo around a world (escape: synchronous pulse; harvest: expanding pulse). Pulled toward
   * the camera so the planet's own body does not hide the glow.
   */
  halo(p: ReadonlyV3, size: number, k: number, cam?: { x: number; y: number; z: number }): void {
    const c = cam ?? this.camPos;
    const dx = c.x - p.x, dy = c.y - p.y, dz = c.z - p.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    const off = Math.min(d * 0.5, size * 0.42);
    this.fx.point(v3(p.x + (dx / d) * off, p.y + (dy / d) * off, p.z + (dz / d) * off), size, PINK[0] * k, PINK[1] * k, PINK[2] * k);
  }

  /** A steady warm engine glint (escape: keeps the departing shuttle readable at any distance). */
  glint(p: ReadonlyV3, size: number, k: number): void {
    this.fx.point(p, size, WARM_HOT[0] * k, WARM_HOT[1] * k, WARM_HOT[2] * k);
  }
}
