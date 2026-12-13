/**
 * Dynamic resolution (chunk 17; qa/GPU_QA.md §5.1: on the owner's laptop Chrome runs the game on
 * the integrated Iris Xe, where Medium at 1080p had p95 ≈ 33 ms — no headroom). Pure controller:
 * fed real frame times, it returns a multiplier (≤ 1) on the preset's 3D render scale.
 *  - It only ever LOWERS the scale below the preset (never above it), in steps of 0.08 down to
 *    `min`, when the 90th-percentile frame time over the last second stays above `slowMs`;
 *  - it recovers in steps of 0.04 after `recoverEvals` consecutive seconds with p90 below `fastMs`
 *    (≈ vsync at 60 Hz), with a cooldown after every change (no oscillation every frame);
 *  - single hitches (> 250 ms: loading, shader compiles, tab switches) are ignored — they are not
 *    sustained GPU load.
 * The HDR frame applies it as `renderTargetScale` (no canvas resize, no reallocation of the
 * backbuffer). Off on Low (already the light preset) and in the deterministic test build.
 */
export interface DynamicResolutionOptions {
  readonly min: number;
  readonly slowMs: number;
  readonly fastMs: number;
  readonly recoverEvals: number;
  readonly cooldownS: number;
}

export const DYNAMIC_RESOLUTION: DynamicResolutionOptions = { min: 0.72, slowMs: 22, fastMs: 17.6, recoverEvals: 5, cooldownS: 2 };

export class DynamicResolution {
  scale = 1;
  private frames: number[] = [];
  private acc = 0;
  private cooldown = 0;
  private fastStreak = 0;

  constructor(private readonly o: DynamicResolutionOptions = DYNAMIC_RESOLUTION) {}

  reset(): void {
    this.scale = 1;
    this.frames.length = 0;
    this.acc = 0;
    this.cooldown = 0;
    this.fastStreak = 0;
  }

  /** Feed one real frame time (seconds). Returns true when `scale` changed. */
  update(dt: number): boolean {
    const ms = dt * 1000;
    if (!(ms > 0) || ms > 250) return false;
    this.frames.push(ms);
    this.acc += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.acc < 1) return false;
    const sorted = this.frames.slice().sort((a, b) => a - b);
    const p90 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))]!;
    this.frames.length = 0;
    this.acc = 0;
    if (this.cooldown > 0) return false;
    if (p90 > this.o.slowMs && this.scale > this.o.min + 1e-6) {
      this.scale = Math.max(this.o.min, +(this.scale - 0.08).toFixed(3));
      this.cooldown = this.o.cooldownS;
      this.fastStreak = 0;
      return true;
    }
    if (p90 < this.o.fastMs && this.scale < 1) {
      if (++this.fastStreak >= this.o.recoverEvals) {
        this.scale = Math.min(1, +(this.scale + 0.04).toFixed(3));
        this.cooldown = this.o.cooldownS;
        this.fastStreak = 0;
        return true;
      }
    } else this.fastStreak = 0;
    return false;
  }
}
