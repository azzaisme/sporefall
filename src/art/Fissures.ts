/**
 * Fissure geometry for damaged Mycelite deposits (spec §6.1 "first hit bright fissures, 50 %
 * cracks deepen"). Pure: intersects the crystal's own faceted triangles with a few random planes,
 * keeping the pieces within a radius of a seed point on the surface, so every crack line lies
 * exactly ON the crystal facets (it follows the silhouette instead of floating in front of it).
 * Each segment becomes a thin glowing strip in the facet plane, offset slightly along the facet
 * normal. Output is model space (same as the deposit mesh).
 */
import type { MeshData } from '../world/PlanetGeometry';
import type { Rng } from '../math/seededRandom';

export interface FissureMesh {
  readonly positions: Float32Array;
  readonly colors: Uint8Array;
  readonly uvs: Float32Array;
  readonly indices: Uint16Array;
  readonly segments: number;
}

export interface FissureOptions {
  readonly cracks: number;
  /** Max crack extent around its seed point (model units). */
  readonly radius: number;
  /** Strip width (model units). */
  readonly width: number;
  readonly color: readonly [number, number, number];
}

/** Cut the triangles of `mesh` with random planes; returns strip quads along the cut lines. */
export function buildFissures(mesh: MeshData, rng: Rng, o: FissureOptions): FissureMesh {
  const P = mesh.positions;
  const I = mesh.indices;
  const triCount = I.length / 3;
  const segs: number[] = []; // ax ay az bx by bz nx ny nz
  if (triCount > 0) {
    for (let c = 0; c < o.cracks; c++) {
      // Seed: centroid of a random triangle (area-agnostic is fine for small faceted crystals).
      const t = rng.int(0, triCount - 1);
      const i0 = I[t * 3]! * 3, i1 = I[t * 3 + 1]! * 3, i2 = I[t * 3 + 2]! * 3;
      const sx = (P[i0]! + P[i1]! + P[i2]!) / 3, sy = (P[i0 + 1]! + P[i1 + 1]! + P[i2 + 1]!) / 3, sz = (P[i0 + 2]! + P[i1 + 2]! + P[i2 + 2]!) / 3;
      // Random plane through the seed; bias toward planes containing the up axis (vertical cracks).
      let nx = rng.range(-1, 1), ny = rng.range(-0.45, 0.45), nz = rng.range(-1, 1);
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const r = o.radius * rng.range(0.6, 1.1);
      for (let k = 0; k < triCount; k++) {
        const a = I[k * 3]! * 3, b = I[k * 3 + 1]! * 3, d = I[k * 3 + 2]! * 3;
        const da = (P[a]! - sx) * nx + (P[a + 1]! - sy) * ny + (P[a + 2]! - sz) * nz;
        const db = (P[b]! - sx) * nx + (P[b + 1]! - sy) * ny + (P[b + 2]! - sz) * nz;
        const dd = (P[d]! - sx) * nx + (P[d + 1]! - sy) * ny + (P[d + 2]! - sz) * nz;
        const pts: number[] = [];
        edgeCut(P, a, b, da, db, pts);
        edgeCut(P, b, d, db, dd, pts);
        edgeCut(P, d, a, dd, da, pts);
        if (pts.length < 6) continue;
        const mx = (pts[0]! + pts[3]!) / 2 - sx, my = (pts[1]! + pts[4]!) / 2 - sy, mz = (pts[2]! + pts[5]!) / 2 - sz;
        if (Math.hypot(mx, my, mz) > r) continue;
        // Facet normal.
        const ex = P[b]! - P[a]!, ey = P[b + 1]! - P[a + 1]!, ez = P[b + 2]! - P[a + 2]!;
        const fx = P[d]! - P[a]!, fy = P[d + 1]! - P[a + 1]!, fz = P[d + 2]! - P[a + 2]!;
        let fnx = ey * fz - ez * fy, fny = ez * fx - ex * fz, fnz = ex * fy - ey * fx;
        const fl = Math.hypot(fnx, fny, fnz) || 1;
        fnx /= fl; fny /= fl; fnz /= fl;
        segs.push(pts[0]!, pts[1]!, pts[2]!, pts[3]!, pts[4]!, pts[5]!, fnx, fny, fnz);
      }
    }
  }
  const n = Math.min(segs.length / 9, 16000);
  const positions = new Float32Array(n * 12);
  const colors = new Uint8Array(n * 16);
  const uvs = new Float32Array(n * 8);
  const indices = new Uint16Array(n * 6);
  const h = o.width / 2;
  const off = o.width * 0.35;
  for (let s = 0; s < n; s++) {
    const q = s * 9;
    const ax = segs[q]!, ay = segs[q + 1]!, az = segs[q + 2]!, bx = segs[q + 3]!, by = segs[q + 4]!, bz = segs[q + 5]!;
    const nx = segs[q + 6]!, ny = segs[q + 7]!, nz = segs[q + 8]!;
    // Width direction in the facet plane: normal × segment.
    let wx = ny * (bz - az) - nz * (by - ay), wy = nz * (bx - ax) - nx * (bz - az), wz = nx * (by - ay) - ny * (bx - ax);
    const wl = Math.hypot(wx, wy, wz) || 1;
    wx = (wx / wl) * h; wy = (wy / wl) * h; wz = (wz / wl) * h;
    // Slightly extend along the segment so neighbouring facets' strips overlap at the edges.
    const lx = (bx - ax) * 0.08, ly = (by - ay) * 0.08, lz = (bz - az) * 0.08;
    const ox = nx * off, oy = ny * off, oz = nz * off;
    positions.set([
      ax - lx - wx + ox, ay - ly - wy + oy, az - lz - wz + oz,
      bx + lx - wx + ox, by + ly - wy + oy, bz + lz - wz + oz,
      bx + lx + wx + ox, by + ly + wy + oy, bz + lz + wz + oz,
      ax - lx + wx + ox, ay - ly + wy + oy, az - lz + wz + oz,
    ], s * 12);
    // Brightness varies per strip (some fissures glow hotter).
    const k = 0.65 + 0.35 * Math.abs(Math.sin(s * 12.9898));
    for (let v = 0; v < 4; v++) colors.set([Math.round(o.color[0] * 255 * k), Math.round(o.color[1] * 255 * k), Math.round(o.color[2] * 255 * k), 255], s * 16 + v * 4);
    // u fixed at the texture centre line; v across the width → soft cross-section only.
    uvs.set([0.5, 0, 0.5, 0, 0.5, 1, 0.5, 1], s * 8);
    indices.set([s * 4, s * 4 + 1, s * 4 + 2, s * 4, s * 4 + 2, s * 4 + 3], s * 6);
  }
  return { positions, colors, uvs, indices, segments: n };
}

function edgeCut(P: Float32Array, a: number, b: number, da: number, db: number, out: number[]): void {
  if ((da > 0) === (db > 0) || da === db) return;
  const t = da / (da - db);
  out.push(P[a]! + (P[b]! - P[a]!) * t, P[a + 1]! + (P[b + 1]! - P[a + 1]!) * t, P[a + 2]! + (P[b + 2]! - P[a + 2]!) * t);
}
