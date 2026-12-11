/**
 * Analytic collision primitives (spec §14.5): rays against spheres, capsules and oriented boxes
 * (and their Minkowski sums with a sphere for swept-sphere tests), closest points and
 * sphere-vs-shape penetration. Pure, allocation-free when callers pass scratch vectors.
 */
import { set, type ReadonlyV3, type V3 } from './vec3';

export interface SphereShape {
  readonly kind: 'sphere';
  readonly c: V3;
  r: number;
}

export interface CapsuleShape {
  readonly kind: 'capsule';
  readonly a: V3;
  readonly b: V3;
  r: number;
}

/** Oriented box: centre, orthonormal axes and half extents along them. */
export interface BoxShape {
  readonly kind: 'box';
  readonly c: V3;
  readonly ax: V3;
  readonly ay: V3;
  readonly az: V3;
  readonly half: V3;
}

export type Shape = SphereShape | CapsuleShape | BoxShape;

/** Ray (unit `d`) vs sphere. Returns entry t ≥ 0, 0 if the origin is inside, or -1 for a miss. */
export function raySphere(o: ReadonlyV3, d: ReadonlyV3, c: ReadonlyV3, r: number): number {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const cc = ox * ox + oy * oy + oz * oz - r * r;
  if (cc <= 0) return 0;
  if (b > 0) return -1;
  const disc = b * b - cc;
  if (disc < 0) return -1;
  return -b - Math.sqrt(disc);
}

/** Ray vs sphere exit distance (largest root), or -1. */
export function raySphereExit(o: ReadonlyV3, d: ReadonlyV3, c: ReadonlyV3, r: number): number {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const cc = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - cc;
  if (disc < 0) return -1;
  const t = -b + Math.sqrt(disc);
  return t >= 0 ? t : -1;
}

/**
 * Ray (unit `d`) vs capsule segment a–b radius r (after Inigo Quilez). Returns t ≥ 0, 0 if the
 * origin is inside, or -1.
 */
export function rayCapsule(o: ReadonlyV3, d: ReadonlyV3, a: ReadonlyV3, b: ReadonlyV3, r: number): number {
  const bax = b.x - a.x, bay = b.y - a.y, baz = b.z - a.z;
  const oax = o.x - a.x, oay = o.y - a.y, oaz = o.z - a.z;
  const baba = bax * bax + bay * bay + baz * baz;
  // Inside test.
  {
    const h = baba > 0 ? Math.max(0, Math.min(1, (oax * bax + oay * bay + oaz * baz) / baba)) : 0;
    const px = oax - bax * h, py = oay - bay * h, pz = oaz - baz * h;
    if (px * px + py * py + pz * pz <= r * r) return 0;
  }
  if (baba < 1e-12) return raySphere(o, d, a, r);
  const bard = bax * d.x + bay * d.y + baz * d.z;
  const baoa = bax * oax + bay * oay + baz * oaz;
  const rdoa = d.x * oax + d.y * oay + d.z * oaz;
  const oaoa = oax * oax + oay * oay + oaz * oaz;
  const A = baba - bard * bard;
  const B = baba * rdoa - baoa * bard;
  const C = baba * oaoa - baoa * baoa - r * r * baba;
  let best = -1;
  if (A > 1e-12) {
    const h = B * B - A * C;
    if (h >= 0) {
      const t = (-B - Math.sqrt(h)) / A;
      const y = baoa + t * bard;
      if (t >= 0 && y > 0 && y < baba) best = t;
    }
  }
  const t0 = raySphere(o, d, a, r);
  const t1 = raySphere(o, d, b, r);
  if (t0 >= 0 && (best < 0 || t0 < best)) best = t0;
  if (t1 >= 0 && (best < 0 || t1 < best)) best = t1;
  return best;
}

/** Ray vs oriented box with half extents (hx, hy, hz). Returns entry t ≥ 0, 0 if inside, or -1. */
export function rayBox(o: ReadonlyV3, d: ReadonlyV3, box: BoxShape, hx: number, hy: number, hz: number): number {
  const px = o.x - box.c.x, py = o.y - box.c.y, pz = o.z - box.c.z;
  let tMin = -Infinity;
  let tMax = Infinity;
  const axes = [box.ax, box.ay, box.az];
  const halves = [hx, hy, hz];
  for (let i = 0; i < 3; i++) {
    const ax = axes[i] as V3;
    const h = halves[i] as number;
    const e = ax.x * px + ax.y * py + ax.z * pz;
    const f = ax.x * d.x + ax.y * d.y + ax.z * d.z;
    if (Math.abs(f) < 1e-12) {
      if (e < -h || e > h) return -1;
      continue;
    }
    let t1 = (-h - e) / f;
    let t2 = (h - e) / f;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax || tMax < 0) return -1;
  }
  return tMin < 0 ? 0 : tMin;
}

const EDGE_A = { x: 0, y: 0, z: 0 };
const EDGE_B = { x: 0, y: 0, z: 0 };

/** Ray vs (box ⊕ sphere of radius r): exact rounded box (3 slab boxes + 12 edge capsules). */
export function rayRoundedBox(o: ReadonlyV3, d: ReadonlyV3, box: BoxShape, r: number): number {
  const h = box.half;
  if (r <= 0) return rayBox(o, d, box, h.x, h.y, h.z);
  let best = -1;
  const consider = (t: number): void => {
    if (t >= 0 && (best < 0 || t < best)) best = t;
  };
  consider(rayBox(o, d, box, h.x + r, h.y, h.z));
  consider(rayBox(o, d, box, h.x, h.y + r, h.z));
  consider(rayBox(o, d, box, h.x, h.y, h.z + r));
  if (best === 0) return 0;
  // 12 edges: for each axis i, 4 edges parallel to it.
  const axes = [box.ax, box.ay, box.az];
  const hs = [h.x, h.y, h.z];
  for (let i = 0; i < 3; i++) {
    const ai = axes[i] as V3;
    const aj = axes[(i + 1) % 3] as V3;
    const ak = axes[(i + 2) % 3] as V3;
    const hi = hs[i] as number;
    const hj = hs[(i + 1) % 3] as number;
    const hk = hs[(i + 2) % 3] as number;
    for (let sj = -1; sj <= 1; sj += 2) {
      for (let sk = -1; sk <= 1; sk += 2) {
        const cx = box.c.x + aj.x * hj * sj + ak.x * hk * sk;
        const cy = box.c.y + aj.y * hj * sj + ak.y * hk * sk;
        const cz = box.c.z + aj.z * hj * sj + ak.z * hk * sk;
        set(EDGE_A, cx - ai.x * hi, cy - ai.y * hi, cz - ai.z * hi);
        set(EDGE_B, cx + ai.x * hi, cy + ai.y * hi, cz + ai.z * hi);
        consider(rayCapsule(o, d, EDGE_A, EDGE_B, r));
      }
    }
  }
  return best;
}

/** Closest point on segment a–b to p. */
export function closestOnSegment(p: ReadonlyV3, a: ReadonlyV3, b: ReadonlyV3, out: V3): V3 {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const l2 = abx * abx + aby * aby + abz * abz;
  let t = l2 > 0 ? ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return set(out, a.x + abx * t, a.y + aby * t, a.z + abz * t);
}

/** Closest point on (or in) an oriented box to p. */
export function closestOnBox(p: ReadonlyV3, box: BoxShape, out: V3): V3 {
  const px = p.x - box.c.x, py = p.y - box.c.y, pz = p.z - box.c.z;
  let x = box.c.x, y = box.c.y, z = box.c.z;
  const axes = [box.ax, box.ay, box.az];
  const hs = [box.half.x, box.half.y, box.half.z];
  for (let i = 0; i < 3; i++) {
    const a = axes[i] as V3;
    const h = hs[i] as number;
    let e = a.x * px + a.y * py + a.z * pz;
    e = e < -h ? -h : e > h ? h : e;
    x += a.x * e;
    y += a.y * e;
    z += a.z * e;
  }
  return set(out, x, y, z);
}

const CP = { x: 0, y: 0, z: 0 };

/**
 * Penetration of sphere (p, r) into `shape`. Returns depth > 0 when overlapping and writes the
 * push-out normal (unit, pointing from the shape toward p) into `n`; returns ≤ 0 otherwise.
 * `fallback` is used when p is exactly on the shape's core (degenerate direction).
 */
export function spherePenetration(p: ReadonlyV3, r: number, shape: Shape, n: V3, fallback: ReadonlyV3): number {
  let core = 0;
  if (shape.kind === 'sphere') {
    set(CP, shape.c.x, shape.c.y, shape.c.z);
    core = shape.r;
  } else if (shape.kind === 'capsule') {
    closestOnSegment(p, shape.a, shape.b, CP);
    core = shape.r;
  } else {
    closestOnBox(p, shape, CP);
    const dx = p.x - CP.x, dy = p.y - CP.y, dz = p.z - CP.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist > 1e-6) {
      set(n, dx / dist, dy / dist, dz / dist);
      return r - dist;
    }
    // Centre inside the box: push out along the axis of least penetration.
    const px = p.x - shape.c.x, py = p.y - shape.c.y, pz = p.z - shape.c.z;
    const axes = [shape.ax, shape.ay, shape.az];
    const hs = [shape.half.x, shape.half.y, shape.half.z];
    let bestDepth = Infinity;
    for (let i = 0; i < 3; i++) {
      const a = axes[i] as V3;
      const e = a.x * px + a.y * py + a.z * pz;
      const depth = (hs[i] as number) - Math.abs(e);
      if (depth < bestDepth) {
        bestDepth = depth;
        const s = e >= 0 ? 1 : -1;
        set(n, a.x * s, a.y * s, a.z * s);
      }
    }
    return bestDepth + r;
  }
  const dx = p.x - CP.x, dy = p.y - CP.y, dz = p.z - CP.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist > 1e-6) set(n, dx / dist, dy / dist, dz / dist);
  else set(n, fallback.x, fallback.y, fallback.z);
  return core + r - dist;
}

/** Ray vs shape inflated by `inflate` (0 for plain ray casts). */
export function rayShape(o: ReadonlyV3, d: ReadonlyV3, shape: Shape, inflate: number): number {
  if (shape.kind === 'sphere') return raySphere(o, d, shape.c, shape.r + inflate);
  if (shape.kind === 'capsule') return rayCapsule(o, d, shape.a, shape.b, shape.r + inflate);
  return rayRoundedBox(o, d, shape, inflate);
}

/** Surface normal of `shape` (inflated by `inflate`) at point `p` on its surface. */
export function shapeNormalAt(p: ReadonlyV3, shape: Shape, out: V3, fallback: ReadonlyV3): V3 {
  if (shape.kind === 'sphere') set(CP, shape.c.x, shape.c.y, shape.c.z);
  else if (shape.kind === 'capsule') closestOnSegment(p, shape.a, shape.b, CP);
  else closestOnBox(p, shape, CP);
  const dx = p.x - CP.x, dy = p.y - CP.y, dz = p.z - CP.z;
  const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (l > 1e-6) return set(out, dx / l, dy / l, dz / l);
  if (shape.kind === 'box') return boxFaceNormal(p, shape, out);
  return set(out, fallback.x, fallback.y, fallback.z);
}

/** Outward normal of the box face nearest to p (p on or inside the box). */
export function boxFaceNormal(p: ReadonlyV3, box: BoxShape, out: V3): V3 {
  const px = p.x - box.c.x, py = p.y - box.c.y, pz = p.z - box.c.z;
  const axes = [box.ax, box.ay, box.az];
  const hs = [box.half.x, box.half.y, box.half.z];
  let best = -Infinity;
  for (let i = 0; i < 3; i++) {
    const a = axes[i] as V3;
    const e = a.x * px + a.y * py + a.z * pz;
    const k = Math.abs(e) / Math.max(1e-9, hs[i] as number);
    if (k > best) {
      best = k;
      const s = e >= 0 ? 1 : -1;
      set(out, a.x * s, a.y * s, a.z * s);
    }
  }
  return out;
}

/** Axis-aligned bounds of a shape (inflated by `pad`). */
export function shapeBounds(shape: Shape, pad: number, min: V3, max: V3): void {
  if (shape.kind === 'sphere') {
    const r = shape.r + pad;
    set(min, shape.c.x - r, shape.c.y - r, shape.c.z - r);
    set(max, shape.c.x + r, shape.c.y + r, shape.c.z + r);
  } else if (shape.kind === 'capsule') {
    const r = shape.r + pad;
    set(min, Math.min(shape.a.x, shape.b.x) - r, Math.min(shape.a.y, shape.b.y) - r, Math.min(shape.a.z, shape.b.z) - r);
    set(max, Math.max(shape.a.x, shape.b.x) + r, Math.max(shape.a.y, shape.b.y) + r, Math.max(shape.a.z, shape.b.z) + r);
  } else {
    const h = shape.half;
    const ex = Math.abs(shape.ax.x) * h.x + Math.abs(shape.ay.x) * h.y + Math.abs(shape.az.x) * h.z + pad;
    const ey = Math.abs(shape.ax.y) * h.x + Math.abs(shape.ay.y) * h.y + Math.abs(shape.az.y) * h.z + pad;
    const ez = Math.abs(shape.ax.z) * h.x + Math.abs(shape.ay.z) * h.y + Math.abs(shape.az.z) * h.z + pad;
    set(min, shape.c.x - ex, shape.c.y - ey, shape.c.z - ez);
    set(max, shape.c.x + ex, shape.c.y + ey, shape.c.z + ez);
  }
}

/** Distance from the origin of the farthest point of a shape (for bounding radii). */
export function shapeMaxExtent(shape: Shape, centre: ReadonlyV3): number {
  const dist = (p: ReadonlyV3): number => Math.hypot(p.x - centre.x, p.y - centre.y, p.z - centre.z);
  if (shape.kind === 'sphere') return dist(shape.c) + shape.r;
  if (shape.kind === 'capsule') return Math.max(dist(shape.a), dist(shape.b)) + shape.r;
  return dist(shape.c) + Math.hypot(shape.half.x, shape.half.y, shape.half.z);
}
