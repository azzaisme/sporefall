/**
 * Extraction hardware (spec §9.2, §12.3 industry: "beacon, shuttle/ramp … polished bevels/panels,
 * readable interaction lights, coherent design"). Pure geometry, VANTA industrial language shared
 * with the supply station (dark bevelled alloy, hazard yellow, warm amber lights, orange chevrons).
 *
 *  - Last Light beacon (model space: +Z faces the approach, +Y up): hazard plinth, armoured radio
 *    cabinet with a canted amber console, a parabolic uplink dish, a lattice mast to 4.6 m with
 *    stacked warm light rings and a big lamp head (the warm landmark seen across the world).
 *  - Shuttle (model space: +X along the hull, +Z = ramp side, origin on the ground at the hull
 *    centre): a VANTA "Kestrel" lifter — lofted chamfered fuselage of alternating alloy plates
 *    tapering from a tail block to a glazed nose, dorsal spine with heat-sink fins and a sensor
 *    mast, armour belts, hazard bands, VANTA chevrons, red/green navigation lights and amber
 *    strobes, rear engine sponsons with glowing nozzles, belly thrusters, articulated landing legs
 *    and a recessed door lit from inside. The ramp is a separate part hinged at the door sill
 *    (rotated open by the view).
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
// Hull: brushed dark-blue alloy plates (not white: the sun key would blow it out to a flat box),
// lighter top plates, dark belly.
const HULL = rgb('#5d6878');
const HULL_TOP = rgb('#76818f');
const HULL_DARK = rgb('#454e5c');
const HULL_BELLY = rgb('#2b313b');
const RED_LIGHT = rgb('#ff4a3a', 1);
const GREEN_LIGHT = rgb('#4dff8a', 1);
const INTAKE = rgb('#ff9a4a', 0.5);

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

interface HullSection {
  readonly x: number;
  readonly w: number;
  readonly y0: number;
  readonly y1: number;
  readonly c: number;
}

/** Octagonal cross-section (y, z) for a section: bottom, right (+Z) chamfers/side, top, left. */
function sectionPoints(s: HullSection): P3[] {
  const { x, w, y0, y1, c } = s;
  return [
    [x, y0, -w + c], [x, y0, w - c], [x, y0 + c, w], [x, y1 - c, w],
    [x, y1, w - c], [x, y1, -w + c], [x, y1 - c, -w], [x, y0 + c, -w],
  ];
}

/**
 * Lofted faceted hull through octagonal sections (flat-shaded panels). `face(seg, side)` picks the
 * colour of each panel and whether it goes to the glow builder (cockpit glazing); alternate panel
 * bands get a slightly different shade so the hull reads as plated, not as one box.
 */
function loftHull(m: GeoBuilder, g: GeoBuilder, secs: readonly HullSection[], face: (seg: number, side: number) => { c: RGBA; glow?: boolean } ): void {
  const pts = secs.map(sectionPoints);
  for (let i = 0; i < secs.length - 1; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    for (let k = 0; k < 8; k++) {
      const k2 = (k + 1) % 8;
      const f = face(i, k);
      const t = f.glow ? g : m;
      // Winding: outward normals (sections advance along +X).
      t.flatTri(a[k]!, b[k2]!, a[k2]!, f.c);
      t.flatTri(a[k]!, b[k]!, b[k2]!, f.c);
    }
  }
  // End caps.
  const cap = (p: P3[], flip: boolean, col: RGBA) => {
    for (let k = 1; k < 7; k++) {
      if (flip) m.flatTri(p[0]!, p[k + 1]!, p[k]!, col);
      else m.flatTri(p[0]!, p[k]!, p[k + 1]!, col);
    }
  };
  cap(pts[0]!, false, HULL_BELLY);
  cap(pts[pts.length - 1]!, true, HULL_DARK);
}

export function buildShuttleModel(): ShuttleParts {
  const D = BEACON_DIMENSIONS;
  const m = new GeoBuilder();
  const g = new GeoBuilder();
  const L = D.hullHalfLength, W = D.hullHalfWidth;
  const floor = 0.55;
  // VANTA "Kestrel" lifter: chamfered armoured fuselage, tail block to a tapered nose, with
  // cockpit glazing wrapped over the nose shoulders.
  const secs: HullSection[] = [
    { x: -L, w: W * 0.66, y0: 0.95, y1: 2.2, c: 0.26 },
    { x: -L * 0.88, w: W * 0.9, y0: 0.72, y1: 2.45, c: 0.32 },
    { x: -L * 0.3, w: W * 0.97, y0: 0.6, y1: 2.58, c: 0.36 },
    { x: L * 0.3, w: W * 0.97, y0: 0.6, y1: 2.55, c: 0.36 },
    { x: L * 0.62, w: W * 0.88, y0: 0.62, y1: 2.32, c: 0.36 },
    { x: L * 0.86, w: W * 0.64, y0: 0.7, y1: 1.85, c: 0.3 },
    { x: L, w: W * 0.32, y0: 0.88, y1: 1.42, c: 0.14 },
  ];
  loftHull(m, g, secs, (seg, side) => {
    // Glazing: upper chamfers + top of the nose shoulder segment, front face of the nose.
    if ((seg === 4 && (side === 3 || side === 4 || side === 5)) || (seg === 5 && (side === 3 || side === 5))) return { c: GLASS, glow: true };
    const band = seg % 2 === 0 ? 1 : 0.92;
    if (side === 0) return { c: HULL_BELLY };
    if (side === 1 || side === 7) return { c: shade(HULL_DARK, band) };
    if (side === 4) return { c: shade(HULL_TOP, band) };
    if (side === 3 || side === 5) return { c: shade(HULL_TOP, band * 0.94) };
    return { c: shade(HULL, band) };
  });
  // Dorsal spine, sensor mast, heat-sink fins.
  box(m, [L * 0.55, 0.09, 0.32], [-L * 0.25, 2.62, 0], ALLOY, 0.04);
  for (let i = 0; i < 5; i++) box(m, [0.04, 0.1, 0.36], [-L * 0.62 + i * 0.22, 2.74, 0], ALLOY_MID, 0.012);
  column(m, L * 0.18, -0.2, 2.6, 3.15, 0.03, 0.02, 6, ALLOY_LIGHT);
  put(g, prism(0.05, 0.05, 0, 0.06, 8, RED_LIGHT, RED_LIGHT), [L * 0.18, 3.15, -0.2], 0, -Math.PI / 2);
  // Side armour belts, panel seams, hazard band and VANTA chevrons on both sides.
  for (const s of [-1, 1]) {
    const z = s * (W * 0.97 + 0.012);
    box(m, [L * 0.62, 0.06, 0.03], [-0.05, 1.12, z], ALLOY, 0.02);
    for (let i = 0; i < 7; i++) {
      const x = -L * 0.72 + i * 0.5;
      if (s > 0 && Math.abs(x) < 0.75) continue; // door
      box(m, [0.01, 0.55, 0.01], [x, 1.78, z], DARK, 0.003);
    }
    for (let i = 0; i < 12; i++) {
      const x = -L * 0.78 + i * 0.2;
      if (s > 0 && Math.abs(x) < 0.75) continue;
      box(m, [0.07, 0.05, 0.012], [x, 0.78, z], i % 2 === 0 ? HAZARD : HAZARD_DARK, 0.006, 0, 0, 0.55);
    }
    // VANTA chevrons (warm decal) forward of the door + hull number plate.
    box(g, [0.13, 0.03, 0.01], [L * 0.42, 1.95, z], WARM, 0.006, 0, 0, -0.6);
    box(g, [0.13, 0.03, 0.01], [L * 0.42 + 0.2, 1.95, z], WARM, 0.006, 0, 0, 0.6);
    box(m, [0.3, 0.1, 0.012], [-L * 0.45, 2.0, z], HAZARD, 0.01);
    for (let i = 0; i < 3; i++) box(m, [0.035, 0.06, 0.008], [-L * 0.45 - 0.15 + i * 0.15, 2.0, z + s * 0.008], HAZARD_DARK, 0.004);
    // Navigation lights: red port (−Z), green starboard (+Z), amber strobes fore and aft.
    put(g, prism(0.06, 0.04, 0, 0.05, 8, s > 0 ? GREEN_LIGHT : RED_LIGHT), [L * 0.55, 2.2, s * W * 0.9]);
    put(g, prism(0.05, 0.035, 0, 0.04, 8, AMBER_HOT), [-L * 0.85, 2.3, s * W * 0.82]);
  }
  // Engine sponsons on the rear quarters: stub pylons, armoured pods, glowing nozzles and intakes.
  for (const s of [-1, 1]) {
    const py = 2.15, pz = s * (W * 1.12);
    box(m, [0.5, 0.1, 0.28], [-L * 0.62, py - 0.05, s * W * 0.95], ALLOY, 0.04);
    podX(m, [0, py, pz], -L * 1.0, -L * 0.28, 0.3, 0.36, 12, ALLOY, ALLOY_MID);
    podX(m, [0, py, pz], -L * 0.28, -L * 0.18, 0.36, 0.26, 12, ALLOY_MID, DARK);
    podX(g, [0, py, pz], -L * 0.2, -L * 0.17, 0.22, 0.22, 12, INTAKE, INTAKE);
    podX(m, [0, py, pz], -L * 1.12, -L * 1.0, 0.38, 0.3, 12, ALLOY_MID, DARK);
    podX(g, [0, py, pz], -L * 1.16, -L * 1.12, 0.26, 0.24, 12, NOZZLE, NOZZLE);
    for (let i = 0; i < 3; i++) box(m, [0.01, 0.37, 0.01], [-L * 0.9 + i * 0.4, py, pz], DARK, 0.003, 0, 0, 0);
    box(m, [0.3, 0.03, 0.2], [-L * 0.62, py + 0.36, pz], HAZARD, 0.01);
  }
  // Belly thrusters (glow when hovering) and a warm floodlight under the door.
  for (const x of [-L * 0.55, L * 0.4]) {
    put(m, prism(0.26, 0.24, 0, 0.08, 12, ALLOY_MID, DARK), [x, 0.52, 0], 0, Math.PI / 2);
    put(g, prism(0.18, 0.14, 0, 0.04, 12, NOZZLE, NOZZLE), [x, 0.5, 0], 0, Math.PI / 2);
  }
  // Landing legs: angled struts, knuckles and wide pads.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * L * 0.6, z = sz * W * 1.0;
    box(m, [0.07, 0.34, 0.07], [x, 0.42, z - sz * 0.1], ALLOY_MID, 0.02, sz * 0.35);
    box(m, [0.1, 0.1, 0.1], [x, 0.72, z - sz * 0.22], ALLOY, 0.03);
    box(m, [0.05, 0.3, 0.05], [x + sx * 0.12, 0.42, z - sz * 0.18], ALLOY_LIGHT, 0.015, 0, 0, sx * 0.4);
    column(m, x, z, 0, 0.08, 0.26, 0.22, 10, DARK, ALLOY);
    box(m, [0.18, 0.012, 0.04], [x, 0.085, z], HAZARD, 0.004);
  }
  // Door: recessed frame on the ramp side, warm interior light, lit side posts.
  box(m, [0.7, 0.86, 0.05], [0, 1.47, W * 0.97 + 0.01], DARK, 0.03);
  box(g, [0.58, 0.78, 0.02], [0, 1.45, W * 0.93], AMBER_HOT, 0.01);
  box(m, [0.58, 0.04, 0.04], [0, 2.26, W * 0.98], HAZARD, 0.01);
  for (const x of [-0.74, 0.74]) {
    box(m, [0.06, 0.9, 0.06], [x, 1.47, W * 0.98], ALLOY, 0.02);
    box(g, [0.022, 0.78, 0.02], [x, 1.47, W * 1.01], WARM, 0.006);
  }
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
