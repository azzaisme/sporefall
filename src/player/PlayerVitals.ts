/**
 * PlayerVitals — authoritative health and shield (spec §4.2, §7.2, U07 "shield before HP, death
 * once"). Pure: no rendering, no DOM. The HUD reads it; damage sources (enemies, hazards — chunks
 * 05/09) call `damage()`; heals (pickups, heart harvest) call `heal()`.
 *
 *  - Damage consumes shield first, then health. Non-finite / non-positive amounts are ignored.
 *  - Shield regenerates at `regenRate`/s once `regenDelay` seconds pass without damage. The delay
 *    comes from the difficulty (Surveyor 3 s, Contractor 5 s, Extinction 6 s) and can be changed
 *    at runtime through `setRegenDelay` (upgrade hook).
 *  - Values are clamped to [0, max]. Lethal damage sets health to 0 and fires the death event
 *    exactly once; a dead player takes no further damage, heals or regeneration.
 *  - No fall damage: nothing in the movement code calls `damage()`.
 */
import type { DifficultyTuning } from '../config/difficulty';
import { PLAYER } from '../config/player';

export interface VitalsOptions {
  maxHealth: number;
  maxShield: number;
  regenDelay: number;
  regenRate: number;
}

export interface DamageResult {
  /** Damage actually absorbed (shield + health). */
  applied: number;
  shieldDamage: number;
  healthDamage: number;
  /** True if this hit was lethal (only ever true once). */
  killed: boolean;
  /** True if the hit was ignored (dead already, invalid amount). */
  ignored: boolean;
}

export type DeathListener = (source: string | null) => void;

export class PlayerVitals {
  maxHealth: number;
  maxShield: number;
  health: number;
  shield: number;
  regenDelay: number;
  regenRate: number;
  /** Seconds since the last damage (Infinity before any). */
  sinceDamage = Number.POSITIVE_INFINITY;
  dead = false;
  /** Boarded the escape shuttle (spec §9.2): damage is no longer received. */
  immune = false;
  /** Running totals (results screen / tests). */
  damageTaken = 0;
  hits = 0;
  lastSource: string | null = null;
  private readonly deathListeners = new Set<DeathListener>();
  private deathFired = false;

  constructor(o: VitalsOptions) {
    this.maxHealth = o.maxHealth;
    this.maxShield = o.maxShield;
    this.health = o.maxHealth;
    this.shield = o.maxShield;
    this.regenDelay = o.regenDelay;
    this.regenRate = o.regenRate;
  }

  /** Vitals for a difficulty (§10.2): bonus initial HP raises max HP; shield delay override. */
  static forDifficulty(d: DifficultyTuning): PlayerVitals {
    return new PlayerVitals({
      maxHealth: PLAYER.maxHealth + d.bonusInitialHp,
      maxShield: PLAYER.maxShield,
      regenDelay: d.shieldRegenDelay ?? PLAYER.shieldRegenDelay,
      regenRate: PLAYER.shieldRegenPerSecond,
    });
  }

  /** Subscribe to the (single) death event; returns an unsubscribe function. */
  onDeath(listener: DeathListener): () => void {
    this.deathListeners.add(listener);
    return () => this.deathListeners.delete(listener);
  }

  /** Difficulty/upgrade hook: change the shield regeneration delay (seconds, ≥ 0). */
  setRegenDelay(seconds: number): void {
    if (Number.isFinite(seconds) && seconds >= 0) this.regenDelay = seconds;
  }

  get shieldRegenerating(): boolean {
    return !this.dead && this.shield < this.maxShield && this.sinceDamage >= this.regenDelay;
  }

  damage(amount: number, source: string | null = null): DamageResult {
    if (this.dead || this.immune || !Number.isFinite(amount) || amount <= 0) {
      return { applied: 0, shieldDamage: 0, healthDamage: 0, killed: false, ignored: true };
    }
    const shieldDamage = Math.min(this.shield, amount);
    this.shield -= shieldDamage;
    const healthDamage = Math.min(this.health, amount - shieldDamage);
    this.health -= healthDamage;
    this.sinceDamage = 0;
    this.hits++;
    this.damageTaken += shieldDamage + healthDamage;
    this.lastSource = source;
    let killed = false;
    if (this.health <= 1e-9) {
      this.health = 0;
      this.dead = true;
      if (!this.deathFired) {
        this.deathFired = true;
        killed = true;
        for (const l of [...this.deathListeners]) l(source);
      }
    }
    return { applied: shieldDamage + healthDamage, shieldDamage, healthDamage, killed, ignored: false };
  }

  /** Restore health (not shield); returns the amount actually healed. */
  heal(amount: number): number {
    if (this.dead || !Number.isFinite(amount) || amount <= 0) return 0;
    const h = Math.min(amount, this.maxHealth - this.health);
    this.health += h;
    return h;
  }

  /** Advance regeneration by one fixed step. */
  tick(dt: number): void {
    if (this.dead || !(dt > 0)) return;
    this.sinceDamage += dt;
    if (this.sinceDamage >= this.regenDelay && this.shield < this.maxShield) {
      this.shield = Math.min(this.maxShield, this.shield + this.regenRate * dt);
    }
  }
}
