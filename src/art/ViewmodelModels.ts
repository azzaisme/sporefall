/**
 * Procedural first-person viewmodel geometry (spec §12.2–12.4): the Rivet Carbine — chunky
 * bevelled industrial hardware in chunky orange / off-white / charcoal panels (chunk 16a) with cyan power
 * lines — held by gloved hands with suit sleeves. Pure (GPU-free): returns `GeoBuilder` parts per
 * material class so `Viewmodel` can upload them and animate the moving pieces separately.
 *
 * Space: camera space in metres (+X right, +Y up, −Z forward). Every part's geometry is expressed
 * relative to its own `pivot` (given in weapon space), so recoil / reload / swap / mining animation
 * can transform the pieces independently.
 */
import { DETAIL, more } from './Detail';
import { GeoBuilder, affine, mixColor, rgb, shade, type Affine, type P3, type RGBA } from './GeoBuilder';
import type { WeaponId } from '../config/weapons';

export type VmMaterial = 'metal' | 'matte' | 'glow';

/** One animated part: geometry per material class, plus its pivot in the parent's space. */
export interface VmPart {
  readonly name: string;
  readonly pivot: P3;
  readonly mesh: Record<VmMaterial, GeoBuilder>;
  /** Parent part name (default: the weapon node). Pivot is then relative to the parent's pivot. */
  readonly parent?: string;
}

/**
 * Generic first-person weapon rig (all three weapons): parts by name (the Viewmodel animates the
 * named moving parts per weapon), mount points and triangle count. Every rig has `body`,
 * `rightHand`, `leftHand`, `emitter` (+ child `lens`) and `muzzleGlow`.
 */
export interface WeaponRigModel {
  readonly id: WeaponId;
  readonly parts: readonly VmPart[];
  readonly muzzle: P3;
  readonly emitterTip: P3;
  readonly triangleCount: number;
}

export interface RivetCarbineModel {
  /** Static receiver/barrel/stock/grip, sights, power lines. Pivot = weapon origin. */
  readonly body: VmPart;
  /** Rivet magazine (drops during reload). */
  readonly magazine: VmPart;
  /** Charging bolt on the right side (pulled at the end of a reload). */
  readonly bolt: VmPart;
  /** Mining emitter under the barrel (extends / vibrates while mining). */
  readonly emitter: VmPart;
  /** Emitter lens (separate so its glow can be driven). */
  readonly lens: VmPart;
  /** Muzzle glow ring (driven on fire). */
  readonly muzzleGlow: VmPart;
  /** Right glove on the grip + sleeve. */
  readonly rightHand: VmPart;
  /** Left glove on the foregrip + sleeve (follows the magazine during reload). */
  readonly leftHand: VmPart;
  /** Muzzle tip and mining-emitter tip in weapon space (mount points). */
  readonly muzzle: P3;
  readonly emitterTip: P3;
  readonly triangleCount: number;
}

// ---------------------------------------------------------------- palette (§12.2)

// Viewmodel alloys are lifted a step above the §12.2 industrial base (#3A414A) because the
// weapon is seen up close against dark space; they still read as dark brushed metal in game.
const ALLOY = rgb('#56606c');
const ALLOY_LIGHT = rgb('#7a8592');
const ALLOY_DARK = rgb('#3a414a');
const RUBBER = rgb('#2b3037');
const HAZARD = rgb('#d3a45f');
const HAZARD_DARK = rgb('#2a2622');
const COPPER = rgb('#b9783f');
const CYAN = rgb('#2ad9e7');
const CYAN_HI = rgb('#97ffff');
const GLOVE = rgb('#3a3f47');
const GLOVE_PAD = rgb('#5b616c');
// Suit sleeves: slate canvas with quilted padding ribs (lighter), not flat brown.
const SUIT = rgb('#4f5a68');
const SUIT_DARK = rgb('#3d4652');
const SUIT_RIB = rgb('#66727f');
const SUIT_ACCENT = rgb('#c9692b');
// Rivet Carbine panels (chunk 16a): chunky orange / off-white / charcoal with cyan light strips.
const CB_ORANGE = rgb('#e8701c');
const CB_WHITE = rgb('#dcd8d2');
const CB_CHAR = rgb('#2c2a30');
const SCREEN = rgb('#0f6a78');

// ---------------------------------------------------------------- convex primitive helpers

/**
 * Add a convex triangle to `b`, wound so it faces away from `centre` (all primitives here are
 * convex around their centre, which keeps winding correct without bookkeeping).
 */
function convexTri(b: GeoBuilder, centre: P3, p0: P3, p1: P3, p2: P3, c: RGBA): void {
  const ex = p1[0] - p0[0], ey = p1[1] - p0[1], ez = p1[2] - p0[2];
  const fx = p2[0] - p0[0], fy = p2[1] - p0[1], fz = p2[2] - p0[2];
  const nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
  const mx = (p0[0] + p1[0] + p2[0]) / 3 - centre[0];
  const my = (p0[1] + p1[1] + p2[1]) / 3 - centre[1];
  const mz = (p0[2] + p1[2] + p2[2]) / 3 - centre[2];
  if (nx * mx + ny * my + nz * mz >= 0) b.flatTri(p0, p1, p2, c);
  else b.flatTri(p0, p2, p1, c);
}

function convexQuad(b: GeoBuilder, centre: P3, p0: P3, p1: P3, p2: P3, p3: P3, c: RGBA): void {
  convexTri(b, centre, p0, p1, p2, c);
  convexTri(b, centre, p0, p2, p3, c);
}

/**
 * Chamfered (bevelled) box centred at the origin with half extents (hx, hy, hz) and bevel size
 * `bv`: 6 faces, 12 edge chamfers (lit lighter to read as worn highlights) and 8 corner facets.
 */
export function bevelBox(hx: number, hy: number, hz: number, bv: number, color: RGBA, edge = 1.22): GeoBuilder {
  const b = new GeoBuilder();
  const o: P3 = [0, 0, 0];
  const h = [hx, hy, hz];
  const e = shade(color, edge);
  const pt = (axis: number[], vals: number[]): P3 => {
    const p = [0, 0, 0];
    axis.forEach((a, i) => (p[a] = vals[i] as number));
    return [p[0] as number, p[1] as number, p[2] as number];
  };
  // Faces.
  for (let a = 0; a < 3; a++) {
    const u = (a + 1) % 3;
    const w = (a + 2) % 3;
    for (const s of [-1, 1]) {
      const hu = (h[u] as number) - bv;
      const hw = (h[w] as number) - bv;
      const ha = s * (h[a] as number);
      convexQuad(b, o, pt([a, u, w], [ha, -hu, -hw]), pt([a, u, w], [ha, hu, -hw]), pt([a, u, w], [ha, hu, hw]), pt([a, u, w], [ha, -hu, hw]), shade(color, a === 1 && s > 0 ? 1.08 : a === 1 ? 0.82 : 1));
    }
  }
  // Edge chamfers.
  for (let a = 0; a < 3; a++) {
    const c = (a + 2) % 3;
    const bb = (a + 1) % 3;
    for (const sa of [-1, 1]) {
      for (const sb of [-1, 1]) {
        const hc = (h[c] as number) - bv;
        const p0 = pt([a, bb, c], [sa * (h[a] as number), sb * ((h[bb] as number) - bv), -hc]);
        const p1 = pt([a, bb, c], [sa * (h[a] as number), sb * ((h[bb] as number) - bv), hc]);
        const p2 = pt([a, bb, c], [sa * ((h[a] as number) - bv), sb * (h[bb] as number), hc]);
        const p3 = pt([a, bb, c], [sa * ((h[a] as number) - bv), sb * (h[bb] as number), -hc]);
        convexQuad(b, o, p0, p1, p2, p3, e);
      }
    }
  }
  // Corners.
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    convexTri(b, o, [sx * hx, sy * (hy - bv), sz * (hz - bv)], [sx * (hx - bv), sy * hy, sz * (hz - bv)], [sx * (hx - bv), sy * (hy - bv), sz * hz], e);
  }
  return b;
}

/**
 * Faceted prism along Z from z0 to z1 with radii r0 → r1 (taper) and `sides` sides, with
 * chamfered caps. `rot` rotates the polygon about Z (radians).
 */
export function prism(r0: number, r1: number, z0: number, z1: number, sides0: number, color: RGBA, capColor: RGBA = color, rot = 0, chamfer = 0.2): GeoBuilder {
  // Detail pass: round parts (≥ 7 sides) get DETAIL.prism × the sides; hex / square stock stays crisp.
  const sides = sides0 >= 7 ? more(sides0, DETAIL.prism) : sides0;
  const b = new GeoBuilder();
  const centre: P3 = [0, 0, (z0 + z1) / 2];
  const ring = (r: number, z: number): P3[] => {
    const out: P3[] = [];
    for (let i = 0; i < sides; i++) {
      const a = rot + (i / sides) * Math.PI * 2;
      out.push([Math.cos(a) * r, Math.sin(a) * r, z]);
    }
    return out;
  };
  const len = z1 - z0;
  const cz = Math.min(Math.abs(len) * 0.2, Math.min(r0, r1) * chamfer);
  const dir = Math.sign(len) || 1;
  const a0 = ring(r0 * (1 - chamfer * 0.5), z0);
  const a1 = ring(r0, z0 + cz * dir);
  const b1 = ring(r1, z1 - cz * dir);
  const b0 = ring(r1 * (1 - chamfer * 0.5), z1);
  const edge = shade(color, 1.18);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const lit = shade(color, 0.86 + 0.28 * (0.5 + 0.5 * Math.sin((i / sides) * Math.PI * 2 + 1.1)));
    convexQuad(b, centre, a1[i] as P3, a1[j] as P3, b1[j] as P3, b1[i] as P3, lit);
    convexQuad(b, centre, a0[i] as P3, a0[j] as P3, a1[j] as P3, a1[i] as P3, edge);
    convexQuad(b, centre, b1[i] as P3, b1[j] as P3, b0[j] as P3, b0[i] as P3, edge);
  }
  const c0: P3 = [0, 0, z0];
  const c1: P3 = [0, 0, z1];
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    convexTri(b, centre, c0, a0[i] as P3, a0[j] as P3, capColor);
    convexTri(b, centre, c1, b0[i] as P3, b0[j] as P3, capColor);
  }
  return b;
}

/** Append `part` into `target` with yaw/tilt (radians) and translation. */
function put(target: GeoBuilder, part: GeoBuilder, t: P3, yaw = 0, tiltX = 0, tiltZ = 0, s = 1): void {
  target.append(part, affine(yaw, tiltX, tiltZ, s, t));
}

function newPart(name: string, pivot: P3): VmPart {
  return { name, pivot, mesh: { metal: new GeoBuilder(), matte: new GeoBuilder(), glow: new GeoBuilder() } };
}

/** Row-major affine for a segment from a to b (prism built along +Z from 0 to length). */
function segmentAffine(a: P3, b: P3): { m: Affine; length: number } {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const length = Math.hypot(dx, dy, dz);
  const zx = dx / length, zy = dy / length, zz = dz / length;
  // x axis ⟂ z, preferring world-ish X.
  let xx = zz, xy = 0, xz = -zx;
  const xl = Math.hypot(xx, xy, xz) || 1;
  xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return { m: [xx, yx, zx, a[0], xy, yy, zy, a[1], xz, yz, zz, a[2]], length };
}

/** A tapered limb/sleeve between two points. */
function limb(target: GeoBuilder, a: P3, b: P3, r0: number, r1: number, sides0: number, color: RGBA, cap: RGBA = color): void {
  // Round limbs (≥ 6 sides) are doubled once by `prism` (bumped to 7 so 6-sided sleeves count).
  const sides = sides0 === 6 ? 7 : sides0;
  const { m, length } = segmentAffine(a, b);
  target.append(prism(r0, r1, 0, length, sides, color, cap, Math.PI / sides), m);
}

// ---------------------------------------------------------------- hands

/**
 * Gloved hand wrapped around a vertical grip: palm block, four finger segments curling around the
 * front of the grip, thumb on the far side, knuckle pads and a cuff + sleeve going back to
 * `elbow`. `side` = +1 right hand, −1 left hand (mirrors the thumb side).
 */
function buildHand(part: VmPart, wrist: P3, elbow: P3, side: number, gripAxisTilt: number): void {
  const matte = part.mesh.matte;
  const metal = part.mesh.metal;
  const glow = part.mesh.glow;
  const palm = bevelBox(0.026, 0.04, 0.032, 0.008, GLOVE);
  put(matte, palm, [wrist[0] + side * 0.012, wrist[1] + 0.012, wrist[2] - 0.02], 0, gripAxisTilt);
  // Back-of-hand armour plate.
  put(metal, bevelBox(0.008, 0.032, 0.026, 0.004, ALLOY_LIGHT), [wrist[0] + side * 0.04, wrist[1] + 0.014, wrist[2] - 0.022], 0, gripAxisTilt);
  // Fingers curl around the front of the grip (toward −Z), stacked down the grip.
  for (let i = 0; i < 4; i++) {
    const y = wrist[1] + 0.035 - i * 0.022;
    const z = wrist[2] - 0.058 - i * 0.004 * Math.sin(gripAxisTilt + 0.3);
    const seg1 = bevelBox(0.011, 0.0095, 0.016, 0.004, GLOVE);
    const seg2 = bevelBox(0.016, 0.009, 0.010, 0.004, GLOVE);
    put(matte, seg1, [wrist[0] + side * 0.02, y, z], 0, gripAxisTilt);
    put(matte, seg2, [wrist[0] - side * 0.002, y, z - 0.018], 0, gripAxisTilt);
    put(matte, bevelBox(0.006, 0.007, 0.005, 0.002, GLOVE_PAD), [wrist[0] + side * 0.03, y, z + 0.004], 0, gripAxisTilt);
  }
  // Thumb along the far side of the grip.
  limb(matte, [wrist[0] - side * 0.008, wrist[1] + 0.03, wrist[2] - 0.02], [wrist[0] - side * 0.024, wrist[1] + 0.045, wrist[2] - 0.06], 0.011, 0.009, 6, GLOVE, GLOVE_PAD);
  // Cuff with hazard band and a cyan suit status light.
  limb(metal, [wrist[0] + side * 0.01, wrist[1] - 0.005, wrist[2] + 0.02], [wrist[0] + side * 0.016, wrist[1] - 0.012, wrist[2] + 0.07], 0.03, 0.034, 8, ALLOY_DARK, ALLOY);
  limb(metal, [wrist[0] + side * 0.012, wrist[1] - 0.007, wrist[2] + 0.035], [wrist[0] + side * 0.013, wrist[1] - 0.008, wrist[2] + 0.047], 0.0325, 0.0335, 8, HAZARD, HAZARD);
  put(glow, bevelBox(0.004, 0.009, 0.012, 0.002, CYAN), [wrist[0] + side * 0.041, wrist[1] + 0.004, wrist[2] + 0.055]);
  // Sleeve: padded slate canvas in quilted ribs, an orange accent stripe along the top, and an
  // armoured forearm plate with a hazard edge on the outer side.
  const w0: P3 = [wrist[0] + side * 0.016, wrist[1] - 0.012, wrist[2] + 0.065];
  const mid: P3 = [(wrist[0] + elbow[0]) / 2 + side * 0.01, (wrist[1] + elbow[1]) / 2 - 0.01, (wrist[2] + elbow[2]) / 2];
  const lerpP = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const ribs = 7;
  for (let i = 0; i < ribs; i++) {
    const a = lerpP(w0, mid, i / ribs), b = lerpP(w0, mid, (i + 1) / ribs);
    const r0 = 0.036 + 0.007 * (i / ribs), r1 = 0.036 + 0.007 * ((i + 1) / ribs);
    limb(matte, a, b, r0 + (i % 2) * 0.002, r1 + (i % 2) * 0.002, 10, i % 2 === 0 ? SUIT : SUIT_RIB, SUIT_DARK);
  }
  limb(matte, mid, elbow, 0.044, 0.052, 10, SUIT_DARK, SUIT_DARK);
  limb(metal, [mid[0], mid[1], mid[2] - 0.01], [mid[0], mid[1], mid[2] + 0.012], 0.0455, 0.0455, 10, HAZARD, HAZARD);
  // Accent stripe on top of the forearm and upper sleeve.
  limb(matte, [w0[0], w0[1] + 0.037, w0[2]], [mid[0], mid[1] + 0.044, mid[2]], 0.006, 0.006, 4, SUIT_ACCENT);
  limb(matte, [mid[0], mid[1] + 0.046, mid[2] + 0.012], [elbow[0], elbow[1] + 0.052, elbow[2]], 0.006, 0.006, 4, SUIT_ACCENT);
  // Forearm armour plate (outer side) following the forearm segment.
  {
    const { m, length } = segmentAffine(lerpP(w0, mid, 0.15), lerpP(w0, mid, 0.85));
    const plate = new GeoBuilder();
    put(plate, bevelBox(0.012, 0.026, length * 0.5, 0.006, ALLOY), [side * 0.038, 0.006, length * 0.5]);
    put(plate, bevelBox(0.013, 0.004, length * 0.46, 0.002, HAZARD), [side * 0.039, 0.033, length * 0.5]);
    put(plate, bevelBox(0.004, 0.006, 0.008, 0.002, CYAN), [side * 0.051, 0.0, length * 0.25]);
    metal.append(plate, m);
  }
}

// ---------------------------------------------------------------- the carbine

/** Build the Rivet Carbine viewmodel (deterministic; ~5–9k triangles). */
export function buildRivetCarbine(): RivetCarbineModel {
  const body = newPart('body', [0, 0, 0]);
  const M = body.mesh.metal;
  const R = body.mesh.matte;
  const G = body.mesh.glow;

  // Receiver: stacked bevelled blocks (lower receiver, upper, side plates).
  put(M, bevelBox(0.031, 0.038, 0.13, 0.008, CB_CHAR), [0, -0.004, -0.15]);
  put(M, bevelBox(0.028, 0.014, 0.16, 0.006, CB_WHITE), [0, 0.045, -0.185]);
  put(M, bevelBox(0.034, 0.026, 0.07, 0.006, CB_ORANGE), [0, -0.012, -0.12]);
  // Side armour plates with recessed panel lines.
  for (const s of [-1, 1]) {
    put(M, bevelBox(0.004, 0.02, 0.05, 0.003, CB_ORANGE), [s * 0.034, 0.008, -0.2]);
    put(M, bevelBox(0.004, 0.014, 0.024, 0.003, CB_WHITE), [s * 0.0335, 0.008, -0.255]);
    // Cyan power line along the receiver and its end nodes.
    put(G, bevelBox(0.0022, 0.0032, 0.105, 0.0012, CYAN), [s * 0.0345, 0.03, -0.19]);
    put(G, bevelBox(0.003, 0.006, 0.006, 0.0015, CYAN_HI), [s * 0.035, 0.03, -0.3]);
    put(G, bevelBox(0.003, 0.006, 0.006, 0.0015, CYAN_HI), [s * 0.035, 0.03, -0.083]);
  }
  // Rivets along the upper receiver.
  for (let i = 0; i < 6; i++) {
    for (const s of [-1, 1]) put(M, prism(0.0035, 0.0035, 0, 0.003, 6, COPPER), [s * 0.0285, 0.05, -0.08 - i * 0.045], s * Math.PI / 2);
  }
  // Top rail with ribs + sights.
  put(M, bevelBox(0.011, 0.006, 0.13, 0.002, ALLOY_DARK), [0, 0.064, -0.19]);
  for (let i = 0; i < 9; i++) put(M, bevelBox(0.012, 0.0025, 0.004, 0.001, ALLOY_LIGHT), [0, 0.0715, -0.08 - i * 0.026]);
  put(M, bevelBox(0.012, 0.012, 0.008, 0.003, ALLOY_DARK), [0, 0.082, -0.09]); // rear sight block
  put(M, bevelBox(0.004, 0.012, 0.004, 0.0015, ALLOY_DARK), [-0.008, 0.096, -0.09]);
  put(M, bevelBox(0.004, 0.012, 0.004, 0.0015, ALLOY_DARK), [0.008, 0.096, -0.09]);
  put(M, bevelBox(0.0035, 0.014, 0.005, 0.0015, ALLOY_DARK), [0, 0.084, -0.33]); // front post
  put(G, bevelBox(0.0022, 0.0022, 0.0022, 0.0008, CYAN_HI), [0, 0.099, -0.33]);

  // Barrel shroud (vented) with hazard band, barrel, muzzle brake.
  put(M, bevelBox(0.026, 0.027, 0.075, 0.008, CB_WHITE), [0, 0.022, -0.34]);
  for (let i = 0; i < 4; i++) {
    for (const s of [-1, 1]) put(M, bevelBox(0.0025, 0.016, 0.006, 0.001, ALLOY_DARK), [s * 0.0262, 0.024, -0.3 - i * 0.022]);
  }
  put(M, bevelBox(0.0275, 0.0285, 0.01, 0.004, CB_ORANGE), [0, 0.022, -0.285]);
  for (let i = 0; i < 3; i++) put(M, bevelBox(0.0278, 0.004, 0.0035, 0.001, HAZARD_DARK), [0, 0.022 + (i - 1) * 0.016, -0.285]);
  put(M, prism(0.013, 0.012, -0.41, -0.53, 8, ALLOY_DARK, ALLOY), [0, 0.022, 0]);
  put(M, bevelBox(0.021, 0.021, 0.028, 0.006, CB_CHAR), [0, 0.022, -0.55]);
  for (const s of [-1, 1]) put(M, bevelBox(0.0025, 0.012, 0.018, 0.001, ALLOY_DARK), [s * 0.021, 0.022, -0.55]);
  put(M, bevelBox(0.022, 0.006, 0.006, 0.002, CB_ORANGE), [0, 0.046, -0.55]);

  // Energy cell on the left side (cyan core window).
  put(M, prism(0.018, 0.018, -0.04, 0.04, 8, ALLOY_DARK, ALLOY), [-0.046, 0.0, -0.17]);
  put(G, prism(0.0105, 0.0105, -0.025, 0.025, 8, CYAN), [-0.046, 0.0, -0.17]);
  for (const z of [-0.205, -0.135]) put(M, prism(0.02, 0.02, -0.004, 0.004, 8, HAZARD), [-0.046, 0.0, z]);
  put(M, bevelBox(0.012, 0.006, 0.03, 0.002, CB_WHITE), [-0.036, 0.022, -0.17]);

  // Stock stub, pistol grip, trigger guard.
  put(M, bevelBox(0.027, 0.034, 0.045, 0.008, CB_ORANGE), [0, -0.005, -0.005]);
  put(R, bevelBox(0.022, 0.026, 0.02, 0.006, RUBBER), [0, -0.004, 0.035]);
  put(R, bevelBox(0.019, 0.052, 0.024, 0.006, RUBBER), [0, -0.075, -0.06], 0, 0.28);
  for (let i = 0; i < 4; i++) put(R, bevelBox(0.0195, 0.003, 0.025, 0.001, ALLOY_DARK), [0, -0.05 - i * 0.017, -0.055 + i * 0.0048], 0, 0.28);
  put(M, bevelBox(0.004, 0.003, 0.03, 0.0012, ALLOY_DARK), [0, -0.052, -0.105]);
  put(M, bevelBox(0.004, 0.017, 0.003, 0.0012, ALLOY_DARK), [0, -0.038, -0.134]);
  put(M, bevelBox(0.003, 0.012, 0.004, 0.001, HAZARD), [0, -0.036, -0.1]); // trigger

  // Foregrip block under the shroud (left hand rests here).
  put(M, bevelBox(0.024, 0.016, 0.05, 0.006, CB_CHAR), [0, -0.022, -0.3]);

  // Chunk 16a: cyan light strips on the white shroud and a readout screen on the left flank
  // (the side the player sees): dark bezel, glowing cyan screen with a segmented gauge.
  for (const s of [-1, 1]) put(G, bevelBox(0.0018, 0.004, 0.05, 0.001, CYAN_HI), [s * 0.0268, 0.034, -0.345]);
  put(G, bevelBox(0.012, 0.002, 0.06, 0.001, CYAN), [0, 0.0595, -0.215]);
  put(M, bevelBox(0.006, 0.026, 0.034, 0.003, CB_CHAR), [-0.036, 0.012, -0.062], 0, 0, -0.35);
  put(G, bevelBox(0.0015, 0.019, 0.026, 0.001, SCREEN), [-0.0418, 0.0141, -0.062], 0, 0, -0.35);
  for (let i = 0; i < 5; i++) put(G, bevelBox(0.0012, 0.0024, 0.0035, 0.0005, CYAN_HI), [-0.0432, 0.022 - i * 0.0062 * 0.94, -0.072 - i * 0.0022 * 0], 0, 0, -0.35);
  put(G, bevelBox(0.0012, 0.0024, 0.009, 0.0005, CYAN_HI), [-0.0432 + 0.003, 0.02, -0.052], 0, 0, -0.35);
  put(G, bevelBox(0.0012, 0.0024, 0.009, 0.0005, CYAN_HI), [-0.0432 + 0.002, 0.012, -0.052], 0, 0, -0.35);

  // Magazine: hazard-striped rivet box, pivot at its top.
  const magazine = newPart('magazine', [0, -0.04, -0.2]);
  for (let i = 0; i < 4; i++) {
    put(magazine.mesh.metal, bevelBox(0.02, 0.011, 0.03, 0.004, i % 2 === 0 ? CB_ORANGE : CB_CHAR), [0, -0.012 - i * 0.021, -0.003 * i], 0, 0.14);
  }
  put(magazine.mesh.metal, bevelBox(0.022, 0.006, 0.032, 0.003, ALLOY), [0, -0.094, -0.013], 0, 0.14);
  for (let i = 0; i < 3; i++) put(magazine.mesh.metal, prism(0.0055, 0.0055, 0, 0.006, 6, COPPER), [0, 0.002, -0.016 + i * 0.016], 0, -Math.PI / 2);
  put(magazine.mesh.glow, bevelBox(0.0205, 0.0018, 0.006, 0.0008, CYAN), [0, -0.05, 0.026], 0, 0.14);

  // Bolt / charging handle on the right.
  const bolt = newPart('bolt', [0.036, 0.03, -0.12]);
  put(bolt.mesh.metal, bevelBox(0.008, 0.007, 0.024, 0.003, ALLOY_LIGHT), [0.004, 0, 0]);
  put(bolt.mesh.metal, bevelBox(0.012, 0.008, 0.008, 0.003, CB_ORANGE), [0.018, 0, 0.012]);

  // Mining emitter under the barrel: housing, fins, lens (separate), mount at the tip.
  const emitter = newPart('emitter', [0, -0.042, -0.36]);
  put(emitter.mesh.metal, prism(0.018, 0.016, 0.05, -0.06, 10, ALLOY, ALLOY_DARK), [0, 0, 0]);
  put(emitter.mesh.metal, prism(0.0215, 0.0215, -0.06, -0.072, 10, CB_ORANGE), [0, 0, 0]);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    put(emitter.mesh.metal, bevelBox(0.003, 0.012, 0.028, 0.0012, ALLOY_DARK), [Math.cos(a) * 0.02, Math.sin(a) * 0.02, -0.03], 0, 0, a - Math.PI / 2);
  }
  put(emitter.mesh.glow, bevelBox(0.0025, 0.0025, 0.035, 0.001, CYAN), [0.0165, 0, -0.005]);
  const lens = newPart('lens', [0, -0.042, -0.36]);
  put(lens.mesh.glow, prism(0.012, 0.009, -0.072, -0.08, 10, mixColor(CYAN, CYAN_HI, 0.4)), [0, 0, 0]);

  // Muzzle glow ring.
  const muzzleGlow = newPart('muzzleGlow', [0, 0.022, -0.565]);
  put(muzzleGlow.mesh.glow, prism(0.0135, 0.0135, -0.002, 0.002, 10, CYAN_HI), [0, 0, 0]);

  // Hands.
  const rightHand = newPart('rightHand', [0, 0, 0]);
  buildHand(rightHand, [0.004, -0.07, -0.035], [0.13, -0.24, 0.32], 1, 0.28);
  // Built in weapon space, then re-expressed relative to its pivot (the foregrip).
  const leftWeapon = newPart('leftHand', [0, 0, 0]);
  buildHand(leftWeapon, [-0.006, -0.03, -0.28], [-0.2, -0.36, 0.0], -1, 0.05);
  const leftHand = newPart('leftHand', [0, -0.03, -0.3]);
  for (const k of ['metal', 'matte', 'glow'] as VmMaterial[]) put(leftHand.mesh[k], leftWeapon.mesh[k], [0, 0.03, 0.3]);

  let tris = 0;
  for (const p of [body, magazine, bolt, emitter, lens, muzzleGlow, rightHand, leftHand]) {
    for (const k of ['metal', 'matte', 'glow'] as VmMaterial[]) tris += p.mesh[k].triangleCount;
  }
  return {
    body,
    magazine,
    bolt,
    emitter,
    lens,
    muzzleGlow,
    rightHand,
    leftHand,
    muzzle: [0, 0.022, -0.58],
    emitterTip: [0, -0.042, -0.445],
    triangleCount: tris,
  };
}


// ---------------------------------------------------------------- chunk 08: shared emitter + rigs

const ORANGE = rgb('#e0782e');
const ORANGE_GLOW = rgb('#ff8a2a');
const ORANGE_HI = rgb('#ffd08a');
const ARC = rgb('#8fb4ff');
const ARC_HI = rgb('#e8f0ff');
const ARC_DEEP = rgb('#5a6fd6');
const PALE_ALLOY = rgb('#8a95a3');

/** Mining emitter (housing, fins, hazard ring) + its lens as a child part, at `pivot`. */
function emitterParts(pivot: P3, scale = 1): { emitter: VmPart; lens: VmPart; tip: P3 } {
  const emitter = newPart('emitter', pivot);
  const k = scale;
  put(emitter.mesh.metal, prism(0.018 * k, 0.016 * k, 0.05 * k, -0.06 * k, 10, ALLOY, ALLOY_DARK), [0, 0, 0]);
  put(emitter.mesh.metal, prism(0.0215 * k, 0.0215 * k, -0.06 * k, -0.072 * k, 10, HAZARD), [0, 0, 0]);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    put(emitter.mesh.metal, bevelBox(0.003 * k, 0.012 * k, 0.028 * k, 0.0012, ALLOY_DARK), [Math.cos(a) * 0.02 * k, Math.sin(a) * 0.02 * k, -0.03 * k], 0, 0, a - Math.PI / 2);
  }
  put(emitter.mesh.glow, bevelBox(0.0025, 0.0025, 0.035 * k, 0.001, CYAN), [0.0165 * k, 0, -0.005]);
  const lens: VmPart = { ...newPart('lens', [0, 0, 0]), parent: 'emitter' };
  put(lens.mesh.glow, prism(0.012 * k, 0.009 * k, -0.072 * k, -0.08 * k, 10, mixColor(CYAN, CYAN_HI, 0.4)), [0, 0, 0]);
  return { emitter, lens, tip: [pivot[0], pivot[1], pivot[2] - 0.085 * k] };
}

/** Move a part built in weapon space so its geometry is relative to `pivot`. */
function rebase(name: string, built: VmPart, pivot: P3): VmPart {
  const out = newPart(name, pivot);
  for (const k of ['metal', 'matte', 'glow'] as VmMaterial[]) put(out.mesh[k], built.mesh[k], [-pivot[0], -pivot[1], -pivot[2]]);
  return out;
}

function countTris(parts: readonly VmPart[]): number {
  let t = 0;
  for (const p of parts) for (const k of ['metal', 'matte', 'glow'] as VmMaterial[]) t += p.mesh[k].triangleCount;
  return t;
}

/** Shared pistol grip + trigger group (same hold for every weapon). */
function gripGroup(M: GeoBuilder, R: GeoBuilder, guardZ = -0.105): void {
  put(R, bevelBox(0.019, 0.052, 0.024, 0.006, RUBBER), [0, -0.075, -0.06], 0, 0.28);
  for (let i = 0; i < 4; i++) put(R, bevelBox(0.0195, 0.003, 0.025, 0.001, ALLOY_DARK), [0, -0.05 - i * 0.017, -0.055 + i * 0.0048], 0, 0.28);
  put(M, bevelBox(0.004, 0.003, 0.03, 0.0012, ALLOY_DARK), [0, -0.052, guardZ]);
  put(M, bevelBox(0.004, 0.017, 0.003, 0.0012, ALLOY_DARK), [0, -0.038, guardZ - 0.029]);
  put(M, bevelBox(0.003, 0.012, 0.004, 0.001, HAZARD), [0, -0.036, -0.1]);
}

/**
 * Scatter Drill: a short, heavy, wide close-range breaker. Boxy armoured receiver with orange heat
 * strips, a six-chamber rotary DRUM on the left (swings out on a hinge to reload), a three-bore
 * DRILL HEAD (rotating barrel cluster with a toothed crown) under a vented top shroud, and an
 * under-barrel PUMP grip racked at the end of a reload. ~7–9k triangles.
 */
export function buildScatterDrill(): WeaponRigModel {
  const body = newPart('body', [0, 0, 0]);
  const M = body.mesh.metal;
  const R = body.mesh.matte;
  const G = body.mesh.glow;
  // Receiver: wide armoured block + raised top deck + rear back-plate.
  put(M, bevelBox(0.043, 0.042, 0.115, 0.01, ALLOY), [0, -0.002, -0.14]);
  put(M, bevelBox(0.038, 0.014, 0.12, 0.006, ALLOY_LIGHT), [0, 0.047, -0.15]);
  put(M, bevelBox(0.046, 0.03, 0.03, 0.008, ALLOY_DARK), [0, -0.006, -0.015]);
  put(R, bevelBox(0.03, 0.03, 0.022, 0.007, RUBBER), [0, -0.004, 0.025]);
  // Orange hazard armour panels + heat strips (emissive) on both sides.
  for (const s of [-1, 1]) {
    put(M, bevelBox(0.005, 0.026, 0.06, 0.003, ORANGE), [s * 0.045, 0.004, -0.1]);
    for (let i = 0; i < 3; i++) put(M, bevelBox(0.0052, 0.004, 0.012, 0.001, HAZARD_DARK), [s * 0.0455, 0.004 + (i - 1) * 0.014, -0.1]);
    put(G, bevelBox(0.0024, 0.003, 0.07, 0.0012, ORANGE_GLOW), [s * 0.0462, 0.03, -0.17]);
    put(G, bevelBox(0.003, 0.007, 0.007, 0.0015, ORANGE_HI), [s * 0.047, 0.03, -0.245]);
  }
  // Rivets.
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) put(M, prism(0.0038, 0.0038, 0, 0.003, 6, COPPER), [s * 0.0385, 0.053, -0.06 - i * 0.04], s * Math.PI / 2);
  // Vented top shroud over the drill head + chunky sight bridge.
  put(M, bevelBox(0.036, 0.016, 0.09, 0.008, ALLOY_DARK), [0, 0.05, -0.33]);
  for (let i = 0; i < 6; i++) put(M, bevelBox(0.037, 0.003, 0.006, 0.001, ALLOY_LIGHT), [0, 0.066, -0.265 - i * 0.025]);
  put(M, bevelBox(0.014, 0.012, 0.012, 0.004, ALLOY_DARK), [0, 0.072, -0.1]);
  put(M, bevelBox(0.004, 0.012, 0.004, 0.0015, ALLOY_DARK), [-0.009, 0.088, -0.1]);
  put(M, bevelBox(0.004, 0.012, 0.004, 0.0015, ALLOY_DARK), [0.009, 0.088, -0.1]);
  put(G, bevelBox(0.0025, 0.0025, 0.0025, 0.0008, ORANGE_HI), [0, 0.07, -0.41]);
  // Collar ring where the drill head meets the receiver (motor housing).
  put(M, prism(0.045, 0.043, -0.245, -0.275, 12, ALLOY, ALLOY_DARK, Math.PI / 12), [0, 0.008, 0]);
  put(M, prism(0.0465, 0.0465, -0.255, -0.262, 12, ORANGE), [0, 0.008, 0]);
  // Drum hinge arm (left) + drum window frame.
  put(M, bevelBox(0.008, 0.01, 0.04, 0.003, ALLOY_DARK), [-0.05, 0.03, -0.17]);
  gripGroup(M, R, -0.09);

  // Rotary drum (pivot = hinge on the upper left; swings out to the left during reload).
  const drumW = newPart('drumBuild', [0, 0, 0]);
  const dc: P3 = [-0.052, -0.012, -0.165];
  put(drumW.mesh.metal, prism(0.044, 0.044, -0.045, 0.045, 12, ALLOY_DARK, ALLOY, Math.PI / 12), dc);
  put(drumW.mesh.metal, prism(0.046, 0.046, -0.032, -0.026, 12, ORANGE), dc);
  put(drumW.mesh.metal, prism(0.046, 0.046, 0.026, 0.032, 12, ORANGE), dc);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = dc[0] + Math.cos(a) * 0.027, y = dc[1] + Math.sin(a) * 0.027;
    put(drumW.mesh.metal, prism(0.0095, 0.0095, -0.047, -0.05, 8, COPPER, ORANGE_HI), [x, y, dc[2]]);
    put(drumW.mesh.metal, bevelBox(0.0018, 0.012, 0.036, 0.001, ALLOY_LIGHT), [dc[0] + Math.cos(a + Math.PI / 6) * 0.044, dc[1] + Math.sin(a + Math.PI / 6) * 0.044, dc[2]], 0, 0, a + Math.PI / 6 - Math.PI / 2);
  }
  put(drumW.mesh.glow, prism(0.012, 0.012, -0.048, 0.048, 8, ORANGE_GLOW), dc);
  const drum = rebase('drum', drumW, dc);

  // Drill head: three bores around the axis with a toothed crown (spins on fire).
  const drillAxis: P3 = [0, 0.008, -0.36];
  const drillW = newPart('drillBuild', [0, 0, 0]);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * 0.019, y = drillAxis[1] + Math.sin(a) * 0.019;
    put(drillW.mesh.metal, prism(0.0145, 0.013, -0.27, -0.46, 8, ALLOY_DARK, ALLOY, Math.PI / 8), [x, y, 0]);
    put(drillW.mesh.metal, prism(0.009, 0.009, -0.46, -0.465, 8, RUBBER), [x, y, 0]);
    put(drillW.mesh.glow, prism(0.0075, 0.0075, -0.459, -0.4625, 8, ORANGE_GLOW), [x, y, 0]);
  }
  // Spiral flutes (angled ribs) along the cluster.
  for (let i = 0; i < 9; i++) {
    const a = i * 0.9;
    put(drillW.mesh.metal, bevelBox(0.004, 0.0035, 0.016, 0.001, ALLOY_LIGHT), [Math.cos(a) * 0.036, drillAxis[1] + Math.sin(a) * 0.036, -0.29 - i * 0.017], 0.5, 0, a);
  }
  put(drillW.mesh.metal, prism(0.04, 0.04, -0.3, -0.31, 10, ALLOY), [0, drillAxis[1], 0]);
  put(drillW.mesh.metal, prism(0.04, 0.04, -0.4, -0.41, 10, ALLOY), [0, drillAxis[1], 0]);
  // Crown + teeth.
  put(drillW.mesh.metal, prism(0.043, 0.04, -0.445, -0.47, 10, HAZARD, HAZARD_DARK), [0, drillAxis[1], 0]);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    put(drillW.mesh.metal, prism(0.008, 0.0012, -0.468, -0.492, 4, ALLOY_LIGHT, ALLOY_LIGHT, Math.PI / 4), [Math.cos(a) * 0.036, drillAxis[1] + Math.sin(a) * 0.036, 0]);
  }
  const drill = rebase('drill', drillW, drillAxis);

  // Pump grip under the drill head (left hand), racked at the end of a reload.
  const pumpW = newPart('pumpBuild', [0, 0, 0]);
  put(pumpW.mesh.matte, bevelBox(0.026, 0.018, 0.055, 0.007, RUBBER), [0, -0.05, -0.32]);
  for (let i = 0; i < 4; i++) put(pumpW.mesh.metal, bevelBox(0.0265, 0.0035, 0.005, 0.001, ORANGE), [0, -0.05, -0.29 - i * 0.02]);
  put(pumpW.mesh.metal, bevelBox(0.008, 0.012, 0.06, 0.003, ALLOY_DARK), [0, -0.03, -0.33]);
  const pump = rebase('pump', pumpW, [0, -0.05, -0.32]);

  const { emitter, lens, tip } = emitterParts([0.052, -0.02, -0.3], 0.9);
  const muzzleGlow = newPart('muzzleGlow', [0, drillAxis[1], -0.47]);
  put(muzzleGlow.mesh.glow, prism(0.041, 0.041, -0.002, 0.002, 12, ORANGE_HI), [0, 0, 0]);

  const rightHand = newPart('rightHand', [0, 0, 0]);
  buildHand(rightHand, [0.004, -0.07, -0.035], [0.13, -0.24, 0.32], 1, 0.28);
  const leftW = newPart('leftBuild', [0, 0, 0]);
  buildHand(leftW, [-0.006, -0.058, -0.3], [-0.2, -0.36, -0.02], -1, 0.08);
  const leftHand = rebase('leftHand', leftW, [0, -0.05, -0.32]);

  const parts = [body, drum, drill, pump, emitter, lens, muzzleGlow, rightHand, leftHand];
  return { id: 'scatterDrill', parts, muzzle: [0, drillAxis[1], -0.5], emitterTip: tip, triangleCount: countTris(parts) };
}

/**
 * Arc Driver: a sleek coil-gun. Pale alloy tapered receiver with violet-blue power lines, a glass
 * CAPACITOR CELL on top (ejects up and back to reload), four glowing COIL rings around a thin
 * core rod and two forked PRONGS at the muzzle that flare open on fire and during the charge.
 * ~6–8k triangles.
 */
export function buildArcDriver(): WeaponRigModel {
  const body = newPart('body', [0, 0, 0]);
  const M = body.mesh.metal;
  const R = body.mesh.matte;
  const G = body.mesh.glow;
  put(M, bevelBox(0.03, 0.036, 0.12, 0.009, PALE_ALLOY), [0, -0.004, -0.13]);
  put(M, bevelBox(0.026, 0.012, 0.11, 0.006, ALLOY_LIGHT), [0, 0.038, -0.14]);
  put(M, bevelBox(0.032, 0.028, 0.04, 0.008, ALLOY_DARK), [0, -0.006, -0.01]);
  put(R, bevelBox(0.024, 0.026, 0.02, 0.006, RUBBER), [0, -0.004, 0.035]);
  // Tapered nose plate leading to the coils.
  put(M, prism(0.03, 0.018, -0.24, -0.29, 6, ALLOY, ALLOY_DARK, Math.PI / 6), [0, 0.004, 0]);
  // Cell cradle on top (open rails) + contacts.
  for (const s of [-1, 1]) {
    put(M, bevelBox(0.004, 0.012, 0.075, 0.002, ALLOY_DARK), [s * 0.026, 0.056, -0.15]);
    put(G, bevelBox(0.0022, 0.003, 0.1, 0.001, ARC), [s * 0.031, 0.02, -0.14]);
    put(G, bevelBox(0.003, 0.006, 0.006, 0.0015, ARC_HI), [s * 0.0315, 0.02, -0.2]);
    put(M, bevelBox(0.004, 0.018, 0.04, 0.003, ARC_DEEP), [s * 0.031, -0.01, -0.09]);
  }
  put(M, bevelBox(0.012, 0.01, 0.008, 0.003, COPPER), [0, 0.054, -0.085]);
  put(M, bevelBox(0.012, 0.01, 0.008, 0.003, COPPER), [0, 0.054, -0.215]);
  // Core rod through the coils (glowing).
  put(M, prism(0.011, 0.011, -0.28, -0.5, 8, ALLOY_DARK), [0, 0.004, 0]);
  put(G, prism(0.0055, 0.0055, -0.28, -0.505, 6, ARC_HI), [0, 0.004, 0]);
  // Prong mounting yoke.
  put(M, bevelBox(0.04, 0.014, 0.018, 0.005, ALLOY), [0, 0.004, -0.5]);
  put(M, bevelBox(0.041, 0.004, 0.012, 0.0015, ARC_DEEP), [0, 0.004, -0.5]);
  // Rear sight + front ring sight.
  put(M, bevelBox(0.01, 0.008, 0.008, 0.003, ALLOY_DARK), [0, 0.054, -0.03]);
  put(G, bevelBox(0.002, 0.002, 0.002, 0.0008, ARC_HI), [0, 0.064, -0.03]);
  gripGroup(M, R);

  // Coils (separate part so their glow can pulse with the charge).
  const coilsW = newPart('coilsBuild', [0, 0, 0]);
  for (let i = 0; i < 4; i++) {
    const z = -0.3 - i * 0.05;
    put(coilsW.mesh.metal, prism(0.032, 0.032, z, z - 0.016, 14, COPPER, ALLOY_DARK, 0, 0.35), [0, 0.004, 0]);
    put(coilsW.mesh.glow, prism(0.0335, 0.0335, z - 0.005, z - 0.011, 14, ARC), [0, 0.004, 0]);
  }
  for (const s of [-1, 1]) put(coilsW.mesh.metal, bevelBox(0.004, 0.005, 0.09, 0.0015, ALLOY_DARK), [s * 0.03, 0.004, -0.37]);
  const coils = rebase('coils', coilsW, [0, 0.004, -0.37]);

  // Capacitor cell on top (glass tube with glowing core, end caps).
  const cellC: P3 = [0, 0.066, -0.15];
  const cellW = newPart('cellBuild', [0, 0, 0]);
  put(cellW.mesh.metal, prism(0.02, 0.02, -0.06, -0.045, 10, ALLOY, ALLOY_DARK), cellC);
  put(cellW.mesh.metal, prism(0.02, 0.02, 0.045, 0.06, 10, ALLOY, ALLOY_DARK), cellC);
  put(cellW.mesh.metal, prism(0.0215, 0.0215, 0.05, 0.054, 10, HAZARD), cellC);
  put(cellW.mesh.glow, prism(0.0165, 0.0165, -0.046, 0.046, 10, mixColor(ARC, ARC_HI, 0.35)), cellC);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    put(cellW.mesh.metal, bevelBox(0.0022, 0.0022, 0.046, 0.0008, ALLOY_DARK), [cellC[0] + Math.cos(a) * 0.0185, cellC[1] + Math.sin(a) * 0.0185, cellC[2]]);
  }
  const cell = rebase('cell', cellW, cellC);

  // Prongs: forked emitter arms, pivot at their roots on the yoke (open outward on fire/charge).
  const prong = (side: number): VmPart => {
    const root: P3 = [side * 0.03, 0.004, -0.505];
    const w = newPart('prongBuild', [0, 0, 0]);
    limb(w.mesh.metal, root, [side * 0.024, 0.016, -0.58], 0.0085, 0.006, 6, ALLOY_LIGHT, ALLOY);
    limb(w.mesh.metal, [side * 0.024, 0.016, -0.58], [side * 0.012, 0.012, -0.615], 0.006, 0.0035, 6, ALLOY_LIGHT, COPPER);
    put(w.mesh.glow, bevelBox(0.0018, 0.0025, 0.04, 0.0008, ARC_HI), [side * 0.02, 0.012, -0.56], -side * 0.12);
    put(w.mesh.metal, bevelBox(0.006, 0.008, 0.01, 0.002, ARC_DEEP), [side * 0.03, 0.004, -0.52]);
    return rebase(side < 0 ? 'prongL' : 'prongR', w, root);
  };
  const prongL = prong(-1);
  const prongR = prong(1);

  const { emitter, lens, tip } = emitterParts([0, -0.045, -0.26], 0.9);
  const muzzleGlow = newPart('muzzleGlow', [0, 0.01, -0.6]);
  put(muzzleGlow.mesh.glow, prism(0.012, 0.012, -0.002, 0.002, 10, ARC_HI), [0, 0, 0]);

  const rightHand = newPart('rightHand', [0, 0, 0]);
  buildHand(rightHand, [0.004, -0.07, -0.035], [0.13, -0.24, 0.32], 1, 0.28);
  // Left hand under the coils on a short foregrip.
  const leftW = newPart('leftBuild', [0, 0, 0]);
  put(body.mesh.metal, bevelBox(0.016, 0.03, 0.022, 0.006, ALLOY_DARK), [0, -0.04, -0.27]);
  buildHand(leftW, [-0.006, -0.05, -0.255], [-0.2, -0.36, 0.0], -1, 0.06);
  const leftHand = rebase('leftHand', leftW, [0, -0.04, -0.27]);

  const parts = [body, coils, cell, prongL, prongR, emitter, lens, muzzleGlow, rightHand, leftHand];
  return { id: 'arcDriver', parts, muzzle: [0, 0.012, -0.62], emitterTip: tip, triangleCount: countTris(parts) };
}

/** The Rivet Carbine as a generic rig (magazine + bolt moving parts). */
export function carbineRig(): WeaponRigModel {
  const m = buildRivetCarbine();
  const lens: VmPart = { ...m.lens, pivot: [0, 0, 0], parent: 'emitter' };
  const parts = [m.body, m.magazine, m.bolt, m.emitter, lens, m.muzzleGlow, m.rightHand, m.leftHand];
  return { id: 'rivetCarbine', parts, muzzle: m.muzzle, emitterTip: m.emitterTip, triangleCount: m.triangleCount };
}

export function buildWeaponRig(id: WeaponId): WeaponRigModel {
  return id === 'scatterDrill' ? buildScatterDrill() : id === 'arcDriver' ? buildArcDriver() : carbineRig();
}
