/**
 * PlanetView — renders one generated planet with PlayCanvas: the terrain at two LODs (same
 * height function, swapped by camera distance) and every placed prop as hardware instances
 * grouped per model × material class (one draw call per group, shadow casting on the active
 * LOD). All entities, meshes, vertex buffers and materials are owned by the given scope.
 */
import { BoundingBox, Entity, MeshInstance, Quat, Vec3, type AppBase } from 'playcanvas';
import { buildTerminalModel } from '../art/TerminalModel';
import { qFromBasis, quat } from '../math/quat';
import { cross, normalize, v3 } from '../math/vec3';
import type { ResourceScope } from '../app/ResourceScope';
import { createMesh, createInstanced } from '../art/MeshFactory';
import { createWorldMaterials, type WorldMaterials } from '../art/MaterialLibrary';
import type { MaterialClass } from '../art/ProceduralModels';
import { buildPlanetGeometry, geodesicTriangleCount, highLodFrequency, PLANET_LOD_LOW } from './PlanetGeometry';
import type { PlanetData } from './Planet';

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

  /**
   * @param separateDeposits when true, deposits are NOT instanced here: `DepositView` renders each
   *   one as its own entity so it can crack, shudder and shatter independently.
   * @param lowLod when false, no low-LOD terrain is built: the owner shows a `DistantPlanetView`
   *   instead beyond the LOD distance (belt worlds), and `updateLod` hides this whole view.
   */
  constructor(app: AppBase, scope: ResourceScope, readonly planet: PlanetData, separateDeposits = false, lowLod = true) {
    const device = app.graphicsDevice;
    const { spec, sampler, biome, layout, catalog } = planet;
    this.root = scope.own(new Entity(`planet-${spec.id}`));
    this.root.setPosition(spec.center.x, spec.center.y, spec.center.z);
    this.materials = createWorldMaterials(biome, scope);

    const fHigh = highLodFrequency(spec.radius);
    const highMesh = createMesh(device, buildPlanetGeometry(sampler, biome.strata, fHigh), scope);
    this.high = new Entity('terrain-high');
    this.high.addComponent('render', { meshInstances: [new MeshInstance(highMesh, this.materials.terrain)], castShadows: true, receiveShadows: true });
    this.root.addChild(this.high);
    if (lowLod) {
      const lowMesh = createMesh(device, buildPlanetGeometry(sampler, biome.strata, PLANET_LOD_LOW), scope);
      this.low = new Entity('terrain-low');
      this.low.addComponent('render', { meshInstances: [new MeshInstance(lowMesh, this.materials.terrain)], castShadows: false, receiveShadows: true });
      this.low.enabled = false;
      this.root.addChild(this.low);
    } else this.low = null;

    // Group prop instances by model and build per-material-class instanced draws.
    const groups = new Map<string, number[]>();
    layout.props.forEach((p, i) => {
      if (separateDeposits && p.category === 'deposit') return;
      let g = groups.get(p.model);
      if (!g) groups.set(p.model, (g = []));
      g.push(i);
    });
    /** Exposed so DepositView can parent its entities (shares the LOD toggle). */
    this.props = new Entity('props');
    this.root.addChild(this.props);
    const ext = sampler.maxRadius + 8;
    const bounds = new BoundingBox(new Vec3(0, 0, 0), new Vec3(ext, ext, ext));
    let groupCount = 0;
    let propTris = 0;
    const meshInstances: MeshInstance[] = [];
    const casters: MeshInstance[] = [];
    for (const [model, indices] of groups) {
      const def = catalog.get(model);
      if (!def) continue;
      const matrices = new Float32Array(indices.length * 16);
      indices.forEach((pi, k) => {
        const p = layout.props[pi]!;
        const f = p.frame;
        const s = p.scale;
        // Column-major: columns are right, up, forward (scaled) and translation (planet-local).
        matrices.set([f.right.x * s, f.right.y * s, f.right.z * s, 0, f.up.x * s, f.up.y * s, f.up.z * s, 0, f.forward.x * s, f.forward.y * s, f.forward.z * s, 0, p.position.x, p.position.y, p.position.z, 1], k * 16);
      });
      const castsShadow = def.shapes.length > 0 || def.height > 0.5;
      for (const cls of ['matte', 'waxy', 'glow'] as MaterialClass[]) {
        const b = def.parts[cls];
        if (!b || b.triangleCount === 0) continue;
        const mi = createInstanced(device, createMesh(device, b.build(), scope), this.materials.byClass[cls], matrices, scope);
        meshInstances.push(mi);
        if (castsShadow) casters.push(mi);
        propTris += b.triangleCount * indices.length;
        groupCount++;
      }
    }
    // One entity holds every instanced group, so the entity count is independent of the seed.
    this.props.addComponent('render', { meshInstances, castShadows: false, receiveShadows: true });
    for (const mi of casters) mi.castShadow = true;
    if (this.props.render) this.props.render.customAabb = bounds;
    // VANTA supply station on the terminal site (spec §10.1) — matches TerminalSite collision.
    const tf = planet.terminal;
    if (tf) {
      const parts = buildTerminalModel();
      const mis = [
        new MeshInstance(createMesh(device, parts.matte.build(), scope), this.materials.byClass.matte),
        new MeshInstance(createMesh(device, parts.glow.build(), scope), this.materials.byClass.glow),
      ];
      const station = new Entity('vanta-terminal');
      station.addComponent('render', { meshInstances: mis, castShadows: true, receiveShadows: true });
      const xAxis = normalize(v3(), cross(v3(), tf.up, tf.facing));
      const q = qFromBasis(quat(), xAxis, tf.up, tf.facing);
      station.setLocalPosition(tf.base.x - spec.center.x, tf.base.y - spec.center.y, tf.base.z - spec.center.z);
      station.setLocalRotation(new Quat(q.x, q.y, q.z, q.w));
      this.root.addChild(station);
      this.terminalEntity = station;
      propTris += parts.triangleCount;
    }
    this.stats = {
      terrainTrianglesHigh: geodesicTriangleCount(fHigh),
      terrainTrianglesLow: geodesicTriangleCount(PLANET_LOD_LOW),
      propInstances: layout.props.length,
      instanceGroups: groupCount,
      propTriangles: propTris,
    };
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
