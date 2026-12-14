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
export type DetailLevel = 'base' | 'high' | 'ultra';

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
  /**
   * Chunk 17 tessellation floor for prominent curved meshes (lathe / tube): at least one segment
   * per `edge` metres of circumference, capped at `maxSeg`. Authored counts (8–18) were the same
   * for a 0.3 m sprout cap and a 2.5 m giant cap, so the big caps showed polygon corners.
   */
  edge: number;
  maxSeg: number;
  /** Lathe profiles with radius ≥ `subRadius` get at least one spline subdivision (rounder rows). */
  subRadius: number;
  /** High-only look (visual only): ground value, per-facet grain, fungus glow, extra ground scatter. */
  groundShade: number;
  groundGrain: number;
  glow: number;
  scatter: number;
}

export const DETAIL_LEVELS: Readonly<Record<DetailLevel, Readonly<DetailValues>>> = {
  base: { edge: 0.6, maxSeg: 24, subRadius: 99, latheSeg: 1, latheSub: 0, boulderLevels: 1, body: 1, limb: 1, prism: 1, crystalSides: 0, terrainHigh: 32, terrainLow: 11, microRelief: 0, facet: 0.32, groundShade: 1, groundGrain: 0.07, glow: 1, scatter: 0 },
  // Chunk 19: High's active-world terrain 64 → 80 (128k tris) and 1.5× the extra ground scatter.
  high: { edge: 0.12, maxSeg: 56, subRadius: 0.2, latheSeg: 2, latheSub: 3, boulderLevels: 2, body: 2, limb: 2, prism: 2, crystalSides: 1, terrainHigh: 80, terrainLow: 20, microRelief: 0.1, facet: 0.22, groundShade: 0.78, groundGrain: 0.2, glow: 1.8, scatter: 1.5 },
  // Chunk 19 Ultra: smoother silhouettes (3× lathe / creature segments, finer tessellation floor),
  // the densest terrain (f = 96, 184k tris) and 2.2× the extra ground scatter.
  ultra: { edge: 0.085, maxSeg: 72, subRadius: 0.15, latheSeg: 3, latheSub: 3, boulderLevels: 2, body: 3, limb: 3, prism: 2, crystalSides: 2, terrainHigh: 96, terrainLow: 24, microRelief: 0.12, facet: 0.2, groundShade: 0.78, groundGrain: 0.2, glow: 1.8, scatter: 2.2 },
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
  return quality === 'ultra' ? 'ultra' : quality === 'high' ? 'high' : 'base';
}

export function more(n: number, k: number): number {
  return Math.max(n, Math.round(n * k));
}

/** Segments for a curved surface of `radius` m: authored × level, raised to the size-aware floor. */
export function curvedSegments(authored: number, radius: number, k = DETAIL.latheSeg): number {
  const base = more(authored, k);
  if (__SPOREFALL_TEST_HOOKS__ && !GEO_AUDIT.floor) return base;
  const need = Math.ceil((2 * Math.PI * Math.max(0, radius)) / DETAIL.edge);
  if (need <= base) return base;
  // Whole multiples of the authored count only: rib / stripe / wobble patterns are authored per
  // segment (gills `ribs`), and a non-multiple aliased them away (seen in the first A/B).
  const mult = Math.min(Math.ceil(need / base), Math.floor(DETAIL.maxSeg / base));
  return base * Math.max(1, mult);
}

/**
 * QA-only A/B switches for the chunk 17 geometry fixes (per-cause validation from one build:
 * `localStorage['sporefall.renderDebug'] = '{"geo":{"organic":false}}'` in the TEST build). The
 * shipped build compiles every `!GEO_AUDIT.x` branch out (`__SPOREFALL_TEST_HOOKS__` is false).
 *  - normals: recomputed smooth normals after displacement (lathe, ellipsoid, tube, sweep, terrain)
 *  - organic: organic sweep limbs / claws / strands instead of flat prisms
 *  - floor:   size-aware tessellation floor (lathe / tube segments, spline rows)
 *  - ao:      baked contact AO on prop / dressing models
 */
export const GEO_AUDIT = { normals: true, organic: true, floor: true, ao: true };
export function setGeoAudit(o: Partial<typeof GEO_AUDIT> | undefined): void {
  if (__SPOREFALL_TEST_HOOKS__ && o) Object.assign(GEO_AUDIT, o);
}
