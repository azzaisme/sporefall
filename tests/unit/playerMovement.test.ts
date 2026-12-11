/**
 * U05 Movement (spec §4.2, §4.3, §16.1) on a real generated Safehaven: jump buffer / coyote,
 * speed clamp, diagonal normalisation, sprint / toggle / modifiers, dash speed + cooldown + air
 * correction, landing, slope constraint and slide, step-up, and fixed-step consistency across
 * frame rates (through the real InputState → GameLoop → intent path).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { GameLoop } from '../../src/app/GameLoop';
import { InputState } from '../../src/app/InputState';
import { PLAYER } from '../../src/config/player';
import { offsetDirection } from '../../src/math/sphere';
import { addScaled, cross, dot, normalize, scale, sub, v3, type ReadonlyV3, type V3 } from '../../src/math/vec3';
import { emptyIntent, PlayerController } from '../../src/player/PlayerController';
import { intentFromInput } from '../../src/player/PlayerInput';
import { CollisionLayer } from '../../src/world/CollisionWorld';
import type { PlanetData } from '../../src/world/Planet';
import { clearHeading, DT, exactTerrainGap, overlapsSolid, planet, run, spawnFoot, spawnPlayer } from './playerHarness';

const SEED = 12345;

/** Local frame at a tangent offset (x right, z forward, metres) from the spawn. */
interface Spot {
  ground: V3;
  up: V3;
  fwd: V3;
  right: V3;
}

function spotAt(pl: PlanetData, x: number, z: number): Spot {
  const sp = pl.layout.spawn;
  const right0 = normalize(v3(), cross(v3(), sp.forward, sp.dir));
  const R = pl.spec.radius;
  let dir = offsetDirection(sp.dir, sp.forward, z, R, v3());
  if (x !== 0) {
    const fwdHere = normalize(v3(), sub(v3(), sp.forward, scale(v3(), dir, dot(sp.forward, dir))));
    const rightHere = normalize(v3(), cross(v3(), fwdHere, dir));
    dir = offsetDirection(dir, x >= 0 ? rightHere : scale(v3(), rightHere, -1), Math.abs(x), R, v3());
  }
  void right0;
  const r = pl.sampler.surfaceRadius(dir);
  const c = pl.spec.center;
  const ground = v3(c.x + dir.x * r, c.y + dir.y * r, c.z + dir.z * r);
  const up = v3(dir.x, dir.y, dir.z);
  const fwd = normalize(v3(), sub(v3(), sp.forward, scale(v3(), up, dot(sp.forward, up))));
  const right = normalize(v3(), cross(v3(), fwd, up));
  return { ground, up, fwd, right };
}

const added: { pl: PlanetData; h: number }[] = [];
afterEach(() => {
  for (const a of added.splice(0)) a.pl.collision.remove(a.h);
});

/** Box on the ground at `spot`: width (right), depth (forward, starting at the spot), top height. */
function addBlock(pl: PlanetData, s: Spot, width: number, depth: number, top: number, startAtSpot = true): number {
  const below = 0.4;
  const hy = (top + below) / 2;
  const c = addScaled(v3(), s.ground, s.up, top - hy);
  if (startAtSpot) addScaled(c, c, s.fwd, depth / 2);
  const h = pl.collision.addBox(c, s.right, s.up, s.fwd, v3(width / 2, hy, depth / 2), CollisionLayer.PROP, 'test-block');
  added.push({ pl, h });
  return h;
}

/** Ramp whose top face starts at the ground at `spot` and rises forward at `angleDeg`. */
function addRamp(pl: PlanetData, s: Spot, angleDeg: number, length: number): { up: V3; along: V3 } {
  const a = (angleDeg * Math.PI) / 180;
  const along = normalize(v3(), v3(s.fwd.x * Math.cos(a) + s.up.x * Math.sin(a), s.fwd.y * Math.cos(a) + s.up.y * Math.sin(a), s.fwd.z * Math.cos(a) + s.up.z * Math.sin(a)));
  const n = normalize(v3(), cross(v3(), s.right, along)); // top-face normal
  const hy = 0.6;
  const hz = length / 2;
  const c = addScaled(v3(), s.ground, s.up, -0.04);
  addScaled(c, c, along, hz);
  addScaled(c, c, n, -hy);
  const h = pl.collision.addBox(c, s.right, n, along, v3(2, hy, hz), CollisionLayer.PROP, 'test-ramp');
  added.push({ pl, h });
  return { up: n, along };
}

function along(pc: PlayerController, origin: ReadonlyV3, dir: ReadonlyV3): number {
  return dot(sub(v3(), pc.position, origin), dir);
}

function heightOver(pc: PlayerController, s: Spot): number {
  return dot(sub(v3(), pc.position, s.ground), s.up);
}

describe('U05 movement — speeds', () => {
  it('ground acceleration / deceleration and walk speed clamp', () => {
    const pl = planet(SEED);
    const pc = spawnPlayer(pl);
    expect(pc.grounded).toBe(true);
    const speeds: number[] = [];
    // Walk a 2.5 m-radius circle inside the flat arrival area (constant yaw rate).
    run(pc, 240, (_t, it) => {
      it.moveY = 1;
      it.yawDelta = (PLAYER.walkSpeed / 2.5) * DT;
    }, () => speeds.push(pc.tangentSpeed));
    // 52 m/s² → after 6 ticks (0.1 s) ≈ 5.2 m/s.
    expect(speeds[5]).toBeCloseTo(52 * 0.1, 0);
    expect(Math.max(...speeds)).toBeLessThanOrEqual(PLAYER.walkSpeed + 1e-9);
    expect(speeds.slice(30).reduce((a, b) => a + b, 0) / speeds.slice(30).length).toBeGreaterThan(PLAYER.walkSpeed - 0.2);
    expect(pc.grounded).toBe(true);
    // Release: 44 m/s² → stopped within 8.5/44 s (12 ticks).
    const stop: number[] = [];
    run(pc, 14, () => {}, () => stop.push(pc.tangentSpeed));
    expect(stop[5]).toBeCloseTo(Math.max(0, PLAYER.walkSpeed - 44 * 0.1), 0);
    expect(stop[12]).toBeLessThan(1e-6);
  });

  it('diagonal input is normalised (W+D is not faster than W)', () => {
    const pl = planet(SEED);
    for (const [mx, my] of [[1, 1], [-1, 1], [1, -1], [1, 0]] as const) {
      const pc = spawnPlayer(pl);
      const speeds: number[] = [];
      run(pc, 90, (_t, it) => {
        it.moveX = mx;
        it.moveY = my;
        it.yawDelta = 3.2 * DT;
      }, () => speeds.push(pc.tangentSpeed));
      expect(Math.max(...speeds)).toBeLessThanOrEqual(PLAYER.walkSpeed + 1e-9);
      expect(speeds[speeds.length - 1]).toBeGreaterThan(PLAYER.walkSpeed - 0.5);
      expect(pc.recoveries).toBe(0);
    }
  });

  it('sprint (hold and toggle), mining 75 % and shot-while-sprinting → walk', () => {
    const pl = planet(SEED);
    // The shot-while-sprinting run covers ~19 m (60 + 30 ticks, mostly at sprint speed).
    const yaw = clearHeading(pl, 22);
    const fresh = (): PlayerController => {
      const pc = spawnPlayer(pl);
      run(pc, 1, (_t, it) => (it.yawDelta = yaw));
      return pc;
    };
    const straight = (pc: PlayerController, ticks: number, f: (t: number, it: ReturnType<typeof emptyIntent>) => void): number[] => {
      const s: number[] = [];
      run(pc, ticks, (t, it) => {
        it.moveY = 1;
        f(t, it);
      }, () => s.push(pc.tangentSpeed));
      return s;
    };
    const hold = fresh();
    const sh = straight(hold, 50, (_t, it) => (it.sprintHeld = true));
    expect(Math.max(...sh)).toBeLessThanOrEqual(PLAYER.sprintSpeed + 1e-9);
    expect(sh[49]).toBeCloseTo(PLAYER.sprintSpeed, 6);
    // Released → back to walk.
    const back = straight(hold, 20, () => {});
    expect(back[19]).toBeCloseTo(PLAYER.walkSpeed, 6);

    const tog = fresh();
    tog.sprintMode = 'toggle';
    const st = straight(tog, 50, (t, it) => (it.sprintPressed = t === 0));
    expect(st[49]).toBeCloseTo(PLAYER.sprintSpeed, 6);
    expect(tog.sprinting).toBe(true);
    // Stopping forward input clears the latch.
    run(tog, 2, () => {});
    expect(tog.sprinting).toBe(false);

    const mine = fresh();
    mine.mining = true;
    const sm = straight(mine, 50, () => {});
    expect(sm[49]).toBeCloseTo(PLAYER.walkSpeed * PLAYER.miningMoveMultiplier, 6);
    expect(PLAYER.miningMoveMultiplier).toBe(0.75);

    const shoot = fresh();
    const ss = straight(shoot, 60, (t, it) => {
      it.sprintHeld = true;
      if (t >= 40 && t < 50) shoot.notifyShotFired();
    });
    expect(ss[39]).toBeCloseTo(PLAYER.sprintSpeed, 6);
    expect(ss[52]).toBeLessThan(PLAYER.sprintSpeed - 2);
    expect(Math.min(...ss.slice(45, 60))).toBeGreaterThanOrEqual(PLAYER.walkSpeed - 1e-9);
    // After the lockout expires, sprint resumes.
    const after = straight(shoot, 30, (_t, it) => (it.sprintHeld = true));
    expect(after[29]).toBeCloseTo(PLAYER.sprintSpeed, 6);
    expect(shoot.recoveries + hold.recoveries + tog.recoveries + mine.recoveries).toBe(0);
  });
});

describe('U05 movement — jump, buffer, coyote, landing', () => {
  it('jump reaches v²/2g, lands once, no double jump, no fall damage concept', () => {
    const pl = planet(SEED);
    const pc = spawnPlayer(pl);
    const s = spotAt(pl, 0, 0);
    const landings: number[] = [];
    pc.listener = { onLand: (v) => landings.push(v) };
    let apex = 0;
    let airTicks = 0;
    run(pc, 70, (t, it) => {
      it.jumpPressed = t === 0 || t === 20; // second press mid-air must do nothing
    }, () => {
      apex = Math.max(apex, heightOver(pc, s));
      if (!pc.grounded) airTicks++;
    });
    const expected = (PLAYER.jumpSpeed * PLAYER.jumpSpeed) / (2 * PLAYER.surfaceGravity);
    expect(apex).toBeGreaterThan(expected - 0.08);
    expect(apex).toBeLessThan(expected + 0.08);
    expect(airTicks / 60).toBeCloseTo((2 * PLAYER.jumpSpeed) / PLAYER.surfaceGravity, 1);
    expect(pc.jumps).toBe(1);
    expect(landings.length).toBe(1);
    expect(landings[0]).toBeGreaterThan(PLAYER.jumpSpeed - 0.6);
    expect(pc.grounded).toBe(true);
    expect(Math.abs(pc.radialSpeed)).toBeLessThan(1e-9);
    expect(Math.abs(exactTerrainGap(pl.collision, pc.position))).toBeLessThan(0.05);
  });

  it('jump buffer: a press ≤120 ms before landing jumps on touchdown; earlier presses do not', () => {
    const pl = planet(SEED);
    // Reference: tick of landing after a jump at t = 0.
    const ref = spawnPlayer(pl);
    let landTick = -1;
    run(ref, 80, (t, it) => (it.jumpPressed = t === 0), (t) => {
      if (landTick < 0 && ref.landings === 1) landTick = t;
    });
    expect(landTick).toBeGreaterThan(30);
    for (const [lead, expectJump] of [[2, true], [5, true], [9, false], [15, false]] as const) {
      const pc = spawnPlayer(pl);
      let secondAt = -1;
      run(pc, 90, (t, it) => (it.jumpPressed = t === 0 || t === landTick - lead), (t) => {
        if (secondAt < 0 && pc.jumps === 2) secondAt = t;
      });
      expect(pc.jumps === 2, `lead ${lead}`).toBe(expectJump);
      if (expectJump) expect(secondAt).toBe(landTick + 1); // first tick that starts grounded
    }
  });

  it('coyote time: jump within 100 ms of walking off a ledge works, later does not', () => {
    const pl = planet(SEED);
    const s = spotAt(pl, 0, -1.5);
    // (The 1 m fall lasts ~18 ticks; presses later than ~10 ticks would be caught by the jump
    // buffer on landing, which is correct but not what this test measures.)
    for (const [late, expectJump] of [[0, true], [4, true], [7, false], [9, false]] as const) {
      addBlock(pl, s, 3, 2.6, 1.0);
      const pc = new PlayerController({ id: 'S', collision: pl.collision });
      const top = spotAt(pl, 0, 0);
      pc.spawn(addScaled(v3(), top.ground, top.up, 1.05), top.fwd);
      expect(pc.grounded).toBe(true);
      expect(pc.groundLayer).toBe(CollisionLayer.PROP);
      let leftAt = -1;
      let jumpedAt = -1;
      run(pc, 60, (t, it) => {
        it.moveY = 1;
        it.jumpPressed = leftAt >= 0 && t === leftAt + late;
      }, (t) => {
        if (leftAt < 0 && !pc.grounded) leftAt = t + 1; // next tick index is the first airborne one
        if (jumpedAt < 0 && pc.jumps > 0) jumpedAt = t;
      });
      expect(leftAt).toBeGreaterThan(0);
      expect(pc.jumps > 0, `late ${late}`).toBe(expectJump);
      for (const a of added.splice(0)) a.pl.collision.remove(a.h);
    }
  });
});

describe('U05 movement — dash', () => {
  it('19 m/s for 0.19 s, 2.0 s cooldown, presses during cooldown ignored', () => {
    const pl = planet(SEED);
    const pc = spawnPlayer(pl);
    const origin = v3(pc.position.x, pc.position.y, pc.position.z);
    const fwd0 = pc.frame.forward(v3());
    const dashTicks: number[] = [];
    run(pc, 30, (t, it) => (it.dashPressed = t === 0), (t) => {
      if (pc.dashing || pc.tangentSpeed > PLAYER.dashSpeed - 1e-6) dashTicks.push(t);
    });
    expect(pc.dashes).toBe(1);
    // floor(0.19 / (1/60)) = 11 whole ticks at full dash speed, then the exit clamp.
    expect(dashTicks.length).toBe(Math.floor(PLAYER.dashDuration / DT));
    const dist = along(pc, origin, fwd0);
    expect(dist).toBeGreaterThan(PLAYER.dashSpeed * PLAYER.dashDuration);
    expect(dist).toBeLessThan(PLAYER.dashSpeed * PLAYER.dashDuration + 2.2);
    expect(pc.dashReady).toBe(false);
    // Spam during cooldown: nothing.
    run(pc, 80, (t, it) => (it.dashPressed = t % 10 === 0));
    expect(pc.dashes).toBe(1);
    // Cooldown ends at 2.0 s after the dash.
    run(pc, 120 - 110 - 1, () => {});
    expect(pc.dashReady).toBe(false);
    run(pc, 2, () => {});
    expect(pc.dashReady).toBe(true);
    run(pc, 1, (_t, it) => (it.dashPressed = true));
    expect(pc.dashes).toBe(2);
    expect(pc.tangentSpeed).toBeCloseTo(PLAYER.dashSpeed, 6);
  });

  it('air dash holds altitude and allows only limited direction correction', () => {
    const pl = planet(SEED);
    const pc = spawnPlayer(pl);
    const s = spotAt(pl, 0, 0);
    // Jump, wait for the apex, then dash forward while steering right.
    const apexTick = Math.round(PLAYER.jumpSpeed / PLAYER.surfaceGravity / DT);
    run(pc, apexTick, (t, it) => (it.jumpPressed = t === 0));
    void s;
    const h0 = pc.heightAboveTerrain;
    const dirs: V3[] = [];
    run(pc, 12, (t, it) => {
      it.dashPressed = t === 0;
      it.moveY = 1;
      if (t > 0) it.moveX = 1;
    }, () => dirs.push(normalize(v3(), sub(v3(), pc.velocity, scale(v3(), pc.up, pc.radialSpeed)))));
    expect(pc.grounded).toBe(false);
    expect(Math.abs(pc.heightAboveTerrain - h0)).toBeLessThan(0.12);
    const first = dirs[0] as V3;
    const last = dirs[10] as V3;
    const turned = Math.acos(Math.min(1, dot(first, last)));
    // ≤ dashAirSteerRate × duration (0.42 rad), far less than the 45° the input asks for.
    expect(turned).toBeGreaterThan(0.2);
    expect(turned).toBeLessThan(PLAYER.dashAirSteerRate * PLAYER.dashDuration + 0.05);
  });
});

describe('U05 movement — slopes and steps', () => {
  it('walkable 30° ramp is climbed; 60° ramp blocks and never lets the player climb it', () => {
    const pl = planet(SEED);
    const s = spotAt(pl, 0, 1.5);
    addRamp(pl, s, 30, 3);
    const pc = spawnPlayer(pl);
    let maxH = 0;
    run(pc, 50, (_t, it) => (it.moveY = 1), () => {
      maxH = Math.max(maxH, heightOver(pc, s));
      expect(overlapsSolid(pl.collision, pc.position)).toBe(false);
    });
    expect(maxH).toBeGreaterThan(1.0);
    for (const a of added.splice(0)) a.pl.collision.remove(a.h);

    addRamp(pl, s, 62, 3);
    const pc2 = spawnPlayer(pl);
    let maxH2 = 0;
    run(pc2, 90, (t, it) => {
      it.moveY = 1;
      it.sprintHeld = true;
      it.jumpPressed = false;
      void t;
    }, () => {
      maxH2 = Math.max(maxH2, heightOver(pc2, s));
      expect(overlapsSolid(pl.collision, pc2.position)).toBe(false);
    });
    expect(maxH2).toBeLessThan(0.3);
    expect(pc2.grounded).toBe(true);
    expect(pc2.recoveries).toBe(0);
  });

  it('dropped onto a steep surface the player slides down it and lands on the ground', () => {
    const pl = planet(SEED);
    const s = spotAt(pl, 0, 1.0);
    const ramp = addRamp(pl, s, 58, 3.5);
    const pc = new PlayerController({ id: 'S', collision: pl.collision });
    // Start just above the middle of the face.
    const start = addScaled(v3(), s.ground, ramp.along, 2.0);
    addScaled(start, start, ramp.up, 0.1);
    pc.spawn(start, s.fwd);
    expect(pc.grounded).toBe(false);
    const p0 = v3(pc.position.x, pc.position.y, pc.position.z);
    let groundedOnRamp = 0;
    run(pc, 120, () => {}, () => {
      if (pc.grounded && pc.groundLayer === CollisionLayer.PROP) groundedOnRamp++;
      expect(overlapsSolid(pl.collision, pc.position)).toBe(false);
    });
    expect(groundedOnRamp).toBe(0);
    expect(along(pc, p0, s.fwd)).toBeLessThan(-0.5); // slid back down the slope
    expect(pc.grounded).toBe(true);
    expect(pc.groundLayer).toBe(CollisionLayer.TERRAIN);
  });

  it('steps up ≤ 0.35 m without stopping; a 0.5 m ledge blocks', () => {
    const pl = planet(SEED);
    const s = spotAt(pl, 0, 1.4);
    addBlock(pl, s, 3, 1.2, 0.3);
    const pc = spawnPlayer(pl);
    const origin = v3(pc.position.x, pc.position.y, pc.position.z);
    const fwd = pc.frame.forward(v3());
    let onTop = false;
    run(pc, 70, (_t, it) => (it.moveY = 1), () => {
      if (pc.grounded && pc.groundLayer === CollisionLayer.PROP) onTop = true;
      expect(overlapsSolid(pl.collision, pc.position)).toBe(false);
    });
    expect(pc.steps).toBeGreaterThanOrEqual(1);
    expect(onTop).toBe(true);
    expect(along(pc, origin, fwd)).toBeGreaterThan(3.0); // crossed the block
    for (const a of added.splice(0)) a.pl.collision.remove(a.h);

    addBlock(pl, s, 3, 1.2, 0.5);
    const pc2 = spawnPlayer(pl);
    run(pc2, 70, (_t, it) => (it.moveY = 1), () => expect(overlapsSolid(pl.collision, pc2.position)).toBe(false));
    expect(pc2.steps).toBe(0);
    expect(along(pc2, origin, fwd)).toBeLessThan(1.4 - PLAYER.capsuleRadius + 0.1);
    expect(pc2.grounded).toBe(true);
    // ...but a jump clears it.
    run(pc2, 50, (t, it) => {
      it.moveY = 1;
      it.jumpPressed = t === 0;
    });
    expect(along(pc2, origin, fwd)).toBeGreaterThan(1.6);
  });
});

describe('U05 movement — fixed-step consistency', () => {
  it('identical per-tick trajectories at 24, 30, 60, 120 and 144 Hz through InputState + GameLoop', () => {
    const pl = planet(SEED);
    // Input timeline in seconds (aligned to every tested frame rate): [time, action].
    type Ev = [number, () => void];
    const traces: number[][][] = [];
    for (const hz of [60, 24, 30, 120, 144]) {
      const pc = new PlayerController({ id: 'S', collision: pl.collision });
      pc.spawn(spawnFoot(pl), pl.layout.spawn.forward);
      const input = new InputState();
      input.setCaptured(true);
      const intent = emptyIntent();
      const look = { sensitivity: 1, invertY: false };
      const trace: number[][] = [];
      const loop = new GameLoop((dt) => {
        pc.tick(intentFromInput(input.consumeTick(), look, intent), dt);
        trace.push([pc.position.x, pc.position.y, pc.position.z, pc.frame.q.x, pc.frame.q.w]);
      });
      const events: Ev[] = [
        [0.5, () => input.keyDown('KeyW')],
        [0.5, () => input.mouseMove(120, 0)],
        [1.0, () => input.keyDown('Space')],
        [1.0, () => input.keyUp('Space')],
        [1.5, () => input.keyDown('KeyD')],
        [2.0, () => input.keyDown('KeyQ')],
        [2.0, () => input.mouseMove(-60, 30)],
        [2.5, () => input.keyUp('KeyD')],
        [2.5, () => input.keyUp('KeyQ')],
        [3.0, () => input.keyUp('KeyW')],
      ];
      const frames = Math.round(3.5 * hz);
      for (let f = 0; f < frames; f++) {
        const t = f / hz;
        for (const [et, fn] of events) if (Math.abs(et - t) < 1e-9) fn();
        loop.frame(1 / hz, true);
      }
      traces.push(trace);
    }
    const ref = traces[0] as number[][];
    expect(ref.length).toBeGreaterThan(200);
    for (const tr of traces.slice(1)) {
      const n = Math.min(ref.length, tr.length);
      expect(Math.abs(tr.length - ref.length)).toBeLessThanOrEqual(1);
      for (let i = 0; i < n; i++) {
        const a = ref[i] as number[];
        const b = tr[i] as number[];
        for (let k = 0; k < a.length; k++) expect(Math.abs((a[k] as number) - (b[k] as number))).toBeLessThan(1e-9);
      }
    }
  });
});
