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
import type { BeltState, PlayerState, RunSession, ViewState, WorldState } from '../app/RunSession';
import type { ViewmodelPose } from '../player/Viewmodel';
import type { FramePreset } from '../scene/RunWorld';
import type { RunResults } from '../app/RunResults';
import { ContractView } from '../fx/ContractView';
import { renderPanProbe } from '../audio/Spatial';

export interface SporefallTestApi {
  readonly version: string;
  snapshot(): GameStats & { view: ViewState | null; world: WorldState | null; belt: BeltState | null; player: PlayerState | null; gameplay: RunSession['gameplayState'] | null; travel: RunSession['travelState'] | null; terminal: RunSession['terminalState'] | null; ui: UiSnapshot | null; diagnosticsVisible: boolean; drawCalls: number; network: { tier: number; targetTier: number; intensity: number; pulseAge: number; veins: { alarm: number; tier: number; deadNodes: number } | null; podsVisible: number; dim: number; sync: number } | null; audioDucks: number; contract: RunSession['contractState'] | null; render: ReturnType<GameApp['renderState']>; results: { results: RunResults | null; outcome: GameApp['scoreOutcome']; escapeTime: number; escapeShuttle: { x: number; y: number; z: number } | null; shown: Record<string, string>; scoresStored: number; contractView: Record<string, number | boolean> | null } };
  /**
   * Scenario: put the player on the surface `distance` m from a live deposit (nearest, or `id`)
   * and aim at it. Mining/firing then go through real input. Returns the deposit id and range.
   */
  approachDeposit(id: string | null, distance: number): { id: string; distance: number } | null;
  /** Scenario: turn the view to a world point (as if by mouse). */
  lookAt(x: number, y: number, z: number): boolean;
  /**
   * QA framing for screenshots only: detach the camera to a preset world pose ('spawn-wide',
   * 'ridge', 'orbit', 'belt' = overview of all seven worlds), or `null` to return to first person.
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
  spawnEnemy(species: 'skitter' | 'sporeling' | 'leaper' | 'bulwark' | 'nodekeeper', distance: number, opts?: { lateral?: number; emerge?: boolean; aggro?: boolean; intro?: boolean }): string | null;
  /** Scenario: turn the view to an enemy's body centre (or its weakspot). */
  aimAtEnemy(id: string, weakspot?: boolean): boolean;
  /** QA framing: orbit camera around an enemy (`null` returns to first person). */
  frameEnemy(id: string | null, distance?: number, azimuthDeg?: number, height?: number): boolean;
  /** QA only: freeze wildlife simulation (framed screenshots). */
  freezeEnemies(on: boolean): boolean;
  /** QA framing: camera at a world-space point looking at another (`null` = first person). */
  frameAt(pos: [number, number, number] | null, target?: [number, number, number], up?: [number, number, number]): boolean;
  /** QA only: show/hide every distant world and the network (screenshot A/B visibility checks). */
  setBeltVisible(on: boolean): boolean;
  /** QA framing: look at a belt world from `distance` m on its sun side (`null` = first person). */
  frameWorld(id: string | null, distance?: number): boolean;
  /** Test/debug: fire the fungal network's global pulse from a world (chunk 09/10 hook). */
  networkPulse(worldId: string): boolean;
  /** TEST ONLY: set the global hostility tier (may lower it; production code only raises it). */
  setGlobalTier(tier: number): number;
  /** Chunk 10 hook under test: a heart harvested on `worldId` (tier +1, monotonic). */
  harvestHeart(worldId: string): number;
  /** Scenario (QA): complete a heart's contract harvest without its encounter (real harvest path). */
  contractHarvest(worldId: string): boolean;
  /** Scenario: set the active world's local alarm (0–100). */
  setAlarm(value: number): number;
  /**
   * Audio: render a tone through a real PannerNode placed 6 m to the camera's right / left / front
   * with the listener on the camera frame (radial up). Returns L/R RMS per placement and the
   * camera up vector (to show the check ran off the global-Y axis).
   */
  audioPanProbe(): Promise<{ right: { l: number; r: number }; left: { l: number; r: number }; front: { l: number; r: number }; up: [number, number, number] } | null>;
  /** Scenario: stand `distance` m from spore pod / vein node `index` of the active world, aiming at it. */
  approachTarget(kind: 'pod' | 'vein', index: number, distance: number): { id: string; targetId: string; distance: number } | null;
  /** Scenario: enable/disable the ambient spawner (default on). */
  setAmbientSpawning(on: boolean): boolean;
  /**
   * Scenario: stand `distance` m from the launch pad toward world `to` (null = first pad) on the
   * active world, facing its destination. Launching still needs the real E / held Space input.
   */
  approachPad(to: string | null, distance?: number): { to: string; index: number } | null;
  /** Scenario: deposit currency into the ledger (onboarding beats need "some currency"). */
  grantCurrency(amount: number): number;
  /**
   * TEST ONLY (suite speed, chunk 14a): complete the remaining belt generation now through the
   * real synchronous path (`RunSession.finishGeneration`) instead of waiting for the time-sliced
   * deploy frames. belt.spec keeps exercising the sliced path. Returns true when the belt is ready.
   */
  finishBelt(): boolean;
  /** Test API for chunk 10's lock: lock/unlock all launch pads with a reason. */
  lockLaunch(key: string, reason: string | null): boolean;
  /**
   * Scenario (chunk 08): stand `distance` m in front of the active world's upgrade station,
   * facing it. Reaching it and opening it still need real movement + the real E key.
   */
  approachTerminal(distance: number): { worldId: string; distance: number } | null;
  /** Scenario (chunk 10): stand `distance` m from the active world's heart cage, facing the core. */
  approachHeart(distance: number): { worldId: string; distance: number } | null;
  /** Scenario: stand `distance` m from tendril `index`'s weak segment, aiming at it. */
  approachTendril(index: number, distance: number): { worldId: string; index: number } | null;
  /** Scenario: stand at the beacon console / shuttle ramp of the extraction world (must be active). */
  approachExtraction(which: 'beacon' | 'shuttle', distance: number): boolean;
  /** Scenario (accelerated travel): move to a world through the real depart/arrive path. */
  warpTo(worldId: string): boolean;
  /** Scenario: weapon damage to an enemy through the real DamageSystem (resolved next tick). */
  damageEnemy(id: string, amount: number): boolean;
  /** TEST ONLY: the player ignores damage (long scripted runs). */
  setInvulnerable(on: boolean): boolean;
  /** TEST ONLY: build the plain fallback shuttle (asset-failure path) for runs started afterwards. */
  forceShuttleFallback(on: boolean): boolean;
  /** QA only (chunk 17 render audit): stop simulated time (app.timeScale 0) so captures are repeatable. */
  freezeTime(on: boolean): boolean;
  /** QA only (chunk 17): triangles / mesh instances submitted by enabled layers (see GameApp.sceneTriangles). */
  sceneStats(): { triangles: number; meshInstances: number; shaders: number; shaderNames: string[]; canvas: { width: number; height: number; cssWidth: number; cssHeight: number; dpr: number } };
  /** QA only (chunk 19 hitch probe): which material / node uses each of the last `n` shader programs. */
  shaderOwners(n: number): string[];
}

/** What the travel HUD / map currently show (DOM-derived, for e2e assertions). */
export interface UiSnapshot {
  travelPrompt: string;
  notices: string[];
  markers: { id: string; kind: string; label: string; offscreen: boolean; muted: boolean; x: number; y: number }[];
  map: { nodes: { id: string; name: string; current: boolean; visited: boolean; available: boolean; status: string }[]; edges: string[]; route: string[]; nextPad: string | null };
  hudWorld: string;
  /** Upgrade overlay (chunk 08): active tab, cards (button label + disabled), currency, status. */
  upgrades: { visible: boolean; tab: string; currency: string; status: string; cards: { id: string; label: string; disabled: boolean; rank: string; lines: string }[] };
  /** Hostility HUD (chunk 09): alarm band label/value/reason, global response text, tier banner. */
  hostility: { band: string; value: number; reason: string | null; tier: string; banner: string | null; target: string; targetSub: string };
  /** Contract HUD (chunk 10): objective title/detail, story message, encounter / holdout status. */
  contract: { objective: string; detail: string; story: string; status: string; statusSub: string };
  /** HUD weapon block: name, ammo text, owned chips shown. */
  weapon: { name: string; ammo: string; chips: string[]; equippedChip: string };
  /** Chunk 13: visible notifications (kind/title/text, ≤ 2), onboarding hint + reminder, live binding labels, HUD flags. */
  hudNotices: { kind: string; title: string; text: string }[];
  tutorial: { hint: string; reminder: string };
  bindings: Record<string, string>;
  flags: Record<string, boolean | number | string>;
}

export interface UiProbe {
  readonly hostility?: { readonly snapshot: { band: string; value: number; reason: string | null; tier: string; banner: string | null } };
  readonly travelHud: { promptText: string; noticeTexts: string[]; markers: { shown: UiSnapshot['markers'] } };
  readonly map: { drawn: UiSnapshot['map'] };
  readonly contractHud?: { readonly shown: UiSnapshot['contract'] };
  readonly results?: { readonly shown: Record<string, string> };
  readonly notices?: { readonly shown: { kind: string; title: string; text: string }[] };
  readonly tutorialShown?: { hint: string; reminder: string };
  bindingLabels?(): Record<string, string>;
  hudFlags?(): Record<string, boolean | number | string>;
}

declare global {
  interface Window {
    __SPOREFALL_TEST__?: SporefallTestApi;
  }
}

function upgradesUi(): UiSnapshot['upgrades'] {
  const root = document.querySelector<HTMLElement>('.upgrade-screen');
  return {
    visible: !!root && !root.hidden,
    tab: document.querySelector<HTMLElement>('.upgrade-tab.active')?.dataset.tab ?? '',
    currency: document.querySelector('.upgrade-currency-value')?.textContent ?? '',
    status: document.querySelector('.upgrade-status')?.textContent ?? '',
    cards: [...document.querySelectorAll<HTMLElement>('.upgrade-grid .upgrade-card')].map((c) => ({
      id: c.dataset.upgrade ?? '',
      label: c.querySelector('.upgrade-buy')?.textContent ?? '',
      disabled: c.querySelector('.upgrade-buy')?.getAttribute('aria-disabled') === 'true',
      rank: c.querySelector('.upgrade-rank')?.textContent ?? '',
      lines: c.querySelector('.upgrade-lines')?.textContent ?? '',
    })),
  };
}

export function installTestHooks(game: GameApp, diagnosticsVisible: () => boolean, ui: UiProbe | null = null): void {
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
      belt: game.session?.beltState ?? null,
      player: game.session?.playerState ?? null,
      gameplay: game.session?.gameplayState ?? null,
      travel: game.session?.travelState ?? null,
      ui: ui ? {
        travelPrompt: ui.travelHud.promptText,
        notices: ui.travelHud.noticeTexts.slice(),
        markers: ui.travelHud.markers.shown.slice(),
        map: ui.map.drawn,
        hudWorld: document.querySelector('.hud-world')?.textContent ?? '',
        contract: ui.contractHud ? { ...ui.contractHud.shown } : { objective: '', detail: '', story: '', status: '', statusSub: '' },
        upgrades: upgradesUi(),
        hostility: {
          ...(ui.hostility?.snapshot ?? { band: '', value: 0, reason: null, tier: '', banner: null }),
          target: document.querySelector('.target-bar:not([hidden]) .target-label')?.textContent ?? '',
          targetSub: document.querySelector('.target-bar:not([hidden]) .target-sub:not([hidden])')?.textContent ?? '',
        },
        weapon: {
          name: document.querySelector('.hud-weapon .weapon-name')?.textContent ?? '',
          ammo: document.querySelector('.hud-weapon .ammo')?.textContent ?? '',
          chips: [...document.querySelectorAll<HTMLElement>('.loadout-chip')].filter((c) => !c.hidden && !c.classList.contains('locked')).map((c) => c.dataset.weapon ?? ''),
          equippedChip: document.querySelector<HTMLElement>('.loadout-chip.equipped')?.dataset.weapon ?? '',
        },
        hudNotices: ui.notices ? ui.notices.shown.map((n) => ({ ...n })) : [],
        tutorial: ui.tutorialShown ? { ...ui.tutorialShown } : { hint: '', reminder: '' },
        bindings: ui.bindingLabels?.() ?? {},
        flags: ui.hudFlags?.() ?? {},
      } : null,
      terminal: game.session?.terminalState ?? null,
      render: game.renderState(),
      network: (() => {
        const n = game.session?.world.network;
        const env = game.session?.world.environment;
        return n ? { tier: n.tier, targetTier: n.targetTier, intensity: n.intensity, pulseAge: n.globalPulseAge, veins: env?.levels ?? null, podsVisible: env?.podsVisible ?? 0, dim: n.dim, sync: n.sync } : null;
      })(),
      contract: game.session?.contractState ?? null,
      results: {
        results: game.results,
        outcome: game.scoreOutcome,
        escapeTime: game.escapeTime,
        escapeShuttle: game.session?.world.escapeShuttleScreen() ?? null,
        shown: ui?.results?.shown ?? {},
        scoresStored: game.scores.history().length,
        contractView: game.session?.world.contractView ? { ...game.session.world.contractView.stats } : null,
      },
      audioDucks: game.audio.ducks,
      diagnosticsVisible: diagnosticsVisible(),
      drawCalls: game.app?.stats.drawCalls.total ?? 0,
    }),
    frameCamera: (preset) => game.session?.world.framePreset(preset) ?? false,
    frameAt: (pos, target, up) => {
      const w = game.session?.world;
      if (!w) return false;
      if (!pos || !target) w.frameLook(null);
      else w.frameLook({ x: pos[0], y: pos[1], z: pos[2] }, { x: target[0], y: target[1], z: target[2] }, up ? { x: up[0], y: up[1], z: up[2] } : { x: 0, y: 1, z: 0 });
      return true;
    },
    setBeltVisible: (on) => game.session?.world.setBeltVisible(on) ?? false,
    frameWorld: (id, distance) => game.session?.world.frameWorld(id as never, distance ?? 70) ?? false,
    networkPulse: (id) => {
      const n = game.session?.world.network;
      n?.triggerGlobalPulse(id as never);
      return !!n;
    },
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
    freezeTime: (on) => {
      const app = game.app;
      if (app) app.timeScale = on ? 0 : 1;
      return !!app;
    },
    sceneStats: () => game.sceneStats(),
    shaderOwners: (n) => {
      const app = game.app;
      if (!app) return [];
      const shaders = app.graphicsDevice.shaders.slice(-n);
      const out: string[] = [];
      const seen = new Set<unknown>();
      for (const layer of app.scene.layers.layerList) {
        for (const mi of layer.meshInstances) {
          if (seen.has(mi)) continue;
          seen.add(mi);
          const cache = (mi as unknown as { _shaderCache?: Map<number, { shader: unknown }> })._shaderCache;
          if (!cache) continue;
          for (const inst of cache.values()) {
            const i = shaders.indexOf(inst.shader as (typeof shaders)[number]);
            if (i >= 0) out.push(`${shaders[i]!.name} <- material "${mi.material?.name}" node "${mi.node?.name}" parent "${mi.node?.parent?.name}" layer "${layer.name}"`);
          }
        }
      }
      return out;
    },
    freezeEnemies: (on) => {
      const g = game.session?.gameplay;
      if (g) g.enemiesFrozen = on;
      return !!g;
    },
    setGlobalTier: (tier) => {
      const g = game.session?.gameplay;
      if (g) g.globalTier = tier;
      return g?.globalTier ?? -1;
    },
    harvestHeart: (worldId) => {
      const g = game.session?.gameplay;
      g?.heartHarvested(worldId);
      return g?.globalTier ?? -1;
    },
    contractHarvest: (worldId) => {
      const sess = game.session;
      if (!sess) return false;
      sess.debugUsed = true;
      return sess.contract.hearts.scenarioHarvest(worldId as never);
    },
    setAlarm: (value) => {
      const g = game.session?.gameplay;
      if (!g) return -1;
      const st = g.worldStates.get(g.planet.spec.id);
      st.alarm = Math.max(0, Math.min(100, value));
      return st.alarm;
    },
    approachTarget: (kind, index, distance) => game.session?.scenarioApproachTarget(kind, index, distance) ?? null,
    setAmbientSpawning: (on) => {
      const g = game.session?.gameplay;
      if (g) g.ambientSpawning = on;
      return !!g;
    },
    approachPad: (to, distance) => game.session?.scenarioApproachPad(to as never, distance ?? 1.2) ?? null,
    finishBelt: () => {
      const session = game.session;
      if (!session) return false;
      session.finishGeneration();
      return session.beltReady;
    },
    grantCurrency: (amount) => {
      const g = game.session?.gameplay;
      if (!g) return 0;
      g.ledger.credit(Math.max(0, Math.floor(amount)), 'test');
      return g.ledger.balance;
    },
    approachTerminal: (distance) => game.session?.scenarioApproachTerminal(distance) ?? null,
    approachHeart: (distance) => game.session?.scenarioApproachHeart(distance) ?? null,
    approachTendril: (index, distance) => game.session?.scenarioApproachTendril(index, distance) ?? null,
    approachExtraction: (which, distance) => game.session?.scenarioApproachExtraction(which, distance) ?? false,
    warpTo: (id) => game.session?.scenarioWarpTo(id as never) ?? false,
    damageEnemy: (id, amount) => game.session?.scenarioDamageEnemy(id, amount) ?? false,
    setInvulnerable: (on) => {
      const s = game.session;
      if (!s) return false;
      s.debugUsed = true;
      s.vitals.immune = on;
      return true;
    },
    forceShuttleFallback: (on) => {
      ContractView.forceShuttleFallback = on;
      return true;
    },
    audioPanProbe: async () => {
      const s = game.session;
      if (!s || typeof OfflineAudioContext === 'undefined') return null;
      const cam = s.world.camera.entity;
      const p = cam.getPosition();
      const f = cam.forward;
      const u = cam.up;
      const r = cam.right;
      const at = (v: { x: number; y: number; z: number }, k: number) => ({ x: p.x + v.x * k, y: p.y + v.y * k, z: p.z + v.z * k });
      const pos = { x: p.x, y: p.y, z: p.z };
      const fw = { x: f.x, y: f.y, z: f.z };
      const up = { x: u.x, y: u.y, z: u.z };
      return {
        right: await renderPanProbe(pos, fw, up, at(r, 6)),
        left: await renderPanProbe(pos, fw, up, at(r, -6)),
        front: await renderPanProbe(pos, fw, up, at(f, 6)),
        up: [u.x, u.y, u.z],
      };
    },
    lockLaunch: (key, reason) => {
      const t = game.session?.travel;
      if (!t) return false;
      if (reason) t.lockLaunch(key, reason);
      else t.unlockLaunch(key);
      return true;
    },
  };
  Object.defineProperty(window, '__SPOREFALL_TEST__', { value: Object.freeze(api), configurable: false, writable: false });
}
