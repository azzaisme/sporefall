/**
 * CurrencyLedger — the single authoritative Mycelite balance of a run (spec §3.4, §6.2, §10.1).
 *  - Integer amounts only; credits of non-finite / non-positive amounts are ignored.
 *  - The balance can never become negative: `trySpend` is atomic (all-or-nothing) and returns
 *    false without side effects when the balance is insufficient.
 *  - Every change notifies listeners once (HUD, stats, tutorial) with the reason.
 */
export type CurrencyReason = 'deposit' | 'kill' | 'vein' | 'heart' | 'pickup' | 'merge' | 'transfer' | 'purchase' | 'test';

export interface CurrencyChange {
  readonly delta: number;
  readonly balance: number;
  readonly reason: CurrencyReason;
}

export type CurrencyListener = (change: CurrencyChange) => void;

export class CurrencyLedger {
  private value = 0;
  /** Lifetime totals (stats / tests). */
  earned = 0;
  spent = 0;
  private readonly listeners = new Set<CurrencyListener>();

  get balance(): number {
    return this.value;
  }

  /** Add `amount` (rounded to an integer). Returns the amount actually credited. */
  credit(amount: number, reason: CurrencyReason): number {
    if (!Number.isFinite(amount)) return 0;
    const a = Math.round(amount);
    if (a <= 0) return 0;
    this.value += a;
    this.earned += a;
    this.notify({ delta: a, balance: this.value, reason });
    return a;
  }

  canAfford(cost: number): boolean {
    return Number.isFinite(cost) && cost >= 0 && Math.round(cost) <= this.value;
  }

  /**
   * Atomic spend: succeeds only if the full (integer, non-negative) cost is affordable. Callers
   * must apply the purchased effect only when this returns true (chunk 08 terminal).
   */
  trySpend(cost: number, reason: CurrencyReason = 'purchase'): boolean {
    if (!Number.isFinite(cost) || cost < 0) return false;
    const c = Math.round(cost);
    if (c > this.value) return false;
    if (c === 0) return true;
    this.value -= c;
    this.spent += c;
    this.notify({ delta: -c, balance: this.value, reason });
    return true;
  }

  onChange(listener: CurrencyListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(change: CurrencyChange): void {
    for (const l of [...this.listeners]) l(change);
  }
}
