/**
 * Credits and licences (spec §14.7 "provide credits/license UI and file; record original
 * procedural assets as such; credit PlayCanvas and dependency licences"). The Credits screen is
 * built from this list and `tests/unit/credits.test.ts` keeps it in sync with
 * `public/THIRD_PARTY_NOTICES.txt` and the pinned versions in package.json.
 */

export interface CreditedSoftware {
  /** npm package name. */
  readonly pkg: string;
  readonly name: string;
  readonly version: string;
  readonly licence: string;
  readonly copyright: string;
  /** Shipped in the game bundle (runtime) vs. used only to build it. */
  readonly runtime: boolean;
}

export const CREDITED_SOFTWARE: readonly CreditedSoftware[] = [
  { pkg: 'playcanvas', name: 'PlayCanvas Engine', version: '2.24.4', licence: 'MIT License', copyright: '© 2011–2026 PlayCanvas Ltd.', runtime: true },
];

/** Build-time tools (not shipped; named for transparency). */
export const BUILD_TOOLS: readonly string[] = ['Vite', 'TypeScript', 'Vitest', 'Playwright'];

export const ASSET_STATEMENT = 'Every model, material, texture, sound effect and music stem in SPOREFALL is original and generated procedurally in code at runtime. No third-party art, audio or fonts are included.';

export const STUDIO_LINES: readonly string[] = [
  'SPOREFALL — an original game.',
  'VANTA Extraction is a fictional company.',
];

export const NOTICES_FILE = 'THIRD_PARTY_NOTICES.txt';
