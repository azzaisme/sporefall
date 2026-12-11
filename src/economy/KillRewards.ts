/**
 * Kill rewards (spec §3.4, §8.2): every enemy death pays its Mycelite reward ONCE as pickups, and
 * health packs follow the rule "one after each elite, and one after every 8 normal kills while
 * HP < 70 (counter resets after the drop), 20 HP each, never duplicated".
 *
 * `HealthPackRule` is pure. Interpretation of "every 8 normal kills while HP < 70": normal kills
 * always advance the counter; once it reaches 8, the next normal kill that happens while HP < 70
 * drops a pack and resets the counter (so a full-health streak does not waste the pack).
 */
import { ECONOMY } from '../config/player';

export class HealthPackRule {
  normalKills = 0;
  drops = 0;
  private readonly seen = new Set<string>();

  constructor(
    readonly everyNormalKills: number = ECONOMY.healthPack.everyNormalKills,
    readonly belowHp: number = ECONOMY.healthPack.belowHp,
  ) {}

  /** Register a kill (once per enemy id); returns true when a health pack should drop. */
  onKill(enemyId: string, elite: boolean, playerHp: number): boolean {
    if (this.seen.has(enemyId)) return false;
    this.seen.add(enemyId);
    if (elite) {
      this.drops++;
      return true;
    }
    this.normalKills++;
    if (this.normalKills >= this.everyNormalKills && playerHp < this.belowHp) {
      this.normalKills = 0;
      this.drops++;
      return true;
    }
    return false;
  }
}

/** Orb count for a kill reward (2–3 orbs; elites 4–5), always summing exactly (PickupSystem). */
export function killOrbCount(reward: number, elite: boolean): number {
  if (elite) return 5;
  return reward >= 8 ? 3 : 2;
}
