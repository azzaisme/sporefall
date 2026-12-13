/**
 * Chunk 19 scene shader warm-up (closes chunk 18's open issue: the first trip to another world
 * compiled programs mid-flight / on arrival — a spore-pod forward program on the first resource
 * world, the heart cage's shadow program and the mycelium-vein program on heart worlds).
 *
 * Programs compile lazily, the first time a material is DRAWN in a given pass. Things that exist
 * but are outside the frustum (pods behind the player, the hearts on far worlds, flight ribbons,
 * the destination's props) or that are only created on arrival (vein networks) therefore compiled
 * at the worst moment. Behind the deploy screen this draws, for 3 frames, one sub-pixel proxy per
 * unique (material, vertex format, shadow casting) of every mesh under the run root — disabled
 * entities included — plus the materials views create later (`extraWarmMaterials`), so the forward
 * AND shadow programs exist before the first flight. Generic: no per-object code; a new view's
 * materials are covered automatically once they are in the run root or registered as extras.
 * Skinned and hardware-instanced meshes are covered by their own warm-ups (EnemyView, and the
 * instanced props drawn in the first view).
 */
import { Entity, MeshInstance, type GraphicsDevice, type Material, type Mesh, type RenderComponent } from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import { createMesh } from '../art/MeshFactory';

export interface WarmMaterial {
  readonly material: Material;
  readonly castShadows: boolean;
}

/** A tiny one-triangle mesh in the shared vertex layout (positions, normals, colours). */
function speckMesh(device: GraphicsDevice, scope: ResourceScope): Mesh {
  return createMesh(device, {
    positions: new Float32Array([0, 0, 0, 0.01, 0, 0, 0, 0.01, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    colors: new Uint8Array([255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255]),
    indices: new Uint16Array([0, 1, 2]),
  }, scope);
}

export class SceneWarmup {
  private readonly root: Entity;
  private frames = 0;
  /** Proxies drawn by the last warm-up (diagnostics / tests). */
  proxies = 0;

  constructor(private readonly device: GraphicsDevice, private readonly scope: ResourceScope, parent: Entity) {
    this.root = new Entity('shader-warmup');
    this.root.enabled = false;
    parent.addChild(this.root);
    scope.add(() => this.root.destroy());
  }

  /**
   * Collect every (material, vertex format, shadow) under `scan` and the extras, and draw them as
   * sub-pixel specks at `at` for `frames` frames.
   */
  warm(scan: Entity, at: { x: number; y: number; z: number }, extras: readonly WarmMaterial[], frames = 3): number {
    this.clear();
    const seen = new Set<string>();
    const mis: { mi: MeshInstance; shadows: boolean }[] = [];
    const key = (m: Material, mesh: Mesh | null, shadows: boolean): string => {
      const vf = mesh?.vertexBuffer?.format as unknown as { shaderProcessingHashString?: string; renderingHashString?: string } | undefined;
      return `${m.id}|${vf?.shaderProcessingHashString ?? vf?.renderingHashString ?? '-'}|${shadows ? 1 : 0}`;
    };
    for (const rc of scan.findComponents('render') as RenderComponent[]) {
      if (rc.entity === this.root || rc.entity.isDescendantOf?.(this.root)) continue;
      for (const mi of rc.meshInstances ?? []) {
        if (!mi.material || !mi.mesh || mi.skinInstance || mi.morphInstance || mi.instancingData) continue;
        const shadows = rc.castShadows;
        const k = key(mi.material, mi.mesh, shadows);
        if (seen.has(k)) continue;
        seen.add(k);
        const p = new MeshInstance(mi.mesh, mi.material);
        mis.push({ mi: p, shadows });
      }
    }
    if (extras.length > 0) {
      const speck = speckMesh(this.device, this.scope);
      for (const x of extras) {
        const k = key(x.material, speck, x.castShadows);
        if (seen.has(k)) continue;
        seen.add(k);
        mis.push({ mi: new MeshInstance(speck, x.material), shadows: x.castShadows });
      }
    }
    // Two render components (shadow casting or not) hold every proxy.
    for (const shadows of [true, false]) {
      const list = mis.filter((m) => m.shadows === shadows).map((m) => m.mi);
      if (list.length === 0) continue;
      const e = new Entity(shadows ? 'warm-shadow' : 'warm-plain');
      e.addComponent('render', { meshInstances: list, castShadows: shadows, receiveShadows: true });
      // Never culled away: the specks must be drawn to compile.
      for (const mi of list) mi.cull = false;
      this.root.addChild(e);
    }
    this.root.setPosition(at.x, at.y, at.z);
    this.root.setLocalScale(0.0004, 0.0004, 0.0004);
    this.root.enabled = true;
    this.frames = frames;
    this.proxies = mis.length;
    return mis.length;
  }

  /** Per frame: after the warm frames, drop the proxies (meshes stay owned by their views). */
  update(): void {
    if (this.frames <= 0) return;
    if (--this.frames === 0) this.clear();
  }

  get active(): boolean {
    return this.frames > 0;
  }

  private clear(): void {
    for (const c of [...this.root.children]) c.destroy();
    this.root.enabled = false;
  }
}
