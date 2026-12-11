/** Difficulty modes (spec §10.2). */
export type DifficultyId = 'easy' | 'normal' | 'hard';

export interface DifficultyTuning {
  readonly id: DifficultyId;
  readonly name: string;
  readonly label: string;
  readonly enemyHp: number;
  readonly enemyDamage: number;
  readonly spawnRate: number;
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
    id: 'easy', name: 'Surveyor', label: 'Easy', enemyHp: 0.8, enemyDamage: 0.65, spawnRate: 0.75,
    bonusInitialHp: 20, shieldRegenDelay: 3, omitOneBasicPerWave: true, escapeSeconds: 35,
    description: 'Weaker wildlife, slower spawns, +20 starting HP and faster shield recovery.',
  },
  normal: {
    id: 'normal', name: 'Contractor', label: 'Normal', enemyHp: 1, enemyDamage: 1, spawnRate: 1,
    bonusInitialHp: 0, shieldRegenDelay: null, omitOneBasicPerWave: false, escapeSeconds: 45,
    description: 'The intended contract. Standard wildlife and a 45 s extraction holdout.',
  },
  hard: {
    id: 'hard', name: 'Extinction', label: 'Hard', enemyHp: 1.2, enemyDamage: 1.25, spawnRate: 1.25,
    bonusInitialHp: 0, shieldRegenDelay: 6, omitOneBasicPerWave: false, escapeSeconds: 55,
    description: 'Tougher, faster-spawning wildlife, slower shields and a 55 s holdout.',
  },
};

export const DIFFICULTY_ORDER: readonly DifficultyId[] = ['easy', 'normal', 'hard'];
export const DEFAULT_DIFFICULTY: DifficultyId = 'normal';

export function isDifficultyId(value: unknown): value is DifficultyId {
  return value === 'easy' || value === 'normal' || value === 'hard';
}
