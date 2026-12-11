/** Difficulty modes (spec §10.2). */
export type DifficultyId = 'easy' | 'normal' | 'hard';

export interface DifficultyTuning {
  readonly id: DifficultyId;
  readonly name: string;
  readonly label: string;
  readonly enemyHp: number;
  readonly enemyDamage: number;
  readonly spawnRate: number;
  /** Director population cap multiplier (§8.5 "clamped 6–18 on Normal, difficulty-adjusted"). */
  readonly populationScale: number;
  readonly bonusInitialHp: number;
  /** Shield regen delay override (seconds); null keeps the player default. */
  readonly shieldRegenDelay: number | null;
  /** Scripted waves may omit one basic enemy per wave (min one remains). */
  readonly omitOneBasicPerWave: boolean;
  readonly escapeSeconds: number;
  readonly description: string;
}

export const DIFFICULTIES: Readonly<Record<DifficultyId, DifficultyTuning>> = {
  easy: {
    id: 'easy', name: 'Surveyor', label: 'Easy', enemyHp: 0.8, enemyDamage: 0.65, spawnRate: 0.75, populationScale: 0.8,
    bonusInitialHp: 20, shieldRegenDelay: 3, omitOneBasicPerWave: true, escapeSeconds: 35,
    description: 'Weaker wildlife, slower spawns, +20 starting HP and faster shield recovery.',
  },
  normal: {
    id: 'normal', name: 'Contractor', label: 'Normal', enemyHp: 1, enemyDamage: 1, spawnRate: 1, populationScale: 1,
    bonusInitialHp: 0, shieldRegenDelay: null, omitOneBasicPerWave: false, escapeSeconds: 45,
    description: 'The intended contract. Standard wildlife and a 45 s extraction holdout.',
  },
  hard: {
    id: 'hard', name: 'Extinction', label: 'Hard', enemyHp: 1.2, enemyDamage: 1.25, spawnRate: 1.25, populationScale: 1.15,
    bonusInitialHp: 0, shieldRegenDelay: 6, omitOneBasicPerWave: false, escapeSeconds: 55,
    description: 'Tougher, faster-spawning wildlife, slower shields and a 55 s holdout.',
  },
};

export const DIFFICULTY_ORDER: readonly DifficultyId[] = ['easy', 'normal', 'hard'];
export const DEFAULT_DIFFICULTY: DifficultyId = 'normal';

export function isDifficultyId(value: unknown): value is DifficultyId {
  return value === 'easy' || value === 'normal' || value === 'hard';
}

/**
 * Enemy multipliers for a NEW spawn (§10.2 + §8.4): difficulty × global tier, combined
 * multiplicatively. HP is rounded exactly once, from the base value (`enemyMaxHp`), never from an
 * already-rounded intermediate. Spawn-rate scaling applies to director budgets/intervals.
 */
export function combinedEnemyScales(d: DifficultyTuning, tier: { readonly enemyHp: number; readonly enemyDamage: number }): { hp: number; damage: number; spawnRate: number } {
  return { hp: d.enemyHp * tier.enemyHp, damage: d.enemyDamage * tier.enemyDamage, spawnRate: d.spawnRate };
}

/** Max HP of a newly spawned enemy: base × combined multiplier, rounded once (min 1). */
export function enemyMaxHp(baseHp: number, hpScale: number): number {
  return Math.max(1, Math.round(baseHp * hpScale));
}

/** Run rules a difficulty fixes for the whole run (chunk 10 reads escape / wave rules). */
export interface RunRules {
  readonly difficulty: DifficultyId;
  readonly name: string;
  readonly escapeSeconds: number;
  /** Surveyor: scripted waves may omit one basic enemy per wave (never below one). */
  readonly omitOneBasicPerWave: boolean;
  readonly shieldRegenDelay: number;
  readonly initialMaxHealth: number;
}

/** Number of basic enemies a scripted wave actually spawns under the difficulty's rule. */
export function waveBasicCount(d: DifficultyTuning, authored: number): number {
  const n = Math.max(0, Math.floor(authored));
  return d.omitOneBasicPerWave && n > 1 ? n - 1 : n;
}
