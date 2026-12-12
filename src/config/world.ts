/** World roles and belt layout constants (spec §5.1–§5.3). */
export type WorldRoleId = 'start' | 'resource' | 'heart' | 'extraction';

export interface WorldTemplate {
  readonly key: string;
  readonly role: WorldRoleId;
  readonly name: string;
  readonly radius: readonly [number, number];
  readonly look: string;
}

export const WORLD_TEMPLATES: readonly WorldTemplate[] = [
  { key: 'S', role: 'start', name: 'Safehaven', radius: [18, 18], look: 'Slate rock, turquoise crystals, gentle terrain, sparse fungi, upgrade terminal' },
  { key: 'G', role: 'resource', name: 'Glass Reef', radius: [19, 23], look: 'Cyan crystalline shelves, exposed rich deposits, spore pods, springcaps, terminal' },
  { key: 'C', role: 'resource', name: 'Cinder Bloom', radius: [19, 23], look: 'Rust-black rock, coral orange fungi, luminous vents, risky deposits, terminal' },
  { key: 'A', role: 'heart', name: 'The Graft', radius: [22, 25], look: 'Dark plum roots, concentric growth around heart, basic vein defence' },
  { key: 'B', role: 'heart', name: 'Violet Lung', radius: [22, 25], look: 'Magenta canopies, spore clusters, winding ridges, varied cover' },
  { key: 'D', role: 'heart', name: 'Marrow Knot', radius: [22, 25], look: 'Bone-white tendrils, indigo shadow, heavily armoured wildlife' },
  { key: 'X', role: 'extraction', name: 'Last Light', radius: [18, 21], look: 'Pale grey rock, warm beacon, broad landing clearing, terminal before escape' },
];

/** Known-good fallback graph (§5.1). */
export const FALLBACK_EDGES: readonly (readonly [string, string])[] = [
  ['S', 'G'], ['S', 'C'], ['G', 'A'], ['G', 'B'], ['C', 'B'], ['C', 'D'], ['A', 'B'], ['B', 'X'], ['D', 'X'],
];

export const BELT = {
  centreSpacing: [90, 155] as const,
  minSurfaceClearance: 40,
  terrainAmplitude: [0.6, 1.5] as const,
  ridgeMax: 2.2,
  reserved: { launchRadius: 3, landingRadius: 3, heartArena: [8, 10] as const, terminalApproach: 2.5, safeArrival: 6, startArrival: 3.2 },
  /**
   * Start-world onboarding (spec §11.1 "face an easy cyan deposit ~5 m away and the terminal in
   * peripheral view"): the first deposit's centre distance from the spawn and its bearing off the
   * view centre; the terminal's bearing off the view (radians) — near the edge of a 16:9 frame.
   */
  onboarding: { depositDistance: [4.6, 5.4] as const, depositBearing: [0.06, 0.16] as const, terminalBearing: [0.72, 0.84] as const },
  launchApproachRange: 3,
  launchHoldSeconds: 0.25,
  transferSeconds: [2.5, 4.5] as const,
  transferSteerOffset: 3,
  generatorVersion: 2,
  /** Half-width of a validated straight transfer corridor between two pads (metres). */
  corridorRadius: 9,
  /**
   * Conservative allowance for large props above the terrain shell (tallest landmark ≈ 7 m at
   * max scale) used BEFORE the worlds exist; the validator re-checks with the real extents.
   */
  propAllowance: 7.5,
  /** Whole belt must fit in this diameter (spec §14.5: ~600 m, no floating origin). */
  maxExtent: 600,
  /** Bounded layout attempts before the deterministic fallback layout. */
  layoutAttempts: 28,
  /** Maximum launch pads (graph degree) per world. */
  maxDegree: 4,
  /** Landing circle offset from its launch pad (geodesic metres, centre to centre). */
  landingOffset: [8, 11] as const,
} as const;

/** Stable world ids (= template keys) in canonical order. */
export const WORLD_IDS = ['S', 'G', 'C', 'A', 'B', 'D', 'X'] as const;
export type WorldId = (typeof WORLD_IDS)[number];

/**
 * Curated first-run seed (spec §5.1: "Default first-run seed may be curated to guarantee
 * onboarding"): a belt whose Safehaven spawn view shows three neighbouring worlds above the
 * horizon at different depths, with short routes. Verified by `belt.test.ts`.
 */
export const FIRST_RUN_SEED_LABEL = 'SURVEY-12';

export interface ContentBudget {
  readonly deposits: readonly [standard: number, rich: number, rare: number];
  readonly solidClusters: number;
  readonly decorative: readonly [number, number];
  readonly sporePods: readonly [number, number];
  readonly ambientAnchors: number;
  readonly veinNodes: number;
  readonly heartTendrils: number;
}

export const CONTENT_BUDGETS: Readonly<Record<WorldRoleId, ContentBudget>> = {
  start: { deposits: [6, 2, 0], solidClusters: 8, decorative: [90, 160], sporePods: [2, 2], ambientAnchors: 4, veinNodes: 0, heartTendrils: 0 },
  resource: { deposits: [8, 4, 1], solidClusters: 12, decorative: [120, 220], sporePods: [4, 6], ambientAnchors: 6, veinNodes: 2, heartTendrils: 0 },
  heart: { deposits: [6, 3, 1], solidClusters: 12, decorative: [140, 240], sporePods: [4, 6], ambientAnchors: 6, veinNodes: 3, heartTendrils: 2 },
  extraction: { deposits: [4, 2, 0], solidClusters: 8, decorative: [70, 130], sporePods: [3, 3], ambientAnchors: 4, veinNodes: 2, heartTendrils: 0 },
};
