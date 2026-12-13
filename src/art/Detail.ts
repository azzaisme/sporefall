/**
 * Geometric detail multipliers (owner request after 16b: "increase the polygon count for
 * everything"). Applied centrally in the shared builders so every procedural model gets finer:
 *  - `lathe`: radial segments × `latheSeg`, and every profile span is subdivided `latheSub` times
 *    along a Catmull-Rom spline (rounded caps / stalks instead of 5–6 step cones);
 *  - `boulder`: a second icosphere subdivision level with fine-scale relief on top of the coarse
 *    shape (rocks, arches, plinths, rock piles);
 *  - `ellipsoid` / `orb` (creature bodies): segments and rings × `body`;
 *  - creature / viewmodel `limb` and viewmodel `prism`: sides × `limb` / `prism`;
 *  - crystal prisms: +`crystalRings` bevel rings;
 *  - planet terrain: geodesic frequency doubled (`PLANET_LOD_HIGH` / `PLANET_LOD_LOW`).
 * Collision shapes are untouched (they are analytic), so gameplay is unchanged.
 */
export const DETAIL = {
  latheSeg: 2,
  latheSub: 3,
  boulderLevels: 2,
  body: 2,
  limb: 2,
  prism: 2,
} as const;

export function more(n: number, k: number): number {
  return Math.max(n, Math.round(n * k));
}
