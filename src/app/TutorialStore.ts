/**
 * First-run hint progress (spec §11.1). Key: `sporefall.tutorial.v1`. Reset from Settings.
 */
import { isRecord, safeParse, type SafeStorage } from './storage';

export const TUTORIAL_KEY = 'sporefall.tutorial.v1';
const MAX_HINTS = 64;
const HINT_ID = /^[a-z0-9_.-]{1,40}$/i;

export interface TutorialData {
  firstRunComplete: boolean;
  seenHints: string[];
}

export function sanitizeTutorial(raw: unknown): TutorialData {
  const src = isRecord(raw) ? raw : {};
  const seen = Array.isArray(src.seenHints) ? src.seenHints.filter((h): h is string => typeof h === 'string' && HINT_ID.test(h)) : [];
  return {
    firstRunComplete: typeof src.firstRunComplete === 'boolean' ? src.firstRunComplete : false,
    seenHints: [...new Set(seen)].slice(0, MAX_HINTS),
  };
}

export class TutorialStore {
  private data: TutorialData;

  constructor(private readonly storage: SafeStorage) {
    this.data = sanitizeTutorial(safeParse(storage.read(TUTORIAL_KEY)));
  }

  get firstRunComplete(): boolean {
    return this.data.firstRunComplete;
  }

  hasSeen(hint: string): boolean {
    return this.data.seenHints.includes(hint);
  }

  markSeen(hint: string): void {
    if (!HINT_ID.test(hint) || this.hasSeen(hint) || this.data.seenHints.length >= MAX_HINTS) return;
    this.data.seenHints.push(hint);
    this.save();
  }

  markFirstRunComplete(): void {
    if (this.data.firstRunComplete) return;
    this.data.firstRunComplete = true;
    this.save();
  }

  reset(): void {
    this.data = { firstRunComplete: false, seenHints: [] };
    this.save();
  }

  private save(): void {
    this.storage.write(TUTORIAL_KEY, JSON.stringify({ version: 1, ...this.data }));
  }
}
