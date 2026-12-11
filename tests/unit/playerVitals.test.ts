/** PlayerVitals (spec §4.2; U07 shield-before-HP / death-once part). */
import { describe, expect, it } from 'vitest';
import { DIFFICULTIES } from '../../src/config/difficulty';
import { PLAYER } from '../../src/config/player';
import { PlayerVitals } from '../../src/player/PlayerVitals';

const DT = 1 / 60;

function tickFor(v: PlayerVitals, seconds: number): void {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) v.tick(DT);
}

describe('PlayerVitals', () => {
  it('starts full with the §4.2 values per difficulty', () => {
    const n = PlayerVitals.forDifficulty(DIFFICULTIES.normal);
    expect([n.health, n.maxHealth, n.shield, n.maxShield, n.regenDelay, n.regenRate]).toEqual([100, 100, 40, 40, 5, 12]);
    const e = PlayerVitals.forDifficulty(DIFFICULTIES.easy);
    expect([e.health, e.maxHealth, e.regenDelay]).toEqual([120, 120, 3]);
    const h = PlayerVitals.forDifficulty(DIFFICULTIES.hard);
    expect([h.health, h.regenDelay]).toEqual([100, 6]);
  });

  it('shield absorbs first, then health; values clamp at zero', () => {
    const v = PlayerVitals.forDifficulty(DIFFICULTIES.normal);
    let r = v.damage(25, 'skitter');
    expect(r).toMatchObject({ shieldDamage: 25, healthDamage: 0, applied: 25, killed: false });
    expect([v.shield, v.health]).toEqual([15, 100]);
    r = v.damage(30);
    expect(r).toMatchObject({ shieldDamage: 15, healthDamage: 15 });
    expect([v.shield, v.health]).toEqual([0, 85]);
    r = v.damage(10);
    expect(r).toMatchObject({ shieldDamage: 0, healthDamage: 10 });
    expect(v.damageTaken).toBe(65);
    expect(v.hits).toBe(3);
  });

  it('ignores invalid amounts', () => {
    const v = PlayerVitals.forDifficulty(DIFFICULTIES.normal);
    for (const a of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) expect(v.damage(a).ignored).toBe(true);
    expect([v.shield, v.health, v.hits]).toEqual([40, 100, 0]);
    expect(v.heal(Number.NaN)).toBe(0);
  });

  it('regenerates the shield at 12/s only after the delay without damage', () => {
    const v = PlayerVitals.forDifficulty(DIFFICULTIES.normal);
    v.damage(40);
    expect(v.shield).toBe(0);
    tickFor(v, 4.9);
    expect(v.shield).toBe(0);
    expect(v.shieldRegenerating).toBe(false);
    tickFor(v, 0.1 + 1);
    expect(v.shieldRegenerating).toBe(true);
    expect(v.shield).toBeGreaterThan(PLAYER.shieldRegenPerSecond * 1 - 0.5);
    expect(v.shield).toBeLessThan(PLAYER.shieldRegenPerSecond * 1 + 0.5);
    // New damage resets the delay.
    v.damage(1);
    const s = v.shield;
    tickFor(v, 4);
    expect(v.shield).toBe(s);
    tickFor(v, 10);
    expect(v.shield).toBe(40); // clamped at max
    expect(v.health).toBe(100); // regen never touches health
  });

  it('difficulty delay hook and runtime override', () => {
    const e = PlayerVitals.forDifficulty(DIFFICULTIES.easy);
    e.damage(20);
    tickFor(e, 3.05);
    expect(e.shield).toBeGreaterThan(20);
    const h = PlayerVitals.forDifficulty(DIFFICULTIES.hard);
    h.damage(20);
    tickFor(h, 5.5);
    expect(h.shield).toBe(20);
    h.setRegenDelay(1);
    tickFor(h, DT);
    expect(h.shield).toBeGreaterThan(20);
    h.setRegenDelay(-3);
    expect(h.regenDelay).toBe(1);
  });

  it('heal restores health up to max only', () => {
    const v = PlayerVitals.forDifficulty(DIFFICULTIES.normal);
    v.damage(70);
    expect(v.health).toBe(70);
    expect(v.heal(20)).toBe(20);
    expect(v.heal(50)).toBe(10);
    expect(v.health).toBe(100);
    expect(v.shield).toBe(0);
  });

  it('fires death exactly once and freezes afterwards', () => {
    const v = PlayerVitals.forDifficulty(DIFFICULTIES.normal);
    const deaths: (string | null)[] = [];
    const off = v.onDeath((s) => deaths.push(s));
    const r1 = v.damage(139.5, 'bulwark');
    expect(r1.killed).toBe(false);
    const r2 = v.damage(500, 'leaper');
    expect(r2.killed).toBe(true);
    expect(r2.healthDamage).toBeCloseTo(0.5, 9);
    expect(v.health).toBe(0);
    expect(v.dead).toBe(true);
    expect(v.damage(10).ignored).toBe(true);
    expect(v.heal(50)).toBe(0);
    tickFor(v, 10);
    expect(v.shield).toBe(0);
    expect(deaths).toEqual(['leaper']);
    off();
  });

  it('exact lethal damage kills; unsubscribed listeners are not called', () => {
    const v = PlayerVitals.forDifficulty(DIFFICULTIES.normal);
    let calls = 0;
    const off = v.onDeath(() => calls++);
    off();
    expect(v.damage(140).killed).toBe(true);
    expect(calls).toBe(0);
  });
});
