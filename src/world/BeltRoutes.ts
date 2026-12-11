/**
 * Shortest routes over the belt graph (spec §11.4 map guidance): breadth-first search in jumps
 * (every launch is one jump; ties are broken deterministically by neighbour link order, then by
 * the shorter total centre-to-centre distance). Pure; no GPU.
 */
import type { WorldId } from '../config/world';
import type { BeltLayout } from './BeltGenerator';

export interface BeltPath {
  /** Worlds from start to goal inclusive (length 1 when already there). */
  readonly worlds: readonly WorldId[];
  /** Number of jumps (worlds.length − 1). */
  readonly jumps: number;
  /** Sum of centre-to-centre edge lengths along the path (m). */
  readonly distance: number;
}

/** Fewest-jumps path from `from` to `to` (shortest metric distance among equal jump counts), or null. */
export function shortestPath(belt: BeltLayout, from: WorldId, to: WorldId): BeltPath | null {
  const byId = new Map(belt.worlds.map((w) => [w.id, w]));
  if (!byId.has(from) || !byId.has(to)) return null;
  const lengths = new Map(belt.edges.map((e) => [e.id, e.length]));
  // Dijkstra on (jumps, distance) lexicographic cost — tiny graph (7 nodes).
  const best = new Map<WorldId, { jumps: number; dist: number; prev: WorldId | null }>([[from, { jumps: 0, dist: 0, prev: null }]]);
  const open: WorldId[] = [from];
  const done = new Set<WorldId>();
  while (open.length > 0) {
    open.sort((a, b) => {
      const A = best.get(a)!, B = best.get(b)!;
      return A.jumps - B.jumps || A.dist - B.dist;
    });
    const cur = open.shift()!;
    if (done.has(cur)) continue;
    done.add(cur);
    if (cur === to) break;
    const c = best.get(cur)!;
    for (const link of byId.get(cur)!.links) {
      const n = link.to;
      if (done.has(n)) continue;
      const cand = { jumps: c.jumps + 1, dist: c.dist + (lengths.get(link.edgeId) ?? 0), prev: cur };
      const old = best.get(n);
      if (!old || cand.jumps < old.jumps || (cand.jumps === old.jumps && cand.dist < old.dist - 1e-9)) {
        best.set(n, cand);
        open.push(n);
      }
    }
  }
  const goal = best.get(to);
  if (!goal) return null;
  const worlds: WorldId[] = [];
  for (let w: WorldId | null = to; w !== null; w = best.get(w)!.prev) worlds.unshift(w);
  return { worlds, jumps: goal.jumps, distance: goal.dist };
}

/** Next world to jump to on the way from `from` to `to` (null when already there / unreachable). */
export function nextHop(belt: BeltLayout, from: WorldId, to: WorldId): WorldId | null {
  const p = shortestPath(belt, from, to);
  return p && p.worlds.length > 1 ? (p.worlds[1] as WorldId) : null;
}

/** Jump counts from `from` to every reachable world. */
export function hopCounts(belt: BeltLayout, from: WorldId): Map<WorldId, number> {
  const out = new Map<WorldId, number>([[from, 0]]);
  const byId = new Map(belt.worlds.map((w) => [w.id, w]));
  const queue: WorldId[] = [from];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const l of byId.get(cur)?.links ?? []) {
      if (out.has(l.to)) continue;
      out.set(l.to, out.get(cur)! + 1);
      queue.push(l.to);
    }
  }
  return out;
}
