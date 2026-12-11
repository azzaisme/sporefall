/**
 * Fixed-step accumulator (spec §14.4).
 *
 * The engine's single `update` event calls `frame(dt, simulate)` once per rendered frame:
 *  - the real delta is clamped to `maxFrameDelta` (0.10 s),
 *  - fixed `step` callbacks run at 1/60 s, at most `maxCatchUpSteps` (5) per frame,
 *  - leftover time beyond the cap is dropped and counted in `droppedSteps` (no spiral of death),
 *  - when `simulate` is false (paused, menu, hidden, not captured) the accumulator is cleared so
 *    there is never time debt on resume,
 *  - `alpha` in [0, 1) is returned for render interpolation between the last two sim states.
 *
 * GameLoop owns no timers or rAF; it is pure and unit-testable.
 */
import { TIMING } from '../config/timing';

export interface LoopOptions {
  step?: number;
  maxFrameDelta?: number;
  maxCatchUpSteps?: number;
}

export interface FrameResult {
  /** Fixed steps executed this frame. */
  steps: number;
  /** Interpolation factor for rendering. */
  alpha: number;
  /** Steps discarded this frame because of the catch-up cap. */
  dropped: number;
  /** The clamped frame delta that was used. */
  clampedDelta: number;
}

export class GameLoop {
  readonly step: number;
  readonly maxFrameDelta: number;
  readonly maxCatchUpSteps: number;

  private accumulator = 0;
  /** Total fixed steps executed since creation. */
  totalSteps = 0;
  /** Total steps dropped by the catch-up cap (diagnostic). */
  droppedSteps = 0;
  /** Frames where the real delta exceeded maxFrameDelta (diagnostic). */
  clampedFrames = 0;
  /** Simulated seconds (sum of executed fixed steps). */
  simulatedSeconds = 0;

  constructor(private readonly onStep: (dt: number, stepIndexInFrame: number) => void, options: LoopOptions = {}) {
    this.step = options.step ?? TIMING.fixedStep;
    this.maxFrameDelta = options.maxFrameDelta ?? TIMING.maxFrameDelta;
    this.maxCatchUpSteps = options.maxCatchUpSteps ?? TIMING.maxCatchUpSteps;
    if (!(this.step > 0) || !(this.maxFrameDelta > 0) || !(this.maxCatchUpSteps >= 1)) {
      throw new Error('GameLoop: invalid options');
    }
  }

  /** Current accumulated time not yet simulated (seconds). */
  get pendingTime(): number {
    return this.accumulator;
  }

  /** Clear pending time, e.g. on pause/blur/hidden/restart. */
  reset(): void {
    this.accumulator = 0;
  }

  frame(realDelta: number, simulate: boolean): FrameResult {
    let dt = Number.isFinite(realDelta) && realDelta > 0 ? realDelta : 0;
    if (dt > this.maxFrameDelta) {
      dt = this.maxFrameDelta;
      this.clampedFrames++;
    }
    if (!simulate) {
      this.accumulator = 0;
      return { steps: 0, alpha: 0, dropped: 0, clampedDelta: dt };
    }

    this.accumulator += dt;
    // Small epsilon so that e.g. 2 * (1/60) accumulated in floating point yields 2 steps.
    const eps = 1e-9;
    let steps = 0;
    while (this.accumulator + eps >= this.step && steps < this.maxCatchUpSteps) {
      this.onStep(this.step, steps);
      this.accumulator -= this.step;
      steps++;
      this.totalSteps++;
      this.simulatedSeconds += this.step;
    }

    let dropped = 0;
    if (this.accumulator + eps >= this.step) {
      dropped = Math.floor((this.accumulator + eps) / this.step);
      this.droppedSteps += dropped;
      this.accumulator -= dropped * this.step;
    }
    if (this.accumulator < 0) this.accumulator = 0;

    const alpha = Math.min(Math.max(this.accumulator / this.step, 0), 0.999999);
    return { steps, alpha, dropped, clampedDelta: dt };
  }
}
