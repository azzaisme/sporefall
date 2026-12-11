import { describe, expect, it } from 'vitest';
import {
  DIFFICULTIES, DIFFICULTY_ORDER, ENEMIES, GLOBAL_TIERS, HEART_WAVES, PLAYER, UPGRADES, WEAPONS, WEAPON_ORDER,
  WORLD_TEMPLATES, FALLBACK_EDGES, CONTENT_BUDGETS, ALARM, DIRECTOR, TIMING, EXTRACTION,
} from '../../src/config';

describe('config tables match the spec', () => {
  it('player defaults (§4.2)', () => {
    expect(PLAYER.maxHealth).toBe(100);
    expect(PLAYER.maxShield).toBe(40);
    expect(PLAYER.walkSpeed).toBe(8.5);
    expect(PLAYER.sprintSpeed).toBe(12.5);
    expect(PLAYER.surfaceGravity).toBe(22);
    expect(PLAYER.dashCooldown).toBe(2);
    expect(PLAYER.defaultFovDeg).toBeGreaterThanOrEqual(PLAYER.minFovDeg);
    expect(PLAYER.defaultFovDeg).toBeLessThanOrEqual(PLAYER.maxFovDeg);
    expect(TIMING.fixedStep).toBeCloseTo(1 / 60, 12);
  });

  it('weapons (§7.1)', () => {
    expect(WEAPON_ORDER).toHaveLength(3);
    expect(WEAPONS.rivetCarbine.damage).toBe(14);
    expect(WEAPONS.scatterDrill.pellets).toBe(8);
    expect(WEAPONS.arcDriver.chain?.maxTargets).toBe(2);
    for (const id of WEAPON_ORDER) {
      const w = WEAPONS[id];
      expect(w.id).toBe(id);
      expect(w.fireRate).toBeGreaterThan(0);
      expect(w.magazine).toBeGreaterThan(0);
    }
  });

  it('enemies (§8.1) and spawn costs (§8.5)', () => {
    expect(Object.keys(ENEMIES)).toHaveLength(5);
    expect(ENEMIES.skitter.hp).toBe(42);
    expect(ENEMIES.nodekeeper.hp).toBe(450);
    expect([ENEMIES.skitter.spawnCost, ENEMIES.sporeling.spawnCost, ENEMIES.leaper.spawnCost, ENEMIES.bulwark.spawnCost, ENEMIES.nodekeeper.spawnCost]).toEqual([1, 2, 3, 4, 8]);
  });

  it('upgrades (§10.1)', () => {
    expect(Object.keys(UPGRADES)).toHaveLength(14);
    expect(UPGRADES.weaponPower.costs).toEqual([45, 80, 125]);
    for (const u of Object.values(UPGRADES)) {
      expect(u.costs.length).toBeGreaterThan(0);
      for (const c of u.costs) expect(c).toBeGreaterThan(0);
      if (u.kind === 'ranked') for (let i = 1; i < u.costs.length; i++) expect(u.costs[i]).toBeGreaterThan(u.costs[i - 1] ?? 0);
    }
  });

  it('difficulty (§10.2) and tiers (§8.4)', () => {
    expect(DIFFICULTY_ORDER.map((d) => DIFFICULTIES[d].escapeSeconds)).toEqual([35, 45, 55]);
    expect(DIFFICULTIES.normal.enemyHp).toBe(1);
    expect(GLOBAL_TIERS.map((t) => t.enemyHp)).toEqual([1, 1.1, 1.2, 1.3]);
    expect(HEART_WAVES.map((w) => w.length)).toEqual([2, 3, 3]);
    expect(EXTRACTION.schedule.at(-1)?.atSeconds).toBeLessThan(EXTRACTION.baseSeconds);
  });

  it('alarm bands cover 0–100 contiguously; director limits sane', () => {
    let next = ALARM.min;
    for (const b of ALARM.bands) {
      expect(b.min).toBe(next);
      next = b.max + 1;
    }
    expect(next - 1).toBe(ALARM.max);
    expect(DIRECTOR.populationMax).toBeLessThanOrEqual(DIRECTOR.hardCap);
  });

  it('world templates (§5.1) and fallback graph', () => {
    expect(WORLD_TEMPLATES).toHaveLength(7);
    expect(WORLD_TEMPLATES.filter((w) => w.role === 'heart')).toHaveLength(3);
    const keys = new Set(WORLD_TEMPLATES.map((w) => w.key));
    for (const [a, b] of FALLBACK_EDGES) {
      expect(keys.has(a)).toBe(true);
      expect(keys.has(b)).toBe(true);
    }
    // Fallback graph connects all seven worlds.
    const adj = new Map<string, string[]>();
    for (const [a, b] of FALLBACK_EDGES) {
      adj.set(a, [...(adj.get(a) ?? []), b]);
      adj.set(b, [...(adj.get(b) ?? []), a]);
    }
    const seen = new Set(['S']);
    const queue = ['S'];
    while (queue.length) for (const n of adj.get(queue.shift() as string) ?? []) if (!seen.has(n)) { seen.add(n); queue.push(n); }
    expect(seen.size).toBe(7);
    expect(CONTENT_BUDGETS.heart.heartTendrils).toBe(2);
  });
});
