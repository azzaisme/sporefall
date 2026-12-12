/**
 * Extraction hardware (spec §9.2, §12.3 industry: "beacon, shuttle/ramp … polished bevels/panels,
 * readable interaction lights, coherent design"). Pure geometry, VANTA industrial language shared
 * with the supply station (dark bevelled alloy, hazard yellow, warm amber lights, orange chevrons).
 *
 *  - Last Light beacon (model space: +Z faces the approach, +Y up): hazard plinth, armoured radio
 *    cabinet with a canted amber console, a parabolic uplink dish, a lattice mast to 4.6 m with
 *    stacked warm light rings and a big lamp head (the warm landmark seen across the world).
 *  - Shuttle (model space: +X along the hull, +Z = ramp side, origin on the ground at the hull
 *    centre): a stubby armoured lifter — rounded cockpit glazing, side engine pods with glowing
 *    nozzles, landing legs, hazard stripes, a door frame lit from inside. The ramp is a separate
 *    part hinged at the door sill (rotated open by the view).
 *  - Fallback shuttle: a plain bevelled hull + ramp (used if the detailed build fails; boarding is
 *    simulation-only and never depends on art).
 */
import { BEACON_DIMENSIONS } from '../world/ContractSites';
import { GeoBuilder, affine, rgb, shade, type P3, type RGBA } from './GeoBuilder';
import { bevelBox, prism } from './ViewmodelModels';


const ALLOY = rgb('#2d3440');
const ALLOY_MID = rgb('#465063');
const ALLOY_LIGHT = rgb('#7a8698');
const DARK = rgb('#14181f');
const HAZARD = rgb('#e0a12e');
const HAZARD_DARK = rgb('#1d1a17');
const AMBER = rgb('#ffb347', 1);
const AMBER_HOT = rgb('#ffe2b0', 1);
const WARM = rgb('#ff8a3a', 0.95);
const GLASS = rgb('#2a4c66', 0.35);
const NOZZLE = rgb('#ffcf7a', 1);
const HULL = rgb('#c9ced6');
const HULL_DARK = rgb('#8d96a3');

export interface ModelParts {
  readonly matte: GeoBuilder;
  readonly glow: GeoBuilder;
  readonly triangleCount: number;
}

function put(target: GeoBuilder, part: GeoBuilder, t: P3, yaw = 0, tiltX = 0, tiltZ = 0): void {
  target.append(part, affine(yaw, tiltX, tiltZ, 1, t));
}

function box(target: GeoBuilder, h: P3, t: P3, color: RGBA, bevel = 0.02, tiltX = 0, yaw = 0, tiltZ = 0): void {
  put(target, bevelBox(h[0], h[1], h[2], Math.min(bevel, h[0] * 0.45, h[1] * 0.45, h[2] * 0.45), color), t, yaw, tiltX, tiltZ);
}

/** Vertical cylinder from y0 to y1 at (x, z). */
function column(target: GeoBuilder, x: number, z: number, y0: number, y1: number, r0: number, r1: number, sides: number, color: RGBA, cap: RGBA = color): void {
  put(target, prism(r0, r1, 0, y1 - y0, sides, color, cap), [x, y0, z], 0, -Math.PI / 2);
}

/** Cylinder along X (hull pods / nozzles). */
function podX(target: GeoBuilder, c: P3, x0: number, x1: number, r0: number, r1: number, sides: number, color: RGBA, cap: RGBA = color): void {
  put(target, prism(r0, r1, 0, x1 - x0, sides, color, cap), [c[0] + x0, c[1], c[2]], Math.PI / 2);
}

export function buildBeaconModel(): ModelParts {
  const m = new GeoBuilder();
  const g = new GeoBuilder();
  const D = BEACON_DIMENSIONS;
  const h = D.cabinetHalf;
  // Plinth with hazard lip.
  box(m, [0.85, 0.07, 0.7], [0, 0.07, 0], ALLOY, 0.03);
  for (let i = 0; i < 12; i++) box(m, [0.05, 0.03, 0.012], [-0.77 + i * 0.14, 0.07, 0.705], i % 2 === 0 ? HAZARD : HAZARD_DARK, 0.006, 0, 0, 0.5);
  // Cabinet with side armour + vents.
  box(m, [h[0], h[1], h[2]], [0, 0.14 + h[1], 0], ALLOY, 0.04);
  for (const s of [-1, 1]) {
    box(m, [0.025, h[1] * 0.8, h[2] * 0.82], [s * (h[0] + 0.02), 0.14 + h[1], 0], ALLOY_MID, 0.012);
    for (let i = 0; i < 6; i++) box(m, [0.012, 0.012, 0.22], [s * (h[0] + 0.045), 0.4 + i * 0.09, -0.02], DARK, 0.004);
    box(g, [0.014, h[1] * 0.85, 0.014], [s * (h[0] - 0.02), 0.14 + h[1], h[2] - 0.01], WARM, 0.004);
  }
  // Canted console with the amber uplink screen and a big READY lamp.
  const tilt = 0.6;
  box(m, [0.44, 0.04, 0.2], [0, 1.08, 0.38], ALLOY_MID, 0.016, tilt);
  box(m, [0.4, 0.014, 0.17], [0, 1.11, 0.4], DARK, 0.006, tilt);
  box(g, [0.36, 0.005, 0.14], [0, 1.122, 0.41], AMBER, 0.002, tilt);
  for (let i = 0; i < 4; i++) box(g, [0.25 - i * 0.04, 0.003, 0.008], [-0.06, 1.13 - i * 0.03 * Math.sin(tilt), 0.36 + i * 0.03 * Math.cos(tilt) + 0.04], AMBER_HOT, 0.0015, tilt);
  put(g, prism(0.06, 0.05, 0, 0.03, 12, AMBER_HOT, AMBER_HOT), [0.3, 0.86, h[2] + 0.02]);
  put(m, prism(0.075, 0.075, -0.01, 0.01, 12, ALLOY_LIGHT), [0.3, 0.86, h[2] + 0.02]);
  // VANTA chevrons + "LAST LIGHT" band (orange plates).
  box(g, [0.09, 0.018, 0.01], [-0.065, 0.62, h[2] + 0.012], WARM, 0.004, 0, 0, -0.6);
  box(g, [0.09, 0.018, 0.01], [0.065, 0.62, h[2] + 0.012], WARM, 0.004, 0, 0, 0.6);
  box(m, [0.42, 0.04, 0.012], [0, 1.3, h[2] + 0.01], HAZARD, 0.006);
  // Uplink dish on a yoke at the back.
  column(m, -0.32, -0.15, 1.38, 1.7, 0.05, 0.05, 8, ALLOY_MID);
  put(m, prism(0.42, 0.1, 0, 0.16, 16, ALLOY_LIGHT, ALLOY_MID), [-0.32, 1.86, -0.2], 0.3, -0.75);
  column(g, -0.32, -0.08, 1.92, 2.02, 0.03, 0.02, 6, AMBER_HOT);
  // Lattice mast with warm light rings and the lamp head.
  const mz = -0.2;
  for (const s of [-1, 1]) for (const t of [-1, 1]) column(m, s * 0.11, mz + t * 0.11, 1.38, D.mastHeight - 0.25, 0.028, 0.022, 6, ALLOY_MID);
  for (let i = 0; i < 9; i++) {
    const y = 1.6 + i * 0.32;
    box(m, [0.13, 0.012, 0.012], [0, y, mz + 0.11], ALLOY_LIGHT, 0.004, 0, 0, i % 2 === 0 ? 0.6 : -0.6);
    box(m, [0.13, 0.012, 0.012], [0, y, mz - 0.11], ALLOY_LIGHT, 0.004, 0, 0, i % 2 === 0 ? -0.6 : 0.6);
  }
  for (const y of [2.3, 3.2, 4.0]) {
    column(m, 0, mz, y - 0.02, y + 0.06, 0.2, 0.2, 12, ALLOY);
    column(g, 0, mz, y + 0.06, y + 0.11, 0.19, 0.17, 12, AMBER, AMBER_HOT);
  }
  column(m, 0, mz, D.mastHeight - 0.26, D.mastHeight - 0.16, 0.26, 0.26, 14, ALLOY_MID);
  column(g, 0, mz, D.mastHeight - 0.16, D.mastHeight + 0.12, 0.2, 0.15, 14, AMBER_HOT, AMBER_HOT);
  column(m, 0, mz, D.mastHeight + 0.12, D.mastHeight + 0.18, 0.22, 0.12, 14, ALLOY_LIGHT);
  return { matte: m, glow: g, triangleCount: m.triangleCount + g.triangleCount };
}

export interface ShuttleParts {
  readonly hull: ModelParts;
  readonly ramp: ModelParts;
  /** Door sill hinge (model space) the ramp rotates about (along X). */
  readonly hinge: P3;
  readonly fallback: boolean;
}

export function buildShuttleModel(): ShuttleParts {
  const D = BEACON_DIMENSIONS;
  const m = new GeoBuilder();
  const g = new GeoBuilder();
  const L = D.hullHalfLength, W = D.hullHalfWidth, H = D.hullHeight;
  const floor = 0.55;
  // Main hull: layered bevelled blocks, a raised spine and a tapered nose with cockpit glazing.
  box(m, [L * 0.82, H * 0.32, W * 0.95], [-0.15, floor + H * 0.32, 0], HULL, 0.16);
  box(m, [L * 0.7, H * 0.14, W * 0.72], [-0.25, floor + H * 0.64 + H * 0.12, 0], HULL_DARK, 0.1);
  box(m, [0.6, H * 0.26, W * 0.78], [L * 0.78, floor + H * 0.3, 0], HULL, 0.18, 0, 0, -0.25);
  box(g, [0.32, H * 0.12, W * 0.62], [L * 0.92, floor + H * 0.46, 0], GLASS, 0.05, 0, 0, -0.45);
  // Hazard bands and VANTA chevrons along the side, panel seams.
  for (let i = 0; i < 10; i++) box(m, [0.11, 0.05, 0.015], [-L * 0.75 + i * 0.26, floor + 0.12, W * 0.96], i % 2 === 0 ? HAZARD : HAZARD_DARK, 0.008, 0, 0, 0.5);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) box(m, [0.012, H * 0.25, 0.012], [-L * 0.6 + i * 0.6, floor + H * 0.34, s * W * 0.955], shade(HULL_DARK, 0.7), 0.004);
  box(g, [0.12, 0.03, 0.01], [-L * 0.5, floor + H * 0.5, W * 0.96], WARM, 0.006, 0, 0, -0.6);
  box(g, [0.12, 0.03, 0.01], [-L * 0.5 + 0.18, floor + H * 0.5, W * 0.96], WARM, 0.006, 0, 0, 0.6);
  // Engine pods + glowing nozzles at the back, belly thrusters.
  // Engine pods ride high on the rear quarters (the ramp door stays clear).
  for (const s of [-1, 1]) {
    const py = floor + H * 0.72, pz = s * (W * 0.78);
    podX(m, [0, py, pz], -L * 1.0, -L * 0.3, 0.3, 0.34, 12, ALLOY, ALLOY_MID);
    podX(m, [0, py, pz], -L * 1.12, -L * 1.0, 0.36, 0.28, 12, ALLOY_MID, DARK);
    podX(g, [0, py, pz], -L * 1.16, -L * 1.12, 0.24, 0.22, 12, NOZZLE, NOZZLE);
    box(m, [0.22, 0.1, 0.12], [-L * 0.62, py - 0.32, pz * 0.95], ALLOY_MID, 0.02);
  }
  for (const x of [-L * 0.5, L * 0.35]) put(g, prism(0.2, 0.16, 0, 0.05, 10, NOZZLE, NOZZLE), [x, floor - 0.02, 0], 0, Math.PI / 2);
  // Landing legs with pads.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * L * 0.62, z = sz * W * 0.85;
    column(m, x, z, 0.05, floor + 0.15, 0.07, 0.09, 8, ALLOY_MID);
    column(m, x, z, 0, 0.06, 0.24, 0.24, 10, DARK);
  }
  // Door frame on the ramp side, lit from inside; side running lights.
  box(m, [0.62, H * 0.3, 0.05], [0, floor + H * 0.32, W * 0.97], DARK, 0.02);
  box(g, [0.56, H * 0.27, 0.02], [0, floor + H * 0.32, W * 0.93], AMBER_HOT, 0.01);
  for (const x of [-0.7, 0.7]) box(g, [0.03, H * 0.3, 0.02], [x, floor + H * 0.32, W * 0.99], WARM, 0.006);
  for (const s of [-1, 1]) put(g, prism(0.06, 0.04, 0, 0.04, 8, AMBER_HOT), [L * 0.6, floor + H * 0.66, s * W * 0.95]);
  const hull: ModelParts = { matte: m, glow: g, triangleCount: m.triangleCount + g.triangleCount };
  const ramp = buildRamp(D.rampLength + 0.2, 0.58);
  return { hull, ramp, hinge: [0, floor + 0.04, W * 0.97], fallback: false };
}

/** Ramp plate in hinge space: extends along +Z from the hinge, width along X. */
function buildRamp(length: number, halfWidth: number): ModelParts {
  const m = new GeoBuilder();
  const g = new GeoBuilder();
  box(m, [halfWidth, 0.04, length * 0.5], [0, 0, length * 0.5], ALLOY_MID, 0.02);
  for (let i = 0; i < 6; i++) box(m, [halfWidth * 0.85, 0.012, 0.025], [0, 0.045, 0.2 + i * (length - 0.3) / 5], DARK, 0.004);
  for (const s of [-1, 1]) {
    box(m, [0.025, 0.06, length * 0.5], [s * halfWidth, 0.03, length * 0.5], HAZARD, 0.008);
    box(g, [0.012, 0.012, length * 0.45], [s * (halfWidth - 0.06), 0.06, length * 0.5], AMBER, 0.004);
  }
  return { matte: m, glow: g, triangleCount: m.triangleCount + g.triangleCount };
}

/** Plain fallback shuttle (procedural boxes): never blocks boarding if the detailed build fails. */
export function buildFallbackShuttle(): ShuttleParts {
  const D = BEACON_DIMENSIONS;
  const m = new GeoBuilder();
  const g = new GeoBuilder();
  box(m, [D.hullHalfLength, D.hullHeight * 0.45, D.hullHalfWidth], [0, 0.55 + D.hullHeight * 0.45, 0], HULL, 0.12);
  box(g, [0.5, D.hullHeight * 0.3, 0.02], [0, 0.55 + D.hullHeight * 0.32, D.hullHalfWidth + 0.01], AMBER_HOT, 0.01);
  const hull: ModelParts = { matte: m, glow: g, triangleCount: m.triangleCount + g.triangleCount };
  return { hull, ramp: buildRamp(D.rampLength + 0.2, 0.55), hinge: [0, 0.59, D.hullHalfWidth], fallback: true };
}
