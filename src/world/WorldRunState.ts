/**
 * Per-planet persistent run state (spec §14.3 `PlanetRunState`, §5.3 persistence). Systems read
 * their initial state from here and write every authoritative change back immediately, so the
 * travel system can deactivate a planet and reactivate it later without duplicating rewards:
 * depleted deposits stay depleted (nodes are not replenished), damaged deposits keep their HP,
 * uncollected pickups persist with their denominations, killed wildlife stays dead and the live
 * wildlife is restored where it was (suspended, not simulated, while the player is elsewhere).
 */
import type { EnemySnapshot } from '../combat/Enemy';
import type { DirectorState } from '../combat/SpawnDirector';
import { initialAlarm } from '../combat/Hostility';
import type { PickupKind } from '../economy/PickupSystem';
import { ENVIRONMENT } from '../config/enemies';

const HEART_TENDRIL_HP = ENVIRONMENT.heartTendril.hp;

export interface DepositRunState {
  hp: number;
  depleted: boolean;
}

export interface VeinRunState {
  hp: number;
  destroyed: boolean;
}

/** Heart encounter progress on a heart world (chunk 10 drives it; the map reads `harvested`). */
export type HeartStatus = 'shielded' | 'exposed' | 'waves' | 'channel' | 'harvested';

export interface HeartRunState {
  tendrilsDestroyed: [boolean, boolean];
  /** Tendril HP (no regeneration: partial damage persists across revisits). */
  tendrilHp: [number, number];
  harvested: boolean;
  /** Encounter progress (HeartSystem owns the values). */
  encounterStatus: HeartStatus;
  /** Encounter attempts started (aborts included). */
  attempts: number;
  /** Heart ordinal (0 = first harvested) once harvested, else null. */
  ordinal: number | null;
}

export interface PickupSnapshot {
  readonly kind: PickupKind;
  readonly amount: number;
  /** Planet-local position (relative to the planet centre). */
  readonly local: readonly [number, number, number];
}

export interface PlanetRunState {
  readonly id: string;
  alarm: number;
  visited: boolean;
  /** Run active time (s) when the player last left this world (offworld decay input). */
  lastActiveTime: number;
  readonly deposits: Record<string, DepositRunState>;
  /** Destructible vein nodes (destroyed ones stay destroyed). */
  readonly veins: Record<string, VeinRunState>;
  /** Spore pods (detonated ones stay gone). */
  readonly pods: Record<string, { destroyed: boolean }>;
  /** Heart worlds only (null elsewhere). */
  heart: HeartRunState | null;
  /** Uncollected pickups saved when the planet was deactivated (restored on return). */
  pickups: PickupSnapshot[];
  /** Live wildlife suspended when the planet was deactivated (restored in place on return). */
  enemies: EnemySnapshot[];
  /** Spawn director state (beat, budget, vein reductions, mercy timers); null until left once. */
  director: DirectorState | null;
  /** Local alarm timers (quiet / sustained-combat accumulators); null until left once. */
  alarmTimers: { quiet: number; combatTime: number } | null;
  /** Number of deposits depleted on this planet (stats / director). */
  depletedCount: number;
}

export function createPlanetRunState(id: string, alarm = 0, role: string | null = null): PlanetRunState {
  return {
    id, alarm, visited: false, lastActiveTime: 0, deposits: {}, veins: {}, pods: {},
    heart: role === 'heart' ? { tendrilsDestroyed: [false, false], tendrilHp: [HEART_TENDRIL_HP, HEART_TENDRIL_HP], harvested: false, encounterStatus: 'shielded', attempts: 0, ordinal: null } : null,
    pickups: [], enemies: [], director: null, alarmTimers: null, depletedCount: 0,
  };
}

/** All planet states of one run, created lazily (or up front with roles via `initBelt`). */
export class RunWorldStates {
  private readonly map = new Map<string, PlanetRunState>();
  /** Role per world id (initial alarm, director composition). */
  private readonly roles = new Map<string, string>();

  /** Create every world's state with its role: initial alarm by role (§8.3), heart record. */
  initBelt(worlds: readonly { readonly id: string; readonly role: string }[]): void {
    for (const w of worlds) {
      this.roles.set(w.id, w.role);
      if (!this.map.has(w.id)) this.map.set(w.id, createPlanetRunState(w.id, initialAlarm(w.role), w.role));
    }
  }

  role(id: string): string | null {
    return this.roles.get(id) ?? null;
  }

  get(id: string, initialAlarm = 0): PlanetRunState {
    let s = this.map.get(id);
    if (!s) {
      s = createPlanetRunState(id, initialAlarm);
      this.map.set(id, s);
    }
    return s;
  }

  has(id: string): boolean {
    return this.map.has(id);
  }

  get ids(): string[] {
    return [...this.map.keys()];
  }
}
