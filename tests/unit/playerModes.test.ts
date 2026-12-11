/**
 * Motion modes (spec §4.4): surface ↔ localAir, `recovery` for invalid / out-of-bounds states
 * (back to the last valid ground position, no penalty), and the external-motion hook that chunk 07
 * uses for `transfer` / `capture`.
 */
import { describe, expect, it } from 'vitest';
import { PLAYER } from '../../src/config/player';
import { addScaled, distance, v3 } from '../../src/math/vec3';
import { emptyIntent, type ExternalMotion, type PlayerController } from '../../src/player/PlayerController';
import { DT, planet, run, spawnPlayer } from './playerHarness';

function walk(pc: PlayerController, ticks: number): void {
  run(pc, ticks, (_t, it) => {
    it.moveY = 1;
    it.yawDelta = 2.5 * DT;
  });
}

describe('motion modes', () => {
  it('surface → localAir on a jump → surface on landing', () => {
    const pc = spawnPlayer(planet(12345));
    const modes = new Set<string>();
    run(pc, 60, (t, it) => (it.jumpPressed = t === 0), () => modes.add(pc.mode));
    expect([...modes].sort()).toEqual(['localAir', 'surface']);
    expect(pc.mode).toBe('surface');
  });

  it('non-finite state recovers to the last valid ground position with zero velocity', () => {
    const pc = spawnPlayer(planet(12345));
    walk(pc, 40);
    const valid = v3(pc.lastValidPosition.x, pc.lastValidPosition.y, pc.lastValidPosition.z);
    const reasons: string[] = [];
    pc.listener = { onRecovery: (r) => reasons.push(r) };
    pc.position.x = Number.NaN;
    pc.tick(emptyIntent(), DT);
    expect(pc.mode).toBe('recovery');
    expect(pc.recoveries).toBe(1);
    expect(reasons).toEqual(['invalid state']);
    expect(distance(pc.position, valid)).toBeLessThan(PLAYER.groundSkin + 0.05);
    expect(pc.speed).toBe(0);
    expect(pc.grounded).toBe(true);
    expect(pc.frame.isValid()).toBe(true);
    // The next tick is a normal surface tick again.
    pc.tick(emptyIntent(), DT);
    expect(pc.mode).toBe('surface');
    expect(pc.recoveries).toBe(1);
  });

  it('out of bounds (far above the world) and deep under the terrain both recover', () => {
    const pl = planet(12345);
    const pc = spawnPlayer(pl);
    walk(pc, 20);
    addScaled(pc.position, pc.position, pc.up, 200);
    pc.tick(emptyIntent(), DT);
    expect(pc.recoveries).toBe(1);
    expect(Math.abs(pc.heightAboveTerrain)).toBeLessThan(0.12);
    addScaled(pc.position, pc.position, pc.up, -3);
    pc.tick(emptyIntent(), DT);
    expect(pc.recoveries).toBe(2);
    expect(Math.abs(pc.heightAboveTerrain)).toBeLessThan(0.12);
    // Non-finite velocity and a corrupted heading also recover.
    pc.velocity.y = Number.POSITIVE_INFINITY;
    pc.tick(emptyIntent(), DT);
    pc.frame.q.w = Number.NaN;
    pc.tick(emptyIntent(), DT);
    expect(pc.recoveries).toBe(4);
    expect(pc.frame.isValid()).toBe(true);
    // A jump is not mistaken for out-of-bounds.
    run(pc, 40, (t, it) => (it.jumpPressed = t === 0));
    expect(pc.recoveries).toBe(4);
  });

  it('external motion (transfer/capture hook) owns the step, then hands back control', () => {
    const pl = planet(12345);
    const pc = spawnPlayer(pl);
    const seen: string[] = [];
    let steps = 0;
    const lift: ExternalMotion = {
      mode: 'transfer',
      step(p, _intent, dt) {
        steps++;
        seen.push(p.mode);
        addScaled(p.position, p.position, p.up, 2 * dt);
        return steps >= 10 ? 'complete' : 'continue';
      },
    };
    const y0 = pc.heightAboveTerrain;
    pc.beginExternal(lift);
    expect(pc.mode).toBe('transfer');
    run(pc, 10, (_t, it) => (it.moveY = 1));
    expect(steps).toBe(10);
    expect(seen.every((m) => m === 'transfer')).toBe(true);
    expect(pc.externalMotion).toBeNull();
    expect(pc.heightAboveTerrain).toBeGreaterThan(y0 + 0.3);
    // Back under normal control: falls and lands.
    run(pc, 60, () => {});
    expect(pc.mode).toBe('surface');
    expect(pc.recoveries).toBe(0);

    // An aborting external motion triggers a recovery (no penalty).
    pc.beginExternal({ mode: 'capture', step: () => 'abort' });
    expect(pc.mode).toBe('capture');
    pc.tick(emptyIntent(), DT);
    expect(pc.mode).toBe('recovery');
    expect(pc.recoveries).toBe(1);
    expect(pc.externalMotion).toBeNull();
  });

  it('switching the tracked gravity body re-derives up from the new body', () => {
    const a = planet(12345);
    const b = planet(424242);
    const pc = spawnPlayer(a);
    pc.setBody({ id: 'other', collision: b.collision });
    expect(pc.body.id).toBe('other');
    pc.spawn(addScaled(v3(), b.collision.center, b.layout.spawn.dir, b.sampler.surfaceRadius(b.layout.spawn.dir)), b.layout.spawn.forward);
    expect(pc.grounded).toBe(true);
    expect(pc.snapshot().bodyId).toBe('other');
  });
});
