/**
 * `window.__SPOREFALL_TEST__` — installed ONLY in test builds (`vite build --mode test`, where
 * `__SPOREFALL_TEST_HOOKS__` is true). Production builds compile this module out entirely.
 *
 * Exposes read-only snapshots and controlled input/scenario hooks. Real DOM keyboard/mouse events
 * (e.g. Playwright `page.keyboard`) still drive gameplay; the hooks only emulate pointer-lock
 * acquisition, which headless browsers cannot grant.
 */
import type { GameApp, GameStats } from '../app/GameApp';

export interface SporefallTestApi {
  readonly version: string;
  snapshot(): GameStats & { view: { x: number; y: number; z: number; yaw: number; pitch: number; fov: number } | null; diagnosticsVisible: boolean; drawCalls: number };
  /** Emulate pointer lock acquired/lost (headless browsers cannot grant real pointer lock). */
  simulateCapture(on: boolean): void;
  /** Attempt a real pointer-lock request (must be inside a user gesture to succeed). */
  requestRealCapture(): void;
  /** Raw mouse-look injection while captured, in pixels. */
  mouseMove(dx: number, dy: number): void;
}

declare global {
  interface Window {
    __SPOREFALL_TEST__?: SporefallTestApi;
  }
}

export function installTestHooks(game: GameApp, diagnosticsVisible: () => boolean): void {
  const api: SporefallTestApi = {
    version: __SPOREFALL_VERSION__,
    snapshot: () => ({ ...game.stats(), view: game.session?.viewState ?? null, diagnosticsVisible: diagnosticsVisible(), drawCalls: game.app?.stats.drawCalls.total ?? 0 }),
    simulateCapture: (on) => game.input?.simulateCapture(on),
    requestRealCapture: () => game.input?.requestCapture(),
    mouseMove: (dx, dy) => game.input?.state.mouseMove(dx, dy),
  };
  Object.defineProperty(window, '__SPOREFALL_TEST__', { value: Object.freeze(api), configurable: false, writable: false });
}
