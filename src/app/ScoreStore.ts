/**
 * Versioned local results (spec §10.3, §14.7). Key: `sporefall.scores.v1`.
 * Keeps a personal best per difficulty and the last five results. Debug/test runs are never saved.
 */
import { DIFFICULTY_ORDER, isDifficultyId, type DifficultyId } from '../config/difficulty';
import { SCORING } from '../config/hostility';
import { isRecord, safeParse, type SafeStorage } from './storage';

export const SCORES_KEY = 'sporefall.scores.v1';
export const SCORES_VERSION = 1;
export const MAX_HISTORY = 5;
const MAX_LABEL = 32;

export interface ScoreRecord {
  score: number;
  victory: boolean;
  difficulty: DifficultyId;
  seed: number;
  seedLabel: string;
  hearts: number;
  activeSeconds: number;
  /** ISO timestamp. */
  date: string;
}

export interface ScoreData {
  best: Record<DifficultyId, ScoreRecord | null>;
  history: ScoreRecord[];
}

export interface ScoreInputs {
  hearts: number;
  kills: number;
  totalCurrencyEarned: number;
  victory: boolean;
  activeSeconds: number;
}

/** Score formula (§10.3): integer, nonnegative. */
export function computeScore(i: ScoreInputs): number {
  const nonNeg = (n: number) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  const base = nonNeg(i.hearts) * SCORING.perHeart + nonNeg(i.kills) * SCORING.perKill + nonNeg(i.totalCurrencyEarned) * SCORING.perCurrency;
  const bonus = i.victory ? SCORING.victoryBonus + Math.max(0, SCORING.timeBonusSeconds - nonNeg(i.activeSeconds)) : 0;
  return base + bonus;
}

function sanitizeRecord(raw: unknown): ScoreRecord | null {
  if (!isRecord(raw)) return null;
  const { score, victory, difficulty, seed, seedLabel, hearts, activeSeconds, date } = raw;
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0) return null;
  if (typeof victory !== 'boolean' || !isDifficultyId(difficulty)) return null;
  if (typeof seed !== 'number' || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) return null;
  return {
    score: Math.floor(score),
    victory,
    difficulty,
    seed,
    seedLabel: typeof seedLabel === 'string' ? seedLabel.slice(0, MAX_LABEL) : String(seed),
    hearts: typeof hearts === 'number' && Number.isFinite(hearts) ? Math.min(3, Math.max(0, Math.floor(hearts))) : 0,
    activeSeconds: typeof activeSeconds === 'number' && Number.isFinite(activeSeconds) && activeSeconds >= 0 ? activeSeconds : 0,
    date: typeof date === 'string' && !Number.isNaN(Date.parse(date)) ? date : new Date(0).toISOString(),
  };
}

function emptyData(): ScoreData {
  return { best: { easy: null, normal: null, hard: null }, history: [] };
}

export function sanitizeScores(raw: unknown): ScoreData {
  const data = emptyData();
  if (!isRecord(raw)) return data;
  if (isRecord(raw.best)) {
    for (const d of DIFFICULTY_ORDER) {
      const rec = sanitizeRecord(raw.best[d]);
      data.best[d] = rec && rec.difficulty === d ? rec : null;
    }
  }
  if (Array.isArray(raw.history)) {
    data.history = raw.history.map(sanitizeRecord).filter((r): r is ScoreRecord => r !== null).slice(0, MAX_HISTORY);
  }
  return data;
}

export class ScoreStore {
  private data: ScoreData;

  constructor(private readonly storage: SafeStorage) {
    this.data = sanitizeScores(safeParse(storage.read(SCORES_KEY)));
  }

  get persistent(): boolean {
    return this.storage.available;
  }

  best(difficulty: DifficultyId): ScoreRecord | null {
    return this.data.best[difficulty];
  }

  history(): readonly ScoreRecord[] {
    return this.data.history;
  }

  /**
   * Record a finished run. `debug` runs (test builds, debug scenarios) are rejected.
   * Returns whether the record became the new personal best for its difficulty.
   */
  submit(record: ScoreRecord, options: { debug: boolean }): { saved: boolean; newBest: boolean } {
    if (options.debug) return { saved: false, newBest: false };
    const rec = sanitizeRecord(record);
    if (!rec) return { saved: false, newBest: false };
    this.data.history = [rec, ...this.data.history].slice(0, MAX_HISTORY);
    const prev = this.data.best[rec.difficulty];
    const newBest = !prev || rec.score > prev.score;
    if (newBest) this.data.best[rec.difficulty] = rec;
    const saved = this.storage.write(SCORES_KEY, JSON.stringify({ version: SCORES_VERSION, ...this.data }));
    return { saved, newBest };
  }
}
