/**
 * TerminalSite — where a world's VANTA supply station stands (spec §10.1, §5.2 role sites), pure.
 *
 * The station sits at the centre of the reserved, flattened `terminal` circle (2.5 m) and faces
 * the nearest arrival / landing circle, i.e. the direction players walk in from. The same frame
 * drives the collision (a solid cabinet + mast — the player walks around it, shots stop on it),
 * the rendered model (`TerminalModel`) and the interaction anchor (`front`, at the console).
 */
import { cross, normalize, set, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { tangentBasis } from '../math/sphere';
import { CollisionLayer, type CollisionWorld } from './CollisionWorld';
import type { PlanetLayout } from './Placement';
import type { TerrainSampler } from './TerrainSampler';

export interface TerminalFrame {
  /** World-space foot of the station on the terrain, its radial up, facing (tangent) and right. */
  readonly base: V3;
  readonly up: V3;
  readonly facing: V3;
  readonly right: V3;
  /** Console screen centre (world) — LOS target for the prompt. */
  readonly console: V3;
  /** Interaction anchor on the ground in front of the console (range is measured from here). */
  readonly front: V3;
}

/** Station footprint (metres) — shared by collision and the model. */
export const TERMINAL_DIMENSIONS = {
  cabinetHalf: [0.46, 0.78, 0.3] as const,
  consoleHeight: 1.18,
  consoleForward: 0.36,
  mastHeight: 2.55,
  mastRadius: 0.11,
  frontDistance: 0.75,
} as const;

/** Owner tag of the station's collision shapes (LOS ignores the station itself). */
export const TERMINAL_OWNER = 'vanta-terminal';

/** Compute the station frame for a planet layout (null if the world has no terminal site). */
export function terminalFrame(layout: PlanetLayout, sampler: TerrainSampler, center: ReadonlyV3): TerminalFrame | null {
  const site = layout.reserved.find((r) => r.kind === 'terminal');
  if (!site) return null;
  const up = normalize(v3(), site.dir);
  const r = sampler.surfaceRadius(up);
  const base = v3(center.x + up.x * r, center.y + up.y * r, center.z + up.z * r);
  // Face the nearest arrival / landing circle (where players come from).
  let best: ReadonlyV3 | null = null;
  let bestDot = -2;
  for (const c of layout.reserved) {
    if (c.kind !== 'arrival' && c.kind !== 'landing') continue;
    const d = c.dir.x * up.x + c.dir.y * up.y + c.dir.z * up.z;
    if (d > bestDot) {
      bestDot = d;
      best = c.dir;
    }
  }
  const facing = v3();
  if (best) {
    const k = best.x * up.x + best.y * up.y + best.z * up.z;
    set(facing, best.x - up.x * k, best.y - up.y * k, best.z - up.z * k);
  }
  if (Math.hypot(facing.x, facing.y, facing.z) < 1e-5) {
    const t1 = v3();
    tangentBasis(up, t1, v3());
    set(facing, t1.x, t1.y, t1.z);
  }
  normalize(facing, facing);
  const right = normalize(v3(), cross(v3(), facing, up));
  const D = TERMINAL_DIMENSIONS;
  const console = v3(
    base.x + up.x * D.consoleHeight + facing.x * D.consoleForward,
    base.y + up.y * D.consoleHeight + facing.y * D.consoleForward,
    base.z + up.z * D.consoleHeight + facing.z * D.consoleForward,
  );
  const front = v3(base.x + facing.x * D.frontDistance, base.y + facing.y * D.frontDistance, base.z + facing.z * D.frontDistance);
  return { base, up, facing, right, console, front };
}

/** Register the station's solid shapes (cabinet box + mast capsule) in a planet's collision world. */
export function addTerminalCollision(world: CollisionWorld, f: TerminalFrame): number[] {
  const D = TERMINAL_DIMENSIONS;
  const h = D.cabinetHalf;
  const c = v3(f.base.x + f.up.x * h[1], f.base.y + f.up.y * h[1], f.base.z + f.up.z * h[1]);
  const box = world.addBox(c, f.right, f.up, f.facing, v3(h[0], h[1], h[2]), CollisionLayer.PROP, TERMINAL_OWNER);
  const back = -h[2] * 0.55;
  const a = v3(f.base.x + f.up.x * (h[1] * 2) + f.facing.x * back, f.base.y + f.up.y * (h[1] * 2) + f.facing.y * back, f.base.z + f.up.z * (h[1] * 2) + f.facing.z * back);
  const b = v3(f.base.x + f.up.x * D.mastHeight + f.facing.x * back, f.base.y + f.up.y * D.mastHeight + f.facing.y * back, f.base.z + f.up.z * D.mastHeight + f.facing.z * back);
  const mast = world.addCapsule(a, b, D.mastRadius, CollisionLayer.PROP, TERMINAL_OWNER);
  return [box, mast];
}
