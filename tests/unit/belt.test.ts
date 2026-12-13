/**
 * Belt generation (spec §5.1–5.3, §12.3–12.4, §16.1 U01/U02):
 *  - U01: same seed/version reproduces centres, roles, radii, graph, link/pad data, anchors and
 *    deposits; different seeds vary layout and routes.
 *  - U02: ≥ 120 seeds — graph constraints (connected, 3 hearts, 1 extraction, two branches, a
 *    cycle, hearts across branches, extraction ≤ 2 jumps from every heart), geometry (edge
 *    lengths, ≥ 40 m clearance, corridors clear, extent, depth, first view), and per world the
 *    REAL generated layout: landing/launch circles safe and near their destination direction,
 *    §5.3 budgets, role sites, real-extent clearance and corridors; bounded retries; fallback.
 *  - full generation (nav-validated reachability) of whole belts, determinism of the worlds,
 *    biome identity, heart rings, network strands, distant-view budgets, generation time.
 */
import { describe, expect, it } from 'vitest';
import { buildNetworkGeometry } from '../../src/art/NetworkGeometry';
import { BELT, CONTENT_BUDGETS, FIRST_RUN_SEED_LABEL, WORLD_IDS, type WorldId } from '../../src/config/world';
import { parseSeedInput } from '../../src/math/seededRandom';
import { angleBetween } from '../../src/math/sphere';
import { dot } from '../../src/math/vec3';
import { BeltBuilder, worldSpec } from '../../src/world/BeltBuilder';
import { beltSummary, canonicalEdges, fallbackBelt, framed, generateBelt, randomGraph, roleOf, type BeltLayout } from '../../src/world/BeltGenerator';
import { graphIssues, validateBeltLayout, validateBeltWorlds, worldExtent } from '../../src/world/BeltValidator';
import { distantLodFrequency, mergeLandmarks } from '../../src/world/LandmarkMerge';
import { surveyPlanet, type PlanetData, type PlanetSurvey } from '../../src/world/Planet';
import { Rng } from '../../src/math/seededRandom';

const SWEEP = Number(process.env.BELT_SWEEP ?? 120);
const seedOf = (i: number): number => (Math.imul(i + 1, 2654435761) ^ 0x5bd1e995) >>> 0;
const FIRST_SEED = (parseSeedInput(FIRST_RUN_SEED_LABEL) as { seed: number }).seed;

function surveys(b: BeltLayout): Map<WorldId, PlanetSurvey> {
  return new Map(b.worlds.map((w) => [w.id, surveyPlanet(worldSpec(w))]));
}

function worldSummary(p: PlanetSurvey): string {
  return JSON.stringify({
    reserved: p.layout.reserved.map((r) => [r.id, r.dir.x.toFixed(6), r.dir.y.toFixed(6), r.dir.z.toFixed(6)]),
    deposits: p.layout.props.filter((q) => q.category === 'deposit').map((q) => [q.id, q.model, q.position.x.toFixed(5), q.position.y.toFixed(5), q.position.z.toFixed(5)]),
    props: p.layout.props.length,
    anchors: p.layout.anchors.map((a) => [a.id, a.position.x.toFixed(5), a.position.y.toFixed(5), a.position.z.toFixed(5)]),
    spawn: [p.layout.spawn.position.x.toFixed(5), p.layout.spawn.forward.y.toFixed(5)],
  });
}

let fullBelt: { belt: BeltLayout; builder: BeltBuilder; ms: number } | null = null;
/** One fully generated belt (curated first-run seed), shared by several tests. */
function curatedBelt(): { belt: BeltLayout; builder: BeltBuilder; ms: number } {
  if (!fullBelt) {
    const t0 = performance.now();
    const belt = generateBelt(FIRST_SEED);
    const builder = new BeltBuilder(belt);
    builder.finish();
    fullBelt = { belt, builder, ms: performance.now() - t0 };
  }
  return fullBelt;
}

describe('BeltGenerator — U01 reproducibility', () => {
  it('same seed/version reproduces centres, roles, radii, graph and link data; seeds vary', () => {
    const a = generateBelt(4242);
    const b = generateBelt(4242);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(a.version).toBe(BELT.generatorVersion);
    expect(a.seed).toBe(4242);
    const graphs = new Set<string>();
    const centres = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const g = generateBelt(seedOf(i));
      graphs.add(g.edges.map((e) => e.id).join(','));
      centres.add(g.worlds.map((w) => `${w.center.x.toFixed(1)},${w.center.z.toFixed(1)}`).join('|'));
    }
    expect(graphs.size).toBeGreaterThanOrEqual(8);
    expect(centres.size).toBe(30);
  });

  it('same seed reproduces every world layout (anchors, deposits, pads); different seeds differ', () => {
    const one = surveys(generateBelt(777));
    const two = surveys(generateBelt(777));
    const other = surveys(generateBelt(778));
    for (const id of WORLD_IDS) {
      expect(worldSummary(two.get(id) as PlanetSurvey), id).toBe(worldSummary(one.get(id) as PlanetSurvey));
      expect(worldSummary(other.get(id) as PlanetSurvey), id).not.toBe(worldSummary(one.get(id) as PlanetSurvey));
    }
  });

  it('full generation is deterministic too (BeltBuilder, nav included)', () => {
    const { belt, builder } = curatedBelt();
    const again = new BeltBuilder(belt);
    // Time-sliced generation must produce the same worlds as one-shot generation.
    for (let i = 0; i < 100000 && !again.done; i++) again.step(4);
    expect(again.done).toBe(true);
    for (const id of WORLD_IDS) {
      const p = builder.planets.get(id) as PlanetData;
      const q = again.planets.get(id) as PlanetData;
      expect(worldSummary(q), id).toBe(worldSummary(p));
      expect(q.nav.nodeCount).toBe(p.nav.nodeCount);
      expect(q.nav.edgeCount).toBe(p.nav.edgeCount);
    }
  }, 60_000);
});

describe('BeltGenerator — U02 seed sweep', () => {
  it(`${SWEEP} seeds: valid graphs, geometry, corridors, first view, real worlds (landing, budgets, sites)`, () => {
    let attempts = 0;
    let fallbacks = 0;
    const framedCounts: number[] = [];
    for (let i = 0; i < SWEEP; i++) {
      const seed = seedOf(i);
      const b = generateBelt(seed);
      const label = `seed ${seed}`;
      expect(b.attempts, label).toBeLessThanOrEqual(BELT.layoutAttempts + 1);
      attempts += b.attempts;
      if (b.usedFallback) fallbacks++;
      // Independent restatement of the core graph rules.
      expect(b.worlds.map((w) => w.role).filter((r) => r === 'heart'), label).toHaveLength(3);
      expect(b.worlds.filter((w) => w.role === 'extraction'), label).toHaveLength(1);
      const seen = new Set<WorldId>(['S']);
      const queue: WorldId[] = ['S'];
      while (queue.length) {
        const n = queue.shift() as WorldId;
        for (const m of (b.worlds.find((w) => w.id === n) as BeltLayout['worlds'][number]).neighbors) if (!seen.has(m)) {
          seen.add(m);
          queue.push(m);
        }
      }
      expect(seen.size, label).toBe(7);
      expect(b.edges.length, `${label} cycle`).toBeGreaterThanOrEqual(7);
      expect(validateBeltLayout(b), label).toEqual([]);
      framedCounts.push(b.spawnView.visible.filter(framed).length);
      // Real worlds (layout + collision): landing safe, budgets, sites, real clearance, corridors.
      expect(validateBeltWorlds(b, surveys(b)), label).toEqual([]);
    }
    // Bounded retries in practice: almost every seed lays out on the first attempt.
    expect(attempts / SWEEP).toBeLessThan(2);
    expect(fallbacks).toBeLessThanOrEqual(Math.ceil(SWEEP * 0.02));
    expect(Math.min(...framedCounts)).toBeGreaterThanOrEqual(2);
  }, 120_000);

  it('random graphs that fail the rules are rejected; the rules catch each violation', () => {
    const rng = new Rng(99);
    let ok = 0;
    for (let i = 0; i < 400; i++) if (graphIssues(randomGraph(rng)).length === 0) ok++;
    expect(ok).toBeGreaterThan(300);
    const base = canonicalEdges([['S', 'G'], ['S', 'C'], ['G', 'A'], ['G', 'B'], ['C', 'B'], ['C', 'D'], ['A', 'B'], ['B', 'X'], ['D', 'X']]);
    expect(graphIssues(base)).toEqual([]);
    expect(graphIssues(base.filter(([a, b]) => !(a === 'S' && b === 'C')))).toContain('S needs at least two route branches');
    expect(graphIssues([...base, ['S', 'X']]).some((m) => m.includes('S must only link'))).toBe(true);
    expect(graphIssues(base.filter(([a, b]) => !(a === 'B' && b === 'X') && !(a === 'D' && b === 'X'))).some((m) => m.includes('unreachable'))).toBe(true);
    // Extraction 3 jumps from A once B–X is removed and D–X kept (A–B–C–D–X).
    expect(graphIssues(base.filter(([a, b]) => !(a === 'B' && b === 'X'))).some((m) => m.includes('jumps from heart A'))).toBe(true);
    expect(graphIssues(base.filter(([a, b]) => !(a === 'C' && b === 'B') && !(a === 'C' && b === 'D'))).some((m) => m.includes('no heart on the C branch'))).toBe(true);
    // A tree (no cycle).
    expect(graphIssues(canonicalEdges([['S', 'G'], ['S', 'C'], ['G', 'A'], ['C', 'B'], ['C', 'D'], ['B', 'X']]))).toContain('graph has no cycle');
  });

  it('exhausted attempts → deterministic known-good fallback, which validates (layout and worlds)', () => {
    const f = generateBelt(31337, { maxAttempts: 0 });
    expect(f.usedFallback).toBe(true);
    expect(f.attempts).toBe(1);
    expect(f.edges.map((e) => e.id).sort()).toEqual(['A-B', 'B-X', 'C-B', 'C-D', 'D-X', 'G-A', 'G-B', 'S-C', 'S-G'].map((id) => {
      const [a, b] = id.split('-') as [WorldId, WorldId];
      return canonicalEdges([[a, b]])[0]!.join('-');
    }).sort());
    expect(validateBeltLayout(f)).toEqual([]);
    for (const seed of [1, 2, 3]) {
      const fb = fallbackBelt(seed);
      expect(validateBeltLayout(fb)).toEqual([]);
      expect(validateBeltWorlds(fb, surveys(fb))).toEqual([]);
    }
    // Same centres regardless of seed; world seeds still vary.
    expect(fallbackBelt(1).worlds.map((w) => w.center.x)).toEqual(fallbackBelt(2).worlds.map((w) => w.center.x));
    expect(fallbackBelt(1).worlds[1]!.seed).not.toBe(fallbackBelt(2).worlds[1]!.seed);
  });

  it('every edge has a validated corridor and per-world launch/landing anchors facing the destination', () => {
    const b = generateBelt(seedOf(3));
    const s = surveys(b);
    for (const e of b.edges) {
      expect(e.corridorMargin).toBeGreaterThanOrEqual(0);
      expect(e.surfaceClearance).toBeGreaterThanOrEqual(BELT.minSurfaceClearance);
      for (const [from, to] of [[e.a, e.b], [e.b, e.a]] as const) {
        const w = b.worlds.find((x) => x.id === from)!;
        const link = w.links.find((l) => l.to === to)!;
        expect(link.edgeId).toBe(e.id);
        const p = s.get(from)!;
        const pad = p.layout.reserved.find((r) => r.id === `pad-${link.index}`)!;
        const landing = p.layout.reserved.find((r) => r.id === `landing-${link.index}`)!;
        // Pads point at the destination: the destination is near the pad's zenith.
        expect(dot(pad.dir, link.launchDir)).toBeGreaterThan(Math.cos((26 / w.radius)));
        const gap = angleBetween(pad.dir, landing.dir) * w.radius;
        expect(gap).toBeGreaterThanOrEqual(BELT.landingOffset[0] - 0.01);
        expect(gap).toBeLessThanOrEqual(BELT.landingOffset[1] + 4.01);
      }
    }
    expect(beltSummary(b)).toContain('Safehaven');
  });
});

describe('Belt worlds — full generation', () => {
  it('curated first-run belt: valid, three worlds framed in the first view, spawn faces them', () => {
    const { belt, builder } = curatedBelt();
    expect(belt.usedFallback).toBe(false);
    expect(builder.issues).toEqual([]);
    expect(belt.spawnView.visible.filter(framed).length).toBeGreaterThanOrEqual(3);
    const s = builder.planets.get('S') as PlanetData;
    const def = belt.worlds.find((w) => w.id === 'S')!;
    expect(dot(s.layout.spawn.dir, def.arrivalDir!)).toBeGreaterThan(0.9999);
    expect(dot(s.layout.spawn.forward, def.viewDir!)).toBeGreaterThan(0.995);
    // Depth: the framed worlds are at clearly different distances.
    const d = belt.spawnView.visible.map((v) => v.distance).sort((x, y) => x - y);
    expect(d[d.length - 1]! / d[0]!).toBeGreaterThan(1.3);
    for (const id of WORLD_IDS) expect((builder.planets.get(id) as PlanetData).validation.issues, id).toEqual([]);
  }, 60_000);

  it('per-role §5.3 budgets and role sites (explicit)', () => {
    const { builder } = curatedBelt();
    for (const id of WORLD_IDS) {
      const p = builder.planets.get(id) as PlanetData;
      const role = roleOf(id);
      const budget = CONTENT_BUDGETS[role];
      const deps = p.layout.props.filter((q) => q.category === 'deposit');
      expect([deps.filter((q) => q.tier === 'standard').length, deps.filter((q) => q.tier === 'rich').length, deps.filter((q) => q.tier === 'rare').length], id).toEqual([...budget.deposits]);
      const clusters = new Set(p.layout.props.filter((q) => q.category === 'cluster').map((q) => q.clusterId)).size;
      expect(clusters, id).toBeGreaterThanOrEqual(budget.solidClusters);
      const decor = p.layout.props.filter((q) => q.category === 'decor').length;
      expect(decor, id).toBeGreaterThanOrEqual(budget.decorative[0]);
      expect(decor, id).toBeLessThanOrEqual(budget.decorative[1]);
      const n = (k: string): number => p.layout.anchors.filter((a) => a.kind === k).length;
      expect(n('sporePod'), id).toBeGreaterThanOrEqual(budget.sporePods[0]);
      expect(n('sporePod'), id).toBeLessThanOrEqual(budget.sporePods[1]);
      expect(n('ambientSpawn'), id).toBe(budget.ambientAnchors);
      expect(n('veinNode'), id).toBe(budget.veinNodes);
      expect(n('heartTendril'), id).toBe(budget.heartTendrils);
      const kinds = p.layout.reserved.map((r) => r.kind);
      expect(kinds.includes('terminal'), id).toBe(role !== 'heart');
      expect(kinds.includes('heart'), id).toBe(role === 'heart');
      expect(kinds.includes('beacon'), id).toBe(role === 'extraction');
      expect(kinds.filter((k) => k === 'arrival')).toHaveLength(1);
      if (role === 'heart') {
        const arena = p.layout.reserved.find((r) => r.kind === 'heart')!;
        expect(arena.radius).toBeGreaterThanOrEqual(BELT.reserved.heartArena[0]);
        expect(arena.radius).toBeLessThanOrEqual(BELT.reserved.heartArena[1]);
        // Tendrils hug the arena edge.
        for (const t of p.layout.anchors.filter((a) => a.kind === 'heartTendril')) {
          const dist = angleBetween(t.dir, arena.dir) * p.spec.radius;
          expect(dist).toBeGreaterThan(arena.radius);
          expect(dist).toBeLessThan(arena.radius + 4.5);
        }
      }
    }
  });

  it('biome identity: signature landmarks per world, concentric growth around every heart', () => {
    const { builder } = curatedBelt();
    const has = (id: WorldId, prefix: string): number => (builder.planets.get(id) as PlanetData).layout.props.filter((q) => q.model.startsWith(prefix)).length;
    expect(has('G', 'land.shelf')).toBeGreaterThanOrEqual(3);
    expect(has('C', 'land.vent') + has('C', 'land.coral')).toBeGreaterThanOrEqual(4);
    expect(has('A', 'land.roots')).toBeGreaterThanOrEqual(5);
    expect(has('B', 'land.canopy')).toBeGreaterThanOrEqual(5);
    expect(has('D', 'land.spires')).toBeGreaterThanOrEqual(5);
    expect(has('A', 'decor.rootlet') + has('D', 'decor.rootlet')).toBeGreaterThan(20);
    for (const id of ['S', 'X'] as const) expect(has(id, 'land.')).toBe(0);
    for (const id of ['A', 'B', 'D'] as const) {
      const p = builder.planets.get(id) as PlanetData;
      const arena = p.layout.reserved.find((r) => r.kind === 'heart')!;
      const ring = p.layout.props.filter((q) => q.clusterId?.startsWith('ring-'));
      expect(ring.length, id).toBeGreaterThanOrEqual(4);
      for (const q of ring) expect(angleBetween(q.dir, arena.dir) * p.spec.radius).toBeLessThan(arena.radius + 7);
    }
    // Terrain palettes differ between all seven worlds.
    const lows = new Set(WORLD_IDS.map((id) => (builder.planets.get(id) as PlanetData).biome.strata.low));
    expect(lows.size).toBe(7);
  });

  it('network strands: most edges get a strand, all clear of other worlds, rooted on both surfaces', () => {
    const { belt, builder } = curatedBelt();
    const strands = buildNetworkGeometry(belt, builder.planets);
    expect(strands).toHaveLength(belt.edges.length);
    const built = strands.filter((s) => s.mesh);
    expect(built.length).toBeGreaterThanOrEqual(Math.ceil(belt.edges.length * 0.7));
    for (const s of built) {
      expect(s.clearance, s.edgeId).toBeGreaterThanOrEqual(4);
      const a = builder.planets.get(s.a)!;
      const b = builder.planets.get(s.b)!;
      const first = s.samples[0]!;
      const last = s.samples[s.samples.length - 1]!;
      const ha = Math.hypot(first.x - a.spec.center.x, first.y - a.spec.center.y, first.z - a.spec.center.z) - a.spec.radius;
      const hb = Math.hypot(last.x - b.spec.center.x, last.y - b.spec.center.y, last.z - b.spec.center.z) - b.spec.radius;
      expect(Math.abs(ha)).toBeLessThan(2.6);
      expect(Math.abs(hb)).toBeLessThan(2.6);
      // t along the edge is stored in vertex alpha (0 → 255) for the shader pulse.
      const alphas = new Set<number>();
      for (let i = 3; i < s.mesh!.colors.length; i += 4) alphas.add(s.mesh!.colors[i]!);
      expect(alphas.has(0) && alphas.has(255)).toBe(true);
    }
    // Same input → same strands.
    expect(JSON.stringify(buildNetworkGeometry(belt, builder.planets).map((s) => s.samples))).toBe(JSON.stringify(strands.map((s) => s.samples)));
  });

  it('distant views stay bounded: low LOD ≤ 9k terrain tris (detail pass) + merged landmarks per world', () => {
    const { builder } = curatedBelt();
    let total = 0;
    for (const id of WORLD_IDS) {
      const p = builder.planets.get(id) as PlanetData;
      let tris = 20 * distantLodFrequency(p.spec.radius) ** 2;
      expect(tris).toBeLessThanOrEqual(9000);
      for (const cls of ['matte', 'waxy', 'glow'] as const) tris += (mergeLandmarks(p, cls)?.indices.length ?? 0) / 3;
      expect(tris, id).toBeLessThan(140_000); // detail pass (was 60k)
      total += tris;
    }
    // Six distant worlds + network. Detail pass (owner request) supersedes §14.6's 250k figure.
    expect(total).toBeLessThan(650_000);
  });

  it('generation time: whole belt in node well under the briefing; time-sliced steps stay short', () => {
    const { ms, builder } = curatedBelt();
    expect(ms).toBeLessThan(8000);
    expect(worldExtent(builder.planets.get('B') as PlanetData)).toBeGreaterThan(20);
    const belt = generateBelt(seedOf(11));
    const sliced = new BeltBuilder(belt);
    let frames = 0;
    while (!sliced.done && frames < 100000) {
      sliced.step(12);
      frames++;
    }
    expect(sliced.done).toBe(true);
    expect(sliced.issues).toEqual([]);
    // The worst single frame of generation work: budget + one indivisible step (generous for CI load).
    expect(sliced.longestSliceMs).toBeLessThan(80);
    expect(sliced.worstUnit.ms).toBeLessThan(80);
    expect(frames).toBeGreaterThan(10);
  }, 60_000);
});
