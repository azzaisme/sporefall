/**
 * BeltValidator (spec §5.1, §5.2 steps 2 and 8, §5.3) — pure checks for a generated belt.
 *
 * - `graphIssues`: route-graph constraints (connected from S, 3 hearts / 1 extraction, two
 *   branches from S, ≥ 1 cycle, hearts on both branches, extraction ≤ 2 jumps from every heart,
 *   degree cap).
 * - `validateBeltLayout`: geometry before the worlds exist (edge lengths 90–155 m, ≥ 40 m surface
 *   clearance with the conservative terrain/prop allowance, transfer corridors clear of every
 *   other world, extent ≤ 600 m, a belt with depth rather than a line, ≥ 2 worlds framed above
 *   the horizon in the first Safehaven view).
 * - `validateBeltWorlds`: after generation, with the REAL extents (sampler max radius + tallest
 *   placed prop): clearance, corridors, each planet's own validation (reachability), §5.3 budgets,
 *   role sites (terminal / heart arena + tendrils / beacon) and a safe pad + landing circle per link.
 */
import { CONTENT_BUDGETS, BELT, WORLD_IDS, type WorldId } from '../config/world';
import { dot, length, set, sub, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { angleBetween } from '../math/sphere';
import type { BeltLayout, EdgeList } from './BeltGenerator';
import { framed, layoutClearanceRadius, roleOf } from './BeltGenerator';
import type { PlanetSurvey } from './Planet';
import { CollisionLayer } from './CollisionWorld';

/** Distance from `p` to segment ab; writes the closest point to `closest`. */
export function segmentPointDistance(a: ReadonlyV3, b: ReadonlyV3, p: ReadonlyV3, closest: V3): number {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const l2 = abx * abx + aby * aby + abz * abz;
  let t = l2 > 0 ? ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  set(closest, a.x + abx * t, a.y + aby * t, a.z + abz * t);
  return Math.hypot(p.x - closest.x, p.y - closest.y, p.z - closest.z);
}

export function graphIssues(edges: EdgeList): string[] {
  const issues: string[] = [];
  const adj = new Map<WorldId, Set<WorldId>>(WORLD_IDS.map((id) => [id, new Set()]));
  for (const [a, b] of edges) {
    if (a === b) issues.push(`self loop ${a}`);
    if (!adj.has(a) || !adj.has(b)) {
      issues.push(`unknown world in edge ${a}-${b}`);
      continue;
    }
    if ((adj.get(a) as Set<WorldId>).has(b)) issues.push(`duplicate edge ${a}-${b}`);
    (adj.get(a) as Set<WorldId>).add(b);
    (adj.get(b) as Set<WorldId>).add(a);
  }
  const hopsFrom = (from: WorldId): Map<WorldId, number> => {
    const dist = new Map<WorldId, number>([[from, 0]]);
    const q: WorldId[] = [from];
    while (q.length) {
      const n = q.shift() as WorldId;
      for (const m of adj.get(n) as Set<WorldId>) if (!dist.has(m)) {
        dist.set(m, (dist.get(n) as number) + 1);
        q.push(m);
      }
    }
    return dist;
  };
  const fromS = hopsFrom('S');
  for (const id of WORLD_IDS) if (!fromS.has(id)) issues.push(`${id} unreachable from S`);
  const roles = WORLD_IDS.map(roleOf);
  if (roles.filter((r) => r === 'heart').length !== 3) issues.push('need exactly 3 heart worlds');
  if (roles.filter((r) => r === 'extraction').length !== 1) issues.push('need exactly 1 extraction world');
  if (roles.filter((r) => r === 'start').length !== 1) issues.push('need exactly 1 start world');
  const sN = adj.get('S') as Set<WorldId>;
  if (sN.size < 2) issues.push('S needs at least two route branches');
  for (const n of sN) if (roleOf(n) !== 'resource') issues.push(`S must only link to resource worlds (has ${n})`);
  if (edges.length < WORLD_IDS.length) issues.push('graph has no cycle');
  for (const r of WORLD_IDS.filter((id) => roleOf(id) === 'resource')) {
    if (![...(adj.get(r) as Set<WorldId>)].some((n) => roleOf(n) === 'heart')) issues.push(`no heart on the ${r} branch`);
  }
  const fromX = hopsFrom('X');
  for (const h of WORLD_IDS.filter((id) => roleOf(id) === 'heart')) {
    if ((fromX.get(h) ?? 99) > 2) issues.push(`extraction is ${fromX.get(h) ?? '∞'} jumps from heart ${h}`);
  }
  for (const id of WORLD_IDS) {
    const d = (adj.get(id) as Set<WorldId>).size;
    if (d > BELT.maxDegree) issues.push(`${id} has ${d} links (max ${BELT.maxDegree})`);
    if (d === 0) issues.push(`${id} isolated`);
  }
  return issues;
}

/** Belt-level geometry checks (before planets exist, conservative allowances). */
export function validateBeltLayout(b: BeltLayout): string[] {
  const issues = graphIssues(b.edges.map((e) => [e.a, e.b] as const));
  if (b.worlds.length !== 7) issues.push(`expected 7 worlds, got ${b.worlds.length}`);
  const byId = new Map(b.worlds.map((w) => [w.id, w]));
  const tmp = v3();
  for (const w of b.worlds) {
    if (![w.center.x, w.center.y, w.center.z, w.radius].every(Number.isFinite)) issues.push(`${w.id} has a non-finite centre/radius`);
  }
  // Pairwise clearance (every pair, adjacent or not).
  for (let i = 0; i < b.worlds.length; i++) for (let j = i + 1; j < b.worlds.length; j++) {
    const p = b.worlds[i]!, q = b.worlds[j]!;
    const d = length(sub(tmp, p.center, q.center));
    const gap = d - layoutClearanceRadius(p.radius) - layoutClearanceRadius(q.radius);
    if (gap < BELT.minSurfaceClearance - 1e-6) issues.push(`${p.id}/${q.id} surface clearance ${gap.toFixed(1)} m < ${BELT.minSurfaceClearance}`);
  }
  for (const e of b.edges) {
    if (e.length < BELT.centreSpacing[0] - 1e-6 || e.length > BELT.centreSpacing[1] + 1e-6) issues.push(`edge ${e.id} length ${e.length.toFixed(1)} outside ${BELT.centreSpacing.join('–')} m`);
    if (e.corridorMargin < 0) issues.push(`corridor ${e.id} intersects another world (margin ${e.corridorMargin.toFixed(1)} m)`);
    // Re-derive the corridor margin independently of the generator.
    const A = byId.get(e.a), B = byId.get(e.b);
    if (!A || !B) continue;
    for (const w of b.worlds) {
      if (w.id === e.a || w.id === e.b) continue;
      const d = segmentPointDistance(e.corridorStart, e.corridorEnd, w.center, tmp);
      if (d < layoutClearanceRadius(w.radius) + e.corridorRadius - 1e-6) issues.push(`corridor ${e.id} passes ${d.toFixed(1)} m from ${w.id}`);
    }
  }
  // Extent: the whole belt within ~600 m.
  let extent = 0;
  for (const p of b.worlds) for (const q of b.worlds) extent = Math.max(extent, length(sub(tmp, p.center, q.center)) + p.radius + q.radius);
  if (extent > BELT.maxExtent + 1e-6) issues.push(`belt extent ${extent.toFixed(0)} m > ${BELT.maxExtent} m`);
  // Not a line: some world well off the line through the farthest pair; and vertical depth.
  let fa = b.worlds[0]!, fb = b.worlds[1]!, far = -1;
  for (const p of b.worlds) for (const q of b.worlds) {
    const d = length(sub(tmp, p.center, q.center));
    if (d > far) {
      far = d;
      fa = p;
      fb = q;
    }
  }
  let off = 0;
  for (const w of b.worlds) off = Math.max(off, segmentPointDistance(fa.center, fb.center, w.center, tmp));
  if (off < 70) issues.push(`belt is nearly a line (max off-axis ${off.toFixed(0)} m)`);
  const ys = b.worlds.map((w) => w.center.y);
  if (Math.max(...ys) - Math.min(...ys) < 25) issues.push('belt has no vertical depth');
  // Links: launch directions point at the neighbour and indices match neighbours.
  for (const w of b.worlds) {
    w.links.forEach((l, i) => {
      const o = byId.get(l.to);
      if (!o || l.index !== i || w.neighbors[i] !== l.to) {
        issues.push(`${w.id} link ${i} malformed`);
        return;
      }
      const d = sub(v3(), o.center, w.center);
      if (dot(d, l.launchDir) / length(d) < 0.999) issues.push(`${w.id}→${l.to} launch direction does not face the destination`);
      if (!o.neighbors.includes(w.id)) issues.push(`${w.id}→${l.to} not bidirectional`);
    });
  }
  const s = byId.get('S');
  if (!s?.arrivalDir || !s.viewDir) issues.push('start world has no arrival/view direction');
  const framedCount = b.spawnView.visible.filter(framed).length;
  if (framedCount < 2) issues.push(`first view frames ${framedCount} worlds (need ≥ 2)`);
  return issues;
}

/** Real outer extent of a generated world: terrain shell or the top of its tallest prop. */
export function worldExtent(p: PlanetSurvey): number {
  let r = p.sampler.maxRadius;
  for (const prop of p.layout.props) {
    const def = p.catalog.get(prop.model);
    if (!def) continue;
    r = Math.max(r, length(prop.position) + def.height * prop.scale);
  }
  return r;
}

/**
 * Post-generation validation with the real worlds (spec §5.2 step 8, §5.3). `planets` maps
 * world id → generated data (all seven required). Reachability (each planet's own nav-based
 * validation) is checked when present; surveys without nav skip only that part.
 */
export function validateBeltWorlds(b: BeltLayout, planets: ReadonlyMap<WorldId, PlanetSurvey>): string[] {
  const issues: string[] = [];
  const tmp = v3();
  const ext = new Map<WorldId, number>();
  for (const w of b.worlds) {
    const p = planets.get(w.id);
    if (!p) {
      issues.push(`${w.id} not generated`);
      continue;
    }
    ext.set(w.id, worldExtent(p));
    if (p.validation && !p.validation.ok) issues.push(`${w.id}: ${p.validation.issues.join('; ')}`);
    const c = p.spec.center;
    if (Math.hypot(c.x - w.center.x, c.y - w.center.y, c.z - w.center.z) > 1e-6) issues.push(`${w.id} generated at the wrong centre`);
    // §5.3 budgets.
    const budget = CONTENT_BUDGETS[w.role];
    const deps = p.layout.props.filter((q) => q.category === 'deposit');
    const tiers = [deps.filter((d) => d.tier === 'standard').length, deps.filter((d) => d.tier === 'rich').length, deps.filter((d) => d.tier === 'rare').length];
    if (tiers.join('/') !== budget.deposits.join('/')) issues.push(`${w.id} deposits ${tiers.join('/')} ≠ ${budget.deposits.join('/')}`);
    const clusters = new Set(p.layout.props.filter((q) => q.category === 'cluster').map((q) => q.clusterId)).size;
    if (clusters < budget.solidClusters) issues.push(`${w.id} has ${clusters} landmark clusters < ${budget.solidClusters}`);
    const decor = p.layout.props.filter((q) => q.category === 'decor').length;
    if (decor < budget.decorative[0] || decor > budget.decorative[1]) issues.push(`${w.id} decor ${decor} outside ${budget.decorative.join('–')}`);
    const count = (k: string): number => p.layout.anchors.filter((a) => a.kind === k).length;
    const pods = count('sporePod');
    if (pods < budget.sporePods[0] || pods > budget.sporePods[1]) issues.push(`${w.id} spore pods ${pods}`);
    if (count('ambientSpawn') !== budget.ambientAnchors) issues.push(`${w.id} ambient anchors ${count('ambientSpawn')} ≠ ${budget.ambientAnchors}`);
    if (count('veinNode') !== budget.veinNodes) issues.push(`${w.id} vein nodes ${count('veinNode')} ≠ ${budget.veinNodes}`);
    if (count('heartTendril') !== budget.heartTendrils) issues.push(`${w.id} heart tendrils ${count('heartTendril')} ≠ ${budget.heartTendrils}`);
    // Role sites.
    const kinds = new Set(p.layout.reserved.map((r) => r.kind));
    if (!kinds.has('arrival')) issues.push(`${w.id} has no safe arrival circle`);
    if ((w.role === 'start' || w.role === 'resource' || w.role === 'extraction') && !kinds.has('terminal')) issues.push(`${w.id} has no terminal site`);
    if (w.role === 'heart' && !kinds.has('heart')) issues.push(`${w.id} has no heart arena`);
    if (w.role === 'extraction' && !kinds.has('beacon')) issues.push(`${w.id} has no beacon site`);
    // A launch pad + landing circle per link, near the ideal direction, flat-ish and clear.
    const hits: number[] = [];
    for (const l of w.links) {
      for (const kind of ['pad', 'landing'] as const) {
        const rc = p.layout.reserved.find((r) => r.id === `${kind}-${l.index}`);
        if (!rc) {
          issues.push(`${w.id} missing ${kind} for link to ${l.to}`);
          continue;
        }
        const off = angleBetween(rc.dir, l.launchDir) * w.radius;
        if (off > 26) issues.push(`${w.id} ${kind}-${l.index} is ${off.toFixed(1)} m from the ideal direction toward ${l.to}`);
        if (p.sampler.slopeDeg(rc.dir, tmp) > 20) issues.push(`${w.id} ${kind}-${l.index} too steep`);
        const r = p.sampler.surfaceRadius(rc.dir);
        set(tmp, c.x + rc.dir.x * (r + 1), c.y + rc.dir.y * (r + 1), c.z + rc.dir.z * (r + 1));
        if (p.collision.overlapSphere(tmp, Math.min(rc.radius, 2.5), CollisionLayer.PROP | CollisionLayer.DEPOSIT, hits) > 0) issues.push(`${w.id} ${kind}-${l.index} obstructed`);
      }
    }
  }
  // Real-extent clearance and corridors.
  for (let i = 0; i < b.worlds.length; i++) for (let j = i + 1; j < b.worlds.length; j++) {
    const p = b.worlds[i]!, q = b.worlds[j]!;
    const ep = ext.get(p.id), eq = ext.get(q.id);
    if (ep === undefined || eq === undefined) continue;
    const gap = length(sub(tmp, p.center, q.center)) - ep - eq;
    if (gap < BELT.minSurfaceClearance) issues.push(`${p.id}/${q.id} real surface clearance ${gap.toFixed(1)} m`);
  }
  for (const e of b.edges) {
    for (const w of b.worlds) {
      if (w.id === e.a || w.id === e.b) continue;
      const ew = ext.get(w.id);
      if (ew === undefined) continue;
      const d = segmentPointDistance(e.corridorStart, e.corridorEnd, w.center, tmp);
      if (d < ew + e.corridorRadius) issues.push(`corridor ${e.id} within ${(d - ew).toFixed(1)} m of ${w.id}'s real surface`);
    }
  }
  return issues;
}
