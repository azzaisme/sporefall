/** Enemy roster (spec §8.1) and spawn costs (§8.5). */
export type EnemyId = 'skitter' | 'sporeling' | 'leaper' | 'bulwark' | 'nodekeeper';

export interface EnemyAttackTuning {
  readonly damage: number;
  readonly range: number;
  readonly telegraphSeconds: number;
  readonly cooldownSeconds: number;
}

export interface EnemyTuning {
  readonly id: EnemyId;
  readonly name: string;
  readonly hp: number;
  readonly speed: number;
  readonly attack: EnemyAttackTuning;
  readonly reward: number;
  readonly spawnCost: number;
  readonly elite: boolean;
  /** Human-readable unlock rule; enforced by the spawn director (chunk 09). */
  readonly unlock: string;
}

export const ENEMIES: Readonly<Record<EnemyId, EnemyTuning>> = {
  skitter: {
    id: 'skitter', name: 'Skitter', hp: 42, speed: 5.8,
    attack: { damage: 10, range: 1.5, telegraphSeconds: 0.4, cooldownSeconds: 1.2 },
    reward: 5, spawnCost: 1, elite: false, unlock: 'start',
  },
  sporeling: {
    id: 'sporeling', name: 'Sporeling', hp: 65, speed: 3.7,
    attack: { damage: 12, range: 22, telegraphSeconds: 0.65, cooldownSeconds: 2.4 },
    reward: 8, spawnCost: 2, elite: false, unlock: 'alarm 25 / heart worlds',
  },
  leaper: {
    id: 'leaper', name: 'Leaper', hp: 78, speed: 6.5,
    attack: { damage: 18, range: 2, telegraphSeconds: 0.65, cooldownSeconds: 3.5 },
    reward: 10, spawnCost: 3, elite: false, unlock: 'heart 1 or encounter',
  },
  bulwark: {
    id: 'bulwark', name: 'Bulwark', hp: 180, speed: 2.9,
    attack: { damage: 24, range: 2.5, telegraphSeconds: 0.95, cooldownSeconds: 4 },
    reward: 12, spawnCost: 4, elite: false, unlock: 'heart 2 or encounter',
  },
  nodekeeper: {
    id: 'nodekeeper', name: 'Nodekeeper', hp: 450, speed: 3.4,
    attack: { damage: 20, range: 9, telegraphSeconds: 1.1, cooldownSeconds: 3 },
    reward: 25, spawnCost: 8, elite: true, unlock: 'third heart / late extraction',
  },
};

/** Per-species special parameters (§8.1). */
export const ENEMY_SPECIALS = {
  sporeling: { projectileSpeed: 11, projectileLifetime: 3 },
  leaper: { landingShockRadius: 2 },
  bulwark: { frontDamageReduction: 0.55, weakspotExposeSeconds: 1.4 },
  nodekeeper: {
    heightMetres: 3.2,
    waveSpeed: 8,
    waveRange: 9,
    sporeFanCount: 5,
    rootSeconds: 1.1,
    summonCount: 2,
    coreExposeSeconds: 1.6,
    coreMultiplier: 1.5,
    enrageBelowFraction: 0.5,
    enrageCadenceBonus: 0.15,
  },
} as const;

/** AI limits (§8.2). */
export const AI = {
  maxConcurrentMeleeWindupsNormal: 3,
  navRecomputeHz: [2, 4] as const,
  spawnDistance: [8, 20] as const,
  emergenceSeconds: 1,
  reentryGraceSeconds: 2,
  deaggroDistance: 30,
  stuckRelocateSeconds: 8,
} as const;

/** Spore pods, veins, hazards (§7.3). */
export const ENVIRONMENT = {
  sporePod: { hp: 22, enemyDamage: 45, enemyRadius: 4, playerDamage: 12, playerRadius: 2, chainDelay: 0.12 },
  veinNode: { hp: 60, alarmReduction: 12, budgetReduction: 0.25, budgetReductionCap: 0.5, budgetSeconds: 45, reward: 12 },
  hazardPool: { minSeconds: 4, maxSeconds: 6, damagePerSecond: 8, maxActive: 6 },
  heartTendril: { hp: 90, reward: 10 },
} as const;
