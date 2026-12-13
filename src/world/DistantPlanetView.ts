/**
 * DistantPlanetView — the cheap far representation of a belt world (spec §5.2 step 3, §14.6):
 * the low-LOD terrain (same height function as the active mesh, so silhouettes match) plus the
 * world's solid landmark clusters and launch springcaps baked into ONE static mesh per material
 * class (CPU-merged with each prop's transform). 2–4 draw calls per world, no shadows, no
 * per-prop entities. Every non-active world uses it; the active world swaps to it beyond 4 R.
 * The merge itself is pure (`LandmarkMerge.ts`) so its triangle budget is unit-testable.
 */
import { Entity, MeshInstance, type AppBase } from 'playcanvas';
import type { MeshData } from './PlanetGeometry';
import type { ResourceScope } from '../app/ResourceScope';
import { createMesh } from '../art/MeshFactory';
import type { WorldMaterials } from '../art/MaterialLibrary';
import type { MaterialClass } from '../art/ProceduralModels';
import { buildPlanetGeometrySteps, geodesicTriangleCount } from './PlanetGeometry';
import type { PlanetData } from './Planet';
import { distantLodFrequency, mergeLandmarks, midLodFrequency, MID_LOD_DISTANCE } from './LandmarkMerge';
import { buildDressingMeshesSteps, planDressing } from './SetDressing';
import { setPlanetUniform } from '../art/ShaderDetail';

export class DistantPlanetView {
  readonly root: Entity;
  readonly landmarkTriangles: number;
  readonly drawCalls: number;
  private readonly lowTerrain: MeshInstance;
  private readonly midTerrain: MeshInstance;
  private readonly lowTris: number;
  private readonly midTris: number;
  private mid = false;

  /** Build in one go (start world, tests). */
  constructor(app: AppBase, scope: ResourceScope, planet: PlanetData, materials: WorldMaterials);
  /** Internal: assemble from pieces built by `buildSteps`. */
  constructor(app: AppBase, scope: ResourceScope, planet: PlanetData, materials: WorldMaterials, parts: DistantParts);
  constructor(app: AppBase, scope: ResourceScope, readonly planet: PlanetData, materials: WorldMaterials, parts?: DistantParts) {
    const built = parts ?? drain(buildDistantParts(planet));
    const device = app.graphicsDevice;
    const { spec } = planet;
    this.root = scope.own(new Entity(`planet-far-${spec.id}`));
    this.root.setPosition(spec.center.x, spec.center.y, spec.center.z);
    this.lowTerrain = new MeshInstance(createMesh(device, built.low, scope), materials.terrain);
    this.midTerrain = new MeshInstance(createMesh(device, built.mid, scope), materials.terrain);
    this.midTerrain.visible = false;
    this.lowTris = geodesicTriangleCount(built.f);
    this.midTris = geodesicTriangleCount(built.fm);
    const meshInstances: MeshInstance[] = [this.lowTerrain, this.midTerrain];
    let tris = 0;
    for (const [cls, data] of built.landmarks) {
      meshInstances.push(new MeshInstance(createMesh(device, data, scope), materials.byClass[cls]));
      tris += data.indices.length / 3;
    }
    // Shared far materials: the planet centre for the shader detail goes on each instance.
    for (const mi of meshInstances) setPlanetUniform(mi, spec.center, spec.radius);
    this.root.addComponent('render', { meshInstances, castShadows: false, receiveShadows: false });
    this.landmarkTriangles = tris;
    this.drawCalls = meshInstances.length - 1;
  }

  /**
   * The same view built across several time-sliced steps (spec §14.6: belt generation must not
   * hitch): each terrain LOD and each landmark class is one step; the GPU upload happens in the
   * final step. Pure CPU work until then, so abandoning the generator leaks nothing.
   */
  static *buildSteps(app: AppBase, scope: ResourceScope, planet: PlanetData, materials: WorldMaterials): Generator<void, DistantPlanetView> {
    const parts = yield* buildDistantParts(planet);
    return new DistantPlanetView(app, scope, planet, materials, parts);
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

/** CPU-side pieces of a distant view (terrain LODs + merged landmarks per material class). */
interface DistantParts {
  readonly f: number;
  readonly fm: number;
  readonly low: MeshData;
  readonly mid: MeshData;
  readonly landmarks: readonly (readonly [MaterialClass, MeshData])[];
}

function* buildDistantParts(planet: PlanetData): Generator<void, DistantParts> {
  const { spec, sampler, biome } = planet;
  const f = distantLodFrequency(spec.radius);
  const fm = midLodFrequency(spec.radius);
  const low = yield* buildPlanetGeometrySteps(sampler, biome.strata, f);
  yield;
  const mid = yield* buildPlanetGeometrySteps(sampler, biome.strata, fm);
  const landmarks: [MaterialClass, MeshData][] = [];
  // Chunk 16c: the tall set dressing (groves, crystal outcrops) crowns distant worlds too, merged
  // into the same per-class meshes (far LOD, no extra draws).
  yield;
  const plan = planDressing({ layout: planet.layout, sampler, biome, seed: spec.seed, start: !!spec.viewDir });
  const dressing = yield* buildDressingMeshesSteps(plan, biome, 'far', (p) => !p.model.startsWith('dress.rocks.') && p.role !== 'vista');
  for (const cls of ['matte', 'waxy', 'glow'] as MaterialClass[]) {
    yield;
    const data = mergeLandmarks(planet, cls);
    const extra = dressing.get(cls)?.data ?? null;
    const merged = data && extra ? concatMesh(data, extra) : data ?? extra;
    if (merged) landmarks.push([cls, merged]);
  }
  yield;
  return { f, fm, low, mid, landmarks };
}

/** Concatenate two planet-local meshes (same vertex layout). */
export function concatMesh(a: MeshData, b: MeshData): MeshData {
  const va = a.positions.length / 3;
  const vc = va + b.positions.length / 3;
  const positions = new Float32Array(a.positions.length + b.positions.length);
  positions.set(a.positions);
  positions.set(b.positions, a.positions.length);
  const normals = new Float32Array(a.normals.length + b.normals.length);
  normals.set(a.normals);
  normals.set(b.normals, a.normals.length);
  const colors = new Uint8Array(a.colors.length + b.colors.length);
  colors.set(a.colors);
  colors.set(b.colors, a.colors.length);
  const indices = vc > 65535 ? new Uint32Array(a.indices.length + b.indices.length) : new Uint16Array(a.indices.length + b.indices.length);
  indices.set(a.indices);
  for (let i = 0; i < b.indices.length; i++) indices[a.indices.length + i] = (b.indices[i] as number) + va;
  return { positions, normals, colors, indices };
}

function drain<T>(gen: Generator<void, T>): T {
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
  }
}
