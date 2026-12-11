/**
 * Per-planet persistent run state (spec §14.3 `PlanetRunState`, §5.3 persistence). Systems read
 * their initial state from here and write every authoritative change back immediately, so the
 * travel system can deactivate a planet and reactivate it later without duplicating rewards:
 * depleted deposits stay depleted (nodes are not replenished), damaged deposits keep their HP,
 * uncollected pickups persist with their denominations, killed wildlife stays dead and the live
 * wildlife is restored where it was (suspended, not simulated, while the player is elsewhere).
 */
import type { EnemySnapshot } from '../combat/Enemy';
import type { AmbientState } from '../combat/AmbientSpawner';
import type { PickupKind } from '../economy/PickupSystem';

export interface DepositRunState {
  hp: number;
  depleted: boolean;
}

export interface VeinRunState {
  hp: number;
  destroyed: boolean;
}

/** Heart encounter progress on a heart world (chunk 10 drives it; the map reads `harvested`). */
export interface HeartRunState {
  tendrilsDestroyed: [boolean, boolean];
  harvested: boolean;
  /** 'dormant' | 'shielded' | 'waves' | 'channel' | 'harvested' … (chunk 10 owns the values). */
  encounterStatus: string;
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
  /** Destructible vein nodes (chunk 09 fills these). */
  readonly veins: Record<string, VeinRunState>;
  /** Heart worlds only (null elsewhere). */
  heart: HeartRunState | null;
  /** Uncollected pickups saved when the planet was deactivated (restored on return). */
  pickups: PickupSnapshot[];
  /** Live wildlife suspended when the planet was deactivated (restored in place on return). */
  enemies: EnemySnapshot[];
  /** Ambient spawner beat progress (null until the planet was left once). */
  spawner: AmbientState | null;
  /** Number of deposits depleted on this planet (stats / director). */
  depletedCount: number;
}

export function createPlanetRunState(id: string, alarm = 0, role: string | null = null): PlanetRunState {
  return {
    id, alarm, visited: false, lastActiveTime: 0, deposits: {}, veins: {},
    heart: role === 'heart' ? { tendrilsDestroyed: [false, false], harvested: false, encounterStatus: 'dormant' } : null,
    pickups: [], enemies: [], spawner: null, depletedCount: 0,
  };
}

/**
 * Alarm decay applied to a world's stored alarm when the player returns, from the run time spent
 * elsewhere (spec §8.3 "decay on inactive worlds uses run-time since departure"). Chunk 09's alarm
 * system replaces `RunWorldStates.offworldAlarmDecay`; the default keeps the alarm unchanged.
 */
export type OffworldAlarmDecay = (alarm: number, offworldSeconds: number, state: PlanetRunState) => number;

/** All planet states of one run, created lazily (or up front with roles via `initBelt`). */
export class RunWorldStates {
  private readonly map = new Map<string, PlanetRunState>();
  offworldAlarmDecay: OffworldAlarmDecay = (alarm) => alarm;

  /** Create every world's state with its role (heart worlds get a heart record). */
  initBelt(worlds: readonly { readonly id: string; readonly role: string }[]): void {
    for (const w of worlds) if (!this.map.has(w.id)) this.map.set(w.id, createPlanetRunState(w.id, 0, w.role));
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
