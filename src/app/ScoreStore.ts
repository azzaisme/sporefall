/**
 * Versioned local results (spec §10.3, §14.7). Key: `sporefall.scores.v1`.
 * Keeps a personal best per difficulty (any result) plus the best VICTORY per difficulty, and the
 * last five results newest first (each flagged victory / defeat). Debug/test runs are never saved.
 * Corrupt JSON, invalid records, unknown future versions and unavailable storage fall back safely;
 * a legacy unversioned list (`sporefall.scores`, v0: an array of records) migrates once into v1.
 */
import { DIFFICULTY_ORDER, isDifficultyId, type DifficultyId } from '../config/difficulty';
import { SCORING } from '../config/hostility';
import { isRecord, safeParse, type SafeStorage } from './storage';

export const SCORES_KEY = 'sporefall.scores.v1';
/** Pre-v1 key holding a bare array of records (migrated on first load, then removed). */
export const LEGACY_SCORES_KEY = 'sporefall.scores';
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
  /** Total kills (0 for records saved before it was tracked). */
  kills: number;
  /** ISO timestamp. */
  date: string;
}

export interface ScoreData {
  best: Record<DifficultyId, ScoreRecord | null>;
  /** Best victorious result per difficulty (victory and defeat are distinguished). */
  bestVictory: Record<DifficultyId, ScoreRecord | null>;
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
  const { score, victory, difficulty, seed, seedLabel, hearts, activeSeconds, date, kills } = raw;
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
    kills: typeof kills === 'number' && Number.isFinite(kills) && kills >= 0 ? Math.floor(kills) : 0,
    date: typeof date === 'string' && !Number.isNaN(Date.parse(date)) ? date : new Date(0).toISOString(),
  };
}

function emptyData(): ScoreData {
  return { best: { easy: null, normal: null, hard: null }, bestVictory: { easy: null, normal: null, hard: null }, history: [] };
}

/** Newest first (stable for equal / invalid dates). */
function byDateDesc(a: ScoreRecord, b: ScoreRecord): number {
  return Date.parse(b.date) - Date.parse(a.date);
}

function better(prev: ScoreRecord | null, rec: ScoreRecord): boolean {
  return !prev || rec.score > prev.score;
}

/** Validate a stored v1 object (or an unversioned object of the same shape). Unknown future versions → empty. */
export function sanitizeScores(raw: unknown): ScoreData {
  const data = emptyData();
  if (!isRecord(raw)) return data;
  if (typeof raw.version === 'number' && raw.version > SCORES_VERSION) return data;
  for (const key of ['best', 'bestVictory'] as const) {
    const src = raw[key];
    if (!isRecord(src)) continue;
    for (const d of DIFFICULTY_ORDER) {
      const rec = sanitizeRecord(src[d]);
      data[key][d] = rec && rec.difficulty === d && (key === 'best' || rec.victory) ? rec : null;
    }
  }
  if (Array.isArray(raw.history)) {
    data.history = raw.history.map(sanitizeRecord).filter((r): r is ScoreRecord => r !== null).sort(byDateDesc).slice(0, MAX_HISTORY);
  }
  // Older v1 data without `bestVictory`: derive it from what is known.
  for (const d of DIFFICULTY_ORDER) {
    const b = data.best[d];
    if (!data.bestVictory[d] && b?.victory) data.bestVictory[d] = b;
    for (const h of data.history) if (h.difficulty === d && h.victory && better(data.bestVictory[d], h)) data.bestVictory[d] = h;
  }
  return data;
}

/** Legacy (v0) migration: a bare array of records → v1 data (best per difficulty + newest five). */
export function migrateLegacyScores(raw: unknown): ScoreData | null {
  if (!Array.isArray(raw)) return null;
  const data = emptyData();
  const recs = raw.map(sanitizeRecord).filter((r): r is ScoreRecord => r !== null).sort(byDateDesc);
  for (const r of recs) {
    if (better(data.best[r.difficulty], r)) data.best[r.difficulty] = r;
    if (r.victory && better(data.bestVictory[r.difficulty], r)) data.bestVictory[r.difficulty] = r;
  }
  data.history = recs.slice(0, MAX_HISTORY);
  return data;
}

export class ScoreStore {
  private data: ScoreData;

  /** True when a legacy record list was migrated on load. */
  readonly migrated: boolean;

  constructor(private readonly storage: SafeStorage) {
    const current = storage.read(SCORES_KEY);
    const legacy = current === null ? migrateLegacyScores(safeParse(storage.read(LEGACY_SCORES_KEY))) : null;
    if (legacy) {
      this.data = legacy;
      this.migrated = true;
      if (this.persist()) storage.remove(LEGACY_SCORES_KEY);
    } else {
      this.data = sanitizeScores(safeParse(current));
      this.migrated = false;
    }
  }

  private persist(): boolean {
    return this.storage.write(SCORES_KEY, JSON.stringify({ version: SCORES_VERSION, ...this.data }));
  }

  get persistent(): boolean {
    return this.storage.available;
  }

  best(difficulty: DifficultyId): ScoreRecord | null {
    return this.data.best[difficulty];
  }

  bestVictory(difficulty: DifficultyId): ScoreRecord | null {
    return this.data.bestVictory[difficulty];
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
    const newBest = better(this.data.best[rec.difficulty], rec);
    if (newBest) this.data.best[rec.difficulty] = rec;
    if (rec.victory && better(this.data.bestVictory[rec.difficulty], rec)) this.data.bestVictory[rec.difficulty] = rec;
    const saved = this.persist();
    return { saved, newBest };
  }
}
