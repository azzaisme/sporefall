/**
 * U03 Geometry (terrain part) + U01 partial (terrain determinism): TerrainSampler and the planet
 * render mesh built from it.
 */
import { describe, expect, it } from 'vitest';
import { BIOMES, type TerrainShape } from '../../src/config/biomes';
import { WORLD_TEMPLATES } from '../../src/config/world';
import { fibonacciDirection, tangentBasis } from '../../src/math/sphere';
import { cross, dot, length, normalize, sub, v3, type V3 } from '../../src/math/vec3';
import {
  buildPlanetGeometry,
  cubeFaceDirection,
  geodesicSphere,
  geodesicTriangleCount,
  highLodFrequency,
  PLANET_LOD_LOW,
  MICRO_RELIEF,
} from '../../src/world/PlanetGeometry';
import { TerrainSampler } from '../../src/world/TerrainSampler';

const S = BIOMES.S!;

function sampler(seed: number, shape: TerrainShape = S.terrain, radius = 18): TerrainSampler {
  return new TerrainSampler({ radius, seed, shape });
}

/** Directions that stress poles, axes and cube-face seams/corners. */
function edgeCaseDirections(): V3[] {
  const out: V3[] = [];
  const axes: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (const [x, y, z] of axes) {
    out.push(v3(x, y, z));
    for (const e of [1e-9, 1e-6, 1e-3]) out.push(normalize(v3(), v3(x + e, y + e, z - e)));
  }
  // Cube-face edges and corners (a, b = ±1) on all faces, plus tiny offsets across the seam.
  for (let f = 0; f < 6; f++) {
    for (const a of [-1, -0.999999, 0, 0.999999, 1]) {
      for (const b of [-1, 1, 0.5, -0.5]) {
        out.push(cubeFaceDirection(f, a, b, v3()));
        out.push(cubeFaceDirection(f, b, a, v3()));
      }
    }
  }
  return out;
}

describe('TerrainSampler', () => {
  it('is deterministic per seed and varies between seeds', () => {
    const a = sampler(1234);
    const b = sampler(1234);
    const c = sampler(1235);
    const d = v3();
    let diff = 0;
    for (let i = 0; i < 2000; i++) {
      fibonacciDirection(i, 2000, d);
      expect(a.surfaceRadius(d)).toBe(b.surfaceRadius(d));
      diff = Math.max(diff, Math.abs(a.surfaceRadius(d) - c.surfaceRadius(d)));
    }
    expect(diff).toBeGreaterThan(0.3);
  });

  it('radius and normal are finite everywhere, including poles and cube-face seams', () => {
    for (const seed of [1, 99, 0xffffffff]) {
      const s = sampler(seed);
      const n = v3();
      const dirs = edgeCaseDirections();
      const d = v3();
      for (let i = 0; i < 5000; i++) dirs.push(fibonacciDirection(i, 5000, d) && v3(d.x, d.y, d.z));
      for (const dir of dirs) {
        const r = s.surfaceRadius(dir);
        expect(Number.isFinite(r)).toBe(true);
        expect(r).toBeGreaterThanOrEqual(s.minRadius);
        expect(r).toBeLessThanOrEqual(s.maxRadius);
        s.surfaceNormal(dir, n);
        expect(Number.isFinite(n.x) && Number.isFinite(n.y) && Number.isFinite(n.z)).toBe(true);
        expect(length(n)).toBeCloseTo(1, 6);
        expect(dot(n, dir)).toBeGreaterThan(0.2); // outward-facing
      }
    }
  });

  it('has no pole or seam divergence: nearby directions give nearby radii and normals', () => {
    const s = sampler(77);
    const n0 = v3();
    const n1 = v3();
    for (const dir of edgeCaseDirections()) {
      const t1 = v3();
      const t2 = v3();
      tangentBasis(dir, t1, t2);
      for (const t of [t1, t2]) {
        const near = normalize(v3(), v3(dir.x + t.x * 1e-4, dir.y + t.y * 1e-4, dir.z + t.z * 1e-4)); // ~2 mm away
        expect(Math.abs(s.surfaceRadius(dir) - s.surfaceRadius(near))).toBeLessThan(0.01);
        s.surfaceNormal(dir, n0);
        s.surfaceNormal(near, n1);
        expect(dot(n0, n1)).toBeGreaterThan(0.999);
      }
    }
  });

  it('normal matches an independent finite-difference tangent plane', () => {
    const s = sampler(4242);
    const n = v3();
    const d = v3();
    const p0 = v3();
    const p1 = v3();
    let worst = 0;
    for (let i = 0; i < 1500; i++) {
      fibonacciDirection(i, 1500, d);
      s.surfaceNormal(d, n);
      // Random-ish tangent directions (not the sampler's own basis).
      const ang = i * 2.399;
      const t1 = v3();
      const t2 = v3();
      tangentBasis(d, t1, t2);
      const tx = t1.x * Math.cos(ang) + t2.x * Math.sin(ang);
      const ty = t1.y * Math.cos(ang) + t2.y * Math.sin(ang);
      const tz = t1.z * Math.cos(ang) + t2.z * Math.sin(ang);
      const h = 0.02 / 18;
      s.surfacePoint(normalize(v3(), v3(d.x + tx * h, d.y + ty * h, d.z + tz * h)), p0);
      s.surfacePoint(normalize(v3(), v3(d.x - tx * h, d.y - ty * h, d.z - tz * h)), p1);
      const chord = normalize(v3(), sub(v3(), p0, p1));
      worst = Math.max(worst, Math.abs(dot(chord, n)));
    }
    // |cos| between any surface tangent and the normal must be ~0 (≤ ~1.1° error).
    expect(worst).toBeLessThan(0.02);
  });

  it('heights follow the spec ranges: rolling 0.6–1.5 m relief and ridges ≤ 2.2 m', () => {
    for (const key of Object.keys(BIOMES)) {
      const b = BIOMES[key]!;
      const t = b.terrain;
      expect(t.amplitude).toBeGreaterThanOrEqual(0.6);
      expect(t.amplitude).toBeLessThanOrEqual(1.5);
      expect(t.ridgeMax).toBeLessThanOrEqual(2.2);
      const s = sampler(9, t);
      const d = v3();
      let max = -Infinity;
      let min = Infinity;
      for (let i = 0; i < 20000; i++) {
        const h = s.height(fibonacciDirection(i, 20000, d));
        max = Math.max(max, h);
        min = Math.min(min, h);
      }
      expect(max).toBeLessThanOrEqual(2.2);
      expect(max - min).toBeGreaterThan(1.2); // not a smooth ball
    }
  });

  it('flattens reserved circles (masks) to walkable level ground', () => {
    const base = sampler(31);
    const dir = normalize(v3(), v3(0.3, 0.8, -0.5));
    const s = base.withMasks([{ dir, radius: 6, blend: 3 }]);
    const t1 = v3();
    const t2 = v3();
    tangentBasis(dir, t1, t2);
    const h0 = s.height(dir);
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * Math.PI * 2;
      const r = ((k % 8) / 8) * 5.5; // inside the 6 m core
      const ang = r / 18;
      const p = normalize(v3(), v3(dir.x + (t1.x * Math.cos(a) + t2.x * Math.sin(a)) * ang, dir.y + (t1.y * Math.cos(a) + t2.y * Math.sin(a)) * ang, dir.z + (t1.z * Math.cos(a) + t2.z * Math.sin(a)) * ang));
      expect(Math.abs(s.height(p) - h0)).toBeLessThan(1e-9);
      expect(s.slopeDeg(p)).toBeLessThan(3);
    }
  });
});

describe('Planet mesh', () => {
  it('geodesic topology is watertight (every edge shared by exactly two triangles) with no duplicate vertices on seams', () => {
    for (const f of [PLANET_LOD_LOW, 32]) {
      const { dirs, indices } = geodesicSphere(f);
      expect(indices.length / 3).toBe(geodesicTriangleCount(f));
      expect(dirs.length / 3).toBe(10 * f * f + 2);
      const edges = new Map<string, number>();
      for (let t = 0; t < indices.length; t += 3) {
        for (let k = 0; k < 3; k++) {
          const a = indices[t + k]!;
          const b = indices[t + ((k + 1) % 3)]!;
          const key = a < b ? `${a}_${b}` : `${b}_${a}`;
          edges.set(key, (edges.get(key) ?? 0) + 1);
        }
      }
      for (const c of edges.values()) expect(c).toBe(2);
    }
  });

  // Detail pass (owner: "increase the polygon count for everything"): budgets raised 4×.
  it('LOD triangle budgets: high ~60k–90k on Safehaven (scaled with radius), low 6k–9k', () => {
    expect(geodesicTriangleCount(highLodFrequency(18))).toBeGreaterThanOrEqual(60_000);
    expect(geodesicTriangleCount(highLodFrequency(18))).toBeLessThanOrEqual(90_000);
    expect(geodesicTriangleCount(PLANET_LOD_LOW)).toBeGreaterThanOrEqual(6000);
    expect(geodesicTriangleCount(PLANET_LOD_LOW)).toBeLessThanOrEqual(9000);
  });

  it('every render vertex (both LODs) lies on the collision height function (within the visual micro-relief)', () => {
    const s = sampler(555).withMasks([{ dir: v3(0, 1, 0), radius: 6, blend: 3 }]);
    for (const f of [highLodFrequency(18), PLANET_LOD_LOW]) {
      const g = buildPlanetGeometry(s, S.strata, f);
      const d = v3();
      for (let i = 0; i < g.positions.length; i += 3) {
        const p = v3(g.positions[i]!, g.positions[i + 1]!, g.positions[i + 2]!);
        const r = length(p);
        normalize(d, p);
        expect(Math.abs(r - s.surfaceRadius(d))).toBeLessThanOrEqual(MICRO_RELIEF + 1e-4);
      }
      // Normals unit & outward, colours opaque.
      for (let i = 0; i < g.normals.length; i += 3) {
        const n = v3(g.normals[i]!, g.normals[i + 1]!, g.normals[i + 2]!);
        expect(length(n)).toBeCloseTo(1, 4);
        expect(dot(n, normalize(v3(), v3(g.positions[i]!, g.positions[i + 1]!, g.positions[i + 2]!)))).toBeGreaterThan(0);
      }
    }
  });

  it('triangles face outward', () => {
    const g = buildPlanetGeometry(sampler(8), S.strata, PLANET_LOD_LOW);
    const P = (i: number): V3 => v3(g.positions[i * 3]!, g.positions[i * 3 + 1]!, g.positions[i * 3 + 2]!);
    for (let t = 0; t < g.indices.length; t += 3) {
      const a = P(g.indices[t]!);
      const b = P(g.indices[t + 1]!);
      const c = P(g.indices[t + 2]!);
      const n = cross(v3(), sub(v3(), b, a), sub(v3(), c, a));
      expect(dot(n, a)).toBeGreaterThan(0);
    }
  });

  it('render surface stays within the 0.12 m ground-error budget of collision on walkable ground (all biomes, largest radii)', () => {
    const maxR: Record<string, number> = {};
    for (const t of WORLD_TEMPLATES) maxR[t.key] = t.radius[1];
    const nrm = v3();
    for (const key of Object.keys(BIOMES)) {
      for (const seed of [3, 17]) {
        const R = maxR[key] ?? 18;
        const s = sampler(seed, BIOMES[key]!.terrain, R);
        const g = buildPlanetGeometry(s, BIOMES[key]!.strata, highLodFrequency(R));
        const p = g.positions;
        const idx = g.indices;
        const W = [[0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [1 / 3, 1 / 3, 1 / 3]] as const;
        let worst = 0;
        for (let t = 0; t < idx.length; t += 3) {
          for (const w of W) {
            let x = 0, y = 0, z = 0;
            for (let q = 0; q < 3; q++) {
              const vi = idx[t + q]!;
              x += p[vi * 3]! * w[q]!;
              y += p[vi * 3 + 1]! * w[q]!;
              z += p[vi * 3 + 2]! * w[q]!;
            }
            const l = Math.hypot(x, y, z);
            const d = v3(x / l, y / l, z / l);
            s.surfaceNormal(d, nrm);
            if (dot(nrm, d) < Math.cos((48 * Math.PI) / 180)) continue; // not walkable
            worst = Math.max(worst, Math.abs(l - s.surfaceRadius(d)));
          }
        }
        expect(worst, `biome ${key} seed ${seed}`).toBeLessThanOrEqual(0.12);
      }
    }
  }, 60_000);
});
