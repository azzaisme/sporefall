/** Primary arsenal (spec §7.1). */
export type WeaponId = 'rivetCarbine' | 'scatterDrill' | 'arcDriver';
export type FireMode = 'auto' | 'semi';

export interface WeaponTuning {
  readonly id: WeaponId;
  readonly name: string;
  readonly damage: number;
  readonly pellets: number;
  readonly fireRate: number;
  readonly fireMode: FireMode;
  readonly magazine: number;
  readonly reloadSeconds: number;
  readonly range: number;
  /**
   * Spread half-angle in degrees: [stationary, moving]. Single-pellet weapons deflect the centre
   * ray randomly inside it; the Scatter Drill lays its fixed pellet pattern inside it (5° half =
   * the ~10° total cone of §7.1).
   */
  readonly spreadDeg: readonly [number, number];
  /** Damage falloff: full damage up to `start` metres, scaling linearly to `minFraction` at range. */
  readonly falloff: { readonly start: number; readonly minFraction: number };
  /** Arc chain parameters (Arc Driver only). */
  readonly chain: { readonly damage: number; readonly maxTargets: number; readonly radius: number } | null;
  readonly unlockCost: number;
  /** Tracer/arc visual lifetime range in seconds. */
  readonly visualSeconds: readonly [number, number];
}

export const WEAPONS: Readonly<Record<WeaponId, WeaponTuning>> = {
  rivetCarbine: {
    id: 'rivetCarbine',
    name: 'Rivet Carbine',
    damage: 14,
    pellets: 1,
    fireRate: 8,
    fireMode: 'auto',
    magazine: 24,
    reloadSeconds: 1.15,
    range: 45,
    spreadDeg: [1.2, 2.4],
    falloff: { start: 30, minFraction: 0.75 },
    chain: null,
    unlockCost: 0,
    visualSeconds: [0.05, 0.08],
  },
  scatterDrill: {
    id: 'scatterDrill',
    name: 'Scatter Drill',
    damage: 9,
    pellets: 8,
    fireRate: 1.45,
    fireMode: 'semi',
    magazine: 6,
    reloadSeconds: 1.35,
    range: 20,
    spreadDeg: [5, 5],
    falloff: { start: 8, minFraction: 0.45 },
    chain: null,
    unlockCost: 70,
    visualSeconds: [0.05, 0.08],
  },
  arcDriver: {
    id: 'arcDriver',
    name: 'Arc Driver',
    damage: 35,
    pellets: 1,
    fireRate: 2.5,
    fireMode: 'semi',
    magazine: 10,
    reloadSeconds: 1.5,
    range: 28,
    spreadDeg: [0, 0],
    falloff: { start: 28, minFraction: 1 },
    chain: { damage: 16, maxTargets: 2, radius: 5 },
    unlockCost: 70,
    visualSeconds: [0.1, 0.18],
  },
};

export const WEAPON_ORDER: readonly WeaponId[] = ['rivetCarbine', 'scatterDrill', 'arcDriver'];

/** Short HUD labels and accent colours per weapon (HUD icon, owned-weapon strip, menu). */
export const WEAPON_HUD: Readonly<Record<WeaponId, { readonly short: string; readonly accent: string; readonly slot: number }>> = {
  rivetCarbine: { short: 'CARBINE', accent: '#2ad9e7', slot: 1 },
  scatterDrill: { short: 'SCATTER', accent: '#ff9a3c', slot: 2 },
  arcDriver: { short: 'ARC', accent: '#9fb8ff', slot: 3 },
};

/**
 * Scatter Drill pellet pattern (§7.1 "deterministic pattern per shot"): one centre pellet and a
 * ring of seven alternating between 90 % and 55 % of the spread radius (unit disc, scaled by
 * tan(half-angle)). Each shot rotates the whole pattern by a seeded angle and nudges every pellet
 * by at most `jitter` (fraction of the radius) — the same (seed, shot index) always gives the
 * same eight rays, and the pattern never collapses or leaves the cone.
 */
export const SCATTER_PATTERN = {
  points: [
    [0, 0],
    ...Array.from({ length: 7 }, (_, k) => {
      const r = k % 2 === 0 ? 0.9 : 0.55;
      const a = (k / 7) * Math.PI * 2;
      return [Math.cos(a) * r, Math.sin(a) * r] as const;
    }),
  ] as readonly (readonly [number, number])[],
  jitter: 0.08,
} as const;
export const STARTING_WEAPON: WeaponId = 'rivetCarbine';
/** Weakspot / head damage multiplier (§7.1). */
export const WEAKSPOT_MULTIPLIER = 1.5;
/** Damage-number aggregation window and pool (§7.2). */
export const DAMAGE_NUMBERS = { aggregateSeconds: 0.08, pool: 64, lifetime: [0.5, 0.75] } as const;

/** Weapon-state timing shared by all weapons (§7.2, §12.4). */
export const WEAPON_STATE = {
  /** Lower + raise time when switching weapons (spec: swap < 0.25 s). */
  swapSeconds: 0.22,
  /** Semi-auto input buffer: a press this close before the cooldown ends still fires. */
  semiBufferSeconds: 0.15,
  /** Bounded catch-up: at most this many automatic shots inside one fixed tick. */
  maxShotsPerTick: 2,
  /** Ground speed (m/s) above which the "moving" spread applies; airborne always counts as moving. */
  movingSpeedThreshold: 0.6,
} as const;

/** Who caused a damage request (selects target-kind multipliers, §6.1 / §7.1). */
export type DamageSourceKind = 'weapon' | 'mining' | 'explosion' | 'hazard' | 'enemy';
/** Kinds of hit targets the DamageSystem knows about. */
export type HitTargetKind = 'deposit' | 'enemy' | 'vein' | 'pod' | 'heartShell' | 'tendril';

/**
 * Damage multipliers per source kind × target kind (§6.1): the mining beam does 100 % to deposits
 * and vein nodes, 20 % to enemies, nothing to a heart's shielded shell; weapons do 25 % to
 * deposits ("no bonus") and full damage elsewhere.
 */
export const DAMAGE_MATRIX: Readonly<Record<DamageSourceKind, Readonly<Record<HitTargetKind, number>>>> = {
  weapon: { deposit: 0.25, enemy: 1, vein: 1, pod: 1, heartShell: 1, tendril: 1 },
  mining: { deposit: 1, enemy: 0.2, vein: 1, pod: 1, heartShell: 0, tendril: 1 },
  explosion: { deposit: 0, enemy: 1, vein: 1, pod: 1, heartShell: 0, tendril: 1 },
  hazard: { deposit: 0, enemy: 1, vein: 0, pod: 0, heartShell: 0, tendril: 0 },
  enemy: { deposit: 0, enemy: 0, vein: 0, pod: 0, heartShell: 0, tendril: 0 },
};

/** Per-shot knockback impulse (m/s) given to enemies by a full-damage hit (chunk 05 consumes). */
export const WEAPON_KNOCKBACK: Readonly<Record<WeaponId, number>> = { rivetCarbine: 0.6, scatterDrill: 0.35, arcDriver: 0.9 };
