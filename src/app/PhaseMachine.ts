/**
 * Game phase + overlay state machine with guarded transitions (spec §2.2, §14.3).
 *
 * Phases: boot → loading → title → briefing → playing → extraction → escape → victory,
 * death from playing/extraction → defeat, any → error.
 * Overlays are modal substates; `pause`, `upgrades`, `map` only exist during active play.
 */

export type GamePhase =
  | 'boot' | 'loading' | 'title' | 'briefing' | 'playing'
  | 'extraction' | 'escape' | 'victory' | 'defeat' | 'error';

export type Overlay = 'none' | 'pause' | 'upgrades' | 'map' | 'settings' | 'credits' | 'howTo' | 'newRun';

/** Phases in which the run simulation can advance (when no overlay is open). */
export const ACTIVE_PHASES: ReadonlySet<GamePhase> = new Set(['playing', 'extraction', 'escape']);
/** Phases in which a RunSession exists. */
export const RUN_PHASES: ReadonlySet<GamePhase> = new Set(['briefing', 'playing', 'extraction', 'escape', 'victory', 'defeat']);

const PHASE_TRANSITIONS: Readonly<Record<GamePhase, readonly GamePhase[]>> = {
  boot: ['loading'],
  loading: ['title'],
  title: ['briefing', 'loading'],
  briefing: ['playing', 'title'],
  // playing → playing is a restart (new RunSession).
  playing: ['playing', 'extraction', 'defeat', 'title'],
  extraction: ['playing', 'escape', 'defeat', 'title'],
  escape: ['playing', 'victory', 'title'],
  victory: ['playing', 'briefing', 'title'],
  defeat: ['playing', 'briefing', 'title'],
  error: ['loading'],
};

/** Which overlays may be opened in which phases. */
const OVERLAY_PHASES: Readonly<Record<Exclude<Overlay, 'none'>, ReadonlySet<GamePhase>>> = {
  pause: new Set(['playing', 'extraction', 'escape']),
  upgrades: new Set(['playing', 'extraction']),
  map: new Set(['playing', 'extraction']),
  settings: new Set(['title', 'playing', 'extraction', 'escape', 'victory', 'defeat']),
  howTo: new Set(['title', 'playing', 'extraction', 'escape']),
  credits: new Set(['title', 'victory', 'defeat']),
  newRun: new Set(['title']),
};

/** Overlays that may be opened from another overlay (sub-menus), mapped to allowed parents. */
const OVERLAY_PARENTS: Readonly<Partial<Record<Overlay, ReadonlySet<Overlay>>>> = {
  settings: new Set(['none', 'pause']),
  howTo: new Set(['none', 'pause']),
  credits: new Set(['none']),
  newRun: new Set(['none']),
  pause: new Set(['none', 'map', 'upgrades']),
  map: new Set(['none']),
  upgrades: new Set(['none']),
};

export interface PhaseChange {
  readonly from: GamePhase;
  readonly to: GamePhase;
}

export interface OverlayChange {
  readonly from: Overlay;
  readonly to: Overlay;
}

export class PhaseMachine {
  private _phase: GamePhase = 'boot';
  private _overlay: Overlay = 'none';
  /** Overlay to return to when a sub-overlay closes (e.g. settings opened from pause). */
  private overlayStack: Overlay[] = [];
  /** Rejected transitions (diagnostic / tests). */
  rejected = 0;
  private readonly phaseListeners = new Set<(c: PhaseChange) => void>();
  private readonly overlayListeners = new Set<(c: OverlayChange) => void>();

  get phase(): GamePhase {
    return this._phase;
  }

  get overlay(): Overlay {
    return this._overlay;
  }

  get isActivePhase(): boolean {
    return ACTIVE_PHASES.has(this._phase);
  }

  /** True when gameplay may advance (ignoring capture/visibility which GameApp checks). */
  get simulationAllowed(): boolean {
    return this.isActivePhase && this._overlay === 'none';
  }

  canTransition(to: GamePhase): boolean {
    if (to === 'error') return this._phase !== 'error';
    return PHASE_TRANSITIONS[this._phase].includes(to);
  }

  /** Attempt a phase change. Clears overlays. Returns false (and counts) if not allowed. */
  transition(to: GamePhase): boolean {
    if (!this.canTransition(to)) {
      this.rejected++;
      return false;
    }
    const from = this._phase;
    this._phase = to;
    this.setOverlayInternal('none');
    this.overlayStack = [];
    for (const l of [...this.phaseListeners]) l({ from, to });
    return true;
  }

  canOpenOverlay(overlay: Overlay): boolean {
    if (overlay === 'none') return true;
    if (overlay === this._overlay) return false;
    if (!OVERLAY_PHASES[overlay].has(this._phase)) return false;
    const parents = OVERLAY_PARENTS[overlay];
    return parents ? parents.has(this._overlay) : this._overlay === 'none';
  }

  /** Open an overlay on top of the current one (remembering it for `closeOverlay`). */
  openOverlay(overlay: Overlay): boolean {
    if (overlay === 'none') return this.closeAllOverlays();
    if (!this.canOpenOverlay(overlay)) {
      this.rejected++;
      return false;
    }
    // Pause replaces map/upgrades rather than stacking on them.
    if (overlay === 'pause' && (this._overlay === 'map' || this._overlay === 'upgrades')) {
      this.overlayStack = [];
    } else if (this._overlay !== 'none') {
      this.overlayStack.push(this._overlay);
    }
    this.setOverlayInternal(overlay);
    return true;
  }

  /** Close the current overlay, returning to its parent overlay (or none). */
  closeOverlay(): boolean {
    if (this._overlay === 'none') return false;
    const parent = this.overlayStack.pop() ?? 'none';
    this.setOverlayInternal(parent);
    return true;
  }

  closeAllOverlays(): boolean {
    if (this._overlay === 'none') return false;
    this.overlayStack = [];
    this.setOverlayInternal('none');
    return true;
  }

  /** The overlay beneath the current one, if any. */
  get parentOverlay(): Overlay {
    return this.overlayStack[this.overlayStack.length - 1] ?? 'none';
  }

  onPhase(listener: (c: PhaseChange) => void): () => void {
    this.phaseListeners.add(listener);
    return () => this.phaseListeners.delete(listener);
  }

  onOverlay(listener: (c: OverlayChange) => void): () => void {
    this.overlayListeners.add(listener);
    return () => this.overlayListeners.delete(listener);
  }

  private setOverlayInternal(next: Overlay): void {
    if (next === this._overlay) return;
    const from = this._overlay;
    this._overlay = next;
    for (const l of [...this.overlayListeners]) l({ from, to: next });
  }
}
