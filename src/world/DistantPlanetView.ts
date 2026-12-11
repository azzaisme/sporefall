/**
 * DistantPlanetView — the cheap far representation of a belt world (spec §5.2 step 3, §14.6):
 * the low-LOD terrain (same height function as the active mesh, so silhouettes match) plus the
 * world's solid landmark clusters and launch springcaps baked into ONE static mesh per material
 * class (CPU-merged with each prop's transform). 2–4 draw calls per world, no shadows, no
 * per-prop entities. Every non-active world uses it; the active world swaps to it beyond 4 R.
 * The merge itself is pure (`LandmarkMerge.ts`) so its triangle budget is unit-testable.
 */
import { Entity, MeshInstance, type AppBase } from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import { createMesh } from '../art/MeshFactory';
import type { WorldMaterials } from '../art/MaterialLibrary';
import type { MaterialClass } from '../art/ProceduralModels';
import { buildPlanetGeometry, geodesicTriangleCount } from './PlanetGeometry';
import type { PlanetData } from './Planet';
import { distantLodFrequency, mergeLandmarks, midLodFrequency, MID_LOD_DISTANCE } from './LandmarkMerge';

export class DistantPlanetView {
  readonly root: Entity;
  readonly landmarkTriangles: number;
  readonly drawCalls: number;
  private readonly lowTerrain: MeshInstance;
  private readonly midTerrain: MeshInstance;
  private readonly lowTris: number;
  private readonly midTris: number;
  private mid = false;

  constructor(app: AppBase, scope: ResourceScope, readonly planet: PlanetData, materials: WorldMaterials) {
    const device = app.graphicsDevice;
    const { spec, sampler, biome } = planet;
    this.root = scope.own(new Entity(`planet-far-${spec.id}`));
    this.root.setPosition(spec.center.x, spec.center.y, spec.center.z);
    const f = distantLodFrequency(spec.radius);
    const fm = midLodFrequency(spec.radius);
    this.lowTerrain = new MeshInstance(createMesh(device, buildPlanetGeometry(sampler, biome.strata, f), scope), materials.terrain);
    this.midTerrain = new MeshInstance(createMesh(device, buildPlanetGeometry(sampler, biome.strata, fm), scope), materials.terrain);
    this.midTerrain.visible = false;
    this.lowTris = geodesicTriangleCount(f);
    this.midTris = geodesicTriangleCount(fm);
    const meshInstances: MeshInstance[] = [this.lowTerrain, this.midTerrain];
    let tris = 0;
    for (const cls of ['matte', 'waxy', 'glow'] as MaterialClass[]) {
      const data = mergeLandmarks(planet, cls);
      if (!data) continue;
      meshInstances.push(new MeshInstance(createMesh(device, data, scope), materials.byClass[cls]));
      tris += data.indices.length / 3;
    }
    this.root.addComponent('render', { meshInstances, castShadows: false, receiveShadows: false });
    this.landmarkTriangles = tris;
    this.drawCalls = meshInstances.length - 1;
  }

  /** Visible triangles (terrain LOD in use + landmarks). */
  get triangles(): number {
    return (this.mid ? this.midTris : this.lowTris) + this.landmarkTriangles;
  }

  get usingMidLod(): boolean {
    return this.mid;
  }

  /** Pick the terrain LOD from the camera position (world space). */
  updateLod(cameraPos: { x: number; y: number; z: number }): void {
    const c = this.planet.spec.center;
    const mid = Math.hypot(cameraPos.x - c.x, cameraPos.y - c.y, cameraPos.z - c.z) < MID_LOD_DISTANCE;
    if (mid === this.mid) return;
    this.mid = mid;
    this.midTerrain.visible = mid;
    this.lowTerrain.visible = !mid;
  }

  set visible(v: boolean) {
    this.root.enabled = v;
  }

  get visible(): boolean {
    return this.root.enabled;
  }
}
