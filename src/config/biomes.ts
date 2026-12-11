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
}

export interface PropDensity {
  /** Weights of solid landmark cluster types. */
  readonly clusters: { readonly rocks: number; readonly arch: number; readonly fungi: number; readonly slab: number };
  /** Weights of decorative scatter types. */
  readonly decor: { readonly sprouts: number; readonly smallFungi: number; readonly pebbles: number; readonly shards: number };
  /** Fraction of decor placed around cluster bases (authored grouping) vs free scatter. */
  readonly decorClustering: number;
}

export interface Biome {
  readonly key: string;
  readonly terrain: TerrainShape;
  readonly strata: StrataPalette;
  readonly props: PropPalette;
  readonly density: PropDensity;
  /** Sky tint for the active world: [zenith, horizon haze]. */
  readonly sky: readonly [string, string];
}

const BASALT_FUNGI = [
  ['#b74a31', '#ff9855', '#ffd2a8', '#d9c9b0'],
  ['#833f91', '#d45ba8', '#f3b6dc', '#cbbfd6'],
  ['#2f8f8a', '#7fe0cf', '#d6fff4', '#c8d6cf'],
] as const;

export const BIOMES: Readonly<Record<string, Biome>> = {
  S: {
    key: 'S',
    terrain: { amplitude: 1.0, frequency: 1.3, octaves: 3, ridgeAmplitude: 1.6, ridgeFrequency: 1.2, ridgeWidth: 0.6, ridgeRarity: 0.5, ridgeMax: 2.2, terrace: 0.3, terraceStep: 0.42 },
    strata: { low: '#252d3f', high: '#5a6886', band: '#343f5a', cliff: '#1e2433', fleck: '#59d8de', moss: '#2f4f55' },
    props: {
      crystal: ['#1d9fb0', '#97ffff', '#2ad9e7'],
      rock: ['#353e4b', '#5c6779'],
      fungi: BASALT_FUNGI,
      sprout: ['#3f8f86', '#9be8d2'],
      springcap: ['#d3a45f', '#ffe0a0', '#c9bfae'],
    },
    density: {
      clusters: { rocks: 4, arch: 1.4, fungi: 1.6, slab: 2 },
      decor: { sprouts: 3, smallFungi: 2, pebbles: 3, shards: 1.6 },
      decorClustering: 0.65,
    },
    sky: ['#171d36', '#2a3160'],
  },
  G: {
    key: 'G',
    terrain: { amplitude: 1.1, frequency: 1.3, octaves: 3, ridgeAmplitude: 1.65, ridgeFrequency: 1.25, ridgeWidth: 0.66, ridgeRarity: 0.45, ridgeMax: 2.2, terrace: 0.35, terraceStep: 0.5 },
    strata: { low: '#243241', high: '#4f6a7c', band: '#2f4656', cliff: '#1d2733', fleck: '#7ff3ff', moss: '#2e5e66' },
    props: {
      crystal: ['#1aa6c4', '#b5ffff', '#3ef0ff'],
      rock: ['#2f3d4c', '#58758a'],
      fungi: BASALT_FUNGI,
      sprout: ['#2e9aa0', '#a9f2f0'],
      springcap: ['#d3a45f', '#ffe0a0', '#c9bfae'],
    },
    density: { clusters: { rocks: 3, arch: 1.5, fungi: 1.5, slab: 3 }, decor: { sprouts: 2, smallFungi: 1.5, pebbles: 2, shards: 3.5 }, decorClustering: 0.6 },
    sky: ['#071022', '#173452'],
  },
  C: {
    key: 'C',
    terrain: { amplitude: 1.15, frequency: 1.36, octaves: 3, ridgeAmplitude: 1.7, ridgeFrequency: 1.32, ridgeWidth: 0.62, ridgeRarity: 0.5, ridgeMax: 2.2, terrace: 0.35, terraceStep: 0.45 },
    strata: { low: '#2a2220', high: '#4c3a33', band: '#3a2c27', cliff: '#1c1716', fleck: '#ff9855', moss: '#5a3326' },
    props: {
      crystal: ['#1d9fb0', '#97ffff', '#2ad9e7'],
      rock: ['#30282a', '#58463f'],
      fungi: [['#b74a31', '#ff9855', '#ffd2a8', '#d9c9b0'], ['#c25a3a', '#ffb070', '#ffe0c0', '#e0d0b8'], ['#8f3328', '#e06a45', '#ffc8a0', '#cdb9a2']],
      sprout: ['#a2452c', '#ff9d66'],
      springcap: ['#d3a45f', '#ffe0a0', '#c9bfae'],
    },
    density: { clusters: { rocks: 3, arch: 1, fungi: 3, slab: 1.5 }, decor: { sprouts: 3, smallFungi: 3.5, pebbles: 2, shards: 1 }, decorClustering: 0.6 },
    sky: ['#0d0a18', '#3a2030'],
  },
  A: {
    key: 'A',
    terrain: { amplitude: 1.15, frequency: 1.28, octaves: 3, ridgeAmplitude: 1.6, ridgeFrequency: 1.1, ridgeWidth: 0.62, ridgeRarity: 0.5, ridgeMax: 2.2, terrace: 0.35, terraceStep: 0.5 },
    strata: { low: '#2a1f2e', high: '#4b3a55', band: '#36283d', cliff: '#1b141e', fleck: '#d45ba8', moss: '#4b2450' },
    props: {
      crystal: ['#1d9fb0', '#97ffff', '#2ad9e7'],
      rock: ['#33283a', '#55465f'],
      fungi: [['#833f91', '#d45ba8', '#f3b6dc', '#cbbfd6'], ['#6a2f78', '#b84d9a', '#e8a6cf', '#bfb0cc'], ['#b74a31', '#ff9855', '#ffd2a8', '#d9c9b0']],
      sprout: ['#7a3a86', '#d888c8'],
      springcap: ['#d3a45f', '#ffe0a0', '#c9bfae'],
    },
    density: { clusters: { rocks: 2.5, arch: 1, fungi: 3, slab: 1.5 }, decor: { sprouts: 3.5, smallFungi: 3, pebbles: 1.5, shards: 1 }, decorClustering: 0.6 },
    sky: ['#0b0a1c', '#2e1a3a'],
  },
  B: {
    key: 'B',
    terrain: { amplitude: 1.1, frequency: 1.35, octaves: 3, ridgeAmplitude: 1.7, ridgeFrequency: 1.35, ridgeWidth: 0.66, ridgeRarity: 0.35, ridgeMax: 2.2, terrace: 0.3, terraceStep: 0.5 },
    strata: { low: '#2c1f33', high: '#56406a', band: '#3d2b48', cliff: '#1c1422', fleck: '#ff7fd0', moss: '#5c2a5a' },
    props: {
      crystal: ['#1d9fb0', '#97ffff', '#2ad9e7'],
      rock: ['#352a40', '#5d4a6e'],
      fungi: [['#c0388f', '#ff79c6', '#ffc6e8', '#d8c3dc'], ['#833f91', '#d45ba8', '#f3b6dc', '#cbbfd6'], ['#9a2f74', '#e05aa8', '#ffb8de', '#d0bcd6']],
      sprout: ['#a03c8c', '#f08ad2'],
      springcap: ['#d3a45f', '#ffe0a0', '#c9bfae'],
    },
    density: { clusters: { rocks: 2, arch: 1.5, fungi: 3.5, slab: 1.5 }, decor: { sprouts: 3, smallFungi: 3.5, pebbles: 1.5, shards: 1 }, decorClustering: 0.55 },
    sky: ['#0c0a1e', '#381c44'],
  },
  D: {
    key: 'D',
    terrain: { amplitude: 1.0, frequency: 1.36, octaves: 3, ridgeAmplitude: 1.7, ridgeFrequency: 1.32, ridgeWidth: 0.62, ridgeRarity: 0.45, ridgeMax: 2.2, terrace: 0.35, terraceStep: 0.45 },
    strata: { low: '#23223a', high: '#4a4a66', band: '#33324e', cliff: '#17172a', fleck: '#e8e2d0', moss: '#3a3656' },
    props: {
      crystal: ['#1d9fb0', '#97ffff', '#2ad9e7'],
      rock: ['#2c2c44', '#504f6c'],
      fungi: [['#d8d0bc', '#fff4dc', '#fff8ea', '#bdb4a2'], ['#833f91', '#d45ba8', '#f3b6dc', '#cbbfd6'], ['#b9b0a0', '#efe6d2', '#fffaf0', '#a8a090']],
      sprout: ['#c8c0ac', '#f6efe0'],
      springcap: ['#d3a45f', '#ffe0a0', '#c9bfae'],
    },
    density: { clusters: { rocks: 3, arch: 1.5, fungi: 2, slab: 2 }, decor: { sprouts: 3, smallFungi: 2, pebbles: 2.5, shards: 1 }, decorClustering: 0.6 },
    sky: ['#070a1a', '#1c1f3e'],
  },
  X: {
    key: 'X',
    terrain: { amplitude: 0.75, frequency: 1.2, octaves: 3, ridgeAmplitude: 1.3, ridgeFrequency: 1.1, ridgeWidth: 0.62, ridgeRarity: 0.6, ridgeMax: 2.2, terrace: 0.35, terraceStep: 0.4 },
    strata: { low: '#3d424a', high: '#7a808a', band: '#555b65', cliff: '#2c3037', fleck: '#ffd9a0', moss: '#5a5a52' },
    props: {
      crystal: ['#1d9fb0', '#97ffff', '#2ad9e7'],
      rock: ['#4a5059', '#7d848f'],
      fungi: BASALT_FUNGI,
      sprout: ['#8a8a6a', '#d8d2a8'],
      springcap: ['#d3a45f', '#ffe0a0', '#c9bfae'],
    },
    density: { clusters: { rocks: 4, arch: 1, fungi: 1, slab: 2.5 }, decor: { sprouts: 2, smallFungi: 1.5, pebbles: 4, shards: 1 }, decorClustering: 0.6 },
    sky: ['#0a0f20', '#2a2a40'],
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
