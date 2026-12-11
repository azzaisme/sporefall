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

  // ---- controller implementation constants (chunk 03) ----
  /** Radians of look per pixel of mouse movement at sensitivity 1. */
  readonly lookRadiansPerPixel: number;
  /**
   * Extra degrees beyond maxSlopeDeg the controller still treats as ground, so every path the
   * navigation graph / placement validate at 48° is reliably climbable (no borderline sticking).
   */
  readonly slopeToleranceDeg: number;
  /** Clearance kept between the capsule and walkable ground after a snap (m). */
  readonly groundSkin: number;
  /** Max turn rate of an airborne dash toward the move input ("limited flight correction"), rad/s. */
  readonly dashAirSteerRate: number;
  /** After a shot while sprinting, sprint is suppressed (walk speed) for this long (s). */
  readonly sprintShotLockout: number;
  /** Recovery triggers above this height over the terrain shell (m) or this far below the surface. */
  readonly recoveryMaxAltitude: number;
  readonly recoveryMaxDepth: number;
  /** Step-up camera smoothing: rate at which the eye catches up a step (m/s). */
  readonly stepSmoothRate: number;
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
  lookRadiansPerPixel: 0.0022,
  slopeToleranceDeg: 2,
  groundSkin: 0.02,
  dashAirSteerRate: 2.2,
  sprintShotLockout: 0.2,
  recoveryMaxAltitude: 60,
  recoveryMaxDepth: 1.0,
  stepSmoothRate: 3.5,
};

/** Presentation tuning for the first-person camera and viewmodel (spec §4.3, §12.4). */
export const CAMERA_FX = {
  /** Head bob amplitude at walk speed (m), vertical / lateral. */
  bobVertical: 0.028,
  bobLateral: 0.016,
  /** Stride length (m) per full bob cycle (two steps). */
  strideLength: 3.2,
  /** Landing dip: metres of dip per m/s of impact speed, and its cap. */
  landingDipPerSpeed: 0.012,
  landingDipMax: 0.14,
  /** Shake: max angular amplitude (radians) at intensity 1. */
  shakeMaxAngle: 0.02,
  /** Viewmodel camera FOV (independent of the world FOV so the weapon never distorts). */
  viewmodelFovDeg: 56,
} as const;

/** Mining beam (spec §6.1). */
export const MINING = {
  range: 9,
  damagePerSecond: 40,
  tickHz: 10,
  enemyDamageFraction: 0.2,
  weaponVsDepositFraction: 0.25,
  depositHp: { standard: 40, rich: 72, rare: 110 },
  /** Damage stages as fractions of max HP dealt: first hit = fissures, ≥ 50 % = deeper cracks. */
  crackStage2Fraction: 0.5,
  /** Beam attack / release (s) for the visual + audio envelope. */
  beamAttackSeconds: 0.08,
  beamReleaseSeconds: 0.14,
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
  /** Orb count range per deposit tier (inclusive); always 2–5 overall (§6.2). */
  orbsPerTier: { standard: [2, 3], rich: [3, 4], rare: [4, 5] },
  /** Pickups only magnetise after this age (lets the outward burst read first). */
  pickupMinAgeBeforeMagnet: 0.35,
  /** Hover height of resting pickups above the surface (m) and their bob amplitude. */
  pickupFloatHeight: 0.38,
  pickupBobAmplitude: 0.06,
  /** Outward burst: tangential speed range and radial (up) speed range (m/s). */
  pickupBurstTangent: [1.6, 3.2],
  pickupBurstUp: [2.6, 4.2],
  /** Gravity applied to scattering pickups (m/s²) and ground friction (1/s). */
  pickupGravity: 14,
  pickupFriction: 5,
  /** Merge radius used when the pickup cap is reached (m). */
  pickupMergeRadius: 8,
  /** Height on the player that magnetised pickups fly to (m above the foot). */
  pickupTargetHeight: 1.0,
  /** Floating `+N M` feedback aggregation window (s). */
  rewardAggregateSeconds: 0.7,
  /** High-Yield Refining: +15 % per rank on future crystal payouts (rounded). */
  refineryPerRank: 0.15,
  /** Magnet Array: +2 m per rank. */
  magnetPerRank: 2,
} as const;
