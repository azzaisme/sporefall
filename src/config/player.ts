/** Player defaults (spec §4.2). Units: metres, seconds, degrees. */
export interface PlayerTuning {
  readonly maxHealth: number;
  readonly maxShield: number;
  readonly walkSpeed: number;
  readonly sprintSpeed: number;
  readonly groundAcceleration: number;
  readonly groundDeceleration: number;
  readonly airAcceleration: number;
  readonly surfaceGravity: number;
  readonly jumpSpeed: number;
  readonly dashSpeed: number;
  readonly dashDuration: number;
  readonly dashCooldown: number;
  readonly capsuleRadius: number;
  readonly capsuleHeight: number;
  readonly cameraHeight: number;
  readonly coyoteTime: number;
  readonly jumpBuffer: number;
  readonly maxSlopeDeg: number;
  readonly stepHeight: number;
  readonly shieldRegenPerSecond: number;
  readonly shieldRegenDelay: number;
  readonly defaultFovDeg: number;
  readonly minFovDeg: number;
  readonly maxFovDeg: number;
  readonly pitchClampDeg: number;
  /** Movement multiplier while mining and moving (§4.2). */
  readonly miningMoveMultiplier: number;
  /** Camera near clip (§4.3). */
  readonly nearClip: number;
  /** Camera far clip (§14.5). */
  readonly farClip: number;
  /** Max visible ground penetration / hover (§4.3). */
  readonly maxGroundError: number;
}

export const PLAYER: PlayerTuning = {
  maxHealth: 100,
  maxShield: 40,
  walkSpeed: 8.5,
  sprintSpeed: 12.5,
  groundAcceleration: 52,
  groundDeceleration: 44,
  airAcceleration: 16,
  surfaceGravity: 22,
  jumpSpeed: 8.5,
  dashSpeed: 19,
  dashDuration: 0.19,
  dashCooldown: 2.0,
  capsuleRadius: 0.42,
  capsuleHeight: 1.8,
  cameraHeight: 1.63,
  coyoteTime: 0.1,
  jumpBuffer: 0.12,
  maxSlopeDeg: 48,
  stepHeight: 0.35,
  shieldRegenPerSecond: 12,
  shieldRegenDelay: 5,
  defaultFovDeg: 65,
  minFovDeg: 50,
  maxFovDeg: 85,
  pitchClampDeg: 85,
  miningMoveMultiplier: 0.75,
  nearClip: 0.05,
  farClip: 1200,
  maxGroundError: 0.12,
};

/** Mining beam (spec §6.1). */
export const MINING = {
  range: 9,
  damagePerSecond: 40,
  tickHz: 10,
  enemyDamageFraction: 0.2,
  weaponVsDepositFraction: 0.25,
  depositHp: { standard: 40, rich: 72, rare: 110 },
} as const;

/** Economy (spec §3.4, §6.2, §8.2). */
export const ECONOMY = {
  depositReward: { standard: 12, rich: 24, rare: 42 },
  heartReward: 80,
  heartHeal: 25,
  pickupMagnetRadius: 4.5,
  pickupMagnetTimeMin: 0.18,
  pickupMagnetTimeMax: 0.4,
  pickupsPerReward: { min: 2, max: 5 },
  maxActivePickups: 120,
  healthPack: { heal: 20, everyNormalKills: 8, belowHp: 70 },
} as const;
