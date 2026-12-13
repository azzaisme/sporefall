/**
 * EnvironmentView — renders the active world's spore pods and mycelium veins (spec §7.3, §8.3,
 * §8.4, §12.3–12.4). Render-only; reads `EnvironmentSystem` records.
 *  - Pods: one entity per pod (shared mesh/material), breathing glow, a squash wobble on hits,
 *    hidden once detonated.
 *  - Veins: per-node meshes (knot + roots + half of each connection) with ONE material whose emissive
 *    shader drives pulses travelling along the veins. Uniforms (no geometry rebuild):
 *      uVeinAlarm — local alarm response: dim while Dormant, veins LIGHT UP at Alert, faster and
 *                   brighter while Agitated, intense red/orange pulses while Hostile;
 *      uVeinTier  — global hostility: veins brighten tier by tier across the belt;
 *      uVeinDead  — per node: a severed node and its roots fade to dark husk.
 */
import { Color, Entity, MeshInstance, Quat, SHADERLANGUAGE_GLSL, StandardMaterial, type AppBase, type Mesh } from 'playcanvas';
import type { WarmMaterial } from '../scene/ShaderWarmup';
import type { ResourceScope } from '../app/ResourceScope';
import { buildPodMesh, buildVeinNetwork, type VeinNodeGeometry } from '../art/EnvironmentModels';
import { createMesh } from '../art/MeshFactory';
import type { EnvironmentSystem } from '../combat/EnvironmentSystem';
import { qFromBasis, quat } from '../math/quat';
import { tangentBasis } from '../math/sphere';
import { normalize, v3 } from '../math/vec3';
import type { PlanetData } from '../world/Planet';
import type { PlanetView } from '../world/PlanetView';
import { applySurface } from '../art/Surfaces';

const VEIN_CHUNK = /* glsl */ `
uniform float material_emissiveIntensity;
uniform float uVeinTime;
uniform float uVeinAlarm;
uniform float uVeinTier;
uniform float uVeinDead;
void getEmission() {
  float t = vVertexColor.a;
  float speed = 0.18 + uVeinAlarm * 0.55;
  float local = fract(t * 2.5 - uVeinTime * speed);
  float band = smoothstep(0.0, 0.05, local) * (1.0 - smoothstep(0.05, 0.28 + uVeinAlarm * 0.12, local));
  float base = 0.05 + uVeinAlarm * 0.3 + uVeinTier * 0.07;
  float amp = 0.3 + uVeinAlarm * 2.1 + uVeinTier * 0.2;
  vec3 hostile = vec3(1.0, 0.32, 0.12);
  vec3 col = mix(vVertexColor.rgb, hostile * max(0.35, dot(vVertexColor.rgb, vec3(0.33))), smoothstep(0.62, 1.0, uVeinAlarm));
  dEmission = col * material_emissiveIntensity * (base + amp * band) * (1.0 - uVeinDead * 0.95);
}
`;

const veinCache = new WeakMap<PlanetData, VeinNodeGeometry[]>();
let podGeometry: ReturnType<typeof buildPodMesh> | null = null;

interface PodEntity {
  readonly id: string;
  readonly entity: Entity;
  readonly body: Entity;
}

interface VeinNodeRender {
  readonly id: string;
  readonly mi: MeshInstance;
  dead: number;
}

/** Spore pod material (shared by the view and the chunk 19 shader warm-up). */
function podMaterial(scope: ResourceScope): StandardMaterial {
  const pm = new StandardMaterial();
  pm.name = 'spore-pod';
  pm.diffuse = new Color(1, 1, 1);
  pm.diffuseVertexColor = true;
  pm.vertexColorGamma = true;
  applySurface(pm, 'membrane');
  pm.emissive = new Color(1, 0.48, 0.12);
  pm.emissiveVertexColor = true;
  pm.emissiveVertexColorChannel = 'a';
  pm.emissiveIntensity = 1.4;
  pm.update();
  scope.own(pm);
  return pm;
}

/** Mycelium vein-network material (heart worlds; shared with the chunk 19 shader warm-up). */
function veinMaterial(scope: ResourceScope): StandardMaterial {
  const vm = new StandardMaterial();
  vm.name = 'mycelium-veins';
  vm.diffuse = new Color(0.5, 0.42, 0.42);
  vm.diffuseVertexColor = true;
  vm.vertexColorGamma = true;
  applySurface(vm, 'strand');
  vm.emissive = new Color(1, 1, 1);
  vm.emissiveVertexColor = true;
  vm.emissiveIntensity = 1;
  vm.shaderChunksVersion = '2.24';
  vm.getShaderChunks(SHADERLANGUAGE_GLSL).set('emissivePS', VEIN_CHUNK);
  vm.setParameter('uVeinTime', 0);
  vm.setParameter('uVeinAlarm', 0);
  vm.setParameter('uVeinTier', 0);
  vm.update();
  scope.own(vm);
  return vm;
}

/**
 * Chunk 19: the materials an EnvironmentView creates on arrival at ANY world (the vein network
 * exists only on heart worlds), for the deploy-time shader warm-up: pods cast shadows, veins do not.
 */
export function environmentWarmMaterials(scope: ResourceScope): WarmMaterial[] {
  return [{ material: podMaterial(scope), castShadows: true }, { material: veinMaterial(scope), castShadows: false }];
}

export class EnvironmentView {
  private readonly pods: PodEntity[] = [];
  private readonly nodes: VeinNodeRender[] = [];
  private readonly podMaterial: StandardMaterial;
  private readonly veinMaterial: StandardMaterial;
  private time = 0;
  private alarm = 0;
  private tier = 0;
  reducedMotion = false;
  readonly triangles: number;

  constructor(app: AppBase, scope: ResourceScope, planet: PlanetData, view: PlanetView, private readonly env: EnvironmentSystem) {
    const device = app.graphicsDevice;
    const c = planet.spec.center;
    // ---- pods
    podGeometry ??= buildPodMesh();
    const podMesh: Mesh = createMesh(device, podGeometry.mesh, scope);
    const pm = podMaterial(scope);
    this.podMaterial = pm;
    const q = quat();
    const t1 = v3(), t2 = v3();
    let tris = 0;
    for (const p of env.pods) {
      const entity = new Entity(`pod-${p.id}`);
      entity.setLocalPosition(p.base.x - c.x, p.base.y - c.y, p.base.z - c.z);
      tangentBasis(p.up, t1, t2);
      // Right-handed frame: z = right × up = −(up × right) = −t2.
      t2.x = -t2.x; t2.y = -t2.y; t2.z = -t2.z;
      qFromBasis(q, t1, p.up, t2);
      entity.setLocalRotation(new Quat(q.x, q.y, q.z, q.w));
      const body = new Entity('body');
      body.addComponent('render', { meshInstances: [new MeshInstance(podMesh, pm)], castShadows: true, receiveShadows: true });
      entity.addChild(body);
      view.props.addChild(entity);
      entity.enabled = !p.destroyed;
      this.pods.push({ id: p.id, entity, body });
      tris += podGeometry.triangles;
    }
    // ---- veins
    const vm = veinMaterial(scope);
    this.veinMaterial = vm;
    if (env.veins.length > 0) {
      let geo = veinCache.get(planet);
      if (!geo) {
        const inputs = env.veins.map((v) => ({ id: v.id, dir: normalize(v3(), v3(v.base.x - c.x, v.base.y - c.y, v.base.z - c.z)) }));
        geo = buildVeinNetwork(planet.sampler, planet.spec.radius, inputs, planet.spec.seed ^ 0x5e1a);
        veinCache.set(planet, geo);
      }
      const root = new Entity('veins');
      for (const g of geo) {
        const mi = new MeshInstance(createMesh(device, g.mesh, scope), vm);
        const rec = env.veins.find((v) => v.id === g.id);
        const dead = rec?.destroyed ? 1 : 0;
        mi.setParameter('uVeinDead', dead);
        const e = new Entity(`vein-${g.id}`);
        e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: true });
        root.addChild(e);
        this.nodes.push({ id: g.id, mi, dead });
        tris += g.triangles;
      }
      view.props.addChild(root);
    }
    this.triangles = tris;
  }

  /** Per frame: `alarm` 0–100 of this world, global `tier` 0–3 (uniforms ease toward them). */
  update(dt: number, alarm: number, tier: number): void {
    this.time += dt;
    // Response level by band: Dormant dim, Alert lit, Agitated hotter, Hostile intense (eased ~1 s).
    const target = alarm >= 75 ? 1 : alarm >= 50 ? 0.62 : alarm >= 25 ? 0.36 : 0.05 + alarm / 600;
    const k = Math.min(1, dt * 1.2);
    this.alarm += (target - this.alarm) * k;
    this.tier += (tier - this.tier) * Math.min(1, dt * 0.6);
    const vm = this.veinMaterial;
    vm.setParameter('uVeinTime', this.time);
    vm.setParameter('uVeinAlarm', this.alarm);
    vm.setParameter('uVeinTier', this.tier);
    for (const n of this.nodes) {
      const rec = this.env.veins.find((v) => v.id === n.id);
      const want = rec?.destroyed ? 1 : 0;
      if (n.dead !== want) {
        n.dead = want > n.dead ? Math.min(want, n.dead + dt * 1.5) : want;
        n.mi.setParameter('uVeinDead', n.dead);
      }
    }
    // Pods: breathing glow, wobble on hits, hidden once ruptured.
    const motion = this.reducedMotion ? 0.4 : 1;
    this.podMaterial.emissiveIntensity = 1.2 + Math.sin(this.time * 2.2) * 0.35 * motion + this.alarm * 0.6;
    this.podMaterial.update();
    for (let i = 0; i < this.pods.length; i++) {
      const p = this.pods[i]!;
      const rec = this.env.pods[i]!;
      if (rec.destroyed) {
        if (p.entity.enabled) p.entity.enabled = false;
        continue;
      }
      const hit = Math.max(0, 1 - rec.lastHitAge / 0.3);
      const breathe = 1 + Math.sin(this.time * 2.2 + i * 1.7) * 0.04 * motion;
      const sq = hit * Math.sin(rec.lastHitAge * 40) * 0.12 * motion;
      p.body.setLocalScale(breathe + sq, breathe - sq + hit * 0.06, breathe + sq);
    }
  }

  get podsVisible(): number {
    return this.pods.filter((p) => p.entity.enabled).length;
  }

  /** Vein uniform levels (tests / screenshots). */
  get levels(): { alarm: number; tier: number; deadNodes: number } {
    return { alarm: this.alarm, tier: this.tier, deadNodes: this.nodes.filter((n) => n.dead > 0.5).length };
  }
}
