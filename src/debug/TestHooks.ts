/**
 * `window.__SPOREFALL_TEST__` — installed ONLY in test builds (`vite build --mode test`, where
 * `__SPOREFALL_TEST_HOOKS__` is true). Production builds compile this module out entirely.
 *
 * Exposes read-only snapshots and controlled input/scenario hooks. Real DOM keyboard/mouse events
 * (e.g. Playwright `page.keyboard`) still drive gameplay. The input hooks below feed the SAME
 * InputState the DOM listeners feed (bound key codes / mouse buttons / pixel deltas), so injected
 * input runs the real capture gating, edge semantics, intent conversion and controller — nothing
 * writes player state directly. Scenario hooks (damage) call the real gameplay APIs.
 */
import type { GameApp, GameStats } from '../app/GameApp';
import type { Action } from '../app/InputState';
import type { PlayerState, RunSession, ViewState, WorldState } from '../app/RunSession';
import type { ViewmodelPose } from '../player/Viewmodel';
import type { FramePreset } from '../scene/RunWorld';

export interface SporefallTestApi {
  readonly version: string;
  snapshot(): GameStats & { view: ViewState | null; world: WorldState | null; player: PlayerState | null; gameplay: RunSession['gameplayState'] | null; diagnosticsVisible: boolean; drawCalls: number };
  /**
   * Scenario: put the player on the surface `distance` m from a live deposit (nearest, or `id`)
   * and aim at it. Mining/firing then go through real input. Returns the deposit id and range.
   */
  approachDeposit(id: string | null, distance: number): { id: string; distance: number } | null;
  /** Scenario: turn the view to a world point (as if by mouse). */
  lookAt(x: number, y: number, z: number): boolean;
  /**
   * QA framing for screenshots only: detach the camera to a preset world pose ('spawn-wide',
   * 'ridge', 'orbit'), or `null` to return to the first-person view.
   */
  frameCamera(preset: FramePreset | null): boolean;
  /** Emulate pointer lock acquired/lost (headless browsers cannot always grant real pointer lock). */
  simulateCapture(on: boolean): void;
  /** Attempt a real pointer-lock request (must be inside a user gesture to succeed). */
  requestRealCapture(): void;
  /** Raw mouse-look injection while captured, in pixels. */
  mouseMove(dx: number, dy: number): void;
  /** Press / release an action through its first bound input code (real InputState path). */
  holdAction(action: Action, down: boolean): boolean;
  /** Press and release an action within one frame (edge still delivered exactly once). */
  tapAction(action: Action): boolean;
  /** QA only: override the viewmodel rest pose (camera space, metres/degrees) or restore it. */
  poseViewmodel(pose: ViewmodelPose | null): boolean;
  /** Scenario: apply damage through the real PlayerVitals API. Returns applied amount. */
  damagePlayer(amount: number): number;
  /** Scenario: spawn a creature `distance` m ahead of the player (real AI afterwards). */
  spawnEnemy(species: 'skitter' | 'sporeling', distance: number, opts?: { lateral?: number; emerge?: boolean; aggro?: boolean; intro?: boolean }): string | null;
  /** Scenario: turn the view to an enemy's body centre (or its weakspot). */
  aimAtEnemy(id: string, weakspot?: boolean): boolean;
  /** QA framing: orbit camera around an enemy (`null` returns to first person). */
  frameEnemy(id: string | null, distance?: number, azimuthDeg?: number, height?: number): boolean;
  /** QA only: freeze wildlife simulation (framed screenshots). */
  freezeEnemies(on: boolean): boolean;
  /** Scenario: enable/disable the ambient spawner (default on). */
  setAmbientSpawning(on: boolean): boolean;
}

declare global {
  interface Window {
    __SPOREFALL_TEST__?: SporefallTestApi;
  }
}

export function installTestHooks(game: GameApp, diagnosticsVisible: () => boolean): void {
  const press = (action: Action, down: boolean): boolean => {
    const state = game.input?.state;
    const code = state?.getBindings()[action][0];
    if (!state || !code) return false;
    const mouse = /^Mouse(\d)$/.exec(code);
    if (mouse) {
      if (down) state.mouseDown(Number(mouse[1]));
      else state.mouseUp(Number(mouse[1]));
    } else if (down) state.keyDown(code);
    else state.keyUp(code);
    return true;
  };
  const api: SporefallTestApi = {
    version: __SPOREFALL_VERSION__,
    snapshot: () => ({
      ...game.stats(),
      view: game.session?.viewState ?? null,
      world: game.session?.worldState ?? null,
      player: game.session?.playerState ?? null,
      gameplay: game.session?.gameplayState ?? null,
      diagnosticsVisible: diagnosticsVisible(),
      drawCalls: game.app?.stats.drawCalls.total ?? 0,
    }),
    frameCamera: (preset) => game.session?.world.framePreset(preset) ?? false,
    simulateCapture: (on) => game.input?.simulateCapture(on),
    requestRealCapture: () => game.input?.requestCapture(),
    mouseMove: (dx, dy) => game.input?.state.mouseMove(dx, dy),
    holdAction: (action, down) => press(action, down),
    tapAction: (action) => press(action, true) && press(action, false),
    poseViewmodel: (pose) => {
      const vm = game.session?.world.viewmodel;
      vm?.setPoseOverride(pose);
      return !!vm;
    },
    approachDeposit: (id, distance) => game.session?.scenarioApproachDeposit(id, distance) ?? null,
    lookAt: (x, y, z) => {
      const p = game.session?.player;
      p?.lookAt({ x, y, z });
      return !!p;
    },
    damagePlayer: (amount) => game.session?.vitals.damage(amount, 'test').applied ?? 0,
    spawnEnemy: (species, distance, opts) => game.session?.scenarioSpawnEnemy(species, distance, opts ?? {}) ?? null,
    aimAtEnemy: (id, weakspot) => game.session?.scenarioAimAtEnemy(id, !!weakspot) ?? false,
    frameEnemy: (id, distance, az, h) => game.session?.frameEnemy(id, distance, az, h) ?? false,
    freezeEnemies: (on) => {
      const g = game.session?.gameplay;
      if (g) g.enemiesFrozen = on;
      return !!g;
    },
    setAmbientSpawning: (on) => {
      const g = game.session?.gameplay;
      if (g) g.ambientSpawning = on;
      return !!g;
    },
  };
  Object.defineProperty(window, '__SPOREFALL_TEST__', { value: Object.freeze(api), configurable: false, writable: false });
}
