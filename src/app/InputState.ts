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

const PUNCTUATION: Readonly<Record<string, string>> = {
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '\\',
};

/** Human-readable label for an input code (for hints / How to Play / Settings). */
export function codeLabel(code: InputCode): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  if (code.startsWith('Arrow')) return code.slice(5);
  const p = PUNCTUATION[code];
  if (p) return p;
  switch (code) {
    case 'Mouse0': return 'LMB';
    case 'Mouse1': return 'MMB';
    case 'Mouse2': return 'RMB';
    case 'Mouse3': return 'Mouse 4';
    case 'Mouse4': return 'Mouse 5';
    case 'WheelUp': return 'Wheel Up';
    case 'WheelDown': return 'Wheel Down';
    case 'ShiftLeft': case 'ShiftRight': return 'Shift';
    case 'ControlLeft': case 'ControlRight': return 'Ctrl';
    case 'AltLeft': case 'AltRight': return 'Alt';
    case 'CapsLock': return 'Caps Lock';
    case 'Space': return 'Space';
    case 'Tab': return 'Tab';
    case 'Enter': return 'Enter';
    case 'Backspace': return 'Backspace';
    default: return code;
  }
}

// ---------------------------------------------------------------- remappable bindings (§4.1, §11.5)

/** Actions the player may rebind (spec §4.1: movement, jump, dash, reload, interact, sprint, mining, fire). */
export const REMAPPABLE_ACTIONS = ['moveForward', 'moveBack', 'moveLeft', 'moveRight', 'jump', 'sprint', 'dash', 'reload', 'interact', 'fire', 'mine'] as const;
export type RemappableAction = (typeof REMAPPABLE_ACTIONS)[number];
/** One primary input code per remappable action (persisted in settings). */
export type BindingMap = Readonly<Record<RemappableAction, InputCode>>;

export const DEFAULT_BINDING_MAP: BindingMap = Object.freeze(Object.fromEntries(REMAPPABLE_ACTIONS.map((a) => [a, DEFAULT_BINDINGS[a][0] as string])) as Record<RemappableAction, InputCode>);

/**
 * Codes that can never be assigned: Esc (pause / pointer lock — never trapped), Tab (map), F-keys
 * (browser + diagnostics), weapon slots 1–3 and the wheel (weapon switching), Enter (menus).
 */
const RESERVED_CODES = new Set(['Escape', 'Tab', 'Enter', 'NumpadEnter', 'Digit1', 'Digit2', 'Digit3', 'WheelUp', 'WheelDown', 'MetaLeft', 'MetaRight', 'ContextMenu']);
const BINDABLE = /^(Key[A-Z]|Digit[0-9]|Numpad[0-9A-Za-z]+|Arrow(Up|Down|Left|Right)|Shift(Left|Right)|Control(Left|Right)|Alt(Left|Right)|Space|CapsLock|Backspace|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|IntlBackslash|Semicolon|Quote|Comma|Period|Slash|Mouse[0-4])$/;

export function isBindableCode(code: unknown): code is InputCode {
  return typeof code === 'string' && BINDABLE.test(code) && !RESERVED_CODES.has(code);
}

/** Left/right variants of a modifier count as the same physical binding. */
function sameKey(a: InputCode, b: InputCode): boolean {
  if (a === b) return true;
  const base = (c: string) => c.replace(/(Left|Right)$/, '');
  return /^(Shift|Control|Alt)(Left|Right)$/.test(a) && /^(Shift|Control|Alt)(Left|Right)$/.test(b) && base(a) === base(b);
}

/** Validate a stored binding map: unknown/reserved codes and duplicates fall back to defaults. */
export function sanitizeBindingMap(raw: unknown): BindingMap {
  const src = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out = {} as Record<RemappableAction, InputCode>;
  for (const a of REMAPPABLE_ACTIONS) out[a] = isBindableCode(src[a]) ? src[a] : DEFAULT_BINDING_MAP[a];
  if (bindingConflicts(out).length > 0) return DEFAULT_BINDING_MAP;
  return out;
}

/** Pairs of actions sharing one key (always empty for a sanitised map). */
export function bindingConflicts(map: Readonly<Record<RemappableAction, InputCode>>): [RemappableAction, RemappableAction][] {
  const out: [RemappableAction, RemappableAction][] = [];
  for (let i = 0; i < REMAPPABLE_ACTIONS.length; i++) {
    for (let j = i + 1; j < REMAPPABLE_ACTIONS.length; j++) {
      const a = REMAPPABLE_ACTIONS[i]!, b = REMAPPABLE_ACTIONS[j]!;
      if (sameKey(map[a], map[b])) out.push([a, b]);
    }
  }
  return out;
}

export interface AssignResult {
  readonly map: BindingMap;
  /** The action that previously used the new key; it receives `action`'s old key (swap). */
  readonly swapped: RemappableAction | null;
  readonly rejected: 'reserved' | null;
}

/** Assign `code` to `action`; a conflicting action swaps to the old key so nothing is left unbound. */
export function assignBinding(map: BindingMap, action: RemappableAction, code: InputCode): AssignResult {
  if (!isBindableCode(code)) return { map, swapped: null, rejected: 'reserved' };
  const next = { ...map } as Record<RemappableAction, InputCode>;
  const old = next[action];
  let swapped: RemappableAction | null = null;
  for (const other of REMAPPABLE_ACTIONS) {
    if (other !== action && sameKey(next[other], code)) {
      next[other] = old;
      swapped = other;
    }
  }
  next[action] = code;
  return { map: next, swapped, rejected: null };
}

/** Full runtime bindings: defaults with the remappable actions replaced (Shift keeps both sides). */
export function buildBindings(map: BindingMap): Bindings {
  const out = { ...DEFAULT_BINDINGS } as Record<Action, readonly InputCode[]>;
  for (const a of REMAPPABLE_ACTIONS) {
    const code = map[a];
    const pair = /^(Shift|Control|Alt)(Left|Right)$/.exec(code);
    out[a] = pair ? [`${pair[1]}Left`, `${pair[1]}Right`] : [code];
  }
  return out;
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
