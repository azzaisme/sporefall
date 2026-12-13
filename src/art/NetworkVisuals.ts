/**
 * NetworkVisuals (spec §12.3 "interplanetary threads", §12.4 "Fungal network") — renders the
 * strands from `NetworkGeometry` with one shared material whose emissive shader chunk drives a
 * slow pulse travelling along every strand (uniforms only; no per-frame geometry work). A global
 * pulse (`triggerGlobalPulse(worldId)`, called by chunks 09/10 after each heart harvest) runs
 * outward from a world along the graph, hop by hop. Non-colliding: never part of CollisionWorld.
 */
import { BLEND_ADDITIVE, Color, CULLFACE_NONE, Entity, MeshInstance, SHADERLANGUAGE_GLSL, StandardMaterial, type AppBase } from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import type { WorldId } from '../config/world';
import type { BeltLayout } from '../world/BeltGenerator';
import type { PlanetSurvey } from '../world/Planet';
import { createMesh } from './MeshFactory';
import { buildNetworkGeometry, type StrandGeometry } from './NetworkGeometry';
import { applySurface } from './Surfaces';

const PULSE_CHUNK_SRC = /* glsl */ `
uniform float material_emissiveIntensity;
uniform float uNetTime;
uniform float uNetIntensity;
uniform float uNetGlobalTime;
uniform float uEdgeDelay;
uniform float uEdgeDir;
uniform float uNetTier;
uniform float uDimA;
uniform float uDimB;
uniform float uNetDim;
uniform float uNetSync;
void getEmission() {
  float t = vVertexColor.a;
  // Two slow pulses per strand drifting a → b.
  float local = fract(t * 2.0 - uNetTime * 0.07);
  float band = smoothstep(0.0, 0.04, local) * (1.0 - smoothstep(0.04, 0.2, local));
  // Global pulse: a bright front crossing each edge one hop after the previous one.
  float tg = uEdgeDir > 0.0 ? t : 1.0 - t;
  float front = (uNetGlobalTime - uEdgeDelay) * 0.9;
  float g = (1.0 - smoothstep(0.0, 0.16, abs(tg - front))) * step(-0.2, front) * step(front, 1.25);
  // Global hostility: brighter strands and, at Critical, a slow belt-wide breathing of the bridges
  // (≈ 0.2 Hz — never rapid flashing). Colour warms toward threat orange tier by tier.
  float breathe = step(2.5, uNetTier) * (0.5 + 0.5 * sin(uNetTime * 1.25 - t * 6.2831));
  vec3 col = mix(vVertexColor.rgb, vec3(1.0, 0.34, 0.16) * 0.7, min(1.0, uNetTier / 3.0));
  // Harvested hearts: the strands dim around those nodes (stronger during the escape sequence).
  float dim = uDimA * (1.0 - smoothstep(0.0, 0.55, t)) + uDimB * smoothstep(0.45, 1.0, t);
  float keep = 1.0 - uNetDim * 0.85 * clamp(dim, 0.0, 1.0);
  dEmission = SHEATH_FADE keep * col * material_emissiveIntensity * uNetIntensity * (0.4 + uNetTier * 0.12 + (0.85 + uNetTier * 0.35) * band + 1.4 * breathe + 3.0 * g + 2.2 * uNetSync);
}
`;

/** Strand body: full emission. Sheath: faded in with view depth (only reads from afar). */
const PULSE_CHUNK = PULSE_CHUNK_SRC.replace('SHEATH_FADE', '');
const SHEATH_CHUNK = PULSE_CHUNK_SRC.replace('SHEATH_FADE', 'smoothstep(12.0, 55.0, 1.0 / gl_FragCoord.w) *');

interface EdgeRender {
  readonly a: WorldId;
  readonly b: WorldId;
  readonly mi: MeshInstance;
  readonly glow: MeshInstance | null;
}

export class NetworkVisuals {
  readonly root: Entity;
  readonly geometry: readonly StrandGeometry[];
  private readonly material: StandardMaterial;
  /** Additive sheath (same pulse chunk, unlit, soft): the strands read from the belt overview. */
  private readonly glowMaterial: StandardMaterial;
  private readonly edges: EdgeRender[] = [];
  private time = 0;
  private globalTime = -1000;
  /** Base glow multiplier (global hostility tier hook, chunk 09). */
  intensity = 1;
  /** Global hostility tier shown by the strands (eased toward `targetTier`). */
  tier = 0;
  targetTier = 0;
  readonly triangles: number;

  constructor(app: AppBase, scope: ResourceScope, private readonly belt: BeltLayout, planets: ReadonlyMap<WorldId, PlanetSurvey>) {
    const device = app.graphicsDevice;
    this.root = scope.own(new Entity('fungal-network'));
    const m = new StandardMaterial();
    m.name = 'fungal-network';
    m.diffuse = new Color(0.55, 0.55, 0.55);
    m.diffuseVertexColor = true;
    m.vertexColorGamma = true;
    m.emissive = new Color(1, 1, 1);
    m.emissiveVertexColor = true;
    m.emissiveIntensity = 1;
    applySurface(m, 'strand');
    m.shaderChunksVersion = '2.24';
    m.getShaderChunks(SHADERLANGUAGE_GLSL).set('emissivePS', PULSE_CHUNK);
    m.setParameter('uNetTime', 0);
    m.setParameter('uNetIntensity', 1);
    m.setParameter('uNetGlobalTime', this.globalTime);
    m.setParameter('uNetTier', 0);
    m.setParameter('uNetDim', 0);
    m.setParameter('uNetSync', 0);
    m.update();
    scope.own(m);
    this.material = m;
    const gm = new StandardMaterial();
    gm.name = 'fungal-network-glow';
    gm.useLighting = false;
    gm.useFog = false;
    gm.useSkybox = false;
    gm.diffuse = new Color(0, 0, 0);
    gm.emissive = new Color(1, 1, 1);
    gm.emissiveVertexColor = true;
    gm.vertexColorGamma = true;
    gm.emissiveIntensity = 0.22;
    gm.blendType = BLEND_ADDITIVE;
    gm.depthWrite = false;
    gm.cull = CULLFACE_NONE;
    gm.shaderChunksVersion = '2.24';
    gm.getShaderChunks(SHADERLANGUAGE_GLSL).set('emissivePS', SHEATH_CHUNK);
    gm.update();
    scope.own(gm);
    this.glowMaterial = gm;
    this.geometry = buildNetworkGeometry(belt, planets);
    let tris = 0;
    for (const s of this.geometry) {
      if (!s.mesh) continue;
      const mi = new MeshInstance(createMesh(device, s.mesh, scope), m);
      mi.setParameter('uEdgeDelay', 0);
      mi.setParameter('uEdgeDir', 1);
      mi.setParameter('uDimA', 0);
      mi.setParameter('uDimB', 0);
      let glow: MeshInstance | null = null;
      if (s.glow) {
        glow = new MeshInstance(createMesh(device, s.glow, scope), gm);
        glow.setParameter('uEdgeDelay', 0);
        glow.setParameter('uEdgeDir', 1);
        glow.setParameter('uDimA', 0);
        glow.setParameter('uDimB', 0);
        tris += s.glow.indices.length / 3;
      }
      const e = new Entity(`strand-${s.edgeId}`);
      e.addComponent('render', { meshInstances: glow ? [mi, glow] : [mi], castShadows: false, receiveShadows: false });
      this.root.addChild(e);
      this.edges.push({ a: s.a, b: s.b, mi, glow });
      tris += s.mesh.indices.length / 3;
    }
    this.triangles = tris;
  }

  get strandCount(): number {
    return this.edges.length;
  }

  /** Seconds since the last global pulse (negative = none yet). */
  get globalPulseAge(): number {
    return this.globalTime < -999 ? -1 : this.globalTime;
  }

  /**
   * Global pulse after a heart harvest (spec §12.4): a bright front leaves `from` and crosses
   * the graph edge by edge (one hop ≈ 1.1 s). Hook for chunks 09/10.
   */
  triggerGlobalPulse(from: WorldId): void {
    const hops = new Map<WorldId, number>([[from, 0]]);
    const q: WorldId[] = [from];
    while (q.length) {
      const n = q.shift() as WorldId;
      for (const e of this.belt.edges) {
        const m = e.a === n ? e.b : e.b === n ? e.a : null;
        if (m && !hops.has(m)) {
          hops.set(m, (hops.get(n) as number) + 1);
          q.push(m);
        }
      }
    }
    for (const e of this.edges) {
      const ha = hops.get(e.a) ?? 99;
      const hb = hops.get(e.b) ?? 99;
      for (const mi of e.glow ? [e.mi, e.glow] : [e.mi]) {
        mi.setParameter('uEdgeDelay', Math.min(ha, hb) * 1.1);
        mi.setParameter('uEdgeDir', ha <= hb ? 1 : -1);
      }
    }
    this.globalTime = 0;
  }

  /** Harvested heart worlds: strands dim around them (`strength` 0–1, eased per frame). */
  dimTarget = 0;
  dim = 0;
  /** Escape sequence: every strand pulses in synchrony (0–1). */
  sync = 0;
  private harvestedKey = '';

  setHarvested(ids: readonly WorldId[]): void {
    const key = ids.slice().sort().join(',');
    if (key === this.harvestedKey) return;
    this.harvestedKey = key;
    const set = new Set(ids);
    for (const e of this.edges) {
      for (const mi of e.glow ? [e.mi, e.glow] : [e.mi]) {
        mi.setParameter('uDimA', set.has(e.a) ? 1 : 0);
        mi.setParameter('uDimB', set.has(e.b) ? 1 : 0);
      }
    }
  }

  /** Per-frame (real time while the run renders; frozen while paused by passing dt = 0). */
  update(dt: number): void {
    this.time += dt;
    if (this.globalTime > -999) {
      this.globalTime += dt;
      if (this.globalTime > 30) this.globalTime = -1000;
    }
    for (const m of [this.material, this.glowMaterial]) this.applyUniforms(m, dt);
  }

  private applyUniforms(m: StandardMaterial, dt: number): void {
    if (m === this.material) {
      // The tier change eases in behind the hop-by-hop global pulse (≈ 4 s), not as a flash.
      this.tier += (this.targetTier - this.tier) * Math.min(1, dt * 0.35);
      this.intensity = 1 + this.tier * 0.3;
      this.dim += (this.dimTarget - this.dim) * Math.min(1, dt * 0.8);
    }
    m.setParameter('uNetTime', this.time);
    m.setParameter('uNetIntensity', this.intensity);
    m.setParameter('uNetTier', this.tier);
    m.setParameter('uNetGlobalTime', this.globalTime);
    m.setParameter('uNetDim', this.dim);
    m.setParameter('uNetSync', this.sync);
  }

}
