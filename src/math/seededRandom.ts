/**
 * Seeded deterministic randomness (spec §5.2). Gameplay generation and testable spawn decisions
 * must use these generators, never `Math.random()`.
 */

export type RandomFn = () => number;

/** Maximum length accepted for a typed seed string (§14.7). */
export const MAX_SEED_INPUT_LENGTH = 32;

/** Force a number into the uint32 range. */
export function toUint32(value: number): number {
  return value >>> 0;
}

/** mulberry32: small fast 32-bit PRNG. Returns floats in [0, 1). */
export function mulberry32(seed: number): RandomFn {
  let state = toUint32(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** murmur3 32-bit finaliser: good avalanche for combining seeds. */
export function fmix32(h: number): number {
  let x = toUint32(h);
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return toUint32(x);
}

/** Deterministic string → uint32 hash (FNV-1a over UTF-16 code units, then fmix32). */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return fmix32(h);
}

/** Derive a named sub-seed so independent systems never share a random stream. */
export function deriveSeed(seed: number, name: string): number {
  return fmix32(toUint32(seed) ^ hashString(name));
}

export interface ParsedSeed {
  /** The uint32 seed used by generation. */
  readonly seed: number;
  /** The normalised text the player sees / can share. */
  readonly label: string;
}

/**
 * Parse a player-entered seed. Decimal integers within uint32 are used directly; any other text is
 * trimmed, bounded in length, upper-cased and hashed. Returns null for empty input.
 */
export function parseSeedInput(input: string): ParsedSeed | null {
  const trimmed = input.trim().slice(0, MAX_SEED_INPUT_LENGTH);
  if (trimmed.length === 0) return null;
  if (/^\d{1,10}$/.test(trimmed)) {
    const n = Number(trimmed);
    if (n <= 0xffffffff) return { seed: n, label: String(n) };
  }
  const label = trimmed.toUpperCase();
  return { seed: hashString(label), label };
}

/** A fresh non-deterministic seed for "New Belt". Uses crypto when available. */
export function randomSeed(): number {
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    c.getRandomValues(buf);
    return buf[0] ?? 0;
  }
  return toUint32(Date.now() ^ (performance.now() * 1000));
}

/** Convenience wrapper with common helpers over a mulberry32 stream. */
export class Rng {
  private readonly fn: RandomFn;
  readonly seed: number;

  constructor(seed: number) {
    this.seed = toUint32(seed);
    this.fn = mulberry32(this.seed);
  }

  /** Independent child generator for a named subsystem. */
  derive(name: string): Rng {
    return new Rng(deriveSeed(this.seed, name));
  }

  /** Float in [0, 1). */
  next(): number {
    return this.fn();
  }

  /** Float in [min, max). */
  range(min: number, max: number): number {
    return min + (max - min) * this.fn();
  }

  /** Integer in [min, max] inclusive. */
  int(min: number, max: number): number {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    return lo + Math.floor(this.fn() * (hi - lo + 1));
  }

  chance(probability: number): boolean {
    return this.fn() < probability;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Rng.pick on empty array');
    return items[Math.floor(this.fn() * items.length)] as T;
  }

  /** In-place Fisher–Yates shuffle; returns the same array. */
  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(this.fn() * (i + 1));
      const tmp = items[i] as T;
      items[i] = items[j] as T;
      items[j] = tmp;
    }
    return items;
  }
}
