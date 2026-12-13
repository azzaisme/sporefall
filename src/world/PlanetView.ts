/**
 * PlanetView — renders one generated planet with PlayCanvas: the terrain at two LODs (same
 * height function, swapped by camera distance) and every placed prop as hardware instances
 * grouped per model × material class (one draw call per group, shadow casting on the active
 * LOD). All entities, meshes, vertex buffers and materials are owned by the given scope.
 */
import { detailLevel } from '../art/Detail';
import { BoundingBox, Entity, MeshInstance, Quat, Vec3, type AppBase } from 'playcanvas';
import { buildTerminalModel } from '../art/TerminalModel';
import { qFromBasis, quat } from '../math/quat';
import { cross, normalize, v3 } from '../math/vec3';
import type { ResourceScope } from '../app/ResourceScope';
import { createMesh, createInstanced } from '../art/MeshFactory';
import { createWorldMaterials, type WorldMaterials } from '../art/MaterialLibrary';
import type { MaterialClass } from '../art/ProceduralModels';
import { buildPlanetGeometrySteps, geodesicTriangleCount, highLodFrequency, planetLodLow, type MeshData } from './PlanetGeometry';
import type { PlanetData } from './Planet';
import type { PropInstance } from './Placement';
import { floraEchoes } from './FloraScatter';
import { buildDressingMeshesSteps, planDressing, type DressingMesh } from './SetDressing';

export interface PlanetViewStats {
  readonly terrainTrianglesHigh: number;
  readonly terrainTrianglesLow: number;
  readonly propInstances: number;
  readonly instanceGroups: number;
  readonly propTriangles: number;
}

/** Camera distance (in planet radii from the centre) beyond which the low LOD is shown. */
export const LOW_LOD_DISTANCE_RADII = 4;

export class PlanetView {
  readonly root: Entity;
  readonly materials: WorldMaterials;
  readonly stats: PlanetViewStats;
  private readonly high: Entity;
  private readonly low: Entity | null;
  readonly props: Entity;
  /** The VANTA supply station (worlds with a terminal site), or null. */
  terminalEntity: Entity | null = null;
  private lodHigh = true;
  /** Instanced draws carrying flora echoes after their placed props (chunk 16a density). */
  private readonly echoGroups: { mi: MeshInstance; full: number; base: number }[] = [];
  /** Merged visual-only set dressing (chunk 16c): one draw per material class; Low = essential range. */
  private readonly dressing: { mi: MeshInstance; full: number; low: number }[] = [];
  /** Triangles of the merged set dressing (full / Low). */
  dressingTriangles = 0;
  dressingTrianglesLow = 0;

  /**
   * @param separateDeposits when true, deposits are NOT instanced here: `DepositView` renders each
   *   one as its own entity so it can crack, shudder and shatter independently.
   * @param lowLod when false, no low-LOD terrain is built: the owner shows a `DistantPlanetView`
   *   instead beyond the LOD distance (belt worlds), and `updateLod` hides this whole view.
   */
  constructor(app: AppBase, scope: ResourceScope, readonly planet: PlanetData, separateDeposits = false, lowLod = true, prebuilt?: PlanetViewParts) {
    const device = app.graphicsDevice;
    const { spec, sampler, layout, catalog } = planet;
    const parts = prebuilt ?? drainParts(buildPlanetViewParts(planet, separateDeposits, lowLod));
    this.root = scope.own(new Entity(`planet-${spec.id}`));
    this.root.setPosition(spec.center.x, spec.center.y, spec.center.z);
    this.materials = createWorldMaterials(planet.biome, scope, { center: spec.center, radius: spec.radius });

    const highMesh = createMesh(device, parts.high, scope);
    this.high = new Entity('terrain-high');
    this.high.addComponent('render', { meshInstances: [new MeshInstance(highMesh, this.materials.terrain)], castShadows: true, receiveShadows: true });
    this.root.addChild(this.high);
    if (parts.low) {
      const lowMesh = createMesh(device, parts.low, scope);
      this.low = new Entity('terrain-low');
      this.low.addComponent('render', { meshInstances: [new MeshInstance(lowMesh, this.materials.terrain)], castShadows: false, receiveShadows: true });
      this.low.enabled = false;
      this.root.addChild(this.low);
    } else this.low = null;

    /** Exposed so DepositView can parent its entities (shares the LOD toggle). */
    this.props = new Entity('props');
    this.root.addChild(this.props);
    const ext = sampler.maxRadius + 8;
    const bounds = new BoundingBox(new Vec3(0, 0, 0), new Vec3(ext, ext, ext));
    let groupCount = 0;
    let propTris = 0;
    const meshInstances: MeshInstance[] = [];
    const casters: MeshInstance[] = [];
    for (const g of parts.groups) {
      const def = catalog.get(g.model);
      if (!def) continue;
      for (const [cls, data] of g.meshes) {
        const mi = createInstanced(device, createMesh(device, data, scope), this.materials.byClass[cls], g.matrices, scope);
        meshInstances.push(mi);
        if (g.baseCount < g.count) this.echoGroups.push({ mi, full: g.count, base: g.baseCount });
        if (g.castsShadow) casters.push(mi);
        propTris += (def.parts[cls]?.triangleCount ?? 0) * g.count;
        groupCount++;
      }
    }
    // Set dressing (chunk 16c): merged planet-local meshes, no shadows (cost: ≤ 3 draws).
    for (const [cls, d] of parts.dressing) {
      const mesh = createMesh(device, d.data, scope);
      const mi = new MeshInstance(mesh, this.materials.byClass[cls]);
      meshInstances.push(mi);
      this.dressing.push({ mi, full: d.data.indices.length, low: d.lowIndexCount });
      this.dressingTriangles += d.triangles;
      this.dressingTrianglesLow += d.lowIndexCount / 3;
    }
    // One entity holds every instanced group, so the entity count is independent of the seed.
    this.props.addComponent('render', { meshInstances, castShadows: false, receiveShadows: true });
    for (const mi of casters) mi.castShadow = true;
    if (this.props.render) this.props.render.customAabb = bounds;
    // VANTA supply station on the terminal site (spec §10.1) — matches TerminalSite collision.
    const tf = planet.terminal;
    if (tf && parts.terminal) {
      const tp = parts.terminal;
      const mis = [
        new MeshInstance(createMesh(device, tp.matte, scope), this.materials.byClass.matte),
        new MeshInstance(createMesh(device, tp.glow, scope), this.materials.byClass.glow),
      ];
      const station = new Entity('vanta-terminal');
      station.addComponent('render', { meshInstances: mis, castShadows: true, receiveShadows: true });
      const xAxis = normalize(v3(), cross(v3(), tf.up, tf.facing));
      const q = qFromBasis(quat(), xAxis, tf.up, tf.facing);
      station.setLocalPosition(tf.base.x - spec.center.x, tf.base.y - spec.center.y, tf.base.z - spec.center.z);
      station.setLocalRotation(new Quat(q.x, q.y, q.z, q.w));
      this.root.addChild(station);
      this.terminalEntity = station;
      propTris += tp.triangleCount;
    }
    this.stats = {
      terrainTrianglesHigh: geodesicTriangleCount(parts.fHigh),
      terrainTrianglesLow: geodesicTriangleCount(planetLodLow()),
      propInstances: layout.props.length,
      instanceGroups: groupCount,
      propTriangles: propTris,
    };
  }

  /**
   * The same view built as a resumable job (spec §14.6: a destination's full view is prepared
   * while the player walks to the pad, without a frame hitch). Every step is CPU-only geometry;
   * the GPU objects are created in the final step, so abandoning the job leaks nothing.
   */
  static *buildSteps(app: AppBase, scope: ResourceScope, planet: PlanetData, separateDeposits = false, lowLod = true): Generator<void, PlanetView> {
    const parts = yield* buildPlanetViewParts(planet, separateDeposits, lowLod);
    return new PlanetView(app, scope, planet, separateDeposits, lowLod, parts);
  }

  /** Low quality draws only the placed props (no visual flora echoes). */
  setFloraDensity(full: boolean): void {
    for (const g of this.echoGroups) g.mi.instancingCount = full ? g.full : g.base;
    for (const d of this.dressing) {
      const prim = d.mi.mesh?.primitive[0];
      if (prim) prim.count = full ? d.full : d.low;
      d.mi.visible = full || d.low > 0;
    }
  }

  /** Visual-only flora echo instances on this view (diagnostics / tests). */
  get floraEchoCount(): number {
    let n = 0;
    for (const g of this.echoGroups) n += g.full - g.base;
    return n;
  }

  get usingHighLod(): boolean {
    return this.lodHigh;
  }

  /** Select terrain LOD and prop visibility from the camera position (world space). Returns true when high. */
  updateLod(cameraPos: { x: number; y: number; z: number }): boolean {
    const c = this.planet.spec.center;
    const d = Math.hypot(cameraPos.x - c.x, cameraPos.y - c.y, cameraPos.z - c.z);
    const high = d < this.planet.spec.radius * LOW_LOD_DISTANCE_RADII;
    if (high === this.lodHigh) return high;
    this.lodHigh = high;
    if (this.low) {
      this.high.enabled = high;
      this.low.enabled = !high;
      this.props.enabled = high;
    } else this.root.enabled = high;
    return high;
  }

  setActive(active: boolean): void {
    this.root.enabled = active;
  }
}

/** CPU-side pieces of a full planet view (`PlanetView.buildSteps`). */
export interface PlanetViewParts {
  readonly fHigh: number;
  readonly high: MeshData;
  readonly low: MeshData | null;
  readonly groups: readonly { model: string; count: number; baseCount: number; matrices: Float32Array; castsShadow: boolean; meshes: (readonly [MaterialClass, MeshData])[] }[];
  readonly terminal: { matte: MeshData; glow: MeshData; triangleCount: number } | null;
  /** Merged visual-only set dressing per material class (active-world views only). */
  readonly dressing: readonly (readonly [MaterialClass, DressingMesh])[];
}

/** Terminal meshes are identical on every world (read-only MeshData): built once per detail level. */
const terminalParts = new Map<string, NonNullable<PlanetViewParts['terminal']>>();

export function* buildPlanetViewParts(planet: PlanetData, separateDeposits: boolean, lowLod: boolean): Generator<void, PlanetViewParts> {
  const { spec, sampler, biome, layout, catalog } = planet;
  const fHigh = highLodFrequency(spec.radius);
  const high = yield* buildPlanetGeometrySteps(sampler, biome.strata, fHigh);
  yield;
  const low = lowLod ? yield* buildPlanetGeometrySteps(sampler, biome.strata, planetLodLow()) : null;
  // Group prop instances by model and build per-material-class instanced draws. Visual-only
  // flora echoes (chunk 16a, `FloraScatter`) are appended AFTER each group's placed props, so
  // Low quality can draw just the placed ones (`instancingCount`) without a rebuild.
  type Item = { readonly position: { x: number; y: number; z: number }; readonly frame: PropInstance['frame']; readonly scale: number };
  const byModel = new Map<string, Item[]>();
  const baseCounts = new Map<string, number>();
  layout.props.forEach((p) => {
    if (separateDeposits && p.category === 'deposit') return;
    let g = byModel.get(p.model);
    if (!g) byModel.set(p.model, (g = []));
    g.push(p);
  });
  for (const [m, g] of byModel) baseCounts.set(m, g.length);
  yield;
  if (separateDeposits) for (const e of floraEchoes(layout, sampler, spec.seed)) byModel.get(e.model)?.push(e);
  const groups: PlanetViewParts['groups'][number][] = [];
  for (const [model, items] of byModel) {
    const def = catalog.get(model);
    if (!def) continue;
    yield;
    const matrices = new Float32Array(items.length * 16);
    items.forEach((p, k) => {
      const f = p.frame;
      const s = p.scale;
      // Column-major: columns are right, up, forward (scaled) and translation (planet-local).
      matrices.set([f.right.x * s, f.right.y * s, f.right.z * s, 0, f.up.x * s, f.up.y * s, f.up.z * s, 0, f.forward.x * s, f.forward.y * s, f.forward.z * s, 0, p.position.x, p.position.y, p.position.z, 1], k * 16);
    });
    const meshes: [MaterialClass, MeshData][] = [];
    for (const cls of ['matte', 'waxy', 'glow'] as MaterialClass[]) {
      const b = def.parts[cls];
      if (!b || b.triangleCount === 0) continue;
      meshes.push([cls, b.build()]);
    }
    groups.push({ model, count: items.length, baseCount: baseCounts.get(model) ?? items.length, matrices, castsShadow: def.shapes.length > 0 || def.height > 0.5, meshes });
  }
  const dressing: [MaterialClass, DressingMesh][] = [];
  if (separateDeposits) {
    yield;
    const plan = planDressing({ layout, sampler, biome, seed: spec.seed, start: !!spec.viewDir });
    yield;
    for (const e of yield* buildDressingMeshesSteps(plan, biome)) dressing.push(e);
  }
  let terminal: PlanetViewParts['terminal'] = null;
  if (planet.terminal) {
    yield;
    const key = detailLevel();
    let t = terminalParts.get(key);
    if (!t) {
      const m = buildTerminalModel();
      terminalParts.set(key, (t = { matte: m.matte.build(), glow: m.glow.build(), triangleCount: m.triangleCount }));
    }
    terminal = t;
  }
  yield;
  return { fHigh, high, low, groups, terminal, dressing };
}

function drainParts(gen: Generator<void, PlanetViewParts>): PlanetViewParts {
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
  }
}
