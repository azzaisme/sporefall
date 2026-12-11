/**
 * Procedural first-person viewmodel geometry (spec §12.2–12.4): the Rivet Carbine — chunky
 * bevelled industrial hardware in brushed dark alloy with hazard-yellow details and cyan power
 * lines — held by gloved hands with suit sleeves. Pure (GPU-free): returns `GeoBuilder` parts per
 * material class so `Viewmodel` can upload them and animate the moving pieces separately.
 *
 * Space: camera space in metres (+X right, +Y up, −Z forward). Every part's geometry is expressed
 * relative to its own `pivot` (given in weapon space), so recoil / reload / swap / mining animation
 * can transform the pieces independently.
 */
import { GeoBuilder, affine, mixColor, rgb, shade, type Affine, type P3, type RGBA } from './GeoBuilder';

export type VmMaterial = 'metal' | 'matte' | 'glow';

/** One animated part: geometry per material class, plus its pivot in the parent's space. */
export interface VmPart {
  readonly name: string;
  readonly pivot: P3;
  readonly mesh: Record<VmMaterial, GeoBuilder>;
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
const SUIT = rgb('#6c5a48');
const SUIT_DARK = rgb('#54473a');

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
export function prism(r0: number, r1: number, z0: number, z1: number, sides: number, color: RGBA, capColor: RGBA = color, rot = 0, chamfer = 0.2): GeoBuilder {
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
function limb(target: GeoBuilder, a: P3, b: P3, r0: number, r1: number, sides: number, color: RGBA, cap: RGBA = color): void {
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
  // Sleeve (two tapered segments with a seam).
  const mid: P3 = [(wrist[0] + elbow[0]) / 2 + side * 0.01, (wrist[1] + elbow[1]) / 2 - 0.01, (wrist[2] + elbow[2]) / 2];
  limb(matte, [wrist[0] + side * 0.016, wrist[1] - 0.012, wrist[2] + 0.065], mid, 0.036, 0.043, 10, SUIT, SUIT_DARK);
  limb(matte, mid, elbow, 0.044, 0.052, 10, SUIT_DARK, SUIT_DARK);
  limb(metal, [mid[0], mid[1], mid[2] - 0.01], [mid[0], mid[1], mid[2] + 0.012], 0.0455, 0.0455, 10, HAZARD, HAZARD);
}

// ---------------------------------------------------------------- the carbine

/** Build the Rivet Carbine viewmodel (deterministic; ~5–9k triangles). */
export function buildRivetCarbine(): RivetCarbineModel {
  const body = newPart('body', [0, 0, 0]);
  const M = body.mesh.metal;
  const R = body.mesh.matte;
  const G = body.mesh.glow;

  // Receiver: stacked bevelled blocks (lower receiver, upper, side plates).
  put(M, bevelBox(0.031, 0.038, 0.13, 0.008, ALLOY), [0, -0.004, -0.15]);
  put(M, bevelBox(0.028, 0.014, 0.16, 0.006, ALLOY_LIGHT), [0, 0.045, -0.185]);
  put(M, bevelBox(0.034, 0.026, 0.07, 0.006, ALLOY_DARK), [0, -0.012, -0.12]);
  // Side armour plates with recessed panel lines.
  for (const s of [-1, 1]) {
    put(M, bevelBox(0.004, 0.02, 0.05, 0.003, ALLOY_LIGHT), [s * 0.034, 0.008, -0.2]);
    put(M, bevelBox(0.004, 0.014, 0.024, 0.003, ALLOY_DARK), [s * 0.0335, 0.008, -0.255]);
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
  put(M, bevelBox(0.026, 0.027, 0.075, 0.008, ALLOY), [0, 0.022, -0.34]);
  for (let i = 0; i < 4; i++) {
    for (const s of [-1, 1]) put(M, bevelBox(0.0025, 0.016, 0.006, 0.001, ALLOY_DARK), [s * 0.0262, 0.024, -0.3 - i * 0.022]);
  }
  put(M, bevelBox(0.0275, 0.0285, 0.01, 0.004, HAZARD), [0, 0.022, -0.285]);
  for (let i = 0; i < 3; i++) put(M, bevelBox(0.0278, 0.004, 0.0035, 0.001, HAZARD_DARK), [0, 0.022 + (i - 1) * 0.016, -0.285]);
  put(M, prism(0.013, 0.012, -0.41, -0.53, 8, ALLOY_DARK, ALLOY), [0, 0.022, 0]);
  put(M, bevelBox(0.021, 0.021, 0.028, 0.006, ALLOY), [0, 0.022, -0.55]);
  for (const s of [-1, 1]) put(M, bevelBox(0.0025, 0.012, 0.018, 0.001, ALLOY_DARK), [s * 0.021, 0.022, -0.55]);
  put(M, bevelBox(0.022, 0.006, 0.006, 0.002, HAZARD), [0, 0.046, -0.55]);

  // Energy cell on the left side (cyan core window).
  put(M, prism(0.018, 0.018, -0.04, 0.04, 8, ALLOY_DARK, ALLOY), [-0.046, 0.0, -0.17]);
  put(G, prism(0.0105, 0.0105, -0.025, 0.025, 8, CYAN), [-0.046, 0.0, -0.17]);
  for (const z of [-0.205, -0.135]) put(M, prism(0.02, 0.02, -0.004, 0.004, 8, HAZARD), [-0.046, 0.0, z]);
  put(M, bevelBox(0.012, 0.006, 0.03, 0.002, ALLOY), [-0.036, 0.022, -0.17]);

  // Stock stub, pistol grip, trigger guard.
  put(M, bevelBox(0.027, 0.034, 0.045, 0.008, ALLOY_DARK), [0, -0.005, -0.005]);
  put(R, bevelBox(0.022, 0.026, 0.02, 0.006, RUBBER), [0, -0.004, 0.035]);
  put(R, bevelBox(0.019, 0.052, 0.024, 0.006, RUBBER), [0, -0.075, -0.06], 0, 0.28);
  for (let i = 0; i < 4; i++) put(R, bevelBox(0.0195, 0.003, 0.025, 0.001, ALLOY_DARK), [0, -0.05 - i * 0.017, -0.055 + i * 0.0048], 0, 0.28);
  put(M, bevelBox(0.004, 0.003, 0.03, 0.0012, ALLOY_DARK), [0, -0.052, -0.105]);
  put(M, bevelBox(0.004, 0.017, 0.003, 0.0012, ALLOY_DARK), [0, -0.038, -0.134]);
  put(M, bevelBox(0.003, 0.012, 0.004, 0.001, HAZARD), [0, -0.036, -0.1]); // trigger

  // Foregrip block under the shroud (left hand rests here).
  put(M, bevelBox(0.024, 0.016, 0.05, 0.006, ALLOY_DARK), [0, -0.022, -0.3]);

  // Magazine: hazard-striped rivet box, pivot at its top.
  const magazine = newPart('magazine', [0, -0.04, -0.2]);
  for (let i = 0; i < 4; i++) {
    put(magazine.mesh.metal, bevelBox(0.02, 0.011, 0.03, 0.004, i % 2 === 0 ? HAZARD : HAZARD_DARK), [0, -0.012 - i * 0.021, -0.003 * i], 0, 0.14);
  }
  put(magazine.mesh.metal, bevelBox(0.022, 0.006, 0.032, 0.003, ALLOY), [0, -0.094, -0.013], 0, 0.14);
  for (let i = 0; i < 3; i++) put(magazine.mesh.metal, prism(0.0055, 0.0055, 0, 0.006, 6, COPPER), [0, 0.002, -0.016 + i * 0.016], 0, -Math.PI / 2);
  put(magazine.mesh.glow, bevelBox(0.0205, 0.0018, 0.006, 0.0008, CYAN), [0, -0.05, 0.026], 0, 0.14);

  // Bolt / charging handle on the right.
  const bolt = newPart('bolt', [0.036, 0.03, -0.12]);
  put(bolt.mesh.metal, bevelBox(0.008, 0.007, 0.024, 0.003, ALLOY_LIGHT), [0.004, 0, 0]);
  put(bolt.mesh.metal, bevelBox(0.012, 0.008, 0.008, 0.003, HAZARD), [0.018, 0, 0.012]);

  // Mining emitter under the barrel: housing, fins, lens (separate), mount at the tip.
  const emitter = newPart('emitter', [0, -0.042, -0.36]);
  put(emitter.mesh.metal, prism(0.018, 0.016, 0.05, -0.06, 10, ALLOY, ALLOY_DARK), [0, 0, 0]);
  put(emitter.mesh.metal, prism(0.0215, 0.0215, -0.06, -0.072, 10, HAZARD), [0, 0, 0]);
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
  buildHand(leftWeapon, [-0.006, -0.03, -0.28], [-0.24, -0.25, 0.16], -1, 0.05);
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
