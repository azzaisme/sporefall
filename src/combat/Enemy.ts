/**
 * Enemy simulation record (spec §8.1–§8.2). Plain mutable data owned by `EnemySystem`; the AI
 * (`EnemyAI`) and behaviours mutate it inside fixed ticks; render code (`EnemyView`) only reads it.
 *
 * Frame convention: `foot` is the world position of the creature's ground contact point, `up` the
 * radial up there, `forward` the unit TANGENT facing (always ⟂ up). Body-frame offsets in config are
 * (x right, y up, z forward).
 */
import type { EnemyId, EnemyTuning, SpeciesAi } from '../config/enemies';
import { v3, type V3 } from '../math/vec3';
import type { HitTarget } from './DamageSystem';

export type EnemyState =
  | 'spawn' | 'idle' | 'patrol' | 'investigate' | 'chase' | 'strafe'
  | 'telegraph' | 'attack' | 'recover' | 'stagger' | 'death';

/** States in which the creature is part of an attack sequence (turns are committed). */
export const ATTACK_STATES: ReadonlySet<EnemyState> = new Set(['telegraph', 'attack', 'recover']);

export interface Enemy {
  readonly id: string;
  /** Monotonic spawn index (stable ordering, staggering). */
  readonly serial: number;
  readonly species: EnemyId;
  readonly tuning: EnemyTuning;
  readonly ai: SpeciesAi;
  readonly target: HitTarget;
  /** Multipliers frozen at spawn (difficulty × global tier, §8.4 "only newly spawned"). */
  readonly damageScale: number;
  readonly speedScale: number;
  /** Ambient intro creature (first Skitter): telegraphed with a marker + distant cue. */
  intro: boolean;

  state: EnemyState;
  stateTime: number;
  /** Simulation time in this system when the enemy was created. */
  readonly bornAt: number;

  readonly foot: V3;
  readonly up: V3;
  readonly forward: V3;
  /** Tangent velocity (m/s). */
  readonly vel: V3;
  /** Previous tick pose (render interpolation). */
  readonly prevFoot: V3;
  readonly prevForward: V3;
  readonly prevUp: V3;
  /** Last position known to be valid (finite, on the surface, not inside solids). */
  readonly lastValid: V3;
  /** Distance walked (gait phase for presentation). */
  gait: number;
  /** Signed yaw rate (rad/s) of the last tick (presentation: turning-in-place steps). */
  yawRate: number;

  // perception
  aggro: boolean;
  readonly lastKnown: V3;
  hasLastKnown: boolean;
  los: boolean;
  losTimer: number;
  /** Chord distance to the player (m) and geodesic distance along the surface (m). */
  distance: number;
  geoDistance: number;
  /** Seconds since the player was last seen. */
  sinceSeen: number;

  // attack
  cooldown: number;
  readonly attackDir: V3;
  attackResolved: boolean;
  hasToken: boolean;
  /** Assigned melee slot angle (radians in the player's heading frame), NaN = none. */
  slotAngle: number;
  /** 0..1 telegraph progress (presentation), 0 when not telegraphing. */
  telegraph: number;
  /** Seconds since the strike became active (presentation lunge / bite pose); -1 = none. */
  strikeTime: number;
  /** Durations of the current attack sequence (behaviours may change them; defaults from tuning). */
  telegraphDuration: number;
  activeDuration: number;
  recoverDuration: number;
  /** Height above the ground of the body (Leaper pounce arc); hitboxes and the view follow it. */
  lift: number;
  airborne: boolean;
  /** Leaper: committed launch / landing points (world) and flight timing. */
  readonly launch: V3;
  readonly land: V3;
  airTime: number;
  airDuration: number;
  apex: number;
  /** Last pounce missed (presentation stumble / tests). */
  missed: boolean;
  /** Seconds the weakspot stays exposed (Bulwark stun after an obstacle impact, Nodekeeper core). */
  exposed: number;
  /** Bulwark: metres charged this attack; true if the charge ended on an obstacle. */
  chargeTravel: number;
  /** Nodekeeper: current attack (-1 none, 0 wave, 1 fan, 2 root/summon), rotation counter, enrage. */
  attackKind: number;
  rotation: number;
  enraged: boolean;

  // navigation
  navTimer: number;
  /** Current nav route (node indices) and the node being steered to. */
  readonly path: number[];
  pathIndex: number;
  readonly waypoint: V3;
  useNav: boolean;
  readonly goal: V3;
  readonly home: V3;
  patrolTimer: number;
  stuckTime: number;
  readonly progressRef: V3;
  progressTimer: number;
  sidestep: number;
  /** Desired speed this tick (m/s) — stuck detection only counts when trying to move. */
  wantSpeed: number;

  // damage reaction
  staggerAccum: number;
  staggerWindow: number;
  staggerImmune: number;
  /** Simulation time of the last damage taken (hit flash / flinch), -Infinity before any. */
  lastHitAt: number;
  readonly lastHitDir: V3;
  /** Simulation time of death (dissolve progress), NaN while alive. */
  diedAt: number;
  /** Hitbox shape handles in registry order (matching `ai.hitboxes`). */
  readonly hitboxes: number[];
  /** Per-enemy deterministic random stream state. */
  rngState: number;
  /** Counters (tests / diagnostics). */
  attacks: number;
  hitsLanded: number;
  relocations: number;
}

export function createEnemyRecord(o: {
  id: string; serial: number; species: EnemyId; tuning: EnemyTuning; ai: SpeciesAi; target: HitTarget;
  damageScale: number; speedScale: number; bornAt: number; seed: number;
}): Enemy {
  return {
    id: o.id, serial: o.serial, species: o.species, tuning: o.tuning, ai: o.ai, target: o.target,
    damageScale: o.damageScale, speedScale: o.speedScale, intro: false,
    state: 'spawn', stateTime: 0, bornAt: o.bornAt,
    foot: v3(), up: v3(0, 1, 0), forward: v3(0, 0, 1), vel: v3(),
    prevFoot: v3(), prevForward: v3(0, 0, 1), prevUp: v3(0, 1, 0), lastValid: v3(),
    gait: 0, yawRate: 0,
    aggro: false, lastKnown: v3(), hasLastKnown: false, los: false, losTimer: 0, distance: Infinity, geoDistance: Infinity, sinceSeen: Infinity,
    cooldown: 0, attackDir: v3(0, 0, 1), attackResolved: false, hasToken: false, slotAngle: Number.NaN, telegraph: 0, strikeTime: -1,
    telegraphDuration: o.tuning.attack.telegraphSeconds, activeDuration: o.ai.activeSeconds, recoverDuration: o.ai.recoverSeconds,
    lift: 0, airborne: false, launch: v3(), land: v3(), airTime: 0, airDuration: 0, apex: 0, missed: false,
    exposed: 0, chargeTravel: 0, attackKind: -1, rotation: 0, enraged: false,
    navTimer: 0, path: [], pathIndex: 0, waypoint: v3(), useNav: false, goal: v3(), home: v3(), patrolTimer: 0,
    stuckTime: 0, progressRef: v3(), progressTimer: 0, sidestep: 0, wantSpeed: 0,
    staggerAccum: 0, staggerWindow: 0, staggerImmune: 0, lastHitAt: Number.NEGATIVE_INFINITY, lastHitDir: v3(), diedAt: Number.NaN,
    hitboxes: [], rngState: o.seed >>> 0 || 1,
    attacks: 0, hitsLanded: 0, relocations: 0,
  };
}

/** Per-enemy deterministic uniform in [0, 1) (xorshift32; no Math.random in simulation). */
export function enemyRandom(e: Enemy): number {
  let x = e.rngState;
  x ^= x << 13;
  x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5;
  x >>>= 0;
  e.rngState = x || 1;
  return (x >>> 0) / 4294967296;
}

/** Is the creature alive and interactive (not spawning, not dying)? */
export function isActive(e: Enemy): boolean {
  return e.state !== 'spawn' && e.state !== 'death';
}

/** Persisted state of one live enemy (chunk 07 suspends off-world enemies with this). */
export interface EnemySnapshot {
  readonly species: EnemyId;
  /** Planet-local foot position (relative to the planet centre). */
  readonly local: readonly [number, number, number];
  readonly forward: readonly [number, number, number];
  readonly hp: number;
  readonly maxHp: number;
  readonly damageScale: number;
  readonly speedScale: number;
  readonly cooldown: number;
  /** Nodekeeper enrage / attack rotation survive a revisit (optional for older snapshots). */
  readonly enraged?: boolean;
  readonly rotation?: number;
}
