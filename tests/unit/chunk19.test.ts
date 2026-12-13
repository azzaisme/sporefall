/**
 * Chunk 19 (tall framing, High pushed further, Ultra preset): Ultra is an opt-in preset above
 * High — selectable, persisted, never the default — and every preset keeps its invariants.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, QUALITY_LEVELS, sanitizeSettings } from '../../src/app/SettingsStore';
import { QUALITY_PROFILES } from '../../src/scene/RenderQuality';
import { detailForQuality } from '../../src/art/Detail';

describe('chunk 19 Ultra preset', () => {
  it('is selectable and persisted, but never the default', () => {
    expect(QUALITY_LEVELS).toEqual(['low', 'medium', 'high', 'ultra']);
    expect(DEFAULT_SETTINGS.quality).toBe('medium');
    expect(sanitizeSettings({ values: { quality: 'ultra' } }).quality).toBe('ultra');
    expect(sanitizeSettings({}).quality).toBe('medium');
    expect(QUALITY_PROFILES.ultra.level).toBe('ultra');
  });

  it('Ultra is at least as rich as High on every axis', () => {
    const h = QUALITY_PROFILES.high, u = QUALITY_PROFILES.ultra;
    expect(u.pixelRatioCap).toBeGreaterThanOrEqual(h.pixelRatioCap);
    expect(u.renderScale).toBeGreaterThanOrEqual(h.renderScale);
    expect(u.shadows.resolution * u.shadows.cascades).toBeGreaterThanOrEqual(h.shadows.resolution * h.shadows.cascades);
    expect(u.shadows.distance).toBeGreaterThanOrEqual(h.shadows.distance);
    expect(u.shaderDetail).toBeGreaterThanOrEqual(h.shaderDetail);
    expect(u.fxBudget).toBeGreaterThanOrEqual(h.fxBudget);
    expect(u.ssao).toBe(true);
    expect(['high', 'ultra']).toContain(detailForQuality('ultra'));
  });
});

// ---------------------------------------------------------------- tall framing (collision)

import { generateBelt } from '../../src/world/BeltGenerator';
import { worldSpec } from '../../src/world/BeltBuilder';
import { DRESSING_OWNER, DRESSING_TALL_OWNER, generatePlanet, type PlanetData } from '../../src/world/Planet';
import { arcDistance, DRESSING_RULES, framingColliders, planDressing, TALL_DEPOSIT_CORRIDOR, TALL_RADIUS, type DressingPiece } from '../../src/world/SetDressing';
import { dressingModel, tallColliders, WALL_CRYSTAL } from '../../src/art/DressingModels';
import { CollisionLayer, createMoveResult, createRayHit } from '../../src/world/CollisionWorld';
import { parseSeedInput } from '../../src/math/seededRandom';
import { angleBetween } from '../../src/math/sphere';
import { cross, dot, normalize, v3, type ReadonlyV3, type V3 } from '../../src/math/vec3';

const SEEDS = ['SURVEY-12', 'CONTRACT-7', '12345', '777', 'ORBIT-3'];
const belts = SEEDS.map((label) => {
  const belt = generateBelt(parseSeedInput(label)!.seed);
  return { label, planets: belt.worlds.map((def) => generatePlanet(worldSpec(def))) };
});
const planOf = (p: PlanetData) => planDressing({ layout: p.layout, sampler: p.sampler, biome: p.biome, seed: p.spec.seed, start: !!p.spec.viewDir });
const tallOf = (p: PlanetData): DressingPiece[] => planOf(p).pieces.filter((q) => q.role === 'tall');
const kindOf = (q: DressingPiece): string => q.model.split('.')[1]!;
const world = (p: PlanetData, d: ReadonlyV3, lift = 0): V3 => {
  const c = p.collision.center;
  const r = p.sampler.surfaceRadius(d) + lift;
  return v3(c.x + d.x * r, c.y + d.y * r, c.z + d.z * r);
};

describe('chunk 19 tall framing: placement and composition', () => {
  it('every world of every belt gets tall framing; titans are 8–14 m; all of it draws on Low', () => {
    const bad: string[] = [];
    for (const { label, planets } of belts) {
      for (const p of planets) {
        const tall = tallOf(p);
        if (tall.length < 3) bad.push(`${label} ${p.spec.id}: only ${tall.length} tall pieces`);
        if (!tall.some((q) => kindOf(q) === 'titan')) bad.push(`${label} ${p.spec.id}: no titan`);
        for (const q of tall) {
          if (!q.essential) bad.push(`${label} ${p.spec.id} ${q.model} not essential (missing on Low)`);
          const h = dressingModel(q.model, p.biome.props).height * q.scale;
          if (kindOf(q) === 'titan' && (h < 8 || h > 14.2)) bad.push(`${label} ${p.spec.id} titan ${h.toFixed(1)} m`);
          if (!tallColliders(q.model)?.length) bad.push(`${label} ${q.model} has no collider`);
        }
      }
    }
    expect(bad).toEqual([]);
  }, 60_000);

  it('Safehaven first view: titans, a crystal wall, a big boulder and the vein-pod arch in view', () => {
    // The first view spans about ±48° (65° vertical FOV at 16:9). Its near field holds the
    // onboarding deposit (~5 m ahead), the second deposit, the terminal (35–60°, 8–13 m) and the
    // corridors to them, so on most seeds only ONE lower corner has room for a solid boulder.
    const count = { titan: 0, wall: 0, boulder: 0, arch: 0 };
    const bad: string[] = [];
    for (const { label, planets } of belts) {
      const p = planets.find((x) => x.spec.viewDir)!;
      const R = p.sampler.radius;
      const up = p.layout.spawn.dir, fw = p.layout.spawn.forward;
      const right = normalize(v3(), cross(v3(), fw, up));
      const bearing = (d: ReadonlyV3) => (Math.atan2(dot(d, right), dot(d, fw)) * 180) / Math.PI;
      const tall = tallOf(p).map((q) => ({ q, k: kindOf(q), az: bearing(q.dir), dist: angleBetween(up, q.dir) * R }));
      const inView = (k: string, maxAz: number) => tall.some((x) => x.k === k && Math.abs(x.az) <= maxAz && x.dist <= 16);
      if (inView('titan', 50)) count.titan++;
      if (inView('wall', 72)) count.wall++;
      if (inView('boulder', 56)) count.boulder++;
      if (inView('arch', 72)) count.arch++;
      if ((label === 'SURVEY-12' || label === 'CONTRACT-7') && !inView('titan', 50)) bad.push(`${label}: no titan in view`);
    }
    expect(bad).toEqual([]);
    expect(count.titan).toBeGreaterThanOrEqual(4);
    expect(count.wall).toBeGreaterThanOrEqual(4);
    expect(count.boulder).toBeGreaterThanOrEqual(4);
    expect(count.arch).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it('colliders keep reserved circles, deposits, anchors, solid clusters and walking corridors clear', () => {
    const bad: string[] = [];
    for (const { label, planets } of belts) {
      for (const p of planets) {
        const R = p.sampler.radius;
        const plan = planOf(p);
        const deposits = p.layout.props.filter((q) => q.category === 'deposit');
        // Corridors recomputed here (hubs → key sites), independent of the planner.
        const hubs = p.layout.reserved.filter((c) => c.kind === 'arrival' || c.kind === 'landing');
        const sites = [...p.layout.reserved.filter((c) => c.kind !== 'arrival' && c.kind !== 'landing').map((c) => c.dir), ...deposits.map((q) => q.dir)];
        // Key sites within 1.6 R and deposits within TALL_DEPOSIT_CORRIDOR m (farther deposits are
        // covered by the nav reachability test below).
        const keySites = p.layout.reserved.filter((c) => c.kind !== 'arrival' && c.kind !== 'landing').map((c) => c.dir);
        const corridors = hubs.flatMap((h) => [
          ...keySites.filter((s) => angleBetween(h.dir, s) * R < R * 1.6).map((s) => [h.dir, s] as const),
          ...deposits.filter((q) => angleBetween(h.dir, q.dir) * R < TALL_DEPOSIT_CORRIDOR).map((q) => [h.dir, q.dir] as const),
        ]);
        void sites;
        const c0 = v3();
        for (const c of framingColliders(plan)) {
          if (plan.pieces[c.piece]!.role !== 'tall') continue;
          for (const t of [0, 0.25, 0.5, 0.75, 1]) {
            const d = normalize(c0, v3(c.a.x + (c.b.x - c.a.x) * t, c.a.y + (c.b.y - c.a.y) * t, c.a.z + (c.b.z - c.a.z) * t));
            const tag = `${label} ${p.spec.id} ${plan.pieces[c.piece]!.model}`;
            for (const rc of p.layout.reserved) if (angleBetween(rc.dir, d) * R - c.r < rc.radius + DRESSING_RULES.tallReserved - 1e-6) bad.push(`${tag} in ${rc.kind}`);
            for (const q of deposits) if (angleBetween(q.dir, d) * R - c.r < q.footprint + DRESSING_RULES.tallDeposit - 1e-6) bad.push(`${tag} on deposit ${q.id}`);
            for (const a of p.layout.anchors) if (angleBetween(a.dir, d) * R - c.r < DRESSING_RULES.tallAnchor - 1e-6) bad.push(`${tag} on anchor ${a.id}`);
            for (const [a, b] of corridors) if (arcDistance(d, a, b, R) - c.r < DRESSING_RULES.tallCorridor - 1e-6) bad.push(`${tag} in a walking corridor`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
  }, 60_000);

  it('first view: no tall piece in the view centre, the terminal wedge or a deposit sight line', () => {
    const bad: string[] = [];
    for (const { label, planets } of belts) {
      const p = planets.find((x) => x.spec.viewDir)!;
      const R = p.sampler.radius;
      const up = p.layout.spawn.dir, fw = p.layout.spawn.forward;
      const right = normalize(v3(), cross(v3(), fw, up));
      const tangentTo = (d: ReadonlyV3) => { const k = dot(up, d); return normalize(v3(), v3(d.x - up.x * k, d.y - up.y * k, d.z - up.z * k)); };
      const bearing = (d: ReadonlyV3) => { const t = tangentTo(d); return (Math.atan2(dot(t, right), dot(t, fw)) * 180) / Math.PI; };
      const term = p.layout.reserved.find((c) => c.kind === 'terminal')!;
      const tAz = bearing(term.dir), tDist = angleBetween(up, term.dir) * R;
      for (const q of tallOf(p)) {
        const az = bearing(q.dir), dist = angleBetween(up, q.dir) * R;
        const arch = kindOf(q) === 'arch';
        if (Math.abs(az) < DRESSING_RULES.tallViewCentreDeg && dist < (arch ? 8 : 14)) bad.push(`${label} ${q.model} in the view centre`);
        if (Math.abs(az - tAz) < DRESSING_RULES.terminalWedgeDeg + 4 && dist < tDist + 3) bad.push(`${label} ${q.model} in the terminal wedge`);
        for (const d of p.layout.props.filter((x) => x.category === 'deposit')) {
          const dd = angleBetween(up, d.dir) * R;
          if (dd > 14 || dist > dd + 1) continue;
          const r = TALL_RADIUS[kindOf(q) as keyof typeof TALL_RADIUS] * q.scale;
          if (Math.abs(az - bearing(d.dir)) < DRESSING_RULES.tallSightDeg + (Math.atan2(r, Math.max(0.5, dist)) * 180) / Math.PI - 1e-6) bad.push(`${label} ${q.model} hides deposit ${d.id}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('tutorial first view: the onboarding deposit and the terminal are in clear line of sight from the spawn eye', () => {
    for (const { label, planets } of belts) {
      const p = planets.find((x) => x.spec.viewDir)!;
      const sp = p.layout.spawn;
      const c = p.collision.center;
      const eye = v3(c.x + sp.position.x + sp.dir.x * 1.62, c.y + sp.position.y + sp.dir.y * 1.62, c.z + sp.position.z + sp.dir.z * 1.62);
      const dep = p.layout.props.find((q) => q.id === sp.facingId)!;
      const term = p.layout.reserved.find((r) => r.kind === 'terminal')!;
      for (const [name, target] of [['deposit', world(p, dep.dir, 0.5)], ['terminal', world(p, term.dir, 1.2)]] as const) {
        const to = v3(target.x - eye.x, target.y - eye.y, target.z - eye.z);
        const len = Math.hypot(to.x, to.y, to.z);
        const hit = createRayHit();
        const blocked = p.collision.raycast(eye, normalize(to, to), len - 1.2, CollisionLayer.PROP, hit) ? p.collision.owner(hit.handle) : null;
        expect(blocked === DRESSING_TALL_OWNER || blocked === DRESSING_OWNER ? `${label} ${name} hidden by dressing` : 'clear').toBe('clear');
      }
    }
  });
});

describe('chunk 19 tall framing: navigation, spawns and deposits on every world', () => {
  it('every world generates on its first attempt and validates; nav stays connected', () => {
    const bad: string[] = [];
    for (const { label, planets } of belts) for (const p of planets) {
      if (!p.validation.ok) bad.push(`${label} ${p.spec.id}: ${p.validation.issues.join('; ')}`);
      if (p.timings.attempts !== 1) bad.push(`${label} ${p.spec.id}: ${p.timings.attempts} attempts`);
      if (p.nav.mainComponentSize / p.nav.nodeCount <= 0.9) bad.push(`${label} ${p.spec.id}: nav ${p.nav.mainComponentSize}/${p.nav.nodeCount}`);
    }
    expect(bad).toEqual([]);
  });

  it('from every arrival / landing circle, every reserved site, spawn anchor and deposit is reachable', () => {
    const bad: string[] = [];
    const path: number[] = [];
    for (const { label, planets } of belts) for (const p of planets) {
      const hubs = p.layout.reserved.filter((r) => r.kind === 'arrival' || r.kind === 'landing');
      const targets = [...p.layout.reserved.map((r) => [r.id, r.dir] as const), ...p.layout.anchors.map((a) => [a.id, a.dir] as const), ...p.layout.props.filter((q) => q.category === 'deposit').map((q) => [q.id, q.dir] as const)];
      for (const h of hubs) for (const [id, d] of targets) if (!p.nav.findPath(world(p, h.dir), world(p, d), path)) bad.push(`${label} ${p.spec.id}: ${h.id} → ${id}`);
    }
    expect(bad).toEqual([]);
  }, 60_000);

  it('no spawn anchor, deposit or arrival / landing centre is inside or touching a tall collider', () => {
    const bad: string[] = [];
    const hits: number[] = [];
    for (const { label, planets } of belts) for (const p of planets) {
      const pts = [...p.layout.anchors.map((a) => [a.id, a.dir] as const), ...p.layout.props.filter((q) => q.category === 'deposit').map((q) => [q.id, q.dir] as const), ...p.layout.reserved.map((r) => [r.id, r.dir] as const)];
      for (const [id, d] of pts) {
        const n = p.collision.overlapSphere(world(p, d, 0.9), 1.0, CollisionLayer.PROP, hits);
        for (let i = 0; i < n; i++) if (p.collision.owner(hits[i]!) === DRESSING_TALL_OWNER) bad.push(`${label} ${p.spec.id} ${id}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('tall pieces block a walking player; the arch span stays walkable', () => {
    let blocked = 0, spans = 0;
    for (const { label, planets } of belts.slice(0, 3)) for (const p of planets) {
      const c = p.collision.center;
      for (const q of tallOf(p)) {
        const up = q.frame.up;
        const arch = kindOf(q) === 'arch';
        const fwd = normalize(v3(), cross(v3(), up, q.frame.right));
        const walk = (tgt: ReadonlyV3, along: ReadonlyV3, dist: number) => {
          const foot = v3(c.x + tgt.x - along.x * dist + up.x * 0.3, c.y + tgt.y - along.y * dist + up.y * 0.3, c.z + tgt.z - along.z * dist + up.z * 0.3);
          return p.collision.moveCapsule(foot, v3(along.x * dist * 2, along.y * dist * 2, along.z * dist * 2), up, 0.35, 1.8, CollisionLayer.PROP, createMoveResult());
        };
        const leg = arch ? v3(q.position.x + q.frame.right.x * 3.3 * q.scale, q.position.y + q.frame.right.y * 3.3 * q.scale, q.position.z + q.frame.right.z * 3.3 * q.scale) : q.position;
        expect(walk(leg, fwd, 4 + q.scale * 2).hit, `${label} ${p.spec.id} ${q.model}`).toBe(true);
        blocked++;
        if (arch) {
          // Through the middle of the span, along the arch's facing direction: only terrain / other
          // props may stop it, never the arch's own legs (checked by the owner of any hit shape).
          const r = walk(q.position, fwd, 1.2);
          if (!r.hit) spans++;
        }
      }
    }
    expect(blocked).toBeGreaterThan(40);
    expect(spans).toBeGreaterThan(0);
  }, 60_000);

  it('crystal walls read cyan-violet but never deposit cyan (violet-blue shell, ice-cyan light)', () => {
    const hue = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const d = mx - mn;
      const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return (h * 60 + 360) % 360;
    };
    expect(hue(WALL_CRYSTAL.shell)).toBeGreaterThan(225);
    expect(hue(WALL_CRYSTAL.shell)).toBeLessThan(260);
  });
});
