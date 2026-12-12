/**
 * GroundDecals — telegraphs PAINTED on the surface (spec §8.1 "paints landing warning on surface",
 * §7.3 "warning ring", "visible edges", §12.4 readable telegraphs): one dynamic additive mesh of quads
 * lying on the terrain, rebuilt every frame from simulation state (no persistent geometry):
 *  - `blob`: soft round fill (flat quad, radial gradient),
 *  - `ring`: a band conforming to the terrain (each vertex re-projected onto the surface),
 *  - `lane`: a strip along the ground (Bulwark charge path) with chevrons.
 * Render-only, capped (`capacity` quads), one draw call. The geometric shapes (ring + fill + icon-like
 * chevrons) carry the warning, not colour alone.
 */
import { BoundingBox, Entity, Mesh, MeshInstance, PRIMITIVE_TRIANGLES, Vec3, type AppBase } from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import { tangentBasis } from '../math/sphere';
import { v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { CollisionWorld } from '../world/CollisionWorld';
import { additiveMaterial, glowTexture } from './FxBatch';

const LIFT = 0.07;

export class GroundDecals {
  private readonly positions: Float32Array;
  private readonly colors: Uint8Array;
  private readonly uvs: Float32Array;
  private readonly mesh: Mesh;
  private readonly entity: Entity;
  private quads = 0;
  private readonly t1 = v3();
  private readonly t2 = v3();
  private readonly pa = v3();
  private readonly pb = v3();
  private readonly qa = v3();
  private readonly qb = v3();
  private readonly s = v3();
  lastQuadCount = 0;
  /**
   * High-contrast colour mode (§11.5): `threat` telegraphs become saturated warning yellow (the
   * shapes — rings, lanes, chevrons — still carry the meaning), `objective` rings near-white magenta.
   */
  contrast: 'none' | 'threat' | 'objective' = 'none';

  constructor(app: AppBase, scope: ResourceScope, parent: Entity, private collision: CollisionWorld, readonly capacity = 900) {
    const device = app.graphicsDevice;
    const material = additiveMaterial('fx-ground', glowTexture(device, scope), 1.7, scope);
    const v = capacity * 4;
    this.positions = new Float32Array(v * 3);
    this.colors = new Uint8Array(v * 4);
    this.uvs = new Float32Array(v * 2);
    const idx = new Uint16Array(capacity * 6);
    for (let q = 0; q < capacity; q++) idx.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6);
    this.mesh = new Mesh(device);
    this.mesh.setPositions(this.positions);
    this.mesh.setColors32(this.colors);
    this.mesh.setUvs(0, this.uvs);
    this.mesh.setIndices(idx);
    this.mesh.update(PRIMITIVE_TRIANGLES, false);
    this.mesh.aabb = new BoundingBox(new Vec3(0, 0, 0), new Vec3(1e4, 1e4, 1e4));
    scope.own(this.mesh);
    const mi = new MeshInstance(this.mesh, material);
    mi.cull = false;
    this.entity = new Entity('fx-ground-decals');
    this.entity.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
    parent.addChild(this.entity);
  }

  setCollision(c: CollisionWorld): void {
    this.collision = c;
  }

  /** Point on the terrain below `p` lifted along the up (decals sit just above the ground). */
  private ground(p: V3): V3 {
    const C = this.collision;
    const up = C.upAt(p, this.s);
    p.x += up.x * 1.5; p.y += up.y * 1.5; p.z += up.z * 1.5;
    C.surfacePointBelow(p, p);
    p.x += up.x * LIFT; p.y += up.y * LIFT; p.z += up.z * LIFT;
    return p;
  }

  private quad(a: ReadonlyV3, b: ReadonlyV3, c: ReadonlyV3, d: ReadonlyV3, r: number, g: number, bl: number, uv: readonly number[]): void {
    if (this.quads >= this.capacity) return;
    const p = this.positions;
    const o = this.quads * 12;
    p[o] = a.x; p[o + 1] = a.y; p[o + 2] = a.z;
    p[o + 3] = b.x; p[o + 4] = b.y; p[o + 5] = b.z;
    p[o + 6] = c.x; p[o + 7] = c.y; p[o + 8] = c.z;
    p[o + 9] = d.x; p[o + 10] = d.y; p[o + 11] = d.z;
    this.uvs.set(uv, this.quads * 8);
    const col = this.colors;
    const co = this.quads * 16;
    if (this.contrast !== 'none') {
      const k = Math.min(1, Math.max(r, g, bl) * 1.7);
      if (this.contrast === 'threat') { r = k; g = k * 0.86; bl = k * 0.05; } else { r = k; g = k * 0.72; bl = k; }
    }
    const R = byte(r), G = byte(g), B = byte(bl);
    for (let k = 0; k < 4; k++) {
      col[co + k * 4] = R; col[co + k * 4 + 1] = G; col[co + k * 4 + 2] = B; col[co + k * 4 + 3] = 255;
    }
    this.quads++;
  }

  /** Soft round fill of `radius` flat on the ground at `centre`. */
  blob(centre: ReadonlyV3, up: ReadonlyV3, radius: number, r: number, g: number, b: number): void {
    tangentBasis(up, this.t1, this.t2);
    const c = this.ground(v3(centre.x, centre.y, centre.z));
    const T1 = this.t1, T2 = this.t2;
    const P = (sx: number, sy: number, out: V3): V3 => {
      out.x = c.x + (T1.x * sx + T2.x * sy) * radius; out.y = c.y + (T1.y * sx + T2.y * sy) * radius; out.z = c.z + (T1.z * sx + T2.z * sy) * radius;
      return out;
    };
    this.quad(P(-1, -1, this.pa), P(1, -1, this.pb), P(1, 1, this.qa), P(-1, 1, this.qb), r, g, b, BLOB_UV);
  }

  /** Band of `width` at `radius` around `centre`, following the terrain. `arc` ∈ (0,1] draws a dashed fraction. */
  ring(centre: ReadonlyV3, up: ReadonlyV3, radius: number, width: number, r: number, g: number, b: number, segments = 32, dash = 1, phase = 0): void {
    tangentBasis(up, this.t1, this.t2);
    const T1 = v3(this.t1.x, this.t1.y, this.t1.z), T2 = v3(this.t2.x, this.t2.y, this.t2.z);
    const pt = (rad: number, a: number, out: V3): V3 => {
      out.x = centre.x + (T1.x * Math.cos(a) + T2.x * Math.sin(a)) * rad;
      out.y = centre.y + (T1.y * Math.cos(a) + T2.y * Math.sin(a)) * rad;
      out.z = centre.z + (T1.z * Math.cos(a) + T2.z * Math.sin(a)) * rad;
      return this.ground(out);
    };
    const r0 = Math.max(0, radius - width * 0.5), r1 = radius + width * 0.5;
    for (let i = 0; i < segments; i++) {
      const a0 = phase + (i / segments) * Math.PI * 2;
      const a1 = phase + ((i + dash) / segments) * Math.PI * 2;
      this.quad(pt(r0, a0, this.pa), pt(r0, a1, this.pb), pt(r1, a1, this.qa), pt(r1, a0, this.qb), r, g, b, BAND_UV);
    }
  }

  /** Progress arc: the first `fraction` (0–1) of a ring, starting at `phase`, in `segments` steps. */
  arc(centre: ReadonlyV3, up: ReadonlyV3, radius: number, width: number, fraction: number, r: number, g: number, b: number, segments = 48, phase = 0): void {
    const n = Math.max(0, Math.min(segments, Math.round(segments * Math.max(0, Math.min(1, fraction)))));
    if (n === 0) return;
    tangentBasis(up, this.t1, this.t2);
    const T1 = v3(this.t1.x, this.t1.y, this.t1.z), T2 = v3(this.t2.x, this.t2.y, this.t2.z);
    const pt = (rad: number, a: number, out: V3): V3 => {
      out.x = centre.x + (T1.x * Math.cos(a) + T2.x * Math.sin(a)) * rad;
      out.y = centre.y + (T1.y * Math.cos(a) + T2.y * Math.sin(a)) * rad;
      out.z = centre.z + (T1.z * Math.cos(a) + T2.z * Math.sin(a)) * rad;
      return this.ground(out);
    };
    const r0 = Math.max(0, radius - width * 0.5), r1 = radius + width * 0.5;
    for (let i = 0; i < n; i++) {
      const a0 = phase + (i / segments) * Math.PI * 2;
      const a1 = phase + ((i + 0.9) / segments) * Math.PI * 2;
      this.quad(pt(r0, a0, this.pa), pt(r0, a1, this.pb), pt(r1, a1, this.qa), pt(r1, a0, this.qb), r, g, b, BAND_UV);
    }
  }

  /** Strip of `width` from `from` along tangent `dir` for `length` metres, with chevrons. */
  lane(from: ReadonlyV3, dir: ReadonlyV3, up: ReadonlyV3, length: number, width: number, r: number, g: number, b: number, chevronPhase = 0): void {
    const side = v3(dir.y * up.z - dir.z * up.y, dir.z * up.x - dir.x * up.z, dir.x * up.y - dir.y * up.x);
    const l = Math.hypot(side.x, side.y, side.z) || 1;
    side.x /= l; side.y /= l; side.z /= l;
    const steps = Math.max(2, Math.ceil(length / 0.8));
    const at = (d: number, s: number, out: V3): V3 => {
      out.x = from.x + dir.x * d + side.x * s; out.y = from.y + dir.y * d + side.y * s; out.z = from.z + dir.z * d + side.z * s;
      return this.ground(out);
    };
    const h = width * 0.5;
    for (let i = 0; i < steps; i++) {
      const d0 = (i / steps) * length, d1 = ((i + 1) / steps) * length;
      // Two soft edge lines (the lane's borders).
      this.quad(at(d0, -h - 0.12, this.pa), at(d1, -h - 0.12, this.pb), at(d1, -h + 0.12, this.qa), at(d0, -h + 0.12, this.qb), r, g, b, BAND_UV);
      this.quad(at(d0, h - 0.12, this.pa), at(d1, h - 0.12, this.pb), at(d1, h + 0.12, this.qa), at(d0, h + 0.12, this.qb), r, g, b, BAND_UV);
    }
    // Chevrons pointing along the charge, scrolling forward.
    const n = Math.max(1, Math.floor(length / 1.6));
    for (let i = 0; i < n; i++) {
      const d = ((i + (chevronPhase % 1)) / n) * length;
      const tipD = d + h * 0.8;
      this.quad(at(d, -h * 0.8, this.pa), at(d + 0.25, -h * 0.8, this.pb), at(tipD + 0.25, 0, this.qa), at(tipD, 0, this.qb), r * 0.8, g * 0.8, b * 0.8, BAND_UV);
      this.quad(at(tipD, 0, this.pa), at(tipD + 0.25, 0, this.pb), at(d + 0.25, h * 0.8, this.qa), at(d, h * 0.8, this.qb), r * 0.8, g * 0.8, b * 0.8, BAND_UV);
    }
  }

  /** Upload this frame's quads. */
  flush(): void {
    this.lastQuadCount = this.quads;
    this.positions.fill(0, this.quads * 12);
    this.mesh.setPositions(this.positions);
    this.mesh.setColors32(this.colors);
    this.mesh.setUvs(0, this.uvs);
    this.mesh.update(PRIMITIVE_TRIANGLES, false);
    const prim = this.mesh.primitive[0];
    if (prim) prim.count = this.quads * 6;
    this.entity.enabled = this.quads > 0;
    this.quads = 0;
  }
}

const BLOB_UV = [0, 0, 1, 0, 1, 1, 0, 1];
const BAND_UV = [0.5, 0, 0.5, 0, 0.5, 1, 0.5, 1];

function byte(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
}
