/**
 * EnemyModels — procedural, articulated wildlife meshes (spec §8.1, §12.3 "Wildlife"):
 * one shared anatomical language — dark chitin plates (flat-faceted, plum-charcoal with a cool rim),
 * fleshy mushroom undersides (warm, gill-striped), pale branching mycelium strands and luminous
 * sensory organs. Vertex alpha = emissive mask; the species glow colour comes from the material.
 *
 * Every part is assigned to a bone (rigid skinning): the view drives the bones procedurally
 * (ground-aligned IK legs, crouch, strike pose, death collapse) and renders each creature in ONE
 * skinned draw call. Model frame: +Y up, +Z forward (facing), +X = up × forward; metres.
 *
 * Budgets (§12.3, 1k–4k): Skitter ≈ 3.8k triangles (pustules + fanged maw, chunk 16a), Sporeling ≈ 2.5k, Leaper ≈ 1.7k, Bulwark ≈ 2.7k,
 * Nodekeeper ≈ 3.8k (elite).
 */
import { DETAIL, detailLevel, GEO_AUDIT, more } from './Detail';
import type { EnemyId } from '../config/enemies';
import { mulberry32 } from '../math/seededRandom';
import type { MeshData } from '../world/PlanetGeometry';
import { GeoBuilder, mixColor, rgb, shade, type P3, type RGBA } from './GeoBuilder';
import { organicLimb, sweep } from './Organic';

export interface BoneDef {
  readonly name: string;
  readonly parent: number;
  /** Model-space pivot (bind pose has no rotation). */
  readonly pivot: P3;
}

export interface LegDef {
  readonly hip: number;
  readonly knee: number;
  readonly hipPos: P3;
  readonly kneePos: P3;
  readonly footPos: P3;
  /** +1 / −1 side (model +X / −X). */
  readonly side: number;
  /** Gait phase offset (0..1). */
  readonly phase: number;
}

export interface EnemyModelDef {
  readonly species: EnemyId;
  readonly mesh: MeshData;
  readonly boneIndices: Uint8Array;
  readonly bones: readonly BoneDef[];
  readonly legs: readonly LegDef[];
  readonly triangles: number;
  /** Emissive colour (linear-ish 0..1) of the organs. */
  readonly glow: readonly [number, number, number];
  /** Stride length (m) for the gait cycle. */
  readonly stride: number;
  /** Bounding half extent for culling (m). */
  readonly extent: number;
}

// ---------------------------------------------------------------- shared palette

// Chunk 16a: purple-magenta carapaces with a bright pink rim toward the silhouette (keeps the
// outline readable against the dusky ground), magenta-rose undersides.
export const ANATOMY = {
  chitinDark: rgb('#2a1230'),
  chitin: rgb('#55225c'),
  // Chunk 16c: a cooler, brighter periwinkle rim (was pink #d064b8) — the outline separates from
  // magenta mushroom caps and the purple ground like an iridescent beetle shell.
  chitinRim: rgb('#a9b8ff'),
  flesh: rgb('#b04a6a'),
  fleshLight: rgb('#e88aa8'),
  fleshDeep: rgb('#6a2244'),
  mycelium: rgb('#e6dfcf', 0.12),
  myceliumDim: rgb('#bdb3a0', 0.05),
  bone: rgb('#d4c8b2'),
} as const;

/**
 * Chunk 16c: vertex alpha inside [HOT_MIN, HOT_MAX] marks a SELF-COLOURED glow organ (orange-yellow
 * spots, glowing maws): the enemy material emits the vertex colour itself there instead of the
 * species glow colour (`EnemyView` emissive chunk), so every species can carry the target image's
 * hot spots while keeping its own signature glow. Telegraph flares still brighten them.
 */
export const HOT_ALPHA = 0.95;
export const HOT_MIN = 0.925;
export const HOT_MAX = 0.975;
/** Self-coloured glow (see HOT_ALPHA). */
export const hot = (hex: string): RGBA => rgb(hex, HOT_ALPHA);
/** Orange-yellow spot and its darker rim (shared by every species). */
export const HOT_SPOT = hot('#ffc24a');
export const HOT_SPOT_RIM = hot('#e8641c');
export const HOT_MAW = hot('#ffb347');

// ---------------------------------------------------------------- vector helpers (P3 tuples)

type V = [number, number, number];
const add = (a: P3, b: P3): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: P3, b: P3): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: P3, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: P3, b: P3): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: P3): number => Math.hypot(a[0], a[1], a[2]);
const norm = (a: P3): V => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** Rodrigues rotation of v about unit axis k by angle a. */
const rot = (v: P3, k: P3, a: number): V => {
  const c = Math.cos(a), s = Math.sin(a);
  const kv = cross(k, v);
  const d = dot(k, v) * (1 - c);
  return [v[0] * c + kv[0] * s + k[0] * d, v[1] * c + kv[1] * s + k[1] * d, v[2] * c + kv[2] * s + k[2] * d];
};

// ---------------------------------------------------------------- primitives

interface EllipsoidOpts {
  c: P3;
  r: P3;
  seg: number;
  rings: number;
  /** Colour from the unit "sphere normal" (before scaling) and latitude 0 (bottom) … 1 (top). */
  color: (n: P3, lat: number, segIndex: number) => RGBA;
  /** Latitude range to build (0 bottom … 1 top). */
  latMin?: number;
  latMax?: number;
  flat?: boolean;
  /** Tilt about X (radians, nose up positive) applied around the centre. */
  tiltX?: number;
  jitter?: number;
  seed?: number;
}

/** Ellipsoid (or a latitude band of one): smooth or flat-faceted. */
export function ellipsoid(b: GeoBuilder, o0: EllipsoidOpts): void {
  // Detail pass: segments / rings × DETAIL.body; the colour callback still sees the ORIGINAL
  // segment index so striped / veined patterns keep their count.
  const k = DETAIL.body;
  const o: EllipsoidOpts = { ...o0, seg: more(o0.seg, k), rings: more(o0.rings, k), color: (n, lat, si) => o0.color(n, lat, Math.floor(si / k)) };
  const latMin = o.latMin ?? 0;
  const latMax = o.latMax ?? 1;
  const rnd = mulberry32(o.seed ?? 7);
  const jit: number[] = [];
  for (let i = 0; i <= (o.rings + 1) * (o.seg + 1); i++) jit.push(1 + (rnd() * 2 - 1) * (o.jitter ?? 0));
  const tilt = o.tiltX ?? 0;
  const point = (iu: number, iv: number): { p: V; n: V; s: V; lat: number } => {
    const lat = latMin + ((latMax - latMin) * iv) / o.rings;
    const th = Math.PI * (lat - 0.5); // −π/2 … π/2
    const ph = ((iu % o.seg) / o.seg) * Math.PI * 2;
    const s: V = [Math.cos(th) * Math.sin(ph), Math.sin(th), Math.cos(th) * Math.cos(ph)];
    const j = jit[(iv * (o.seg + 1) + (iu % o.seg)) % jit.length]!;
    let p: V = [s[0] * o.r[0] * j, s[1] * o.r[1] * j, s[2] * o.r[2] * j];
    let n: V = norm([s[0] / o.r[0], s[1] / o.r[1], s[2] / o.r[2]]);
    if (tilt) {
      p = rot(p, [1, 0, 0], -tilt);
      n = rot(n, [1, 0, 0], -tilt);
    }
    return { p: add(p, o.c), n, s, lat };
  };
  if (o.flat) {
    for (let iv = 0; iv < o.rings; iv++) {
      for (let iu = 0; iu < o.seg; iu++) {
        const a = point(iu, iv), bb = point(iu + 1, iv), c = point(iu + 1, iv + 1), d = point(iu, iv + 1);
        const mid = norm(add(add(a.s, bb.s), add(c.s, d.s)));
        const col = o.color(mid, (a.lat + c.lat) * 0.5, iu);
        b.flatTri(a.p, bb.p, c.p, col);
        b.flatTri(a.p, c.p, d.p, col);
      }
    }
    return;
  }
  const base = b.vertexCount;
  const idx0 = b.indexCount;
  for (let iv = 0; iv <= o.rings; iv++) {
    for (let iu = 0; iu <= o.seg; iu++) {
      const q = point(iu, iv);
      b.vertex(q.p, q.n, o.color(q.s, q.lat, iu));
    }
  }
  const row = o.seg + 1;
  for (let iv = 0; iv < o.rings; iv++) {
    for (let iu = 0; iu < o.seg; iu++) {
      const i0 = base + iv * row + iu;
      b.tri(i0, i0 + 1, i0 + row + 1);
      b.tri(i0, i0 + row + 1, i0 + row);
    }
  }
  // Chunk 17: normals from the jittered surface, welded across the u seam and the poles.
  if (o.jitter) b.smoothNormals(base, idx0);
}

/**
 * Limb segment from a to c. Chunk 17: an ORGANIC segment (shared `organicLimb`: three rings with a
 * slight muscle bulge and bow, domed caps, smooth normals) instead of the flat tapered prism that
 * read as a stretched box. `flat` is kept for call compatibility; crisp chitin stays on the plates
 * (`ellipsoid` with `flat: true`), which is where the faceting is intended.
 */
export function limb(b: GeoBuilder, a: P3, c: P3, r0: number, r1: number, sides0: number, col0: RGBA, col1: RGBA = col0, flat = true): void {
  if (__SPOREFALL_TEST_HOOKS__ && !GEO_AUDIT.organic) return prismLimb(b, a, c, r0, r1, sides0, col0, col1, flat);
  const sides = more(Math.max(5, sides0), DETAIL.limb);
  organicLimb(b, a, c, r0, r1, sides, col0, col1);
}

/** QA A/B only (test build, `GEO_AUDIT.organic` off): the pre-chunk-17 flat tapered prism. */
function prismLimb(b: GeoBuilder, a: P3, c: P3, r0: number, r1: number, sides0: number, col0: RGBA, col1: RGBA, flat: boolean): void {
  const sides = more(sides0, DETAIL.limb);
  const d = norm(sub(c, a));
  const u = norm(Math.abs(d[1]) < 0.9 ? cross(d, [0, 1, 0]) : cross(d, [1, 0, 0]));
  const w = cross(d, u);
  const ring = (centre: P3, r: number, k: number): V => {
    const ang = (k / sides) * Math.PI * 2;
    return add(centre, add(mul(u, Math.cos(ang) * r), mul(w, Math.sin(ang) * r)));
  };
  for (let k = 0; k < sides; k++) {
    const p0 = ring(a, r0, k), p1 = ring(a, r0, k + 1), p2 = ring(c, r1, k + 1), p3 = ring(c, r1, k);
    if (flat) b.flatQuad(p0, p1, p2, p3, col0, col1);
    else {
      const n0 = norm(sub(p0, a)), n1 = norm(sub(p1, a));
      const i0 = b.vertex(p0, n0, col0), i1 = b.vertex(p1, n1, col0), i2 = b.vertex(p2, n1, col1), i3 = b.vertex(p3, n0, col1);
      b.tri(i0, i1, i2);
      b.tri(i0, i2, i3);
    }
    b.flatTri(c, p3, p2, col1);
    b.flatTri(a, p1, p0, col0);
  }
}

/** Curved hooked claw: ONE continuous tapered sweep bending about `axis` (was a chain of capped prisms). */
export function claw(b: GeoBuilder, base: P3, dir: P3, axis: P3, length: number, r: number, col: RGBA, tip: RGBA, bend = 0.45, segs = 3): void {
  let p: V = [base[0], base[1], base[2]];
  let d = norm(dir);
  const k = norm(axis);
  if (__SPOREFALL_TEST_HOOKS__ && !GEO_AUDIT.organic) {
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs;
      const q = add(p, mul(d, length / segs));
      prismLimb(b, p, q, r * (1 - t0 * 0.85), r * (1 - t1 * 0.85) + 0.002, 4, mixColor(col, tip, t0), mixColor(col, tip, t1), true);
      p = q;
      d = norm(rot(d, k, bend));
    }
    return;
  }
  const pts: P3[] = [p];
  const radii: number[] = [r];
  const cols: RGBA[] = [col];
  for (let i = 0; i < segs; i++) {
    const t1 = (i + 1) / segs;
    p = add(p, mul(d, length / segs));
    pts.push(p);
    radii.push(r * (1 - t1 * 0.85) + 0.002);
    cols.push(mixColor(col, tip, t1));
    d = norm(rot(d, k, bend));
  }
  sweep(b, { pts, radii, colors: cols, sides: more(4, DETAIL.limb) });
}

/** Mycelium strand along a polyline (thin, pale, faintly luminous): one continuous sweep. */
export function strand(b: GeoBuilder, pts: readonly P3[], r0: number, r1: number, col: RGBA): void {
  const n = pts.length;
  if (__SPOREFALL_TEST_HOOKS__ && !GEO_AUDIT.organic) {
    for (let i = 0; i < n - 1; i++) prismLimb(b, pts[i]!, pts[i + 1]!, r0 + (r1 - r0) * (i / (n - 1)), r0 + (r1 - r0) * ((i + 1) / (n - 1)), 4, col, col, true);
    return;
  }
  sweep(b, { pts, radii: pts.map((_, i) => r0 + (r1 - r0) * (i / (n - 1))), colors: pts.map(() => col), sides: more(4, DETAIL.limb) });
}

/** Glowing orb (eye / sac / pore). */
export function orb(b: GeoBuilder, c: P3, r: number, col: RGBA, seg = 6, rings = 4, stretch: P3 = [1, 1, 1], veins?: RGBA): void {
  ellipsoid(b, {
    c, r: [r * stretch[0], r * stretch[1], r * stretch[2]], seg, rings,
    color: (_n, _lat, si) => (veins && si % 3 === 0 ? veins : col),
  });
}

/**
 * Glowing orange-yellow pustules on the upper surface of an (optionally X-tilted) ellipsoid
 * (centre `c`, radii `r`): spots = [latitude 0..1, longitude rad, size m]. `rim` adds a darker
 * collar under each spot (more triangles; the Skitter's signature).
 */
export function hotSpots(b: GeoBuilder, c: P3, r: P3, tiltX: number, spots: readonly (readonly [number, number, number])[], rim = true): void {
  for (const [lat, lon, size] of spots) {
    const th = Math.PI * (lat - 0.5);
    const sp: V = [Math.cos(th) * Math.sin(lon), Math.sin(th), Math.cos(th) * Math.cos(lon)];
    let pt: V = [sp[0] * r[0], sp[1] * r[1], sp[2] * r[2]];
    let nn: V = norm([sp[0] / r[0], sp[1] / r[1], sp[2] / r[2]]);
    if (tiltX) {
      pt = rot(pt, [1, 0, 0], -tiltX);
      nn = rot(nn, [1, 0, 0], -tiltX);
    }
    const at = add(add(pt, c), mul(nn, size * 0.35));
    if (rim) orb(b, add(at, mul(nn, -size * 0.25)), size * 1.25, HOT_SPOT_RIM, 5, 2, [1, 0.55, 1]);
    orb(b, at, size, HOT_SPOT, rim ? 6 : 5, 3, [1, 0.8, 1]);
  }
}

// ---------------------------------------------------------------- skitter

const SKITTER_GLOW: [number, number, number] = [1.0, 0.58, 0.12];

function chitinShade(n: P3, lat: number, under: RGBA, top: RGBA = ANATOMY.chitin): RGBA {
  // Underside flesh, chitin above with a cool rim toward the silhouette.
  if (lat < 0.38) return mixColor(under, shade(under, 0.8), Math.max(0, 0.38 - lat) * 2);
  const rim = Math.max(0, 1 - Math.abs(n[1]) * 1.6);
  return mixColor(top, ANATOMY.chitinRim, rim * 0.45);
}

function buildSkitter(): EnemyModelDef {
  const b = new GeoBuilder();
  const bones: BoneDef[] = [];
  const bone = (name: string, parent: number, pivot: P3): number => {
    bones.push({ name, parent, pivot });
    return bones.length - 1;
  };
  const Y = 0.38; // thorax height: low profile
  const ROOT = bone('root', -1, [0, Y, 0]);
  const HEAD = bone('head', ROOT, [0, Y - 0.02, 0.3]);
  const MANDL = bone('mandL', HEAD, [0.07, Y - 0.08, 0.56]);
  const MANDR = bone('mandR', HEAD, [-0.07, Y - 0.08, 0.56]);
  const ABD = bone('abdomen', ROOT, [0, Y + 0.04, -0.26]);
  const glowEye = rgb('#ffb15a', 1);
  const glowDim = rgb('#ff7a2a', 0.55);
  const plateEdge = rgb('#a04a96');
  const pustules = (c: P3, r: P3, tiltX: number, spots: readonly (readonly [number, number, number])[]) => hotSpots(b, c, r, tiltX, spots);

  /** Chitin plate band: dark shell with a lighter rim band along its lower edge. */
  const plate = (c: P3, r: P3, tiltX: number, base: RGBA) =>
    ellipsoid(b, { c, r, seg: 12, rings: 4, latMin: 0.5, latMax: 1, flat: true, tiltX, color: (n, lat) => (lat < 0.6 ? plateEdge : mixColor(base, ANATOMY.chitinRim, Math.max(0, 1 - n[1] * 1.5) * 0.55)) });

  // --- thorax core + overlapping carapace plates
  b.bone = ROOT;
  ellipsoid(b, { c: [0, Y, 0], r: [0.29, 0.16, 0.32], seg: 10, rings: 6, color: (n, lat) => chitinShade(n, lat, ANATOMY.flesh) });
  plate([0, Y + 0.04, 0.12], [0.33, 0.18, 0.24], 0.12, ANATOMY.chitinDark);
  plate([0, Y + 0.06, -0.1], [0.32, 0.19, 0.22], -0.08, ANATOMY.chitin);
  pustules([0, Y + 0.04, 0.12], [0.33, 0.18, 0.24], 0.12, [[0.78, 0.9, 0.035], [0.75, -1.0, 0.03], [0.86, 0.1, 0.028]]);
  pustules([0, Y + 0.06, -0.1], [0.32, 0.19, 0.22], -0.08, [[0.8, 1.6, 0.032], [0.78, -1.7, 0.034], [0.72, 2.6, 0.026], [0.72, -2.5, 0.028]]);
  // dorsal thorns + pale mycelium seam along the spine (silhouette and readability)
  claw(b, [0.09, Y + 0.22, 0.04], [0.25, 1, -0.45], [1, 0, 0], 0.15, 0.034, ANATOMY.chitinDark, ANATOMY.bone, -0.35, 2);
  claw(b, [-0.09, Y + 0.22, 0.04], [-0.25, 1, -0.45], [1, 0, 0], 0.15, 0.034, ANATOMY.chitinDark, ANATOMY.bone, -0.35, 2);
  strand(b, [[0, Y + 0.2, 0.3], [0.02, Y + 0.25, 0.1], [0, Y + 0.25, -0.12], [-0.02, Y + 0.2, -0.3]], 0.016, 0.012, ANATOMY.mycelium);
  // underside gill ridges
  for (let i = -2; i <= 2; i++) limb(b, [-0.17, Y - 0.14, i * 0.08], [0.17, Y - 0.14, i * 0.08], 0.018, 0.018, 3, ANATOMY.fleshLight);

  // --- head, brow, eyes, mouth
  b.bone = HEAD;
  ellipsoid(b, { c: [0, Y - 0.03, 0.45], r: [0.18, 0.13, 0.17], seg: 10, rings: 5, color: (n, lat) => chitinShade(n, lat, ANATOMY.fleshDeep) });
  plate([0, Y + 0.02, 0.44], [0.21, 0.1, 0.17], 0.28, ANATOMY.chitinDark);
  orb(b, [0.075, Y + 0.03, 0.6], 0.05, glowEye);
  orb(b, [-0.075, Y + 0.03, 0.6], 0.05, glowEye);
  orb(b, [0.15, Y - 0.005, 0.555], 0.032, glowEye, 5, 3);
  orb(b, [-0.15, Y - 0.005, 0.555], 0.032, glowEye, 5, 3);
  // Fanged glowing maw (chunk 16a): a hot orange throat ringed by pale fangs.
  ellipsoid(b, { c: [0, Y - 0.1, 0.55], r: [0.11, 0.075, 0.07], seg: 8, rings: 4, color: (_n, lat) => (lat > 0.25 && lat < 0.75 ? hot('#ffd27a') : ANATOMY.fleshDeep) });
  for (let i = 0; i < 4; i++) {
    const x = -0.075 + i * 0.05;
    claw(b, [x, Y - 0.04, 0.6], [x * 0.6, -1, 0.35], [1, 0, 0], 0.08 - Math.abs(x) * 0.25, 0.016, ANATOMY.bone, rgb('#fff6ea'), 0.2, 2);
    claw(b, [x * 0.9, Y - 0.165, 0.595], [x * 0.6, 1, 0.35], [1, 0, 0], 0.06 - Math.abs(x) * 0.2, 0.014, ANATOMY.bone, rgb('#fff6ea'), -0.2, 2);
  }
  // sensory feelers
  strand(b, [[0.05, Y + 0.08, 0.57], [0.13, Y + 0.17, 0.72], [0.22, Y + 0.18, 0.84]], 0.013, 0.005, ANATOMY.myceliumDim);
  strand(b, [[-0.05, Y + 0.08, 0.57], [-0.13, Y + 0.17, 0.72], [-0.22, Y + 0.18, 0.84]], 0.013, 0.005, ANATOMY.myceliumDim);

  // --- mandibles (hooks curving inward)
  b.bone = MANDL;
  claw(b, [0.07, Y - 0.08, 0.57], [0.15, -0.25, 1], [0, 1, 0], 0.23, 0.034, ANATOMY.bone, ANATOMY.chitinDark, -0.5);
  b.bone = MANDR;
  claw(b, [-0.07, Y - 0.08, 0.57], [-0.15, -0.25, 1], [0, 1, 0], 0.23, 0.034, ANATOMY.bone, ANATOMY.chitinDark, 0.5);

  // --- abdomen: banded plates, gill underside, mycelium veins, spore pores
  b.bone = ABD;
  const AY = Y + 0.09;
  ellipsoid(b, { c: [0, AY, -0.52], r: [0.31, 0.26, 0.37], seg: 12, rings: 7, tiltX: 0.2, color: (n, lat) => {
    if (lat < 0.42) return Math.floor(lat * 22) % 2 === 0 ? ANATOMY.flesh : ANATOMY.fleshLight;
    return chitinShade(n, lat, ANATOMY.flesh);
  } });
  for (let k = 0; k < 3; k++) {
    const z = -0.32 - k * 0.2;
    plate([0, AY + 0.04 + k * 0.01, z], [0.32 - k * 0.02, 0.25 - k * 0.02, 0.13], 0.25, k % 2 ? ANATOMY.chitin : ANATOMY.chitinDark);
  }
  for (let k = 0; k < 3; k++) {
    const z = -0.32 - k * 0.2;
    pustules([0, AY + 0.04 + k * 0.01, z], [0.32 - k * 0.02, 0.25 - k * 0.02, 0.13], 0.25, k === 0 ? [[0.8, 0.7, 0.045], [0.8, -0.8, 0.04], [0.62, 1.9, 0.034], [0.6, -1.9, 0.036]] : k === 1 ? [[0.86, 0.1, 0.05], [0.7, 1.3, 0.04], [0.7, -1.4, 0.042]] : [[0.75, 0.6, 0.038], [0.72, -0.5, 0.034]]);
  }
  strand(b, [[0, AY + 0.27, -0.32], [0.08, AY + 0.29, -0.5], [0.16, AY + 0.23, -0.7], [0.2, AY + 0.11, -0.82]], 0.018, 0.008, ANATOMY.mycelium);
  strand(b, [[0, AY + 0.27, -0.32], [-0.1, AY + 0.28, -0.52], [-0.17, AY + 0.21, -0.72]], 0.018, 0.008, ANATOMY.mycelium);
  strand(b, [[0.08, AY + 0.29, -0.5], [0.02, AY + 0.25, -0.74], [0, AY + 0.15, -0.86]], 0.014, 0.006, ANATOMY.mycelium);
  orb(b, [0.1, AY - 0.06, -0.86], 0.038, glowDim, 5, 3);
  orb(b, [-0.1, AY - 0.06, -0.86], 0.038, glowDim, 5, 3);
  orb(b, [0, AY + 0.06, -0.88], 0.032, glowDim, 5, 3);

  // --- six hooked legs (two tripods), low and wide
  const legs: LegDef[] = [];
  const zs = [0.24, 0.02, -0.2];
  for (let side = 1; side >= -1; side -= 2) {
    for (let i = 0; i < 3; i++) {
      const zh = zs[i]!;
      const zoff = i === 0 ? 0.14 : i === 2 ? -0.14 : 0;
      const hipPos: P3 = [side * 0.25, Y - 0.01, zh];
      const kneePos: P3 = [side * 0.56, Y + 0.25, zh * 1.45 + zoff];
      const footPos: P3 = [side * 0.82, 0.0, zh * 2.0 + zoff * 1.8];
      const hip = bone(`hip${legs.length}`, ROOT, hipPos);
      const knee = bone(`knee${legs.length}`, hip, kneePos);
      b.bone = hip;
      limb(b, hipPos, kneePos, 0.088, 0.066, 5, ANATOMY.chitin, ANATOMY.chitinRim);
      // thorn on the upper segment
      const mid = add(hipPos, mul(sub(kneePos, hipPos), 0.55));
      claw(b, mid, [side * 0.3, 1, 0], [0, 0, 1], 0.1, 0.024, ANATOMY.chitinDark, ANATOMY.bone, side * 0.3, 2);
      b.bone = knee;
      orb(b, kneePos, 0.07, ANATOMY.fleshLight, 6, 3);
      const lowerEnd = add(footPos, [side * -0.03, 0.13, 0]);
      limb(b, kneePos, lowerEnd, 0.062, 0.036, 5, ANATOMY.chitinDark, ANATOMY.chitin);
      // hooked tip curling inward to the foot point
      claw(b, lowerEnd, sub(footPos, lowerEnd), [0, 0, side], 0.16, 0.034, ANATOMY.chitin, ANATOMY.bone, 0.32, 3);
      // tripod gait: (+front, −mid, +back) vs the rest
      const group = (side > 0 ? i % 2 === 0 : i === 1) ? 0 : 0.5;
      legs.push({ hip, knee, hipPos, kneePos, footPos, side, phase: group });
    }
  }
  return {
    species: 'skitter', mesh: b.build(), boneIndices: b.boneIndices(), bones, legs, triangles: b.triangleCount,
    glow: SKITTER_GLOW, stride: 0.55, extent: 1.2,
  };
}

// ---------------------------------------------------------------- sporeling

const SPORELING_GLOW: [number, number, number] = [0.72, 1.0, 0.25];

function buildSporeling(): EnemyModelDef {
  const b = new GeoBuilder();
  const bones: BoneDef[] = [];
  const bone = (name: string, parent: number, pivot: P3): number => {
    bones.push({ name, parent, pivot });
    return bones.length - 1;
  };
  const ROOT = bone('root', -1, [0, 0.6, 0]);
  const sac = rgb('#d8ff62', 1);
  const sacVein = rgb('#7fae2c', 0.55);
  const eye = rgb('#e9ff8a', 1);
  const capTop = rgb('#3b2d44');
  const capSpot = HOT_SPOT;
  const gill = rgb('#d6926c');
  const gillDark = rgb('#a5644d');

  // --- pelvis mass
  b.bone = ROOT;
  ellipsoid(b, { c: [0, 0.64, 0], r: [0.29, 0.2, 0.28], seg: 10, rings: 5, color: (n, lat) => chitinShade(n, lat, ANATOMY.flesh) });
  hotSpots(b, [0, 0.64, 0], [0.29, 0.2, 0.28], 0, [[0.62, 1.4, 0.04], [0.6, -1.5, 0.04], [0.66, 2.6, 0.035], [0.64, -2.5, 0.035]], false);

  // --- four stocky legs with splayed fleshy feet
  const legs: LegDef[] = [];
  for (const zl of [0.16, -0.16]) {
    for (let side = 1; side >= -1; side -= 2) {
      const hipPos: P3 = [side * 0.2, 0.58, zl];
      const kneePos: P3 = [side * 0.44, 0.5, zl * 1.9];
      const footPos: P3 = [side * 0.5, 0.0, zl * 2.3];
      const hip = bone(`hip${legs.length}`, ROOT, hipPos);
      const knee = bone(`knee${legs.length}`, hip, kneePos);
      b.bone = hip;
      limb(b, hipPos, kneePos, 0.115, 0.095, 6, ANATOMY.chitin, ANATOMY.chitinRim);
      b.bone = knee;
      orb(b, kneePos, 0.1, ANATOMY.fleshDeep, 6, 3);
      const ankle = add(footPos, [0, 0.1, 0]);
      limb(b, kneePos, ankle, 0.09, 0.07, 6, ANATOMY.chitinDark, ANATOMY.chitin);
      ellipsoid(b, { c: [footPos[0], 0.05, footPos[2] + 0.04], r: [0.12, 0.06, 0.15], seg: 8, rings: 3, color: (_n, lat) => (lat < 0.5 ? ANATOMY.fleshDeep : ANATOMY.flesh) });
      for (let t = -1; t <= 1; t++) claw(b, [footPos[0] + t * 0.06, 0.04, footPos[2] + 0.15], [t * 0.3, -0.25, 1], [1, 0, 0], 0.08, 0.025, ANATOMY.bone, ANATOMY.chitinDark, 0.5, 2);
      // diagonal gait pairs
      const phase = (side > 0) === (zl > 0) ? 0 : 0.5;
      legs.push({ hip, knee, hipPos, kneePos, footPos, side, phase });
    }
  }

  const TORSO = bone('torso', ROOT, [0, 0.74, 0]);
  const HEAD = bone('head', TORSO, [0, 1.28, 0.22]);
  const JAW = bone('jaw', HEAD, [0, 1.41, 0.54]);
  const CAP = bone('cap', TORSO, [0, 1.42, -0.06]);
  const SAC0 = bone('sac0', CAP, [0, 1.9, -0.2]);
  const SAC1 = bone('sac1', CAP, [0.3, 1.8, -0.04]);
  const SAC2 = bone('sac2', CAP, [-0.3, 1.8, -0.04]);

  // --- torso: gill-striped belly in front, chitin plates behind
  b.bone = TORSO;
  ellipsoid(b, { c: [0, 1.0, 0.05], r: [0.31, 0.42, 0.29], seg: 12, rings: 7, color: (n, lat) => {
    if (n[2] > 0.15) return Math.floor(lat * 16) % 2 === 0 ? gill : gillDark;
    return chitinShade(n, Math.max(lat, 0.6), ANATOMY.flesh);
  } });
  for (let k = 0; k < 3; k++) {
    ellipsoid(b, { c: [0, 0.82 + k * 0.2, -0.06], r: [0.34 - k * 0.03, 0.12, 0.3 - k * 0.02], seg: 10, rings: 3, latMin: 0.5, latMax: 1, flat: true, tiltX: -1.2, color: (n) => mixColor(k % 2 ? ANATOMY.chitin : ANATOMY.chitinDark, ANATOMY.chitinRim, Math.max(0, 1 - Math.abs(n[2]) * 1.3) * 0.5) });
  }
  limb(b, [0, 1.2, 0.14], [0, 1.36, 0.32], 0.14, 0.12, 7, ANATOMY.flesh, ANATOMY.fleshDeep, false);

  // --- head with eyes and the spitter tube
  b.bone = HEAD;
  ellipsoid(b, { c: [0, 1.44, 0.4], r: [0.19, 0.16, 0.21], seg: 10, rings: 5, color: (n, lat) => chitinShade(n, lat, ANATOMY.fleshDeep) });
  ellipsoid(b, { c: [0, 1.5, 0.37], r: [0.21, 0.09, 0.2], seg: 8, rings: 3, latMin: 0.5, latMax: 1, flat: true, tiltX: 0.2, color: () => ANATOMY.chitinDark });
  orb(b, [0.11, 1.5, 0.56], 0.036, eye);
  orb(b, [-0.11, 1.5, 0.56], 0.036, eye);
  orb(b, [0.16, 1.45, 0.51], 0.024, eye, 5, 3);
  orb(b, [-0.16, 1.45, 0.51], 0.024, eye, 5, 3);
  b.bone = JAW;
  limb(b, [0, 1.41, 0.55], [0, 1.39, 0.72], 0.085, 0.1, 8, ANATOMY.flesh, ANATOMY.fleshLight, false);
  limb(b, [0, 1.39, 0.72], [0, 1.389, 0.745], 0.105, 0.085, 8, rgb('#b8e65a', 0.45));
  // Glowing maw (chunk 16c): the spitter tube's throat burns orange.
  limb(b, [0, 1.389, 0.745], [0, 1.39, 0.7], 0.07, 0.05, 6, HOT_MAW);

  // --- mushroom cap (chitin-dark top with pale speckles, warm gilled underside), tilted back
  b.bone = CAP;
  const capC: P3 = [0, 1.58, -0.12];
  const R = 0.72;
  const seg = 16;
  const tilt = -0.22;
  const capPt = (a: number, r: number, y: number): V => {
    const p: V = [Math.sin(a) * r, y, Math.cos(a) * r];
    return add(rot(p, [1, 0, 0], tilt), capC);
  };
  const rings: [number, number][] = [[0, 0.34], [0.3, 0.31], [0.55, 0.24], [0.75, 0.13], [0.9, 0.02], [1.0, -0.06]];
  const rnd = mulberry32(99);
  for (let k = 0; k < seg; k++) {
    const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
    for (let j = 0; j < rings.length - 1; j++) {
      const [r0, y0] = rings[j]!, [r1, y1] = rings[j + 1]!;
      const speck = rnd() < 0.22 && j > 0 && j < 4;
      const col = speck ? capSpot : mixColor(capTop, ANATOMY.chitinRim, j / rings.length * 0.6);
      b.flatQuad(capPt(a1, r1 * R, y1), capPt(a0, r1 * R, y1), capPt(a0, r0 * R, y0), capPt(a1, r0 * R, y0), col);
    }
    // underside gills (concave toward the stem)
    const gc = k % 2 === 0 ? gill : gillDark;
    b.flatQuad(capPt(a0, R, -0.06), capPt(a1, R, -0.06), capPt(a1, 0.18, -0.16), capPt(a0, 0.18, -0.16), gc, shade(gc, 0.7));
  }
  // hanging mycelium tendrils from the rim
  for (let t = 0; t < 6; t++) {
    const a = Math.PI * 0.55 + (t / 5) * Math.PI * 0.9;
    const top = capPt(a, R * 0.92, -0.06);
    strand(b, [top, add(top, [Math.sin(a) * 0.04, -0.22, Math.cos(a) * 0.04]), add(top, [Math.sin(a) * 0.02, -0.42 - (t % 2) * 0.12, Math.cos(a) * 0.1])], 0.016, 0.006, ANATOMY.myceliumDim);
  }
  // small sacs fixed on the cap
  orb(b, add(capC, rot([0.16, 0.3, -0.36], [1, 0, 0], tilt)), 0.085, sac, 6, 4, [1, 1.1, 1], sacVein);
  orb(b, add(capC, rot([-0.2, 0.28, -0.3], [1, 0, 0], tilt)), 0.075, sac, 6, 4, [1, 1.1, 1], sacVein);

  // --- big luminous spore sacs (weakspot) — separate bones so they swell on the telegraph
  b.bone = SAC0;
  orb(b, [0, 1.9, -0.2], 0.17, sac, 8, 5, [1, 1.15, 1], sacVein);
  b.bone = SAC1;
  orb(b, [0.3, 1.8, -0.04], 0.13, sac, 7, 4, [1, 1.15, 1], sacVein);
  b.bone = SAC2;
  orb(b, [-0.3, 1.8, -0.04], 0.13, sac, 7, 4, [1, 1.15, 1], sacVein);

  return {
    species: 'sporeling', mesh: b.build(), boneIndices: b.boneIndices(), bones, legs, triangles: b.triangleCount,
    glow: SPORELING_GLOW, stride: 0.75, extent: 1.6,
  };
}

// ---------------------------------------------------------------- leaper

const LEAPER_GLOW: [number, number, number] = [1.0, 0.22, 0.72];

/**
 * Leaper: compressed spring-like body (a coiled, ringed thorax between a chest and a haunch),
 * elongated grasshopper limbs (long folded hind legs, thin front legs) and a magenta crest fan
 * that flares on the telegraph. ≈ 1.7k triangles.
 */
function buildLeaper(): EnemyModelDef {
  const b = new GeoBuilder();
  const bones: BoneDef[] = [];
  const bone = (name: string, parent: number, pivot: P3): number => {
    bones.push({ name, parent, pivot });
    return bones.length - 1;
  };
  const Y = 0.58;
  const ROOT = bone('root', -1, [0, Y, 0]);
  const crestGlow = rgb('#ff4fb6', 1);
  const crestDim = rgb('#c0338a', 0.6);
  const eye = rgb('#ff9ad8', 1);
  const ringCol = rgb('#433a52');

  // --- haunch (rear mass) on the root
  b.bone = ROOT;
  ellipsoid(b, { c: [0, Y + 0.02, -0.38], r: [0.27, 0.22, 0.3], seg: 10, rings: 6, tiltX: -0.25, color: (n, lat) => chitinShade(n, lat, ANATOMY.flesh) });
  ellipsoid(b, { c: [0, Y + 0.1, -0.4], r: [0.29, 0.2, 0.3], seg: 10, rings: 3, latMin: 0.5, latMax: 1, flat: true, tiltX: -0.3, color: (n) => mixColor(ANATOMY.chitinDark, ANATOMY.chitinRim, Math.max(0, 1 - n[1] * 1.4) * 0.5) });
  // spore vents on the haunch
  orb(b, [0.1, Y + 0.2, -0.6], 0.035, crestDim, 5, 3);
  orb(b, [-0.1, Y + 0.2, -0.6], 0.035, crestDim, 5, 3);
  // Chunk 16c: glowing orange-yellow spots along the haunch plates.
  hotSpots(b, [0, Y + 0.1, -0.4], [0.29, 0.2, 0.3], 0.3, [[0.82, 0.6, 0.032], [0.82, -0.6, 0.032], [0.72, 1.4, 0.028], [0.72, -1.4, 0.028], [0.9, 2.8, 0.026]], false);

  // --- spring thorax: stacked chitin rings (the "coil")
  const SPINE = bone('spine', ROOT, [0, Y + 0.04, -0.1]);
  b.bone = SPINE;
  for (let k = 0; k < 5; k++) {
    const z = -0.2 + k * 0.1;
    const r = 0.17 - Math.abs(k - 2) * 0.012;
    ellipsoid(b, { c: [0, Y + 0.05 + Math.sin(k * 0.9) * 0.015, z], r: [r, r * 0.95, 0.06], seg: 10, rings: 3, flat: true, color: (n) => (Math.abs(n[2]) > 0.6 ? ANATOMY.fleshDeep : mixColor(ringCol, ANATOMY.chitinRim, Math.max(0, n[1]) * 0.4)) });
  }
  // pale mycelium tendon along the coil (reads the spring under tension)
  strand(b, [[0, Y + 0.2, -0.32], [0, Y + 0.23, -0.1], [0, Y + 0.22, 0.12], [0, Y + 0.18, 0.3]], 0.018, 0.012, ANATOMY.mycelium);

  // --- chest + head
  const CHEST = bone('chest', SPINE, [0, Y + 0.08, 0.28]);
  b.bone = CHEST;
  ellipsoid(b, { c: [0, Y + 0.1, 0.34], r: [0.2, 0.17, 0.2], seg: 10, rings: 5, color: (n, lat) => chitinShade(n, lat, ANATOMY.fleshLight) });
  const HEAD = bone('head', CHEST, [0, Y + 0.16, 0.48]);
  b.bone = HEAD;
  ellipsoid(b, { c: [0, Y + 0.18, 0.6], r: [0.13, 0.11, 0.19], seg: 10, rings: 5, tiltX: 0.15, color: (n, lat) => chitinShade(n, lat, ANATOMY.fleshDeep) });
  ellipsoid(b, { c: [0, Y + 0.22, 0.58], r: [0.15, 0.07, 0.18], seg: 8, rings: 3, latMin: 0.5, latMax: 1, flat: true, tiltX: 0.2, color: () => ANATOMY.chitinDark });
  orb(b, [0.075, Y + 0.22, 0.74], 0.033, eye);
  orb(b, [-0.075, Y + 0.22, 0.74], 0.033, eye);
  orb(b, [0.11, Y + 0.19, 0.69], 0.022, eye, 5, 3);
  orb(b, [-0.11, Y + 0.19, 0.69], 0.022, eye, 5, 3);
  // glowing maw between the needle mandibles (chunk 16c)
  ellipsoid(b, { c: [0, Y + 0.12, 0.76], r: [0.06, 0.045, 0.04], seg: 7, rings: 3, color: (_n, lat) => (lat > 0.2 && lat < 0.8 ? HOT_MAW : ANATOMY.fleshDeep) });
  // needle mandibles
  claw(b, [0.04, Y + 0.12, 0.76], [0.1, -0.4, 1], [0, 1, 0], 0.16, 0.022, ANATOMY.bone, ANATOMY.chitinDark, -0.35, 2);
  claw(b, [-0.04, Y + 0.12, 0.76], [-0.1, -0.4, 1], [0, 1, 0], 0.16, 0.022, ANATOMY.bone, ANATOMY.chitinDark, 0.35, 2);
  // --- magenta crest: a fan of fin spines with glowing membrane (separate bone: flares on tell)
  const CREST = bone('crest', HEAD, [0, Y + 0.28, 0.56]);
  b.bone = CREST;
  const spines = 7;
  for (let i = 0; i < spines; i++) {
    const a = -0.9 + (i / (spines - 1)) * 1.8;
    const base: P3 = [Math.sin(a) * 0.05, Y + 0.28, 0.56 - Math.abs(a) * 0.05];
    const tip: P3 = [Math.sin(a) * 0.2, Y + 0.28 + Math.cos(a) * 0.3 + 0.05, 0.4 - Math.abs(a) * 0.12];
    limb(b, base, tip, 0.016, 0.006, 4, ANATOMY.chitinDark, crestGlow);
    if (i < spines - 1) {
      const a2 = -0.9 + ((i + 1) / (spines - 1)) * 1.8;
      const base2: P3 = [Math.sin(a2) * 0.05, Y + 0.28, 0.56 - Math.abs(a2) * 0.05];
      const tip2: P3 = [Math.sin(a2) * 0.2, Y + 0.28 + Math.cos(a2) * 0.3 + 0.05, 0.4 - Math.abs(a2) * 0.12];
      const mid = (p: P3, q: P3, t: number): V => add(p, mul(sub(q, p), t));
      // two-sided membrane
      b.flatQuad(base, base2, mid(base2, tip2, 0.85), mid(base, tip, 0.85), crestDim, crestGlow);
      b.flatQuad(mid(base, tip, 0.85), mid(base2, tip2, 0.85), base2, base, crestGlow, crestDim);
    }
  }

  // --- legs: long folded hind legs (jumpers) + thin front legs
  const legs: LegDef[] = [];
  for (let side = 1; side >= -1; side -= 2) {
    // hind
    {
      const hipPos: P3 = [side * 0.24, Y - 0.02, -0.38];
      const kneePos: P3 = [side * 0.44, Y + 0.42, -0.12];
      const footPos: P3 = [side * 0.5, 0, -0.62];
      const hip = bone(`hip${legs.length}`, ROOT, hipPos);
      const knee = bone(`knee${legs.length}`, hip, kneePos);
      b.bone = hip;
      // thick thigh with a pale tendon stripe
      limb(b, hipPos, kneePos, 0.1, 0.06, 6, ANATOMY.chitin, ANATOMY.chitinRim);
      strand(b, [add(hipPos, [side * 0.05, 0.05, -0.02]), add(kneePos, [side * 0.03, -0.03, -0.04])], 0.012, 0.01, ANATOMY.mycelium);
      b.bone = knee;
      orb(b, kneePos, 0.06, ANATOMY.fleshLight, 6, 3);
      const ankle = add(footPos, [0, 0.12, 0.06]);
      limb(b, kneePos, ankle, 0.05, 0.032, 5, ANATOMY.chitinDark, ANATOMY.chitin);
      claw(b, ankle, sub(add(footPos, [0, 0, -0.08]), ankle), [1, 0, 0], 0.17, 0.03, ANATOMY.chitin, ANATOMY.bone, -0.25, 3);
      legs.push({ hip, knee, hipPos, kneePos, footPos, side, phase: side > 0 ? 0 : 0.5 });
    }
    // front
    {
      const hipPos: P3 = [side * 0.15, Y + 0.02, 0.36];
      const kneePos: P3 = [side * 0.36, Y + 0.18, 0.56];
      const footPos: P3 = [side * 0.42, 0, 0.72];
      const hip = bone(`hip${legs.length}`, ROOT, hipPos);
      const knee = bone(`knee${legs.length}`, hip, kneePos);
      b.bone = hip;
      limb(b, hipPos, kneePos, 0.05, 0.04, 5, ANATOMY.chitin, ANATOMY.chitinRim);
      b.bone = knee;
      orb(b, kneePos, 0.042, ANATOMY.fleshDeep, 5, 3);
      const lowerEnd = add(footPos, [0, 0.08, -0.02]);
      limb(b, kneePos, lowerEnd, 0.036, 0.024, 5, ANATOMY.chitinDark, ANATOMY.chitin);
      claw(b, lowerEnd, sub(footPos, lowerEnd), [1, 0, 0], 0.1, 0.022, ANATOMY.chitin, ANATOMY.bone, 0.3, 2);
      legs.push({ hip, knee, hipPos, kneePos, footPos, side, phase: side > 0 ? 0.5 : 0 });
    }
  }
  return {
    species: 'leaper', mesh: b.build(), boneIndices: b.boneIndices(), bones, legs, triangles: b.triangleCount,
    glow: LEAPER_GLOW, stride: 0.8, extent: 1.4,
  };
}

// ---------------------------------------------------------------- bulwark

const BULWARK_GLOW: [number, number, number] = [0.3, 1.0, 0.82];

/**
 * Bulwark: broad beetle body under a domed shell; the FRONT half is clad in overlapping ivory
 * fungal armour plates (the −55 % shell), the rear is exposed flesh with gill bands; glowing teal
 * seams run along both sides; a seam weakspot opens on the back when the shell lifts (stun). A
 * low ivory plough-head for the charge. ≈ 2.7k triangles.
 */
function buildBulwark(): EnemyModelDef {
  const b = new GeoBuilder();
  const bones: BoneDef[] = [];
  const bone = (name: string, parent: number, pivot: P3): number => {
    bones.push({ name, parent, pivot });
    return bones.length - 1;
  };
  const Y = 0.62;
  const ROOT = bone('root', -1, [0, Y, 0]);
  // Pale mauve armour plates (chunk 16a): still much lighter than the body so the armoured front
  // reads apart from the soft rear.
  const ivory = rgb('#ecd2e4');
  const ivoryDark = rgb('#bc98b8');
  const ivoryPore = rgb('#86607e');
  const seam = rgb('#7dffe0', 1);
  const seamDim = rgb('#3fc9a8', 0.7);

  // --- body core + exposed fleshy rear (gill bands)
  b.bone = ROOT;
  ellipsoid(b, { c: [0, Y, 0], r: [0.72, 0.4, 0.95], seg: 14, rings: 7, color: (n, lat) => chitinShade(n, lat, ANATOMY.fleshDeep) });
  ellipsoid(b, { c: [0, Y + 0.05, -0.72], r: [0.6, 0.42, 0.42], seg: 12, rings: 7, color: (n, lat) => (n[2] < -0.2 ? (Math.floor(lat * 14) % 2 === 0 ? ANATOMY.flesh : ANATOMY.fleshLight) : chitinShade(n, lat, ANATOMY.flesh)) });
  // Chunk 16c: glowing orange-yellow spots on the soft rear (reads "unarmoured" from behind).
  hotSpots(b, [0, Y + 0.05, -0.72], [0.6, 0.42, 0.42], 0, [[0.5, Math.PI - 0.35, 0.05], [0.5, Math.PI + 0.35, 0.05], [0.66, Math.PI, 0.045], [0.35, Math.PI - 0.8, 0.04], [0.35, Math.PI + 0.8, 0.04], [0.58, Math.PI - 1.2, 0.04], [0.58, Math.PI + 1.2, 0.04]], false);
  // side seams (always-glowing lines where shell meets body)
  for (const side of [1, -1]) {
    const pts: P3[] = [];
    for (let k = 0; k <= 8; k++) {
      const z = 0.75 - k * 0.2;
      pts.push([side * (0.74 - Math.abs(z) * 0.12), Y + 0.22 - Math.abs(z + 0.1) * 0.08, z]);
    }
    strand(b, pts, 0.032, 0.026, seam);
  }

  // --- shell (separate bone: lifts during the stun to expose the seam weakspot)
  const SHELL = bone('shell', ROOT, [0, Y + 0.2, -0.4]);
  b.bone = SHELL;
  ellipsoid(b, { c: [0, Y + 0.24, -0.1], r: [0.82, 0.48, 1.0], seg: 16, rings: 5, latMin: 0.5, latMax: 1, flat: true, color: (n) => mixColor(ANATOMY.chitinDark, ANATOMY.chitinRim, Math.max(0, 1 - n[1] * 1.3) * 0.5) });
  // ivory armour plates over the front half (overlapping scales, porous fungal texture)
  const rnd = mulberry32(4242);
  for (let row = 0; row < 3; row++) {
    const n = 5 + row;
    for (let i = 0; i < n; i++) {
      const a = -1.15 + (i / (n - 1)) * 2.3;
      const zc = 0.62 - row * 0.26;
      const yc = Y + 0.6 - row * 0.03 - Math.abs(a) * 0.18;
      const c: P3 = [Math.sin(a) * (0.62 + row * 0.06), yc, zc + Math.cos(a) * 0.16];
      const col = rnd() < 0.25 ? ivoryDark : ivory;
      ellipsoid(b, { c, r: [0.2, 0.11, 0.19], seg: 7, rings: 3, latMin: 0.45, latMax: 1, flat: true, tiltX: 0.55, jitter: 0.08, seed: row * 13 + i,
        color: (nn, lat) => (lat < 0.55 ? ivoryPore : nn[1] > 0.85 && rnd() < 0.2 ? ivoryPore : col) });
    }
  }
  // seam weakspot on the back (glows hot; the shell rim covers it until lifted)
  ellipsoid(b, { c: [0, Y + 0.44, -0.2], r: [0.36, 0.06, 0.3], seg: 10, rings: 3, color: () => seamDim });
  orb(b, [0, Y + 0.47, -0.2], 0.16, seam, 8, 4, [1.8, 0.5, 1.5]);

  // --- head: low plough of ivory with a horn, small eyes under the brow
  const HEAD = bone('head', ROOT, [0, Y - 0.05, 0.82]);
  b.bone = HEAD;
  ellipsoid(b, { c: [0, Y - 0.08, 1.0], r: [0.32, 0.22, 0.26], seg: 10, rings: 5, color: (n, lat) => chitinShade(n, lat, ANATOMY.fleshDeep) });
  ellipsoid(b, { c: [0, Y + 0.02, 1.06], r: [0.42, 0.16, 0.24], seg: 10, rings: 3, latMin: 0.5, latMax: 1, flat: true, tiltX: 0.4, color: (n) => (n[1] > 0.6 ? ivory : ivoryDark) });
  claw(b, [0, Y + 0.08, 1.2], [0, 0.6, 1], [1, 0, 0], 0.34, 0.07, ivory, ivoryDark, -0.35, 3);
  claw(b, [0.26, Y - 0.04, 1.14], [0.6, -0.1, 1], [0, 1, 0], 0.2, 0.05, ivory, ivoryDark, -0.4, 2);
  claw(b, [-0.26, Y - 0.04, 1.14], [-0.6, -0.1, 1], [0, 1, 0], 0.2, 0.05, ivory, ivoryDark, 0.4, 2);
  // glowing maw under the plough (chunk 16c)
  ellipsoid(b, { c: [0, Y - 0.16, 1.2], r: [0.16, 0.06, 0.07], seg: 8, rings: 3, color: (_n, lat) => (lat > 0.25 && lat < 0.75 ? HOT_MAW : ANATOMY.fleshDeep) });
  const eyeC = rgb('#b6fff0', 1);
  orb(b, [0.16, Y - 0.06, 1.2], 0.035, eyeC, 5, 3);
  orb(b, [-0.16, Y - 0.06, 1.2], 0.035, eyeC, 5, 3);

  // --- six stubby, heavy legs
  const legs: LegDef[] = [];
  const zs = [0.5, 0.0, -0.5];
  for (let side = 1; side >= -1; side -= 2) {
    for (let i = 0; i < 3; i++) {
      const zh = zs[i]!;
      const hipPos: P3 = [side * 0.62, Y - 0.12, zh];
      const kneePos: P3 = [side * 0.98, Y + 0.08, zh * 1.15];
      const footPos: P3 = [side * 1.05, 0, zh * 1.3];
      const hip = bone(`hip${legs.length}`, ROOT, hipPos);
      const knee = bone(`knee${legs.length}`, hip, kneePos);
      b.bone = hip;
      limb(b, hipPos, kneePos, 0.13, 0.11, 6, ANATOMY.chitin, ANATOMY.chitinRim);
      b.bone = knee;
      orb(b, kneePos, 0.1, ivoryDark, 6, 3);
      const ankle = add(footPos, [0, 0.12, 0]);
      limb(b, kneePos, ankle, 0.1, 0.075, 6, ANATOMY.chitinDark, ANATOMY.chitin);
      ellipsoid(b, { c: [footPos[0], 0.05, footPos[2]], r: [0.13, 0.06, 0.13], seg: 7, rings: 3, color: (_n, lat) => (lat < 0.5 ? ANATOMY.chitinDark : ivoryDark) });
      const group = (side > 0 ? i % 2 === 0 : i === 1) ? 0 : 0.5;
      legs.push({ hip, knee, hipPos, kneePos, footPos, side, phase: group });
    }
  }
  return {
    species: 'bulwark', mesh: b.build(), boneIndices: b.boneIndices(), bones, legs, triangles: b.triangleCount,
    glow: BULWARK_GLOW, stride: 0.7, extent: 1.8,
  };
}

// ---------------------------------------------------------------- nodekeeper

const NODEKEEPER_GLOW: [number, number, number] = [0.62, 0.8, 1.0];

/**
 * Nodekeeper (elite, 3.2 m): a fungal node on six arching root-legs, a ribbed trunk with a cage of
 * root petals around a luminous central core (opens during recovery), and a radial root crown with
 * glowing spore tips (the fan volley leaves from here). ≈ 3.8k triangles.
 */
function buildNodekeeper(): EnemyModelDef {
  const b = new GeoBuilder();
  const bones: BoneDef[] = [];
  const bone = (name: string, parent: number, pivot: P3): number => {
    bones.push({ name, parent, pivot });
    return bones.length - 1;
  };
  const ROOT = bone('root', -1, [0, 0.9, 0]);
  const core = rgb('#d8ecff', 1);
  const coreVein = rgb('#bcd2ff', 0.92);
  const tip = rgb('#b7c8ff', 1);
  const bark = rgb('#2a2433');
  const barkRim = rgb('#5d5170');

  // --- base node (bulb the roots spring from)
  b.bone = ROOT;
  ellipsoid(b, { c: [0, 0.85, 0], r: [0.7, 0.45, 0.7], seg: 14, rings: 6, color: (n, lat) => chitinShade(n, lat, ANATOMY.fleshDeep, bark) });
  // Chunk 16c: glowing orange-yellow spots on the node bulb (between the root legs).
  hotSpots(b, [0, 0.85, 0], [0.7, 0.45, 0.7], 0, [0, 1, 2, 3, 4, 5].map((i) => [0.72, (i / 6) * Math.PI * 2, 0.06] as const), false);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    strand(b, [[Math.sin(a) * 0.55, 1.05, Math.cos(a) * 0.55], [Math.sin(a) * 0.68, 0.85, Math.cos(a) * 0.68], [Math.sin(a) * 0.6, 0.6, Math.cos(a) * 0.6]], 0.02, 0.012, ANATOMY.mycelium);
  }

  // --- six arching root legs (radial)
  const legs: LegDef[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const sx = Math.sin(a), cz = Math.cos(a);
    const hipPos: P3 = [sx * 0.55, 0.78, cz * 0.55];
    const kneePos: P3 = [sx * 1.15, 1.25, cz * 1.15];
    const footPos: P3 = [sx * 1.55, 0, cz * 1.55];
    const hip = bone(`hip${i}`, ROOT, hipPos);
    const knee = bone(`knee${i}`, hip, kneePos);
    b.bone = hip;
    limb(b, hipPos, kneePos, 0.16, 0.12, 6, bark, barkRim);
    strand(b, [add(hipPos, [0, 0.12, 0]), add(kneePos, [0, 0.1, 0])], 0.022, 0.016, ANATOMY.myceliumDim);
    b.bone = knee;
    orb(b, kneePos, 0.13, ANATOMY.fleshDeep, 6, 3);
    const ankle = add(footPos, [sx * -0.05, 0.18, cz * -0.05]);
    limb(b, kneePos, ankle, 0.12, 0.07, 6, bark, ANATOMY.chitinDark);
    // splayed rootlets at the foot
    for (let r = -1; r <= 1; r++) {
      const d: P3 = [sx + Math.cos(a) * r * 0.6, -0.7, cz - Math.sin(a) * r * 0.6];
      claw(b, ankle, d, [Math.cos(a), 0, -Math.sin(a)], 0.24, 0.04, bark, ANATOMY.bone, 0.3 * r, 2);
    }
    legs.push({ hip, knee, hipPos, kneePos, footPos, side: sx >= 0 ? 1 : -1, phase: i % 2 === 0 ? 0 : 0.5 });
  }

  // --- trunk with ribbed bark plates
  const TRUNK = bone('torso', ROOT, [0, 1.1, 0]);
  b.bone = TRUNK;
  limb(b, [0, 1.0, -0.05], [0, 2.4, -0.12], 0.46, 0.38, 10, ANATOMY.flesh, ANATOMY.fleshDeep, false);
  for (let k = 0; k < 4; k++) {
    ellipsoid(b, { c: [0, 1.25 + k * 0.32, -0.16], r: [0.52 - k * 0.03, 0.17, 0.42], seg: 12, rings: 3, latMin: 0.5, latMax: 1, flat: true, tiltX: -1.25, color: (n) => mixColor(k % 2 ? bark : ANATOMY.chitinDark, barkRim, Math.max(0, 1 - Math.abs(n[2]) * 1.3) * 0.5) });
  }

  // --- luminous core (front) in its own bone (pulses; brighter when enraged)
  const CORE = bone('core', TRUNK, [0, 1.85, 0.5]);
  b.bone = CORE;
  orb(b, [0, 1.85, 0.52], 0.32, core, 10, 7, [1, 1.1, 0.9], coreVein);
  orb(b, [0, 1.85, 0.6], 0.2, rgb('#ffffff', 1), 8, 5);

  // --- root cage petals around the core (4 bones: open during recovery)
  const petals: [string, number, number][] = [['petalL', 1, 0], ['petalR', -1, 0], ['petalT', 0, 1], ['petalB', 0, -1]];
  for (const [name, px, py] of petals) {
    const pivot: P3 = [px * 0.36, 1.85 + py * 0.4, 0.32];
    const pb = bone(name, TRUNK, pivot);
    b.bone = pb;
    for (let r = -1; r <= 1; r++) {
      const off: P3 = py === 0 ? [0, r * 0.14, 0] : [r * 0.14, 0, 0];
      const a0 = add(pivot, off);
      const a1 = add(add([px * 0.24, 1.85 + py * 0.26, 0.78], off), [0, 0, 0]);
      const a2: P3 = [px * 0.05 + off[0] * 0.4, 1.85 + py * 0.05 + off[1] * 0.4, 0.9];
      strand(b, [a0, a1, a2], 0.05, 0.022, r === 0 ? bark : ANATOMY.chitinDark);
    }
  }

  // --- radial root crown with glowing spore tips
  const CROWN = bone('crown', TRUNK, [0, 2.45, -0.12]);
  b.bone = CROWN;
  ellipsoid(b, { c: [0, 2.55, -0.12], r: [0.5, 0.22, 0.5], seg: 12, rings: 4, color: (n, lat) => chitinShade(n, lat, ANATOMY.fleshDeep, bark) });
  const spikes = 9;
  for (let i = 0; i < spikes; i++) {
    const a = (i / spikes) * Math.PI * 2;
    const sx = Math.sin(a), cz = Math.cos(a);
    const base: P3 = [sx * 0.35, 2.65, -0.12 + cz * 0.35];
    const mid: P3 = [sx * 0.75, 3.0, -0.12 + cz * 0.75];
    const end: P3 = [sx * 0.95, 3.18 + (i % 2) * 0.06, -0.12 + cz * 0.95];
    strand(b, [base, mid, end], 0.07, 0.028, bark);
    // branch
    const br: P3 = [sx * 0.62 + cz * 0.15, 3.08, -0.12 + cz * 0.62 - sx * 0.15];
    strand(b, [mid, br], 0.035, 0.015, barkRim);
    orb(b, end, 0.065, tip, 6, 4);
    orb(b, br, 0.04, tip, 5, 3);
  }
  return {
    species: 'nodekeeper', mesh: b.build(), boneIndices: b.boneIndices(), bones, legs, triangles: b.triangleCount,
    glow: NODEKEEPER_GLOW, stride: 1.1, extent: 3.4,
  };
}

const cache = new Map<string, EnemyModelDef>();

/** Build (cached) the model definition of a species. */
export function enemyModel(species: EnemyId): EnemyModelDef {
  const key = `${species}|${detailLevel()}`;
  let m = cache.get(key);
  if (!m) {
    if (species === 'skitter') m = buildSkitter();
    else if (species === 'sporeling') m = buildSporeling();
    else if (species === 'leaper') m = buildLeaper();
    else if (species === 'bulwark') m = buildBulwark();
    else m = buildNodekeeper();
    cache.set(key, m);
  }
  return m;
}
