/**
 * U16 (run scope): disposing a run's systems releases everything they hooked into the shared
 * objects — interactable registrations (pads, hearts, beacon, shuttle), Gameplay listener sets
 * and the kill-reward filter, so nothing of the old run can be called back. Headless counterpart of
 * the browser E12 check (run.spec: 10 restarts with constant entities / listeners / scopes /
 * timers), on the real systems built by the contract harness.
 */
import { describe, expect, it } from 'vitest';
import { contractRig } from './contractHarness';

type Internals = {
  boundListeners: Set<unknown>;
  departListeners: Set<unknown>;
  depletionListeners: Set<unknown>;
};

describe('run teardown releases shared hooks (U16)', () => {
  it('contract + travel dispose: interactables, gameplay listeners and reward filter return to empty', () => {
    const rig = contractRig(4242, { difficulty: 'normal' });
    rig.step(30);
    const g = rig.gameplay as unknown as Internals;
    const before = {
      interactables: rig.interactables.size,
      bound: g.boundListeners.size,
      depart: g.departListeners.size,
    };
    // Pads + hearts + beacon/shuttle registered; the heart system listens to planet bind/depart.
    expect(before.interactables).toBeGreaterThan(3);
    expect(before.bound).toBeGreaterThan(0);
    expect(before.depart).toBeGreaterThan(0);
    expect(rig.gameplay.killRewardFilter).not.toBeNull();

    rig.contract.dispose();
    rig.travel.dispose();
    expect(rig.interactables.size).toBe(0);
    expect(g.boundListeners.size).toBe(0);
    expect(g.departListeners.size).toBe(0);
    expect(rig.gameplay.killRewardFilter).toBeNull();

    // Idempotent: a second dispose (scope teardown after an explicit one) is harmless.
    expect(() => {
      rig.contract.dispose();
      rig.travel.dispose();
    }).not.toThrow();

  });

  it('two consecutive runs on one seed do not share registrations', () => {
    const a = contractRig(77);
    a.step(10);
    const sizeA = a.interactables.size;
    a.contract.dispose();
    a.travel.dispose();
    const b = contractRig(77);
    b.step(10);
    expect(b.interactables.size).toBe(sizeA);
    expect(a.interactables.size).toBe(0);
    expect(b.interactables).not.toBe(a.interactables);
  });
});
