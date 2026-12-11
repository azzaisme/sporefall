import { describe, expect, it } from 'vitest';
import { Rng, deriveSeed, hashString, mulberry32, parseSeedInput, MAX_SEED_INPUT_LENGTH } from '../../src/math/seededRandom';

describe('seeded PRNG (U01 foundations)', () => {
  it('mulberry32 is deterministic and in [0,1)', () => {
    const a = mulberry32(12345);
    const b = mulberry32(12345);
    for (let i = 0; i < 1000; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it('matches a known mulberry32 reference sequence', () => {
    const r = mulberry32(1);
    // Reference values of the canonical mulberry32 implementation for seed 1.
    expect(r()).toBeCloseTo(0.6270739405881613, 12);
    expect(r()).toBeCloseTo(0.002735721180215478, 12);
    expect(r()).toBeCloseTo(0.5274470399599522, 12);
  });

  it('different seeds give different streams', () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    const sa = Array.from({ length: 8 }, () => a());
    const sb = Array.from({ length: 8 }, () => b());
    expect(sa).not.toEqual(sb);
  });

  it('hashString is stable uint32 and sensitive to input', () => {
    const h = hashString('SPOREFALL');
    expect(h).toBe(hashString('SPOREFALL'));
    expect(Number.isInteger(h)).toBe(true);
    expect(h).toBeGreaterThanOrEqual(0);
    expect(h).toBeLessThanOrEqual(0xffffffff);
    expect(hashString('SPOREFALL')).not.toBe(hashString('SPOREFALM'));
    expect(hashString('')).toBe(hashString(''));
  });

  it('derived seeds are deterministic, distinct per name and per parent', () => {
    expect(deriveSeed(42, 'terrain')).toBe(deriveSeed(42, 'terrain'));
    expect(deriveSeed(42, 'terrain')).not.toBe(deriveSeed(42, 'deposits'));
    expect(deriveSeed(42, 'terrain')).not.toBe(deriveSeed(43, 'terrain'));
    const r = new Rng(7);
    expect(r.derive('a').next()).toBe(new Rng(7).derive('a').next());
  });

  it('Rng helpers respect bounds', () => {
    const r = new Rng(99);
    for (let i = 0; i < 2000; i++) {
      const n = r.int(-3, 5);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(-3);
      expect(n).toBeLessThanOrEqual(5);
      const f = r.range(2, 4);
      expect(f).toBeGreaterThanOrEqual(2);
      expect(f).toBeLessThan(4);
    }
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) seen.add(r.int(0, 3));
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
    expect(() => r.pick([])).toThrow();
    const arr = [1, 2, 3, 4, 5, 6];
    expect([...new Rng(5).shuffle([...arr])].sort()).toEqual(arr);
    expect(new Rng(5).shuffle([...arr])).toEqual(new Rng(5).shuffle([...arr]));
  });

  it('parseSeedInput handles numbers, text, bounds and empty input', () => {
    expect(parseSeedInput('')).toBeNull();
    expect(parseSeedInput('   ')).toBeNull();
    expect(parseSeedInput('12345')).toEqual({ seed: 12345, label: '12345' });
    expect(parseSeedInput('4294967295')).toEqual({ seed: 4294967295, label: '4294967295' });
    const big = parseSeedInput('4294967296');
    expect(big?.label).toBe('4294967296');
    expect(big?.seed).toBe(hashString('4294967296'));
    expect(parseSeedInput('  glass reef ')).toEqual({ seed: hashString('GLASS REEF'), label: 'GLASS REEF' });
    expect(parseSeedInput('glass reef')?.seed).toBe(parseSeedInput('GLASS REEF')?.seed);
    const long = parseSeedInput('x'.repeat(200));
    expect(long?.label.length).toBe(MAX_SEED_INPUT_LENGTH);
    expect(parseSeedInput('<img src=x>')?.label).toBe('<IMG SRC=X>');
  });
});
