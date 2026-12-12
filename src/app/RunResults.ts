/**
 * RunResults — the end-of-contract summary (spec §10.3), built once from the run's authoritative
 * state when the run reaches VICTORY or DEFEAT. Pure: the results screen and the ScoreStore record
 * both read this object.
 *
 * Score (integer, nonnegative): hearts × 1000 + kills × 10 + totalCurrencyEarned × 2
 *   + (victory ? 2000 + max(0, 1200 − floor(activeSeconds)) : 0).
 * Accuracy = hitscan shots with ≥ 1 enemy hit / eligible shots (null → a dash when no shots).
 * Active time = run simulation time (excludes pause, upgrades, map, hidden tab, briefing and the
 * escape cinematic; includes flight).
 */
import { DIFFICULTIES, type DifficultyId } from '../config/difficulty';
import { ENEMIES, type EnemyId } from '../config/enemies';
import { UPGRADES, type UpgradeId } from '../config/upgrades';
import { computeScore, type ScoreRecord } from './ScoreStore';

export interface RunResults {
  readonly victory: boolean;
  readonly seed: number;
  readonly seedLabel: string;
  readonly difficulty: DifficultyId;
  readonly difficultyName: string;
  readonly hearts: number;
  readonly activeSeconds: number;
  readonly worldsVisited: number;
  readonly worldNames: readonly string[];
  readonly crystalsMined: number;
  readonly currencyEarned: number;
  readonly currencySpent: number;
  readonly kills: number;
  readonly killsBySpecies: Readonly<Partial<Record<EnemyId, number>>>;
  readonly damageDealt: number;
  readonly damageReceived: number;
  readonly accuracy: { readonly hits: number; readonly shots: number; readonly ratio: number | null };
  readonly upgrades: readonly { readonly id: UpgradeId; readonly name: string; readonly rank: number; readonly cost: number }[];
  readonly score: number;
  /** Defeat cause (killer / hazard name) or null. */
  readonly cause: string | null;
}

export interface RunResultsInput {
  readonly victory: boolean;
  readonly seed: number;
  readonly seedLabel: string;
  readonly difficulty: DifficultyId;
  readonly hearts: number;
  readonly activeSeconds: number;
  readonly visitedWorlds: readonly string[];
  readonly crystalsMined: number;
  readonly currencyEarned: number;
  readonly currencySpent: number;
  readonly killsBySpecies: Readonly<Partial<Record<EnemyId, number>>>;
  readonly damageDealt: number;
  readonly damageReceived: number;
  readonly eligibleShots: number;
  readonly enemyHitShots: number;
  readonly purchases: readonly { readonly id: UpgradeId; readonly rank: number; readonly cost: number }[];
  readonly cause: string | null;
}

export function buildResults(i: RunResultsInput): RunResults {
  let kills = 0;
  for (const k of Object.keys(i.killsBySpecies) as EnemyId[]) kills += i.killsBySpecies[k] ?? 0;
  const hearts = Math.max(0, Math.min(3, Math.floor(i.hearts)));
  const active = Number.isFinite(i.activeSeconds) && i.activeSeconds > 0 ? i.activeSeconds : 0;
  const score = computeScore({ hearts, kills, totalCurrencyEarned: i.currencyEarned, victory: i.victory, activeSeconds: active });
  return {
    victory: i.victory,
    seed: i.seed >>> 0,
    seedLabel: i.seedLabel,
    difficulty: i.difficulty,
    difficultyName: DIFFICULTIES[i.difficulty].name,
    hearts,
    activeSeconds: active,
    worldsVisited: i.visitedWorlds.length,
    worldNames: i.visitedWorlds.slice(),
    crystalsMined: Math.max(0, Math.floor(i.crystalsMined)),
    currencyEarned: Math.max(0, Math.floor(i.currencyEarned)),
    currencySpent: Math.max(0, Math.floor(i.currencySpent)),
    kills,
    killsBySpecies: { ...i.killsBySpecies },
    damageDealt: Math.max(0, Math.round(i.damageDealt)),
    damageReceived: Math.max(0, Math.round(i.damageReceived)),
    accuracy: { hits: i.enemyHitShots, shots: i.eligibleShots, ratio: i.eligibleShots > 0 ? i.enemyHitShots / i.eligibleShots : null },
    upgrades: i.purchases.map((p) => ({ id: p.id, name: UPGRADES[p.id].name, rank: p.rank, cost: p.cost })),
    score,
    cause: i.victory ? null : i.cause,
  };
}

/** `mm:ss` (or `h:mm:ss`) for the results screen. */
export function formatClock(seconds: number): string {
  const t = Math.max(0, Math.floor(seconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Accuracy text: a dash when there were no eligible shots (§10.3). */
export function formatAccuracy(a: RunResults['accuracy']): string {
  return a.ratio === null ? '—' : `${Math.round(a.ratio * 100)}% (${a.hits}/${a.shots})`;
}

/** Kills by species in roster order (only species killed). */
export function killLines(r: RunResults): { species: EnemyId; name: string; count: number }[] {
  const order: EnemyId[] = ['skitter', 'sporeling', 'leaper', 'bulwark', 'nodekeeper'];
  return order.filter((s) => (r.killsBySpecies[s] ?? 0) > 0).map((s) => ({ species: s, name: ENEMIES[s].name, count: r.killsBySpecies[s] ?? 0 }));
}

/** The ScoreStore record for a result. */
export function scoreRecord(r: RunResults, date: Date = new Date()): ScoreRecord {
  return { score: r.score, victory: r.victory, difficulty: r.difficulty, seed: r.seed, seedLabel: r.seedLabel, hearts: r.hearts, activeSeconds: r.activeSeconds, kills: r.kills, date: date.toISOString() };
}
