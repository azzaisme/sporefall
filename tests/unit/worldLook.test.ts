/** Chunk 16a world look: render-only additions must not touch placement, collision or gameplay. */
import { describe, expect, it } from 'vitest';
import { buildModel, allModelKeys, fungalVeins, fungalPod } from '../../src/art/ProceduralModels';
import { GeoBuilder, rgb } from '../../src/art/GeoBuilder';
import { BIOMES, type PropPalette } from '../../src/config/biomes';
import { enemyModel } from '../../src/art/EnemyModels';
import { Rng } from '../../src/math/seededRandom';
import { angleBetween } from '../../src/math/sphere';
import { surveyPlanet, safehavenSpec, generatePlanet, DRESSING_OWNER } from '../../src/world/Planet';
import { CollisionLayer, createMoveResult } from '../../src/world/CollisionWorld';
import { floraEchoes } from '../../src/world/FloraScatter';
import { generateBelt } from '../../src/world/BeltGenerator';
import { worldSpec } from '../../src/world/BeltBuilder';
import { arcDistance, buildDressingMeshes, DRESSING_RULES, framingColliders, planDressing } from '../../src/world/SetDressing';
import { allDressingKeys, dressingModel, DECOR_CRYSTAL } from '../../src/art/DressingModels';
import { HOT_MAX, HOT_MIN } from '../../src/art/EnemyModels';
import { cross, dot, normalize, v3 } from '../../src/math/vec3';
import { parseSeedInput } from '../../src/math/seededRandom';

describe('world look (chunk 16a)', () => {
  it('model RNG is pinned by rngKey: retinting a palette never changes geometry or collision', () => {
    for (const biome of Object.values(BIOMES)) {
      const pal = biome.props;
      expect(pal.rngKey).toBeTruthy();
      const recoloured: PropPalette = { ...pal, crystal: ['#000000', '#111111', '#222222'], rock: ['#333333', '#444444'] };
      for (const key of allModelKeys().filter((k) => k.startsWith('rock.') || k.startsWith('fungi.giant') || k.startsWith('crystal.'))) {
        const a = buildModel(key, pal);
        const b = buildModel(key, recoloured);
        expect(b.shapes).toEqual(a.shapes);
        expect(b.footprint).toBe(a.footprint);
        expect(b.parts.matte?.vertexCount).toBe(a.parts.matte?.vertexCount);
      }
    }
  });

  it('fungal veins and pods are emissive-masked (vertex alpha) and finite', () => {
    const b = new GeoBuilder();
    fungalVeins(b, new Rng(3), { c: [0, 0.5, 0], r: 1, ry: 0.7, count: 3, accent: rgb('#ff4fc4') });
    fungalPod(b, { at: [0, 2, 0], r: 0.4, accent: rgb('#ff4fc4'), core: rgb('#ffb070') });
    const d = b.build();
    expect(d.indices.length).toBeGreaterThan(300);
    for (const v of d.positions) expect(Number.isFinite(v)).toBe(true);
    let lit = 0;
    for (let i = 3; i < d.colors.length; i += 4) if ((d.colors[i] as number) > 100) lit++;
    expect(lit / (d.colors.length / 4)).toBeGreaterThan(0.5);
  });

  it('flora echoes: deterministic, existing decor models only, clear of reserved circles and deposits', () => {
    const planet = surveyPlanet(safehavenSpec(4242));
    const { layout, sampler } = planet;
    const a = floraEchoes(layout, sampler, 4242);
    const b = floraEchoes(layout, sampler, 4242);
    expect(a.length).toBeGreaterThan(40);
    expect(b.map((e) => e.position)).toEqual(a.map((e) => e.position));
    const models = new Set(layout.props.map((p) => p.model));
    const deposits = layout.props.filter((p) => p.category === 'deposit');
    for (const e of a) {
      expect(models.has(e.model)).toBe(true);
      expect(e.model.startsWith('decor.sprout.') || e.model.startsWith('fungi.small.') || e.model.startsWith('decor.pebbles.')).toBe(true);
      const l = Math.hypot(e.position.x, e.position.y, e.position.z);
      const d = { x: e.position.x / l, y: e.position.y / l, z: e.position.z / l };
      for (const c of layout.reserved) {
        const margin = c.kind === 'arrival' ? -c.radius * 0.35 : 0.4;
        expect(angleBetween(c.dir, d) * sampler.radius).toBeGreaterThanOrEqual(c.radius + margin - 1e-6);
      }
      for (const p of deposits) expect(angleBetween(p.dir, d) * sampler.radius).toBeGreaterThanOrEqual(p.footprint + 1.2 - 1e-6);
      expect(Math.abs(l - sampler.surfaceRadius(d))).toBeLessThan(0.1);
    }
  });

  it('enemy models stay inside the §12.3 triangle budget with the new pustules / maw', () => {
    for (const s of ['skitter', 'sporeling', 'leaper', 'bulwark', 'nodekeeper'] as const) {
      const t = enemyModel(s).triangles;
      expect(t).toBeGreaterThan(1000);
      expect(t).toBeLessThan(4000);
    }
  });
});

describe('world look 2 (chunk 16c): visual-only set dressing', () => {
  const seeds = ['SURVEY-12', 'CONTRACT-7', '12345'];
  const worlds = seeds.flatMap((label) => {
    const belt = generateBelt(parseSeedInput(label)!.seed);
    return belt.worlds.map((def) => surveyPlanet(worldSpec(def)));
  });

  it('is deterministic; planning never touches placement, collision or the layout', () => {
    const p = worlds[0]!;
    const shapesBefore = p.collision.shapeCount;
    const input = { layout: p.layout, sampler: p.sampler, biome: p.biome, seed: p.spec.seed, start: !!p.spec.viewDir };
    const a = planDressing(input);
    const b = planDressing(input);
    expect(b.pieces.map((q) => [q.model, q.position])).toEqual(a.pieces.map((q) => [q.model, q.position]));
    expect(b.veins.length).toBe(a.veins.length);
    expect(p.collision.shapeCount).toBe(shapesBefore);
    for (const key of allDressingKeys()) expect(Object.keys(dressingModel(key, p.biome.props))).not.toContain('shapes');
  });

  it('every world is dressed (tall pieces + ground veins) within a modest triangle budget', () => {
    for (const p of worlds) {
      const plan = planDressing({ layout: p.layout, sampler: p.sampler, biome: p.biome, seed: p.spec.seed, start: !!p.spec.viewDir });
      expect(plan.pieces.length, p.spec.id).toBeGreaterThanOrEqual(8);
      expect(plan.veins.length, p.spec.id).toBeGreaterThan(60);
      let tris = 0, low = 0;
      for (const [, m] of buildDressingMeshes(plan, p.biome)) {
        tris += m.triangles;
        low += m.lowIndexCount / 3;
        expect(m.lowIndexCount).toBeLessThanOrEqual(m.data.indices.length);
      }
      // Chunk 19: + the tall framing (giant mushrooms, crystal walls, boulders, arches) on every
      // world, ≈ 13–33k triangles per world at the base level (measured), so 60k → 100k.
      expect(tris, p.spec.id).toBeLessThan(100_000);
      expect(low, p.spec.id).toBeLessThan(tris);
    }
  });

  it('anchored pieces are rooted in a solid cluster and never spill far past its footprint', () => {
    for (const p of worlds) {
      const plan = planDressing({ layout: p.layout, sampler: p.sampler, biome: p.biome, seed: p.spec.seed, start: !!p.spec.viewDir });
      const byId = new Map(p.layout.props.map((q) => [q.id, q]));
      for (const q of plan.pieces.filter((x) => x.anchorId)) {
        const c = byId.get(q.anchorId!)!;
        expect(c.solid).toBe(true);
        const off = angleBetween(c.dir, q.dir) * p.sampler.radius;
        if (q.model.startsWith('dress.grove.')) expect(off).toBeLessThanOrEqual(c.footprint * 0.6 + 1e-6);
        else expect(off + (q.model.startsWith('dress.rocks.') ? 1.9 : 1.4) * q.scale).toBeLessThanOrEqual(Math.max(c.footprint + DRESSING_RULES.anchorSpill + 1e-6, off + 1.4 * 0.6 + 1e-6));
      }
    }
  });

  it('keeps reserved circles, deposits, the terminal sight line and the first-view centre clear', () => {
    // Chunk 17 (GPU_QA §2.1): plain comparisons collected into one list + a single expect — the
    // thousands of per-point `expect` calls took 13–15 s on a hybrid Windows CPU (5 s timeout).
    const bad: string[] = [];
    for (const p of worlds) {
      const R = p.sampler.radius;
      const plan = planDressing({ layout: p.layout, sampler: p.sampler, biome: p.biome, seed: p.spec.seed, start: !!p.spec.viewDir });
      const deposits = p.layout.props.filter((q) => q.category === 'deposit');
      for (const q of plan.pieces) {
        for (const d of deposits) {
          // Chunk 18 vista pieces are low walk-over decor: their own (smaller) deposit margin.
          const vista = q.role === 'vista' && !q.anchorId;
          const min = d.footprint + (vista ? DRESSING_RULES.vistaDeposit : q.model.startsWith('dress.outcrop.') ? DRESSING_RULES.outcropDeposit : DRESSING_RULES.depositMargin) - 1e-6;
          if (!(angleBetween(d.dir, q.dir) * R >= min)) bad.push(`${p.spec.id} ${q.model} near deposit`);
        }
        if (q.role === 'framing' && !q.anchorId) for (const c of p.layout.reserved) if (!(angleBetween(c.dir, q.dir) * R > c.radius + DRESSING_RULES.reservedMargin)) bad.push(`${p.spec.id} ${q.model} in reserved ${c.kind}`);
      }
      const d = v3();
      for (const v of plan.veins) {
        for (const pt of v.points) {
          normalize(d, v3(pt.x, pt.y, pt.z));
          for (const c of p.layout.reserved) if (!(angleBetween(c.dir, d) * R >= c.radius + (c.kind === 'arrival' ? -1 : 0.3) - 1e-6)) bad.push(`${p.spec.id} vein in reserved ${c.kind}`);
          for (const dp of deposits) if (!(angleBetween(dp.dir, d) * R >= dp.footprint + DRESSING_RULES.veinDeposit - 1e-6)) bad.push(`${p.spec.id} vein near deposit`);
        }
      }
      if (!p.spec.viewDir) continue;
      // Start world: the onboarding deposit (≈ 5 m ahead) and the terminal stay unobstructed.
      const up = p.layout.spawn.dir, fw = p.layout.spawn.forward;
      const right = normalize(v3(), cross(v3(), fw, up));
      const bearing = (x: { x: number; y: number; z: number }) => (Math.atan2(dot(x, right), dot(x, fw)) * 180) / Math.PI;
      const term = p.layout.reserved.find((c) => c.kind === 'terminal')!;
      const tAz = bearing(term.dir), tDist = angleBetween(up, term.dir) * R;
      const framing = plan.pieces.filter((q) => q.role === 'framing');
      if (framing.length < 2) bad.push(`${p.spec.id} only ${framing.length} framing pieces`);
      for (const q of framing.filter((x) => !x.anchorId)) {
        const az = bearing(q.dir), dist = angleBetween(up, q.dir) * R;
        if (!(Math.abs(az) >= DRESSING_RULES.viewCentreDeg || dist >= 18)) bad.push(`${p.spec.id} ${q.model} in the view centre`);
        if (!(Math.abs(az - tAz) >= DRESSING_RULES.terminalWedgeDeg || dist >= tDist + 3)) bad.push(`${p.spec.id} ${q.model} in the terminal wedge`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('arcDistance measures geodesic distance to a great-circle segment', () => {
    const a = v3(1, 0, 0), b = v3(0, 1, 0);
    expect(arcDistance(normalize(v3(), v3(1, 1, 0.2)), a, b, 10)).toBeCloseTo(Math.asin(0.2 / Math.hypot(1, 1, 0.2)) * 10, 6);
    expect(arcDistance(v3(0, 0, 1), a, b, 10)).toBeCloseTo((Math.PI / 2) * 10, 6);
  });

  it('decorative crystals are violet-blue amethyst, never deposit cyan', () => {
    const deco = rgb(DECOR_CRYSTAL.shell);
    // Violet: red clearly above green (deposit cyan has red far below green).
    expect(deco[0]).toBeGreaterThan(deco[1] * 1.3);
    for (const biome of Object.values(BIOMES)) {
      const cyan = rgb(biome.props.crystal[0]);
      // Blue dominates green on the decor shell; deposit cyan has green ≥ blue·0.8.
      expect(deco[2]).toBeGreaterThan(deco[1] * 1.6);
      expect(cyan[1]).toBeGreaterThan(cyan[2] * 0.75);
    }
  });

  it('every species carries self-coloured hot spots (orange-yellow) and stays within budget', () => {
    for (const s of ['skitter', 'sporeling', 'leaper', 'bulwark', 'nodekeeper'] as const) {
      const m = enemyModel(s);
      let hotV = 0, orange = 0;
      for (let i = 0; i < m.mesh.colors.length; i += 4) {
        const a = (m.mesh.colors[i + 3] as number) / 255;
        if (a >= HOT_MIN && a <= HOT_MAX) {
          hotV++;
          if ((m.mesh.colors[i] as number) > 200 && (m.mesh.colors[i + 2] as number) < 120) orange++;
        }
      }
      expect(hotV, s).toBeGreaterThan(30);
      expect(orange / hotV, s).toBeGreaterThan(0.6);
      expect(m.triangles, s).toBeLessThan(4000);
    }
  });
});

describe('chunk 16b: free framing set dressing is solid', () => {
  const seeds = ['SURVEY-12', 'CONTRACT-7', '12345', '777'];
  const starts = seeds.map((label) => {
    const belt = generateBelt(parseSeedInput(label)!.seed);
    const def = belt.worlds.find((w) => worldSpec(w).viewDir)!;
    return { label, planet: generatePlanet(worldSpec(def)) };
  });

  it('every free framing piece blocks a walking player capsule; anchored pieces add no shapes', () => {
    let checked = 0;
    for (const { label, planet: p } of starts) {
      const plan = planDressing({ layout: p.layout, sampler: p.sampler, biome: p.biome, seed: p.spec.seed, start: true });
      // Chunk 19: the solid tall framing pieces add their colliders to the same list.
      const free = plan.pieces.filter((q) => (q.role === 'framing' && !q.anchorId) || q.role === 'tall');
      const colliders = framingColliders(plan);
      expect(new Set(colliders.map((c) => c.piece)).size, label).toBe(free.length);
      const c = p.collision.center;
      for (const q of free) {
        const up = q.frame.up;
        // Walk at the piece from 4 m away (along the surface tangent toward it, at foot height).
        // Chunk 19 arches are open frames: walk at a LEG (the span under the arch stays walkable).
        const arch = q.model.startsWith('dress.arch.');
        const tgt = arch ? v3(q.position.x + q.frame.right.x * 3.3 * q.scale, q.position.y + q.frame.right.y * 3.3 * q.scale, q.position.z + q.frame.right.z * 3.3 * q.scale) : q.position;
        const tang = normalize(v3(), cross(v3(), up, q.frame.right));
        const foot = v3(c.x + tgt.x - tang.x * (4 + q.scale * 1.5) + up.x * 0.3, c.y + tgt.y - tang.y * (4 + q.scale * 1.5) + up.y * 0.3, c.z + tgt.z - tang.z * (4 + q.scale * 1.5) + up.z * 0.3);
        const delta = v3(tang.x * (4 + q.scale * 1.5), tang.y * (4 + q.scale * 1.5), tang.z * (4 + q.scale * 1.5));
        const out = p.collision.moveCapsule(foot, delta, up, 0.35, 1.8, CollisionLayer.PROP, createMoveResult());
        expect(out.hit, `${label} ${q.model}`).toBe(true);
        const end = out.position;
        const left = Math.hypot(end.x - c.x - tgt.x, end.y - c.y - tgt.y, end.z - c.z - tgt.z);
        expect(left, `${label} ${q.model} stopped short of the base`).toBeGreaterThan(0.7);
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(4);
  });

  it('start worlds stay valid: spawn clear, nav connected, every mandatory point reachable', () => {
    for (const { label, planet: p } of starts) {
      expect(p.validation.issues, label).toEqual([]);
      const nav = p.nav;
      expect(nav.mainComponentSize / nav.nodeCount, label).toBeGreaterThan(0.9);
      const arrival = p.layout.reserved.find((r) => r.kind === 'arrival')!;
      const c = p.collision.center;
      const pos = (d: { x: number; y: number; z: number }) => { const r = p.sampler.surfaceRadius(d); return v3(c.x + d.x * r, c.y + d.y * r, c.z + d.z * r); };
      const path: number[] = [];
      for (const t of [...p.layout.reserved.map((r) => r.dir), ...p.layout.anchors.map((a) => a.dir)]) expect(nav.findPath(pos(arrival.dir), pos(t), path), label).toBe(true);
      // No enemy spawn anchor sits inside a dressing collider.
      const hits: number[] = [];
      for (const a of p.layout.anchors) {
        const n = p.collision.overlapSphere(v3(pos(a.dir).x + a.dir.x * 0.6, pos(a.dir).y + a.dir.y * 0.6, pos(a.dir).z + a.dir.z * 0.6), 0.5, CollisionLayer.PROP, hits);
        for (let i = 0; i < n; i++) expect(p.collision.owner(hits[i]!), `${label} anchor ${a.id}`).not.toBe(DRESSING_OWNER);
      }
    }
  }, 60_000);
});
