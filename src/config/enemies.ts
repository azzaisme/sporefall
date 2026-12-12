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

/**
 * Kill rewards: chunk 14a balance pass lowered the §8.1 table (5/8/10/12) to 3/5/7/9 M — still
 * inside §3.4's "kills yield 3–12 M"; the elite keeps 25 M. Kills were ~55–65% of a run's
 * income in bot runs (target band §3.4: 500–850 M per normal route).
 */
export const ENEMIES: Readonly<Record<EnemyId, EnemyTuning>> = {
  skitter: {
    id: 'skitter', name: 'Skitter', hp: 42, speed: 5.8,
    attack: { damage: 10, range: 1.5, telegraphSeconds: 0.4, cooldownSeconds: 1.2 },
    reward: 3, spawnCost: 1, elite: false, unlock: 'start',
  },
  sporeling: {
    id: 'sporeling', name: 'Sporeling', hp: 65, speed: 3.7,
    attack: { damage: 12, range: 22, telegraphSeconds: 0.65, cooldownSeconds: 2.4 },
    reward: 5, spawnCost: 2, elite: false, unlock: 'alarm 25 / heart worlds',
  },
  leaper: {
    id: 'leaper', name: 'Leaper', hp: 78, speed: 6.5,
    attack: { damage: 18, range: 2, telegraphSeconds: 0.65, cooldownSeconds: 3.5 },
    reward: 7, spawnCost: 3, elite: false, unlock: 'heart 1 or encounter',
  },
  bulwark: {
    id: 'bulwark', name: 'Bulwark', hp: 180, speed: 2.9,
    attack: { damage: 24, range: 2.5, telegraphSeconds: 0.95, cooldownSeconds: 4 },
    reward: 9, spawnCost: 4, elite: false, unlock: 'heart 2 or encounter',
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
  /**
   * Minimum gap between two creatures starting a melee windup (s). Group bites land as a readable
   * sequence instead of one burst (§8.1 "group attacks staggered"; chunk 14a: 0.18 → 0.4).
   */
  meleeTokenGapSeconds: 0.4,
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

/** Behaviour archetypes the AI implements. */
export type BehaviourId = 'melee' | 'ranged' | 'pounce' | 'charge' | 'elite';

/** Leaper pounce (§8.1): committed landing point, curved hop along the surface, landing shock. */
export const LEAPER = {
  minLeap: 3,
  maxLeap: 9.5,
  /** Fraction of the player's velocity used to lead the landing point (committed at telegraph start). */
  lead: 0.55,
  flightSpeed: 11,
  minFlight: 0.45,
  maxFlight: 0.95,
  apexBase: 0.9,
  apexPerMetre: 0.18,
  recoverHit: 0.55,
  /** A missed pounce leaves the Leaper stumbling (punish window). */
  recoverMiss: 1.05,
} as const;

/** Bulwark charge/slam (§8.1). */
export const BULWARK = {
  chargeTrigger: 8.5,
  chargeSpeed: 10.5,
  chargeDistance: 11,
  chargeMaxSeconds: 1.15,
  /** Turn rate while winding up (slow, committed-ish). */
  windupTurnRate: 1.5,
  recover: 0.8,
  /** Shots whose travel direction is within this angle of the creature's front are armoured. */
  frontHalfAngleDeg: 70,
} as const;

/** Nodekeeper elite attacks (§8.1). */
export const NODEKEEPER = {
  waveTelegraph: 1.1,
  fanTelegraph: 0.85,
  fanSpreadRad: 0.42,
  fanDamage: 9,
  waveDamage: 20,
  waveBand: 0.45,
  /** Player foot higher than this above the terrain when the front passes = jumped over it. */
  waveJumpClearance: 0.45,
  bandMin: 5,
  bandMax: 11,
  attackGap: 0.5,
} as const;

/** Hitbox bound to the model: sphere at a body-frame offset (x right, y up, z forward, metres). */
export interface HitboxDef {
  readonly offset: readonly [number, number, number];
  readonly radius: number;
  readonly weakspot?: boolean;
  /** Extra forward reach applied with the attack lunge pose (head/mouth hitboxes). */
  readonly lungeFollow?: number;
  /** Only hittable while the creature's weakspot is exposed (Bulwark seam after a stun, Nodekeeper core in recovery). */
  readonly exposedOnly?: boolean;
}

/**
 * Per-species AI + body tuning (spec §8.1–§8.2). Everything the state machine needs is data so a
 * new species is a config entry plus (optionally) a behaviour.
 */
export interface SpeciesAi {
  readonly behaviour: BehaviourId;
  /** Collision radius of the body (separation, props). */
  readonly radius: number;
  /** Body height (perception eye, LOS, capsule top). */
  readonly height: number;
  readonly eyeHeight: number;
  /** Tangential acceleration (m/s²) and turn rate (rad/s). */
  readonly accel: number;
  readonly turnRate: number;
  /** Perception: aggro radius with line of sight, and always within `senseRadius`. */
  readonly aggroRadius: number;
  readonly senseRadius: number;
  /** Seconds of the active strike / projectile release and of recovery. */
  readonly activeSeconds: number;
  readonly recoverSeconds: number;
  /** Melee: distance at which the telegraph may begin; forward lunge during the strike. */
  readonly engageDistance: number;
  readonly lungeSpeed: number;
  /** Speed fraction kept while telegraphing (Skitter keeps momentum; Sporeling stands). */
  readonly telegraphMoveFraction: number;
  /** Melee: radius of the holding ring when no windup token is free. */
  readonly ringRadius: number;
  /** Ranged: preferred band and retreat distance. */
  readonly preferredMin: number;
  readonly preferredMax: number;
  readonly retreatDistance: number;
  /** Stagger when accumulated damage within 1.2 s reaches this fraction of max HP. */
  readonly staggerFraction: number;
  readonly staggerSeconds: number;
  readonly deathSeconds: number;
  readonly emergeSeconds: number;
  readonly hitboxes: readonly HitboxDef[];
}

export const SPECIES_AI: Readonly<Partial<Record<EnemyId, SpeciesAi>>> = {
  skitter: {
    behaviour: 'melee', radius: 0.45, height: 0.65, eyeHeight: 0.42, accel: 26, turnRate: 7.5,
    aggroRadius: 22, senseRadius: 9, activeSeconds: 0.2, recoverSeconds: 0.38,
    engageDistance: 2.3, lungeSpeed: 6.5, telegraphMoveFraction: 0.35, ringRadius: 3.2,
    preferredMin: 0, preferredMax: 0, retreatDistance: 0,
    staggerFraction: 0.45, staggerSeconds: 0.32, deathSeconds: 0.85, emergeSeconds: 1.2,
    hitboxes: [
      { offset: [0, 0.4, 0.02], radius: 0.4 },
      { offset: [0, 0.38, 0.5], radius: 0.25, weakspot: true, lungeFollow: 1 },
      { offset: [0, 0.47, -0.52], radius: 0.33 },
    ],
  },
  sporeling: {
    behaviour: 'ranged', radius: 0.5, height: 1.9, eyeHeight: 1.45, accel: 14, turnRate: 4.2,
    aggroRadius: 24, senseRadius: 10, activeSeconds: 0.18, recoverSeconds: 0.55,
    engageDistance: 0, lungeSpeed: 0, telegraphMoveFraction: 0, ringRadius: 0,
    preferredMin: 7, preferredMax: 12.5, retreatDistance: 5.5,
    staggerFraction: 0.4, staggerSeconds: 0.38, deathSeconds: 0.95, emergeSeconds: 1.4,
    hitboxes: [
      { offset: [0, 0.62, 0], radius: 0.46 },
      { offset: [0, 1.15, 0.08], radius: 0.44 },
      { offset: [0, 1.48, 0.42], radius: 0.24 },
      { offset: [0, 1.78, -0.12], radius: 0.36, weakspot: true },
    ],
  },
  leaper: {
    behaviour: 'pounce', radius: 0.45, height: 0.95, eyeHeight: 0.72, accel: 24, turnRate: 6,
    aggroRadius: 24, senseRadius: 10, activeSeconds: 0.6, recoverSeconds: LEAPER.recoverHit,
    engageDistance: LEAPER.maxLeap, lungeSpeed: 0, telegraphMoveFraction: 0, ringRadius: 0,
    preferredMin: LEAPER.minLeap, preferredMax: LEAPER.maxLeap, retreatDistance: 2.2,
    staggerFraction: 0.4, staggerSeconds: 0.32, deathSeconds: 0.9, emergeSeconds: 1.2,
    hitboxes: [
      { offset: [0, 0.6, 0], radius: 0.42 },
      { offset: [0, 0.78, 0.48], radius: 0.26, weakspot: true },
      { offset: [0, 0.62, -0.46], radius: 0.32 },
    ],
  },
  bulwark: {
    behaviour: 'charge', radius: 0.85, height: 1.35, eyeHeight: 0.85, accel: 9, turnRate: 2.4,
    aggroRadius: 22, senseRadius: 9, activeSeconds: BULWARK.chargeMaxSeconds, recoverSeconds: BULWARK.recover,
    engageDistance: BULWARK.chargeTrigger, lungeSpeed: BULWARK.chargeSpeed, telegraphMoveFraction: 0, ringRadius: 0,
    preferredMin: 0, preferredMax: 0, retreatDistance: 0,
    staggerFraction: 0.55, staggerSeconds: 0.35, deathSeconds: 1.05, emergeSeconds: 1.5,
    hitboxes: [
      { offset: [0, 0.78, 0.38], radius: 0.74 },
      { offset: [0, 0.72, -0.55], radius: 0.62 },
      { offset: [0, 0.5, 1.02], radius: 0.32 },
      { offset: [0, 1.08, -0.18], radius: 0.42, weakspot: true, exposedOnly: true },
    ],
  },
  nodekeeper: {
    behaviour: 'elite', radius: 1.05, height: 3.2, eyeHeight: 2.4, accel: 7, turnRate: 1.9,
    aggroRadius: 28, senseRadius: 12, activeSeconds: 0.35, recoverSeconds: ENEMY_SPECIALS.nodekeeper.coreExposeSeconds,
    engageDistance: 0, lungeSpeed: 0, telegraphMoveFraction: 0, ringRadius: 0,
    preferredMin: NODEKEEPER.bandMin, preferredMax: NODEKEEPER.bandMax, retreatDistance: 0,
    staggerFraction: 0.3, staggerSeconds: 0.32, deathSeconds: 1.35, emergeSeconds: 1.8,
    hitboxes: [
      { offset: [0, 0.75, 0], radius: 0.95 },
      { offset: [0, 1.75, -0.05], radius: 0.8 },
      { offset: [0, 2.75, -0.05], radius: 0.85 },
      { offset: [0, 1.85, 0.62], radius: 0.42, weakspot: true, exposedOnly: true },
    ],
  },
};

/** Enemy body tuning for a species (throws for species not implemented yet — chunk 09). */
export function speciesAi(id: EnemyId): SpeciesAi {
  const s = SPECIES_AI[id];
  if (!s) throw new Error(`Species ${id} has no AI tuning yet`);
  return s;
}

/** Enemy projectile (Sporeling spore, §8.1): speed, lifetime, collision radius, pool cap (§14.6). */
export const PROJECTILES = {
  speed: 11,
  lifetime: 3,
  radius: 0.16,
  cap: 64,
} as const;

/** Basic ambient spawning used until chunk 09's spawn director (§8.5 initial ambient group). */
export const AMBIENT_SPAWN = {
  /** Delay after the first deposit depletion before the first (telegraphed) Skitter emerges. */
  firstDelaySeconds: 2.2,
  /** Second Skitter: after the first is killed or engaged, or after this timeout. */
  secondTimeoutSeconds: 14,
  secondAfterEngageSeconds: 3,
  secondAfterKillSeconds: 1.5,
  /** Simple capped trickle afterwards (seconds between attempts, divided by difficulty spawn rate). */
  trickleInterval: [13, 20] as const,
  /** Active cap for the trickle: base + 1 per `capPerThreat` accumulated depletion alarm, ≤ max. */
  capBase: 3,
  capPerThreat: 15,
  capMax: 6,
  /** Sporelings join once accumulated depletion alarm ≥ this (spec unlock "alarm 25"). */
  sporelingThreat: 25,
  maxSporelings: 2,
  sporelingChance: 0.45,
} as const;

/** Spawn anchor validation (§8.2): distance band, landing-zone exclusion, view avoidance. */
export const SPAWN_RULES = {
  minDistance: 8,
  maxDistance: 20,
  landingMargin: 2.5,
  reservedMargin: 1,
  maxSlopeDeg: 35,
  clearRadius: 0.8,
  enemySeparation: 2.5,
  viewHalfAngleDeg: 50,
} as const;

/** Low-HP reinforcement delay (§8.5): HP < 25 delays ambient reinforcements 6 s, once per 45 s. */
export const DIRECTOR_LOW_HP = { threshold: 25, delaySeconds: 6, cooldownSeconds: 45 } as const;
