/**
 * U01 (partial: per-world generation reproducibility), U03 (anchors outside blockers and
 * reserved circles), placement budgets (§5.3), navigation connectivity (§5.2 step 7),
 * procedural model sanity (§12.3) and a generation performance budget.
 */
import { TERMINAL_OWNER } from '../../src/world/TerminalSite';
import { describe, expect, it } from 'vitest';
import { buildModel, buildModelCatalog, allModelKeys, boulder, column, crystalPrism, lathe, slabLayer } from '../../src/art/ProceduralModels';
import { GeoBuilder, rgb } from '../../src/art/GeoBuilder';
import { BIOMES } from '../../src/config/biomes';
import { CONTENT_BUDGETS, type WorldRoleId } from '../../src/config/world';
import { deriveSeed, Rng } from '../../src/math/seededRandom';
import { angleBetween } from '../../src/math/sphere';
import { addScaled, cross, dot, length, sub, v3, type V3 } from '../../src/math/vec3';
import { CollisionLayer } from '../../src/world/CollisionWorld';
import { generatePlanet, safehavenSpec, surveyPlanet, type PlanetData, type PlanetSpec } from '../../src/world/Planet';


function summary(p: PlanetData): string {
  return JSON.stringify({
    reserved: p.layout.reserved.map((r) => [r.id, r.dir.x.toFixed(6), r.dir.y.toFixed(6), r.dir.z.toFixed(6)]),
    props: p.layout.props.map((q) => [q.id, q.model, q.position.x.toFixed(5), q.position.y.toFixed(5), q.position.z.toFixed(5), q.scale.toFixed(5)]),
    anchors: p.layout.anchors.map((a) => [a.id, a.position.x.toFixed(5)]),
    spawn: [p.layout.spawn.position.x.toFixed(5), p.layout.spawn.forward.x.toFixed(5)],
    nav: [p.nav.nodeCount, p.nav.edgeCount],
  });
}

const roleSpecs: { role: WorldRoleId; key: string; radius: number }[] = [
  { role: 'start', key: 'S', radius: 18 },
  { role: 'resource', key: 'G', radius: 21 },
  { role: 'resource', key: 'C', radius: 23 },
  { role: 'heart', key: 'A', radius: 22 },
  { role: 'heart', key: 'B', radius: 25 },
  { role: 'heart', key: 'D', radius: 24 },
  { role: 'extraction', key: 'X', radius: 20 },
];

function specFor(role: WorldRoleId, key: string, radius: number, seed: number): PlanetSpec {
  return { id: key, templateKey: key, role, name: key, radius, seed: deriveSeed(seed, `world.${key}`), center: v3(seed % 7, -3, 11), padCount: role === 'start' ? 2 : 3 };
}

describe('generatePlanet (Safehaven)', () => {
  it('is deterministic per seed and differs between seeds (U01 partial)', () => {
    const a = generatePlanet(safehavenSpec(1001));
    const b = generatePlanet(safehavenSpec(1001));
    const c = generatePlanet(safehavenSpec(1002));
    expect(summary(a)).toBe(summary(b));
    expect(summary(a)).not.toBe(summary(c));
  });

  it('meets the §5.3 start-world budgets and validation for many seeds', () => {
    const budget = CONTENT_BUDGETS.start;
    for (let seed = 1; seed <= 40; seed++) {
      const p = generatePlanet(safehavenSpec(seed * 7919));
      expect(p.validation.issues, `seed ${seed}`).toEqual([]);
      const props = p.layout.props;
      const deposits = props.filter((q) => q.category === 'deposit');
      expect(deposits.filter((d) => d.tier === 'standard').length).toBe(budget.deposits[0]);
      expect(deposits.filter((d) => d.tier === 'rich').length).toBe(budget.deposits[1]);
      expect(deposits.filter((d) => d.tier === 'rare').length).toBe(budget.deposits[2]);
      const clusters = new Set(props.filter((q) => q.category === 'cluster').map((q) => q.clusterId));
      expect(clusters.size, `seed ${seed} clusters`).toBeGreaterThanOrEqual(budget.solidClusters - 1);
      expect(clusters.size).toBeLessThanOrEqual(budget.solidClusters);
      const decor = props.filter((q) => q.category === 'decor').length;
      expect(decor).toBeGreaterThanOrEqual(budget.decorative[0]);
      expect(decor).toBeLessThanOrEqual(budget.decorative[1]);
      const kinds = (k: string): number => p.layout.anchors.filter((a) => a.kind === k).length;
      expect(kinds('sporePod')).toBe(budget.sporePods[0]);
      expect(kinds('ambientSpawn')).toBe(budget.ambientAnchors);
      expect(props.filter((q) => q.category === 'springcap').length).toBe(2);
      expect(p.layout.reserved.map((r) => r.kind).sort()).toEqual(['arrival', 'landing', 'landing', 'pad', 'pad', 'terminal']);
    }
  }, 30_000); // 40 generations (~0.1 s each) — slow under parallel workers

  // Layout-only properties: surveyed (terrain + placement + collision, no nav graph) so 25 seeds
  // take ~0.2 s instead of ~3.3 s. These two tests used to run full generation against the 5 s
  // default timeout and were the source of a cold-start/under-load flake (chunk 06 housekeeping).
  it('places two easy deposits near the arrival, a landmark in view, and faces the player at it', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const p = surveyPlanet(safehavenSpec(seed * 104729));
      const sp = p.layout.spawn;
      const R = p.spec.radius;
      const near = p.layout.props.filter((q) => q.category === 'deposit' && angleBetween(q.dir, sp.dir) * R < 12.5);
      expect(near.length, `seed ${seed}`).toBeGreaterThanOrEqual(2);
      expect(Math.abs(length(sp.forward) - 1)).toBeLessThan(1e-9);
      expect(Math.abs(dot(sp.forward, sp.dir))).toBeLessThan(1e-9);
      expect(sp.facingId).toMatch(/^deposit-/);
      // Rare/rich deposits are farther away than the guaranteed starters.
      for (const q of p.layout.props.filter((x) => x.tier === 'rich' || x.tier === 'rare')) expect(angleBetween(q.dir, sp.dir) * R).toBeGreaterThan(12);
      // The first landmark cluster sits roughly ahead of the spawn.
      const lm = p.layout.props.find((q) => q.clusterId === 'cluster-0');
      if (lm) {
        const to = sub(v3(), lm.position, sp.position);
        expect(dot(to, sp.forward) / length(to)).toBeGreaterThan(0.3);
      }
    }
  });

  it('anchors, deposits and the spawn are outside solid blockers; solids stay out of reserved circles', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const p = surveyPlanet(safehavenSpec(seed * 31337));
      const w = p.collision;
      const c = w.center;
      const hits: number[] = [];
      const pt = v3();
      const R = p.spec.radius;
      for (const a of p.layout.anchors) {
        addScaled(pt, c, a.position, 1);
        addScaled(pt, pt, a.dir, 0.8);
        expect(w.overlapSphere(pt, 0.6, CollisionLayer.PROP | CollisionLayer.DEPOSIT, hits), `${a.id} seed ${seed}`).toBe(0);
        for (const r of p.layout.reserved) expect(angleBetween(a.dir, r.dir) * R).toBeGreaterThan(r.radius);
      }
      for (const r of p.layout.reserved) {
        // Nothing solid inside a reserved circle (sampled across its area at body height).
        for (let k = 0; k < 24; k++) {
          const ang = (k / 24) * Math.PI * 2;
          const t1 = cross(v3(), r.dir, Math.abs(r.dir.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0));
          const t2 = cross(v3(), r.dir, t1);
          const off = ((k % 4) / 4) * r.radius * 0.95;
          const dir = v3(r.dir.x + (t1.x * Math.cos(ang) + t2.x * Math.sin(ang)) * (off / R), r.dir.y + (t1.y * Math.cos(ang) + t2.y * Math.sin(ang)) * (off / R), r.dir.z + (t1.z * Math.cos(ang) + t2.z * Math.sin(ang)) * (off / R));
          const l = length(dir);
          const d = v3(dir.x / l, dir.y / l, dir.z / l);
          addScaled(pt, c, d, p.sampler.surfaceRadius(d) + 0.9);
          // The terminal circle holds the VANTA station itself (its own solid shapes, chunk 08).
          hits.length = 0;
          w.overlapSphere(pt, 0.5, CollisionLayer.PROP | CollisionLayer.DEPOSIT, hits);
          const foreign = hits.filter((h) => !(r.kind === 'terminal' && w.owner(h) === TERMINAL_OWNER));
          expect(foreign.length, `${r.id} seed ${seed}`).toBe(0);
        }
      }
      // Decor is never solid.
      for (const q of p.layout.props.filter((x) => x.category === 'decor')) expect(q.solid).toBe(false);
    }
  });

  it('props sit on the ground aligned to the surface (no floating, no deep burial)', () => {
    const p = generatePlanet(safehavenSpec(77));
    for (const q of p.layout.props) {
      const h = p.sampler.heightAbove(q.position, v3());
      expect(h).toBeLessThanOrEqual(0.001);
      expect(h).toBeGreaterThan(-0.4);
      expect(dot(q.frame.up, q.dir)).toBeGreaterThan(0.6);
      expect(Math.abs(length(q.frame.up) - 1)).toBeLessThan(1e-9);
      expect(Math.abs(dot(q.frame.up, q.frame.forward))).toBeLessThan(1e-9);
    }
  });
});

describe('placement is data-driven for every role', () => {
  it('generates valid worlds with role budgets for all templates', () => {
    for (const { role, key, radius } of roleSpecs) {
      for (const seed of [5, 66]) {
        const p = generatePlanet(specFor(role, key, radius, seed));
        expect(p.validation.issues, `${key} seed ${seed}`).toEqual([]);
        const b = CONTENT_BUDGETS[role];
        const deposits = p.layout.props.filter((q) => q.category === 'deposit');
        expect(deposits.length).toBe(b.deposits[0] + b.deposits[1] + b.deposits[2]);
        expect(p.layout.anchors.filter((a) => a.kind === 'veinNode').length).toBe(b.veinNodes);
        expect(p.layout.anchors.filter((a) => a.kind === 'heartTendril').length).toBe(b.heartTendrils);
        const decor = p.layout.props.filter((q) => q.category === 'decor').length;
        expect(decor).toBeGreaterThanOrEqual(b.decorative[0]);
        expect(p.layout.reserved.some((r) => r.kind === 'heart')).toBe(role === 'heart');
        expect(p.layout.reserved.filter((r) => r.kind === 'pad').length).toBe(p.spec.padCount);
      }
    }
  }, 60_000);

  it('honours preferred pad directions (toward graph neighbours)', () => {
    const want = [v3(1, 0, 0), v3(0, 0, -1), v3(-0.6, -0.8, 0)];
    const spec: PlanetSpec = { ...specFor('resource', 'G', 21, 9), padDirections: want };
    const p = generatePlanet(spec);
    const pads = p.layout.reserved.filter((r) => r.kind === 'pad');
    pads.forEach((pad, i) => expect(angleBetween(pad.dir, want[i]!) * 21).toBeLessThan(13));
  });
});

describe('NavigationGraph', () => {
  it('is connected around blockers for many seeds and reaches every mandatory point', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const p = generatePlanet(safehavenSpec(seed * 2654435761));
      const nav = p.nav;
      expect(nav.mainComponentSize / nav.nodeCount, `seed ${seed}`).toBeGreaterThan(0.9);
      const arrival = p.layout.reserved.find((r) => r.kind === 'arrival')!;
      const c = p.collision.center;
      const pos = (d: V3): V3 => addScaled(v3(), c, d, p.sampler.surfaceRadius(d));
      const path: number[] = [];
      for (const target of [...p.layout.reserved.map((r) => r.dir), ...p.layout.anchors.map((a) => a.dir)]) {
        expect(nav.findPath(pos(arrival.dir), pos(target), path), `seed ${seed}`).toBe(true);
        expect(path.length).toBeGreaterThan(0);
      }
    }
  }, 60_000);

  it('paths never pass through solid props and each hop is short', () => {
    const p = generatePlanet(safehavenSpec(424242));
    const nav = p.nav;
    const w = p.collision;
    const path: number[] = [];
    const rng = new Rng(4);
    const a = v3();
    const b = v3();
    const s = v3();
    let checked = 0;
    for (let k = 0; k < 40; k++) {
      const i = rng.int(0, nav.nodeCount - 1);
      const j = rng.int(0, nav.nodeCount - 1);
      if (!nav.inMain(i) || !nav.inMain(j)) continue;
      expect(nav.findNodePath(i, j, path)).toBe(true);
      for (let q = 1; q < path.length; q++) {
        nav.nodePosition(path[q - 1]!, a);
        nav.nodePosition(path[q]!, b);
        expect(length(sub(v3(), b, a))).toBeLessThan(nav.options.spacing * 1.75);
        for (let t = 0; t <= 1; t += 0.25) {
          s.x = a.x + (b.x - a.x) * t;
          s.y = a.y + (b.y - a.y) * t;
          s.z = a.z + (b.z - a.z) * t;
          const up = w.upAt(s, v3());
          addScaled(s, w.center, up, w.sampler.surfaceRadius(up) + 0.6);
          expect(w.overlapSphere(s, 0.35, CollisionLayer.PROP | CollisionLayer.DEPOSIT, [])).toBe(0);
        }
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('nextWaypoint steps along the route toward the target', () => {
    const p = generatePlanet(safehavenSpec(99));
    const nav = p.nav;
    const from = nav.nodePosition(nav.nearestNode(nav.nodePosition(0, v3())), v3());
    const to = nav.nodePosition(Math.floor(nav.nodeCount / 2), v3());
    const wp = v3();
    expect(nav.nextWaypoint(from, to, wp)).toBe(true);
    expect(length(sub(v3(), wp, from))).toBeLessThan(nav.options.spacing * 1.75);
    expect(length(sub(v3(), wp, to))).toBeLessThan(length(sub(v3(), from, to)));
  });
});

describe('procedural models', () => {
  const pal = BIOMES.S!.props;

  it('every model builds deterministically with valid, finite geometry within triangle budgets', () => {
    const a = buildModelCatalog(pal);
    const b = buildModelCatalog(pal);
    for (const key of allModelKeys()) {
      const m = a.get(key)!;
      let tris = 0;
      for (const part of Object.values(m.parts)) {
        if (!part || part.triangleCount === 0) continue;
        const d = part.build();
        tris += part.triangleCount;
        for (const v of d.positions) expect(Number.isFinite(v)).toBe(true);
        for (let i = 0; i < d.normals.length; i += 3) expect(Math.hypot(d.normals[i]!, d.normals[i + 1]!, d.normals[i + 2]!)).toBeCloseTo(1, 4);
        const vc = d.positions.length / 3;
        for (const i of d.indices) expect(i).toBeLessThan(vc);
        expect(d.colors.length).toBe(vc * 4);
      }
      expect(tris, key).toBeGreaterThan(20);
      // Detail pass budgets (owner request): crystals ≤ 900, decor ≤ 2000 (instanced).
      if (key.startsWith('crystal.')) expect(tris, key).toBeLessThanOrEqual(900);
      if (key.startsWith('decor.')) expect(tris, key).toBeLessThanOrEqual(2000);
      expect(JSON.stringify(Array.from(b.get(key)!.parts.matte!.build().positions))).toBe(JSON.stringify(Array.from(m.parts.matte!.build().positions)));
      // Solid models declare collision; decor does not.
      expect(m.shapes.length > 0).toBe(!key.startsWith('decor.') && !key.startsWith('fungi.small') && key !== 'springcap');
    }
  });

  it('crystal tiers grow in size; every primitive winds outward', () => {
    const h = ['standard', 'rich', 'rare'].map((t) => buildModel(`crystal.${t}.0`, pal).height);
    expect(h[0]!).toBeLessThan(h[1]!);
    expect(h[1]!).toBeLessThan(h[2]!);
    const col = rgb('#808080');
    const r = new Rng(1);
    const checks: [GeoBuilder, V3][] = [];
    let g = new GeoBuilder();
    boulder(g, r, { r: 1, flat: 0.8, base: col, top: col });
    checks.push([g, v3(0, 0.3, 0)]);
    g = new GeoBuilder();
    crystalPrism(g, r, { base: [0, 0, 0], dir: [0.3, 1, 0], r: 0.3, h: 1, sides: 6, shell: col, light: col, core: col });
    checks.push([g, v3(0.1, 0.4, 0)]);
    g = new GeoBuilder();
    lathe(g, { profile: [[1, 0], [1, 1], [0.001, 1.5]], colors: [col, col, col], seg: 8 });
    checks.push([g, v3(0, 0.6, 0)]);
    g = new GeoBuilder();
    column(g, r, { at: [0, 0, 0], r: 0.4, h: 2, base: col, top: col, band: col });
    checks.push([g, v3(0, 1, 0)]);
    g = new GeoBuilder();
    slabLayer(g, r, { at: [0, 0, 0], r: 1, thick: 0.4, sides: 8, base: col, top: col, stretch: 1 });
    checks.push([g, v3(0, 0.2, 0)]);
    for (const [b, centre] of checks) {
      const d = b.build();
      for (let t = 0; t < d.indices.length; t += 3) {
        const P = (i: number): V3 => v3(d.positions[i * 3]!, d.positions[i * 3 + 1]!, d.positions[i * 3 + 2]!);
        const a = P(d.indices[t]!);
        const bb = P(d.indices[t + 1]!);
        const c = P(d.indices[t + 2]!);
        const n = cross(v3(), sub(v3(), bb, a), sub(v3(), c, a));
        const ctr = v3((a.x + bb.x + c.x) / 3 - centre.x, (a.y + bb.y + c.y) / 3 - centre.y, (a.z + bb.z + c.z) / 3 - centre.z);
        expect(dot(n, ctr)).toBeGreaterThan(0);
      }
    }
  });
});

describe('performance', () => {
  it('generates one world (terrain, placement, collision, nav) well under the start-time budget', () => {
    generatePlanet(safehavenSpec(1)); // warm-up (JIT)
    const times: number[] = [];
    for (const seed of [2, 3, 4]) {
      const t0 = performance.now();
      generatePlanet(safehavenSpec(seed));
      times.push(performance.now() - t0);
    }
    // Measured ~50–130 ms in this container; 750 ms leaves headroom for slow CI machines.
    expect(Math.max(...times)).toBeLessThan(750);
  });
});
