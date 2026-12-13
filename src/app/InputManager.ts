/**
 * DOM input binder (spec §4.1, §14.4). Attaches the single set of global listeners for the
 * lifetime of the GameApp (owned by its ResourceScope), forwards raw events into the pure
 * InputState and reports capture/focus changes to the app.
 *
 * Pointer lock is requested only from trusted user gestures (`requestCapture` is called from click
 * / keydown handlers). `pointerlockchange` and `pointerlockerror` are both handled; the app shows
 * "Click to resume" when the browser denies the lock.
 */
import { InputState } from './InputState';
import { isBench } from '../debug/Bench';
import type { ResourceScope } from './ResourceScope';

export interface InputCallbacks {
  onCaptureChange(captured: boolean): void;
  onCaptureError(): void;
  /** Window blur or document hidden. */
  onFocusLost(reason: 'blur' | 'hidden'): void;
  /** Keys handled by the app regardless of capture (Escape, F3, Tab, Enter...). */
  onSystemKey(code: string, ev: KeyboardEvent): void;
  /** Whether the browser context menu should be suppressed right now (during play). */
  shouldBlockContextMenu(): boolean;
}

/** Keys whose browser default is prevented while captured (scrolling, focus moves, find...). */
const PREVENT_WHEN_CAPTURED = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Slash', 'Quote', 'Backspace']);
const SYSTEM_KEYS = new Set(['Escape', 'F3', 'Tab', 'Enter', 'NumpadEnter', 'Space']);

export class InputManager {
  readonly state: InputState;
  private simulated = false;
  /** Number of pointer-lock requests and failures (diagnostics). */
  lockRequests = 0;
  lockErrors = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: InputCallbacks,
    scope: ResourceScope,
    state: InputState = new InputState(),
  ) {
    this.state = state;
    const doc = canvas.ownerDocument;
    const win = doc.defaultView ?? window;

    scope.listen(win, 'keydown', (ev) => this.onKeyDown(ev));
    scope.listen(win, 'keyup', (ev) => this.state.keyUp(ev.code));
    scope.listen(doc, 'mousedown', (ev) => this.state.mouseDown(ev.button));
    scope.listen(doc, 'mouseup', (ev) => this.state.mouseUp(ev.button));
    scope.listen(doc, 'mousemove', (ev) => this.state.mouseMove(ev.movementX, ev.movementY));
    scope.listen(win, 'wheel', (ev) => {
      if (this.captured) {
        ev.preventDefault();
        this.state.wheel(ev.deltaY);
      }
    }, { passive: false });
    scope.listen(doc, 'contextmenu', (ev) => {
      if (this.callbacks.shouldBlockContextMenu()) ev.preventDefault();
    });
    scope.listen(doc, 'pointerlockchange', () => this.onLockChange());
    scope.listen(doc, 'pointerlockerror', () => {
      this.lockErrors++;
      this.callbacks.onCaptureError();
    });
    scope.listen(win, 'blur', () => {
      this.state.clearAll();
      this.callbacks.onFocusLost('blur');
    });
    scope.listen(doc, 'visibilitychange', () => {
      if (doc.visibilityState === 'hidden') {
        this.state.clearAll();
        this.callbacks.onFocusLost('hidden');
      }
    });
    scope.add(() => {
      if (doc.pointerLockElement === this.canvas) doc.exitPointerLock();
    });
  }

  /** True while pointer lock is held on the game canvas (or simulated in a test build). */
  get captured(): boolean {
    return this.state.captured;
  }

  get isSimulated(): boolean {
    return this.simulated;
  }

  /** Request pointer lock. Must be called from a trusted user gesture handler. */
  requestCapture(): void {
    if (this.simulated) return;
    // Benchmark mode (#bench) runs on touch devices without pointer lock: emulate the capture.
    if (isBench()) {
      this.simulated = true;
      this.state.setCaptured(true);
      this.callbacks.onCaptureChange(true);
      return;
    }
    const doc = this.canvas.ownerDocument;
    if (doc.pointerLockElement === this.canvas) {
      this.state.setCaptured(true);
      this.callbacks.onCaptureChange(true);
      return;
    }
    this.lockRequests++;
    try {
      const result: unknown = this.canvas.requestPointerLock();
      if (result instanceof Promise) {
        result.catch(() => {
          this.lockErrors++;
          this.callbacks.onCaptureError();
        });
      }
    } catch {
      this.lockErrors++;
      this.callbacks.onCaptureError();
    }
  }

  /** Release pointer lock (e.g. when leaving gameplay for a menu). */
  releaseCapture(): void {
    const doc = this.canvas.ownerDocument;
    if (this.simulated) {
      // Never leave a real lock behind the emulation (test builds only).
      if (doc.pointerLockElement === this.canvas) doc.exitPointerLock();
      this.simulateCapture(false);
      return;
    }
    if (doc.pointerLockElement === this.canvas) doc.exitPointerLock();
    else if (this.state.captured) {
      this.state.setCaptured(false);
      this.callbacks.onCaptureChange(false);
    }
  }

  /**
   * Test builds only: emulate pointer lock being acquired/lost, for headless browsers where real
   * pointer lock is unavailable. Compiled out of production (`__SPOREFALL_TEST_HOOKS__` is false).
   */
  simulateCapture(on: boolean): void {
    if (!__SPOREFALL_TEST_HOOKS__) return;
    if (on === this.state.captured && on === this.simulated) return;
    this.simulated = on;
    this.state.setCaptured(on);
    this.callbacks.onCaptureChange(on);
  }

  private onLockChange(): void {
    const doc = this.canvas.ownerDocument;
    const locked = doc.pointerLockElement === this.canvas;
    if (this.simulated) {
      // Test builds: a real lock that arrives after the emulation took over becomes the real
      // capture (no state change: already captured), so a later release exits the real lock.
      if (locked) this.simulated = false;
      return;
    }
    if (locked === this.state.captured) return;
    this.state.setCaptured(locked);
    this.callbacks.onCaptureChange(locked);
  }

  private onKeyDown(ev: KeyboardEvent): void {
    if (this.captured && (PREVENT_WHEN_CAPTURED.has(ev.code) || ev.code === 'F3')) ev.preventDefault();
    if (ev.code === 'F3') ev.preventDefault();
    if (SYSTEM_KEYS.has(ev.code) && !ev.repeat) this.callbacks.onSystemKey(ev.code, ev);
    // In simulated capture there is no browser-owned Escape; emulate the lock release.
    if (ev.code === 'Escape' && this.simulated) this.simulateCapture(false);
    this.state.keyDown(ev.code, ev.repeat);
  }
}
