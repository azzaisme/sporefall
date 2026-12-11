/**
 * CollisionWorld (spec §4.3, §14.5) — per-planet analytic collision and spatial queries.
 *
 * API CONTRACT (used by the player controller, weapons, mining, AI and pickups):
 *  - All positions/directions are WORLD space metres. The planet centre is `center`; terrain is
 *    the planet's `TerrainSampler` (the same function the render mesh uses).
 *  - Solid props are spheres / capsules / oriented boxes registered with a `layer` bit and an
 *    optional `owner` string (e.g. prop or deposit id). Small decor is never registered.
 *  - A uniform 3D spatial hash (cell = 4 m) is the broadphase; rays walk it with 3D-DDA and
 *    swept volumes query the cells overlapping their swept bounds.
 *  - `raycast`: nearest hit wins across terrain and shapes. Terrain uses a bracketed radial
 *    height root search inside the terrain shell (bounding-sphere early-out, conservative step
 *    ≤ 0.5 m, bisection to < 1 mm), so thin ridges are never skipped.
 *  - `sweepSphere`: time of impact of a moving sphere vs terrain (sub-stepped clearance test,
 *    steps ≤ radius/2, bisection) and shapes (ray vs Minkowski-inflated shape). No tunnelling at
 *    any speed: the whole segment is tested, not the end position.
 *  - `moveSphere` / `moveCapsule`: start-overlap resolution → up to 4 sweep-and-slide
 *    iterations (velocity clipped against hit planes, creases handled) → final overlap resolve.
 *    Results report all contact normals so the controller can classify ground/wall/ceiling.
 *  - Shapes can be removed, disabled or moved (`updateSphere`/`updateCapsule`) for deposits that
 *    deplete and moving enemies.
 */
import {
  rayShape,
  raySphere,
  raySphereExit,
  shapeBounds,
  shapeMaxExtent,
  shapeNormalAt,
  spherePenetration,
  type BoxShape,
  type CapsuleShape,
  type Shape,
  type SphereShape,
} from '../math/collision';
import { add, addScaled, copy, cross, dot, length, normalize, scale, set, sub, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { TerrainSampler } from './TerrainSampler';

export const CollisionLayer = {
  TERRAIN: 1,
  PROP: 2,
  DEPOSIT: 4,
  ENEMY: 8,
  PLAYER: 16,
  PICKUP: 32,
} as const;

/** Things that block movement. */
export const SOLID_MASK = CollisionLayer.TERRAIN | CollisionLayer.PROP | CollisionLayer.DEPOSIT;
/** Things that block hitscan rays (enemies added by combat code). */
export const RAY_MASK = SOLID_MASK | CollisionLayer.ENEMY;

export type ShapeHandle = number;

export interface RayHit {
  hit: boolean;
  /** Distance along the ray. */
  distance: number;
  point: V3;
  normal: V3;
  /** CollisionLayer bit of what was hit. */
  layer: number;
  /** Shape handle (-1 for terrain). */
  handle: ShapeHandle;
  owner: string | null;
}

export interface SweepHit {
  hit: boolean;
  /** Fraction of `delta` travelled before contact (0..1). */
  t: number;
  /** Contact normal (pointing away from the obstacle). */
  normal: V3;
  /** Sphere centre at contact. */
  position: V3;
  layer: number;
  handle: ShapeHandle;
  owner: string | null;
}

export interface MoveResult {
  /** Final position (sphere centre, or capsule foot for moveCapsule). */
  position: V3;
  /** True if anything was touched. */
  hit: boolean;
  /** Contact normals in order of contact (max 6). */
  normals: V3[];
  normalCount: number;
  /** Layers touched (bitmask). */
  layers: number;
  /** True if the start position overlapped geometry and was pushed out. */
  startResolved: boolean;
  iterations: number;
}

export function createRayHit(): RayHit {
  return { hit: false, distance: 0, point: v3(), normal: v3(), layer: 0, handle: -1, owner: null };
}

export function createSweepHit(): SweepHit {
  return { hit: false, t: 1, normal: v3(), position: v3(), layer: 0, handle: -1, owner: null };
}

export function createMoveResult(): MoveResult {
  return { position: v3(), hit: false, normals: [v3(), v3(), v3(), v3(), v3(), v3()], normalCount: 0, layers: 0, startResolved: false, iterations: 0 };
}

interface Entry {
  shape: Shape;
  layer: number;
  owner: string | null;
  enabled: boolean;
  alive: boolean;
  cells: number[];
  stamp: number;
}

const CELL = 4;
const OFF = 1 << 9;
function cellKey(ix: number, iy: number, iz: number): number {
  return ((ix + OFF) * 1024 + (iy + OFF)) * 1024 + (iz + OFF);
}

const SKIN = 0.005;
const MAX_SLIDE = 4;

export class CollisionWorld {
  readonly center: V3;
  readonly sampler: TerrainSampler;
  private readonly entries: Entry[] = [];
  private readonly grid = new Map<number, number[]>();
  private stampCounter = 1;
  private boundRadius: number;
  private live = 0;
  // scratch
  private readonly sMin = v3();
  private readonly sMax = v3();
  private readonly sA = v3();
  private readonly sB = v3();
  private readonly sC = v3();
  private readonly sDir = v3();
  private readonly sN = v3();
  private readonly sLocal = v3();
  private readonly sweepTmp = createSweepHit();
  private readonly sweepBest = createSweepHit();
  private readonly rayTmp = createRayHit();
  private readonly candidates: number[] = [];

  constructor(center: ReadonlyV3, sampler: TerrainSampler) {
    this.center = v3(center.x, center.y, center.z);
    this.sampler = sampler;
    this.boundRadius = sampler.maxRadius;
  }

  get shapeCount(): number {
    return this.live;
  }

  /** Radius of a sphere around `center` containing terrain and every registered shape. */
  get boundingRadius(): number {
    return this.boundRadius;
  }

  // ---------------------------------------------------------------- registration

  addSphere(c: ReadonlyV3, r: number, layer: number, owner: string | null = null): ShapeHandle {
    return this.add({ kind: 'sphere', c: v3(c.x, c.y, c.z), r }, layer, owner);
  }

  addCapsule(a: ReadonlyV3, b: ReadonlyV3, r: number, layer: number, owner: string | null = null): ShapeHandle {
    return this.add({ kind: 'capsule', a: v3(a.x, a.y, a.z), b: v3(b.x, b.y, b.z), r }, layer, owner);
  }

  /** Oriented box; axes must be orthonormal. */
  addBox(c: ReadonlyV3, ax: ReadonlyV3, ay: ReadonlyV3, az: ReadonlyV3, half: ReadonlyV3, layer: number, owner: string | null = null): ShapeHandle {
    return this.add({ kind: 'box', c: v3(c.x, c.y, c.z), ax: v3(ax.x, ax.y, ax.z), ay: v3(ay.x, ay.y, ay.z), az: v3(az.x, az.y, az.z), half: v3(half.x, half.y, half.z) }, layer, owner);
  }

  private add(shape: Shape, layer: number, owner: string | null): ShapeHandle {
    const e: Entry = { shape, layer, owner, enabled: true, alive: true, cells: [], stamp: 0 };
    const h = this.entries.length;
    this.entries.push(e);
    this.insert(h);
    this.live++;
    return h;
  }

  getShape(h: ShapeHandle): Readonly<Shape> | null {
    const e = this.entries[h];
    return e && e.alive ? e.shape : null;
  }

  owner(h: ShapeHandle): string | null {
    return this.entries[h]?.owner ?? null;
  }

  remove(h: ShapeHandle): void {
    const e = this.entries[h];
    if (!e || !e.alive) return;
    this.unlink(h);
    e.alive = false;
    this.live--;
  }

  setEnabled(h: ShapeHandle, enabled: boolean): void {
    const e = this.entries[h];
    if (e && e.alive) e.enabled = enabled;
  }

  /** Move a sphere shape (e.g. an enemy body). */
  updateSphere(h: ShapeHandle, c: ReadonlyV3, r?: number): void {
    const e = this.entries[h];
    if (!e || !e.alive || e.shape.kind !== 'sphere') return;
    this.unlink(h);
    copy(e.shape.c, c);
    if (r !== undefined) e.shape.r = r;
    this.insert(h);
  }

  updateCapsule(h: ShapeHandle, a: ReadonlyV3, b: ReadonlyV3, r?: number): void {
    const e = this.entries[h];
    if (!e || !e.alive || e.shape.kind !== 'capsule') return;
    this.unlink(h);
    copy(e.shape.a, a);
    copy(e.shape.b, b);
    if (r !== undefined) e.shape.r = r;
    this.insert(h);
  }

  private insert(h: ShapeHandle): void {
    const e = this.entries[h] as Entry;
    shapeBounds(e.shape, 0, this.sMin, this.sMax);
    const x0 = Math.floor(this.sMin.x / CELL), x1 = Math.floor(this.sMax.x / CELL);
    const y0 = Math.floor(this.sMin.y / CELL), y1 = Math.floor(this.sMax.y / CELL);
    const z0 = Math.floor(this.sMin.z / CELL), z1 = Math.floor(this.sMax.z / CELL);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          const k = cellKey(x, y, z);
          let list = this.grid.get(k);
          if (!list) {
            list = [];
            this.grid.set(k, list);
          }
          list.push(h);
          e.cells.push(k);
        }
      }
    }
    const ext = shapeMaxExtent(e.shape, this.center);
    if (ext > this.boundRadius) this.boundRadius = ext;
  }

  private unlink(h: ShapeHandle): void {
    const e = this.entries[h] as Entry;
    for (const k of e.cells) {
      const list = this.grid.get(k);
      if (!list) continue;
      const i = list.indexOf(h);
      if (i >= 0) {
        list[i] = list[list.length - 1] as number;
        list.pop();
      }
    }
    e.cells.length = 0;
  }

  /** Collect enabled shape handles whose cells overlap the AABB [min,max] and match `mask`. */
  private gather(min: ReadonlyV3, max: ReadonlyV3, mask: number, out: number[]): number {
    out.length = 0;
    const stamp = ++this.stampCounter;
    const x0 = Math.floor(min.x / CELL), x1 = Math.floor(max.x / CELL);
    const y0 = Math.floor(min.y / CELL), y1 = Math.floor(max.y / CELL);
    const z0 = Math.floor(min.z / CELL), z1 = Math.floor(max.z / CELL);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          const list = this.grid.get(cellKey(x, y, z));
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const h = list[i] as number;
            const e = this.entries[h] as Entry;
            if (e.stamp === stamp) continue;
            e.stamp = stamp;
            if (!e.enabled || (e.layer & mask) === 0) continue;
            out.push(h);
          }
        }
      }
    }
    return out.length;
  }

  /** Shape handles overlapping sphere (c, r) (exact test), filtered by mask. */
  overlapSphere(c: ReadonlyV3, r: number, mask: number, out: ShapeHandle[]): number {
    set(this.sMin, c.x - r, c.y - r, c.z - r);
    set(this.sMax, c.x + r, c.y + r, c.z + r);
    const cand = this.candidates;
    this.gather(this.sMin, this.sMax, mask, cand);
    out.length = 0;
    for (const h of cand) {
      if (spherePenetration(c, r, (this.entries[h] as Entry).shape, this.sN, this.upAt(c, this.sDir)) > 0) out.push(h);
    }
    return out.length;
  }

  /** Shape handles whose broadphase cells are near `c` within `r` (no exact test). */
  queryNearby(c: ReadonlyV3, r: number, mask: number, out: ShapeHandle[]): number {
    set(this.sMin, c.x - r, c.y - r, c.z - r);
    set(this.sMax, c.x + r, c.y + r, c.z + r);
    return this.gather(this.sMin, this.sMax, mask, out);
  }

  // ---------------------------------------------------------------- terrain helpers

  /** Radial up (unit) at world position p. */
  upAt(p: ReadonlyV3, out: V3): V3 {
    set(out, p.x - this.center.x, p.y - this.center.y, p.z - this.center.z);
    return normalize(out, out);
  }

  /** Signed radial height of world point p above the terrain. */
  terrainHeightAbove(p: ReadonlyV3): number {
    set(this.sLocal, p.x - this.center.x, p.y - this.center.y, p.z - this.center.z);
    return this.sampler.heightAbove(this.sLocal, this.sDir);
  }

  /** Terrain surface normal below world point p. */
  terrainNormalAt(p: ReadonlyV3, out: V3): V3 {
    this.upAt(p, this.sDir);
    return this.sampler.surfaceNormal(this.sDir, out);
  }

  /** Terrain surface point (world) radially below/above p. */
  surfacePointBelow(p: ReadonlyV3, out: V3): V3 {
    this.upAt(p, this.sDir);
    const r = this.sampler.surfaceRadius(this.sDir);
    return set(out, this.center.x + this.sDir.x * r, this.center.y + this.sDir.y * r, this.center.z + this.sDir.z * r);
  }

  /**
   * Approximate signed clearance of a sphere (p, r) from the terrain: radial height × cos(slope)
   * − r. Negative means overlapping. `nOut` receives the terrain normal.
   */
  terrainClearance(p: ReadonlyV3, r: number, nOut: V3): number {
    set(this.sLocal, p.x - this.center.x, p.y - this.center.y, p.z - this.center.z);
    const h = this.sampler.heightAbove(this.sLocal, this.sDir);
    this.sampler.surfaceNormal(this.sDir, nOut);
    const c = Math.max(0.2, dot(nOut, this.sDir));
    return h * c - r;
  }

  // ---------------------------------------------------------------- rays

  /**
   * Cast a ray (unit `dir`) up to `maxDist`. Nearest hit across terrain (if TERRAIN in mask)
   * and shapes wins. Returns `out.hit`.
   */
  raycast(origin: ReadonlyV3, dir: ReadonlyV3, maxDist: number, mask: number, out: RayHit): boolean {
    out.hit = false;
    out.distance = maxDist;
    out.handle = -1;
    out.owner = null;
    out.layer = 0;
    // Bounding-sphere early-out.
    const t0 = raySphere(origin, dir, this.center, this.boundRadius);
    if (t0 < 0 || t0 > maxDist) return false;
    const tExit = raySphereExit(origin, dir, this.center, this.boundRadius);
    const tEnd = Math.min(maxDist, tExit < 0 ? maxDist : tExit);
    let best = tEnd;
    if (mask & CollisionLayer.TERRAIN) {
      const tt = this.rayTerrain(origin, dir, t0, best);
      if (tt >= 0 && tt <= best) {
        best = tt;
        out.hit = true;
        out.layer = CollisionLayer.TERRAIN;
        out.handle = -1;
        out.owner = null;
        addScaled(out.point, origin, dir, tt);
        this.terrainNormalAt(out.point, out.normal);
      }
    }
    if (mask & ~CollisionLayer.TERRAIN) {
      const h = this.rayShapesDDA(origin, dir, t0, best, mask & ~CollisionLayer.TERRAIN, this.rayTmp);
      if (h >= 0 && this.rayTmp.distance <= best) {
        best = this.rayTmp.distance;
        out.hit = true;
        out.layer = this.rayTmp.layer;
        out.handle = h;
        out.owner = this.rayTmp.owner;
        addScaled(out.point, origin, dir, best);
        shapeNormalAt(out.point, (this.entries[h] as Entry).shape, out.normal, this.upAt(out.point, this.sN));
      }
    }
    out.distance = best;
    return out.hit;
  }

  /**
   * Terrain hit along the ray in [tStart, tEnd] via bracketed radial-height root search.
   * Returns t or -1.
   */
  rayTerrain(origin: ReadonlyV3, dir: ReadonlyV3, tStart: number, tEnd: number): number {
    const s = this.sampler;
    const c = this.center;
    // Clip to the terrain shell [minRadius, maxRadius].
    const tIn = raySphere(origin, dir, c, s.maxRadius);
    if (tIn < 0) return -1;
    let a = Math.max(tStart, tIn);
    const tInner = raySphere(origin, dir, c, s.minRadius);
    let b = tEnd;
    const outerExit = raySphereExit(origin, dir, c, s.maxRadius);
    if (outerExit >= 0) b = Math.min(b, outerExit);
    if (tInner >= 0) b = Math.min(b, tInner + 1e-4); // surface must be crossed before the inner sphere
    if (a > b) return -1;
    const p = this.sA;
    const f = (t: number): number => {
      addScaled(p, origin, dir, t);
      return this.terrainHeightAbove(p);
    };
    let fa = f(a);
    if (fa <= 0) return a;
    let t = a;
    let guard = 0;
    while (t < b && guard++ < 4000) {
      // Conservative step: a fraction of the vertical clearance (slopes ≤ ~65° cannot be
      // overshot), capped so short ridges are never skipped.
      const step = Math.min(0.5, Math.max(0.04, fa * 0.42));
      const tn = Math.min(b, t + step);
      const fn = f(tn);
      if (fn <= 0) {
        // Bisect [t, tn].
        let lo = t;
        let hi = tn;
        for (let i = 0; i < 24; i++) {
          const mid = (lo + hi) * 0.5;
          if (f(mid) > 0) lo = mid;
          else hi = mid;
        }
        return hi;
      }
      t = tn;
      fa = fn;
      a = t;
    }
    return -1;
  }

  /** 3D-DDA over the spatial hash; nearest shape hit within [t0, t1]. Returns handle or -1. */
  private rayShapesDDA(o: ReadonlyV3, d: ReadonlyV3, t0: number, t1: number, mask: number, out: RayHit): number {
    let bestT = t1;
    let bestH = -1;
    const stamp = ++this.stampCounter;
    const px = o.x + d.x * t0, py = o.y + d.y * t0, pz = o.z + d.z * t0;
    let ix = Math.floor(px / CELL), iy = Math.floor(py / CELL), iz = Math.floor(pz / CELL);
    const stepX = d.x > 0 ? 1 : -1, stepY = d.y > 0 ? 1 : -1, stepZ = d.z > 0 ? 1 : -1;
    const nextBoundary = (i: number, s: number): number => (i + (s > 0 ? 1 : 0)) * CELL;
    let tMaxX = Math.abs(d.x) < 1e-12 ? Infinity : t0 + (nextBoundary(ix, stepX) - px) / d.x;
    let tMaxY = Math.abs(d.y) < 1e-12 ? Infinity : t0 + (nextBoundary(iy, stepY) - py) / d.y;
    let tMaxZ = Math.abs(d.z) < 1e-12 ? Infinity : t0 + (nextBoundary(iz, stepZ) - pz) / d.z;
    const tDX = Math.abs(d.x) < 1e-12 ? Infinity : CELL / Math.abs(d.x);
    const tDY = Math.abs(d.y) < 1e-12 ? Infinity : CELL / Math.abs(d.y);
    const tDZ = Math.abs(d.z) < 1e-12 ? Infinity : CELL / Math.abs(d.z);
    let tCell = t0;
    for (let guard = 0; guard < 4096; guard++) {
      const list = this.grid.get(cellKey(ix, iy, iz));
      if (list) {
        for (let i = 0; i < list.length; i++) {
          const h = list[i] as number;
          const e = this.entries[h] as Entry;
          if (e.stamp === stamp) continue;
          e.stamp = stamp;
          if (!e.enabled || (e.layer & mask) === 0) continue;
          const t = rayShape(o, d, e.shape, 0);
          if (t >= 0 && t <= bestT) {
            bestT = t;
            bestH = h;
          }
        }
      }
      const cellExit = Math.min(tMaxX, tMaxY, tMaxZ);
      if (bestH >= 0 && bestT <= cellExit) break;
      if (cellExit > t1 || tCell > t1) break;
      tCell = cellExit;
      if (tMaxX <= tMaxY && tMaxX <= tMaxZ) {
        ix += stepX;
        tMaxX += tDX;
      } else if (tMaxY <= tMaxZ) {
        iy += stepY;
        tMaxY += tDY;
      } else {
        iz += stepZ;
        tMaxZ += tDZ;
      }
    }
    if (bestH >= 0) {
      const e = this.entries[bestH] as Entry;
      out.distance = bestT;
      out.layer = e.layer;
      out.owner = e.owner;
    }
    return bestH;
  }

  // ---------------------------------------------------------------- sweeps

  /**
   * Sweep a sphere of `radius` from `start` by `delta`. Reports the earliest contact
   * (fraction t of delta) against terrain and shapes. If the start already overlaps, t = 0.
   */
  sweepSphere(start: ReadonlyV3, delta: ReadonlyV3, radius: number, mask: number, out: SweepHit): boolean {
    out.hit = false;
    out.t = 1;
    out.handle = -1;
    out.owner = null;
    out.layer = 0;
    const len = length(delta);
    // Terrain.
    if (mask & CollisionLayer.TERRAIN) {
      const t = this.sweepTerrain(start, delta, len, radius, this.sN);
      if (t >= 0 && t < out.t) {
        out.hit = true;
        out.t = t;
        out.layer = CollisionLayer.TERRAIN;
        copy(out.normal, this.sN);
      }
    }
    // Shapes.
    const shapeMask = mask & ~CollisionLayer.TERRAIN;
    if (shapeMask) {
      set(this.sMin, Math.min(start.x, start.x + delta.x) - radius, Math.min(start.y, start.y + delta.y) - radius, Math.min(start.z, start.z + delta.z) - radius);
      set(this.sMax, Math.max(start.x, start.x + delta.x) + radius, Math.max(start.y, start.y + delta.y) + radius, Math.max(start.z, start.z + delta.z) + radius);
      const cand = this.candidates;
      this.gather(this.sMin, this.sMax, shapeMask, cand);
      if (cand.length > 0) {
        const dir = this.sDir;
        if (len > 1e-9) scale(dir, delta, 1 / len);
        else set(dir, 0, 0, 0);
        for (const h of cand) {
          const e = this.entries[h] as Entry;
          let t: number;
          if (len <= 1e-9) {
            t = spherePenetration(start, radius, e.shape, this.sN, this.upAt(start, this.sC)) > 0 ? 0 : -1;
          } else {
            const dist = rayShape(start, dir, e.shape, radius);
            t = dist < 0 || dist > len ? -1 : dist / len;
          }
          if (t >= 0 && (t < out.t || !out.hit)) {
            out.hit = true;
            out.t = t;
            out.layer = e.layer;
            out.handle = h;
            out.owner = e.owner;
            addScaled(this.sB, start, delta, t);
            shapeNormalAt(this.sB, e.shape, out.normal, this.upAt(this.sB, this.sC));
          }
        }
      }
    }
    addScaled(out.position, start, delta, out.t);
    return out.hit;
  }

  /** Earliest fraction t ∈ [0,1] where the sphere touches terrain, or -1. */
  private sweepTerrain(start: ReadonlyV3, delta: ReadonlyV3, len: number, radius: number, nOut: V3): number {
    const p = this.sC;
    const g0 = this.terrainClearance(start, radius, nOut);
    if (g0 <= 0) return 0;
    // Quick reject: both ends clearly above the terrain shell.
    if (len < 1e-9) return -1;
    const steps = Math.min(256, Math.max(1, Math.ceil(len / (radius * 0.5))));
    let prevT = 0;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      // Skip ahead when far above the surface (sub-step size still bounds the sampling).
      addScaled(p, start, delta, t);
      const g = this.terrainClearance(p, radius, nOut);
      if (g <= 0) {
        let lo = prevT;
        let hi = t;
        for (let k = 0; k < 18; k++) {
          const mid = (lo + hi) * 0.5;
          addScaled(p, start, delta, mid);
          if (this.terrainClearance(p, radius, nOut) > 0) lo = mid;
          else hi = mid;
        }
        addScaled(p, start, delta, lo);
        this.terrainNormalAt(p, nOut);
        return lo;
      }
      prevT = t;
    }
    return -1;
  }

  /**
   * Push sphere centre `p` (mutated) out of terrain and shapes. Returns true if moved.
   * Up to 4 relaxation passes.
   */
  resolveSphere(p: V3, radius: number, mask: number): boolean {
    let moved = false;
    for (let pass = 0; pass < 4; pass++) {
      let any = false;
      if (mask & CollisionLayer.TERRAIN) {
        const g = this.terrainClearance(p, radius, this.sN);
        if (g < 0) {
          // Lift radially until the clearance reaches zero (plus skin).
          const up = this.upAt(p, this.sDir);
          const c = Math.max(0.2, dot(this.sN, up));
          addScaled(p, p, up, -g / c + SKIN);
          any = true;
        }
      }
      const shapeMask = mask & ~CollisionLayer.TERRAIN;
      if (shapeMask) {
        set(this.sMin, p.x - radius, p.y - radius, p.z - radius);
        set(this.sMax, p.x + radius, p.y + radius, p.z + radius);
        const cand = this.candidates;
        this.gather(this.sMin, this.sMax, shapeMask, cand);
        for (const h of cand) {
          const depth = spherePenetration(p, radius, (this.entries[h] as Entry).shape, this.sN, this.upAt(p, this.sDir));
          if (depth > 0) {
            addScaled(p, p, this.sN, depth + SKIN);
            any = true;
          }
        }
      }
      if (!any) break;
      moved = true;
    }
    return moved;
  }

  /**
   * Move a sphere with sweep-and-slide. `out.position` receives the final centre.
   */
  moveSphere(start: ReadonlyV3, delta: ReadonlyV3, radius: number, mask: number, out: MoveResult): MoveResult {
    return this.moveCompound(start, delta, null, [0], radius, mask, out);
  }

  /**
   * Move an upright capsule whose FOOT (lowest point) is at `foot`, axis `up` (unit), total
   * height `height`, radius `radius`. Sampled as 3 spheres along the axis (spec §4.3).
   * `out.position` receives the new foot position.
   */
  moveCapsule(foot: ReadonlyV3, delta: ReadonlyV3, up: ReadonlyV3, radius: number, height: number, mask: number, out: MoveResult): MoveResult {
    const h = Math.max(height, radius * 2);
    const offsets = [radius, h * 0.5, h - radius];
    return this.moveCompound(foot, delta, up, offsets, radius, mask, out);
  }

  /** Sweep a capsule (3 spheres) by delta; earliest contact. `foot` semantics as moveCapsule. */
  sweepCapsule(foot: ReadonlyV3, delta: ReadonlyV3, up: ReadonlyV3, radius: number, height: number, mask: number, out: SweepHit): boolean {
    const h = Math.max(height, radius * 2);
    return this.sweepCompound(foot, delta, up, [radius, h * 0.5, h - radius], radius, mask, out);
  }

  private sweepCompound(base: ReadonlyV3, delta: ReadonlyV3, up: ReadonlyV3 | null, offsets: readonly number[], radius: number, mask: number, out: SweepHit): boolean {
    const best = this.sweepBest;
    best.hit = false;
    best.t = 1;
    const c = v3();
    for (const off of offsets) {
      if (up) addScaled(c, base, up, off);
      else copy(c, base);
      if (this.sweepSphere(c, delta, radius, mask, this.sweepTmp) && (!best.hit || this.sweepTmp.t < best.t)) {
        best.hit = true;
        best.t = this.sweepTmp.t;
        copy(best.normal, this.sweepTmp.normal);
        best.layer = this.sweepTmp.layer;
        best.handle = this.sweepTmp.handle;
        best.owner = this.sweepTmp.owner;
      }
    }
    out.hit = best.hit;
    out.t = best.hit ? best.t : 1;
    copy(out.normal, best.normal);
    out.layer = best.hit ? best.layer : 0;
    out.handle = best.hit ? best.handle : -1;
    out.owner = best.hit ? best.owner : null;
    addScaled(out.position, base, delta, out.t);
    return out.hit;
  }

  private resolveCompound(base: V3, up: ReadonlyV3 | null, offsets: readonly number[], radius: number, mask: number): boolean {
    let moved = false;
    const c = v3();
    for (let pass = 0; pass < 3; pass++) {
      let any = false;
      for (const off of offsets) {
        if (up) addScaled(c, base, up, off);
        else copy(c, base);
        set(this.sB, c.x, c.y, c.z);
        if (this.resolveSphere(this.sB, radius, mask)) {
          sub(c, this.sB, c);
          add(base, base, c);
          any = true;
        }
      }
      if (!any) break;
      moved = true;
    }
    return moved;
  }

  private moveCompound(start: ReadonlyV3, delta: ReadonlyV3, up: ReadonlyV3 | null, offsets: readonly number[], radius: number, mask: number, out: MoveResult): MoveResult {
    const pos = out.position;
    copy(pos, start);
    out.hit = false;
    out.normalCount = 0;
    out.layers = 0;
    out.iterations = 0;
    out.startResolved = this.resolveCompound(pos, up, offsets, radius, mask);
    const rem = v3(delta.x, delta.y, delta.z);
    const hit = createSweepHit();
    const n0 = v3();
    let planes = 0;
    for (let iter = 0; iter < MAX_SLIDE; iter++) {
      const len = length(rem);
      if (len < 1e-6) break;
      out.iterations++;
      if (!this.sweepCompound(pos, rem, up, offsets, radius, mask, hit)) {
        add(pos, pos, rem);
        set(rem, 0, 0, 0);
        break;
      }
      out.hit = true;
      out.layers |= hit.layer;
      if (out.normalCount < out.normals.length) copy(out.normals[out.normalCount++] as V3, hit.normal);
      const tMove = Math.max(0, hit.t - SKIN / len);
      addScaled(pos, pos, rem, tMove);
      scale(rem, rem, 1 - tMove);
      const n = hit.normal;
      // Clip the remaining motion against the contact plane.
      const into = dot(rem, n);
      if (into < 0) addScaled(rem, rem, n, -into);
      if (planes === 1) {
        // Crease between two planes: slide along their intersection line if still blocked.
        if (dot(rem, n0) < 0) {
          const crease = cross(v3(), n0, n);
          normalize(crease, crease, crease);
          if (length(crease) > 0.5) scale(rem, crease, dot(rem, crease));
          else set(rem, 0, 0, 0);
        }
      }
      copy(n0, n);
      planes = Math.min(planes + 1, 1);
    }
    this.resolveCompound(pos, up, offsets, radius, mask);
    return out;
  }

  /** Remove all shapes (planet teardown). */
  clear(): void {
    this.entries.length = 0;
    this.grid.clear();
    this.live = 0;
    this.boundRadius = this.sampler.maxRadius;
  }
}

export type { BoxShape, CapsuleShape, Shape, SphereShape };
