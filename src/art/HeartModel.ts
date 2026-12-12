/**
 * Fungal heart (spec §9.1, §12.3 "Heart: shielded core, exposed, harvesting, harvested husk — root
 * cage, membrane, layered luminous inner core, unmistakable landmark"; palette #D64A89 / #FFB6D7).
 * Pure geometry (GeoBuilder), model space: origin at the heart's base on the ground, +Y up.
 *
 *  - cage: six slender plum roots bowing out around the membrane into a crown (they frame the
 *    core rather than hide it), six low claws cupping it, a root mound and ten surface roots;
 *  - glow: luminous seams along roots and claws + five magenta petals with bright edges, open
 *    between them onto a layered core (pink bulb around a white-hot nucleus);
 *  - membrane: an ellipsoid shell with a faint cellular lattice (rendered additive / translucent);
 *  - husk: the same cage dried grey-brown and a shrivelled grey core (harvested state).
 * Proportions match `HEART_DIMENSIONS` (cage radius 1.5 m, core at 2.05 m, membrane 1.35 m).
 */
import { HEART_DIMENSIONS } from '../world/ContractSites';
import { mulberry32 } from '../math/seededRandom';
import { tube } from './BiomeModels';
import { ellipsoid } from './EnemyModels';
import { GeoBuilder, mixColor, rgb, shade, type P3, type RGBA } from './GeoBuilder';

const ROOT_DARK = rgb('#43233f');
const ROOT_MID = rgb('#6d3462');
const ROOT_RIM = rgb('#9a5288');
const SEAM = rgb('#ff7fbf', 1);
const SEAM_HOT = rgb('#ffd1e8', 1);
const SHELL = rgb('#d64a89', 0.9);
const SHELL_DEEP = rgb('#7a1f52', 0.7);
const SHELL_SEAM = rgb('#ffb6d7', 1);
const CORE_HOT = rgb('#fff0f7', 1);
const CORE_PINK = rgb('#ff8cc2', 1);
const MEMBRANE = rgb('#b23f7a', 1);
const MEMBRANE_CELL = rgb('#ff9fd0', 1);
const HUSK = rgb('#4d4746');
const HUSK_LIGHT = rgb('#8c8580');
const HUSK_DUST = rgb('#a59d95');

export interface HeartModelParts {
  readonly cage: GeoBuilder;
  readonly seams: GeoBuilder;
  readonly shell: GeoBuilder;
  readonly inner: GeoBuilder;
  readonly membrane: GeoBuilder;
  readonly cageHusk: GeoBuilder;
  readonly coreHusk: GeoBuilder;
  readonly triangleCount: number;
}

interface RootCurve {
  readonly pts: P3[];
  readonly radii: number[];
}

function rootCurves(seed: number): RootCurve[] {
  const r = mulberry32(seed);
  const D = HEART_DIMENSIONS;
  const out: RootCurve[] = [];
  // Main arching roots: six slender roots from a wide footing, bowing OUT around the membrane
  // (so they frame the core instead of hiding it) and meeting in a crown above it.
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * Math.PI * 2 + (r() - 0.5) * 0.2;
    const twist = 0.35 + r() * 0.2;
    const pts: P3[] = [];
    const radii: number[] = [];
    const N = 16;
    for (let k = 0; k <= N; k++) {
      const t = k / N;
      // Footing 2.3 m → 1.62 m at the membrane's equator → crown.
      const rad = t < 0.2 ? 2.3 - (2.3 - D.cageRadius - 0.05) * (t / 0.2) ** 0.8 : t < 0.6 ? D.cageRadius + 0.05 + Math.sin(((t - 0.2) / 0.4) * Math.PI) * 0.2 : (D.cageRadius + 0.05) * Math.cos(((t - 0.6) / 0.4) * Math.PI * 0.5) ** 1.3 + 0.1;
      const y = t < 0.2 ? -0.08 + 0.5 * (t / 0.2) ** 1.6 : 0.42 + (D.cageHeight - 0.42) * Math.sin(((t - 0.2) / 0.8) * Math.PI * 0.5);
      const a = a0 + twist * t + Math.sin(t * 9 + i) * 0.03;
      pts.push([Math.cos(a) * rad, y, Math.sin(a) * rad]);
      radii.push(0.2 * (1 - t) ** 1.3 + 0.045);
    }
    out.push({ pts, radii });
  }
  return out;
}

function lowerRibs(seed: number): RootCurve[] {
  const r = mulberry32(seed ^ 0x51);
  const D = HEART_DIMENSIONS;
  const out: RootCurve[] = [];
  // Six short claws cupping the underside of the membrane (they hold the core up, below eye line).
  for (let i = 0; i < 6; i++) {
    const a0 = ((i + 0.5) / 6) * Math.PI * 2 + (r() - 0.5) * 0.2;
    const pts: P3[] = [];
    const radii: number[] = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      const rad = 1.7 - 0.35 * Math.sin(t * Math.PI * 0.5) + 0.05 * Math.sin(t * 7 + i);
      const y = -0.05 + (D.coreHeight - 0.85) * Math.sin(t * Math.PI * 0.5) ** 1.2;
      const a = a0 - 0.2 * t;
      pts.push([Math.cos(a) * rad, y, Math.sin(a) * rad]);
      radii.push(0.13 * (1 - t * 0.8) + 0.02);
    }
    out.push({ pts, radii });
  }
  return out;
}

function surfaceRoots(seed: number): RootCurve[] {
  const r = mulberry32(seed ^ 0xa7);
  const out: RootCurve[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + (r() - 0.5) * 0.4;
    const len = 2.6 + r() * 2.2;
    const pts: P3[] = [];
    const radii: number[] = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const rad = 1.6 + len * t;
      const aa = a + Math.sin(t * 4 + i) * 0.12;
      pts.push([Math.cos(aa) * rad, 0.06 + 0.12 * Math.sin(t * Math.PI) * (1 - t), Math.sin(aa) * rad]);
      radii.push(0.17 * (1 - t) + 0.015);
    }
    out.push({ pts, radii });
  }
  return out;
}

function addRoots(b: GeoBuilder, curves: readonly RootCurve[], base: RGBA, tip: RGBA, seg: number): void {
  for (const c of curves) {
    const n = c.pts.length;
    const colors: RGBA[] = c.pts.map((_, k) => mixColor(base, tip, k / (n - 1)));
    tube(b, { pts: c.pts, radii: c.radii, colors, seg });
  }
}

/** Thin luminous seams riding on the outer side of each main root (pulse with the heart). */
function addSeams(g: GeoBuilder, curves: readonly RootCurve[]): void {
  for (const c of curves) {
    const pts: P3[] = [];
    const radii: number[] = [];
    const colors: RGBA[] = [];
    for (let k = 1; k < c.pts.length - 1; k++) {
      const p = c.pts[k]!;
      const l = Math.hypot(p[0], p[2]) || 1;
      const out = c.radii[k]! * 0.82;
      pts.push([p[0] + (p[0] / l) * out, p[1] + 0.03, p[2] + (p[2] / l) * out]);
      radii.push(0.028);
      colors.push(k % 4 === 0 ? SEAM_HOT : SEAM);
    }
    tube(g, { pts, radii, colors, seg: 4 });
  }
}

/** Six curved petals around the core (flat facets), with luminous seams along their edges. */
function petals(shell: GeoBuilder, glow: GeoBuilder, cy: number, r: number, seed: number): void {
  const rnd = mulberry32(seed);
  const N = 5;
  const rings = 7;
  const cols = 3;
  for (let p = 0; p < N; p++) {
    const a0 = (p / N) * Math.PI * 2 + (rnd() - 0.5) * 0.15;
    const span = ((Math.PI * 2) / N) * 0.6;
    const tilt = 0.08 + rnd() * 0.1;
    const pt = (u: number, v: number): P3 => {
      // u across the petal (0..1), v from bottom (0) to top (1).
      const lat = -1.25 + v * 2.5;
      const ang = a0 + (u - 0.5) * span * (0.55 + 0.45 * Math.cos(lat * 0.9));
      const rr = r * Math.cos(lat * 0.62) * (1.05 + tilt * Math.sin(v * Math.PI));
      return [Math.cos(ang) * rr, cy + Math.sin(lat * 0.62) * r * 1.25, Math.sin(ang) * rr];
    };
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < cols; i++) {
        const u0 = i / cols, u1 = (i + 1) / cols, v0 = j / rings, v1 = (j + 1) / rings;
        const c = mixColor(SHELL_DEEP, SHELL, 0.3 + 0.5 * Math.sin(v0 * Math.PI) + (i === 1 ? 0.15 : 0));
        shell.flatTri(pt(u0, v0), pt(u1, v0), pt(u1, v1), c);
        shell.flatTri(pt(u0, v0), pt(u1, v1), pt(u0, v1), c);
        // Back faces (seen through the gaps from the other side).
        shell.flatTri(pt(u1, v1), pt(u1, v0), pt(u0, v0), shade(c, 0.6));
        shell.flatTri(pt(u0, v1), pt(u1, v1), pt(u0, v0), shade(c, 0.6));
      }
    }
    // Luminous seams along both petal edges.
    for (const u of [0.02, 0.98]) {
      const pts: P3[] = [];
      for (let j = 0; j <= rings; j++) pts.push(pt(u, j / rings));
      tube(glow, { pts, radii: pts.map((_, k) => 0.018 + 0.012 * Math.sin((k / rings) * Math.PI)), colors: pts.map(() => SHELL_SEAM), seg: 4 });
    }
  }
}

export function buildHeartModel(seed = 7): HeartModelParts {
  const D = HEART_DIMENSIONS;
  const cage = new GeoBuilder();
  const seams = new GeoBuilder();
  const shell = new GeoBuilder();
  const inner = new GeoBuilder();
  const membrane = new GeoBuilder();
  const cageHusk = new GeoBuilder();
  const coreHusk = new GeoBuilder();
  const mains = rootCurves(seed);
  const ribs = lowerRibs(seed);
  const floor = surfaceRoots(seed);

  addRoots(cage, mains, ROOT_DARK, ROOT_RIM, 7);
  addRoots(cage, ribs, ROOT_DARK, ROOT_MID, 6);
  addRoots(cage, floor, ROOT_MID, ROOT_DARK, 6);
  // Crown knot where the main roots meet above the core, and a root mound on the ground.
  ellipsoid(cage, { c: [0, D.cageHeight - 0.05, 0], r: [0.26, 0.22, 0.26], seg: 10, rings: 6, flat: true, jitter: 0.12, seed, color: (n) => mixColor(ROOT_MID, ROOT_RIM, Math.max(0, n[1])) });
  ellipsoid(cage, { c: [0, -0.05, 0], r: [1.55, 0.42, 1.55], seg: 18, rings: 6, latMin: 0.5, flat: true, jitter: 0.1, seed: seed + 5, color: (n) => mixColor(ROOT_DARK, ROOT_MID, Math.max(0, n[1]) * 0.8) });
  addSeams(seams, mains);
  addSeams(seams, ribs);

  // Layered core: six dark faceted petals (luminous edges) cupping a hot inner bulb that shows
  // through the gaps between them.
  petals(shell, seams, D.coreHeight, D.coreRadius, seed + 3);
  // Layered luminous core: a white-hot nucleus inside a pink glowing bulb.
  ellipsoid(inner, { c: [0, D.coreHeight, 0], r: [0.6, 0.7, 0.6], seg: 16, rings: 12, color: (n) => mixColor(CORE_HOT, CORE_PINK, Math.min(1, Math.abs(n[1]) * 0.9 + 0.15)) });
  ellipsoid(inner, { c: [0, D.coreHeight + 0.05, 0], r: [0.3, 0.36, 0.3], seg: 10, rings: 8, color: () => CORE_HOT });
  // Membrane: a translucent shell with a faint cellular lattice (brighter cell walls).
  ellipsoid(membrane, {
    c: [0, D.coreHeight, 0], r: [D.membraneRadius, D.membraneRadius * 1.08, D.membraneRadius], seg: 36, rings: 22,
    color: (n, lat) => {
      const ph = Math.atan2(n[0], n[2]);
      const cell = Math.max(Math.abs(Math.sin(ph * 6 + lat * 3)), Math.abs(Math.sin(lat * Math.PI * 7)));
      const wall = Math.pow(cell, 8);
      return mixColor(mixColor(MEMBRANE, shade(MEMBRANE, 0.55), Math.abs(lat - 0.5) * 1.6), MEMBRANE_CELL, wall * 0.8);
    },
  });

  // Harvested husk: same cage dried out, crown collapsed a little, shrivelled grey core.
  addRoots(cageHusk, mains, HUSK, HUSK_LIGHT, 7);
  ellipsoid(cageHusk, { c: [0, -0.05, 0], r: [1.5, 0.36, 1.5], seg: 18, rings: 6, latMin: 0.5, flat: true, jitter: 0.16, seed: seed + 5, color: () => HUSK });
  addRoots(cageHusk, ribs, HUSK, HUSK_DUST, 6);
  addRoots(cageHusk, floor, HUSK_LIGHT, HUSK, 6);
  ellipsoid(cageHusk, { c: [0, D.cageHeight - 0.08, 0], r: [0.3, 0.22, 0.3], seg: 10, rings: 6, flat: true, jitter: 0.18, seed, color: () => HUSK_LIGHT });
  ellipsoid(coreHusk, { c: [0, D.coreHeight - 0.55, 0], r: [0.42, 0.34, 0.42], seg: 12, rings: 8, flat: true, jitter: 0.28, seed: seed + 11, color: (n) => mixColor(HUSK, HUSK_DUST, Math.max(0, n[1])) });

  const triangleCount = cage.triangleCount + seams.triangleCount + shell.triangleCount + inner.triangleCount + membrane.triangleCount;
  return { cage, seams, shell, inner, membrane, cageHusk, coreHusk, triangleCount };
}

/** A shield tendril along a local-space polyline: root body (matte), luminous vein (glow), weak node bulb. */
export function buildTendril(path: readonly P3[], node: P3): { body: GeoBuilder; vein: GeoBuilder; bulb: GeoBuilder; dead: GeoBuilder } {
  const body = new GeoBuilder();
  const vein = new GeoBuilder();
  const bulb = new GeoBuilder();
  const dead = new GeoBuilder();
  const n = path.length;
  const radii = path.map((_, k) => 0.2 - 0.09 * (k / (n - 1)));
  tube(body, { pts: path, radii, colors: path.map((_, k) => mixColor(ROOT_DARK, ROOT_MID, k / (n - 1))), seg: 7 });
  // Vein riding on top of the tendril, brighter toward the heart.
  const veinPts: P3[] = path.map((p, k) => [p[0], p[1] + radii[k]! * 0.85, p[2]]);
  tube(vein, { pts: veinPts, radii: path.map(() => 0.035), colors: path.map((_, k) => (k % 3 === 0 ? SEAM_HOT : SEAM)), seg: 4 });
  // Weak luminous segment: a swollen glowing sac on the tendril.
  ellipsoid(bulb, { c: node, r: [0.42, 0.36, 0.42], seg: 12, rings: 8, jitter: 0.06, seed: 5, color: (nn) => (Math.abs(nn[1]) < 0.35 ? CORE_HOT : SEAM) });
  // Severed: a limp grey length lying on the ground, burst stump at the node.
  const deadPts: P3[] = path.map((p, k) => [p[0], p[1] * (k / (n - 1)) * 0.35 + 0.08, p[2]]);
  tube(dead, { pts: deadPts, radii: radii.map((r) => r * 0.75), colors: path.map(() => HUSK), seg: 6 });
  ellipsoid(dead, { c: [node[0], 0.16, node[2]], r: [0.3, 0.12, 0.3], seg: 8, rings: 5, flat: true, jitter: 0.3, seed: 9, color: () => HUSK_LIGHT });
  return { body, vein, bulb, dead };
}
