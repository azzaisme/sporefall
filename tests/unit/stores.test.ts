import { describe, expect, it } from 'vitest';
import { createSafeStorage, memoryStorage, type StorageLike } from '../../src/app/storage';
import { DEFAULT_SETTINGS, SETTINGS_KEY, SettingsStore, sanitizeSettings } from '../../src/app/SettingsStore';
import { LEGACY_SCORES_KEY, MAX_HISTORY, SCORES_KEY, ScoreStore, computeScore, type ScoreRecord } from '../../src/app/ScoreStore';
import { TUTORIAL_KEY, TutorialStore } from '../../src/app/TutorialStore';

const throwingStorage = (): StorageLike => ({
  getItem: () => { throw new Error('SecurityError'); },
  setItem: () => { throw new Error('SecurityError'); },
  removeItem: () => { throw new Error('SecurityError'); },
});

function rec(p: Partial<ScoreRecord> = {}): ScoreRecord {
  return { score: 100, victory: false, difficulty: 'normal', seed: 1, seedLabel: '1', hearts: 0, activeSeconds: 60, kills: 0, date: '2026-12-11T00:00:00.000Z', ...p };
}

describe('SafeStorage (U15 unavailable storage)', () => {
  it('reports unavailable when access throws, and never throws itself', () => {
    const s = createSafeStorage(() => { throw new Error('denied'); });
    expect(s.available).toBe(false);
    expect(s.read('x')).toBeNull();
    expect(s.write('x', '1')).toBe(false);
    expect(() => s.remove('x')).not.toThrow();
  });

  it('reports unavailable when the probe write throws (quota/private mode)', () => {
    const s = createSafeStorage(throwingStorage);
    expect(s.available).toBe(false);
  });

  it('works when null', () => {
    expect(createSafeStorage(() => null).available).toBe(false);
  });
});

describe('SettingsStore (U15)', () => {
  it('uses defaults for missing or corrupt JSON', () => {
    for (const raw of [undefined, '{not json', 'null', '42', '[]', '"str"']) {
      const mem = memoryStorage(raw === undefined ? {} : { [SETTINGS_KEY]: raw });
      const store = new SettingsStore(createSafeStorage(() => mem));
      expect(store.values).toEqual(DEFAULT_SETTINGS);
    }
  });

  it('clamps out-of-range numbers and rejects wrong types', () => {
    const v = sanitizeSettings({ values: { sensitivity: 99, fov: 10, masterVolume: -5, renderScale: 'big', invertY: 'yes', quality: 'insane', sprintMode: 'toggle', lastDifficulty: 'nightmare' } });
    expect(v.sensitivity).toBe(3);
    expect(v.fov).toBe(50);
    expect(v.masterVolume).toBe(0);
    expect(v.renderScale).toBe(DEFAULT_SETTINGS.renderScale);
    expect(v.invertY).toBe(false);
    expect(v.quality).toBe('medium');
    expect(v.sprintMode).toBe('toggle');
    expect(v.lastDifficulty).toBe('normal');
    expect(sanitizeSettings({ values: { fov: Number.NaN } }).fov).toBe(65);
    expect(sanitizeSettings({ values: { fov: Infinity } }).fov).toBe(65);
  });

  it('accepts an unversioned flat object (migration from a raw record)', () => {
    expect(sanitizeSettings({ fov: 80, invertY: true }).fov).toBe(80);
    expect(sanitizeSettings({ fov: 80, invertY: true }).invertY).toBe(true);
  });

  it('persists validated updates under the versioned key and notifies', () => {
    const mem = memoryStorage();
    const store = new SettingsStore(createSafeStorage(() => mem));
    const changes: string[][] = [];
    store.onChange((_s, changed) => changes.push([...changed]));
    expect(store.update({ fov: 200, invertY: true })).toEqual(['fov', 'invertY']);
    expect(store.values.fov).toBe(85);
    const saved = JSON.parse(mem.data.get(SETTINGS_KEY) ?? '{}') as { version: number; values: { fov: number } };
    expect(saved.version).toBe(1);
    expect(saved.values.fov).toBe(85);
    expect(store.update({ fov: 85 })).toEqual([]); // no-op
    expect(changes).toEqual([['fov', 'invertY']]);
    const reloaded = new SettingsStore(createSafeStorage(() => mem));
    expect(reloaded.values.fov).toBe(85);
    expect(reloaded.values.invertY).toBe(true);
  });

  it('resetDefaults restores defaults but keeps the difficulty preference', () => {
    const mem = memoryStorage();
    const store = new SettingsStore(createSafeStorage(() => mem));
    store.update({ fov: 80, sensitivity: 2, lastDifficulty: 'hard' });
    store.resetDefaults();
    expect(store.values).toEqual({ ...DEFAULT_SETTINGS, lastDifficulty: 'hard' });
  });

  it('keeps working in memory when storage is unavailable', () => {
    const store = new SettingsStore(createSafeStorage(throwingStorage));
    expect(store.persistent).toBe(false);
    store.update({ fov: 70 });
    expect(store.values.fov).toBe(70);
  });
});

describe('ScoreStore (U14/U15)', () => {
  it('computes the spec score formula', () => {
    expect(computeScore({ hearts: 3, kills: 50, totalCurrencyEarned: 700, victory: true, activeSeconds: 900 })).toBe(3000 + 500 + 1400 + 2000 + 300);
    expect(computeScore({ hearts: 3, kills: 0, totalCurrencyEarned: 0, victory: true, activeSeconds: 5000 })).toBe(5000);
    expect(computeScore({ hearts: 1, kills: 2, totalCurrencyEarned: 10, victory: false, activeSeconds: 10 })).toBe(1000 + 20 + 20);
    expect(computeScore({ hearts: -1, kills: Number.NaN, totalCurrencyEarned: -5, victory: false, activeSeconds: 0 })).toBe(0);
    expect(computeScore({ hearts: 0, kills: 0, totalCurrencyEarned: 0, victory: true, activeSeconds: 1199.9 })).toBe(2001);
  });

  it('keeps best per difficulty and last five results, newest first', () => {
    const mem = memoryStorage();
    const store = new ScoreStore(createSafeStorage(() => mem));
    for (let i = 1; i <= 7; i++) store.submit(rec({ score: i * 10, date: `2026-12-0${i}T00:00:00.000Z` }), { debug: false });
    store.submit(rec({ score: 999, difficulty: 'hard' }), { debug: false });
    expect(store.history()).toHaveLength(MAX_HISTORY);
    expect(store.history()[0]?.score).toBe(999);
    expect(store.history()[1]?.score).toBe(70);
    expect(store.best('normal')?.score).toBe(70);
    expect(store.best('hard')?.score).toBe(999);
    expect(store.best('easy')).toBeNull();
    const lower = store.submit(rec({ score: 5 }), { debug: false });
    expect(lower.newBest).toBe(false);
    expect(store.best('normal')?.score).toBe(70);
    const reloaded = new ScoreStore(createSafeStorage(() => mem));
    expect(reloaded.best('hard')?.score).toBe(999);
    expect(reloaded.history()).toHaveLength(MAX_HISTORY);
  });

  it('never saves debug/test runs', () => {
    const mem = memoryStorage();
    const store = new ScoreStore(createSafeStorage(() => mem));
    expect(store.submit(rec({ score: 5000 }), { debug: true })).toEqual({ saved: false, newBest: false });
    expect(store.best('normal')).toBeNull();
    expect(mem.data.has(SCORES_KEY)).toBe(false);
  });

  it('drops corrupt or invalid records and survives corrupt JSON', () => {
    const bad = memoryStorage({ [SCORES_KEY]: '{{{' });
    expect(new ScoreStore(createSafeStorage(() => bad)).history()).toEqual([]);
    const mixed = memoryStorage({
      [SCORES_KEY]: JSON.stringify({
        version: 1,
        best: { normal: rec({ score: 50 }), hard: rec({ score: 60, difficulty: 'easy' }), easy: { score: 'x' } },
        history: [rec({ score: 10 }), { score: -1 }, null, rec({ seed: 2 ** 40 }), rec({ difficulty: 'nope' as 'easy' }), rec({ score: 20, hearts: 9 })],
      }),
    });
    const s = new ScoreStore(createSafeStorage(() => mixed));
    expect(s.best('normal')?.score).toBe(50);
    expect(s.best('hard')).toBeNull(); // difficulty mismatch
    expect(s.best('easy')).toBeNull();
    expect(s.history().map((r) => r.score)).toEqual([10, 20]);
    expect(s.history()[1]?.hearts).toBe(3);
  });

  it('tolerates unavailable storage', () => {
    const s = new ScoreStore(createSafeStorage(throwingStorage));
    expect(s.submit(rec(), { debug: false })).toEqual({ saved: false, newBest: true });
    expect(s.best('normal')?.score).toBe(100);
  });
});

describe('ScoreStore chunk 10 (U15): migration, sorting, versions', () => {
  it('migrates a legacy unversioned list once, best per difficulty + newest five, then removes it', () => {
    const legacy = [
      rec({ score: 10, date: '2026-12-01T00:00:00.000Z' }), rec({ score: 70, victory: true, date: '2026-12-03T00:00:00.000Z' }),
      rec({ score: 40, date: '2026-12-02T00:00:00.000Z' }), rec({ score: 'bad' as unknown as number }), rec({ score: 5, difficulty: 'hard', date: '2026-12-06T00:00:00.000Z' }),
      rec({ score: 1, date: '2026-12-05T00:00:00.000Z' }), rec({ score: 2, date: '2026-12-04T00:00:00.000Z' }), rec({ score: 3, date: '2026-12-07T00:00:00.000Z' }),
    ];
    const mem = memoryStorage({ [LEGACY_SCORES_KEY]: JSON.stringify(legacy) });
    const s = new ScoreStore(createSafeStorage(() => mem));
    expect(s.migrated).toBe(true);
    expect(s.best('normal')?.score).toBe(70);
    expect(s.bestVictory('normal')?.score).toBe(70);
    expect(s.best('hard')?.score).toBe(5);
    expect(s.history().map((h) => h.score)).toEqual([3, 5, 1, 2, 70]);
    expect(mem.data.has(LEGACY_SCORES_KEY)).toBe(false);
    expect(JSON.parse(mem.data.get(SCORES_KEY)!).version).toBe(1);
    expect(new ScoreStore(createSafeStorage(() => mem)).migrated).toBe(false);
  });

  it('sorts history newest first on load, keeps max five, ignores unknown future versions', () => {
    const mem = memoryStorage({ [SCORES_KEY]: JSON.stringify({ version: 1, best: {}, history: [1, 2, 3, 4, 5, 6].map((i) => rec({ score: i, date: `2026-12-0${i}T00:00:00.000Z` })) }) });
    const s = new ScoreStore(createSafeStorage(() => mem));
    expect(s.history().map((h) => h.score)).toEqual([6, 5, 4, 3, 2]);
    // bestVictory derived for older v1 data from known victories only.
    expect(s.bestVictory('normal')).toBeNull();
    const future = memoryStorage({ [SCORES_KEY]: JSON.stringify({ version: 9, best: { normal: rec({ score: 99 }) }, history: [rec()] }) });
    const f = new ScoreStore(createSafeStorage(() => future));
    expect(f.best('normal')).toBeNull();
    expect(f.history()).toEqual([]);
  });

  it('out-of-range record fields are clamped or rejected', () => {
    const mem = memoryStorage({ [SCORES_KEY]: JSON.stringify({ version: 1, history: [rec({ hearts: 7, kills: -4, activeSeconds: -1 }), rec({ score: Number.POSITIVE_INFINITY as unknown as number })] }) });
    const s = new ScoreStore(createSafeStorage(() => mem));
    expect(s.history()).toHaveLength(1);
    expect(s.history()[0]!.hearts).toBe(3);
    expect(s.history()[0]!.kills).toBe(0);
    expect(s.history()[0]!.activeSeconds).toBe(0);
  });
});

describe('TutorialStore (U15)', () => {
  it('tracks seen hints, validates ids, survives corrupt JSON and resets', () => {
    const mem = memoryStorage({ [TUTORIAL_KEY]: 'garbage' });
    const t = new TutorialStore(createSafeStorage(() => mem));
    expect(t.firstRunComplete).toBe(false);
    t.markSeen('mine.first');
    t.markSeen('mine.first');
    t.markSeen('<script>');
    t.markFirstRunComplete();
    const again = new TutorialStore(createSafeStorage(() => mem));
    expect(again.hasSeen('mine.first')).toBe(true);
    expect(again.hasSeen('<script>')).toBe(false);
    expect(again.firstRunComplete).toBe(true);
    again.reset();
    const reset = new TutorialStore(createSafeStorage(() => mem));
    expect(reset.firstRunComplete).toBe(false);
    expect(reset.hasSeen('mine.first')).toBe(false);
  });
});
