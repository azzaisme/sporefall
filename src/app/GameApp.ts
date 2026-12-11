/**
 * GameApp — the persistent application (spec §14.3). Owns the PlayCanvas Application, canvas,
 * settings/score/tutorial stores, input, the phase/overlay state machine, the single fixed-step
 * loop and the title backdrop. Creates and disposes one RunSession per run.
 *
 * Exactly one engine `update` handler is registered for the lifetime of the app; there is no
 * second requestAnimationFrame loop.
 */
import { Application, FILLMODE_FILL_WINDOW, RESOLUTION_AUTO, type Entity } from 'playcanvas';
import { DIFFICULTIES, type DifficultyId } from '../config/difficulty';
import { TIMING } from '../config/timing';
import { FIRST_RUN_SEED_LABEL } from '../config/world';
import { parseSeedInput, randomSeed } from '../math/seededRandom';
import { TitleBackdrop } from '../scene/TitleBackdrop';
import { EventBus } from './EventBus';
import type { GameEvents } from './events';
import { GameLoop } from './GameLoop';
import { InputManager } from './InputManager';
import { PhaseMachine, type GamePhase, type Overlay } from './PhaseMachine';
import { ResourceScope, scopeStats } from './ResourceScope';
import { RunSession, runSessionStats, type RunConfig } from './RunSession';
import { ScoreStore } from './ScoreStore';
import { QUALITY_PIXEL_RATIO_CAP, SettingsStore, type Settings } from './SettingsStore';
import { browserStorage, type SafeStorage } from './storage';
import { TutorialStore } from './TutorialStore';
import { AudioManager } from '../audio/AudioManager';

export interface LoadingStage {
  readonly id: string;
  readonly label: string;
}

/** Per-frame time budget for background belt generation while not simulating (ms). */
export const BELT_FRAME_BUDGET_MS = 12;
/** Budget while deployed but the belt is still being charted (simulation held, ms per frame). */
export const BELT_DEPLOY_BUDGET_MS = 45;

export const LOADING_STAGES: readonly LoadingStage[] = [
  { id: 'graphics', label: 'Creating WebGL2 renderer' },
  { id: 'preferences', label: 'Reading preferences' },
  { id: 'scene', label: 'Building orbital scene' },
  { id: 'warmup', label: 'Compiling shaders' },
  { id: 'interface', label: 'Preparing interface' },
];

export interface LoadingProgress {
  readonly index: number;
  readonly total: number;
  readonly label: string;
}

/** Why the pause overlay is showing (affects its heading and the resume button). */
export type PauseReason = 'paused' | 'deploy';

export interface GameAppOptions {
  /** Test builds only: throw at this loading stage id once, to exercise the error + Retry path. */
  failStageOnce?: string | null;
  /** Debug/test runs never save scores (§10.3). */
  debugRun?: boolean;
}

/** UI contract implemented by UIManager; GameApp pushes state, UI calls GameApp actions. */
export interface GameView {
  sync(): void;
  setLoading(progress: LoadingProgress): void;
  setError(message: string): void;
  frame(realDt: number): void;
}

export interface DiagnosticsSink {
  frame(app: GameApp, realDt: number): void;
  toggle(): void;
}

export class GameApp {
  readonly canvas: HTMLCanvasElement;
  readonly scope = new ResourceScope('game-app');
  readonly bus = new EventBus<GameEvents>();
  readonly phases = new PhaseMachine();
  readonly storage: SafeStorage;
  readonly settings: SettingsStore;
  readonly scores: ScoreStore;
  readonly tutorial: TutorialStore;
  readonly loop: GameLoop;
  /** Persistent mixer: the AudioContext is created only on the first trusted gesture. */
  readonly audio = new AudioManager();
  private wasSimulating = false;
  /** Real seconds left of the death beat before the defeat screen (−1 = none). */
  defeatIn = -1;
  /** Seconds the death beat lasts (camera drop, weapon lowered) before the defeat screen. */
  static readonly DEFEAT_DELAY = 1.4;

  app: Application | null = null;
  input: InputManager | null = null;
  backdrop: TitleBackdrop | null = null;
  session: RunSession | null = null;
  view: GameView | null = null;
  diagnostics: DiagnosticsSink | null = null;

  /** Last run configuration (for Restart / Retry Same Seed). */
  lastRun: RunConfig | null = null;
  pauseReason: PauseReason = 'paused';
  /** Set when the browser refused pointer lock; UI shows "Click to resume". */
  lockDenied = false;
  errorMessage = '';
  briefingRemaining = 0;
  /** Number of engine update handlers this GameApp registered (must stay 1). */
  updateHandlersAttached = 0;
  /** Uncaught errors / rejections observed (diagnostics, e2e). */
  readonly runtimeErrors: string[] = [];
  private loadingPromise: Promise<void> | null = null;
  private failStageOnce: string | null;
  readonly debugRun: boolean;
  private fatal = false;

  constructor(canvas: HTMLCanvasElement, options: GameAppOptions = {}) {
    this.canvas = canvas;
    this.failStageOnce = options.failStageOnce ?? null;
    this.debugRun = options.debugRun ?? false;
    this.storage = browserStorage();
    this.settings = new SettingsStore(this.storage);
    this.scores = new ScoreStore(this.storage);
    this.tutorial = new TutorialStore(this.storage);
    this.loop = new GameLoop((dt) => this.simulateStep(dt));

    this.phases.onPhase((c) => {
      this.onPhaseChanged(c.from, c.to);
      this.bus.emit('phaseChanged', c);
      this.view?.sync();
    });
    this.phases.onOverlay((c) => {
      this.onOverlayChanged(c.from, c.to);
      this.bus.emit('overlayChanged', c);
      this.view?.sync();
    });
    this.settings.onChange((s, changed) => this.applySettings(s, changed));
    // Lethal damage → short death beat → defeat (spec §2.2; full results screen is chunk 10).
    this.bus.on('playerDied', (e) => {
      if (this.session && e.sessionId === this.session.id && this.phases.isActivePhase) this.defeatIn = GameApp.DEFEAT_DELAY;
    });

    // Audio may only start after a user gesture (autoplay policy, §11.2/§13).
    const unlockAudio = (ev: Event) => {
      if (ev.isTrusted) this.audio.unlock();
    };
    this.scope.listen(window, 'pointerdown', unlockAudio, { capture: true });
    this.scope.listen(window, 'keydown', unlockAudio, { capture: true });
    this.scope.add(() => this.audio.dispose());
    this.scope.listen(window, 'error', (ev) => this.recordRuntimeError(ev.message || 'Unknown error'));
    this.scope.listen(window, 'unhandledrejection', (ev) => this.recordRuntimeError(String(ev.reason)));
    this.scope.listen(canvas, 'webglcontextlost', (ev) => {
      ev.preventDefault();
      this.fatal = true;
      this.fail(new Error('The graphics context was lost (GPU reset or driver issue).'));
    });
  }

  get phase(): GamePhase {
    return this.phases.phase;
  }

  get overlay(): Overlay {
    return this.phases.overlay;
  }

  get captured(): boolean {
    return this.input?.captured ?? false;
  }

  get hidden(): boolean {
    return typeof document !== 'undefined' && document.visibilityState === 'hidden';
  }

  /** True when the run simulation is allowed to advance this frame. */
  get simulating(): boolean {
    // The run never simulates on an incomplete belt (generation finishes within ~1 s of deploy).
    return this.session !== null && this.session.beltReady && this.phases.simulationAllowed && this.captured && !this.hidden;
  }

  // ---------------------------------------------------------------- loading

  /** Boot → loading → title. Safe to call again from the error screen (Retry). */
  load(): Promise<void> {
    if (this.loadingPromise) return this.loadingPromise;
    this.loadingPromise = this.runLoading().finally(() => {
      this.loadingPromise = null;
    });
    return this.loadingPromise;
  }

  private async runLoading(): Promise<void> {
    if (!this.phases.transition('loading')) return;
    try {
      for (let i = 0; i < LOADING_STAGES.length; i++) {
        const stage = LOADING_STAGES[i] as LoadingStage;
        this.view?.setLoading({ index: i, total: LOADING_STAGES.length, label: stage.label });
        await nextFrame();
        if (this.failStageOnce === stage.id) {
          this.failStageOnce = null;
          throw new Error(`Simulated failure during "${stage.label}" (test build).`);
        }
        await this.runStage(stage.id);
      }
      this.view?.setLoading({ index: LOADING_STAGES.length, total: LOADING_STAGES.length, label: 'Ready' });
      this.phases.transition('title');
    } catch (err) {
      this.fail(err);
    }
  }

  private async runStage(id: string): Promise<void> {
    switch (id) {
      case 'graphics':
        this.createApplication();
        break;
      case 'preferences':
        this.applySettings(this.settings.values, Object.keys(this.settings.values) as (keyof Settings)[]);
        break;
      case 'scene':
        if (!this.backdrop && this.app) {
          this.backdrop = new TitleBackdrop(this.app, this.scope);
          this.backdrop.reducedMotion = this.settings.values.reducedMotion;
        }
        this.backdrop?.setActive(true);
        break;
      case 'warmup':
        // Render real frames so shader compilation happens before the title is interactive.
        await nextFrame();
        await nextFrame();
        break;
      case 'interface':
        break;
    }
  }

  private createApplication(): void {
    if (this.app) return;
    const app = new Application(this.canvas, {
      graphicsDeviceOptions: { antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false },
    });
    this.app = app;
    this.scope.add(() => {
      app.destroy();
      this.app = null;
    });
    app.maxDeltaTime = TIMING.maxFrameDelta;
    app.setCanvasFillMode(FILLMODE_FILL_WINDOW);
    app.setCanvasResolution(RESOLUTION_AUTO);
    this.scope.listen(window, 'resize', () => app.resizeCanvas());

    this.input = new InputManager(this.canvas, {
      onCaptureChange: (captured) => this.onCaptureChange(captured),
      onCaptureError: () => this.onCaptureError(),
      onFocusLost: () => this.onFocusLost(),
      onSystemKey: (code, ev) => this.onSystemKey(code, ev),
      shouldBlockContextMenu: () => this.session !== null && this.phases.isActivePhase,
    }, this.scope);

    const handle = app.on('update', (dt: number) => this.onUpdate(dt));
    this.updateHandlersAttached++;
    this.scope.add(() => {
      handle.off();
      this.updateHandlersAttached--;
    });
    app.start();
  }

  // ---------------------------------------------------------------- frame

  private onUpdate(realDt: number): void {
    try {
      if (this.phase === 'briefing') {
        this.briefingRemaining -= realDt;
        if (this.briefingRemaining <= 0) this.beginPlaying(false);
      }
      if (this.defeatIn >= 0) {
        this.defeatIn -= realDt;
        if (this.defeatIn < 0) this.phases.transition('defeat');
      }
      const sim = this.simulating;
      // Belt generation (spec §14.6): spread across frames during the briefing / deploy screen.
      // Once deployed (playing) the remaining work gets a larger slice: the simulation is held
      // until the belt is ready, but frames keep rendering and input (pointer lock) keeps flowing.
      const session = this.session;
      if (session && !session.beltReady) session.advanceGeneration(this.phases.isActivePhase ? BELT_DEPLOY_BUDGET_MS : BELT_FRAME_BUDGET_MS);
      if (sim !== this.wasSimulating) {
        this.wasSimulating = sim;
        this.session?.setSuspended(!sim);
      }
      // The upgrade overlay keeps the (silent, loop-free) context running for its purchase cues.
      this.audio.setPaused(this.session !== null && !sim && this.overlay !== 'upgrades');
      const result = this.loop.frame(realDt, sim);
      // §10.1: E at a terminal (in reach) → upgrade overlay, pausing the run from this frame on.
      if (this.session) {
        const req = this.session.terminals.takeRequest();
        if (req) this.openUpgrades();
      }
      this.session?.render(result.steps > 0 || this.simulating ? result.alpha : 1, this.simulating ? result.clampedDelta : 0);
      this.backdrop?.update(realDt);
      this.view?.frame(realDt);
      this.diagnostics?.frame(this, realDt);
    } catch (err) {
      this.fail(err);
    }
  }

  private simulateStep(dt: number): void {
    const session = this.session;
    const input = this.input;
    if (!session || !input) return;
    session.tick(dt, input.state.consumeTick());
  }

  // ---------------------------------------------------------------- phase handling

  private onPhaseChanged(from: GamePhase, to: GamePhase): void {
    this.loop.reset();
    this.lockDenied = false;
    this.defeatIn = -1;
    switch (to) {
      case 'defeat':
        // Simulation stops (not an active phase); free the mouse for the defeat screen.
        this.input?.releaseCapture();
        this.input?.state.clear();
        break;
      case 'title':
      case 'error':
      case 'loading':
        this.disposeSession();
        this.input?.releaseCapture();
        this.backdrop?.setActive(true);
        break;
      case 'briefing':
        this.backdrop?.setActive(true);
        break;
      case 'playing':
        if (from !== 'briefing' && this.lastRun) this.createSession(this.lastRun); // restart
        this.backdrop?.setActive(false);
        this.session?.setCameraActive(true);
        if (!this.captured) {
          this.pauseReason = 'deploy';
          this.phases.openOverlay('pause');
        }
        break;
      default:
        break;
    }
  }

  private onOverlayChanged(_from: Overlay, to: Overlay): void {
    this.loop.reset();
    this.input?.state.clear();
    if (to === 'none') {
      this.lockDenied = false;
      this.pauseReason = 'paused';
    }
  }

  private createSession(config: RunConfig): void {
    this.disposeSession();
    if (!this.app) throw new Error('Cannot start a run before the renderer exists');
    this.session = new RunSession(this.app, this.bus, config, this.settings.values, this.audio);
    this.wasSimulating = false;
    this.loop.reset();
    this.input?.state.clear();
    this.bus.emit('runStarted', { sessionId: this.session.id, ...config });
  }

  private disposeSession(): void {
    const s = this.session;
    if (!s) return;
    this.session = null;
    s.dispose();
    this.bus.emit('runDisposed', { sessionId: s.id });
  }

  // ---------------------------------------------------------------- UI actions

  openOverlay(overlay: Overlay): boolean {
    return this.phases.openOverlay(overlay);
  }

  closeOverlay(): boolean {
    // Closing the pause menu itself requires regaining pointer lock (resume()).
    if (this.overlay === 'pause') return false;
    return this.phases.closeOverlay();
  }

  /** Start a new contract from the New Run screen. */
  startRun(difficulty: DifficultyId, seedText: string): void {
    if (this.phase !== 'title') return;
    // Empty seed: the curated onboarding belt on the very first contract, random afterwards.
    const parsed = parseSeedInput(seedText) ?? (this.tutorial.firstRunComplete ? null : parseSeedInput(FIRST_RUN_SEED_LABEL));
    const seed = parsed ? parsed.seed : randomSeed();
    const config: RunConfig = {
      seed,
      seedLabel: parsed ? parsed.label : String(seed),
      difficulty: DIFFICULTIES[difficulty].id,
    };
    this.settings.update({ lastDifficulty: difficulty });
    this.lastRun = config;
    this.createSession(config);
    this.briefingRemaining = TIMING.briefingSeconds;
    if (!this.phases.transition('briefing')) this.disposeSession();
  }

  /** End the briefing. `fromGesture` is true for clicks/keys, which may request pointer lock. */
  skipBriefing(fromGesture: boolean): void {
    if (this.phase !== 'briefing') return;
    this.beginPlaying(fromGesture);
  }

  private beginPlaying(fromGesture: boolean): void {
    if (fromGesture) this.input?.requestCapture();
    this.phases.transition('playing');
  }

  /** Resume from pause. Must be called from a trusted click (requests pointer lock). */
  resume(): void {
    if (this.overlay !== 'pause' || !this.phases.isActivePhase) return;
    if (this.captured) {
      this.phases.closeAllOverlays();
      return;
    }
    this.input?.requestCapture();
  }

  /**
   * Belt map (spec §11.4): Tab opens it during play (pauses the run and frees the mouse so nodes
   * can be clicked). Tab again / Resume closes it and re-requests pointer lock from that gesture;
   * Esc closes it to the pause menu. The run only resumes once capture is regained.
   */
  toggleMap(fromGesture: boolean): void {
    if (this.overlay === 'map') {
      this.closeMap(fromGesture);
      return;
    }
    if (!this.phases.isActivePhase || this.overlay !== 'none' || !this.session?.beltReady || this.defeatIn >= 0) return;
    if (this.phases.openOverlay('map')) this.input?.releaseCapture();
  }

  /** Close the map; without capture the pause menu shows ("click to resume"). */
  closeMap(requestLock: boolean): void {
    if (this.overlay !== 'map') return;
    this.phases.closeOverlay();
    if (!this.captured && this.phases.isActivePhase) {
      this.pauseReason = 'paused';
      this.phases.openOverlay('pause');
      if (requestLock) this.input?.requestCapture();
    }
  }

  /**
   * Upgrade terminal (spec §10.1): opens the overlay, pausing the simulation and freeing the mouse
   * so the menu can be clicked. Resume (a trusted click) closes it and re-requests pointer lock;
   * Esc closes it to the visible pause menu ("click to resume") — never a hidden modal.
   */
  openUpgrades(): boolean {
    if (!this.phases.isActivePhase || this.overlay !== 'none' || !this.session || this.defeatIn >= 0 || this.session.vitals.dead) return false;
    if (!this.phases.openOverlay('upgrades')) return false;
    this.input?.releaseCapture();
    return true;
  }

  /** Close the upgrade overlay; without capture the pause menu shows ("click to resume"). */
  closeUpgrades(requestLock: boolean): void {
    if (this.overlay !== 'upgrades') return;
    this.phases.closeOverlay();
    if (!this.captured && this.phases.isActivePhase) {
      this.pauseReason = 'paused';
      this.phases.openOverlay('pause');
      if (requestLock) this.input?.requestCapture();
    }
  }

  /** Restart the current contract with the same seed and difficulty. */
  restartRun(): void {
    if (!this.lastRun || !this.session) return;
    this.phases.transition('playing');
  }

  quitToTitle(): void {
    this.phases.transition('title');
  }

  retryAfterError(): void {
    if (this.phase !== 'error') return;
    if (this.fatal) {
      window.location.reload();
      return;
    }
    void this.load();
  }

  // ---------------------------------------------------------------- input callbacks

  private onCaptureChange(captured: boolean): void {
    this.bus.emit('captureChanged', { captured });
    if (captured) {
      this.lockDenied = false;
      if (this.phases.isActivePhase && this.overlay === 'pause') this.phases.closeAllOverlays();
    } else if (this.phases.isActivePhase && this.overlay === 'none') {
      this.pauseReason = 'paused';
      this.phases.openOverlay('pause');
    }
    this.view?.sync();
  }

  private onCaptureError(): void {
    this.lockDenied = true;
    if (this.phases.isActivePhase && this.overlay === 'none') this.phases.openOverlay('pause');
    this.view?.sync();
  }

  private onFocusLost(): void {
    this.loop.reset();
    // Release pointer lock so the pause menu is clickable (browsers usually do this on blur,
    // but not always for a hidden iframe or a synthetic blur).
    if (this.captured) this.input?.releaseCapture();
    if (this.phases.isActivePhase && this.overlay === 'none') {
      this.pauseReason = 'paused';
      this.phases.openOverlay('pause');
    }
  }

  private onSystemKey(code: string, ev: KeyboardEvent): void {
    if (code === 'F3') {
      this.diagnostics?.toggle();
      return;
    }
    if (code === 'Escape') {
      const o = this.overlay;
      if (o === 'settings' || o === 'howTo' || o === 'credits' || o === 'newRun') this.phases.closeOverlay();
      else if (o === 'map') this.closeMap(false);
      else if (o === 'upgrades') this.closeUpgrades(false);
      return;
    }
    if (code === 'Tab') {
      // During play (and in the map) Tab toggles the belt map instead of moving browser focus;
      // inside other menus (pause, settings…) it keeps its normal keyboard-navigation role.
      if (this.phases.isActivePhase && (this.overlay === 'none' || this.overlay === 'map')) {
        ev.preventDefault();
        if (!ev.repeat) this.toggleMap(true);
      }
      return;
    }
    if (this.phase === 'briefing' && (code === 'Enter' || code === 'NumpadEnter' || code === 'Space')) {
      ev.preventDefault();
      this.skipBriefing(true);
    }
  }

  // ---------------------------------------------------------------- settings / errors

  applySettings(s: Readonly<Settings>, changed: readonly (keyof Settings)[]): void {
    const app = this.app;
    if (app && (changed.includes('quality') || changed.includes('renderScale'))) {
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      app.graphicsDevice.maxPixelRatio = Math.min(dpr, QUALITY_PIXEL_RATIO_CAP[s.quality]) * s.renderScale;
      app.resizeCanvas();
    }
    if (this.backdrop) this.backdrop.reducedMotion = s.reducedMotion;
    this.audio.setVolumes(s.masterVolume, s.musicVolume, s.sfxVolume);
    this.session?.applySettings(s);
    this.view?.sync();
  }

  fail(err: unknown): void {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[SPOREFALL] fatal:', err);
    this.errorMessage = message;
    this.view?.setError(message);
    this.phases.transition('error');
  }

  private recordRuntimeError(message: string): void {
    if (this.runtimeErrors.length < 50) this.runtimeErrors.push(message);
    if (this.phase === 'loading') this.fail(new Error(message));
  }

  // ---------------------------------------------------------------- introspection

  /** Count of entities under the engine root (including the root). */
  entityCount(): number {
    const root = this.app?.root;
    if (!root) return 0;
    let n = 0;
    const walk = (e: Entity) => {
      n++;
      for (const c of e.children) walk(c as Entity);
    };
    walk(root);
    return n;
  }

  stats() {
    return {
      phase: this.phase,
      overlay: this.overlay,
      captured: this.captured,
      simulating: this.simulating,
      lockDenied: this.lockDenied,
      pauseReason: this.pauseReason,
      sessionId: this.session?.id ?? null,
      sessionsCreated: runSessionStats.created,
      sessionsDisposed: runSessionStats.disposed,
      liveSessions: runSessionStats.live,
      activeSeconds: this.session?.activeSeconds ?? 0,
      sessionTicks: this.session?.ticks ?? 0,
      totalSteps: this.loop.totalSteps,
      droppedSteps: this.loop.droppedSteps,
      clampedFrames: this.loop.clampedFrames,
      entities: this.entityCount(),
      busListeners: this.bus.listenerCount(),
      domListeners: scopeStats.liveDomListeners,
      liveScopes: scopeStats.liveScopes,
      liveTimers: scopeStats.liveTimers,
      updateHandlers: this.updateHandlersAttached,
      rejectedTransitions: this.phases.rejected,
      runtimeErrors: [...this.runtimeErrors],
      storageAvailable: this.storage.available,
      beltGeneration: this.session ? { ready: this.session.beltReady, label: this.session.generationProgress.label } : null,
      audio: { state: this.audio.state, contextsCreated: this.audio.contextsCreated, voices: this.audio.activeVoices, loops: this.audio.activeLoops, played: this.audio.played, paused: this.audio.isPaused, dropped: this.audio.dropped },
    };
  }

  destroy(): void {
    this.disposeSession();
    this.scope.dispose();
  }
}

export type GameStats = ReturnType<GameApp['stats']>;

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 16);
  });
}
