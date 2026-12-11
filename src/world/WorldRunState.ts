/**
 * Per-planet persistent run state (spec §14.3 `PlanetRunState`). Systems read their initial state
 * from here and write every authoritative change back immediately, so chunk 07's world manager can
 * deactivate a planet and reactivate it later without duplicating rewards: depleted deposits stay
 * depleted, damaged deposits keep their HP, uncollected pickups persist with their denominations.
 */
import type { PickupKind } from '../economy/PickupSystem';

export interface DepositRunState {
  hp: number;
  depleted: boolean;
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
  lastActiveTime: number;
  readonly deposits: Record<string, DepositRunState>;
  /** Uncollected pickups saved when the planet was deactivated (restored on return). */
  pickups: PickupSnapshot[];
  /** Number of deposits depleted on this planet (stats / director). */
  depletedCount: number;
}

export function createPlanetRunState(id: string, alarm = 0): PlanetRunState {
  return { id, alarm, visited: false, lastActiveTime: 0, deposits: {}, pickups: [], depletedCount: 0 };
}

/** All planet states of one run, created lazily. */
export class RunWorldStates {
  private readonly map = new Map<string, PlanetRunState>();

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
