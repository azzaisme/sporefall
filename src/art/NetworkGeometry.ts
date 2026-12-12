/**
 * Pure (GPU-free) geometry for the fungal network strands (spec §12.3 "interplanetary threads",
 * §12.4): one braided, tapered, curved strand bundle per belt edge, rooted into both worlds with
 * splayed surface roots. Strands avoid every other world's real extent and rise clear of their
 * own worlds' props; an edge whose curve cannot be routed cleanly is skipped ("where composition
 * permits"). Vertex alpha stores t ∈ [0, 1] along the edge (a → b) for the shader pulse.
 */
import type { WorldId } from '../config/world';
import { hashString } from '../math/seededRandom';
import { angleBetween, offsetDirection, tangentBasis } from '../math/sphere';
import { cross, length, normalize, set, sub, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { BeltLayout } from '../world/BeltGenerator';
import { worldExtent } from '../world/BeltValidator';
import type { PlanetSurvey } from '../world/Planet';
import type { MeshData } from '../world/PlanetGeometry';
import { tube } from './BiomeModels';
import { GeoBuilder, mixColor, rgb, type P3, type RGBA } from './GeoBuilder';

export interface StrandGeometry {
  readonly edgeId: string;
  readonly a: WorldId;
  readonly b: WorldId;
  /** Null when the edge has no strand (no clean route). */
  readonly mesh: MeshData | null;
  /** Soft outer sheath (additive glow) that keeps the strand readable from the belt overview. */
  readonly glow?: MeshData | null;
  /** Curve samples (world space) for tests/diagnostics. */
  readonly samples: readonly V3[];
  /** Closest approach of the curve to any other world's real surface (m). */
  readonly clearance: number;
  readonly skipped?: string;
}

const SAMPLES = 56;
const STRAND_BODY = rgb('#7a3a86');
const STRAND_GLOW = rgb('#d45ba8');
const ROOT_DARK = rgb('#3a1d3c');

function bezier3(p0: ReadonlyV3, p1: ReadonlyV3, p2: ReadonlyV3, p3: ReadonlyV3, t: number, out: V3): V3 {
  const s = 1 - t;
  const a = s * s * s, b = 3 * s * s * t, c = 3 * s * t * t, d = t * t * t;
  return set(out, p0.x * a + p1.x * b + p2.x * c + p3.x * d, p0.y * a + p1.y * b + p2.y * c + p3.y * d, p0.z * a + p1.z * b + p2.z * c + p3.z * d);
}

/** Pick a root direction near the launch direction, clear of the world's reserved circles. */
function rootDir(planet: PlanetSurvey, launch: ReadonlyV3, side: ReadonlyV3, seed: number): V3 {
  const R = planet.spec.radius;
  let best = normalize(v3(), launch);
  let bestScore = -Infinity;
  const t1 = v3();
  const t2 = v3();
  tangentBasis(launch, t1, t2);
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2 + (seed % 7) * 0.1;
    const tv = set(v3(), t1.x * Math.cos(ang) + t2.x * Math.sin(ang), t1.y * Math.cos(ang) + t2.y * Math.sin(ang), t1.z * Math.cos(ang) + t2.z * Math.sin(ang));
    for (const dist of [6.5, 8.5]) {
      const d = offsetDirection(launch, tv, dist, R, v3());
      let clear = Infinity;
      for (const rc of planet.layout.reserved) clear = Math.min(clear, angleBetween(rc.dir, d) * R - rc.radius);
      // Prefer the strand's side of the corridor and clearance from pads/landings.
      const sideBias = tv.x * side.x + tv.y * side.y + tv.z * side.z;
      const score = Math.min(clear, 6) + sideBias * 2;
      if (score > bestScore) {
        bestScore = score;
        best = d;
      }
    }
  }
  return best;
}

function surfacePoint(planet: PlanetSurvey, dir: ReadonlyV3, lift: number, out: V3): V3 {
  const c = planet.spec.center;
  const r = planet.sampler.surfaceRadius(dir) + lift;
  return set(out, c.x + dir.x * r, c.y + dir.y * r, c.z + dir.z * r);
}

/** Pure strand geometry for every belt edge. */
export function buildNetworkGeometry(belt: BeltLayout, planets: ReadonlyMap<WorldId, PlanetSurvey>): StrandGeometry[] {
  const extents = new Map<WorldId, number>();
  for (const [id, p] of planets) extents.set(id, worldExtent(p));
  const out: StrandGeometry[] = [];
  for (const e of belt.edges) {
    const A = planets.get(e.a);
    const B = planets.get(e.b);
    const wa = belt.worlds.find((w) => w.id === e.a);
    const wb = belt.worlds.find((w) => w.id === e.b);
    if (!A || !B || !wa || !wb) {
      out.push({ edgeId: e.id, a: e.a, b: e.b, mesh: null, samples: [], clearance: 0, skipped: 'world missing' });
      continue;
    }
    const seed = hashString(`strand.${belt.seed}.${e.id}`);
    const ab = normalize(v3(), sub(v3(), wb.center, wa.center));
    const ref = Math.abs(ab.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0);
    const side0 = normalize(v3(), cross(v3(), ab, ref));
    let result: StrandGeometry | null = null;
    // Try both sides of the corridor with decreasing bow until the curve is clean.
    const signs = seed & 1 ? [1, -1] : [-1, 1];
    for (const bowK of [0.11, 0.07, 0.03]) {
      for (const sgn of signs) {
        const side = set(v3(), side0.x * sgn, side0.y * sgn, side0.z * sgn);
        const linkA = wa.links.find((l) => l.to === e.b);
        const linkB = wb.links.find((l) => l.to === e.a);
        if (!linkA || !linkB) continue;
        const da = rootDir(A, linkA.launchDir, side, seed);
        const db = rootDir(B, linkB.launchDir, side, seed >>> 3);
        const p0 = surfacePoint(A, da, -0.15, v3());
        const p3 = surfacePoint(B, db, -0.15, v3());
        const L = length(sub(v3(), p3, p0));
        const bow = L * bowK;
        const p1 = v3(p0.x + da.x * L * 0.3 + side.x * bow, p0.y + da.y * L * 0.3 + side.y * bow, p0.z + da.z * L * 0.3 + side.z * bow);
        const p2 = v3(p3.x + db.x * L * 0.3 + side.x * bow, p3.y + db.y * L * 0.3 + side.y * bow, p3.z + db.z * L * 0.3 + side.z * bow);
        const samples: V3[] = [];
        let clearance = Infinity;
        let ok = true;
        for (let i = 0; i <= SAMPLES; i++) {
          const t = i / SAMPLES;
          const q = bezier3(p0, p1, p2, p3, t, v3());
          samples.push(q);
          for (const w of belt.worlds) {
            const ext = extents.get(w.id) ?? w.clearanceRadius;
            const d = Math.hypot(q.x - w.center.x, q.y - w.center.y, q.z - w.center.z) - ext;
            if (w.id === e.a || w.id === e.b) {
              // Leaving / entering its own world: must rise clear of props quickly.
              const own = w.id === e.a ? t : 1 - t;
              if (own > 0.12 && d < 1) ok = false;
            } else {
              clearance = Math.min(clearance, d);
              if (d < 4) ok = false;
            }
          }
        }
        if (!ok) continue;
        result = { edgeId: e.id, a: e.a, b: e.b, mesh: strandMesh(A, B, da, db, samples, seed), glow: glowMesh(samples), samples, clearance };
        break;
      }
      if (result) break;
    }
    out.push(result ?? { edgeId: e.id, a: e.a, b: e.b, mesh: null, samples: [], clearance: 0, skipped: 'no clean route' });
  }
  return out;
}

/** Additive sheath around the braid: wide over the void, pinched into the roots. Alpha = t. */
function glowMesh(samples: readonly V3[]): MeshData {
  const g = new GeoBuilder();
  const n = samples.length;
  const pts: P3[] = [];
  const radii: number[] = [];
  const cols: RGBA[] = [];
  for (let i = 1; i < n - 1; i++) {
    const t = i / (n - 1);
    const q = samples[i] as V3;
    const env = Math.sin(Math.PI * t);
    pts.push([q.x, q.y, q.z]);
    radii.push(0.25 + 0.75 * Math.min(1, env * 1.6));
    const c = mixColor(STRAND_GLOW, STRAND_BODY, 0.25);
    cols.push([c[0], c[1], c[2], Math.round(t * 255)]);
  }
  tube(g, { pts, radii, colors: cols, seg: 6 });
  return g.build();
}

function strandMesh(A: PlanetSurvey, B: PlanetSurvey, da: ReadonlyV3, db: ReadonlyV3, samples: readonly V3[], seed: number): MeshData {
  const g = new GeoBuilder();
  const n = samples.length;
  // Frame along the curve for the twist offsets.
  const tangents: V3[] = samples.map((_, i) => normalize(v3(), sub(v3(), samples[Math.min(n - 1, i + 1)] as V3, samples[Math.max(0, i - 1)] as V3)));
  const t0 = tangents[0] as V3;
  let u = normalize(v3(), cross(v3(), t0, Math.abs(t0.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0)));
  const frames: { u: V3; w: V3 }[] = [];
  for (let i = 0; i < n; i++) {
    const t = tangents[i] as V3;
    const k = u.x * t.x + u.y * t.y + u.z * t.z;
    u = normalize(v3(), set(v3(), u.x - t.x * k, u.y - t.y * k, u.z - t.z * k));
    frames.push({ u, w: cross(v3(), t, u) });
  }
  const alpha = (t: number): number => Math.round(t * 255);
  const strands = [
    { phase: 0, off: 0.3, r: 0.15, tint: 0.85 },
    { phase: Math.PI, off: 0.3, r: 0.13, tint: 0.65 },
    { phase: Math.PI * 0.5, off: 0.52, r: 0.06, tint: 1 },
  ];
  const turns = 2.5 + (seed % 5) * 0.3;
  for (const s of strands) {
    const pts: P3[] = [];
    const radii: number[] = [];
    const cols: RGBA[] = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const env = Math.sin(Math.PI * t); // braid converges into the roots
      const a = s.phase + t * Math.PI * 2 * turns;
      const f = frames[i] as { u: V3; w: V3 };
      const q = samples[i] as V3;
      const o = s.off * env;
      pts.push([q.x + (f.u.x * Math.cos(a) + f.w.x * Math.sin(a)) * o, q.y + (f.u.y * Math.cos(a) + f.w.y * Math.sin(a)) * o, q.z + (f.u.z * Math.cos(a) + f.w.z * Math.sin(a)) * o]);
      // Thick where it roots, slender over the void.
      radii.push(s.r * (1 + 1.2 * (1 - env) ** 2));
      const c = mixColor(STRAND_BODY, STRAND_GLOW, s.tint * (0.35 + 0.4 * env));
      cols.push([c[0], c[1], c[2], alpha(t)]);
    }
    tube(g, { pts, radii, colors: cols, seg: 6 });
  }
  // Spore nodules along the bundle (organic beads that catch the pulse), denser mid-span.
  for (let i = 4; i < n - 4; i += 3 + (seed + i) % 3) {
    const t = i / (n - 1);
    const q = samples[i] as V3;
    const f = frames[i] as { u: V3; w: V3 };
    const a = (seed % 13) * 0.7 + i * 1.9;
    const o = 0.32 * Math.sin(Math.PI * t);
    const c: P3 = [q.x + (f.u.x * Math.cos(a) + f.w.x * Math.sin(a)) * o, q.y + (f.u.y * Math.cos(a) + f.w.y * Math.sin(a)) * o, q.z + (f.u.z * Math.cos(a) + f.w.z * Math.sin(a)) * o];
    const r = 0.16 + 0.12 * (((seed >>> (i % 16)) & 3) / 3);
    const col = mixColor(STRAND_BODY, STRAND_GLOW, 0.85);
    const tan = tangents[i] as V3;
    const pts: P3[] = [[c[0] - tan.x * r * 1.4, c[1] - tan.y * r * 1.4, c[2] - tan.z * r * 1.4], c, [c[0] + tan.x * r * 1.4, c[1] + tan.y * r * 1.4, c[2] + tan.z * r * 1.4]];
    tube(g, { pts, radii: [0.02, r, 0.02], colors: pts.map(() => [col[0], col[1], col[2], alpha(t)] as RGBA), seg: 6 });
  }
  // Splayed surface roots anchoring each end.
  const roots = (planet: PlanetSurvey, dir: ReadonlyV3, tEdge: number, rs: number): void => {
    const t1 = v3();
    const t2 = v3();
    tangentBasis(dir, t1, t2);
    const count = 5;
    for (let k = 0; k < count; k++) {
      const ang = (k / count) * Math.PI * 2 + (rs % 11) * 0.21;
      const tv = set(v3(), t1.x * Math.cos(ang) + t2.x * Math.sin(ang), t1.y * Math.cos(ang) + t2.y * Math.sin(ang), t1.z * Math.cos(ang) + t2.z * Math.sin(ang));
      const len = 2.4 + ((rs >>> k) % 5) * 0.4;
      const pts: P3[] = [];
      const radii: number[] = [];
      const cols: RGBA[] = [];
      for (let i = 0; i <= 6; i++) {
        const s = (i / 6) * len;
        const d = offsetDirection(dir, tv, s, planet.spec.radius, v3());
        const q = surfacePoint(planet, d, 0.22 - (i / 6) * 0.42, v3());
        pts.push([q.x, q.y, q.z]);
        radii.push(0.3 * (1 - i / 7) + 0.03);
        const c = mixColor(STRAND_BODY, ROOT_DARK, i / 6);
        cols.push([c[0], c[1], c[2], alpha(tEdge)]);
      }
      tube(g, { pts, radii, colors: cols, seg: 5 });
    }
  };
  roots(A, da, 0, seed);
  roots(B, db, 1, seed >>> 5);
  return g.build();
}

