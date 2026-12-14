/**
 * Procedural prop models (spec §12.3): faceted Mycelite crystals in three deposit tiers × three
 * silhouettes, layered basalt rocks (boulders, hexagonal columns, stacked slabs, leaning shards,
 * arches), three giant fungus cap families, small fungi, glowing sprouts, pebbles, decorative
 * shards and the springcap launch mushroom.
 *
 * Everything is pure, deterministic geometry (seeded per model key + biome), built in model
 * space: +Y up, origin at the ground contact point, bases sunk slightly below 0 so props sit
 * into uneven terrain. Each model is split by material class:
 *  - `matte`: rock, stems (rough, vertex colour),
 *  - `waxy`:  fungus caps (vertex colour, low-gloss sheen),
 *  - `glow`:  crystal shells, gills, sprout tips, springcap rings (vertex colour also drives emission).
 * Collision shapes are declared alongside each model in the same model space.
 */
import { curvedSegments, DETAIL, detailLevel, GEO_AUDIT } from './Detail';
import type { PropPalette } from '../config/biomes';
import { hashString, Rng } from '../math/seededRandom';
import { affine, GeoBuilder, mixColor, rgb, shade, type P3, type RGBA } from './GeoBuilder';
import { allBiomeModelKeys, buildBiomeModel, tube } from './BiomeModels';

export type MaterialClass = 'matte' | 'waxy' | 'glow';

export type ShapeDef =
  | { readonly type: 'sphere'; readonly c: P3; readonly r: number }
  | { readonly type: 'capsule'; readonly a: P3; readonly b: P3; readonly r: number }
  | { readonly type: 'box'; readonly c: P3; readonly half: P3; readonly yaw: number };

export interface ModelDef {
  readonly key: string;
  readonly parts: Partial<Record<MaterialClass, GeoBuilder>>;
  /** Solid collision in model space (empty = non-solid decor). */
  readonly shapes: readonly ShapeDef[];
  /** Ground footprint radius in metres (for placement spacing), at scale 1. */
  readonly footprint: number;
  /** Approximate height in metres at scale 1. */
  readonly height: number;
}

export type Parts = Record<MaterialClass, GeoBuilder>;

export function parts(): Parts {
  return { matte: new GeoBuilder(), waxy: new GeoBuilder(), glow: new GeoBuilder() };
}

export function rngFor(key: string, palette: PropPalette): Rng {
  return new Rng(hashString(`${key}|${palette.rngKey ?? `${palette.crystal.join()}|${palette.rock.join()}`}`));
}

// ------------------------------------------------------------------ primitives

/**
 * A jittered faceted blob (subdivided icosahedron, one level = 80 faces), flattened and coloured
 * by facet orientation (lighter tops, darker undersides, banded strata).
 */
export function boulder(b: GeoBuilder, rng: Rng, o: { r: number; flat: number; base: RGBA; top: RGBA; band?: RGBA; jitter?: number; at?: P3; yaw?: number; coarse?: boolean }): void {
  const t = (1 + Math.sqrt(5)) / 2;
  const verts: number[][] = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map((v) => {
    const l = Math.hypot(v[0]!, v[1]!, v[2]!);
    return [v[0]! / l, v[1]! / l, v[2]! / l];
  });
  let faces: number[][] = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  const mid = new Map<string, number>();
  const midpoint = (a: number, c: number): number => {
    const k = a < c ? `${a}_${c}` : `${c}_${a}`;
    const f = mid.get(k);
    if (f !== undefined) return f;
    const va = verts[a]!, vc = verts[c]!;
    const m = [(va[0]! + vc[0]!) / 2, (va[1]! + vc[1]!) / 2, (va[2]! + vc[2]!) / 2];
    const l = Math.hypot(m[0]!, m[1]!, m[2]!);
    verts.push([m[0]! / l, m[1]! / l, m[2]! / l]);
    mid.set(k, verts.length - 1);
    return verts.length - 1;
  };
  // Level 1 vertices get the coarse jitter (the boulder's shape, as before); later levels inherit
  // their parents' radius plus a little fine relief (chunk 16b detail pass).
  const levels = o.coarse ? 0 : DETAIL.boulderLevels;
  const jitter = o.jitter ?? 0.22;
  const kOf: number[] = [];
  const parents = new Map<number, [number, number]>();
  for (let lv = 0; lv < levels; lv++) {
    if (lv === 1) {
      for (let i = 0; i < verts.length; i++) kOf[i] = 1 + rng.range(-jitter, jitter);
    }
    const before = verts.length;
    const next: number[][] = [];
    for (const [a, c, d] of faces) {
      const ab = midpoint(a!, c!), bc = midpoint(c!, d!), ca = midpoint(d!, a!);
      next.push([a!, ab, ca], [c!, bc, ab], [d!, ca, bc], [ab, bc, ca]);
    }
    if (lv >= 1) for (const [k, i] of mid) if (i >= before) { const [x, y] = k.split('_').map(Number); parents.set(i, [x!, y!]); }
    faces = next;
  }
  if (kOf.length === 0) for (let i = 0; i < verts.length; i++) kOf[i] = 1 + rng.range(-jitter, jitter);
  // Chunk 17: every draw beyond the base level comes from a LOCAL generator, so the caller's RNG
  // advances exactly as at the base level and later collision shapes / footprints in the same
  // model never depend on the detail level (16b's fine relief drew from `rng` and moved the Glass
  // Reef shelves' and Marrow Knot spires' collision on High).
  const fine = new Rng(Math.floor((kOf[0]! + kOf[kOf.length - 1]! * 7) * 1e8) ^ (levels * 977));
  for (let i = kOf.length; i < verts.length; i++) {
    const pr = parents.get(i);
    kOf[i] = pr ? (kOf[pr[0]]! + kOf[pr[1]]!) / 2 + fine.range(-jitter, jitter) * 0.22 : 1 + fine.range(-jitter, jitter);
  }
  // Facet shade: one draw per BASE face from `rng` (80, as before); finer faces inherit it.
  const perParent = levels >= 2 ? 4 ** (levels - 1) : 1;
  const faceShade: number[] = [];
  for (let i = 0; i < faces.length / perParent; i++) faceShade.push(0.92 + rng.range(0, 0.16));
  const yaw = o.yaw ?? 0;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const at = o.at ?? [0, 0, 0];
  const pts: P3[] = verts.map((v, vi) => {
    const k = kOf[vi]!;
    // Flatten bottom more than top; squash vertically.
    const y = v[1]! * o.flat * (v[1]! < 0 ? 0.55 : 1);
    const x = v[0]! * k * o.r;
    const z = v[2]! * k * o.r;
    return [at[0] + x * cy + z * sy, at[1] + y * o.r * k + o.r * o.flat * 0.35, at[2] - x * sy + z * cy];
  });
  // Chunk 18 edge wear: per-vertex convexity (radius factor above the mean of its neighbours).
  // Corners that stick out are lighter / paler, hollows darker; interpolated across each flat
  // facet, so the facet normals (crisp low-poly) stay while edges read worn. Colour only.
  const nSum: number[] = verts.map(() => 0), nCnt: number[] = verts.map(() => 0);
  for (const [a, c, d] of faces) {
    nSum[a!] = nSum[a!]! + kOf[c!]! + kOf[d!]!; nCnt[a!] = nCnt[a!]! + 2;
    nSum[c!] = nSum[c!]! + kOf[a!]! + kOf[d!]!; nCnt[c!] = nCnt[c!]! + 2;
    nSum[d!] = nSum[d!]! + kOf[a!]! + kOf[c!]!; nCnt[d!] = nCnt[d!]! + 2;
  }
  const wear = (vi: number, col: RGBA): RGBA => {
    const conv = Math.max(-0.12, Math.min(0.12, kOf[vi]! - nSum[vi]! / Math.max(1, nCnt[vi]!))) / 0.12;
    if (conv >= 0) return mixColor(col, mixColor(shade(col, 1.45), [196, 186, 214, col[3]], 0.25), conv * 0.55);
    return shade(col, 1 + conv * 0.28);
  };
  for (let fi = 0; fi < faces.length; fi++) {
    const [a, c, d] = faces[fi]!;
    const pa = pts[a!]!, pc = pts[c!]!, pd = pts[d!]!;
    // Facet orientation shading.
    const ex = pc[0] - pa[0], ey = pc[1] - pa[1], ez = pc[2] - pa[2];
    const fx = pd[0] - pa[0], fy = pd[1] - pa[1], fz = pd[2] - pa[2];
    const nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
    const ny1 = ny / (Math.hypot(nx, ny, nz) || 1);
    let col = mixColor(o.base, o.top, Math.max(0, ny1) * 0.9);
    const hMid = (pa[1] + pc[1] + pd[1]) / 3 - at[1];
    if (o.band && Math.sin(hMid * 9.0) > 0.55) col = mixColor(col, o.band, 0.6);
    col = shade(col, perParent > 1 ? faceShade[Math.floor(fi / perParent)]! * fine.range(0.96, 1.04) : faceShade[fi]!);
    b.flatTri(pa, pc, pd, wear(a!, col), wear(c!, col), wear(d!, col));
  }
}

/** A faceted crystal prism: irregular n-gon section tapering to a pyramidal tip. */
export function crystalPrism(b: GeoBuilder, rng: Rng, o: { base: P3; dir: P3; r: number; h: number; sides: number; shell: RGBA; light: RGBA; core: RGBA }): void {
  const [dx, dy, dz] = o.dir;
  const dl = Math.hypot(dx, dy, dz);
  const ax: P3 = [dx / dl, dy / dl, dz / dl];
  // Perpendicular basis.
  const ref: P3 = Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let ux = ref[1] * ax[2] - ref[2] * ax[1], uy = ref[2] * ax[0] - ref[0] * ax[2], uz = ref[0] * ax[1] - ref[1] * ax[0];
  const ul = Math.hypot(ux, uy, uz);
  ux /= ul; uy /= ul; uz /= ul;
  const vx = ax[1] * uz - ax[2] * uy, vy = ax[2] * ux - ax[0] * uz, vz = ax[0] * uy - ax[1] * ux;
  const n = o.sides + DETAIL.crystalSides;
  const rad: number[] = [];
  for (let i = 0; i < n; i++) rad.push(o.r * rng.range(0.8, 1.15));
  const ring = (t: number, scale: number): P3[] => {
    const out: P3[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.3;
      const rr = (rad[i] as number) * scale;
      const cx = Math.cos(a) * rr, cz = Math.sin(a) * rr;
      out.push([o.base[0] + ax[0] * t + ux * cx + vx * cz, o.base[1] + ax[1] * t + uy * cx + vy * cz, o.base[2] + ax[2] * t + uz * cx + vz * cz]);
    }
    return out;
  };
  const bottom = ring(-0.25, 0.9);
  const shoulder = ring(o.h * 0.68, 1.0);
  const neck = ring(o.h * 0.8, 0.72);
  const tipT = o.h * rng.range(1.0, 1.1);
  const tip: P3 = [o.base[0] + ax[0] * tipT, o.base[1] + ax[1] * tipT, o.base[2] + ax[2] * tipT];
  // Chunk 16a: gem-like read — a deep blue-teal root, strongly alternating facets (some catch the
  // light, some look into the glowing interior), a hot inner band under the shoulder and a
  // near-white tip, all emissive (bloom on Medium/High).
  const deep = mixColor(shade(o.shell, 0.45), [8, 40, 90, o.shell[3]], 0.35);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const facetLight = 0.72 + ((i * 7) % 5) * 0.11;
    const inner = i % 2 === 0;
    b.flatQuad(bottom[i]!, bottom[j]!, shoulder[j]!, shoulder[i]!, shade(deep, facetLight), inner ? mixColor(o.shell, o.core, 0.55) : shade(o.shell, facetLight));
    b.flatQuad(shoulder[i]!, shoulder[j]!, neck[j]!, neck[i]!, inner ? mixColor(o.core, o.light, 0.35) : shade(o.shell, facetLight * 1.08), mixColor(o.core, o.light, inner ? 0.6 : 0.25));
    b.flatTri(neck[i]!, neck[j]!, tip, mixColor(o.core, o.light, 0.4 + (i % 2) * 0.4), mixColor(o.core, o.light, 0.4 + (i % 2) * 0.4), o.light);
  }
}

/**
 * Subdivide a lathe profile: each span gets `sub` extra rows on a Catmull-Rom spline (radius
 * clamped ≥ 0, y kept monotonic between its ends), colours lerped. Smooth, rounded silhouettes.
 */
function refineProfile(profile: readonly (readonly [number, number])[], colors: readonly RGBA[], sub: number): { profile: [number, number][]; colors: RGBA[] } {
  const n = profile.length;
  if (sub <= 0 || n < 3) return { profile: profile.map((p) => [p[0], p[1]]), colors: colors.slice() };
  const P = (i: number) => profile[Math.max(0, Math.min(n - 1, i))]!;
  const cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  const out: [number, number][] = [];
  const cols: RGBA[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const c1 = colors[i] as RGBA, c2 = colors[i + 1] as RGBA;
    for (let k = 0; k <= sub; k++) {
      const t = k / (sub + 1);
      const r = Math.max(0.0005, cr(p0[0], p1[0], p2[0], p3[0], t));
      let y = cr(p0[1], p1[1], p2[1], p3[1], t);
      const lo = Math.min(p1[1], p2[1]), hi = Math.max(p1[1], p2[1]);
      y = Math.max(lo - 0.25 * (hi - lo), Math.min(hi + 0.25 * (hi - lo), y));
      out.push([r, y]);
      cols.push(k === 0 ? c1 : mixColor(c1, c2, t));
    }
  }
  out.push([P(n - 1)[0], P(n - 1)[1]]);
  cols.push(colors[n - 1] as RGBA);
  return { profile: out, colors: cols };
}

/** Lathe a radial profile [radius, y] around +Y. `colors[k]` per profile point. Smooth normals. */
export function lathe(b: GeoBuilder, o: {
  profile: readonly (readonly [number, number])[]; colors: readonly RGBA[]; seg: number; at?: P3; bend?: P3; wobble?: number; rng?: Rng; flipNormals?: boolean;
  /** Radial ruffle: `n` waves around, amplitude `amp` (fraction of radius) at row 0 fading to 0 at the last row. */
  ruffle?: { n: number; amp: number };
  /** Rib shading: `n` dark/light ribs around (colour × 1−k … 1), e.g. gills. */
  ribs?: { n: number; k: number };
  /** Knobbly relief: per-vertex radial noise (fraction of radius), varies along rows too. */
  knobs?: number;
}): void {
  const at = o.at ?? [0, 0, 0];
  const maxR = Math.max(...o.profile.map((p) => p[0]));
  const { profile: prof, colors } = refineProfile(o.profile, o.colors, Math.max(DETAIL.latheSub, maxR >= DETAIL.subRadius && !(__SPOREFALL_TEST_HOOKS__ && !GEO_AUDIT.floor) ? 1 : 0));
  const rows = prof.length;
  const seg = curvedSegments(o.seg, maxR);
  const base = b.vertexCount;
  const idx0 = b.indexCount;
  // Wobble: one draw per AUTHORED segment (the caller's RNG advances identically at every detail
  // level / tessellation), interpolated around the ring when there are more segments.
  const wob0: number[] = [];
  for (let s = 0; s < o.seg; s++) wob0.push(1 + (o.rng ? o.rng.range(-(o.wobble ?? 0), o.wobble ?? 0) : 0));
  const wob: number[] = [];
  for (let s = 0; s < seg; s++) {
    const f = (s * o.seg) / seg, i0 = Math.floor(f), t = f - i0;
    wob.push((wob0[i0 % o.seg] as number) * (1 - t) + (wob0[(i0 + 1) % o.seg] as number) * t);
  }
  const maxY = Math.max(...prof.map((p) => p[1]));
  for (let r = 0; r < rows; r++) {
    const [rad, y] = prof[r] as readonly [number, number];
    const prev = prof[Math.max(0, r - 1)] as readonly [number, number];
    const nxt = prof[Math.min(rows - 1, r + 1)] as readonly [number, number];
    // Profile tangent → normal in (radial, y) plane.
    const tr = nxt[0] - prev[0];
    const ty = nxt[1] - prev[1];
    let nr = ty;
    let ny = -tr;
    const nl = Math.hypot(nr, ny) || 1;
    nr /= nl; ny /= nl;
    if (o.flipNormals) { nr = -nr; ny = -ny; }
    const k = maxY > 0 ? y / maxY : 0;
    const bend = o.bend ?? [0, 0, 0];
    const bx = bend[0] * k * k, bz = bend[2] * k * k;
    const fall = rows > 1 ? (1 - r / (rows - 1)) ** 2 : 0;
    for (let s = 0; s < seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      const c = Math.cos(a), sn = Math.sin(a);
      let rr = rad * (wob[s] as number);
      let yy = y;
      if (o.ruffle) {
        const w = Math.sin(a * o.ruffle.n + r * 0.4);
        rr *= 1 + o.ruffle.amp * fall * w;
        yy += rad * o.ruffle.amp * 0.6 * fall * Math.sin(a * o.ruffle.n * 0.5 + 1.3);
      }
      if (o.knobs) rr *= 1 + o.knobs * (Math.sin(a * 5 + r * 1.7) * 0.5 + Math.sin(a * 11 - r * 2.3) * 0.35 + Math.sin(r * 3.1 + a * 2) * 0.3);
      let col = colors[r] as RGBA;
      if (o.ribs) col = shade(col, 1 - o.ribs.k * (0.5 + 0.5 * Math.cos(a * o.ribs.n)));
      b.vertex([at[0] + c * rr + bx, at[1] + yy, at[2] + sn * rr + bz], [c * nr, ny, sn * nr], col);
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let s = 0; s < seg; s++) {
      const s2 = (s + 1) % seg;
      const a = base + r * seg + s;
      const bq = base + r * seg + s2;
      const c = base + (r + 1) * seg + s;
      const d = base + (r + 1) * seg + s2;
      if (o.flipNormals) {
        b.tri(a, bq, d);
        b.tri(a, d, c);
      } else {
        b.tri(a, d, bq);
        b.tri(a, c, d);
      }
    }
  }
  // Chunk 17: the profile normals ignored ruffle, knobs, wobble and bend (the cap rims rippled
  // but shaded flat, bent stalks shaded straight). Recompute them from the displaced surface.
  if (o.ruffle || o.knobs || o.wobble || o.bend) b.smoothNormals(base, idx0);
}

/** Basalt hexagonal column with a bevelled, slanted top. */
export function column(b: GeoBuilder, rng: Rng, o: { at: P3; r: number; h: number; base: RGBA; top: RGBA; band: RGBA }): void {
  const n = 6;
  const tilt = rng.range(-0.12, 0.12);
  const tiltA = rng.range(0, Math.PI * 2);
  const ring = (y: number, scale: number, slant: boolean): P3[] => {
    const out: P3[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = Math.cos(a) * o.r * scale;
      const z = Math.sin(a) * o.r * scale;
      const dy = slant ? (x * Math.cos(tiltA) + z * Math.sin(tiltA)) * tilt * 2 : 0;
      out.push([o.at[0] + x, o.at[1] + y + dy, o.at[2] + z]);
    }
    return out;
  };
  const r0 = ring(-0.3, 1.04, false);
  const bandsY = [o.h * 0.33, o.h * 0.66];
  const r1 = ring(bandsY[0]!, 1.0, false);
  const r2 = ring(bandsY[1]!, 0.98, false);
  const r3 = ring(o.h - 0.08, 0.97, true);
  const r4 = ring(o.h, 0.8, true);
  const rings = [r0, r1, r2, r3];
  const cols = [o.base, mixColor(o.base, o.band, 0.7), o.base, mixColor(o.base, o.top, 0.3)];
  for (let k = 0; k < rings.length - 1; k++) {
    const A = rings[k]!, B = rings[k + 1]!;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const f = 0.85 + ((i * 3) % 4) * 0.07;
      b.flatQuad(A[j]!, A[i]!, B[i]!, B[j]!, shade(cols[k]!, f), shade(cols[k + 1]!, f));
    }
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    b.flatQuad(r3[j]!, r3[i]!, r4[i]!, r4[j]!, shade(o.top, 0.9));
  }
  const c: P3 = [o.at[0], o.at[1] + o.h + 0.01, o.at[2]];
  for (let i = 0; i < n; i++) b.flatTri(r4[(i + 1) % n]!, r4[i]!, c, o.top);
}

/** Irregular polygon slab layer (stacked strata). */
export function slabLayer(b: GeoBuilder, rng: Rng, o: { at: P3; r: number; thick: number; sides: number; base: RGBA; top: RGBA; stretch: number }): void {
  const n = o.sides + 1;
  const rad: number[] = [];
  for (let i = 0; i < n; i++) rad.push(o.r * rng.range(0.75, 1.15));
  const pt = (i: number, y: number, s: number): P3 => {
    const a = (i / n) * Math.PI * 2;
    return [o.at[0] + Math.cos(a) * (rad[i] as number) * s * o.stretch, o.at[1] + y, o.at[2] + Math.sin(a) * (rad[i] as number) * s];
  };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const f = 0.82 + ((i * 5) % 4) * 0.06;
    b.flatQuad(pt(j, 0, 1), pt(i, 0, 1), pt(i, o.thick * 0.8, 1), pt(j, o.thick * 0.8, 1), shade(o.base, f), shade(o.base, f * 1.05));
    b.flatQuad(pt(j, o.thick * 0.8, 1), pt(i, o.thick * 0.8, 1), pt(i, o.thick, 0.9), pt(j, o.thick, 0.9), shade(o.top, f * 0.9));
  }
  const c: P3 = [o.at[0], o.at[1] + o.thick, o.at[2]];
  for (let i = 0; i < n; i++) b.flatTri(pt((i + 1) % n, o.thick, 0.9), pt(i, o.thick, 0.9), c, o.top);
}

function blade(b: GeoBuilder, o: { root: P3; dir: number; lean: number; h: number; w: number; base: RGBA; tip: RGBA; curl: number }): void {
  const segs = 3;
  const cx = Math.cos(o.dir), cz = Math.sin(o.dir);
  const px = -cz, pz = cx; // blade width axis
  const pts: [P3, P3][] = [];
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const lean = o.lean * t + o.curl * t * t;
    const y = o.h * t;
    const off = lean * o.h;
    const w = o.w * (1 - t * 0.85);
    const cxp = o.root[0] + cx * off, czp = o.root[2] + cz * off;
    pts.push([[cxp - px * w, o.root[1] + y, czp - pz * w], [cxp + px * w, o.root[1] + y, czp + pz * w]]);
  }
  for (let s = 0; s < segs; s++) {
    const [a, b2] = pts[s]!;
    const [c, d] = pts[s + 1]!;
    const c0 = mixColor(o.base, o.tip, s / segs);
    const c1 = mixColor(o.base, o.tip, (s + 1) / segs);
    b.flatQuad(a, b2, d, c, c0, c1);
    b.flatQuad(b2, a, c, d, c0, c1); // back face
  }
}

// ------------------------------------------------------------------ models

export type DepositTier = 'standard' | 'rich' | 'rare';

const TIER: Record<DepositTier, { h: number; r: number; count: [number, number]; spread: number; glow: number }> = {
  standard: { h: 1.0, r: 0.2, count: [3, 4], spread: 0.32, glow: 0.75 },
  rich: { h: 1.45, r: 0.26, count: [5, 6], spread: 0.45, glow: 0.9 },
  rare: { h: 2.0, r: 0.32, count: [6, 8], spread: 0.55, glow: 1.0 },
};

function crystalModel(key: string, tier: DepositTier, variant: number, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const t = TIER[tier];
  const shell0 = rgb(pal.crystal[0], 1);
  const light = rgb(pal.crystal[1], 1);
  const core = rgb(pal.crystal[2], 1);
  const count = rng.int(t.count[0], t.count[1]);
  // Per-model hue drift cyan → teal-green / cyan-blue (own RNG: base geometry untouched).
  const hue = growthRng(key, pal).range(-1, 1);
  const shell = mixColor(shell0, hue > 0 ? rgb('#14d6a0', 1) : rgb('#2a86ff', 1), Math.abs(hue) * 0.35);
  // Silhouette variants: 0 = upright crown, 1 = fan/leaning spray, 2 = twin spire.
  const lean = variant === 1 ? 0.55 : variant === 2 ? 0.15 : 0.32;
  const heroH = t.h * (variant === 2 ? 1.15 : 1);
  crystalPrism(p.glow, rng, { base: [0, 0, 0], dir: [variant === 1 ? 0.25 : 0, 1, 0], r: t.r * 1.25, h: heroH, sides: 6, shell, light, core });
  if (variant === 2) crystalPrism(p.glow, rng, { base: [t.r * 1.4, 0, 0.05], dir: [0.12, 1, 0.05], r: t.r * 1.05, h: heroH * 0.85, sides: 6, shell, light, core });
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const d = t.spread * rng.range(0.7, 1.1);
    const bx = Math.cos(a) * d, bz = Math.sin(a) * d;
    const l = lean * rng.range(0.7, 1.3);
    crystalPrism(p.glow, rng, {
      base: [bx, 0, bz],
      dir: [Math.cos(a) * l, 1, Math.sin(a) * l],
      r: t.r * rng.range(0.55, 0.85),
      h: t.h * rng.range(0.4, 0.75),
      sides: rng.pick([5, 6]),
      shell,
      light,
      core,
    });
  }
  // Basalt collar the crystals erupt from.
  const rockBase = rgb(pal.rock[0]);
  const rockTop = rgb(pal.rock[1]);
  const collar = 3 + (tier === 'rare' ? 2 : tier === 'rich' ? 1 : 0);
  for (let i = 0; i < collar; i++) {
    const a = (i / collar) * Math.PI * 2 + rng.range(0, 0.8);
    const d = t.spread * 0.9 + 0.1;
    boulder(p.matte, rng, { r: t.r * rng.range(1.1, 1.6), flat: 0.55, base: rockBase, top: rockTop, at: [Math.cos(a) * d, -0.12, Math.sin(a) * d], yaw: rng.range(0, 6.28), coarse: true });
  }
  const footprint = t.spread + t.r * 1.6;
  return {
    key,
    parts: p,
    shapes: [{ type: 'capsule', a: [0, 0.15, 0], b: [0, Math.max(0.3, heroH * 0.7), 0], r: footprint * 0.8 }],
    footprint,
    height: heroH,
  };
}

function boulderModel(key: string, variant: number, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const base = rgb(pal.rock[0]);
  const top = rgb(pal.rock[1]);
  const band = shade(base, 0.8);
  const r = [1.0, 1.3, 0.8][variant] ?? 1;
  const flat = [0.75, 0.62, 0.95][variant] ?? 0.75;
  boulder(p.matte, rng, { r, flat, base, top, band, jitter: 0.24 });
  // A smaller satellite stone for a more authored silhouette.
  boulder(p.matte, rng, { r: r * 0.45, flat: 0.7, base, top, band, at: [r * 0.95, -0.05, r * 0.25], yaw: 1 });
  const h = r * flat * 1.4;
  if (variant !== 2) fungalVeins(p.matte, growthRng(key, pal), { c: [0, r * flat * 0.35, 0], r: r * 0.92, ry: r * flat * 0.9, count: variant === 1 ? 4 : 3, accent: rgb(pal.root[2]) });
  return { key, parts: p, shapes: [{ type: 'sphere', c: [0, h * 0.45, 0], r: r * 0.95 }, { type: 'sphere', c: [r * 0.95, r * 0.2, r * 0.25], r: r * 0.42 }], footprint: r * 1.35, height: h };
}

function columnsModel(key: string, variant: number, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const base = rgb(pal.rock[0]);
  const top = rgb(pal.rock[1]);
  const band = shade(base, 0.75);
  const r = 0.36;
  const offsets: [number, number][] = [[0, 0]];
  const ring = variant === 0 ? 6 : 4;
  for (let i = 0; i < ring; i++) {
    const a = (i / 6) * Math.PI * 2 + (variant === 1 ? 0.5 : 0);
    offsets.push([Math.cos(a) * r * 1.78, Math.sin(a) * r * 1.78]);
  }
  if (variant === 1) offsets.push([r * 3.2, 0.2], [r * 3.0, -0.6]);
  const shapes: ShapeDef[] = [];
  let maxH = 0;
  offsets.forEach(([x, z], i) => {
    const h = i === 0 ? rng.range(2.4, 3.1) : rng.range(0.9, 2.3);
    maxH = Math.max(maxH, h);
    column(p.matte, rng, { at: [x, 0, z], r: r * rng.range(0.92, 1.05), h, base, top, band });
  });
  fungalVeins(p.matte, growthRng(key, pal), { c: [0, maxH * 0.45, 0], r: r * 1.0, ry: maxH * 0.55, count: 2, accent: rgb(pal.root[2]), thick: 0.8 });
  // Collision: one capsule per column group lump (keep cheap: centre + ring as capsules).
  let ext = 0;
  for (const [x, z] of offsets) ext = Math.max(ext, Math.hypot(x, z));
  shapes.push({ type: 'capsule', a: [0, 0.3, 0], b: [0, maxH - 0.3, 0], r: r * 1.2 });
  for (const [x, z] of offsets.slice(1)) shapes.push({ type: 'capsule', a: [x, 0.2, z], b: [x, 1.0, z], r: r * 1.05 });
  return { key, parts: p, shapes, footprint: ext + r * 1.2, height: maxH };
}

function slabModel(key: string, variant: number, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const base = rgb(pal.rock[0]);
  const top = rgb(pal.rock[1]);
  const layers = variant === 0 ? 3 : 4;
  let y = -0.15;
  let r = variant === 0 ? 1.8 : 1.5;
  let ox = 0;
  let oz = 0;
  const stretch = variant === 0 ? 1.35 : 1.1;
  for (let i = 0; i < layers; i++) {
    const thick = rng.range(0.3, 0.45);
    slabLayer(p.matte, rng, { at: [ox, y, oz], r, thick, sides: rng.int(7, 9), base: shade(base, 1 - i * 0.04), top: mixColor(top, base, i * 0.1), stretch });
    y += thick;
    r *= rng.range(0.68, 0.8);
    ox += rng.range(-0.3, 0.3);
    oz += rng.range(-0.25, 0.25);
  }
  const R = (variant === 0 ? 1.8 : 1.5) * stretch;
  fungalVeins(p.matte, growthRng(key, pal), { c: [0, -0.1, 0], r: (variant === 0 ? 1.8 : 1.5) * 1.05, ry: y + 0.1, count: 4, accent: rgb(pal.root[2]) });
  return { key, parts: p, shapes: [{ type: 'box', c: [0, y * 0.5 - 0.1, 0], half: [R * 0.85, y * 0.5 + 0.05, (variant === 0 ? 1.8 : 1.5) * 0.9], yaw: 0 }], footprint: R, height: y };
}

function shardRockModel(key: string, variant: number, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const base = rgb(pal.rock[0]);
  const top = rgb(pal.rock[1]);
  const h = variant === 0 ? 2.8 : 2.1;
  const lean = variant === 0 ? 0.35 : -0.25;
  const n = 5;
  const bottom: P3[] = [];
  const mid: P3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = rng.range(0.55, 0.8) * (i === 0 ? 1.3 : 1);
    bottom.push([Math.cos(a) * rr * 1.2, -0.3, Math.sin(a) * rr * 0.8]);
    mid.push([Math.cos(a) * rr * 0.6 + lean * h * 0.5, h * 0.55, Math.sin(a) * rr * 0.4]);
  }
  const tip: P3 = [lean * h, h, rng.range(-0.1, 0.1)];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const f = 0.8 + ((i * 3) % 4) * 0.08;
    p.matte.flatQuad(bottom[j]!, bottom[i]!, mid[i]!, mid[j]!, shade(base, f), shade(mixColor(base, top, 0.3), f));
    p.matte.flatTri(mid[j]!, mid[i]!, tip, shade(mixColor(base, top, 0.5), f), shade(mixColor(base, top, 0.5), f), shade(top, f));
  }
  boulder(p.matte, rng, { r: 0.55, flat: 0.6, base, top, at: [-0.9, -0.1, 0.4], yaw: 2 });
  return {
    key,
    parts: p,
    shapes: [{ type: 'capsule', a: [0, 0.3, 0], b: [lean * h * 0.75, h * 0.75, 0], r: 0.6 }, { type: 'sphere', c: [-0.9, 0.2, 0.4], r: 0.5 }],
    footprint: 1.3,
    height: h,
  };
}

function archModel(key: string, variant: number, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const base = rgb(pal.rock[0]);
  const top = rgb(pal.rock[1]);
  const band = shade(base, 0.78);
  const R = variant === 0 ? 2.9 : 3.3; // arc radius (centre line)
  const chunks = 11;
  const shapes: ShapeDef[] = [];
  let prev: P3 | null = null;
  for (let i = 0; i <= chunks; i++) {
    const a = (i / chunks) * Math.PI;
    const x = Math.cos(a) * R;
    const y = Math.sin(a) * R * (variant === 0 ? 1 : 0.85);
    const legBoost = 1 - Math.sin(a) * 0.35; // thicker at the feet
    const r = 0.72 * legBoost;
    boulder(p.matte, rng, { r, flat: 0.85, base, top, band, at: [x, y - r * 0.6, rng.range(-0.1, 0.1)], yaw: rng.range(0, 6.28), jitter: 0.18 });
    const c: P3 = [x, y - r * 0.15, 0];
    if (prev) shapes.push({ type: 'capsule', a: prev, b: c, r: 0.62 });
    prev = c;
  }
  // Foot rubble.
  boulder(p.matte, rng, { r: 0.6, flat: 0.6, base, top, at: [R + 0.8, -0.1, 0.5], yaw: 1.2 });
  boulder(p.matte, rng, { r: 0.5, flat: 0.6, base, top, at: [-R - 0.7, -0.1, -0.4], yaw: 2.2 });
  // Fungal growth (chunk 16a): glowing veins climb both legs over the crown, and an organic
  // heart-like pod hangs under the keystone.
  const grng = growthRng(key, pal);
  const accent = rgb(pal.root[2]);
  const yk = variant === 0 ? 1 : 0.85;
  for (const side of [1, -1]) {
    for (const off of [0.42, -0.4]) {
      const pts: P3[] = [];
      const a0 = side > 0 ? 0.05 : Math.PI - 0.05;
      const a1 = Math.PI / 2 + side * grng.range(-0.25, 0.1);
      for (let i = 0; i <= 8; i++) {
        const a = a0 + (a1 - a0) * (i / 8);
        const rr = R + Math.cos(i * 1.3 + off * 4) * 0.25 + 0.55;
        pts.push([Math.cos(a) * rr * (i === 0 ? 1.05 : 1), Math.sin(a) * R * yk + 0.15 * Math.sin(i * 0.9), off * (0.9 + 0.2 * Math.sin(i))]);
      }
      pts[0] = [pts[0]![0], -0.15, pts[0]![2]];
      tube(p.matte, { pts, radii: pts.map((_, i) => 0.07 - i * 0.005), colors: pts.map((_, i) => withA(i % 3 === 0 ? accent : shade(accent, 0.8), 1)), seg: 4 });
    }
  }
  fungalPod(p.matte, { at: [grng.range(-0.3, 0.3), R * yk - 1.05, 0], r: 0.38, accent, core: rgb('#ffb070') });
  return { key, parts: p, shapes, footprint: R + 1.0, height: R + 0.6 };
}

/** Same colour with vertex alpha `a` (the emissive mask on matte / waxy surfaces). */
export function withA(c: RGBA, a: number): RGBA {
  return [c[0], c[1], c[2], Math.round(Math.min(1, Math.max(0, a)) * 255)];
}

export function mushroomGeometry(p: Parts, rng: Rng, o: { family: number; h: number; capR: number; colors: readonly [string, string, string, string]; at?: P3; seg: number; bend: number }): void {
  const at = o.at ?? [0, 0, 0];
  const [capHex, capLightHex, gillHex, stemHex] = o.colors;
  const cap = rgb(capHex);
  const capLight = rgb(capLightHex);
  // High detail level: fungi glow from within like the reference (hotter gills, luminous caps,
  // magenta-tinted stalks with bright veins). Base level keeps the 16c colours exactly.
  const G = DETAIL.glow;
  const gill = G > 1 ? shade(rgb(gillHex, 1), 1.22) : rgb(gillHex, 1);
  const stem = G > 1 ? mixColor(rgb(stemHex), shade(cap, 0.8), 0.6) : rgb(stemHex);
  const stemR = o.capR * (o.family === 1 ? 0.16 : 0.2);
  const bendA = rng.range(0, Math.PI * 2);
  const bend: P3 = [Math.cos(bendA) * o.bend, 0, Math.sin(bendA) * o.bend];
  // Stem: flared foot, slim neck, slight bulge.
  const sh = o.h;
  // Translucent-looking emissive stalk (chunk 16a): vertex alpha masks a soft glow that brightens
  // toward the cap, so the stalk reads lit from within.
  lathe(p.matte, {
    profile: [[stemR * 1.7, -0.15], [stemR * 1.25, sh * 0.08], [stemR, sh * 0.35], [stemR * 0.9, sh * 0.7], [stemR * 0.95, sh]],
    colors: [withA(shade(stem, 0.7), 0.04 * G), withA(shade(stem, 0.85), 0.1 * G), withA(stem, 0.18), withA(stem, 0.26), withA(shade(stem, 1.05), 0.36)],
    seg: Math.max(6, o.seg - 4),
    at,
    bend,
    knobs: 0.07,
    ribs: G > 1 ? { n: 7, k: -0.7 } : { n: 9, k: 0.12 },
  });
  const top: P3 = [at[0] + bend[0], at[1] + sh, at[2] + bend[2]];
  const R = o.capR;
  let profile: [number, number][];
  if (o.family === 0) profile = [[R * 0.98, -R * 0.12], [R, 0], [R * 0.92, R * 0.3], [R * 0.7, R * 0.55], [R * 0.38, R * 0.72], [0.001, R * 0.76]]; // dome
  else if (o.family === 1) profile = [[R, R * 0.05], [R * 1.02, R * 0.12], [R * 0.85, R * 0.2], [R * 0.5, R * 0.26], [0.001, R * 0.28]]; // plate / umbrella
  else profile = [[R * 0.85, -R * 0.2], [R * 0.8, 0], [R * 0.62, R * 0.4], [R * 0.36, R * 0.8], [R * 0.12, R * 1.05], [0.001, R * 1.12]]; // bell / cone
  // Cap: deep colour at the rim brightening to the crown; the rim edge and crown carry a faint
  // masked glow so caps keep a luminous edge against the dark sky.
  const capCols = profile.map((_, i) => {
    const t = i / (profile.length - 1);
    return withA(mixColor(cap, capLight, t * 0.8), (i === 0 ? 0.32 : i === 1 ? 0.12 : 0.03 + t * 0.04) * G);
  });
  lathe(p.waxy, { profile, colors: capCols, seg: o.seg, at: top, rng, wobble: 0.03, ruffle: { n: o.family === 1 ? 9 : 7, amp: o.family === 1 ? 0.07 : 0.05 } });
  // Underside gills: emissive ring from rim to stem.
  const rim = profile[0] as [number, number];
  lathe(p.glow, {
    profile: [[rim[0] * 0.98, rim[1] + 0.005], [rim[0] * 0.6, rim[1] + R * 0.08], [stemR * 1.1, rim[1] + R * 0.14]],
    colors: [gill, shade(gill, 0.85), shade(gill, 0.55)],
    seg: o.seg,
    at: top,
    flipNormals: true,
    // Chunk 19 (High / Ultra): twice the gill ribs at higher contrast — fine radial gill fans.
    // At least ~3 segments per rib (fewer aliases the stripes to one dark phase, seen on Ultra).
    ribs: G > 1 ? { n: Math.max(12, Math.min(Math.round(o.seg * 3), Math.floor(curvedSegments(o.seg, rim[0]) / 3))), k: 0.72 } : { n: Math.max(12, Math.round(o.seg * 1.5)), k: 0.45 },
    ruffle: { n: o.family === 1 ? 9 : 7, amp: o.family === 1 ? 0.07 : 0.05 },
  });
  // Spots on bell/dome caps.
  if (o.family !== 1) {
    const spots = o.family === 2 ? 7 : 5;
    for (let i = 0; i < spots; i++) {
      const a = rng.range(0, Math.PI * 2);
      const k = rng.range(0.25, 0.7);
      const pi = Math.min(profile.length - 2, Math.floor(k * (profile.length - 1)));
      const p0 = profile[pi]!, p1 = profile[pi + 1]!;
      const f = k * (profile.length - 1) - pi;
      const rr = (p0[0] + (p1[0] - p0[0]) * f) * 1.01;
      const yy = p0[1] + (p1[1] - p0[1]) * f + 0.01;
      const sr = R * rng.range(0.06, 0.1);
      const c: P3 = [top[0] + Math.cos(a) * rr, top[1] + yy, top[2] + Math.sin(a) * rr];
      const spot = withA(mixColor(capLight, rgb('#fff0f6'), 0.55), 0.75);
      const nrm: P3 = [Math.cos(a), 0.6, Math.sin(a)];
      const t1: P3 = [-Math.sin(a), 0, Math.cos(a)];
      const t2: P3 = [nrm[1] * t1[2] - nrm[2] * t1[1], nrm[2] * t1[0] - nrm[0] * t1[2], nrm[0] * t1[1] - nrm[1] * t1[0]];
      const ring: P3[] = [];
      for (let s = 0; s < 5; s++) {
        const aa = (s / 5) * Math.PI * 2;
        ring.push([c[0] + (t1[0] * Math.cos(aa) + t2[0] * Math.sin(aa)) * sr, c[1] + (t1[1] * Math.cos(aa) + t2[1] * Math.sin(aa)) * sr, c[2] + (t1[2] * Math.cos(aa) + t2[2] * Math.sin(aa)) * sr]);
      }
      const cc: P3 = [c[0] + nrm[0] * 0.01, c[1] + nrm[1] * 0.01, c[2] + nrm[2] * 0.01];
      for (let s = 0; s < 5; s++) p.waxy.flatTri(ring[(s + 1) % 5]!, ring[s]!, cc, spot);
    }
  }
}

/**
 * Chunk 19 (owner: fungus "more intricate and alive"): gnarled root tendrils crawling from a stalk
 * foot over the ground and nearby rock, magenta flesh with glowing orange veins (vertex alpha =
 * emissive mask). Visual only, from a LOCAL generator (the caller's RNG and every collision shape
 * are untouched). High / Ultra only (callers gate on `DETAIL.glow > 1`).
 */
export function rootTendrils(b: GeoBuilder, seed: number, o: { at: P3; stemR: number; count: number; reach: number; flesh: RGBA; vein: RGBA }): void {
  const rng = new Rng(seed);
  for (let i = 0; i < o.count; i++) {
    const a = (i / o.count) * Math.PI * 2 + rng.range(-0.35, 0.35);
    const len = o.reach * rng.range(0.6, 1.15);
    const pts: P3[] = [];
    const n = 7;
    let side = rng.range(-0.6, 0.6);
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      side += rng.range(-0.35, 0.35);
      const d = o.stemR * 0.7 + len * t;
      const aa = a + side * 0.25 * t;
      // Leaves the stalk ~0.5 m up, arches down to the ground and hugs it, rising over bumps.
      const y = (1 - t) * (1 - t) * 0.55 * o.stemR * 2.2 + Math.max(0, Math.sin(t * 9 + i) * 0.05) - 0.02;
      pts.push([o.at[0] + Math.cos(aa) * d, o.at[1] + y, o.at[2] + Math.sin(aa) * d]);
    }
    const r0 = o.stemR * rng.range(0.16, 0.24);
    tube(b, {
      pts,
      radii: pts.map((_, k) => Math.max(0.015, r0 * (1 - (k / n) * 0.85))),
      colors: pts.map((_, k) => (k % 2 === 1 ? withA(o.vein, 0.55 + 0.3 * (k / n)) : withA(o.flesh, 0.12))),
      seg: 6,
    });
  }
}

function giantFungusModel(key: string, family: number, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const colors = pal.fungi[family % pal.fungi.length]!;
  // Chunk 16a: bigger, the umbrella family towers (~6 m) over the others.
  const h = [4.3, 5.9, 3.7][family] ?? 4.3;
  const capR = [1.85, 2.55, 1.55][family] ?? 1.85;
  mushroomGeometry(p, rng, { family, h, capR, colors, seg: 18, bend: 0.35 });
  // Companion stems of decreasing size make an authored grouping.
  const comp: [number, number, number][] = [[1.2, 0.55, 0.6], [-0.9, 0.4, 0.9]];
  for (const [dx, k, dz] of comp) mushroomGeometry(p, rng, { family, h: h * k, capR: capR * k * 0.9, colors, at: [dx, 0, dz], seg: 12, bend: 0.2 });
  // Visual-only small fry at the foot (no collision): a denser authored cluster.
  const fry: [number, number, number][] = [[0.5, 0.2, -1.0], [-1.4, 0.16, -0.2], [1.7, 0.13, -0.4]];
  for (const [dx, k, dz] of fry) mushroomGeometry(p, rng, { family, h: h * k, capR: capR * k * 1.1, colors, at: [dx, 0, dz], seg: 8, bend: 0.06 });
  const stemR = capR * (family === 1 ? 0.16 : 0.2);
  if (DETAIL.glow > 1) rootTendrils(p.matte, hashString(`roots|${key}`), { at: [0, 0, 0], stemR, count: 7, reach: capR * 1.1, flesh: shade(rgb(colors[0]), 0.75), vein: rgb('#ff9a3a', 1) });
  const shapes: ShapeDef[] = [
    { type: 'capsule', a: [0, 0.2, 0], b: [0, h, 0], r: Math.max(0.3, stemR * 1.3) },
    { type: 'capsule', a: [-capR * 0.55, h + capR * 0.15, 0], b: [capR * 0.55, h + capR * 0.15, 0], r: capR * 0.45 },
    { type: 'capsule', a: [1.2, 0.2, 0.6], b: [1.2, h * 0.55, 0.6], r: 0.25 },
    { type: 'capsule', a: [-0.9, 0.2, 0.9], b: [-0.9, h * 0.4, 0.9], r: 0.22 },
  ];
  return { key, parts: p, shapes, footprint: 1.6, height: h + capR * 0.6 };
}

function smallFungusModel(key: string, family: number, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const colors = pal.fungi[family % pal.fungi.length]!;
  const n = rng.int(2, 4);
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, Math.PI * 2);
    const d = i === 0 ? 0 : rng.range(0.12, 0.3);
    const k = i === 0 ? 1 : rng.range(0.45, 0.75);
    mushroomGeometry(p, rng, { family, h: 0.6 * k, capR: 0.26 * k, colors, at: [Math.cos(a) * d * 1.3, 0, Math.sin(a) * d * 1.3], seg: 8, bend: 0.05 });
  }
  return { key, parts: p, shapes: [], footprint: 0.45, height: 0.8 };
}

function sproutModel(key: string, variant: number, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const base = rgb(pal.sprout[0]);
  const tip = rgb(pal.sprout[1], 1);
  const n = rng.int(6, 9);
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, Math.PI * 2);
    const d = rng.range(0, 0.16);
    const h = rng.range(0.28, 0.6) * (variant === 2 ? 1.4 : 1);
    blade(p.glow, { root: [Math.cos(a) * d, -0.03, Math.sin(a) * d], dir: a, lean: rng.range(0.1, 0.35), h, w: rng.range(0.025, 0.05), base: shade(base, 0.6), tip: mixColor(base, tip, variant === 1 ? 0.9 : 0.6), curl: rng.range(0.1, 0.4) });
  }
  // Chunk 16a: glowing bulb-tipped stalks — teal on variant 0, accent magenta on 1, mixed on 2.
  const grng = growthRng(key, pal);
  const accent = rgb(pal.root[2], 1);
  const bulbs = variant === 2 ? 5 : 3;
  for (let i = 0; i < bulbs; i++) {
    const a = grng.range(0, Math.PI * 2);
    const d = grng.range(0.04, 0.22);
    const hh = grng.range(0.3, 0.62) * (variant === 2 ? 1.3 : 1);
    const col = variant === 1 || (variant === 2 && i % 2 === 1) ? accent : tip;
    const lean: P3 = [Math.cos(a) * grng.range(0.03, 0.12), 0, Math.sin(a) * grng.range(0.03, 0.12)];
    const at: P3 = [Math.cos(a) * d, -0.03, Math.sin(a) * d];
    lathe(p.glow, { profile: [[0.012, 0], [0.008, hh * 0.9], [0.001, hh]], colors: [shade(base, 0.5), mixColor(base, col, 0.5), col], seg: 3, at, bend: lean });
    const br = grng.range(0.03, 0.05);
    lathe(p.glow, { profile: [[0.001, -br], [br * 0.9, -br * 0.4], [br, br * 0.3], [0.001, br * 1.1]], colors: [col, col, mixColor(col, rgb('#ffffff', 1), 0.45), col], seg: 5, at: [at[0] + lean[0], at[1] + hh, at[2] + lean[2]] });
  }
  return { key, parts: p, shapes: [], footprint: 0.25, height: 0.5 };
}

function pebbleModel(key: string, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const base = rgb(pal.rock[0]);
  const top = rgb(pal.rock[1]);
  const n = rng.int(2, 4);
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, Math.PI * 2);
    const d = i === 0 ? 0 : rng.range(0.2, 0.45);
    boulder(p.matte, rng, { r: rng.range(0.12, 0.26), flat: rng.range(0.5, 0.8), base, top, at: [Math.cos(a) * d, -0.05, Math.sin(a) * d], yaw: rng.range(0, 6.28), jitter: 0.25, coarse: true });
  }
  return { key, parts: p, shapes: [], footprint: 0.45, height: 0.3 };
}

function shardDecorModel(key: string, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const shell = rgb(pal.crystal[0], 1);
  const light = rgb(pal.crystal[1], 1);
  const core = rgb(pal.crystal[2], 1);
  const n = rng.int(2, 3);
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, Math.PI * 2);
    crystalPrism(p.glow, rng, { base: [Math.cos(a) * 0.08 * i, 0, Math.sin(a) * 0.08 * i], dir: [Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4], r: rng.range(0.04, 0.07), h: rng.range(0.22, 0.4), sides: 5, shell: shade(shell, 0.8), light, core });
  }
  return { key, parts: p, shapes: [], footprint: 0.2, height: 0.35 };
}

function springcapModel(key: string, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const [capHex, rimHex, stemHex] = pal.springcap;
  const cap = rgb(capHex);
  const rim = rgb(rimHex, 1);
  const stem = rgb(stemHex);
  const h = 0.55;
  const R = 1.25;
  lathe(p.matte, { profile: [[0.75, -0.2], [0.55, 0.1], [0.45, h * 0.6], [0.5, h]], colors: [shade(stem, 0.7), stem, stem, shade(stem, 1.1)], seg: 14 });
  // Broad, slightly dished cap (trampoline-like).
  lathe(p.waxy, { profile: [[R, h], [R * 1.02, h + 0.12], [R * 0.85, h + 0.26], [R * 0.5, h + 0.3], [0.001, h + 0.26]], colors: [shade(cap, 0.8), cap, cap, mixColor(cap, rim, 0.3), mixColor(cap, rim, 0.5)], seg: 20, rng, wobble: 0.03 });
  // Glowing rim + concentric target ring on top.
  lathe(p.glow, { profile: [[R * 1.04, h + 0.1], [R * 1.05, h + 0.15], [R * 0.98, h + 0.2]], colors: [rim, rim, shade(rim, 0.8)], seg: 20 });
  lathe(p.glow, { profile: [[R * 0.6, h + 0.285], [R * 0.52, h + 0.3], [R * 0.44, h + 0.305]], colors: [rim, rim, rim], seg: 20 });
  // Underside gills.
  lathe(p.glow, { profile: [[R * 0.98, h + 0.005], [0.5, h - 0.02]], colors: [shade(rim, 0.55), shade(rim, 0.25)], seg: 20, flipNormals: true });
  return { key, parts: p, shapes: [], footprint: R * 1.05, height: h + 0.3 };
}


// ------------------------------------------------------------------ fungal growth (chunk 16a)

/** Separate RNG for overlay growth so adding it never reshuffles a model's base geometry. */
function growthRng(key: string, palette: PropPalette): Rng {
  return new Rng(hashString(`${key}|growth|${palette.root.join()}`));
}

/**
 * Glowing magenta (biome accent) mycelial veins crawling down over a rounded rock: meandering
 * tapered tubes on the surface of the ellipsoid (centre `c`, radii `r`/`ry`), each ending in the
 * ground, with small glowing nodules. Vertex alpha 1 → the matte material's masked emission.
 */
export function fungalVeins(b: GeoBuilder, rng: Rng, o: { c: P3; r: number; ry: number; count: number; accent: RGBA; thick?: number }): void {
  const thick = o.thick ?? 1;
  const hot = withA(o.accent, 1);
  const dim = withA(shade(o.accent, 0.75), 0.85);
  for (let v = 0; v < o.count; v++) {
    let a = rng.range(0, Math.PI * 2);
    let lat = rng.range(0.55, 1.15);
    const pts: P3[] = [];
    const n = 7;
    for (let i = 0; i < n; i++) {
      const cl = Math.cos(lat), sl = Math.sin(lat);
      const k = 1.04;
      pts.push([o.c[0] + Math.cos(a) * cl * o.r * k, o.c[1] + sl * o.ry * k, o.c[2] + Math.sin(a) * cl * o.r * k]);
      lat -= rng.range(0.18, 0.3);
      a += rng.range(-0.28, 0.28);
    }
    const r0 = Math.min(0.07, o.r * 0.045) * thick;
    tube(b, { pts, radii: pts.map((_, i) => r0 * (1 - (i / (n - 1)) * 0.6)), colors: pts.map((_, i) => (i < 3 ? hot : dim)), seg: 4 });
    // A side branch and a glowing nodule partway down.
    const j = rng.int(1, 3);
    const s0 = pts[j]!;
    const bdir = a + (rng.chance(0.5) ? 0.9 : -0.9);
    const bp: P3[] = [s0];
    let bl = Math.asin(Math.max(-1, Math.min(1, (s0[1] - o.c[1]) / (o.ry * 1.04))));
    let ba = Math.atan2(s0[2] - o.c[2], s0[0] - o.c[0]);
    for (let i = 0; i < 3; i++) {
      bl -= 0.22;
      ba += (bdir - ba) * 0.25;
      const cl = Math.cos(bl);
      bp.push([o.c[0] + Math.cos(ba) * cl * o.r * 1.04, o.c[1] + Math.sin(bl) * o.ry * 1.04, o.c[2] + Math.sin(ba) * cl * o.r * 1.04]);
    }
    tube(b, { pts: bp, radii: [r0 * 0.8, r0 * 0.6, r0 * 0.45, r0 * 0.3], colors: [hot, hot, dim, dim], seg: 3 });
    const q = pts[j + 1]!;
    lathe(b, { profile: [[0.001, -r0 * 1.8], [r0 * 1.7, -r0], [r0 * 1.9, 0], [r0 * 1.4, r0 * 1.2], [0.001, r0 * 1.9]], colors: [hot, hot, withA(mixColor(o.accent, rgb('#ffd0f0'), 0.4), 1), hot, hot], seg: 5, at: q });
  }
}

/**
 * Organic glowing growth ("heart"-like pod): a ribbed bulb wrapped in a few veins, hot core
 * colour inside the accent. Lives on the matte surface via the emissive mask.
 */
export function fungalPod(b: GeoBuilder, o: { at: P3; r: number; accent: RGBA; core: RGBA }): void {
  const ribs = 7;
  const R = o.r;
  const prof: [number, number][] = [[0.001, -R * 0.9], [R * 0.6, -R * 0.75], [R * 0.95, -R * 0.2], [R, R * 0.25], [R * 0.75, R * 0.8], [R * 0.3, R * 1.05], [0.001, R * 1.1]];
  lathe(b, { profile: prof, colors: prof.map((_, i) => withA(mixColor(o.core, o.accent, Math.abs(i - 3) / 3), 1)), seg: 10, at: o.at });
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * Math.PI * 2;
    const pts: P3[] = [];
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      const yy = -R * 0.9 + t * R * 2.0;
      const rr = Math.sin(Math.PI * Math.min(1, t * 1.05)) * R * 1.06 + 0.01;
      pts.push([o.at[0] + Math.cos(a + t * 0.4) * rr, o.at[1] + yy, o.at[2] + Math.sin(a + t * 0.4) * rr]);
    }
    tube(b, { pts, radii: pts.map((_, k) => R * 0.09 * (1 - Math.abs(k - 2.5) / 5)), colors: pts.map(() => withA(shade(o.accent, 0.6), 0.55)), seg: 3 });
  }
}

// ------------------------------------------------------------------ catalogue

export const DEPOSIT_TIERS: readonly DepositTier[] = ['standard', 'rich', 'rare'];
export const MODEL_KEYS = {
  crystal: (tier: DepositTier, v: number) => `crystal.${tier}.${v}`,
  boulder: (v: number) => `rock.boulder.${v}`,
  columns: (v: number) => `rock.columns.${v}`,
  slab: (v: number) => `rock.slab.${v}`,
  shardRock: (v: number) => `rock.shard.${v}`,
  arch: (v: number) => `rock.arch.${v}`,
  giantFungus: (family: number) => `fungi.giant.${family}`,
  smallFungus: (family: number) => `fungi.small.${family}`,
  sprout: (v: number) => `decor.sprout.${v}`,
  pebbles: (v: number) => `decor.pebbles.${v}`,
  shards: (v: number) => `decor.shards.${v}`,
  springcap: () => 'springcap',
} as const;

/** All model keys used by placement (variants per family). */
export function allModelKeys(): string[] {
  const keys: string[] = [];
  for (const t of DEPOSIT_TIERS) for (let v = 0; v < 3; v++) keys.push(MODEL_KEYS.crystal(t, v));
  for (let v = 0; v < 3; v++) keys.push(MODEL_KEYS.boulder(v));
  for (let v = 0; v < 2; v++) keys.push(MODEL_KEYS.columns(v), MODEL_KEYS.slab(v), MODEL_KEYS.shardRock(v), MODEL_KEYS.arch(v));
  for (let f = 0; f < 3; f++) keys.push(MODEL_KEYS.giantFungus(f), MODEL_KEYS.smallFungus(f));
  for (let v = 0; v < 3; v++) keys.push(MODEL_KEYS.sprout(v), MODEL_KEYS.pebbles(v));
  for (let v = 0; v < 2; v++) keys.push(MODEL_KEYS.shards(v));
  keys.push(MODEL_KEYS.springcap());
  for (const k of allBiomeModelKeys()) keys.push(k);
  return keys;
}

/** Build one model by key for a biome palette. Deterministic. */
export function buildModel(key: string, pal: PropPalette): ModelDef {
  return withContactAO(buildModelRaw(key, pal));
}

/**
 * Chunk 17 baked contact occlusion, shared by every prop / landmark / dressing model: vertex
 * colours darken toward the ground plane and on down-facing surfaces (cap undersides, overhangs),
 * so models sit IN the terrain on every preset (SSAO is High only). Colour only: emissive-mask
 * alpha, positions and collision are untouched.
 */
export function withContactAO<T extends { parts: Partial<Record<MaterialClass, GeoBuilder>>; height: number }>(m: T): T {
  if (__SPOREFALL_TEST_HOOKS__ && !GEO_AUDIT.ao) return m;
  const fade = Math.max(0.08, Math.min(0.7, m.height * 0.22));
  for (const [cls, g] of Object.entries(m.parts) as [MaterialClass, GeoBuilder | undefined][]) {
    if (!g) continue;
    const k = CONTACT_AO[cls];
    g.bakeGroundAO(0, { height: fade, strength: k.contact, under: k.under });
  }
  return m;
}

/** Contact-AO strength per material class (glow surfaces keep most of their emission). */
export const CONTACT_AO: Readonly<Record<MaterialClass, { contact: number; under: number }>> = {
  matte: { contact: 0.42, under: 0.26 },
  waxy: { contact: 0.34, under: 0.2 },
  glow: { contact: 0.2, under: 0.08 },
};

function buildModelRaw(key: string, pal: PropPalette): ModelDef {
  const [family, kind, vs] = key.split('.');
  const v = Number(vs ?? 0);
  if (family === 'crystal') return crystalModel(key, kind as DepositTier, v, pal);
  if (family === 'rock') {
    if (kind === 'boulder') return boulderModel(key, v, pal);
    if (kind === 'columns') return columnsModel(key, v, pal);
    if (kind === 'slab') return slabModel(key, v, pal);
    if (kind === 'shard') return shardRockModel(key, v, pal);
    if (kind === 'arch') return archModel(key, v, pal);
  }
  if (family === 'fungi') return kind === 'giant' ? giantFungusModel(key, v, pal) : smallFungusModel(key, v, pal);
  if (family === 'decor') {
    if (kind === 'sprout') return sproutModel(key, v, pal);
    if (kind === 'pebbles') return pebbleModel(key, pal);
    if (kind === 'shards') return shardDecorModel(key, pal);
  }
  if (family === 'springcap') return springcapModel(key, pal);
  const biome = buildBiomeModel(key, pal);
  if (biome) return biome;
  throw new Error(`Unknown model key "${key}"`);
}

const catalogCache = new WeakMap<PropPalette, Map<string, ReadonlyMap<string, ModelDef>>>();

/**
 * The whole catalogue for a palette. Models are pure functions of (key, palette) and are never
 * mutated after construction, so catalogues are cached per palette object (the belt builds seven
 * worlds per run and restarts rebuild them).
 */
export function buildModelCatalog(pal: PropPalette): ReadonlyMap<string, ModelDef> {
  let byLevel = catalogCache.get(pal);
  if (!byLevel) catalogCache.set(pal, (byLevel = new Map()));
  const cached = byLevel.get(detailLevel());
  if (cached) return cached;
  const m = new Map<string, ModelDef>();
  for (const k of allModelKeys()) m.set(k, buildModel(k, pal));
  byLevel.set(detailLevel(), m);
  return m;
}

export { affine };
