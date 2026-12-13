/**
 * In-engine orbital backdrop for loading / title / briefing (spec §11.2): a dark basalt asteroid in
 * the lower-right foreground, split by luminous cyan crystal seams and crystal clusters, with pink
 * fungal filaments crawling over it and one fungal thread rising toward a neighbouring tiny planet;
 * three neighbouring worlds at different depths; the run sky (stars, nebula wisps, distant dust)
 * and a warm distant sun that rims the asteroid. The camera drifts slowly; reduced motion makes the
 * drift and the filament pulse almost static. Everything is generated once, here, from the same
 * procedural builders the worlds use (terrain sampler, crystal prisms, mushrooms, tubes) — owned by
 * the persistent GameApp scope and reused between runs (never rebuilt on restart).
 *
 * The left third of the frame is kept dark and quiet for the menu panel (chunk 13 owns the layout).
 */
import { Color, Entity, LIGHTFALLOFF_LINEAR, MeshInstance, StandardMaterial, GAMMA_SRGB, Vec3, type AppBase } from 'playcanvas';
import { PLAYER } from '../config/player';
import { BIOMES, type StrataPalette } from '../config/biomes';
import type { ResourceScope } from '../app/ResourceScope';
import { createMesh } from '../art/MeshFactory';
import { GeoBuilder, mixColor, rgb, type P3, type RGBA } from '../art/GeoBuilder';
import { crystalPrism, mushroomGeometry, parts } from '../art/ProceduralModels';
import { tube } from '../art/BiomeModels';
import { Sky } from '../art/Sky';
import { rotationWithUp } from '../art/Lighting';
import { Rng } from '../math/seededRandom';
import { normalize, v3, type V3 } from '../math/vec3';
import { TerrainSampler } from '../world/TerrainSampler';
import { buildCubeSphereGeometry } from '../world/PlanetGeometry';
import { PostFx, TONE_MAPPING, type QualityProfile } from './RenderQuality';
import { hexColor } from './materials';
import { applySurface, type SurfaceName } from '../art/Surfaces';
import { setDetailGlobals, useObjectSpace } from '../art/ShaderDetail';

const SEED = 0x51f0;
/** Asteroid orientation (degrees); it only sways slightly around this so the thread stays rooted. */
const ASTEROID_EULER: readonly [number, number, number] = [12, -25, 6];
/** Unit direction toward the sun (upper right, behind the asteroid → warm rim light). */
const SUN_DIR = normalize(v3(), v3(0.5, 0.3, -0.81));

function vcMaterial(name: string, surface: SurfaceName, scope: ResourceScope, emissive = 0): StandardMaterial {
  const m = new StandardMaterial();
  m.name = name;
  m.diffuse = new Color(1, 1, 1);
  m.diffuseVertexColor = true;
  m.vertexColorGamma = true;
  applySurface(m, surface);
  // Chunk 18: the title worlds spin and sway, so their shader detail is mesh-local.
  useObjectSpace(m);
  if (emissive > 0) {
    m.emissive = new Color(1, 1, 1);
    m.emissiveVertexColor = true;
    m.emissiveVertexColorChannel = 'rgb';
    m.emissiveIntensity = emissive;
  }
  m.update();
  scope.own(m);
  return m;
}

/** A small world: terrain sampler + strata palette → mesh, entity at `pos`. */
function world(app: AppBase, scope: ResourceScope, name: string, radius: number, seed: number, biome: string, n: number, mat: StandardMaterial, strata?: StrataPalette): { entity: Entity; sampler: TerrainSampler } {
  const b = BIOMES[biome] ?? BIOMES.S!;
  const sampler = new TerrainSampler({ radius, seed, shape: b.terrain });
  const geo = buildCubeSphereGeometry(sampler, strata ?? b.strata, n);
  const entity = new Entity(name);
  entity.addComponent('render', { meshInstances: [new MeshInstance(createMesh(app.graphicsDevice, geo, scope), mat)], castShadows: false, receiveShadows: false });
  return { entity, sampler };
}

export class TitleBackdrop {
  readonly root: Entity;
  readonly camera: Entity;
  readonly postFx: PostFx;
  private readonly asteroid: Entity;
  private readonly planets: { e: Entity; spin: number; base: Vec3; bob: number }[] = [];
  private readonly sky: Sky;
  private readonly glowMats: { m: StandardMaterial; base: number; amp: number; phase: number }[] = [];
  private readonly sun: Entity;
  private readonly fill: Entity;
  private savedAmbient: Color | null = null;
  private readonly ambient = hexColor('#4a3a72');
  private time = 0;
  reducedMotion = false;
  /** Triangles generated (diagnostics). */
  readonly triangles: number;
  /** Generation time on construction (ms; time-to-title budget §14.6). */
  readonly buildMs: number;

  constructor(private readonly app: AppBase, scope: ResourceScope) {
    const t0 = performance.now();
    this.root = scope.own(new Entity('title-backdrop'));
    app.root.addChild(this.root);
    let tris = 0;

    const terrainMat = vcMaterial('title-terrain', 'terrain', scope);
    const matte = vcMaterial('title-matte', 'rock', scope);
    const waxy = vcMaterial('title-waxy', 'waxy', scope);
    const crystalGlow = vcMaterial('title-crystal', 'crystal', scope, 0.75);
    const fungalGlow = vcMaterial('title-fungal', 'waxy', scope, 0.7);
    const propGlow = vcMaterial('title-prop-glow', 'crystal', scope, 0.6);
    this.glowMats.push({ m: crystalGlow, base: 0.75, amp: 0.12, phase: 0 }, { m: fungalGlow, base: 0.7, amp: 0.3, phase: 1.7 });

    // ---- Foreground asteroid (dark basalt, darker than the Safehaven palette).
    const R = 12;
    const strata: StrataPalette = { low: '#232a3b', high: '#5a6580', band: '#323b52', cliff: '#181d2a', fleck: '#59d8de', moss: '#3a2c4e' };
    const ast = world(app, scope, 'title-asteroid', R, SEED, 'S', 44, terrainMat, strata);
    this.asteroid = ast.entity;
    this.asteroid.setLocalPosition(0, 0, 0);
    this.root.addChild(this.asteroid);
    tris += 6 * 44 * 44 * 2;
    const s = ast.sampler;
    const rng = new Rng(SEED);
    const surf = (d: V3, lift = 0): P3 => {
      const r = s.surfaceRadius(d) + lift;
      return [d.x * r, d.y * r, d.z * r];
    };
    const dirFrom = (x: number, y: number, z: number): V3 => normalize(v3(), v3(x, y, z));
    // Bias features toward the hemisphere the camera sees (+Z, +Y, −X).
    const visibleDir = (): V3 => {
      for (;;) {
        const d = dirFrom(rng.range(-1, 0.5), rng.range(-0.2, 1), rng.range(0.1, 1));
        if (d.z > 0.2 || d.y > 0.5) return d;
      }
    };
    const surfaceGeo = parts();
    const crystalGeo = new GeoBuilder();
    const seamGeo = new GeoBuilder();
    const fungalGeo = new GeoBuilder();
    // Crystal clusters: 3–6 tapered prisms leaning out of the rock.
    const cyanShell = rgb('#1d9fb0', 0.55), cyanLight = rgb('#97ffff', 1), cyanCore = rgb('#2ad9e7', 1);
    for (let c = 0; c < 9; c++) {
      const d = visibleDir();
      const base = surf(d, -0.15);
      const count = rng.int(3, 6);
      const size = rng.range(0.6, 1.25);
      for (let k = 0; k < count; k++) {
        const lean = normalize(v3(), v3(d.x + rng.range(-0.45, 0.45), d.y + rng.range(-0.45, 0.45), d.z + rng.range(-0.45, 0.45)));
        const off: P3 = [base[0] + rng.range(-0.5, 0.5) * size, base[1] + rng.range(-0.5, 0.5) * size, base[2] + rng.range(-0.5, 0.5) * size];
        crystalPrism(crystalGeo, rng, { base: off, dir: [lean.x, lean.y, lean.z], r: rng.range(0.14, 0.3) * size, h: rng.range(0.7, 1.9) * size * (k === 0 ? 1.4 : 1), sides: rng.int(5, 6), shell: cyanShell, light: cyanLight, core: cyanCore });
      }
    }
    // Cyan crystal seams: luminous cracks wandering across the rock.
    const walk = (g: GeoBuilder, start: V3, steps: number, stepLen: number, wiggle: number, radius: (t: number) => number, color: (t: number) => RGBA, lift: number): V3 => {
      const pts: P3[] = [];
      const radii: number[] = [];
      const cols: RGBA[] = [];
      let d = v3(start.x, start.y, start.z);
      let heading = normalize(v3(), v3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        pts.push(surf(d, lift));
        radii.push(radius(t));
        cols.push(color(t));
        // Keep the heading tangent and wander.
        const k = heading.x * d.x + heading.y * d.y + heading.z * d.z;
        heading = normalize(v3(), v3(heading.x - d.x * k + rng.range(-wiggle, wiggle), heading.y - d.y * k + rng.range(-wiggle, wiggle), heading.z - d.z * k + rng.range(-wiggle, wiggle)));
        d = normalize(v3(), v3(d.x + heading.x * (stepLen / R), d.y + heading.y * (stepLen / R), d.z + heading.z * (stepLen / R)));
      }
      tube(g, { pts, radii, colors: cols, seg: 5 });
      return d;
    };
    for (let i = 0; i < 5; i++) {
      walk(seamGeo, visibleDir(), 22, 0.55, 0.35, (t) => 0.018 + 0.03 * Math.sin(t * Math.PI), (t) => mixColor(cyanShell, cyanCore, 0.4 + Math.sin(t * Math.PI) * 0.6), -0.015);
    }
    // Pink fungal filaments: branching tapered tubes crawling over the rock, with small mushrooms.
    const pinkDark = rgb('#833f91', 1), pink = rgb('#d45ba8', 1), pinkHot = rgb('#ffb6d7', 1);
    for (let i = 0; i < 8; i++) {
      const start = visibleDir();
      const end = walk(fungalGeo, start, 26, 0.45, 0.5, (t) => 0.05 * (1 - t) + 0.014, (t) => mixColor(pink, pinkDark, t * 0.8 + 0.2), 0.03);
      for (let b = 0; b < 2; b++) walk(fungalGeo, end, 10, 0.35, 0.7, (t) => 0.025 * (1 - t) + 0.01, (t) => mixColor(pink, pinkDark, 0.5 + t * 0.5), 0.02);
      if (i % 2 === 0) {
        const p = surf(start, -0.05);
        const mush = parts();
        mushroomGeometry(mush, rng, { family: 1, h: rng.range(0.7, 1.3), capR: rng.range(0.3, 0.5), colors: ['#833f91', '#d45ba8', '#f3b6dc', '#cbbfd6'], seg: 12, bend: 0.1 });
        const up = start;
        const e = new Entity('title-mushroom');
        e.setLocalPosition(p[0], p[1], p[2]);
        const look = new Vec3(p[0] + up.x, p[1] + up.y, p[2] + up.z);
        e.lookAt(look);
        e.rotateLocal(-90, 0, 0);
        const mis: MeshInstance[] = [];
        if (mush.matte.triangleCount) mis.push(new MeshInstance(createMesh(app.graphicsDevice, mush.matte.build(), scope), matte));
        if (mush.waxy.triangleCount) mis.push(new MeshInstance(createMesh(app.graphicsDevice, mush.waxy.build(), scope), waxy));
        if (mush.glow.triangleCount) mis.push(new MeshInstance(createMesh(app.graphicsDevice, mush.glow.build(), scope), propGlow));
        e.addComponent('render', { meshInstances: mis, castShadows: false, receiveShadows: false });
        this.asteroid.addChild(e);
        tris += mush.matte.triangleCount + mush.waxy.triangleCount + mush.glow.triangleCount;
      }
    }
    const nearPos = v3(-26, 30, -58);
    const addMesh = (parent: Entity, name: string, g: GeoBuilder, m: StandardMaterial) => {
      if (!g.triangleCount) return;
      const e = new Entity(name);
      e.addComponent('render', { meshInstances: [new MeshInstance(createMesh(app.graphicsDevice, g.build(), scope), m)], castShadows: false, receiveShadows: false });
      parent.addChild(e);
      tris += g.triangleCount;
    };
    addMesh(this.asteroid, 'title-crystals', crystalGeo, crystalGlow);
    addMesh(this.asteroid, 'title-seams', seamGeo, crystalGlow);
    addMesh(this.asteroid, 'title-filaments', fungalGeo, fungalGlow);
    // A fungal thread (root space) rising off the asteroid toward the nearest neighbour.
    const threadGeo = new GeoBuilder();
    {
      const d = dirFrom(-0.35, 0.9, 0.1);
      const pl = surf(d, -0.1);
      this.asteroid.setLocalEulerAngles(ASTEROID_EULER[0], ASTEROID_EULER[1], ASTEROID_EULER[2]);
      const pw = this.asteroid.getWorldTransform().transformPoint(new Vec3(pl[0], pl[1], pl[2]));
      const p0: P3 = [pw.x, pw.y, pw.z];
      const pts: P3[] = [];
      const radii: number[] = [];
      const cols: RGBA[] = [];
      const N = 40;
      const target: P3 = [nearPos.x + 5.5, nearPos.y - 3.5, nearPos.z + 2];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const sag = Math.sin(t * Math.PI) * 6;
        const tw = Math.sin(t * 17) * 0.15 * Math.sin(t * Math.PI);
        pts.push([p0[0] + (target[0] - p0[0]) * t + sag * 0.5 + tw, p0[1] + (target[1] - p0[1]) * t * (0.75 + 0.25 * t) + tw, p0[2] + (target[2] - p0[2]) * t + sag * 0.3]);
        radii.push(0.09 * (1 - Math.sin(t * Math.PI) * 0.7) + 0.025);
        cols.push(mixColor(pinkDark, pinkHot, 0.3 + 0.4 * Math.sin(t * Math.PI)));
      }
      tube(threadGeo, { pts, radii, colors: cols, seg: 6 });
    }
    addMesh(this.root, 'title-thread', threadGeo, fungalGlow);
    void surfaceGeo;

    // ---- Neighbouring tiny worlds at different depths.
    const neighbours: [string, number, number, V3][] = [
      ['G', 7, 17, nearPos],
      ['C', 10, 23, v3(-2, 52, -125)],
      ['B', 8, 31, v3(-70, 2, -175)],
    ];
    for (const [biome, r, seed, pos] of neighbours) {
      const w = world(app, scope, `title-planet-${biome}`, r, SEED + seed, biome, 22, terrainMat);
      w.entity.setLocalPosition(pos.x, pos.y, pos.z);
      this.root.addChild(w.entity);
      this.planets.push({ e: w.entity, spin: rng.range(1.2, 2.4) * (rng.next() < 0.5 ? -1 : 1), base: new Vec3(pos.x, pos.y, pos.z), bob: rng.range(0, 6) });
      tris += 6 * 22 * 22 * 2;
    }

    // ---- Sky (stars, nebula, dust, sun) shared with the run.
    this.sky = new Sky(app, scope, { seed: SEED, sunDir: SUN_DIR, zenith: '#150b26', haze: '#341a4a' });
    this.root.addChild(this.sky.root);

    // ---- Lights: warm distant sun (key + rim from behind-right), cool fill, cool ambient, and a
    // faint cyan bounce from the crystal side.
    this.sun = new Entity('title-sun');
    this.sun.addComponent('light', { type: 'directional', color: hexColor('#ffd6aa'), intensity: 2.4, castShadows: false });
    // The key comes from further round to the right than the visible disc (a deliberate cheat):
    // the asteroid gets a warm lit flank and a hot rim instead of a pure silhouette.
    this.sun.setRotation(rotationWithUp(normalize(v3(), v3(0.86, 0.38, -0.34))));
    this.root.addChild(this.sun);
    this.fill = new Entity('title-fill');
    this.fill.addComponent('light', { type: 'directional', color: hexColor('#a47ccc'), intensity: 0.5, castShadows: false, affectSpecularity: false });
    this.fill.setRotation(rotationWithUp(normalize(v3(), v3(-0.5, 0.6, 0.6))));
    this.root.addChild(this.fill);
    const bounce = new Entity('title-crystal-light');
    bounce.addComponent('light', { type: 'omni', color: hexColor('#2ad9e7'), intensity: 0.8, range: 16, castShadows: false, falloffMode: LIGHTFALLOFF_LINEAR });
    bounce.setLocalPosition(-4, 9, 12);
    this.root.addChild(bounce);

    this.camera = new Entity('title-camera');
    this.camera.addComponent('camera', {
      clearColor: new Color(0.031, 0.051, 0.114),
      fov: 50,
      nearClip: 0.1,
      farClip: PLAYER.farClip,
      toneMapping: TONE_MAPPING,
      gammaCorrection: GAMMA_SRGB,
    });
    this.root.addChild(this.camera);
    this.postFx = new PostFx(app, this.camera.camera!);
    scope.add(() => this.postFx.destroy());
    this.triangles = tris;
    this.update(0);
    this.buildMs = Math.round(performance.now() - t0);
  }

  applyQuality(p: QualityProfile): void {
    this.postFx.apply(p);
  }

  setActive(active: boolean): void {
    this.root.enabled = active;
    const scene = this.app.scene;
    if (active) {
      if (!this.savedAmbient) this.savedAmbient = scene.ambientLight.clone();
      scene.ambientLight = this.ambient;
    } else if (this.savedAmbient) {
      scene.ambientLight = this.savedAmbient;
      this.savedAmbient = null;
    }
  }

  /** Cosmetic animation in real time (independent of the run simulation). */
  update(realDt: number): void {
    if (!this.root.enabled) return;
    const rm = this.reducedMotion;
    this.time += realDt * (rm ? 0.12 : 1);
    const t = this.time;
    // Asteroid: slow tumble; neighbours spin and drift a little (parallax with the camera drift).
    this.asteroid.setLocalEulerAngles(ASTEROID_EULER[0] + Math.sin(t * 0.05) * 0.6, ASTEROID_EULER[1] + Math.sin(t * 0.04) * 0.8, ASTEROID_EULER[2]);
    for (const p of this.planets) {
      p.e.setLocalEulerAngles(10, t * p.spin, 0);
      p.e.setLocalPosition(p.base.x, p.base.y + Math.sin(t * 0.08 + p.bob) * 0.8, p.base.z);
    }
    // Camera: a slow lateral drift and breathing dolly, always looking past the asteroid's limb
    // toward the neighbours (asteroid lower right, the left third quiet for the menu).
    const cx = -11 + Math.sin(t * 0.045) * 1.6;
    const cy = 10 + Math.sin(t * 0.06) * 0.6;
    const cz = 30 + Math.sin(t * 0.035) * 1.2;
    this.camera.setLocalPosition(cx, cy, cz);
    this.camera.lookAt(-15 + Math.sin(t * 0.03) * 1.5, 13, -30);
    this.sky.follow(this.camera.getPosition());
    setDetailGlobals(this.app.graphicsDevice, { sunDir: SUN_DIR, keyDir: SUN_DIR, active: null });
    // Filaments breathe (slow, never flashing); reduced motion holds them steady.
    for (const g of this.glowMats) {
      const k = rm ? 0 : Math.sin(t * 0.9 + g.phase);
      g.m.emissiveIntensity = g.base + g.amp * k;
      g.m.update();
    }
  }
}
