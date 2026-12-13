/**
 * Organic sweep factory (chunk 17 render & geometry audit). One shared builder for every
 * tube-like organic part — creature limbs, claws, fangs, thorns, mycelium strands, vein
 * networks — replacing the stretched flat-shaded prisms (`limb`) and the chains of separately
 * capped prisms (`claw`, `strand`) the creatures were assembled from:
 *  - ONE continuous surface along a polyline (parallel-transported ring frames, no hidden caps
 *    at every joint — that saved more triangles than the new rings cost),
 *  - taper per point, an optional muscle bulge and bow (curvature) for two-point limbs,
 *  - domed end caps (the cap centre is pushed out along the axis by half the radius),
 *  - smooth normals recomputed from the final surface (`GeoBuilder.smoothNormals`), so taper,
 *    bow and bulge shade correctly and ring seams never show.
 * Pure geometry, no RNG: collision (analytic shapes) is never derived from it.
 */
import { GeoBuilder, mixColor, type P3, type RGBA } from './GeoBuilder';

type V = [number, number, number];
const sub = (a: P3, b: P3): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: P3, b: P3): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: P3, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: P3, b: P3): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: P3): V => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const perp = (d: P3): V => norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));

export interface SweepOptions {
  readonly pts: readonly P3[];
  readonly radii: readonly number[];
  readonly colors: readonly RGBA[];
  readonly sides: number;
  /** Domed caps (default both true). A radius ≤ 0.002 at an end closes to a point instead. */
  readonly capStart?: boolean;
  readonly capEnd?: boolean;
}

/** Organic tube along a polyline with smooth normals and domed caps. */
export function sweep(b: GeoBuilder, o: SweepOptions): void {
  const n = o.pts.length;
  if (n < 2) return;
  const sides = Math.max(3, o.sides);
  const v0 = b.vertexCount;
  const i0 = b.indexCount;
  const tangent = (i: number): V => norm(sub(o.pts[Math.min(n - 1, i + 1)]!, o.pts[Math.max(0, i - 1)]!));
  let u = perp(tangent(0));
  const ring: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = tangent(i);
    u = norm(sub(u, mul(t, dot(u, t))));
    const w = cross(t, u);
    const p = o.pts[i]!;
    const r = o.radii[i]!;
    ring.push(b.vertexCount);
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const dir = add(mul(u, Math.cos(a)), mul(w, Math.sin(a)));
      b.vertex(add(p, mul(dir, r)), dir, o.colors[i]!);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let s = 0; s < sides; s++) {
      const s2 = (s + 1) % sides;
      const a = ring[i]! + s, bq = ring[i]! + s2, c = ring[i + 1]! + s, d = ring[i + 1]! + s2;
      // Outward winding (ring runs u → w = t × u, counter-clockwise seen from +t).
      b.tri(a, d, c);
      b.tri(a, bq, d);
    }
  }
  const cap = (i: number, outward: number) => {
    const t = mul(tangent(i), outward);
    const r = o.radii[i]!;
    const tip = b.vertex(add(o.pts[i]!, mul(t, r * 0.55)), t, o.colors[i]!);
    for (let s = 0; s < sides; s++) {
      const s2 = (s + 1) % sides;
      if (outward > 0) b.tri(ring[i]! + s, ring[i]! + s2, tip);
      else b.tri(ring[i]! + s2, ring[i]! + s, tip);
    }
  };
  if (o.capStart !== false && o.radii[0]! > 0.002) cap(0, -1);
  if (o.capEnd !== false && o.radii[n - 1]! > 0.002) cap(n - 1, 1);
  b.smoothNormals(v0, i0);
}

/**
 * Organic limb segment a → c (replaces the flat tapered prism): three rings with a muscle bulge
 * just above the middle and a slight bow, domed caps, smooth shading.
 */
export function organicLimb(b: GeoBuilder, a: P3, c: P3, r0: number, r1: number, sides: number, col0: RGBA, col1: RGBA, bulge = 0.12, bow = 0.05): void {
  const d = sub(c, a);
  const len = Math.hypot(d[0], d[1], d[2]);
  const side = perp(norm(d));
  const mid = add(add(a, mul(d, 0.45)), mul(side, len * bow));
  const rm = (r0 * 0.55 + r1 * 0.45) * (1 + bulge);
  sweep(b, { pts: [a, mid, c], radii: [r0, rm, r1], colors: [col0, mixColor(col0, col1, 0.45), col1], sides });
}
