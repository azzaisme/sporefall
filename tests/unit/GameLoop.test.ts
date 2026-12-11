import { describe, expect, it } from 'vitest';
import { GameLoop } from '../../src/app/GameLoop';

const STEP = 1 / 60;

function makeLoop() {
  const steps: number[] = [];
  const loop = new GameLoop((dt) => steps.push(dt));
  return { loop, steps };
}

describe('GameLoop fixed step (U16 / §14.4)', () => {
  it('runs one step per 1/60 s and carries remainder', () => {
    const { loop, steps } = makeLoop();
    const r1 = loop.frame(STEP, true);
    expect(r1.steps).toBe(1);
    expect(steps).toEqual([STEP]);
    const r2 = loop.frame(STEP / 2, true);
    expect(r2.steps).toBe(0);
    expect(r2.alpha).toBeCloseTo(0.5, 6);
    const r3 = loop.frame(STEP / 2, true);
    expect(r3.steps).toBe(1);
    expect(loop.totalSteps).toBe(2);
  });

  it('is frame-rate independent: 1 s at 144 Hz and 30 Hz both give 60 steps', () => {
    for (const hz of [30, 60, 75, 144, 240]) {
      const { loop } = makeLoop();
      for (let i = 0; i < hz; i++) loop.frame(1 / hz, true);
      expect(Math.abs(loop.totalSteps - 60)).toBeLessThanOrEqual(1);
    }
  });

  it('clamps the frame delta to 0.10 s', () => {
    const { loop } = makeLoop();
    const r = loop.frame(0.5, true);
    expect(r.clampedDelta).toBeCloseTo(0.1, 9);
    expect(loop.clampedFrames).toBe(1);
    // 0.1 s = 6 steps, capped at 5, remainder dropped.
    expect(r.steps).toBe(5);
  });

  it('caps catch-up at 5 steps per frame and counts dropped steps', () => {
    const { loop, steps } = makeLoop();
    const r = loop.frame(0.1, true);
    expect(r.steps).toBe(5);
    expect(r.dropped).toBe(1);
    expect(loop.droppedSteps).toBe(1);
    expect(steps.length).toBe(5);
    // No residual debt beyond less than one step.
    expect(loop.pendingTime).toBeLessThan(STEP);
  });

  it('accumulates no time debt while paused and resumes cleanly', () => {
    const { loop } = makeLoop();
    loop.frame(STEP * 0.9, true);
    expect(loop.pendingTime).toBeGreaterThan(0);
    for (let i = 0; i < 600; i++) loop.frame(0.1, false); // 60 s paused
    expect(loop.pendingTime).toBe(0);
    expect(loop.totalSteps).toBe(0);
    const r = loop.frame(STEP, true);
    expect(r.steps).toBe(1);
    expect(loop.droppedSteps).toBe(0);
  });

  it('reset() clears pending time', () => {
    const { loop } = makeLoop();
    loop.frame(STEP * 0.7, true);
    loop.reset();
    expect(loop.pendingTime).toBe(0);
    expect(loop.frame(STEP * 0.7, true).steps).toBe(0);
  });

  it('ignores negative, NaN and infinite deltas', () => {
    const { loop } = makeLoop();
    expect(loop.frame(-1, true).steps).toBe(0);
    expect(loop.frame(Number.NaN, true).steps).toBe(0);
    expect(loop.frame(Number.POSITIVE_INFINITY, true).steps).toBe(0);
    expect(loop.pendingTime).toBe(0);
  });

  it('passes the in-frame step index and tracks simulated seconds', () => {
    const indices: number[] = [];
    const loop = new GameLoop((_dt, i) => indices.push(i));
    loop.frame(STEP * 3, true);
    expect(indices).toEqual([0, 1, 2]);
    expect(loop.simulatedSeconds).toBeCloseTo(STEP * 3, 9);
  });

  it('rejects invalid options', () => {
    expect(() => new GameLoop(() => {}, { step: 0 })).toThrow();
    expect(() => new GameLoop(() => {}, { maxCatchUpSteps: 0 })).toThrow();
  });
});
