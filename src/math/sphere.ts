/**
 * Spherical helpers (spec §5.2, §14.5): tangent bases, geodesic distances, surface frames and
 * deterministic direction sampling. All functions are pure and pole-safe.
 */
import { cross, dot, normalize, set, type ReadonlyV3, type V3 } from './vec3';
import type { Rng } from './seededRandom';

/**
 * A deterministic orthonormal tangent basis (t1, t2) for unit `n`. The reference axis switches
 * away from Y near the poles so the basis never degenerates. (Consumers that need a continuous
 * heading must parallel-transport instead; this basis is for sampling/finite differences only.)
 */
export function tangentBasis(n: ReadonlyV3, t1: V3, t2: V3): void {
  if (Math.abs(n.y) < 0.9) set(t1, n.z, 0, -n.x); // cross(Y, n)
  else set(t1, 0, -n.z, n.y); // cross(X, n)
  normalize(t1, t1);
  cross(t2, n, t1);
  normalize(t2, t2);
}

/** Angle in radians between two unit vectors (robust near 0 and π). */
export function angleBetween(a: ReadonlyV3, b: ReadonlyV3): number {
  const cx = a.y * b.z - a.z * b.y;
  const cy = a.z * b.x - a.x * b.z;
  const cz = a.x * b.y - a.y * b.x;
  return Math.atan2(Math.sqrt(cx * cx + cy * cy + cz * cz), dot(a, b));
}

/** Great-circle distance in metres between two unit directions on a sphere of `radius`. */
export function geodesicDistance(a: ReadonlyV3, b: ReadonlyV3, radius: number): number {
  return angleBetween(a, b) * radius;
}

/** Uniformly distributed random unit vector. */
export function randomDirection(rng: Rng, out: V3): V3 {
  const z = rng.range(-1, 1);
  const phi = rng.range(0, Math.PI * 2);
  const r = Math.sqrt(Math.max(0, 1 - z * z));
  return set(out, r * Math.cos(phi), z, r * Math.sin(phi));
}

/** i-th of n points of a Fibonacci (golden-angle) spiral on the unit sphere. */
export function fibonacciDirection(i: number, n: number, out: V3): V3 {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const y = 1 - ((i + 0.5) / n) * 2;
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  const phi = i * golden;
  return set(out, Math.cos(phi) * r, y, Math.sin(phi) * r);
}

/**
 * Move along the sphere from unit `dir` by `distance` metres (on radius `radius`) in tangent
 * direction `tangent` (need not be exactly tangent; it is projected). Result is a unit vector.
 */
export function offsetDirection(dir: ReadonlyV3, tangent: ReadonlyV3, distance: number, radius: number, out: V3): V3 {
  const d = dot(tangent, dir);
  let tx = tangent.x - dir.x * d;
  let ty = tangent.y - dir.y * d;
  let tz = tangent.z - dir.z * d;
  const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
  if (tl < 1e-12) return set(out, dir.x, dir.y, dir.z);
  tx /= tl;
  ty /= tl;
  tz /= tl;
  const ang = distance / radius;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  set(out, dir.x * c + tx * s, dir.y * c + ty * s, dir.z * c + tz * s);
  return normalize(out, out);
}

/**
 * Orthonormal frame for a prop standing on a surface: `up` (given unit), and a `forward`
 * obtained by rotating a deterministic tangent by `yaw` radians around `up`.
 */
export interface Frame {
  right: V3;
  up: V3;
  forward: V3;
}

export function frameFromUpYaw(up: ReadonlyV3, yaw: number, out: Frame): Frame {
  const t1 = out.right;
  const t2 = out.forward;
  tangentBasis(up, t1, t2);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  // forward = t2*c + t1*s; right = cross(forward, up)
  const fx = t2.x * c + t1.x * s;
  const fy = t2.y * c + t1.y * s;
  const fz = t2.z * c + t1.z * s;
  set(out.up, up.x, up.y, up.z);
  set(out.forward, fx, fy, fz);
  normalize(out.forward, out.forward);
  cross(out.right, out.up, out.forward);
  normalize(out.right, out.right);
  return out;
}
