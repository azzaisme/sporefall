/**
 * Pure unit-quaternion helpers for GPU-free systems (spec §4.3 radial orientation). Quaternions
 * are `{x, y, z, w}` with the vector part first. Functions taking `out` write into it and return
 * it; `out` may alias an input.
 */
import { set, type ReadonlyV3, type V3 } from './vec3';

export interface Q {
  x: number;
  y: number;
  z: number;
  w: number;
}

export type ReadonlyQ = Readonly<Q>;

export function quat(x = 0, y = 0, z = 0, w = 1): Q {
  return { x, y, z, w };
}

export function qCopy(out: Q, a: ReadonlyQ): Q {
  out.x = a.x;
  out.y = a.y;
  out.z = a.z;
  out.w = a.w;
  return out;
}

export function qSet(out: Q, x: number, y: number, z: number, w: number): Q {
  out.x = x;
  out.y = y;
  out.z = z;
  out.w = w;
  return out;
}

/** out = a * b (apply b first, then a). */
export function qMul(out: Q, a: ReadonlyQ, b: ReadonlyQ): Q {
  const x = a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y;
  const y = a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x;
  const z = a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w;
  const w = a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z;
  return qSet(out, x, y, z, w);
}

/** Normalise; a degenerate or non-finite quaternion becomes identity. */
export function qNormalize(out: Q, a: ReadonlyQ): Q {
  const l = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z + a.w * a.w);
  if (!(l > 1e-12) || !Number.isFinite(l)) return qSet(out, 0, 0, 0, 1);
  const inv = 1 / l;
  return qSet(out, a.x * inv, a.y * inv, a.z * inv, a.w * inv);
}

export function qLength(a: ReadonlyQ): number {
  return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z + a.w * a.w);
}

export function qIsFinite(a: ReadonlyQ): boolean {
  return Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.z) && Number.isFinite(a.w);
}

/** Rotation of `angle` radians about unit `axis`. */
export function qAxisAngle(out: Q, axis: ReadonlyV3, angle: number): Q {
  const h = angle * 0.5;
  const s = Math.sin(h);
  return qSet(out, axis.x * s, axis.y * s, axis.z * s, Math.cos(h));
}

/** Rotate vector `v` by unit quaternion `q`. */
export function qRotate(out: V3, q: ReadonlyQ, v: ReadonlyV3): V3 {
  // t = 2 * cross(q.xyz, v); v' = v + w * t + cross(q.xyz, t)
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  return set(
    out,
    v.x + q.w * tx + (q.y * tz - q.z * ty),
    v.y + q.w * ty + (q.z * tx - q.x * tz),
    v.z + q.w * tz + (q.x * ty - q.y * tx),
  );
}

/**
 * Shortest-arc rotation taking unit `from` onto unit `to`. When the vectors are (nearly)
 * antiparallel the arc is not unique: rotate π about `fallbackAxis` projected perpendicular to
 * `from` (deterministic — callers pass the previous tangent right), or about any perpendicular
 * axis if that projection also degenerates.
 */
export function qFromTo(out: Q, from: ReadonlyV3, to: ReadonlyV3, fallbackAxis?: ReadonlyV3): Q {
  const d = from.x * to.x + from.y * to.y + from.z * to.z;
  if (d < -1 + 1e-9) {
    let ax = 0;
    let ay = 0;
    let az = 0;
    if (fallbackAxis) {
      const k = fallbackAxis.x * from.x + fallbackAxis.y * from.y + fallbackAxis.z * from.z;
      ax = fallbackAxis.x - from.x * k;
      ay = fallbackAxis.y - from.y * k;
      az = fallbackAxis.z - from.z * k;
    }
    let l = Math.sqrt(ax * ax + ay * ay + az * az);
    if (!(l > 1e-6)) {
      // Any axis perpendicular to `from` (cross with the least aligned world axis).
      if (Math.abs(from.x) < 0.6) {
        ax = 0;
        ay = from.z;
        az = -from.y;
      } else {
        ax = -from.z;
        ay = 0;
        az = from.x;
      }
      l = Math.sqrt(ax * ax + ay * ay + az * az);
    }
    return qSet(out, ax / l, ay / l, az / l, 0);
  }
  // q = normalize(1 + d, cross(from, to)) — the half-angle construction, stable for small arcs.
  const cx = from.y * to.z - from.z * to.y;
  const cy = from.z * to.x - from.x * to.z;
  const cz = from.x * to.y - from.y * to.x;
  return qNormalize(out, qSet(out, cx, cy, cz, 1 + d));
}

/** Spherical linear interpolation between unit quaternions (shortest path). */
export function qSlerp(out: Q, a: ReadonlyQ, b: ReadonlyQ, t: number): Q {
  let bx = b.x;
  let by = b.y;
  let bz = b.z;
  let bw = b.w;
  let cos = a.x * bx + a.y * by + a.z * bz + a.w * bw;
  if (cos < 0) {
    cos = -cos;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  let k0: number;
  let k1: number;
  if (cos > 0.9995) {
    k0 = 1 - t;
    k1 = t;
  } else {
    const theta = Math.acos(Math.min(1, cos));
    const s = Math.sin(theta);
    k0 = Math.sin((1 - t) * theta) / s;
    k1 = Math.sin(t * theta) / s;
  }
  return qNormalize(out, qSet(out, a.x * k0 + bx * k1, a.y * k0 + by * k1, a.z * k0 + bz * k1, a.w * k0 + bw * k1));
}

/**
 * Quaternion from an orthonormal basis given as the images of local +X (`right`), +Y (`up`) and
 * +Z (`back` = −forward). Robust (Shepperd's method).
 */
export function qFromBasis(out: Q, right: ReadonlyV3, up: ReadonlyV3, back: ReadonlyV3): Q {
  const m00 = right.x, m01 = up.x, m02 = back.x;
  const m10 = right.y, m11 = up.y, m12 = back.y;
  const m20 = right.z, m21 = up.z, m22 = back.z;
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    qSet(out, (m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s);
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    qSet(out, 0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s);
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    qSet(out, (m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s);
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    qSet(out, (m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s);
  }
  return qNormalize(out, out);
}
