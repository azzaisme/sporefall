/**
 * DepositView — renders every Mycelite deposit of the active planet as its own entity (sharing the
 * per-model meshes) so each one can react individually (spec §6.1, §12.4):
 *  - stage 1 (first hit): bright fissures generated ON the crystal facets (`buildFissures`),
 *  - stage 2 (≥ 50 % dealt): more, wider, hotter cracks,
 *  - every hit: a short shudder (squash + jitter, off under reduced motion) and core glow pulse,
 *  - depleted: hidden (the shatter itself — chunks, ring, sparks, orbs — is FxSystem's job).
 * Render-only: reads `DepositSystem` records; never changes gameplay state.
 */
import { Entity, Mesh, MeshInstance, PRIMITIVE_TRIANGLES, Quat, type AppBase, type StandardMaterial, type Vec3 } from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import { buildFissures } from '../art/Fissures';
import { createMesh } from '../art/MeshFactory';
import type { MaterialClass } from '../art/ProceduralModels';
import type { DepositRecord, DepositSystem } from '../economy/DepositSystem';
import { qFromBasis, quat } from '../math/quat';
import { hashString, Rng } from '../math/seededRandom';
import type { PlanetData } from '../world/Planet';
import type { PlanetView } from '../world/PlanetView';
import { additiveMaterial, glowTexture } from './FxBatch';

interface DepositEntity {
  readonly rec: DepositRecord;
  readonly entity: Entity;
  readonly body: Entity;
  readonly scale: number;
  cracks: Entity | null;
  shownStage: number;
  shudder: number;
}

const CRACK_COLOR: readonly [number, number, number] = [0.85, 1, 1];

export class DepositView {
  private readonly items = new Map<string, DepositEntity>();
  private readonly crackMat: StandardMaterial;
  private readonly modelMeshes = new Map<string, { cls: MaterialClass; mesh: Mesh }[]>();
  reducedMotion = false;
  private time = 0;

  constructor(private readonly app: AppBase, private readonly scope: ResourceScope, private readonly planet: PlanetData, view: PlanetView, deposits: DepositSystem) {
    const device = app.graphicsDevice;
    this.crackMat = additiveMaterial('deposit-cracks', glowTexture(device, scope), 2.4, scope);
    const q = quat();
    for (const rec of deposits.deposits) {
      const prop = planet.layout.props.find((p) => p.id === rec.id);
      const def = planet.catalog.get(rec.model);
      if (!prop || !def) continue;
      let meshes = this.modelMeshes.get(rec.model);
      if (!meshes) {
        meshes = [];
        for (const cls of ['matte', 'waxy', 'glow'] as MaterialClass[]) {
          const b = def.parts[cls];
          if (!b || b.triangleCount === 0) continue;
          meshes.push({ cls, mesh: createMesh(device, b.build(), scope) });
        }
        this.modelMeshes.set(rec.model, meshes);
      }
      const entity = new Entity(`deposit-${rec.id}`);
      // Planet-local placement under the planet root (PlanetView.props has the planet transform).
      entity.setLocalPosition(prop.position.x, prop.position.y, prop.position.z);
      qFromBasis(q, prop.frame.right, prop.frame.up, prop.frame.forward);
      entity.setLocalRotation(new Quat(q.x, q.y, q.z, q.w));
      const body = new Entity('body');
      body.setLocalScale(prop.scale, prop.scale, prop.scale);
      body.addComponent('render', {
        meshInstances: meshes.map((m) => new MeshInstance(m.mesh, view.materials.byClass[m.cls])),
        castShadows: true,
        receiveShadows: true,
      });
      // The basalt collar's shadow is invisible under the crystals: only the crystals cast, which
      // saves one shadow draw per deposit per cascade (chunk 16a draw-call budget).
      for (const mi of body.render?.meshInstances ?? []) if (mi.material === view.materials.byClass.matte) mi.castShadow = false;
      entity.addChild(body);
      view.props.addChild(entity);
      entity.enabled = !rec.depleted;
      this.items.set(rec.id, { rec, entity, body, scale: prop.scale, cracks: null, shownStage: 0, shudder: 0 });
    }
  }

  /** A hit landed on deposit `id` (shudder + glow pulse). */
  hit(id: string, strength = 1): void {
    const it = this.items.get(id);
    if (it) it.shudder = Math.min(1.4, it.shudder + 0.55 * strength);
  }

  /** Per-frame (dt real seconds; 0 when paused). */
  update(dt: number): void {
    this.time += dt;
    for (const it of this.items.values()) {
      const rec = it.rec;
      if (rec.depleted) {
        if (it.entity.enabled) it.entity.enabled = false;
        continue;
      }
      if (rec.stage !== it.shownStage && rec.stage > 0 && rec.stage < 3) this.showStage(it, rec.stage);
      if (it.shudder > 0 || dt === 0) {
        it.shudder = Math.max(0, it.shudder - dt * 6);
        const s = it.shudder;
        const rm = this.reducedMotion;
        const j = rm ? 0 : s * 0.025;
        const t = this.time * 60;
        const sq = 1 - (rm ? 0 : s * 0.05);
        it.body.setLocalScale(it.scale * (1 + (rm ? 0 : s * 0.025)), it.scale * sq, it.scale * (1 + (rm ? 0 : s * 0.025)));
        it.body.setLocalPosition(Math.sin(t * 1.7) * j, 0, Math.cos(t * 2.3) * j);
        if (it.cracks) it.cracks.setLocalScale(it.scale * (1 + (rm ? 0 : s * 0.025)), it.scale * sq, it.scale * (1 + (rm ? 0 : s * 0.025)));
      }
    }
  }

  private showStage(it: DepositEntity, stage: number): void {
    it.shownStage = stage;
    const def = this.planet.catalog.get(it.rec.model);
    const glow = def?.parts.glow;
    if (!glow || glow.triangleCount === 0) return;
    if (it.cracks) {
      it.cracks.destroy();
      it.cracks = null;
    }
    const rng = new Rng(hashString(`${it.rec.id}|cracks`));
    const h = def.height;
    const f = buildFissures(glow.build(), rng, stage === 1
      ? { cracks: 3, radius: h * 0.35, width: 0.022, color: CRACK_COLOR }
      : { cracks: 9, radius: h * 0.6, width: 0.034, color: CRACK_COLOR });
    if (f.segments === 0) return;
    const device = this.app.graphicsDevice;
    const mesh = new Mesh(device);
    mesh.setPositions(f.positions);
    mesh.setColors32(f.colors);
    mesh.setUvs(0, f.uvs);
    mesh.setIndices(f.indices);
    mesh.update(PRIMITIVE_TRIANGLES);
    this.scope.own(mesh);
    const e = new Entity('cracks');
    e.setLocalScale(it.scale, it.scale, it.scale);
    e.addComponent('render', { meshInstances: [new MeshInstance(mesh, this.crackMat)], castShadows: false, receiveShadows: false });
    it.entity.addChild(e);
    it.cracks = e;
  }

  /**
   * Ambient sparkle anchor (chunk 16a): a random point on a random live deposit within `range` of
   * `cam` (world space, written to `out`). Returns false when none is close enough.
   */
  sparklePoint(rng: Rng, cam: Vec3, range: number, out: Vec3): boolean {
    const n = this.items.size;
    if (n === 0) return false;
    const list = this.list ?? (this.list = [...this.items.values()]);
    const c = this.planet.spec.center;
    for (let t = 0; t < 5; t++) {
      const it = list[rng.int(0, n - 1)]!;
      if (it.rec.depleted || !it.entity.enabled) continue;
      const p = it.entity.getPosition();
      if (Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z) > range) continue;
      const def = this.planet.catalog.get(it.rec.model);
      const h = (def?.height ?? 1) * it.scale;
      const ux = p.x - c.x, uy = p.y - c.y, uz = p.z - c.z;
      const ul = Math.hypot(ux, uy, uz) || 1;
      const k = h * rng.range(0.25, 1.0);
      const sp = h * 0.3;
      out.set(p.x + (ux / ul) * k + rng.range(-sp, sp), p.y + (uy / ul) * k + rng.range(-sp, sp), p.z + (uz / ul) * k + rng.range(-sp, sp));
      return true;
    }
    return false;
  }

  private list: DepositEntity[] | null = null;

  get stats(): { entities: number; cracked: number } {
    let cracked = 0;
    for (const it of this.items.values()) if (it.cracks) cracked++;
    return { entities: this.items.size, cracked };
  }
}
