/**
 * M5 gate — headless full-contract simulation: a scripted bot plays whole contracts through REAL
 * inputs (walks onto pads and launches real transfer flights, shoots tendrils and wave creatures
 * with the real weapon, presses / holds E) on several seeds and heart orders: three hearts →
 * beacon → holdout → shuttle → boarding, with no softlock. Plus a defeat path in the middle of an
 * encounter (death wins; nothing progresses afterwards).
 */
import { describe, expect, it } from 'vitest';
import type { WorldId } from '../../src/config/world';
import { contractRig, cutTendrils, extract, harvestHeart, standAtHeart, travelTo } from './contractHarness';
import { tap } from './travelHarness';

function playContract(seed: number, orderIndex: number, difficulty: 'easy' | 'normal' | 'hard' = 'normal'): { seconds: number; order: WorldId[] } {
  const rig = contractRig(seed, { invulnerable: true, difficulty });
  const hearts = rig.belt.worlds.filter((w) => w.role === 'heart').map((w) => w.id);
  const perms = (a: WorldId[]): WorldId[][] => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
  const order = perms(hearts)[orderIndex % 6]!;
  for (const [i, h] of order.entries()) {
    harvestHeart(rig, h);
    expect(rig.contract.hearts.hearts.get(h)!.state.ordinal).toBe(i);
    expect(rig.gameplay.globalTier).toBe(i + 1);
  }
  expect(rig.contract.extraction.status).toBe('ready');
  expect(extract(rig)).toBe(true);
  expect(rig.phases).toEqual(['extraction', 'escape']);
  // Bounded state at the end (no unbounded growth).
  expect(rig.gameplay.enemies.aliveCount).toBeLessThanOrEqual(24);
  expect(rig.gameplay.director.pendingEncounterSpawns).toBeLessThanOrEqual(24);
  return { seconds: rig.time, order };
}

describe('M5 headless full contract (real inputs, real flights)', () => {
  it('seed 7: all six heart orders complete (Normal) without softlocks', () => {
    for (let k = 0; k < 6; k++) {
      const r = playContract(7, k);
      expect(r.seconds).toBeLessThan(60 * 30);
    }
  }, 300_000);

  it('more seeds and difficulties complete (Easy / Hard, two orders each)', () => {
    for (const [seed, d] of [[11, 'easy'], [23, 'hard'], [97, 'normal']] as const) {
      for (const k of [1, 4]) playContract(seed, k, d);
    }
  }, 300_000);

  it('defeat path: dying mid-encounter ends progress (no harvest, no boarding, no softlock in the systems)', () => {
    const rig = contractRig(7, { difficulty: 'normal' });
    const h = rig.belt.worlds.find((w) => w.role === 'heart')!.id;
    rig.vitals.maxHealth = 1e9;
    rig.vitals.health = 1e9;
    expect(travelTo(rig, h)).toBe(true);
    expect(cutTendrils(rig)).toBe(true);
    standAtHeart(rig);
    tap(rig, 'KeyE');
    expect(rig.contract.hearts.encounter).not.toBeNull();
    // Normal vitals from here on; stand still at the heart and do not fight back.
    rig.vitals.maxHealth = 100;
    rig.vitals.health = 30;
    rig.vitals.shield = 0;
    let guard = 0;
    while (!rig.vitals.dead && guard++ < 60 * 120) rig.step(1);
    expect(rig.vitals.dead).toBe(true);
    // Keep simulating (the death beat): no harvest, nothing crashes, state stays consistent.
    rig.input.keyDown('KeyE');
    rig.step(240);
    rig.input.keyUp('KeyE');
    const rec = rig.contract.hearts.hearts.get(h)!;
    expect(rec.state.harvested).toBe(false);
    expect(rig.contract.hearts.harvestedCount).toBe(0);
    expect(rig.phases).toEqual([]);
    expect(rig.contract.extraction.status).toBe('dormant');
  }, 120_000);
});
