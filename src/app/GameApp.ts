/**
 * GameApp — the persistent application (spec §14.3). Owns the PlayCanvas Application, canvas,
 * settings/score/tutorial stores, input, the phase/overlay state machine, the single fixed-step
 * loop and the title backdrop. Creates and disposes one RunSession per run.
 *
 * Exactly one engine `update` handler is registered for the lifetime of the app; there is no
 * second requestAnimationFrame loop.
 */
import { detailForQuality, setDetailLevel } from '../art/Detail';
import { setShaderDetail } from '../art/ShaderDetail';
import { DRESSING_DEBUG } from '../world/SetDressing';
import { Application, FILLMODE_FILL_WINDOW, RESOLUTION_AUTO, type CameraComponent, type Entity } from 'playcanvas';
import { DIFFICULTIES, type DifficultyId } from '../config/difficulty';
import { TIMING } from '../config/timing';
import { FIRST_RUN_SEED_LABEL } from '../config/world';
import { parseSeedInput, randomSeed } from '../math/seededRandom';
import { TitleBackdrop } from '../scene/TitleBackdrop';
import { EventBus } from './EventBus';
import type { GameEvents } from './events';
import { GameLoop } from './GameLoop';
import { InputManager } from './InputManager';
import { buildBindings } from './InputState';
import { PhaseMachine, type GamePhase, type Overlay } from './PhaseMachine';
import { ResourceScope, scopeStats } from './ResourceScope';
import { RunSession, runSessionStats, type RunConfig } from './RunSession';
import { ScoreStore } from './ScoreStore';
import { SettingsStore, type Settings } from './SettingsStore';
import { backbufferPixelRatio, effectivePixelRatio, QUALITY_PROFILES, renderDebug, setUserRenderScale } from '../scene/RenderQuality';
import { setGeoAudit } from '../art/Detail';
import { DynamicResolution } from '../scene/DynamicResolution';
import { FxSystem } from '../fx/FxSystem';
import { FxBatch } from '../fx/FxBatch';
import { browserStorage, type SafeStorage } from './storage';
import { TutorialStore } from './TutorialStore';
import { AudioManager, MENU_MUSIC_LEVEL, type AmbienceSpec } from '../audio/AudioManager';
import type { MusicInputs } from '../audio/MusicDirector';
import { scoreRecord, type RunResults } from './RunResults';
import { EXTRACTION } from '../config/hostility';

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

/**
 * Whether the run's fixed-step simulation (and with it the ACTIVE clock, spec §10.3) may advance:
 * only in an active phase with no overlay (pause / upgrades / map / settings freeze it), pointer
 * captured, tab visible, belt ready — and never during the escape cinematic or the briefing.
 */
export function canSimulate(s: { session: boolean; beltReady: boolean; phase: GamePhase; overlay: Overlay; captured: boolean; hidden: boolean }): boolean {
  const active = s.phase === 'playing' || s.phase === 'extraction';
  return s.session && s.beltReady && active && s.overlay === 'none' && s.captured && !s.hidden;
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

  /** Results of the finished run (victory / defeat screen), null while playing. */
  results: RunResults | null = null;
  /** What happened to the result's score record (debug runs are never saved). */
  scoreOutcome: { saved: boolean; newBest: boolean; debug: boolean } | null = null;
  /** Real seconds into the escape sequence (Skip after 1 s). */
  escapeTime = -1;
  /** Last run configuration (for Restart / Retry Same Seed). */
  lastRun: RunConfig | null = null;
  pauseReason: PauseReason = 'paused';
  /** Set when the browser refused pointer lock; UI shows "Click to resume". */
  lockDenied = false;
  errorMessage = '';
  briefingRemaining = 0;
  /** performance.now() of the previous briefing frame (0 = not in the briefing). */
  private briefingClock = 0;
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
      if (this.session && e.sessionId === this.session.id && this.phases.isActivePhase && this.phase !== 'escape') this.defeatIn = GameApp.DEFEAT_DELAY;
    });
    // Contract (spec §2.2): beacon armed → EXTRACTION_ACTIVE; shuttle boarded → ESCAPE_SEQUENCE.
    // A death already in progress wins (defeat has priority over a same-tick interaction).
    this.bus.on('contractPhase', (e) => {
      if (!this.session || e.sessionId !== this.session.id || this.defeatIn >= 0 || this.session.vitals.dead) return;
      if (e.phase === 'extraction' && this.phase === 'playing') this.phases.transition('extraction');
      else if (e.phase === 'escape' && (this.phase === 'extraction' || this.phase === 'playing')) this.phases.transition('escape');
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
    // The escape sequence is a real-time cinematic: the run (hostiles, clock) stays frozen.
    return canSimulate({ session: this.session !== null, beltReady: this.session?.beltReady ?? false, phase: this.phase, overlay: this.overlay, captured: this.captured, hidden: this.hidden });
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
          setDetailLevel(detailForQuality(this.settings.values.quality));
          setShaderDetail(renderDebug().shaderDetail ?? QUALITY_PROFILES[this.settings.values.quality].shaderDetail);
          this.backdrop = new TitleBackdrop(this.app, this.scope);
          this.backdrop.reducedMotion = this.settings.values.reducedMotion;
          this.backdrop.applyQuality(QUALITY_PROFILES[this.settings.values.quality]);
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
    // QA A/B (test build only): per-cause geometry switches for the chunk 17 audit.
    setGeoAudit(renderDebug().geo);
    DRESSING_DEBUG.vista = renderDebug().vista !== false;
    const app = new Application(this.canvas, {
      // Chunk 17: no multisampled backbuffer. Every preset renders through the HDR CameraFrame with
      // SMAA (RenderQuality.ts); the MSAA backbuffer only cost resolve bandwidth (and on the Low
      // path, 4× geometry raster) — slower than the whole bloom chain on integrated GPUs.
      graphicsDeviceOptions: { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false },
    });
    this.app = app;
    this.scope.add(() => {
      app.destroy();
      this.app = null;
    });
    app.maxDeltaTime = TIMING.maxFrameDelta;
    app.setCanvasFillMode(FILLMODE_FILL_WINDOW);
    app.setCanvasResolution(RESOLUTION_AUTO);
    // Native backbuffer: CSS size × min(devicePixelRatio, preset cap). Re-evaluated on every resize
    // (fullscreen, itch iframe resize) AND on devicePixelRatio changes (browser zoom, moving the
    // window to another monitor), which do not always fire 'resize'.
    this.scope.listen(window, 'resize', () => this.syncPixelRatio());
    this.watchDevicePixelRatio();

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
      this.updateDynamicResolution(realDt);
      if (this.phase === 'briefing') {
        // Wall-clock, not the engine's clamped frame delta (maxFrameDelta 0.1 s): on a slow
        // device (software rendering, ~3–4 fps) the "auto-advances within 7 s" briefing otherwise
        // lasted 20+ s (chunk 17, found when the Medium QA run slowed down).
        const now = performance.now();
        const wall = this.briefingClock > 0 ? Math.min(1, (now - this.briefingClock) / 1000) : realDt;
        this.briefingClock = now;
        this.briefingRemaining -= Math.max(realDt, wall);
        if (this.briefingRemaining <= 0) this.beginPlaying(false);
      } else this.briefingClock = 0;
      if (this.defeatIn >= 0) {
        this.defeatIn -= realDt;
        if (this.defeatIn < 0) this.phases.transition('defeat');
      }
      if (this.phase === 'escape' && this.session && !this.hidden && this.overlay === 'none') {
        this.escapeTime += realDt;
        if (this.session.world.updateEscape(realDt, this.session.contract)) this.phases.transition('victory');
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
      // Audio (spec §13/§14.4): hidden tab → context suspended; menus over a run → gameplay sound
      // stopped and music attenuated (UI cues still play); the escape cinematic and the results
      // keep running for their stings. Music follows the run state every frame.
      this.audio.setHidden(this.hidden);
      this.audio.setPaused(this.session !== null && this.phases.isActivePhase && this.phase !== 'escape' && !sim, this.overlay === 'upgrades' ? 0.6 : MENU_MUSIC_LEVEL);
      this.audio.updateMusic(realDt, this.musicInputs());
      const amb = this.menuAmbience();
      if (amb !== undefined) this.audio.setAmbience(amb);
      const result = this.loop.frame(realDt, sim);
      // §10.1: E at a terminal (in reach) → upgrade overlay, pausing the run from this frame on.
      if (this.session) {
        const req = this.session.terminals.takeRequest();
        if (req) this.openUpgrades();
      }
      // Escape / results: the run is frozen but the belt keeps breathing on real time.
      const ambient = !this.simulating && !this.hidden && (this.phase === 'escape' || this.phase === 'victory' || this.phase === 'defeat' || this.defeatIn >= 0) ? Math.min(0.1, realDt) : 0;
      this.session?.render(result.steps > 0 || this.simulating ? result.alpha : 1, this.simulating ? result.clampedDelta : 0, ambient);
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
    if (to !== 'victory' && to !== 'defeat' && to !== 'escape') {
      this.results = null;
      this.scoreOutcome = null;
    }
    if (to !== 'escape') this.escapeTime = -1;
    switch (to) {
      case 'defeat':
      case 'victory':
        // Simulation stops (not an active phase); results first, then free the mouse.
        this.finishRun(to === 'victory');
        this.input?.releaseCapture();
        this.input?.state.clear();
        break;
      case 'escape':
        // Real-time external cinematic: hostiles frozen, player immune, mouse freed for Skip.
        this.input?.releaseCapture();
        this.input?.state.clear();
        this.escapeTime = 0;
        if (this.session && !this.session.world.startEscape(this.session.contract)) this.phases.transition('victory');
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

  /** Adaptive-music inputs for the current phase (no run: title score; boot/error: silence). */
  musicInputs(): MusicInputs {
    const p = this.phase;
    const session = this.session;
    if (session && (p === 'briefing' || p === 'playing' || p === 'extraction' || p === 'escape' || p === 'victory' || p === 'defeat')) return session.musicInputs(p);
    const phase: MusicInputs['phase'] = p === 'title' ? 'title' : 'none';
    return { phase, band: 0, tier: 0, encounter: 'none', extraction: 'dormant', countdown: 0, flying: false, engaged: 0, dead: false };
  }

  /** Ambience outside active play (title / briefing / escape / results); undefined = the run drives it. */
  private menuAmbience(): AmbienceSpec | null | undefined {
    switch (this.phase) {
      case 'title':
      case 'briefing': return { bed: null, bedLevel: 0, drone: 0.45, sun: 0.4 };
      case 'escape': return { bed: null, bedLevel: 0, drone: 0.9, sun: 0.8 };
      case 'victory':
      case 'defeat': return { bed: null, bedLevel: 0, drone: 0.35, sun: 0.2 };
      case 'playing':
      case 'extraction': return undefined;
      default: return null;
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
    // Geometric detail follows the quality preset; fixed for the whole contract (High = 'high').
    setDetailLevel(detailForQuality(this.settings.values.quality));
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

  /** Results + score record (once per finished run; debug/test runs never save). */
  private finishRun(victory: boolean): void {
    const s = this.session;
    if (!s || this.results) return;
    this.results = s.results(victory);
    const debug = this.debugRun || s.debugUsed;
    const r = this.scores.submit(scoreRecord(this.results), { debug });
    this.scoreOutcome = { ...r, debug };
    s.playSting(victory);
    if (victory) this.tutorial.markFirstRunComplete();
  }

  /** Skip the escape sequence (allowed after 1 s, spec §9.2). */
  skipEscape(): boolean {
    if (this.phase !== 'escape' || this.escapeTime < EXTRACTION.escapeSkipAfterSeconds) return false;
    return this.phases.transition('victory');
  }

  /** Results → a new contract on a NEW belt (fresh random seed, same difficulty). */
  newBelt(): void {
    if (this.phase !== 'victory' && this.phase !== 'defeat') return;
    const difficulty = this.lastRun?.difficulty ?? this.settings.values.lastDifficulty;
    const seed = randomSeed();
    const config: RunConfig = { seed, seedLabel: String(seed), difficulty };
    this.lastRun = config;
    this.createSession(config);
    this.briefingRemaining = TIMING.briefingSeconds;
    if (!this.phases.transition('briefing')) this.disposeSession();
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
    if (this.phase === 'escape') {
      this.view?.sync();
      return;
    }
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
    if (this.phases.isActivePhase && this.overlay === 'none' && this.phase !== 'escape') {
      this.pauseReason = 'paused';
      this.phases.openOverlay('pause');
    }
  }

  private onSystemKey(code: string, ev: KeyboardEvent): void {
    if (code === 'F3') {
      this.diagnostics?.toggle();
      return;
    }
    if (this.phase === 'escape' && (code === 'Escape' || code === 'Space' || code === 'Enter' || code === 'NumpadEnter' || code === 'KeyE')) {
      ev.preventDefault();
      this.skipEscape();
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
    setUserRenderScale(s.renderScale);
    if (app && (changed.includes('quality') || changed.includes('renderScale'))) this.syncPixelRatio();
    if (changed.includes('renderScale') && !changed.includes('quality')) this.backdrop?.applyQuality(QUALITY_PROFILES[s.quality]);
    if (changed.includes('quality')) {
      this.dynRes.reset();
      this.session?.world.postFx.setDynamicScale(1);
      const profile = QUALITY_PROFILES[s.quality];
      FxBatch.budgetScale = profile.fxBudget;
      FxSystem.sporeScale = profile.atmosphere.spores;
      setShaderDetail(renderDebug().shaderDetail ?? profile.shaderDetail);
      this.backdrop?.applyQuality(profile);
    }
    if (this.backdrop) this.backdrop.reducedMotion = s.reducedMotion;
    // Remapped keys (§4.1): the live InputState uses them at once; hints read them every frame.
    if (changed.includes('bindings')) this.input?.state.setBindings(buildBindings(s.bindings));
    this.audio.setVolumes(s.muted ? 0 : s.masterVolume, s.musicVolume, s.sfxVolume);
    this.session?.applySettings(s);
    this.view?.sync();
  }

  private readonly dynRes = new DynamicResolution();

  /**
   * Dynamic resolution (chunk 17) on Medium / High during active play: lowers the 3D scale below
   * the preset only under sustained slow frames (integrated GPUs) and recovers. Off on Low, while
   * paused / in menus, and in the deterministic test build unless a QA override enables it.
   */
  private updateDynamicResolution(dt: number): void {
    const q = this.settings.values.quality;
    const allowed = q !== 'low' && (!__SPOREFALL_TEST_HOOKS__ || renderDebug().dynamicResolution === true);
    if (!allowed || !this.session || !this.simulating) {
      if (!allowed && this.dynRes.scale !== 1) {
        this.dynRes.reset();
        this.session?.world.postFx.setDynamicScale(1);
      }
      return;
    }
    this.dynRes.update(dt);
    this.session.world.postFx.setDynamicScale(this.dynRes.scale); // no-op unless it changed
  }

  /** Backbuffer pixel ratio = min(devicePixelRatio, preset cap); resize the canvas to CSS × that. */
  private syncPixelRatio(): void {
    const app = this.app;
    if (!app) return;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const ratio = backbufferPixelRatio(this.settings.values.quality, dpr);
    if (app.graphicsDevice.maxPixelRatio !== ratio) app.graphicsDevice.maxPixelRatio = ratio;
    app.resizeCanvas();
  }

  private watchDevicePixelRatio(): void {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    let mq: MediaQueryList | null = null;
    const onChange = () => {
      this.syncPixelRatio();
      arm();
    };
    const arm = () => {
      mq?.removeEventListener('change', onChange);
      mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      mq.addEventListener('change', onChange, { once: true });
    };
    arm();
    this.scope.add(() => mq?.removeEventListener('change', onChange));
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

  /** Render settings in effect (diagnostics / tests / chunk 13 settings UI). */
  renderState(): { quality: string; pixelRatio: number; backbufferRatio: number; sceneScale: number; dynamicScale: number; aa: string; post: boolean; bloom: boolean; postFailure: string | null; titlePost: boolean; fxBudget: number; night: number; shadowResolution: number; cascades: number; drawCalls: number; titleBuildMs: number; titleTriangles: number; telegraphContrast: string } {
    const w = this.session?.world;
    const sun = w?.lighting.sun.light;
    const st = this.app?.stats;
    return {
      drawCalls: st?.drawCalls.total ?? 0,
      titleBuildMs: this.backdrop?.buildMs ?? -1,
      titleTriangles: this.backdrop?.triangles ?? 0,
      quality: this.settings.values.quality,
      // Effective 3D pixel ratio (backbuffer ratio × 3D scale in the HDR frame).
      pixelRatio: effectivePixelRatio(this.settings.values.quality, this.settings.values.renderScale, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1),
      backbufferRatio: this.app?.graphicsDevice.maxPixelRatio ?? 0,
      sceneScale: (w?.postFx ?? this.backdrop?.postFx)?.sceneScale ?? 1,
      dynamicScale: this.dynRes.scale,
      aa: (w?.postFx ?? this.backdrop?.postFx)?.aa ?? 'none',
      // `post` = bloom chain on (Medium / High); the HDR frame (AA, tone mapping) runs on every preset.
      post: w ? w.postFx.bloom : false,
      bloom: w ? w.postFx.bloom : (this.backdrop?.postFx?.bloom ?? false),
      postFailure: w?.postFx.failure ?? this.backdrop?.postFx?.failure ?? null,
      titlePost: this.backdrop?.postFx?.bloom ?? false,
      fxBudget: FxBatch.budgetScale,
      night: w?.lighting.night ?? 0,
      shadowResolution: sun?.shadowResolution ?? 0,
      cascades: sun?.numCascades ?? 0,
      telegraphContrast: w?.telegraphContrast ?? 'none',
    };
  }

  /**
   * Chunk 17 render audit: triangles and mesh instances in enabled layers drawn by enabled cameras
   * (visible, enabled entities; instanced draws × instance count; index-range draws by count).
   * Not frustum-culled and without shadow passes: a scene-content metric, not a GPU counter (the
   * engine's own triangle counter is 0 in non-profiler builds). Plus the canvas backbuffer vs CSS
   * size and devicePixelRatio (resolution audit).
   */
  sceneStats(): { triangles: number; meshInstances: number; shaders: number; shaderNames: string[]; canvas: { width: number; height: number; cssWidth: number; cssHeight: number; dpr: number } } {
    const app = this.app;
    let triangles = 0;
    let meshInstances = 0;
    if (app) {
      const seen = new Set<unknown>();
      const camLayers = new Set<number>();
      for (const cam of app.root.findComponents('camera') as CameraComponent[]) {
        if (cam.enabled && cam.entity.enabled) for (const id of cam.layers) camLayers.add(id);
      }
      for (const layer of app.scene.layers.layerList) {
        if (!layer.enabled || !camLayers.has(layer.id) || seen.has(layer)) continue;
        seen.add(layer);
        for (const mi of layer.meshInstances) {
          if (!mi.visible || !mi.node || !(mi.node as Entity).enabled) continue;
          const prim = mi.mesh?.primitive?.[0];
          if (!prim) continue;
          const inst = mi.instancingCount > 0 ? mi.instancingCount : mi.instancingData ? 0 : 1;
          triangles += Math.floor(prim.count / 3) * inst;
          meshInstances++;
        }
      }
    }
    const c = this.canvas;
    return {
      triangles,
      meshInstances,
      // Shader programs created so far (each = a compile + link; first-use hitch probe).
      shaders: app?.graphicsDevice.shaders.length ?? 0,
      shaderNames: (app?.graphicsDevice.shaders ?? []).slice(-6).map((sh) => sh.name),
      canvas: { width: c.width, height: c.height, cssWidth: c.clientWidth, cssHeight: c.clientHeight, dpr: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1 },
    };
  }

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
      audio: this.audioSnapshot(),
    };
  }

  /** Audio diagnostics (tests / F3). */
  audioSnapshot() {
    const a = this.audio;
    const g = a.musicGains;
    return {
      state: a.state, contextsCreated: a.contextsCreated, voices: a.activeVoices, loops: a.activeLoops, played: a.played, paused: a.isPaused, hidden: a.isHidden, dropped: a.dropped, stolen: a.stolen,
      ambience: a.ambienceIds, render: { progress: a.renderProgress, jobs: a.jobsTotal, workerMs: Math.round(a.renderMs), maxIngestMs: a.maxIngestMs, readyMs: a.readyAt >= 0 ? Math.round(a.readyAt - a.unlockedAt) : -1 },
      music: { state: a.musicState, stems: a.stemsReady, gains: { ...g }, transitions: a.director.transitions, menuLevel: a.musicMenuLevel, ornaments: a.ornamentsPlayed, stings: a.stingsPlayed, ducks: a.musicDucks },
      limiterDb: a.limiterReduction,
      bus: a.busGains,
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
