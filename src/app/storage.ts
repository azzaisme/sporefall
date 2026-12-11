/**
 * Defensive localStorage access (spec §14.7). Storage may be missing, throw on access (sandboxed
 * iframes, privacy modes) or throw on write (quota). None of that may break the game.
 */

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SafeStorage {
  /** True if storage was reachable and a probe write succeeded. */
  readonly available: boolean;
  read(key: string): string | null;
  /** Returns false if the write failed. */
  write(key: string, value: string): boolean;
  remove(key: string): void;
}

export function createSafeStorage(getStorage: () => StorageLike | null | undefined): SafeStorage {
  let storage: StorageLike | null = null;
  try {
    storage = getStorage() ?? null;
    if (storage) {
      const probe = 'sporefall.__probe__';
      storage.setItem(probe, '1');
      storage.removeItem(probe);
    }
  } catch {
    storage = null;
  }
  return {
    available: storage !== null,
    read(key) {
      if (!storage) return null;
      try {
        return storage.getItem(key);
      } catch {
        return null;
      }
    },
    write(key, value) {
      if (!storage) return false;
      try {
        storage.setItem(key, value);
        return true;
      } catch {
        return false;
      }
    },
    remove(key) {
      if (!storage) return;
      try {
        storage.removeItem(key);
      } catch {
        /* ignore */
      }
    },
  };
}

/** Browser localStorage, tolerant of SecurityError on property access. */
export function browserStorage(): SafeStorage {
  return createSafeStorage(() => (typeof window !== 'undefined' ? window.localStorage : null));
}

/** In-memory storage (tests, or as an explicit fallback). */
export function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, String(v)),
    removeItem: (k) => void data.delete(k),
  };
}

/** Parse JSON, returning undefined instead of throwing. */
export function safeParse(text: string | null): unknown {
  if (text === null) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function readBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function readEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}
