/**
 * Minimal allocation-aware 3D vector helpers for pure (GPU-free, node-testable) systems:
 * terrain sampling, placement, collision and navigation. Rendering code converts to PlayCanvas
 * `Vec3` at the boundary. Functions taking `out` write into it and return it, so hot loops can
 * reuse scratch vectors instead of allocating.
 */

export interface V3 {
  x: number;
  y: number;
  z: number;
}

export type ReadonlyV3 = Readonly<V3>;

export function v3(x = 0, y = 0, z = 0): V3 {
  return { x, y, z };
}

export function clone(a: ReadonlyV3): V3 {
  return { x: a.x, y: a.y, z: a.z };
}

export function set(out: V3, x: number, y: number, z: number): V3 {
  out.x = x;
  out.y = y;
  out.z = z;
  return out;
}

export function copy(out: V3, a: ReadonlyV3): V3 {
  out.x = a.x;
  out.y = a.y;
  out.z = a.z;
  return out;
}

export function add(out: V3, a: ReadonlyV3, b: ReadonlyV3): V3 {
  out.x = a.x + b.x;
  out.y = a.y + b.y;
  out.z = a.z + b.z;
  return out;
}

export function sub(out: V3, a: ReadonlyV3, b: ReadonlyV3): V3 {
  out.x = a.x - b.x;
  out.y = a.y - b.y;
  out.z = a.z - b.z;
  return out;
}

export function scale(out: V3, a: ReadonlyV3, s: number): V3 {
  out.x = a.x * s;
  out.y = a.y * s;
  out.z = a.z * s;
  return out;
}

/** out = a + b * s */
export function addScaled(out: V3, a: ReadonlyV3, b: ReadonlyV3, s: number): V3 {
  out.x = a.x + b.x * s;
  out.y = a.y + b.y * s;
  out.z = a.z + b.z * s;
  return out;
}

export function dot(a: ReadonlyV3, b: ReadonlyV3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(out: V3, a: ReadonlyV3, b: ReadonlyV3): V3 {
  const x = a.y * b.z - a.z * b.y;
  const y = a.z * b.x - a.x * b.z;
  const z = a.x * b.y - a.y * b.x;
  out.x = x;
  out.y = y;
  out.z = z;
  return out;
}

export function length(a: ReadonlyV3): number {
  return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
}

export function lengthSq(a: ReadonlyV3): number {
  return a.x * a.x + a.y * a.y + a.z * a.z;
}

export function distance(a: ReadonlyV3, b: ReadonlyV3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function distanceSq(a: ReadonlyV3, b: ReadonlyV3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

/** Normalise `a` into `out`. A zero-length input yields `fallback` (default +Y). */
export function normalize(out: V3, a: ReadonlyV3, fallback: ReadonlyV3 = UNIT_Y): V3 {
  const l = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
  if (l < 1e-12 || !Number.isFinite(l)) return copy(out, fallback);
  const inv = 1 / l;
  out.x = a.x * inv;
  out.y = a.y * inv;
  out.z = a.z * inv;
  return out;
}

export function lerp(out: V3, a: ReadonlyV3, b: ReadonlyV3, t: number): V3 {
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.z = a.z + (b.z - a.z) * t;
  return out;
}

/** Remove the component of `a` along unit `n` (project onto the plane with normal n). */
export function projectOnPlane(out: V3, a: ReadonlyV3, n: ReadonlyV3): V3 {
  const d = a.x * n.x + a.y * n.y + a.z * n.z;
  out.x = a.x - n.x * d;
  out.y = a.y - n.y * d;
  out.z = a.z - n.z * d;
  return out;
}

export function isFiniteV3(a: ReadonlyV3): boolean {
  return Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.z);
}

export const UNIT_X: ReadonlyV3 = Object.freeze({ x: 1, y: 0, z: 0 });
export const UNIT_Y: ReadonlyV3 = Object.freeze({ x: 0, y: 1, z: 0 });
export const UNIT_Z: ReadonlyV3 = Object.freeze({ x: 0, y: 0, z: 1 });
export const ZERO: ReadonlyV3 = Object.freeze({ x: 0, y: 0, z: 0 });
