/**
 * Geometric detail level (owner, after 16b: "increase the polygon count for everything" → "I want
 * high settings to match the reference"). The quality preset picks the level when a contract
 * starts (and at boot for the title backdrop): **High → 'high'**, Low / Medium → 'base' (the
 * 16c geometry, which keeps weak machines and the headless test suite fast). The level is read by
 * the shared builders, so every procedural model follows it:
 *  - `lathe`: radial segments × `latheSeg`, every profile span spline-subdivided `latheSub` times;
 *  - `boulder`: icosphere subdivision levels (second level adds fine relief);
 *  - `ellipsoid` / `orb` (creature bodies): segments and rings × `body`;
 *  - creature / viewmodel limbs and round viewmodel prisms: sides × `limb` / `prism`;
 *  - crystal prisms: + `crystalSides`; tube flora: × `latheSeg`;
 *  - planet terrain: geodesic frequency (`planetLodHigh` / `planetLodLow`), visual-only
 *    micro-relief amplitude and facet-normal blend;
 *  - High-only look toward the reference (visual only): darker, grainier ground; glowing fungus
 *    gills / caps / stalk veins (`glow`); extra rubble and meadow scatter (`scatter`).
 * Model caches are keyed by `detailLevel()`. Collision shapes are analytic and identical at every
 * level, so gameplay never changes with quality.
 */
export type DetailLevel = 'base' | 'high';

interface DetailValues {
  latheSeg: number;
  latheSub: number;
  boulderLevels: number;
  body: number;
  limb: number;
  prism: number;
  crystalSides: number;
  terrainHigh: number;
  terrainLow: number;
  microRelief: number;
  facet: number;
  /** High-only look (visual only): ground value, per-facet grain, fungus glow, extra ground scatter. */
  groundShade: number;
  groundGrain: number;
  glow: number;
  scatter: number;
}

export const DETAIL_LEVELS: Readonly<Record<DetailLevel, Readonly<DetailValues>>> = {
  base: { latheSeg: 1, latheSub: 0, boulderLevels: 1, body: 1, limb: 1, prism: 1, crystalSides: 0, terrainHigh: 32, terrainLow: 11, microRelief: 0, facet: 0.32, groundShade: 1, groundGrain: 0.07, glow: 1, scatter: 0 },
  high: { latheSeg: 2, latheSub: 3, boulderLevels: 2, body: 2, limb: 2, prism: 2, crystalSides: 1, terrainHigh: 64, terrainLow: 20, microRelief: 0.07, facet: 0.55, groundShade: 0.74, groundGrain: 0.26, glow: 1.8, scatter: 1 },
};

let level: DetailLevel = 'base';

/** Current values (read at build time by the builders). */
export const DETAIL: DetailValues = { ...DETAIL_LEVELS.base };

export function setDetailLevel(l: DetailLevel): void {
  level = l;
  Object.assign(DETAIL, DETAIL_LEVELS[l]);
}

export function detailLevel(): DetailLevel {
  return level;
}

/** Quality preset → detail level. */
export function detailForQuality(quality: string): DetailLevel {
  return quality === 'high' ? 'high' : 'base';
}

export function more(n: number, k: number): number {
  return Math.max(n, Math.round(n * k));
}
