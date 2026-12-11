/**
 * Chunk 09 M4 gate — headless soak (see soakHarness.ts): 10 simulated minutes per global tier on
 * Normal, tiers 0–1.
 */
import { describe, expect, it } from 'vitest';
import { DIRECTOR } from '../../src/config/hostility';
import { soak } from './soakHarness';

describe('director soak: 10 min per tier on Normal (M4 gate)', () => {
  for (const tier of [0, 1]) {
    it(`tier ${tier}: bounded population, no stuck enemies > 8 s, no unbounded growth`, () => {
      const r = soak(tier, 10);
      expect(r.peakAlive).toBeLessThanOrEqual(DIRECTOR.hardCap);
      expect(r.peakCapViolation).toBeLessThanOrEqual(0);
      expect(r.maxStuck).toBeLessThan(8);
      expect(r.peakProj).toBeLessThanOrEqual(64);
      expect(r.peakPools).toBeLessThanOrEqual(6);
      expect(r.peakWaves).toBeLessThanOrEqual(4);
      expect(r.peakFeedback).toBeLessThanOrEqual(512);
      expect(r.g.enemies.events.length).toBeLessThanOrEqual(512);
      expect(r.g.director.budget).toBeLessThanOrEqual(DIRECTOR.budgetMax);
      expect(r.shapesOk).toBe(true);
      expect(r.g.enemies.stats.spawned).toBeGreaterThan(20);
      expect(r.g.killRewards).toBe(r.g.enemies.stats.killed);
      if (tier >= 1) expect(r.species.has('leaper')).toBe(true);
      if (tier >= 2) expect(r.species.has('bulwark')).toBe(true);
      if (tier < 2) expect(r.species.has('bulwark')).toBe(false);
      if (tier < 3) expect(r.species.has('nodekeeper')).toBe(false);
      if (tier === 3) expect(r.species.has('nodekeeper')).toBe(true);
    }, 300_000);
  }
});
