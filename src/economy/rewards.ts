/** Pure reward maths (spec §3.4, §6.2, §10.1): crystal payouts and orb denominations. */
import { ECONOMY } from '../config/player';
import type { DepositTier } from '../art/ProceduralModels';
import type { Rng } from '../math/seededRandom';

/** Crystal payout for a deposit depleted NOW with the given refinery rank (rounded to nearest). */
export function depositPayout(tier: DepositTier, refineryRank: number): number {
  const rank = Math.max(0, Math.floor(Number.isFinite(refineryRank) ? refineryRank : 0));
  return Math.round(ECONOMY.depositReward[tier] * (1 + ECONOMY.refineryPerRank * rank));
}

/**
 * Split `total` into `count` positive integer denominations that sum EXACTLY to `total`
 * (largest-remainder over random weights so orbs differ slightly). `count` is clamped to
 * [1, total]; total ≤ 0 yields an empty list.
 */
export function splitReward(total: number, count: number, rng: Rng): number[] {
  const t = Math.floor(total);
  if (!(t > 0)) return [];
  const n = Math.max(1, Math.min(Math.floor(count), t));
  if (n === 1) return [t];
  // Every orb gets at least 1; the rest is distributed by weight.
  const spare = t - n;
  const weights: number[] = [];
  let wsum = 0;
  for (let i = 0; i < n; i++) {
    const w = 0.75 + rng.next() * 0.5;
    weights.push(w);
    wsum += w;
  }
  const parts = weights.map((w) => (spare * w) / wsum);
  const out = parts.map((p) => 1 + Math.floor(p));
  let left = t - out.reduce((a, b) => a + b, 0);
  // Largest remainders first (stable by index for determinism).
  const order = parts.map((p, i) => ({ i, r: p - Math.floor(p) })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % n) {
    out[order[k]!.i]! += 1;
    left--;
  }
  return out;
}

/** Orb count for a deposit tier (2–5 overall). */
export function orbCount(tier: DepositTier, rng: Rng): number {
  const [lo, hi] = ECONOMY.orbsPerTier[tier];
  return rng.int(lo, hi);
}
