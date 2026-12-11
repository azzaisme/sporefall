/**
 * Pure input state (spec §4.1, §14.4). No DOM access: the DOM binder (InputManager) feeds raw
 * events in, the simulation consumes one snapshot per fixed tick.
 *
 * Semantics:
 *  - Game input is accepted only while captured (pointer lock held, or simulated in test builds).
 *  - Edge events (pressed/released) accumulate until the next tick consumes them, exactly once.
 *    A press+release inside one frame is still delivered as `pressed` (no lost quick taps).
 *  - Mouse deltas accumulate between ticks and are delivered once, in full, to the next tick.
 *  - Mouse buttons physically down at the moment capture is acquired are suppressed until released,
 *    so the click that acquires pointer lock never fires the weapon.
 *  - `clear()` (blur, capture loss, pause) drops held keys, edges and deltas.
 */

export type Action =
  | 'moveForward' | 'moveBack' | 'moveLeft' | 'moveRight'
  | 'jump' | 'sprint' | 'dash' | 'reload' | 'interact'
  | 'fire' | 'mine'
  | 'weapon1' | 'weapon2' | 'weapon3' | 'weaponNext' | 'weaponPrev'
  | 'map';

export const ACTIONS: readonly Action[] = [
  'moveForward', 'moveBack', 'moveLeft', 'moveRight', 'jump', 'sprint', 'dash', 'reload', 'interact',
  'fire', 'mine', 'weapon1', 'weapon2', 'weapon3', 'weaponNext', 'weaponPrev', 'map',
];

/** Input codes are KeyboardEvent.code values plus 'Mouse0'..'Mouse4', 'WheelUp', 'WheelDown'. */
export type InputCode = string;
export type Bindings = Readonly<Record<Action, readonly InputCode[]>>;

/** Default controls (spec §4.1). */
export const DEFAULT_BINDINGS: Bindings = {
  moveForward: ['KeyW'],
  moveBack: ['KeyS'],
  moveLeft: ['KeyA'],
  moveRight: ['KeyD'],
  jump: ['Space'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  dash: ['KeyQ'],
  reload: ['KeyR'],
  interact: ['KeyE'],
  fire: ['Mouse0'],
  mine: ['Mouse2'],
  weapon1: ['Digit1'],
  weapon2: ['Digit2'],
  weapon3: ['Digit3'],
  weaponNext: ['WheelDown'],
  weaponPrev: ['WheelUp'],
  map: ['Tab'],
};

/** Human-readable label for an input code (for hints / How to Play). */
export function codeLabel(code: InputCode): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  switch (code) {
    case 'Mouse0': return 'LMB';
    case 'Mouse1': return 'MMB';
    case 'Mouse2': return 'RMB';
    case 'WheelUp': return 'Wheel Up';
    case 'WheelDown': return 'Wheel Down';
    case 'ShiftLeft': case 'ShiftRight': return 'Shift';
    case 'Space': return 'Space';
    case 'Tab': return 'Tab';
    default: return code;
  }
}

export interface InputSnapshot {
  /** Actions held at the time of the tick. */
  readonly held: ReadonlySet<Action>;
  /** Actions pressed since the previous tick (edge, delivered once). */
  readonly pressed: ReadonlySet<Action>;
  /** Actions released since the previous tick (edge, delivered once). */
  readonly released: ReadonlySet<Action>;
  /** Raw accumulated mouse movement in pixels since the previous tick. */
  readonly lookX: number;
  readonly lookY: number;
  /** held OR pressed: true for any action that was down at any time since the last tick. */
  down(action: Action): boolean;
}

/** Per-event cap on pointer-lock mouse deltas, guarding against known browser spikes. */
export const MAX_MOUSE_EVENT_DELTA = 600;

class Snapshot implements InputSnapshot {
  held = new Set<Action>();
  pressed = new Set<Action>();
  released = new Set<Action>();
  lookX = 0;
  lookY = 0;
  down(action: Action): boolean {
    return this.held.has(action) || this.pressed.has(action);
  }
}

export class InputState {
  private codeToActions = new Map<InputCode, Action[]>();
  private bindings: Bindings;
  private _captured = false;

  /** Codes currently held that count for gameplay. */
  private readonly heldCodes = new Set<InputCode>();
  /** Mouse buttons physically down (tracked even when not captured). */
  private readonly physicalButtons = new Set<number>();
  /** Mouse buttons suppressed until their next release. */
  private readonly suppressedButtons = new Set<number>();

  private readonly pendingPressed = new Set<Action>();
  private readonly pendingReleased = new Set<Action>();
  private lookX = 0;
  private lookY = 0;
  private readonly snapshot = new Snapshot();

  /** Diagnostic counters. */
  ticksConsumed = 0;
  suppressedClicks = 0;

  constructor(bindings: Bindings = DEFAULT_BINDINGS) {
    this.bindings = bindings;
    this.rebuild();
  }

  get captured(): boolean {
    return this._captured;
  }

  setBindings(bindings: Bindings): void {
    this.bindings = bindings;
    this.rebuild();
    this.clear();
  }

  getBindings(): Bindings {
    return this.bindings;
  }

  private rebuild(): void {
    this.codeToActions.clear();
    for (const action of ACTIONS) {
      for (const code of this.bindings[action]) {
        const list = this.codeToActions.get(code) ?? [];
        list.push(action);
        this.codeToActions.set(code, list);
      }
    }
  }

  isBound(code: InputCode): boolean {
    return this.codeToActions.has(code);
  }

  /** Capture acquired or lost. Acquiring suppresses mouse buttons that are already down. */
  setCaptured(captured: boolean): void {
    if (captured === this._captured) return;
    this._captured = captured;
    this.clear();
    if (captured) {
      for (const b of this.physicalButtons) {
        this.suppressedButtons.add(b);
        this.suppressedClicks++;
      }
    }
  }

  /** Drop all held state, pending edges and mouse deltas (blur, pause, capture change). */
  clear(): void {
    this.heldCodes.clear();
    this.pendingPressed.clear();
    this.pendingReleased.clear();
    this.lookX = 0;
    this.lookY = 0;
  }

  /** Full reset including physical mouse tracking (window blur: we will not see the mouseup). */
  clearAll(): void {
    this.clear();
    this.physicalButtons.clear();
    this.suppressedButtons.clear();
  }

  keyDown(code: InputCode, repeat = false): void {
    if (repeat || !this._captured) return;
    this.press(code);
  }

  keyUp(code: InputCode): void {
    this.release(code);
  }

  mouseDown(button: number): void {
    this.physicalButtons.add(button);
    if (!this._captured) return;
    if (this.suppressedButtons.has(button)) return;
    this.press(`Mouse${button}`);
  }

  mouseUp(button: number): void {
    this.physicalButtons.delete(button);
    if (this.suppressedButtons.delete(button)) return;
    this.release(`Mouse${button}`);
  }

  /** Wheel produces instantaneous press+release edges. */
  wheel(deltaY: number): void {
    if (!this._captured || deltaY === 0 || !Number.isFinite(deltaY)) return;
    const code = deltaY < 0 ? 'WheelUp' : 'WheelDown';
    const actions = this.codeToActions.get(code);
    if (!actions) return;
    for (const a of actions) {
      this.pendingPressed.add(a);
      this.pendingReleased.add(a);
    }
  }

  mouseMove(dx: number, dy: number): void {
    if (!this._captured) return;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    this.lookX += Math.max(-MAX_MOUSE_EVENT_DELTA, Math.min(MAX_MOUSE_EVENT_DELTA, dx));
    this.lookY += Math.max(-MAX_MOUSE_EVENT_DELTA, Math.min(MAX_MOUSE_EVENT_DELTA, dy));
  }

  private press(code: InputCode): void {
    if (this.heldCodes.has(code)) return;
    this.heldCodes.add(code);
    const actions = this.codeToActions.get(code);
    if (!actions) return;
    for (const a of actions) {
      // Only an edge if no other code bound to the same action was already held.
      if (!this.actionHeldExcept(a, code)) this.pendingPressed.add(a);
    }
  }

  private release(code: InputCode): void {
    if (!this.heldCodes.delete(code)) return;
    const actions = this.codeToActions.get(code);
    if (!actions) return;
    for (const a of actions) {
      if (!this.actionHeldExcept(a, code)) this.pendingReleased.add(a);
    }
  }

  private actionHeldExcept(action: Action, exceptCode: InputCode): boolean {
    for (const c of this.bindings[action]) if (c !== exceptCode && this.heldCodes.has(c)) return true;
    return false;
  }

  /** Is an action currently held (frame-rate query for render-only uses). */
  isHeld(action: Action): boolean {
    for (const c of this.bindings[action]) if (this.heldCodes.has(c)) return true;
    return false;
  }

  /**
   * Consume input for one fixed tick. Edges and look deltas are delivered exactly once; subsequent
   * ticks in the same frame see empty edges and zero look. The returned object is reused.
   */
  consumeTick(): InputSnapshot {
    const s = this.snapshot;
    s.held.clear();
    for (const action of ACTIONS) if (this.isHeld(action)) s.held.add(action);
    s.pressed.clear();
    for (const a of this.pendingPressed) s.pressed.add(a);
    s.released.clear();
    for (const a of this.pendingReleased) s.released.add(a);
    s.lookX = this.lookX;
    s.lookY = this.lookY;
    this.pendingPressed.clear();
    this.pendingReleased.clear();
    this.lookX = 0;
    this.lookY = 0;
    this.ticksConsumed++;
    return s;
  }

  /** Pending (unconsumed) look delta, for diagnostics. */
  get pendingLook(): { x: number; y: number } {
    return { x: this.lookX, y: this.lookY };
  }

  get heldCount(): number {
    return this.heldCodes.size;
  }
}
