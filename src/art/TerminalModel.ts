/**
 * VANTA supply station (spec §10.1, §12.3 industry: "upgrade station … polished bevels/panels,
 * readable interaction lights, coherent design"). Pure geometry (GeoBuilder), model space:
 * +Y up, +Z = the side facing the player (console), +X right. Footprint and height match the
 * collision in `TerminalSite` (cabinet 0.92 × 1.56 × 0.6 m, mast to 2.55 m at the back).
 *
 * Read from the approach: a dark bevelled alloy cabinet on a hazard-striped plinth, an orange
 * VANTA chevron, a canted console with a glowing cyan menu screen under a lit hood, three round
 * interaction lamps (green READY, amber, cyan), orange edge light strips, a dispenser slot, side
 * vents and a mast with an amber beacon that makes the station findable from across the world.
 * Matte = alloy / rubber, glow = screen / lamps / strips (vertex colour emits).
 */
import { GeoBuilder, affine, rgb, shade, type P3, type RGBA } from './GeoBuilder';
import { bevelBox, prism } from './ViewmodelModels';

const ALLOY = rgb('#2d3440');
const ALLOY_MID = rgb('#465063');
const ALLOY_LIGHT = rgb('#6b778a');
const DARK = rgb('#14181f');
const HAZARD = rgb('#e08a2e');
const HAZARD_DARK = rgb('#1d1a17');
const VANTA = rgb('#ff8a3a', 0.9);
const SCREEN = rgb('#1fb8d6', 0.85);
const SCREEN_HI = rgb('#a8fbff', 1);
const LAMP_GREEN = rgb('#6dff9a', 1);
const LAMP_AMBER = rgb('#ffc14a', 1);
const LAMP_CYAN = rgb('#5ff0ff', 1);
const HOOD_LIGHT = rgb('#ffe2b0', 0.9);

export interface TerminalModelParts {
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

export function buildTerminalModel(): TerminalModelParts {
  const m = new GeoBuilder();
  const g = new GeoBuilder();

  // Plinth with a hazard-striped front lip.
  box(m, [0.62, 0.06, 0.46], [0, 0.06, 0], ALLOY, 0.025);
  box(m, [0.58, 0.02, 0.42], [0, 0.13, 0], ALLOY_MID, 0.01);
  for (let i = 0; i < 9; i++) box(m, [0.045, 0.028, 0.012], [-0.52 + i * 0.13, 0.06, 0.455], i % 2 === 0 ? HAZARD : HAZARD_DARK, 0.006, 0, 0, 0.5);

  // Cabinet body + lighter side armour with panel seams and vents.
  box(m, [0.46, 0.6, 0.29], [0, 0.74, -0.01], ALLOY, 0.035);
  for (const s of [-1, 1]) {
    box(m, [0.02, 0.5, 0.24], [s * 0.468, 0.72, -0.01], ALLOY_MID, 0.012);
    for (let i = 0; i < 6; i++) box(m, [0.012, 0.012, 0.16], [s * 0.49, 0.48 + i * 0.055, -0.03], DARK, 0.004);
    box(m, [0.014, 0.08, 0.035], [s * 0.488, 1.0, 0.16], ALLOY_LIGHT, 0.008);
    // Orange edge light strips on the front corners.
    box(g, [0.012, 0.5, 0.012], [s * 0.452, 0.74, 0.282], VANTA, 0.004);
  }
  // Front lower panel: dispenser slot with an orange frame + VANTA chevron decal above it.
  box(m, [0.36, 0.22, 0.02], [0, 0.4, 0.29], ALLOY_MID, 0.012);
  box(m, [0.24, 0.05, 0.03], [0, 0.32, 0.3], DARK, 0.01);
  box(m, [0.26, 0.012, 0.012], [0, 0.375, 0.31], HAZARD, 0.004);
  box(m, [0.26, 0.012, 0.012], [0, 0.265, 0.31], HAZARD, 0.004);
  box(g, [0.075, 0.016, 0.01], [-0.055, 0.52, 0.315], VANTA, 0.004, 0, 0, -0.6);
  box(g, [0.075, 0.016, 0.01], [0.055, 0.52, 0.315], VANTA, 0.004, 0, 0, 0.6);
  // Interaction lamps (READY green, amber, cyan) on a dark strip.
  box(m, [0.2, 0.04, 0.015], [0, 0.66, 0.295], DARK, 0.008);
  const lamps: RGBA[] = [LAMP_GREEN, LAMP_AMBER, LAMP_CYAN];
  lamps.forEach((c, i) => {
    put(g, prism(0.026, 0.022, 0, 0.02, 10, c, shade(c, 1.1)), [-0.11 + i * 0.11, 0.66, 0.305]);
    put(m, prism(0.034, 0.034, -0.004, 0.006, 10, ALLOY_LIGHT), [-0.11 + i * 0.11, 0.66, 0.305]);
  });

  // Canted console desk with the glowing menu screen (top face tilted toward a standing player:
  // a +tilt about X turns +Y toward +Z; points on the desk plane offset by (−sin, +cos) per metre).
  const tilt = 0.62;
  const st = Math.sin(tilt), ct = Math.cos(tilt);
  const onDesk = (u: number, lift: number): P3 => [0, 1.1 + lift * ct - u * st, 0.34 + lift * st + u * ct];
  box(m, [0.43, 0.035, 0.17], [0, 1.08, 0.33], ALLOY_MID, 0.015, tilt);
  const bezel = onDesk(0, 0.03);
  box(m, [0.4, 0.012, 0.15], bezel, DARK, 0.006, tilt);
  const scr = onDesk(0, 0.044);
  box(g, [0.36, 0.004, 0.125], scr, SCREEN, 0.002, tilt);
  // Screen UI: header bar, item rows and a highlighted selection (brighter, slightly raised).
  const rows: [number, number, RGBA][] = [[-0.09, 0.3, SCREEN_HI], [-0.04, 0.22, SCREEN_HI], [0.005, 0.26, SCREEN_HI], [0.05, 0.18, SCREEN_HI]];
  for (const [u, w, c] of rows) {
    const p = onDesk(u, 0.05);
    put(g, bevelBox(w * 0.5, 0.003, 0.009, 0.0015, c), [-0.06 + w * 0.08, p[1], p[2]], 0, tilt);
  }
  const sel = onDesk(0.005, 0.052);
  put(g, bevelBox(0.05, 0.003, 0.03, 0.0015, LAMP_AMBER), [0.26, sel[1], sel[2]], 0, tilt);

  // Upper cabinet + hood leaning over the screen, with a warm downlight strip.
  box(m, [0.46, 0.12, 0.26], [0, 1.44, 0.0], ALLOY, 0.03);
  box(m, [0.47, 0.05, 0.2], [0, 1.52, 0.16], ALLOY_MID, 0.02, 0.22);
  box(g, [0.34, 0.008, 0.02], [0, 1.47, 0.33], HOOD_LIGHT, 0.004, 0.22);
  // VANTA nameplate band across the top.
  box(m, [0.4, 0.035, 0.012], [0, 1.4, 0.262], HAZARD, 0.006);
  for (let i = 0; i < 5; i++) box(m, [0.018, 0.026, 0.006], [-0.24 + i * 0.12, 1.4, 0.276], HAZARD_DARK, 0.003);

  // Mast + beacon (findable from afar) + small antenna dish.
  const back = -0.165;
  column(m, 0, back, 1.55, 2.38, 0.07, 0.055, 8, ALLOY_MID, ALLOY_LIGHT);
  for (const y of [1.75, 2.05]) column(m, 0, back, y, y + 0.03, 0.085, 0.085, 8, HAZARD);
  column(m, 0, back, 2.38, 2.42, 0.1, 0.1, 10, ALLOY_LIGHT);
  column(g, 0, back, 2.42, 2.52, 0.075, 0.06, 10, LAMP_AMBER, HOOD_LIGHT);
  column(m, 0, back, 2.52, 2.56, 0.09, 0.07, 10, ALLOY_MID);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    box(m, [0.008, 0.06, 0.008], [Math.cos(a) * 0.088, 2.47, back + Math.sin(a) * 0.088], ALLOY_LIGHT, 0.003);
  }
  put(m, prism(0.16, 0.05, 0, 0.06, 12, ALLOY_LIGHT, ALLOY_MID), [0.2, 2.0, back], 0.4, -0.5);
  column(m, 0.12, back, 1.94, 2.0, 0.015, 0.015, 6, ALLOY_MID);

  return { matte: m, glow: g, triangleCount: m.triangleCount + g.triangleCount };
}
