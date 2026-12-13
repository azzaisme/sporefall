/**
 * BeltGenerator (spec §5.1, §5.2 steps 1–2, §14.5) — the seeded seven-world belt: route graph,
 * radii, world centres, validated transfer corridors, per-edge launch directions and the start
 * world's spawn view. Pure and deterministic (mulberry32 via named derived seeds); no GPU.
 *
 * Pipeline per attempt (bounded by `BELT.layoutAttempts`):
 *  1. random route graph within the design constraints (S → two resource worlds → hearts spread
 *     across both branches → extraction within two jumps of every heart; ≥ 1 cycle; degree ≤ 4),
 *  2. radii per role, target edge lengths 100–150 m (≥ the clearance minimum of the pair),
 *  3. a curved-band initial embedding with vertical depth, relaxed by position-based constraints
 *     (edge lengths, non-edge clearance, corridor clearance, extent),
 *  4. validation (`BeltValidator.validateBeltLayout`) + a spawn view on Safehaven with ≥ 2 worlds
 *     above the horizon.
 * If no attempt validates, the deterministic known-good fallback (graph from spec §5.1 with
 * authored centres) is returned — validated by the same checks in `belt.test.ts`.
 *
 * Planet-local directions equal world directions (planets are never rotated), so a launch pad's
 * ideal direction on world A for the edge A→B is simply `normalize(B.center − A.center)`.
 */
import { BELT, FALLBACK_EDGES, WORLD_IDS, WORLD_TEMPLATES, type WorldId, type WorldRoleId } from '../config/world';
import { deriveSeed, Rng } from '../math/seededRandom';
import { fibonacciDirection } from '../math/sphere';
import { clone, cross, dot, length, normalize, set, sub, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { graphIssues, segmentPointDistance, validateBeltLayout } from './BeltValidator';

export interface BeltLink {
  readonly to: WorldId;
  readonly edgeId: string;
  /**
   * Index of this link on THIS world: its launch pad is reserved circle `pad-<index>` and the
   * landing circle for arrivals from `to` is `landing-<index>` (see `Placement.placeReserved`).
   */
  readonly index: number;
  /** Unit direction from this world's centre toward the neighbour's centre (ideal pad direction). */
  readonly launchDir: V3;
}

export interface BeltWorldDef {
  readonly id: WorldId;
  /** Biome/template key (equals the id). */
  readonly key: WorldId;
  readonly role: WorldRoleId;
  readonly name: string;
  readonly radius: number;
  /** Planet seed (`deriveSeed(runSeed, 'world.<id>')`). */
  readonly seed: number;
  readonly center: V3;
  /** Neighbour ids in link-index order. */
  readonly neighbors: readonly WorldId[];
  readonly links: readonly BeltLink[];
  /** Conservative clearance radius used before generation (R + ridge max + prop allowance). */
  readonly clearanceRadius: number;
  /** Start world only: arrival (spawn) direction and the spawn view's tangent forward. */
  readonly arrivalDir?: V3;
  readonly viewDir?: V3;
}

export interface BeltEdge {
  readonly id: string;
  readonly a: WorldId;
  readonly b: WorldId;
  /** Centre-to-centre distance. */
  readonly length: number;
  /** Straight corridor from A's surface toward B's surface along the centre line (world space). */
  readonly corridorStart: V3;
  readonly corridorEnd: V3;
  readonly corridorRadius: number;
  /** Smallest margin between the corridor capsule and any other world's clearance sphere (m). */
  readonly corridorMargin: number;
  /** Surface-to-surface gap after the terrain/prop allowance (m); ≥ 40 required. */
  readonly surfaceClearance: number;
}

export interface VisibleWorld {
  readonly id: WorldId;
  readonly elevationDeg: number;
  readonly azimuthDeg: number;
  readonly distance: number;
  readonly angularRadiusDeg: number;
}

export interface SpawnView {
  /** Unit radial up at the Safehaven arrival point (= planet-local arrival direction). */
  readonly up: V3;
  /** Unit tangent forward of the first view. */
  readonly forward: V3;
  /** Worlds framed above the horizon in the first view (elevation 5°–27°, |azimuth| ≤ 44°). */
  readonly visible: readonly VisibleWorld[];
}

export interface BeltLayout {
  readonly version: number;
  readonly seed: number;
  readonly worlds: readonly BeltWorldDef[];
  readonly edges: readonly BeltEdge[];
  /** Layout attempts consumed (fallback counts as one more). */
  readonly attempts: number;
  readonly usedFallback: boolean;
  readonly spawnView: SpawnView;
}

export type EdgeList = readonly (readonly [WorldId, WorldId])[];

const TEMPLATE = new Map(WORLD_TEMPLATES.map((t) => [t.key as WorldId, t]));
const ORDER = new Map<WorldId, number>(WORLD_IDS.map((id, i) => [id, i]));
const HEARTS: readonly WorldId[] = ['A', 'B', 'D'];

export function roleOf(id: WorldId): WorldRoleId {
  return (TEMPLATE.get(id) as (typeof WORLD_TEMPLATES)[number]).role;
}

export function edgeId(a: WorldId, b: WorldId): string {
  return (ORDER.get(a) as number) < (ORDER.get(b) as number) ? `${a}-${b}` : `${b}-${a}`;
}

/** Canonical edge order: (a, b) with a before b in WORLD_IDS, sorted. */
export function canonicalEdges(edges: EdgeList): [WorldId, WorldId][] {
  const out = new Map<string, [WorldId, WorldId]>();
  for (const [a, b] of edges) {
    if (a === b) continue;
    const [x, y] = (ORDER.get(a) as number) < (ORDER.get(b) as number) ? [a, b] : [b, a];
    out.set(`${x}-${y}`, [x, y]);
  }
  return [...out.values()].sort((p, q) => (ORDER.get(p[0]) as number) - (ORDER.get(q[0]) as number) || (ORDER.get(p[1]) as number) - (ORDER.get(q[1]) as number));
}

/** Clearance radius used for layout: nominal radius + ridge max + large-prop allowance. */
export function layoutClearanceRadius(radius: number): number {
  return radius + BELT.ridgeMax + BELT.propAllowance;
}

/** Minimum centre distance for two worlds so their surfaces keep ≥ 40 m clearance. */
export function minCentreDistance(ra: number, rb: number): number {
  return layoutClearanceRadius(ra) + layoutClearanceRadius(rb) + BELT.minSurfaceClearance;
}

// ------------------------------------------------------------------ graph

function degreeMap(edges: EdgeList): Map<WorldId, number> {
  const d = new Map<WorldId, number>(WORLD_IDS.map((id) => [id, 0]));
  for (const [a, b] of edges) {
    d.set(a, (d.get(a) as number) + 1);
    d.set(b, (d.get(b) as number) + 1);
  }
  return d;
}

function hops(edges: EdgeList, from: WorldId): Map<WorldId, number> {
  const adj = new Map<WorldId, WorldId[]>(WORLD_IDS.map((id) => [id, []]));
  for (const [a, b] of edges) {
    (adj.get(a) as WorldId[]).push(b);
    (adj.get(b) as WorldId[]).push(a);
  }
  const dist = new Map<WorldId, number>([[from, 0]]);
  const queue: WorldId[] = [from];
  while (queue.length) {
    const n = queue.shift() as WorldId;
    for (const m of adj.get(n) as WorldId[]) {
      if (dist.has(m)) continue;
      dist.set(m, (dist.get(n) as number) + 1);
      queue.push(m);
    }
  }
  return dist;
}

/** One random route graph within the design constraints (may still fail `graphIssues`). */
export function randomGraph(rng: Rng): [WorldId, WorldId][] {
  const edges: [WorldId, WorldId][] = [['S', 'G'], ['S', 'C']];
  const hearts = rng.shuffle(HEARTS.slice());
  const [h0, h1, h2] = hearts as [WorldId, WorldId, WorldId];
  // Hearts spread across both branches; the third hangs off one or both resource worlds.
  edges.push(['G', h0], ['C', h1]);
  const third = rng.next();
  if (third < 0.4) edges.push(['G', h2]);
  else if (third < 0.8) edges.push(['C', h2]);
  else edges.push(['G', h2], ['C', h2]);
  // Heart cross-links make cycles and short paths between hearts.
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (rng.chance(0.38)) edges.push([hearts[i] as WorldId, hearts[j] as WorldId]);
  if (rng.chance(0.22)) edges.push(['G', 'C']);
  // Extraction: one or two hearts, then repair any heart further than two jumps.
  const xLinks = rng.shuffle(hearts.slice()).slice(0, rng.chance(0.55) ? 2 : 1);
  for (const h of xLinks) edges.push([h, 'X']);
  for (let guard = 0; guard < 4; guard++) {
    const dx = hops(edges, 'X');
    const far = hearts.find((h) => (dx.get(h) ?? 99) > 2);
    if (!far) break;
    const deg = degreeMap(edges);
    if ((deg.get('X') as number) < 3) edges.push([far, 'X']);
    else edges.push([far, xLinks[0] as WorldId]);
  }
  // Occasionally the extraction world is also reachable from a resource world (terminal visit).
  if (rng.chance(0.18)) edges.push([rng.chance(0.5) ? 'G' : 'C', 'X']);
  return canonicalEdges(edges);
}

// ------------------------------------------------------------------ embedding

export interface Body {
  id: WorldId;
  radius: number;
  p: V3;
}

function radiusFor(id: WorldId, rng: Rng): number {
  const [lo, hi] = (TEMPLATE.get(id) as (typeof WORLD_TEMPLATES)[number]).radius;
  return Math.round(rng.range(lo, hi) * 2) / 2;
}

const tmpA = v3();
const tmpB = v3();

/** Position-based relaxation toward the edge targets and clearance constraints. */
export function relax(bodies: Body[], edges: EdgeList, targets: readonly number[], iterations: number): void {
  const byId = new Map(bodies.map((b) => [b.id, b]));
  const adjacent = new Set(edges.map(([a, b]) => `${a}-${b}`).concat(edges.map(([a, b]) => `${b}-${a}`)));
  const nonEdgeMin = (a: Body, b: Body): number => Math.max(minCentreDistance(a.radius, b.radius) + 6, 128);
  const half = BELT.maxExtent / 2;
  for (let it = 0; it < iterations; it++) {
    const k = it < iterations * 0.6 ? 0.5 : 0.35;
    // Edges toward their target lengths.
    edges.forEach(([ia, ib], e) => {
      const a = byId.get(ia) as Body, b = byId.get(ib) as Body;
      sub(tmpA, b.p, a.p);
      const d = Math.max(1e-6, length(tmpA));
      const corr = ((d - (targets[e] as number)) / d) * 0.5 * k;
      a.p.x += tmpA.x * corr; a.p.y += tmpA.y * corr; a.p.z += tmpA.z * corr;
      b.p.x -= tmpA.x * corr; b.p.y -= tmpA.y * corr; b.p.z -= tmpA.z * corr;
    });
    // Non-adjacent pairs stay well apart (clear silhouettes, no accidental "neighbours").
    for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i] as Body, b = bodies[j] as Body;
      const adj = adjacent.has(`${a.id}-${b.id}`);
      const min = adj ? minCentreDistance(a.radius, b.radius) + 4 : nonEdgeMin(a, b);
      sub(tmpA, b.p, a.p);
      const d = Math.max(1e-6, length(tmpA));
      if (d >= min) continue;
      const corr = ((d - min) / d) * 0.5;
      a.p.x += tmpA.x * corr; a.p.y += tmpA.y * corr; a.p.z += tmpA.z * corr;
      b.p.x -= tmpA.x * corr; b.p.y -= tmpA.y * corr; b.p.z -= tmpA.z * corr;
    }
    // Corridors keep other worlds out of the straight transfer path.
    for (const [ia, ib] of edges) {
      const a = byId.get(ia) as Body, b = byId.get(ib) as Body;
      for (const w of bodies) {
        if (w === a || w === b) continue;
        const need = layoutClearanceRadius(w.radius) + BELT.corridorRadius + 6;
        const t = segmentPointDistance(a.p, b.p, w.p, tmpB);
        if (t >= need) continue;
        // tmpB = closest point on the segment; push the world away from it, the edge the other way.
        sub(tmpA, w.p, tmpB);
        let l = length(tmpA);
        if (l < 1e-6) {
          set(tmpA, 0, 1, 0);
          l = 1;
        }
        const push = (need - t) / l;
        w.p.x += tmpA.x * push * 0.5; w.p.y += tmpA.y * push * 0.5; w.p.z += tmpA.z * push * 0.5;
        for (const q of [a, b]) {
          q.p.x -= tmpA.x * push * 0.25; q.p.y -= tmpA.y * push * 0.25; q.p.z -= tmpA.z * push * 0.25;
        }
      }
    }
    // Keep the band reasonably flat (a belt with depth, not a ball) and centred.
    let cx = 0, cy = 0, cz = 0;
    for (const b of bodies) {
      if (Math.abs(b.p.y) > 55) b.p.y *= 0.985;
      cx += b.p.x; cy += b.p.y; cz += b.p.z;
    }
    cx /= bodies.length; cy /= bodies.length; cz /= bodies.length;
    for (const b of bodies) {
      b.p.x -= cx; b.p.y -= cy; b.p.z -= cz;
      const r = Math.hypot(b.p.x, b.p.y, b.p.z) + b.radius;
      if (r > half) {
        const s = (half - b.radius) / (r - b.radius);
        b.p.x *= s; b.p.y *= s; b.p.z *= s;
      }
    }
  }
}

/** Curved-band initial positions by graph depth from S, with seeded jitter and vertical depth. */
function initialPositions(edges: EdgeList, radii: Map<WorldId, number>, rng: Rng): Body[] {
  const depth = hops(edges, 'S');
  const layers = new Map<number, WorldId[]>();
  for (const id of WORLD_IDS) {
    const d = depth.get(id) ?? 3;
    let l = layers.get(d);
    if (!l) layers.set(d, (l = []));
    l.push(id);
  }
  const arcR = rng.range(210, 260);
  const bend = rng.range(0.42, 0.6);
  const tilt = rng.range(-0.25, 0.25);
  const bodies: Body[] = [];
  for (const [d, ids] of layers) {
    rng.shuffle(ids);
    ids.forEach((id, i) => {
      const spread = (i - (ids.length - 1) / 2) * rng.range(95, 125);
      const theta = (d - 1.5) * bend;
      // Along the arc (x/z) with the layer spread pushed radially in/out of the band.
      const rr = arcR + spread;
      const x = Math.sin(theta) * rr + rng.range(-20, 20);
      const z = Math.cos(theta) * rr - arcR + rng.range(-20, 20);
      const y = Math.sin(theta * 2 + tilt) * 25 + rng.range(-40, 40);
      bodies.push({ id, radius: radii.get(id) as number, p: v3(x, y, z) });
    });
  }
  bodies.sort((a, b) => (ORDER.get(a.id) as number) - (ORDER.get(b.id) as number));
  return bodies;
}

// ------------------------------------------------------------------ spawn view

const DEG = Math.PI / 180;
/** First-view framing limits (vertical FOV 65°, spawn pitch ≈ −6.9° since chunk 16c, 16:9). */
export const SPAWN_VIEW = { minElevationDeg: 5, maxTopDeg: 24, maxAzimuthDeg: 40, eyeHeight: 1.65 } as const;

/** Elevation/azimuth of every other world from an eye on S with radial `up` and tangent `forward`. */
export function viewOf(bodies: readonly { id: WorldId; radius: number; p: ReadonlyV3 }[], s: { radius: number; p: ReadonlyV3 }, up: ReadonlyV3, forward: ReadonlyV3): VisibleWorld[] {
  const eye = v3(s.p.x + up.x * (s.radius + SPAWN_VIEW.eyeHeight), s.p.y + up.y * (s.radius + SPAWN_VIEW.eyeHeight), s.p.z + up.z * (s.radius + SPAWN_VIEW.eyeHeight));
  const right = normalize(v3(), cross(v3(), forward, up));
  const out: VisibleWorld[] = [];
  for (const b of bodies) {
    if (b.id === 'S') continue;
    const d = sub(v3(), b.p, eye);
    const dist = length(d);
    normalize(d, d);
    const el = Math.asin(Math.max(-1, Math.min(1, dot(d, up))));
    const az = Math.atan2(dot(d, right), dot(d, forward));
    out.push({ id: b.id, elevationDeg: el / DEG, azimuthDeg: az / DEG, distance: dist, angularRadiusDeg: Math.asin(Math.min(1, (b.radius + 1) / dist)) / DEG });
  }
  return out;
}

export function framed(w: VisibleWorld): boolean {
  return w.elevationDeg - w.angularRadiusDeg >= SPAWN_VIEW.minElevationDeg && w.elevationDeg + w.angularRadiusDeg <= SPAWN_VIEW.maxTopDeg && Math.abs(w.azimuthDeg) + w.angularRadiusDeg * 0.5 <= SPAWN_VIEW.maxAzimuthDeg;
}

/**
 * Choose the Safehaven arrival direction + spawn facing that frames 2–3 worlds above the horizon
 * at different depths without one disc hiding another (spec §12.1). Deterministic search.
 */
export function chooseSpawnView(bodies: readonly Body[], edges: EdgeList): { view: SpawnView; score: number } {
  const s = bodies.find((b) => b.id === 'S') as Body;
  // Launch pads toward S's neighbours sit near those directions and must stay ≥ 12 m (+ pad and
  // landing circles) from the arrival circle, so the arrival never lies under a neighbour.
  const padDirs = edges.filter(([a, b]) => a === 'S' || b === 'S').map(([a, b]) => {
    const o = bodies.find((x) => x.id === (a === 'S' ? b : a)) as Body;
    return normalize(v3(), sub(v3(), o.p, s.p));
  });
  const minPadAngle = 19 / s.radius;
  const up = v3();
  const fwd = v3();
  const best = { score: -Infinity, up: v3(0, 1, 0), forward: v3(0, 0, -1), visible: [] as VisibleWorld[] };
  const N = 320;
  const towards = v3();
  for (let i = 0; i < N; i++) {
    fibonacciDirection(i, N, up);
    if (padDirs.some((d) => Math.acos(Math.max(-1, Math.min(1, dot(d, up)))) < minPadAngle)) continue;
    // Candidate forwards: toward each other world (projected onto the tangent plane).
    for (const target of bodies) {
      if (target.id === 'S') continue;
      sub(towards, target.p, s.p);
      const k = dot(towards, up);
      set(fwd, towards.x - up.x * k, towards.y - up.y * k, towards.z - up.z * k);
      if (length(fwd) < 1e-3) continue;
      normalize(fwd, fwd);
      for (const yawOff of [-14, 0, 14]) {
        const c = Math.cos(yawOff * DEG), sn = Math.sin(yawOff * DEG);
        const right = cross(v3(), fwd, up);
        const f = normalize(v3(), set(v3(), fwd.x * c + right.x * sn, fwd.y * c + right.y * sn, fwd.z * c + right.z * sn));
        const all = viewOf(bodies, s, up, f);
        const vis = all.filter(framed).sort((a, b) => a.distance - b.distance);
        if (vis.length < 2) continue;
        // Worlds cut by the frame edges clutter the first view.
        const clipped = all.filter((w) => !framed(w) && w.elevationDeg + w.angularRadiusDeg > -5 && w.elevationDeg - w.angularRadiusDeg < 33 && Math.abs(w.azimuthDeg) - w.angularRadiusDeg < 52).length;
        // Discs must not hide each other.
        let overlap = 0;
        for (let a = 0; a < vis.length; a++) for (let b = a + 1; b < vis.length; b++) {
          const va = vis[a] as VisibleWorld, vb = vis[b] as VisibleWorld;
          const sep = Math.hypot(va.elevationDeg - vb.elevationDeg, (va.azimuthDeg - vb.azimuthDeg) * Math.cos(((va.elevationDeg + vb.elevationDeg) / 2) * DEG));
          if (sep < (va.angularRadiusDeg + vb.angularRadiusDeg) * 0.9) overlap++;
        }
        const n = Math.min(3, vis.length);
        const near = (vis[0] as VisibleWorld).distance;
        const far = (vis[vis.length - 1] as VisibleWorld).distance;
        const depth = Math.min(1.2, far / near - 1);
        const centred = vis.reduce((m, w) => m + Math.abs(w.azimuthDeg), 0) / vis.length;
        const score = n * 100 + depth * 40 - overlap * 120 - clipped * 45 - centred * 0.4 + (vis.length > 3 ? -10 : 0);
        if (score > best.score + 1e-9) {
          best.score = score;
          set(best.up, up.x, up.y, up.z);
          set(best.forward, f.x, f.y, f.z);
          best.visible = vis;
        }
      }
    }
  }
  return { view: { up: best.up, forward: best.forward, visible: best.visible }, score: best.score };
}

// ------------------------------------------------------------------ assembly

function assemble(seed: number, bodies: readonly Body[], edges: EdgeList, view: SpawnView, attempts: number, usedFallback: boolean): BeltLayout {
  const byId = new Map(bodies.map((b) => [b.id, b]));
  const edgeOut: BeltEdge[] = edges.map(([a, b]) => {
    const A = byId.get(a) as Body, B = byId.get(b) as Body;
    const dir = normalize(v3(), sub(v3(), B.p, A.p));
    const len = Math.hypot(B.p.x - A.p.x, B.p.y - A.p.y, B.p.z - A.p.z);
    const start = v3(A.p.x + dir.x * (A.radius + 2), A.p.y + dir.y * (A.radius + 2), A.p.z + dir.z * (A.radius + 2));
    const end = v3(B.p.x - dir.x * (B.radius + 2), B.p.y - dir.y * (B.radius + 2), B.p.z - dir.z * (B.radius + 2));
    let margin = Infinity;
    for (const w of bodies) {
      if (w === A || w === B) continue;
      margin = Math.min(margin, segmentPointDistance(start, end, w.p, v3()) - layoutClearanceRadius(w.radius) - BELT.corridorRadius);
    }
    return {
      id: `${a}-${b}`,
      a,
      b,
      length: len,
      corridorStart: start,
      corridorEnd: end,
      corridorRadius: BELT.corridorRadius,
      corridorMargin: margin,
      surfaceClearance: len - layoutClearanceRadius(A.radius) - layoutClearanceRadius(B.radius),
    };
  });
  const worlds: BeltWorldDef[] = WORLD_IDS.map((id) => {
    const t = TEMPLATE.get(id) as (typeof WORLD_TEMPLATES)[number];
    const self = byId.get(id) as Body;
    const neighbors = edges.filter(([a, b]) => a === id || b === id).map(([a, b]) => (a === id ? b : a)).sort((p, q) => (ORDER.get(p) as number) - (ORDER.get(q) as number));
    const links: BeltLink[] = neighbors.map((to, index) => {
      const o = byId.get(to) as Body;
      return { to, edgeId: edgeId(id, to), index, launchDir: normalize(v3(), sub(v3(), o.p, self.p)) };
    });
    return {
      id,
      key: id,
      role: t.role,
      name: t.name,
      radius: self.radius,
      seed: deriveSeed(seed, `world.${id}`),
      center: clone(self.p),
      neighbors,
      links,
      clearanceRadius: layoutClearanceRadius(self.radius),
      ...(id === 'S' ? { arrivalDir: clone(view.up), viewDir: clone(view.forward) } : {}),
    };
  });
  return { version: BELT.generatorVersion, seed, worlds, edges: edgeOut, attempts, usedFallback, spawnView: view };
}

/**
 * Known-good fallback (spec §5.1 example graph) with authored centres: two branches from S, a
 * cycle G–A–B–G / C–B–D…, hearts across branches, extraction two jumps from A and one from B/D.
 */
export const FALLBACK_LAYOUT: { readonly radii: Readonly<Record<WorldId, number>>; readonly centres: Readonly<Record<WorldId, readonly [number, number, number]>> } = {
  radii: { S: 18, G: 21, C: 21, A: 23.5, B: 23.5, D: 23.5, X: 19.5 },
  centres: {
    S: [3, -9, 122],
    G: [-89, 21, 65],
    C: [68, 6, 32],
    A: [-140, -7, -31],
    B: [-27, 9, -27],
    D: [140, -14, -51],
    X: [46, -5, -111],
  },
};

function fallbackBodies(): Body[] {
  return WORLD_IDS.map((id) => {
    const c = FALLBACK_LAYOUT.centres[id];
    return { id, radius: FALLBACK_LAYOUT.radii[id], p: v3(c[0], c[1], c[2]) };
  });
}

/** Generate the belt for a run seed. Deterministic; bounded attempts; never loops forever. */
export function generateBelt(runSeed: number, opts: { readonly maxAttempts?: number } = {}): BeltLayout {
  const seed = runSeed >>> 0;
  const maxAttempts = Math.max(0, Math.min(BELT.layoutAttempts, opts.maxAttempts ?? BELT.layoutAttempts));
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const rng = new Rng(deriveSeed(seed, `belt.v${BELT.generatorVersion}.attempt.${attempt}`));
    const edges = randomGraph(rng.derive('graph'));
    if (graphIssues(edges).length > 0) continue;
    const rr = rng.derive('radii');
    const radii = new Map<WorldId, number>(WORLD_IDS.map((id) => [id, radiusFor(id, rr)]));
    const tr = rng.derive('targets');
    const targets = edges.map(([a, b]) => {
      const lo = Math.max(100, minCentreDistance(radii.get(a) as number, radii.get(b) as number) + 5);
      return Math.min(150, lo + tr.range(0, 32));
    });
    const bodies = initialPositions(edges, radii, rng.derive('embed'));
    relax(bodies, edges, targets, 320);
    const { view } = chooseSpawnView(bodies, edges);
    const layout = assemble(seed, bodies, edges, view, attempt + 1, false);
    if (validateBeltLayout(layout).length === 0) return layout;
  }
  const bodies = fallbackBodies();
  const edges = canonicalEdges(FALLBACK_EDGES as EdgeList);
  const { view } = chooseSpawnView(bodies, edges);
  return assemble(seed, bodies, edges, view, maxAttempts + 1, true);
}

/** Generate the fallback layout directly (tests / debug). */
export function fallbackBelt(runSeed: number): BeltLayout {
  const bodies = fallbackBodies();
  const edges = canonicalEdges(FALLBACK_EDGES as EdgeList);
  const { view } = chooseSpawnView(bodies, edges);
  return assemble(runSeed >>> 0, bodies, edges, view, BELT.layoutAttempts + 1, true);
}

/** Human-readable seed summary for debug overlays and logs (spec §5.2 step 8). */
export function beltSummary(b: BeltLayout): string {
  const w = b.worlds.map((x) => `${x.id}:${x.name} r${x.radius} (${x.center.x.toFixed(0)},${x.center.y.toFixed(0)},${x.center.z.toFixed(0)}) →${x.neighbors.join('')}`);
  const e = b.edges.map((x) => `${x.id} ${x.length.toFixed(0)}m`);
  const v = b.spawnView.visible.map((x) => `${x.id}@${x.elevationDeg.toFixed(0)}°/${x.azimuthDeg.toFixed(0)}° ${x.distance.toFixed(0)}m`);
  return `belt v${b.version} seed ${b.seed} attempts ${b.attempts}${b.usedFallback ? ' (fallback)' : ''}\n  ${w.join('\n  ')}\n  edges ${e.join(', ')}\n  first view ${v.join(', ')}`;
}

export { HEARTS };
