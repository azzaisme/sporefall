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
 * Budgets (§12.3): Skitter ≈ 1.9k triangles, Sporeling ≈ 2.6k.
 */
import type { EnemyId } from '../config/enemies';
import { mulberry32 } from '../math/seededRandom';
import type { MeshData } from '../world/PlanetGeometry';
import { GeoBuilder, mixColor, rgb, shade, type P3, type RGBA } from './GeoBuilder';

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

export const ANATOMY = {
  chitinDark: rgb('#1c1922'),
  chitin: rgb('#2f2938'),
  chitinRim: rgb('#5a5068'),
  flesh: rgb('#b8735a'),
  fleshLight: rgb('#dd9f7c'),
  fleshDeep: rgb('#7d4538'),
  mycelium: rgb('#e6dfcf', 0.12),
  myceliumDim: rgb('#bdb3a0', 0.05),
  bone: rgb('#d4c8b2'),
} as const;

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
/** Any unit vector perpendicular to unit `d`. */
const perp = (d: P3): V => norm(Math.abs(d[1]) < 0.9 ? cross(d, [0, 1, 0]) : cross(d, [1, 0, 0]));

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
export function ellipsoid(b: GeoBuilder, o: EllipsoidOpts): void {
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
}

/** Tapered prism limb from a to c (flat facets), closed ends. */
export function limb(b: GeoBuilder, a: P3, c: P3, r0: number, r1: number, sides: number, col0: RGBA, col1: RGBA = col0, flat = true): void {
  const d = norm(sub(c, a));
  const u = perp(d);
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
    // caps
    b.flatTri(c, p3, p2, col1);
    b.flatTri(a, p1, p0, col0);
  }
}

/** Curved hooked claw: tapered segments bending about `axis`. */
export function claw(b: GeoBuilder, base: P3, dir: P3, axis: P3, length: number, r: number, col: RGBA, tip: RGBA, bend = 0.45, segs = 3): void {
  let p: V = [base[0], base[1], base[2]];
  let d = norm(dir);
  const k = norm(axis);
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const q = add(p, mul(d, length / segs));
    limb(b, p, q, r * (1 - t0 * 0.85), r * (1 - t1 * 0.85) + 0.002, 4, mixColor(col, tip, t0), mixColor(col, tip, t1));
    p = q;
    d = norm(rot(d, k, bend));
  }
}

/** Mycelium strand along a polyline (thin, pale, faintly luminous). */
export function strand(b: GeoBuilder, pts: readonly P3[], r0: number, r1: number, col: RGBA): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const t0 = i / (pts.length - 1), t1 = (i + 1) / (pts.length - 1);
    limb(b, pts[i]!, pts[i + 1]!, r0 + (r1 - r0) * t0, r0 + (r1 - r0) * t1, 4, col);
  }
}

/** Glowing orb (eye / sac / pore). */
export function orb(b: GeoBuilder, c: P3, r: number, col: RGBA, seg = 6, rings = 4, stretch: P3 = [1, 1, 1], veins?: RGBA): void {
  ellipsoid(b, {
    c, r: [r * stretch[0], r * stretch[1], r * stretch[2]], seg, rings,
    color: (_n, _lat, si) => (veins && si % 3 === 0 ? veins : col),
  });
}

// ---------------------------------------------------------------- skitter

const SKITTER_GLOW: [number, number, number] = [1.0, 0.45, 0.12];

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
  const plateEdge = rgb('#7a6b8c');

  /** Chitin plate band: dark shell with a lighter rim band along its lower edge. */
  const plate = (c: P3, r: P3, tiltX: number, base: RGBA) =>
    ellipsoid(b, { c, r, seg: 12, rings: 4, latMin: 0.5, latMax: 1, flat: true, tiltX, color: (n, lat) => (lat < 0.6 ? plateEdge : mixColor(base, ANATOMY.chitinRim, Math.max(0, 1 - n[1] * 1.5) * 0.55)) });

  // --- thorax core + overlapping carapace plates
  b.bone = ROOT;
  ellipsoid(b, { c: [0, Y, 0], r: [0.29, 0.16, 0.32], seg: 10, rings: 6, color: (n, lat) => chitinShade(n, lat, ANATOMY.flesh) });
  plate([0, Y + 0.04, 0.12], [0.33, 0.18, 0.24], 0.12, ANATOMY.chitinDark);
  plate([0, Y + 0.06, -0.1], [0.32, 0.19, 0.22], -0.08, ANATOMY.chitin);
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
  ellipsoid(b, { c: [0, Y - 0.1, 0.54], r: [0.09, 0.055, 0.07], seg: 8, rings: 4, color: () => ANATOMY.fleshDeep });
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
  const capSpot = rgb('#cfc3b4');
  const gill = rgb('#d6926c');
  const gillDark = rgb('#a5644d');

  // --- pelvis mass
  b.bone = ROOT;
  ellipsoid(b, { c: [0, 0.64, 0], r: [0.29, 0.2, 0.28], seg: 10, rings: 5, color: (n, lat) => chitinShade(n, lat, ANATOMY.flesh) });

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
  limb(b, [0, 1.389, 0.745], [0, 1.39, 0.7], 0.07, 0.05, 6, rgb('#20160f', 0.0));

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

const cache = new Map<EnemyId, EnemyModelDef>();

/** Build (cached) the model definition of a species. */
export function enemyModel(species: EnemyId): EnemyModelDef {
  let m = cache.get(species);
  if (!m) {
    if (species === 'skitter') m = buildSkitter();
    else if (species === 'sporeling') m = buildSporeling();
    else throw new Error(`No model for ${species} yet`);
    cache.set(species, m);
  }
  return m;
}
