/**
 * SpatialGrid — uniform hash grid over world positions for neighbour queries (enemy separation,
 * spawn clearance; spec §8.2 "spatial grid per body, not per-frame all-pairs"). One grid per active
 * body; rebuilt each tick (`clear` + `insert`), buckets and arrays are reused (no per-tick garbage
 * after warm-up). Items are small integer indices into the caller's array.
 */
import type { ReadonlyV3 } from '../math/vec3';

export class SpatialGrid {
  private readonly buckets = new Map<number, number[]>();
  private readonly used: number[][] = [];
  private readonly px: number[] = [];
  private readonly py: number[] = [];
  private readonly pz: number[] = [];
  private count = 0;
  /** Bucket visits of the last query (tests: no all-pairs). */
  lastVisited = 0;

  constructor(readonly cell = 3) {}

  private key(ix: number, iy: number, iz: number): number {
    return ((ix + 512) * 1024 + (iy + 512)) * 1024 + (iz + 512);
  }

  clear(): void {
    for (const b of this.used) b.length = 0;
    this.used.length = 0;
    this.count = 0;
  }

  get size(): number {
    return this.count;
  }

  insert(index: number, p: ReadonlyV3): void {
    const c = this.cell;
    const k = this.key(Math.floor(p.x / c), Math.floor(p.y / c), Math.floor(p.z / c));
    let b = this.buckets.get(k);
    if (!b) {
      b = [];
      this.buckets.set(k, b);
    }
    if (b.length === 0) this.used.push(b);
    b.push(index);
    this.px[index] = p.x;
    this.py[index] = p.y;
    this.pz[index] = p.z;
    this.count++;
  }

  /** Indices within `r` of `p` (exact distance test on the inserted positions) into `out`. */
  query(p: ReadonlyV3, r: number, out: number[]): number[] {
    out.length = 0;
    const c = this.cell;
    const x0 = Math.floor((p.x - r) / c), x1 = Math.floor((p.x + r) / c);
    const y0 = Math.floor((p.y - r) / c), y1 = Math.floor((p.y + r) / c);
    const z0 = Math.floor((p.z - r) / c), z1 = Math.floor((p.z + r) / c);
    const r2 = r * r;
    let visited = 0;
    for (let ix = x0; ix <= x1; ix++) for (let iy = y0; iy <= y1; iy++) for (let iz = z0; iz <= z1; iz++) {
      const b = this.buckets.get(this.key(ix, iy, iz));
      if (!b || b.length === 0) continue;
      for (const i of b) {
        visited++;
        const dx = this.px[i]! - p.x, dy = this.py[i]! - p.y, dz = this.pz[i]! - p.z;
        if (dx * dx + dy * dy + dz * dz <= r2) out.push(i);
      }
    }
    this.lastVisited = visited;
    return out;
  }
}
