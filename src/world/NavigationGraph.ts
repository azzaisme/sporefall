/**
 * NavigationGraph (spec §5.2 step 7, §8.2) — a spherical waypoint graph on the walkable surface
 * of one planet, built from the same terrain function and solid shapes as `CollisionWorld`.
 *
 * - Nodes: Fibonacci-sphere directions (~`spacing` metres apart) projected onto the surface;
 *   rejected if the slope exceeds `maxSlopeDeg` or an agent-sized body would overlap a solid.
 * - Edges: to nodes within 1.7 × spacing whose connecting surface path (slope sampled every ≤ 0.25 m;
 *   both the grade along the edge and the full surface slope at each sample ≤ maxSlopeDeg)
 *   stays walkable and clear of solids, so routes go AROUND blockers rather than through them.
 * - Connected components are labelled; `mainComponent` is the largest. Queries snap to the
 *   nearest node in the main component.
 * - `findPath` is A* with a great-circle heuristic; `nextWaypoint` returns the next steering
 *   target for an AI agent (chunk 05). Storage is flat typed arrays (CSR adjacency).
 */
import { PLAYER } from '../config/player';
import { fibonacciDirection } from '../math/sphere';
import { clamp } from '../math/noise';
import { copy, set, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { CollisionLayer, type CollisionWorld } from './CollisionWorld';

export interface NavOptions {
  /** Target node spacing in metres. */
  readonly spacing: number;
  /** Agent body radius used for clearance. */
  readonly agentRadius: number;
  /** Maximum walkable slope in degrees. */
  readonly maxSlopeDeg: number;
}

/** Footprint half-width (m) for slope sampling; shared with the player controller. */
export const FOOTPRINT_SCALE = 0.2;

export const DEFAULT_NAV_OPTIONS: NavOptions = { spacing: 2.0, agentRadius: 0.45, maxSlopeDeg: PLAYER.maxSlopeDeg };

const BLOCK_MASK = CollisionLayer.PROP | CollisionLayer.DEPOSIT;

export class NavigationGraph {
  readonly options: NavOptions;
  /** World positions of walkable nodes (x,y,z interleaved). */
  readonly positions: Float32Array;
  /** Unit radial directions of nodes. */
  readonly dirs: Float32Array;
  /** CSR adjacency: neighbours of i are adj[offsets[i] .. offsets[i+1]). */
  readonly offsets: Int32Array;
  readonly adj: Int32Array;
  /** Component id per node. */
  readonly component: Int32Array;
  readonly mainComponent: number;
  readonly mainComponentSize: number;
  /** Candidate sample count (walkable + rejected). */
  readonly sampled: number;
  private readonly world: CollisionWorld;
  private readonly cell: number;
  private readonly grid = new Map<number, number[]>();
  // A* scratch
  private gScore: Float32Array;
  private came: Int32Array;
  private closed: Uint32Array;
  private openStamp: Uint32Array;
  private searchId = 0;
  private readonly heap: number[] = [];
  private readonly heapF: number[] = [];
  private readonly scratchPath: number[] = [];

  private constructor(world: CollisionWorld, options: NavOptions, positions: Float32Array, dirs: Float32Array, offsets: Int32Array, adj: Int32Array, sampled: number) {
    this.world = world;
    this.options = options;
    this.positions = positions;
    this.dirs = dirs;
    this.offsets = offsets;
    this.adj = adj;
    this.sampled = sampled;
    const n = positions.length / 3;
    this.component = new Int32Array(n).fill(-1);
    let comp = 0;
    let bestComp = -1;
    let bestSize = 0;
    const stack: number[] = [];
    for (let i = 0; i < n; i++) {
      if ((this.component[i] as number) >= 0) continue;
      let size = 0;
      stack.push(i);
      this.component[i] = comp;
      while (stack.length) {
        const k = stack.pop() as number;
        size++;
        for (let e = offsets[k] as number; e < (offsets[k + 1] as number); e++) {
          const j = adj[e] as number;
          if ((this.component[j] as number) < 0) {
            this.component[j] = comp;
            stack.push(j);
          }
        }
      }
      if (size > bestSize) {
        bestSize = size;
        bestComp = comp;
      }
      comp++;
    }
    this.mainComponent = bestComp;
    this.mainComponentSize = bestSize;
    this.cell = options.spacing * 2;
    for (let i = 0; i < n; i++) {
      const k = this.key(positions[i * 3] as number, positions[i * 3 + 1] as number, positions[i * 3 + 2] as number);
      let l = this.grid.get(k);
      if (!l) this.grid.set(k, (l = []));
      l.push(i);
    }
    this.gScore = new Float32Array(n);
    this.came = new Int32Array(n);
    this.closed = new Uint32Array(n);
    this.openStamp = new Uint32Array(n);
  }

  get nodeCount(): number {
    return this.positions.length / 3;
  }

  get edgeCount(): number {
    return this.adj.length / 2;
  }

  /** Build the graph for a planet's collision world. */
  static build(world: CollisionWorld, options: NavOptions = DEFAULT_NAV_OPTIONS): NavigationGraph {
    const gen = NavigationGraph.buildSteps(world, options);
    for (;;) {
      const r = gen.next();
      if (r.done) return r.value;
    }
  }

  /** `build` as a generator that yields every few dozen nodes (belt generation across frames). */
  static *buildSteps(world: CollisionWorld, options: NavOptions = DEFAULT_NAV_OPTIONS): Generator<void, NavigationGraph> {
    const s = world.sampler;
    const R = s.radius;
    const count = Math.round((4 * Math.PI * R * R) / (options.spacing * options.spacing * 0.866));
    const dir = v3();
    const nrm = v3();
    const probe = v3();
    const hits: number[] = [];
    const pos: number[] = [];
    const dirs: number[] = [];
    const maxCos = Math.cos((options.maxSlopeDeg * Math.PI) / 180);
    const c = world.center;
    const ar = options.agentRadius;
    const clearAt = (d: V3, r: number): boolean => {
      // Two stacked agent spheres (feet+torso) must not overlap solids.
      set(probe, c.x + d.x * (r + ar + 0.12), c.y + d.y * (r + ar + 0.12), c.z + d.z * (r + ar + 0.12));
      if (world.overlapSphere(probe, ar, BLOCK_MASK, hits) > 0) return false;
      set(probe, c.x + d.x * (r + ar + 0.9), c.y + d.y * (r + ar + 0.9), c.z + d.z * (r + ar + 0.9));
      return world.overlapSphere(probe, ar, BLOCK_MASK, hits) === 0;
    };
    for (let i = 0; i < count; i++) {
      fibonacciDirection(i, count, dir);
      s.surfaceNormal(dir, nrm);
      if (nrm.x * dir.x + nrm.y * dir.y + nrm.z * dir.z < maxCos) continue;
      const r = s.surfaceRadius(dir);
      if (!clearAt(dir, r)) continue;
      pos.push(c.x + dir.x * r, c.y + dir.y * r, c.z + dir.z * r);
      dirs.push(dir.x, dir.y, dir.z);
      if ((i & 255) === 255) yield;
    }
    const n = pos.length / 3;
    const positions = new Float32Array(pos);
    const dirArr = new Float32Array(dirs);
    // Neighbour search via a coarse grid.
    const cell = options.spacing * 1.7;
    const grid = new Map<number, number[]>();
    const key = (x: number, y: number, z: number): number => ((Math.floor(x / cell) + 512) * 1024 + (Math.floor(y / cell) + 512)) * 1024 + (Math.floor(z / cell) + 512);
    for (let i = 0; i < n; i++) {
      const k = key(positions[i * 3] as number, positions[i * 3 + 1] as number, positions[i * 3 + 2] as number);
      let l = grid.get(k);
      if (!l) grid.set(k, (l = []));
      l.push(i);
    }
    const maxD = options.spacing * 1.7;
    const lists: number[][] = Array.from({ length: n }, () => []);
    const sampleDir = v3();
    const maxGrade = Math.tan((options.maxSlopeDeg * Math.PI) / 180);
    const slopeScratch = v3();
    const edgeOk = (a: number, b: number, dist: number): boolean => {
      // Slope sampled every ≤ 0.25 m (terrace faces are narrow); clearance every ≤ 0.5 m.
      const steps = Math.max(2, Math.ceil(dist / 0.25));
      const clearEvery = Math.max(1, Math.floor(0.5 / (dist / steps) + 1e-9));
      const ax = dirArr[a * 3] as number, ay = dirArr[a * 3 + 1] as number, az = dirArr[a * 3 + 2] as number;
      const bx = dirArr[b * 3] as number, by = dirArr[b * 3 + 1] as number, bz = dirArr[b * 3 + 2] as number;
      let prevH = s.height(set(sampleDir, ax, ay, az));
      const seg = dist / steps;
      for (let k = 1; k < steps; k++) {
        const t = k / steps;
        set(sampleDir, ax * (1 - t) + bx * t, ay * (1 - t) + by * t, az * (1 - t) + bz * t);
        const l = Math.hypot(sampleDir.x, sampleDir.y, sampleDir.z);
        set(sampleDir, sampleDir.x / l, sampleDir.y / l, sampleDir.z / l);
        const h = s.height(sampleDir);
        if (Math.abs(h - prevH) / seg > maxGrade) return false;
        prevH = h;
        // Full footprint slope (not just the grade along the edge, which misses a diagonal
        // crossing of a steep face) — the same estimator the player controller uses.
        if (s.footprintSlopeDeg(sampleDir, FOOTPRINT_SCALE, slopeScratch) > options.maxSlopeDeg) return false;
        if (k % clearEvery === 0 && !clearAt(sampleDir, R + h)) return false;
      }
      return true;
    };
    for (let i = 0; i < n; i++) {
      const x = positions[i * 3] as number, y = positions[i * 3 + 1] as number, z = positions[i * 3 + 2] as number;
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const l = grid.get(((cx + dx + 512) * 1024 + (cy + dy + 512)) * 1024 + (cz + dz + 512));
        if (!l) continue;
        for (const j of l) {
          if (j <= i) continue;
          const ddx = (positions[j * 3] as number) - x, ddy = (positions[j * 3 + 1] as number) - y, ddz = (positions[j * 3 + 2] as number) - z;
          const d = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
          if (d > maxD) continue;
          if (!edgeOk(i, j, d)) continue;
          (lists[i] as number[]).push(j);
          (lists[j] as number[]).push(i);
        }
      }
      if ((i & 31) === 31) yield;
    }
    const offsets = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) offsets[i + 1] = (offsets[i] as number) + (lists[i] as number[]).length;
    const adj = new Int32Array(offsets[n] as number);
    for (let i = 0; i < n; i++) adj.set(lists[i] as number[], offsets[i] as number);
    void key;
    return new NavigationGraph(world, options, positions, dirArr, offsets, adj, count);
  }

  private key(x: number, y: number, z: number): number {
    const c = this.cell;
    return ((Math.floor(x / c) + 512) * 1024 + (Math.floor(y / c) + 512)) * 1024 + (Math.floor(z / c) + 512);
  }

  nodePosition(i: number, out: V3): V3 {
    return set(out, this.positions[i * 3] as number, this.positions[i * 3 + 1] as number, this.positions[i * 3 + 2] as number);
  }

  inMain(i: number): boolean {
    return this.component[i] === this.mainComponent;
  }

  /**
   * Nearest node to world position `p` (searching outward), optionally restricted to the main
   * component. Returns -1 if the graph is empty.
   */
  nearestNode(p: ReadonlyV3, mainOnly = true): number {
    const c = this.cell;
    const cx = Math.floor(p.x / c), cy = Math.floor(p.y / c), cz = Math.floor(p.z / c);
    let best = -1;
    let bestD = Infinity;
    for (let ring = 1; ring <= 3 && best < 0; ring++) {
      for (let dx = -ring; dx <= ring; dx++) for (let dy = -ring; dy <= ring; dy++) for (let dz = -ring; dz <= ring; dz++) {
        const l = this.grid.get(((cx + dx + 512) * 1024 + (cy + dy + 512)) * 1024 + (cz + dz + 512));
        if (!l) continue;
        for (const i of l) {
          if (mainOnly && !this.inMain(i)) continue;
          const d = (this.positions[i * 3]! - p.x) ** 2 + (this.positions[i * 3 + 1]! - p.y) ** 2 + (this.positions[i * 3 + 2]! - p.z) ** 2;
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
      }
    }
    if (best < 0) {
      for (let i = 0; i < this.nodeCount; i++) {
        if (mainOnly && !this.inMain(i)) continue;
        const d = (this.positions[i * 3]! - p.x) ** 2 + (this.positions[i * 3 + 1]! - p.y) ** 2 + (this.positions[i * 3 + 2]! - p.z) ** 2;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    }
    return best;
  }

  /** Distance (m) from p to its nearest main-component node, or Infinity. */
  distanceToGraph(p: ReadonlyV3): number {
    const i = this.nearestNode(p, true);
    if (i < 0) return Infinity;
    return Math.hypot(this.positions[i * 3]! - p.x, this.positions[i * 3 + 1]! - p.y, this.positions[i * 3 + 2]! - p.z);
  }

  private geo(a: number, b: number): number {
    const d = this.dirs;
    const dt = clamp(d[a * 3]! * d[b * 3]! + d[a * 3 + 1]! * d[b * 3 + 1]! + d[a * 3 + 2]! * d[b * 3 + 2]!, -1, 1);
    return Math.acos(dt) * this.world.sampler.radius;
  }

  /** A* node path from node `a` to node `b`. Returns true and fills `out` (a..b) on success. */
  findNodePath(a: number, b: number, out: number[]): boolean {
    out.length = 0;
    if (a < 0 || b < 0) return false;
    if (this.component[a] !== this.component[b]) return false;
    const id = ++this.searchId;
    const heap = this.heap;
    const heapF = this.heapF;
    heap.length = 0;
    heapF.length = 0;
    this.gScore[a] = 0;
    this.came[a] = -1;
    this.openStamp[a] = id;
    this.push(a, this.geo(a, b));
    while (heap.length) {
      const cur = this.pop();
      if (cur === b) {
        let k = b;
        while (k >= 0) {
          out.push(k);
          k = this.came[k] as number;
        }
        out.reverse();
        return true;
      }
      if (this.closed[cur] === id) continue;
      this.closed[cur] = id;
      const g = this.gScore[cur] as number;
      for (let e = this.offsets[cur] as number; e < (this.offsets[cur + 1] as number); e++) {
        const nb = this.adj[e] as number;
        if (this.closed[nb] === id) continue;
        const ng = g + this.geo(cur, nb);
        if (this.openStamp[nb] !== id || ng < (this.gScore[nb] as number)) {
          this.openStamp[nb] = id;
          this.gScore[nb] = ng;
          this.came[nb] = cur;
          this.push(nb, ng + this.geo(nb, b));
        }
      }
    }
    return false;
  }

  /** A* between world positions (snapped to nearest main-component nodes). */
  findPath(from: ReadonlyV3, to: ReadonlyV3, out: number[]): boolean {
    return this.findNodePath(this.nearestNode(from), this.nearestNode(to), out);
  }

  /**
   * Next steering target for an agent at `from` heading to `to`. Writes `out` and returns true;
   * if both snap to the same node (or no route exists) `out` = `to` and returns false.
   */
  nextWaypoint(from: ReadonlyV3, to: ReadonlyV3, out: V3): boolean {
    const path = this.scratchPath;
    if (!this.findPath(from, to, path) || path.length < 2) {
      copy(out, to);
      return false;
    }
    // Skip the first node if we're already past it (closer to the second).
    const i = path.length > 2 ? 1 : path.length - 1;
    this.nodePosition(path[i] as number, out);
    return true;
  }

  // ---------------------------------------------------------------- binary heap
  private push(node: number, f: number): void {
    const h = this.heap;
    const hf = this.heapF;
    h.push(node);
    hf.push(f);
    let i = h.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if ((hf[p] as number) <= f) break;
      h[i] = h[p] as number;
      hf[i] = hf[p] as number;
      i = p;
    }
    h[i] = node;
    hf[i] = f;
  }

  private pop(): number {
    const h = this.heap;
    const hf = this.heapF;
    const top = h[0] as number;
    const last = h.pop() as number;
    const lastF = hf.pop() as number;
    if (h.length > 0) {
      let i = 0;
      const n = h.length;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        let mf = lastF;
        if (l < n && (hf[l] as number) < mf) {
          m = l;
          mf = hf[l] as number;
        }
        if (r < n && (hf[r] as number) < mf) {
          m = r;
          mf = hf[r] as number;
        }
        if (m === i) break;
        h[i] = h[m] as number;
        hf[i] = hf[m] as number;
        i = m;
      }
      h[i] = last;
      hf[i] = lastF;
    }
    return top;
  }
}
