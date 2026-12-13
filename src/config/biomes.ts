/**
 * Biome parameters per world template (spec §5.1 signature looks, §5.2 terrain, §12.2 palette).
 * Terrain values are in metres; colours are sRGB hex. Every world role reads its terrain shape,
 * strata palette and prop families from here, so chunk 06 (belt generator) only has to pick a
 * template key + radius + seed.
 */
import type { WorldRoleId } from './world';

export interface TerrainShape {
  /** Base rolling amplitude in metres (spec: 0.6–1.5). */
  readonly amplitude: number;
  /** Base noise frequency in cycles per unit direction (scaled by radius/18 internally). */
  readonly frequency: number;
  readonly octaves: number;
  /** Ridge peak height in metres (combined height is soft-limited to `ridgeMax`). */
  readonly ridgeAmplitude: number;
  readonly ridgeFrequency: number;
  /** Ridge crest Gaussian width σ in ridge-noise units (wider = rounder ridges). */
  readonly ridgeWidth: number;
  /** 0..1: higher → fewer ridges ("occasional"). */
  readonly ridgeRarity: number;
  /** Soft upper bound of terrain height (spec: ridges up to 2.2 m). */
  readonly ridgeMax: number;
  /** Basalt terrace strength 0..1 (layered strata steps). */
  readonly terrace: number;
  /** Terrace step height in metres. */
  readonly terraceStep: number;
}

export interface StrataPalette {
  /** Low ground / valley rock. */
  readonly low: string;
  /** High ground rock. */
  readonly high: string;
  /** Alternating strata band tint. */
  readonly band: string;
  /** Steep slope / cliff face. */
  readonly cliff: string;
  /** Sparse mineral fleck / accent tint (crystal dust, spores). */
  readonly fleck: string;
  /** Moss/spore patches on flat ground. */
  readonly moss: string;
}

export interface PropPalette {
  /** Crystal shell, light facet, emissive core. */
  readonly crystal: readonly [shell: string, light: string, core: string];
  /** Rock body base + top (sunlit facet tint). */
  readonly rock: readonly [base: string, top: string];
  /** Mushroom families: [cap, capLight, gills, stem]. */
  readonly fungi: readonly (readonly [cap: string, capLight: string, gills: string, stem: string])[];
  /** Ground sprouts / small growth. */
  readonly sprout: readonly [string, string];
  /** Springcap launch mushroom [cap, rim glow, stem]. */
  readonly springcap: readonly [string, string, string];
  /** Roots / tendrils / vents: [body, light, luminous accent]. */
  readonly root: readonly [string, string, string];
  /**
   * Model RNG seed key (`ProceduralModels.rngFor`). Pinned to the pre-chunk-16a colours so the
   * retint does not reshuffle prop geometry or collision (e.g. column heights).
   */
  readonly rngKey?: string;
}

export interface PropDensity {
  /** Weights of solid landmark cluster types. */
  readonly clusters: { readonly rocks: number; readonly arch: number; readonly fungi: number; readonly slab: number } & Partial<Record<SignatureCluster, number>>;
  /** Weights of decorative scatter types. */
  readonly decor: { readonly sprouts: number; readonly smallFungi: number; readonly pebbles: number; readonly shards: number; readonly rootlets?: number };
  /** Fraction of decor placed around cluster bases (authored grouping) vs free scatter. */
  readonly decorClustering: number;
}

/** Biome-signature landmark families (`BiomeModels.ts`). */
export type SignatureCluster = 'shelf' | 'vent' | 'coral' | 'roots' | 'canopy' | 'spires';

export interface Biome {
  readonly key: string;
  /**
   * Signature landmark placed in a concentric ring around the heart arena (heart worlds) and
   * guaranteed among the first landmark clusters elsewhere.
   */
  readonly signature?: SignatureCluster;
  readonly terrain: TerrainShape;
  readonly strata: StrataPalette;
  readonly props: PropPalette;
  readonly density: PropDensity;
  /** Sky tint for the active world: [zenith, horizon haze]. */
  readonly sky: readonly [string, string];
}

/** Chunk 16a: magenta caps over orange-lit gills on pink translucent stalks, plus one hot-orange family. */
const BASALT_FUNGI = [
  ['#9c2476', '#f05ab8', '#ff8a2c', '#c86ab0'],
  ['#7e2a8a', '#dc56c0', '#ffa040', '#b880cc'],
  ['#b74a31', '#ff9855', '#ffd27a', '#f0b8a0'],
] as const;

export const BIOMES: Readonly<Record<string, Biome>> = {
  // Safehaven / Survey-01: slate basalt, turquoise crystals, gentle terrain, sparse fungi.
  S: {
    key: 'S',
    terrain: { amplitude: 1.0, frequency: 1.3, octaves: 3, ridgeAmplitude: 1.6, ridgeFrequency: 1.2, ridgeWidth: 0.6, ridgeRarity: 0.5, ridgeMax: 2.2, terrace: 0.3, terraceStep: 0.42 },
    strata: { low: '#33294f', high: '#71619f', band: '#443762', cliff: '#1f1830', fleck: '#59e6e0', moss: '#5a2866' },
    props: {
      rngKey: '#1d9fb0,#97ffff,#2ad9e7|#353e4b,#5c6779',
      crystal: ['#08b4c8', '#b0ffff', '#2ef0f0'],
      rock: ['#29253c', '#6a6694'],
      fungi: BASALT_FUNGI,
      sprout: ['#2a8f8a', '#7affe6'],
      springcap: ['#d3a45f', '#ffe0a0', '#c9bfae'],
      root: ['#3a2440', '#6a3c70', '#ff4fc4'],
    },
    density: {
      clusters: { rocks: 4, arch: 1.4, fungi: 1.6, slab: 2 },
      decor: { sprouts: 3, smallFungi: 2, pebbles: 3, shards: 1.6 },
      decorClustering: 0.65,
    },
    sky: ['#150b26', '#341a4a'],
  },
  // Glass Reef: cyan crystalline shelves, exposed rich deposits, cool teal basalt.
  G: {
    key: 'G',
    signature: 'shelf',
    terrain: { amplitude: 1.1, frequency: 1.3, octaves: 3, ridgeAmplitude: 1.65, ridgeFrequency: 1.25, ridgeWidth: 0.66, ridgeRarity: 0.45, ridgeMax: 2.2, terrace: 0.45, terraceStep: 0.5 },
    strata: { low: '#1b2a3a', high: '#4f7590', band: '#26405a', cliff: '#121a26', fleck: '#7ff3ff', moss: '#1f8a9a' },
    props: {
      rngKey: '#1aa6c4,#b5ffff,#3ef0ff|#2d4352,#5b8295',
      crystal: ['#0fb8d8', '#c0ffff', '#3ef8ff'],
      rock: ['#2a3448', '#5a7090'],
      fungi: BASALT_FUNGI,
      sprout: ['#2e9aa0', '#a9f2f0'],
      springcap: ['#d3a45f', '#ffe0a0', '#c9bfae'],
      root: ['#2c3a56', '#4f6a8c', '#ff5ccf'],
    },
    density: { clusters: { rocks: 2, arch: 1.2, fungi: 1, slab: 1.5, shelf: 4.5 }, decor: { sprouts: 2, smallFungi: 1.2, pebbles: 2, shards: 4.5 }, decorClustering: 0.6 },
    sky: ['#0a0a22', '#1c2a50'],
  },
  // Cinder Bloom: rust-black rock, coral orange fungi, luminous vents.
  C: {
    key: 'C',
    signature: 'vent',
    terrain: { amplitude: 1.15, frequency: 1.36, octaves: 3, ridgeAmplitude: 1.7, ridgeFrequency: 1.32, ridgeWidth: 0.62, ridgeRarity: 0.5, ridgeMax: 2.2, terrace: 0.35, terraceStep: 0.45 },
    strata: { low: '#231816', high: '#6a3a2a', band: '#3d241d', cliff: '#150f0e', fleck: '#ff9855', moss: '#7a3a22' },
    props: {
      rngKey: '#1d9fb0,#97ffff,#2ad9e7|#2b2120,#5a3a30',
      crystal: ['#08b4c8', '#b0ffff', '#2ef0f0'],
      rock: ['#2b2120', '#5a3a30'],
      fungi: [['#c2502f', '#ff9855', '#ffcf8a', '#e0c6a8'], ['#d9663a', '#ffb070', '#ffe0c0', '#e0d0b8'], ['#8f3328', '#e06a45', '#ffc8a0', '#cdb9a2']],
      sprout: ['#a2452c', '#ff9d66'],
      springcap: ['#d3a45f', '#ffe0a0', '#c9bfae'],
      root: ['#2a1d1a', '#4a2e24', '#ff8a3d'],
    },
    density: { clusters: { rocks: 2, arch: 0.8, fungi: 1.5, slab: 1, vent: 3, coral: 3.2 }, decor: { sprouts: 3, smallFungi: 4, pebbles: 2, shards: 0.8 }, decorClustering: 0.6 },
    sky: ['#10081c', '#3e1e36'],
  },
  // The Graft (heart A): dark plum roots, concentric growth around the heart.
  A: {
    key: 'A',
    signature: 'roots',
    terrain: { amplitude: 1.15, frequency: 1.28, octaves: 3, ridgeAmplitude: 1.6, ridgeFrequency: 1.1, ridgeWidth: 0.62, ridgeRarity: 0.5, ridgeMax: 2.2, terrace: 0.35, terraceStep: 0.5 },
    strata: { low: '#1c1022', high: '#4a2b50', band: '#2e1a35', cliff: '#120a15', fleck: '#d45ba8', moss: '#6e2462' },
    props: {
      rngKey: '#1d9fb0,#97ffff,#2ad9e7|#33263a,#57455f',
      crystal: ['#08b4c8', '#b0ffff', '#2ef0f0'],
      rock: ['#33263a', '#57455f'],
      fungi: [['#833f91', '#d45ba8', '#f3b6dc', '#cbbfd6'], ['#6a2f78', '#b84d9a', '#e8a6cf', '#bfb0cc'], ['#b74a31', '#ff9855', '#ffd2a8', '#d9c9b0']],
      sprout: ['#7a3a86', '#d888c8'],
      springcap: ['#d3a45f', '#ffe0a0', '#c9bfae'],
      root: ['#3b2238', '#6e3e62', '#e05fb0'],
    },
    density: { clusters: { rocks: 1.5, arch: 0.8, fungi: 1.5, slab: 1, roots: 4.5 }, decor: { sprouts: 2.5, smallFungi: 2.5, pebbles: 1.2, shards: 0.8, rootlets: 4 }, decorClustering: 0.6 },
    sky: ['#0b0a1c', '#2e1a3a'],
  },
  // Violet Lung (heart B): magenta canopies, spore clusters, winding ridges.
  B: {
    key: 'B',
    signature: 'canopy',
    terrain: { amplitude: 1.1, frequency: 1.35, octaves: 3, ridgeAmplitude: 1.7, ridgeFrequency: 1.35, ridgeWidth: 0.66, ridgeRarity: 0.3, ridgeMax: 2.2, terrace: 0.3, terraceStep: 0.5 },
    strata: { low: '#2e1a36', high: '#7a4b8a', band: '#4a2a58', cliff: '#1c1022', fleck: '#ff7fd0', moss: '#8a2f78' },
    props: {
      rngKey: '#1d9fb0,#97ffff,#2ad9e7|#3a2a46,#664e78',
      crystal: ['#08b4c8', '#b0ffff', '#2ef0f0'],
      rock: ['#3a2a46', '#664e78'],
      fungi: [['#c0388f', '#ff79c6', '#ffc6e8', '#d8c3dc'], ['#a33a9a', '#e05ac8', '#ffb8e8', '#d0bcd6'], ['#9a2f74', '#e05aa8', '#ffb8de', '#d0bcd6']],
      sprout: ['#a03c8c', '#f08ad2'],
      springcap: ['#d3a45f', '#ffe0a0', '#c9bfae'],
      root: ['#4a2a52', '#7a4a86', '#ff79c6'],
    },
    density: { clusters: { rocks: 1.5, arch: 1.2, fungi: 2, slab: 1, canopy: 4.5 }, decor: { sprouts: 3, smallFungi: 4, pebbles: 1.2, shards: 0.8, rootlets: 1 }, decorClustering: 0.55 },
    sky: ['#0c0a1e', '#381c44'],
  },
  // Marrow Knot (heart C): bone-white tendrils, indigo shadow.
  D: {
    key: 'D',
    signature: 'spires',
    terrain: { amplitude: 1.0, frequency: 1.36, octaves: 3, ridgeAmplitude: 1.7, ridgeFrequency: 1.32, ridgeWidth: 0.62, ridgeRarity: 0.45, ridgeMax: 2.2, terrace: 0.35, terraceStep: 0.45 },
    strata: { low: '#1a1b3a', high: '#4b4d7e', band: '#2c2d58', cliff: '#11122a', fleck: '#e8e2d0', moss: '#8f8aa8' },
    props: {
      rngKey: '#1d9fb0,#97ffff,#2ad9e7|#25264a,#4a4b78',
      crystal: ['#08b4c8', '#b0ffff', '#2ef0f0'],
      rock: ['#25264a', '#4a4b78'],
      fungi: [['#d8d0bc', '#fff4dc', '#fff8ea', '#bdb4a2'], ['#833f91', '#d45ba8', '#f3b6dc', '#cbbfd6'], ['#b9b0a0', '#efe6d2', '#fffaf0', '#a8a090']],
      sprout: ['#c8c0ac', '#f6efe0'],
      springcap: ['#d3a45f', '#ffe0a0', '#c9bfae'],
      root: ['#cfc6b0', '#f4efe2', '#8f9cff'],
    },
    density: { clusters: { rocks: 2, arch: 1, fungi: 1, slab: 1.2, spires: 4.5 }, decor: { sprouts: 2, smallFungi: 1.5, pebbles: 2, shards: 0.8, rootlets: 3.5 }, decorClustering: 0.6 },
    sky: ['#0a081c', '#221d40'],
  },
  // Last Light: pale grey rock, warm accents, broad landing clearing, beacon site.
  X: {
    key: 'X',
    terrain: { amplitude: 0.75, frequency: 1.2, octaves: 3, ridgeAmplitude: 1.3, ridgeFrequency: 1.1, ridgeWidth: 0.62, ridgeRarity: 0.6, ridgeMax: 2.2, terrace: 0.35, terraceStep: 0.4 },
    strata: { low: '#47414f', high: '#a39aa8', band: '#6a6272', cliff: '#302a36', fleck: '#ffd9a0', moss: '#8a6f72' },
    props: {
      rngKey: '#1d9fb0,#97ffff,#2ad9e7|#575c63,#9a9fa6',
      crystal: ['#08b4c8', '#b0ffff', '#2ef0f0'],
      rock: ['#56505e', '#9e96a6'],
      fungi: [['#c98a3e', '#ffc977', '#ffe6b8', '#ddd2bc'], ['#b74a31', '#ff9855', '#ffd2a8', '#d9c9b0'], ['#a07850', '#e8c090', '#fff0d8', '#d0c6b4']],
      sprout: ['#9a8a5a', '#ffd98a'],
      springcap: ['#d3a45f', '#ffe0a0', '#c9bfae'],
      root: ['#6d6a62', '#a09a8c', '#ffcf7a'],
    },
    density: { clusters: { rocks: 4, arch: 1.2, fungi: 1, slab: 3 }, decor: { sprouts: 2.5, smallFungi: 1.5, pebbles: 4, shards: 0.6 }, decorClustering: 0.6 },
    sky: ['#0e0a20', '#2e2440'],
  },
};

/** Default biome for a role when no template key is supplied. */
export const ROLE_DEFAULT_BIOME: Readonly<Record<WorldRoleId, string>> = {
  start: 'S',
  resource: 'G',
  heart: 'A',
  extraction: 'X',
};

export function biomeFor(key: string): Biome {
  const b = BIOMES[key];
  if (!b) throw new Error(`Unknown biome "${key}"`);
  return b;
}
