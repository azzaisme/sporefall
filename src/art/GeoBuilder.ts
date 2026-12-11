/**
 * GeoBuilder — pure (GPU-free) mesh assembly for procedural props (spec §12.3). Produces
 * `MeshData` (positions, normals, RGBA colours, indices) that `MeshFactory` uploads through the
 * PlayCanvas Mesh API. Supports faceted (flat-shaded) triangles for rock/crystal and smooth
 * lathe surfaces for fungi. Vertex alpha is an emissive mask (materials map it to glow).
 */
import type { MeshData } from '../world/PlanetGeometry';

export type RGBA = readonly [number, number, number, number];
export type P3 = readonly [number, number, number];

export function rgb(hex: string, emissive = 0): RGBA {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), Math.round(Math.min(1, Math.max(0, emissive)) * 255)];
}

export function mixColor(a: RGBA, b: RGBA, t: number): RGBA {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
}

export function shade(c: RGBA, k: number): RGBA {
  return [c[0] * k, c[1] * k, c[2] * k, c[3]];
}

export class GeoBuilder {
  private readonly pos: number[] = [];
  private readonly nrm: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];
  /** Optional per-vertex bone index stream (rigid skinning for articulated creatures). */
  private readonly bones: number[] = [];
  /** Bone index assigned to vertices created from now on. */
  bone = 0;

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  get triangleCount(): number {
    return this.idx.length / 3;
  }

  vertex(p: P3, n: P3, c: RGBA): number {
    const i = this.pos.length / 3;
    this.pos.push(p[0], p[1], p[2]);
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    this.nrm.push(n[0] / l, n[1] / l, n[2] / l);
    this.col.push(clampByte(c[0]), clampByte(c[1]), clampByte(c[2]), clampByte(c[3]));
    this.bones.push(this.bone);
    return i;
  }

  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  /** Flat-shaded triangle (counter-clockwise seen from the front). */
  flatTri(a: P3, b: P3, c: P3, color: RGBA, colorB: RGBA = color, colorC: RGBA = color): void {
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2];
    const fx = c[0] - a[0], fy = c[1] - a[1], fz = c[2] - a[2];
    const n: P3 = [ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx];
    const i0 = this.vertex(a, n, color);
    const i1 = this.vertex(b, n, colorB);
    const i2 = this.vertex(c, n, colorC);
    this.tri(i0, i1, i2);
  }

  flatQuad(a: P3, b: P3, c: P3, d: P3, color: RGBA, colorTop: RGBA = color): void {
    // a,b bottom; c,d top (a→b→c→d counter-clockwise)
    this.flatTri(a, b, c, color, color, colorTop);
    this.flatTri(a, c, d, color, colorTop, colorTop);
  }

  /** Append another builder's output transformed by a 3×4 affine matrix (row-major rotation+translation, uniform scale). */
  append(other: GeoBuilder, m: Affine): void {
    const base = this.vertexCount;
    const op = other.pos;
    const on = other.nrm;
    for (let i = 0; i < op.length; i += 3) {
      const x = op[i] as number, y = op[i + 1] as number, z = op[i + 2] as number;
      this.pos.push(m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]);
      const nx = on[i] as number, ny = on[i + 1] as number, nz = on[i + 2] as number;
      const tx = m[0] * nx + m[1] * ny + m[2] * nz;
      const ty = m[4] * nx + m[5] * ny + m[6] * nz;
      const tz = m[8] * nx + m[9] * ny + m[10] * nz;
      const l = Math.hypot(tx, ty, tz) || 1;
      this.nrm.push(tx / l, ty / l, tz / l);
    }
    for (const c of other.col) this.col.push(c);
    for (let i = 0; i < other.bones.length; i++) this.bones.push(this.bone);
    for (const i of other.idx) this.idx.push(i + base);
  }

  build(): MeshData {
    const vc = this.vertexCount;
    return {
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.nrm),
      colors: new Uint8Array(this.col),
      indices: vc > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx),
    };
  }

  /** Per-vertex bone indices (one per vertex, rigid skinning). */
  boneIndices(): Uint8Array {
    return new Uint8Array(this.bones);
  }

  /** Axis-aligned bounds [minX,minY,minZ,maxX,maxY,maxZ]. */
  bounds(): [number, number, number, number, number, number] {
    const b: [number, number, number, number, number, number] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.pos.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = this.pos[i + k] as number;
        if (v < b[k]!) b[k] = v;
        if (v > b[k + 3]!) b[k + 3] = v;
      }
    }
    return b;
  }
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/** Row-major 3×4 affine matrix. */
export type Affine = readonly [number, number, number, number, number, number, number, number, number, number, number, number];

/** Rotation from Euler-ish (tilt around X then Z, then yaw around Y), uniform scale s, translation t. */
export function affine(yaw: number, tiltX: number, tiltZ: number, s: number, t: P3): Affine {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cx = Math.cos(tiltX), sx = Math.sin(tiltX);
  const cz = Math.cos(tiltZ), sz = Math.sin(tiltZ);
  // R = Ry * Rz * Rx
  const rx = [1, 0, 0, 0, cx, -sx, 0, sx, cx];
  const rz = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
  const ry = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  const m1 = mul3(rz, rx);
  const r = mul3(ry, m1);
  return [r[0]! * s, r[1]! * s, r[2]! * s, t[0], r[3]! * s, r[4]! * s, r[5]! * s, t[1], r[6]! * s, r[7]! * s, r[8]! * s, t[2]];
}

function mul3(a: number[], b: number[]): number[] {
  const o: number[] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(a[i * 3]! * b[j]! + a[i * 3 + 1]! * b[3 + j]! + a[i * 3 + 2]! * b[6 + j]!);
  return o;
}

export const IDENTITY: Affine = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
