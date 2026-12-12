/**
 * Chunk 14a — time-sliced generation (spec §14.6 "avoid expensive synchronous generation"):
 *  - terrain meshes built as resumable jobs are byte-identical to the one-shot build;
 *  - the full planet-view parts (launch-pad destination prepare) come in many short steps;
 *  - the BeltBuilder runs listener work (distant views) and final tasks (network) as their own
 *    scheduled units, never stacked on a generator step, and reports the worst unit.
 */
import { describe, expect, it } from 'vitest';
import { BeltBuilder } from '../../src/world/BeltBuilder';
import { generateBelt } from '../../src/world/BeltGenerator';
import { buildPlanetGeometry, buildPlanetGeometrySteps, geodesicSphere, highLodFrequency } from '../../src/world/PlanetGeometry';
import { buildPlanetViewParts } from '../../src/world/PlanetView';
import type { PlanetData } from '../../src/world/Planet';

function stepTimes<T>(gen: Generator<void, T>): { value: T; steps: number; maxMs: number; totalMs: number } {
  let steps = 0, maxMs = 0, totalMs = 0;
  for (;;) {
    const t = performance.now();
    const r = gen.next();
    const ms = performance.now() - t;
    steps++;
    maxMs = Math.max(maxMs, ms);
    totalMs += ms;
    if (r.done) return { value: r.value, steps, maxMs, totalMs };
  }
}

let shared: BeltBuilder | null = null;
function belt(): BeltBuilder {
  if (!shared) {
    shared = new BeltBuilder(generateBelt(4242));
    shared.finish();
  }
  return shared;
}

describe('time-sliced terrain + view builds', () => {
  it('resumable terrain geometry equals the one-shot build and yields many times', () => {
    const p = belt().planets.get('G') as PlanetData;
    const f = highLodFrequency(p.spec.radius);
    const once = buildPlanetGeometry(p.sampler, p.biome.strata, f);
    const sliced = stepTimes(buildPlanetGeometrySteps(p.sampler, p.biome.strata, f, 500));
    expect(sliced.steps).toBeGreaterThan(20);
    expect(Array.from(sliced.value.positions)).toEqual(Array.from(once.positions));
    expect(Array.from(sliced.value.normals)).toEqual(Array.from(once.normals));
    expect(Array.from(sliced.value.colors)).toEqual(Array.from(once.colors));
    expect(Array.from(sliced.value.indices)).toEqual(Array.from(once.indices));
  });

  it('cached geodesic topology is shared and never mutated by a terrain build', () => {
    const a = geodesicSphere(14);
    const before = Array.from(a.indices);
    const p = belt().planets.get('S') as PlanetData;
    buildPlanetGeometry(p.sampler, p.biome.strata, 14);
    expect(geodesicSphere(14)).toBe(a);
    expect(Array.from(a.indices)).toEqual(before);
  });

  it('a full planet view (pad destination prepare) is many short CPU steps', () => {
    for (const id of ['G', 'A', 'X'] as const) {
      const p = belt().planets.get(id) as PlanetData;
      const r = stepTimes(buildPlanetViewParts(p, true, false));
      expect(r.steps, id).toBeGreaterThan(30);
      // Generous for loaded CI machines; typically ≤ 10 ms in node.
      expect(r.maxMs, id).toBeLessThan(40);
      expect(r.value.high.indices.length, id).toBeGreaterThan(0);
      expect(r.value.groups.length, id).toBeGreaterThan(0);
    }
  });
});

describe('BeltBuilder scheduling', () => {
  it('listener steps and final tasks run as separate units before done', () => {
    const b = new BeltBuilder(generateBelt(99));
    const order: string[] = [];
    let viewSteps = 0;
    b.onWorldReady((p) => {
      order.push(`ready:${p.spec.id}`);
      return (function* () {
        for (let i = 0; i < 3; i++) {
          viewSteps++;
          yield;
        }
      })();
    });
    b.onComplete('network', () => order.push('network'));
    let frames = 0;
    while (!b.done && frames < 100_000) {
      b.step(8);
      frames++;
      if (!b.done) expect(order).not.toContain('network');
    }
    expect(b.done).toBe(true);
    expect(order.filter((o) => o.startsWith('ready:'))).toHaveLength(7);
    expect(order[order.length - 1]).toBe('network');
    // 6 generated worlds × (3 yields + the final next()) iterator units; S ran synchronously.
    expect(viewSteps).toBe(21);
    expect(b.unitMaxMs.has('ready:0')).toBe(true);
    expect(b.unitMaxMs.has('ready:0+')).toBe(true);
    expect(b.unitMaxMs.has('network')).toBe(true);
    expect(b.worstUnit.ms).toBeGreaterThan(0);
    expect(b.progress.label).toBe('Belt ready');
  });

  it('slices stay near the budget: a unit only starts when its typical cost fits', () => {
    const b = new BeltBuilder(generateBelt(7));
    let frames = 0;
    while (!b.done) {
      b.step(12);
      frames++;
    }
    // Throughput: one slow outlier unit must not throttle later slices to a single unit (the
    // frame count stays close to busy time / budget, not to the number of units).
    expect(frames).toBeLessThan((b.busyMs / 12) * 1.8 + 30);
    // A slice is the budget plus at most one unit whose cost was not known yet (first of its kind).
    expect(b.longestSliceMs).toBeLessThan(12 + b.worstUnit.ms + 5);
    expect(b.issues).toEqual([]);
  });
});
