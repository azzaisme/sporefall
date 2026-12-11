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
  /** Spread in degrees: [stationary, moving] for single-shot weapons, total cone for scatter. */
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
    spreadDeg: [10, 10],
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
export const STARTING_WEAPON: WeaponId = 'rivetCarbine';
/** Weakspot / head damage multiplier (§7.1). */
export const WEAKSPOT_MULTIPLIER = 1.5;
/** Damage-number aggregation window and pool (§7.2). */
export const DAMAGE_NUMBERS = { aggregateSeconds: 0.08, pool: 64, lifetime: [0.5, 0.75] } as const;
