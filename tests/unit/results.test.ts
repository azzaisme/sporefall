/**
 * U14 stats/scoring: active clock rule, score formula, accuracy denominator, no debug scores,
 * retry resets the run (fresh systems share nothing with the previous run).
 */
import { describe, expect, it } from 'vitest';
import { canSimulate } from '../../src/app/GameApp';
import { GameLoop } from '../../src/app/GameLoop';
import { buildResults, formatAccuracy, formatClock, killLines, scoreRecord, type RunResultsInput } from '../../src/app/RunResults';
import { computeScore, ScoreStore } from '../../src/app/ScoreStore';
import { createSafeStorage, memoryStorage } from '../../src/app/storage';
import type { GamePhase, Overlay } from '../../src/app/PhaseMachine';
import { contractRig } from './contractHarness';

const input = (p: Partial<RunResultsInput> = {}): RunResultsInput => ({
  victory: false, seed: 42, seedLabel: '42', difficulty: 'normal', hearts: 0, activeSeconds: 0, visitedWorlds: ['Safehaven'], crystalsMined: 0,
  currencyEarned: 0, currencySpent: 0, killsBySpecies: {}, damageDealt: 0, damageReceived: 0, eligibleShots: 0, enemyHitShots: 0, purchases: [], cause: null, ...p,
});

describe('U14 stats and scoring', () => {
  it('the active clock only advances while simulating (no pause / menus / map / hidden / briefing / cinematic)', () => {
    const base = { session: true, beltReady: true, phase: 'playing' as GamePhase, overlay: 'none' as Overlay, captured: true, hidden: false };
    expect(canSimulate(base)).toBe(true);
    expect(canSimulate({ ...base, phase: 'extraction' })).toBe(true);
    for (const overlay of ['pause', 'upgrades', 'map', 'settings', 'howTo'] as Overlay[]) expect(canSimulate({ ...base, overlay })).toBe(false);
    for (const phase of ['briefing', 'escape', 'victory', 'defeat', 'title', 'loading'] as GamePhase[]) expect(canSimulate({ ...base, phase })).toBe(false);
    expect(canSimulate({ ...base, hidden: true })).toBe(false);
    expect(canSimulate({ ...base, captured: false })).toBe(false);
    expect(canSimulate({ ...base, beltReady: false })).toBe(false);
    // The run clock is the sum of fixed steps actually simulated (frames with sim=false add none).
    let clock = 0;
    const loop = new GameLoop((dt) => (clock += dt));
    for (let i = 0; i < 60; i++) loop.frame(1 / 60, true);
    for (let i = 0; i < 120; i++) loop.frame(1 / 60, false);
    for (let i = 0; i < 30; i++) loop.frame(1 / 60, true);
    expect(clock).toBeCloseTo(1.5, 5);
  });

  it('score formula: hearts×1000 + kills×10 + earned×2 + victory(2000 + max(0, 1200 − ⌊t⌋))', () => {
    const r = buildResults(input({ victory: true, hearts: 3, activeSeconds: 900.9, currencyEarned: 640, killsBySpecies: { skitter: 30, sporeling: 8, nodekeeper: 1 } }));
    expect(r.kills).toBe(39);
    expect(r.score).toBe(3000 + 390 + 1280 + 2000 + 300);
    expect(r.score).toBe(computeScore({ hearts: 3, kills: 39, totalCurrencyEarned: 640, victory: true, activeSeconds: 900.9 }));
    const slow = buildResults(input({ victory: true, hearts: 3, activeSeconds: 4000 }));
    expect(slow.score).toBe(3000 + 2000);
    const lost = buildResults(input({ victory: false, hearts: 2, activeSeconds: 10, currencyEarned: 5, killsBySpecies: { skitter: 1 } }));
    expect(lost.score).toBe(2000 + 10 + 10);
    expect(Number.isInteger(lost.score)).toBe(true);
    expect(buildResults(input({ hearts: -3, activeSeconds: Number.NaN, currencyEarned: -10 })).score).toBe(0);
    expect(killLines(r).map((k) => k.species)).toEqual(['skitter', 'sporeling', 'nodekeeper']);
    expect(formatClock(900.9)).toBe('15:00');
    expect(formatClock(3725)).toBe('1:02:05');
  });

  it('accuracy = shots with an enemy hit / eligible shots; a dash when there were none', () => {
    expect(buildResults(input()).accuracy.ratio).toBeNull();
    expect(formatAccuracy(buildResults(input()).accuracy)).toBe('—');
    const a = buildResults(input({ eligibleShots: 40, enemyHitShots: 10 })).accuracy;
    expect(a.ratio).toBe(0.25);
    expect(formatAccuracy(a)).toBe('25% (10/40)');
  });

  it('debug / test runs never save scores; real runs do (victory and defeat distinguished)', () => {
    const mem = memoryStorage();
    const store = new ScoreStore(createSafeStorage(() => mem));
    const win = buildResults(input({ victory: true, hearts: 3, activeSeconds: 600 }));
    expect(store.submit(scoreRecord(win), { debug: true }).saved).toBe(false);
    expect(store.history()).toHaveLength(0);
    expect(store.submit(scoreRecord(win), { debug: false })).toEqual({ saved: true, newBest: true });
    const loss = buildResults(input({ victory: false, hearts: 1, killsBySpecies: { skitter: 2 } }));
    store.submit(scoreRecord(loss), { debug: false });
    expect(store.history().map((h) => h.victory)).toEqual([false, true]);
    expect(store.bestVictory('normal')?.score).toBe(win.score);
    expect(store.best('normal')?.victory).toBe(true);
  });

  it('a same-seed retry starts from a clean run (no state shared with the previous run)', () => {
    const a = contractRig(7, { invulnerable: true });
    const hid = a.belt.worlds.find((w) => w.role === 'heart')!.id;
    // Run A makes progress: currency, a cut tendril, tier.
    a.gameplay.ledger.credit(100, 'test');
    const rec = a.contract.hearts.hearts.get(hid)!;
    rec.state.tendrilsDestroyed[0] = true;
    a.gameplay.heartHarvested(hid);
    a.step(10);
    const b = contractRig(7, { invulnerable: true });
    expect(b.gameplay.ledger.balance).toBe(0);
    expect(b.gameplay.ledger.earned).toBe(0);
    expect(b.gameplay.globalTier).toBe(0);
    expect(b.contract.hearts.hearts.get(hid)!.state.tendrilsDestroyed).toEqual([false, false]);
    expect(b.contract.extraction.status).toBe('dormant');
    expect(b.time).toBe(0);
    expect(b.vitals.health).toBeLessThanOrEqual(1e9);
    for (const h of b.contract.hearts.hearts.values()) expect(h.planet.heartShapes!.core).toBeGreaterThanOrEqual(0);
  });
});
