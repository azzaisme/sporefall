/**
 * UpgradeService — the run's terminal purchases (spec §10.1), pure and authoritative.
 *
 *  - Ranks per upgrade, capped; cost = `UPGRADES[id].costs[rank]` (price rises per rank).
 *  - `purchase(id)` is atomic: it validates (maxed / owned / nothing to repair / dead), then spends
 *    through `CurrencyLedger.trySpend` (all-or-nothing, never negative) and only then applies the
 *    effect. A rejected purchase changes nothing, so rapid repeated clicks can never buy past the
 *    cap, double-apply an effect or drive the balance below zero.
 *  - Every derived stat is RECOMPUTED from base values + ranks (`apply()`), never by multiplying
 *    the current value again: weapon modifiers (damage / fire rate / magazine / reload), max HP and
 *    shield, walk + sprint speed, dash cooldown, mining DPS rank, magnet rank, refinery rank.
 *  - One-off grants happen only at purchase time: Armour Plating / Shield Capacitor also grant
 *    the HP / shield they add; Emergency Repair restores 40 HP and the full shield (repeatable,
 *    refused when both are full); weapon unlocks add the weapon and equip it immediately.
 *  - Expanded Magazine never conjures rounds: capacity rises, the next reload fills it.
 *  - High-Yield Refining only changes payouts computed after the purchase (deposits compute their
 *    payout at depletion time).
 * The menu reads `status()` / `effectLines()` for owned ranks, price, reason and before → after.
 */
import { ECONOMY, MINING, PLAYER } from '../config/player';
import { UPGRADES, type UpgradeId, type UpgradeTab } from '../config/upgrades';
import type { WeaponId } from '../config/weapons';
import type { CurrencyLedger } from '../economy/CurrencyLedger';
import type { PlayerVitals } from './PlayerVitals';
import { computeWeaponStats, type WeaponController, type WeaponModifiers } from './WeaponController';

/** Movement multipliers the PlayerController reads every tick. */
export interface MovementTarget {
  speedMultiplier: number;
  dashCooldownMultiplier: number;
}

/** Economy ranks the mining / pickup / deposit systems read live (Gameplay). */
export interface EconomyTarget {
  extractionCoilRank: number;
  magnetRank: number;
  refineryRank: number;
}

export interface UpgradeTargets {
  readonly ledger: CurrencyLedger;
  readonly weapons: WeaponController;
  readonly vitals: PlayerVitals;
  readonly movement: MovementTarget;
  readonly economy: EconomyTarget;
  /** Base max HP before upgrades (player default + difficulty bonus). */
  readonly baseMaxHealth: number;
  readonly baseMaxShield: number;
}

export type PurchaseFailure = 'unknown' | 'maxed' | 'owned' | 'unaffordable' | 'full' | 'dead';

export type PurchaseResult =
  | { readonly ok: true; readonly id: UpgradeId; readonly rank: number; readonly cost: number }
  | { readonly ok: false; readonly id: UpgradeId; readonly reason: PurchaseFailure };

export interface UpgradeStatus {
  readonly id: UpgradeId;
  readonly name: string;
  readonly tab: UpgradeTab;
  readonly kind: 'ranked' | 'repeatable' | 'unlock';
  /** Ranks owned (unlocks: 1 once owned; repeatable: times bought). */
  readonly rank: number;
  /** Max ranks (repeatable: Infinity). */
  readonly maxRank: number;
  /** Price of the next rank, or null when maxed / owned. */
  readonly cost: number | null;
  readonly affordable: boolean;
  /** Can be bought right now. */
  readonly available: boolean;
  /** Why not (null when available): short label for the disabled button. */
  readonly reason: PurchaseFailure | null;
  readonly reasonText: string | null;
}

export interface EffectLine {
  readonly label: string;
  readonly before: string;
  /** Value after buying the next rank (null when maxed / not applicable). */
  readonly after: string | null;
}

export interface PurchaseRecord {
  readonly id: UpgradeId;
  readonly rank: number;
  readonly cost: number;
}

const UNLOCK_WEAPON: Partial<Record<UpgradeId, WeaponId>> = { unlockScatterDrill: 'scatterDrill', unlockArcDriver: 'arcDriver' };

export const REASON_TEXT: Readonly<Record<PurchaseFailure, string>> = {
  unknown: 'UNAVAILABLE',
  maxed: 'MAX RANK',
  owned: 'OWNED',
  unaffordable: 'NEED MORE MYCELITE',
  full: 'HP AND SHIELD FULL',
  dead: 'SUIT OFFLINE',
};

const fmt = (v: number, digits = 0): string => (Math.abs(v - Math.round(v)) < 1e-9 && digits <= 1 ? String(Math.round(v)) : v.toFixed(digits));
const pct = (v: number): string => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`;

export class UpgradeService {
  private readonly ranks = new Map<UpgradeId, number>();
  /** Every successful purchase in order (results screen: upgrades purchased). */
  readonly history: PurchaseRecord[] = [];
  /** Rejected purchase attempts (tests / diagnostics). */
  rejected = 0;
  private readonly listeners = new Set<(r: PurchaseResult) => void>();

  constructor(private readonly t: UpgradeTargets) {
    t.weapons.modifiers = () => this.weaponModifiers();
    this.apply();
  }

  rank(id: UpgradeId): number {
    const u = UPGRADES[id];
    if (u.kind === 'unlock') return this.t.weapons.owns(UNLOCK_WEAPON[id]!) ? 1 : 0;
    return this.ranks.get(id) ?? 0;
  }

  maxRank(id: UpgradeId): number {
    const u = UPGRADES[id];
    return u.kind === 'repeatable' ? Infinity : u.kind === 'unlock' ? 1 : u.costs.length;
  }

  /** Price of the next rank, or null when none is left. */
  nextCost(id: UpgradeId): number | null {
    const u = UPGRADES[id];
    if (u.kind === 'repeatable') return u.costs[0] ?? null;
    const r = this.rank(id);
    return r < this.maxRank(id) ? (u.costs[r] ?? null) : null;
  }

  /** Weapon modifiers from ranks (shared by every owned weapon, §7.1). */
  weaponModifiers(): WeaponModifiers {
    return {
      damage: 1 + UPGRADES.weaponPower.perRank * this.rank('weaponPower'),
      fireRate: 1 + UPGRADES.cycleAccelerator.perRank * this.rank('cycleAccelerator'),
      magazine: 1 + UPGRADES.expandedMagazine.perRank * this.rank('expandedMagazine'),
      reload: Math.max(0.1, 1 - UPGRADES.quickLoader.perRank * this.rank('quickLoader')),
    };
  }

  /** Derived values for a given set of ranks (also used for the "after" preview). */
  private derive(rankOf: (id: UpgradeId) => number): { maxHealth: number; maxShield: number; speed: number; dash: number; coil: number; magnet: number; refinery: number } {
    return {
      maxHealth: this.t.baseMaxHealth + UPGRADES.armourPlating.perRank * rankOf('armourPlating'),
      maxShield: this.t.baseMaxShield + UPGRADES.shieldCapacitor.perRank * rankOf('shieldCapacitor'),
      speed: 1 + UPGRADES.sprintActuator.perRank * rankOf('sprintActuator'),
      dash: Math.max(0.1, 1 - UPGRADES.dashCapacitor.perRank * rankOf('dashCapacitor')),
      coil: rankOf('extractionCoil'),
      magnet: rankOf('magnetArray'),
      refinery: rankOf('highYieldRefining'),
    };
  }

  /** Recompute every derived stat from base + ranks (idempotent; never compounds). */
  apply(): void {
    const d = this.derive((id) => this.rank(id));
    const v = this.t.vitals;
    v.maxHealth = d.maxHealth;
    v.maxShield = d.maxShield;
    v.health = Math.min(v.health, v.maxHealth);
    v.shield = Math.min(v.shield, v.maxShield);
    this.t.movement.speedMultiplier = d.speed;
    this.t.movement.dashCooldownMultiplier = d.dash;
    this.t.economy.extractionCoilRank = d.coil;
    this.t.economy.magnetRank = d.magnet;
    this.t.economy.refineryRank = d.refinery;
  }

  status(id: UpgradeId): UpgradeStatus {
    const u = UPGRADES[id];
    const rank = this.rank(id);
    const maxRank = this.maxRank(id);
    const cost = this.nextCost(id);
    const reason = this.check(id);
    const affordable = cost !== null && this.t.ledger.canAfford(cost);
    return {
      id, name: u.name, tab: u.tab, kind: u.kind, rank, maxRank, cost, affordable,
      available: reason === null, reason, reasonText: reason ? REASON_TEXT[reason] : null,
    };
  }

  /** Why `id` cannot be bought right now (null = it can). */
  check(id: UpgradeId): PurchaseFailure | null {
    const u = UPGRADES[id];
    if (!u) return 'unknown';
    const v = this.t.vitals;
    if (v.dead) return 'dead';
    if (u.kind === 'unlock' && this.rank(id) >= 1) return 'owned';
    const cost = this.nextCost(id);
    if (cost === null) return 'maxed';
    if (id === 'emergencyRepair' && v.health >= v.maxHealth - 1e-6 && v.shield >= v.maxShield - 1e-6) return 'full';
    if (!this.t.ledger.canAfford(cost)) return 'unaffordable';
    return null;
  }

  /** Atomic purchase: validate → spend (all-or-nothing) → apply. */
  purchase(id: UpgradeId): PurchaseResult {
    const reason = UPGRADES[id] ? this.check(id) : 'unknown';
    if (reason !== null) return this.reject(id, reason);
    const cost = this.nextCost(id)!;
    if (!this.t.ledger.trySpend(cost, 'purchase')) return this.reject(id, 'unaffordable');
    const u = UPGRADES[id];
    const v = this.t.vitals;
    let rank: number;
    if (u.kind === 'unlock') {
      this.t.weapons.own(UNLOCK_WEAPON[id]!, true);
      rank = 1;
    } else {
      rank = (this.ranks.get(id) ?? 0) + 1;
      this.ranks.set(id, rank);
    }
    this.apply();
    if (id === 'armourPlating') v.health = Math.min(v.maxHealth, v.health + u.perRank);
    else if (id === 'shieldCapacitor') v.shield = Math.min(v.maxShield, v.shield + u.perRank);
    else if (id === 'emergencyRepair') {
      v.heal(u.perRank);
      v.shield = v.maxShield;
    }
    this.history.push({ id, rank, cost });
    const res: PurchaseResult = { ok: true, id, rank, cost };
    for (const l of [...this.listeners]) l(res);
    return res;
  }

  onPurchase(listener: (r: PurchaseResult) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  get purchases(): number {
    return this.history.length;
  }

  get spent(): number {
    let s = 0;
    for (const h of this.history) s += h.cost;
    return s;
  }

  private reject(id: UpgradeId, reason: PurchaseFailure): PurchaseResult {
    this.rejected++;
    const res: PurchaseResult = { ok: false, id, reason };
    for (const l of [...this.listeners]) l(res);
    return res;
  }

  /**
   * Before → after lines for the menu (current stats vs. with the next rank). Weapon lines use the
   * equipped weapon (or the unlockable weapon itself).
   */
  effectLines(id: UpgradeId): EffectLine[] {
    const cur = (x: UpgradeId) => this.rank(x);
    const canRank = this.nextCost(id) !== null && UPGRADES[id].kind === 'ranked';
    const next = (x: UpgradeId) => this.rank(x) + (x === id && canRank ? 1 : 0);
    const a = this.derive(cur);
    const b = this.derive(next);
    const w = this.t.weapons.equipped;
    const modsFor = (rankOf: (x: UpgradeId) => number): WeaponModifiers => ({
      damage: 1 + UPGRADES.weaponPower.perRank * rankOf('weaponPower'),
      fireRate: 1 + UPGRADES.cycleAccelerator.perRank * rankOf('cycleAccelerator'),
      magazine: 1 + UPGRADES.expandedMagazine.perRank * rankOf('expandedMagazine'),
      reload: Math.max(0.1, 1 - UPGRADES.quickLoader.perRank * rankOf('quickLoader')),
    });
    const sa = computeWeaponStats(w, modsFor(cur));
    const sb = computeWeaponStats(w, modsFor(next));
    const after = <T>(v: T): T | null => (canRank ? v : null);
    const v = this.t.vitals;
    const wName = sa.name.toUpperCase();
    switch (id) {
      case 'weaponPower': {
        const dmg = (s: typeof sa) => (s.pellets > 1 ? `${fmt(s.damage, 1)} × ${s.pellets}` : s.chainTargets > 0 ? `${fmt(s.damage, 1)} + ${fmt(s.chainDamage, 1)} arc` : fmt(s.damage, 1));
        return [
          { label: 'ALL WEAPONS', before: pct(sa.damage / computeWeaponStats(w).damage - 1), after: after(pct(sb.damage / computeWeaponStats(w).damage - 1)) },
          { label: `${wName} DAMAGE`, before: dmg(sa), after: after(dmg(sb)) },
        ];
      }
      case 'cycleAccelerator':
        return [{ label: `${wName} FIRE RATE`, before: `${sa.fireRate.toFixed(2)}/s`, after: after(`${sb.fireRate.toFixed(2)}/s`) }];
      case 'expandedMagazine':
        return [{ label: `${wName} MAGAZINE`, before: `${sa.magazine}`, after: after(`${sb.magazine}`) }, { label: 'NEW ROUNDS', before: 'ON NEXT RELOAD', after: null }];
      case 'quickLoader':
        return [{ label: `${wName} RELOAD`, before: `${sa.reloadSeconds.toFixed(2)} s`, after: after(`${sb.reloadSeconds.toFixed(2)} s`) }];
      case 'armourPlating':
        return [{ label: 'MAX HP', before: fmt(a.maxHealth), after: after(fmt(b.maxHealth)) }];
      case 'shieldCapacitor':
        return [{ label: 'MAX SHIELD', before: fmt(a.maxShield), after: after(fmt(b.maxShield)) }];
      case 'sprintActuator':
        return [{ label: 'WALK / SPRINT', before: `${(PLAYER.walkSpeed * a.speed).toFixed(1)} / ${(PLAYER.sprintSpeed * a.speed).toFixed(1)} m/s`, after: after(`${(PLAYER.walkSpeed * b.speed).toFixed(1)} / ${(PLAYER.sprintSpeed * b.speed).toFixed(1)} m/s`) }];
      case 'dashCapacitor':
        return [{ label: 'DASH COOLDOWN', before: `${(PLAYER.dashCooldown * a.dash).toFixed(1)} s`, after: after(`${(PLAYER.dashCooldown * b.dash).toFixed(1)} s`) }];
      case 'extractionCoil':
        return [{ label: 'MINING', before: `${fmt(MINING.damagePerSecond * (1 + UPGRADES.extractionCoil.perRank * a.coil))} DPS`, after: after(`${fmt(MINING.damagePerSecond * (1 + UPGRADES.extractionCoil.perRank * b.coil))} DPS`) }];
      case 'magnetArray':
        return [{ label: 'PICKUP RADIUS', before: `${fmt(ECONOMY.pickupMagnetRadius + ECONOMY.magnetPerRank * a.magnet, 1)} m`, after: after(`${fmt(ECONOMY.pickupMagnetRadius + ECONOMY.magnetPerRank * b.magnet, 1)} m`) }];
      case 'highYieldRefining':
        return [
          { label: 'CRYSTAL PAYOUT', before: pct(ECONOMY.refineryPerRank * a.refinery), after: after(pct(ECONOMY.refineryPerRank * b.refinery)) },
          { label: 'APPLIES TO', before: 'FUTURE DEPOSITS', after: null },
        ];
      case 'emergencyRepair': {
        const hp = Math.min(v.maxHealth, v.health + UPGRADES.emergencyRepair.perRank);
        return [
          { label: 'HP', before: `${Math.ceil(v.health - 1e-6)} / ${fmt(v.maxHealth)}`, after: `${Math.ceil(hp - 1e-6)} / ${fmt(v.maxHealth)}` },
          { label: 'SHIELD', before: `${Math.ceil(v.shield - 1e-6)} / ${fmt(v.maxShield)}`, after: `${fmt(v.maxShield)} / ${fmt(v.maxShield)}` },
        ];
      }
      case 'unlockScatterDrill':
      case 'unlockArcDriver': {
        const wid = UNLOCK_WEAPON[id]!;
        const s = computeWeaponStats(wid, modsFor(cur));
        const dmg = s.chainTargets > 0 ? `${fmt(s.damage, 1)} + ${fmt(s.chainDamage, 1)} × ${s.chainTargets} ARC` : s.pellets > 1 ? `${fmt(s.damage, 1)} × ${s.pellets} PELLETS` : fmt(s.damage, 1);
        return [
          { label: 'DAMAGE', before: dmg, after: null },
          { label: 'RATE · MAG · RELOAD', before: `${s.fireRate.toFixed(2)}/s · ${s.magazine} · ${s.reloadSeconds.toFixed(2)} s`, after: null },
          { label: 'RANGE', before: `${s.range} m`, after: null },
        ];
      }
      default:
        return [];
    }
  }
}
