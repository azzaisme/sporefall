/** Local alarm (§8.3), global hostility (§8.4), spawn director (§8.5) and heart/extraction schedules (§9). */
import type { EnemyId } from './enemies';
import type { WorldRoleId } from './world';

export const ALARM = {
  min: 0,
  max: 100,
  initial: { start: 0, resource: 10, heart: 20, extraction: 10 } satisfies Record<WorldRoleId, number>,
  depletionGain: { standard: 6, rich: 9, rare: 14 },
  heartEncounterGain: 8,
  sustainedCombatGain: 3,
  sustainedCombatWindowSeconds: 5,
  veinDestroyedReduction: 12,
  decayPerSecond: 2,
  quietSecondsBeforeDecay: 8,
  floorPerGlobalTier: 8,
  heartArenaFloor: 35,
  bands: [
    { min: 0, max: 24, label: 'DORMANT' },
    { min: 25, max: 49, label: 'ALERT' },
    { min: 50, max: 74, label: 'AGITATED' },
    { min: 75, max: 100, label: 'HOSTILE' },
  ],
} as const;

export interface GlobalTier {
  readonly hearts: number;
  readonly label: string;
  readonly enemyHp: number;
  readonly enemyDamage: number;
}

export const GLOBAL_TIERS: readonly GlobalTier[] = [
  { hearts: 0, label: 'DORMANT', enemyHp: 1.0, enemyDamage: 1.0 },
  { hearts: 1, label: 'AWARE', enemyHp: 1.1, enemyDamage: 1.08 },
  { hearts: 2, label: 'DEFENSIVE', enemyHp: 1.2, enemyDamage: 1.16 },
  { hearts: 3, label: 'CRITICAL', enemyHp: 1.3, enemyDamage: 1.25 },
];

export const DIRECTOR = {
  /**
   * budget/s = (base + alarm/100 * alarmScale + tier * tierScale) * difficultySpawnMultiplier.
   * Chunk 14a balance pass (bot runs, IMPLEMENTATION_STATUS §29.2): spec starting values 0.12 /
   * 0.42 / 0.13 → 0.10 / 0.32 / 0.11. Ambient pressure was the main cause of Hard deaths
   * (1/5 bot wins) and of kill-farming income; spec §16.4 asks to reduce cadence first.
   */
  budgetBase: 0.1,
  budgetAlarmScale: 0.32,
  budgetTierScale: 0.11,
  budgetMax: 12,
  spendIntervalSeconds: 1.5,
  populationBase: 6,
  populationPerTier: 3,
  populationAlarmDivisor: 35,
  populationMin: 6,
  populationMax: 18,
  hardCap: 24,
  maxAmbientElites: 1,
  lowHpThreshold: 25,
  lowHpDelaySeconds: 6,
  lowHpDelayCooldownSeconds: 45,
  initialAmbient: { start: [2, 2], resource: [2, 3], heart: [3, 4], extraction: [2, 2] } satisfies Record<WorldRoleId, readonly [number, number]>,
  postHarvestCooldownSeconds: 2,
} as const;

export type WaveSpec = Readonly<Partial<Record<EnemyId, number>>>;

/** Order-based heart encounters (§9.1): index 0 = first heart harvested. */
export const HEART_WAVES: readonly (readonly WaveSpec[])[] = [
  [{ skitter: 4 }, { skitter: 2, sporeling: 2 }],
  [{ skitter: 4, sporeling: 2 }, { leaper: 2, skitter: 2 }, { bulwark: 1, sporeling: 1 }],
  [{ skitter: 3, sporeling: 2, leaper: 1 }, { bulwark: 2, leaper: 2 }, { nodekeeper: 1, skitter: 2 }],
];

export const HEART = {
  waveTelegraphSeconds: 2,
  interWaveSeconds: [2, 3] as const,
  /** Interaction range from the heart's root cage (m). */
  interactRange: 2.8,
  channelSeconds: 2.2,
  harvestReward: 80,
  harvestHeal: 25,
  /** A required wave creature making no progress toward the fight this long burrows out again near the arena. */
  stuckRelocateSeconds: 8,
  /** ABORT HARVEST needs a second E within this window (no accidental aborts). */
  abortConfirmSeconds: 2.5,
  /** Scripted wave spawn band around the heart (m). */
  waveSpawnBand: [7, 15] as const,
  /** Health pack after this wave (0-based) of the FINAL (third) heart encounter, if the player is hurt. */
  finalHealthPackAfterWave: 1,
} as const;

export const STORY = {
  objectiveCores: 'RECOVER 3 CORES',
  objectiveHearts: 'FUNGAL HEARTS',
  afterHeart: [
    'BIOLOGICAL SIGNAL DETECTED. ALL BODIES RESPONDING.',
    'CLASSIFICATION ERROR: BELT IS A SINGLE ORGANISM.',
    'NETWORK RESPONSE: CRITICAL. EXTRACTION BEACON ACTIVE.',
  ],
  success: 'CONTRACT COMPLETE. ORGANISM STATUS: UNKNOWN.',
} as const;

/** Extraction holdout schedule for Normal (§9.2); scaled proportionally to difficulty duration. */
export const EXTRACTION = {
  baseSeconds: 45,
  armSeconds: 2,
  boardRange: 2.5,
  boardSeconds: 1,
  escapeCinematicSeconds: [4, 6] as const,
  /** Real-time length of the escape sequence (inside the 4–6 s band). */
  escapeSeconds: 5.4,
  /** The shuttle becomes visible on its descent this long before the countdown ends (s). */
  shuttleDescentSeconds: 8,
  /** Holdout spawn band around the player (m). */
  spawnBand: [9, 20] as const,
  escapeSkipAfterSeconds: 1,
  schedule: [
    { atSeconds: 0, wave: { skitter: 4, sporeling: 2 }, optional: false },
    { atSeconds: 12, wave: { leaper: 2, bulwark: 1, skitter: 2 }, optional: false },
    { atSeconds: 25, wave: { nodekeeper: 1, sporeling: 2 }, optional: false },
    { atSeconds: 38, wave: { skitter: 3 }, optional: true },
  ],
} as const;

/** Score formula constants (§10.3). */
export const SCORING = {
  perHeart: 1000,
  perKill: 10,
  perCurrency: 2,
  victoryBonus: 2000,
  timeBonusSeconds: 1200,
} as const;
