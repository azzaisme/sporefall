/**
 * U04 Radial orientation (spec §4.3, §16.1): parallel transport of the tangent heading through a
 * full great-circle loop, over both poles, with antiparallel input and near-vertical pitch. The
 * basis must stay finite and orthonormal, up must equal the radial up, and the heading must never
 * snap. Also exercised on a real generated planet through the PlayerController.
 */
import { describe, expect, it } from 'vitest';
import { qRotate, quat } from '../../src/math/quat';
import { Rng } from '../../src/math/seededRandom';
import { angleBetween } from '../../src/math/sphere';
import { addScaled, cross, dot, length, normalize, set, v3, type ReadonlyV3, type V3 } from '../../src/math/vec3';
import { PITCH_LIMIT_RAD, RadialFrame } from '../../src/player/RadialFrame';
import { planet, run, signedAngle, spawnPlayer } from './playerHarness';

function expectOrthonormal(f: RadialFrame, up?: ReadonlyV3): void {
  const u = f.up(v3());
  const r = f.right(v3());
  const fw = f.forward(v3());
  for (const a of [u, r, fw]) {
    expect(Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.z)).toBe(true);
    expect(Math.abs(length(a) - 1)).toBeLessThan(1e-9);
  }
  expect(Math.abs(dot(u, r))).toBeLessThan(1e-9);
  expect(Math.abs(dot(u, fw))).toBeLessThan(1e-9);
  expect(Math.abs(dot(r, fw))).toBeLessThan(1e-9);
  // Right-handed: right = forward × up.
  const c = cross(v3(), fw, u);
  expect(dot(c, r)).toBeGreaterThan(1 - 1e-9);
  if (up) expect(dot(u, up)).toBeGreaterThan(1 - 1e-12);
}

/** Point on the great circle spanned by unit a, b (orthonormal) at angle t. */
function circle(a: ReadonlyV3, b: ReadonlyV3, t: number, out: V3): V3 {
  return set(out, a.x * Math.cos(t) + b.x * Math.sin(t), a.y * Math.cos(t) + b.y * Math.sin(t), a.z * Math.cos(t) + b.z * Math.sin(t));
}

/**
 * Walk the frame around the great circle (a, b) in `n` steps, starting with heading at angle
 * `offset` (radians, CCW) from the direction of travel. Parallel transport along a geodesic
 * preserves the angle to the geodesic's tangent exactly; returns the max deviation.
 */
function loopDeviation(a: V3, b: V3, n: number, offset: number): { maxDev: number; final: V3; initial: V3; maxStepTurn: number } {
  const f = new RadialFrame(a, b);
  f.yaw(offset);
  const initial = f.forward(v3());
  const up = v3();
  const tan = v3();
  const prevFwd = f.forward(v3());
  let maxDev = 0;
  let maxStepTurn = 0;
  for (let i = 1; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    circle(a, b, t, up);
    normalize(up, up);
    f.transportTo(up);
    expectOrthonormal(f, up);
    // Tangent of travel at t.
    set(tan, -a.x * Math.sin(t) + b.x * Math.cos(t), -a.y * Math.sin(t) + b.y * Math.cos(t), -a.z * Math.sin(t) + b.z * Math.cos(t));
    const fw = f.forward(v3());
    const dv = signedAngle(tan, fw, up) - offset;
    maxDev = Math.max(maxDev, Math.abs(Math.atan2(Math.sin(dv), Math.cos(dv))));
    maxStepTurn = Math.max(maxStepTurn, angleBetween(prevFwd, fw));
    prevFwd.x = fw.x;
    prevFwd.y = fw.y;
    prevFwd.z = fw.z;
  }
  return { maxDev, final: f.forward(v3()), initial, maxStepTurn };
}

describe('U04 radial orientation', () => {
  it('full great-circle loop: heading stays on the path and returns exactly', () => {
    const a = normalize(v3(), v3(0.3, 0.2, 0.93));
    const b = normalize(v3(), cross(v3(), a, normalize(v3(), v3(1, -0.4, 0.2))));
    for (const n of [90, 720, 5000]) {
      const r = loopDeviation(a, b, n, 0);
      expect(r.maxDev).toBeLessThan(1e-9);
      expect(angleBetween(r.final, r.initial)).toBeLessThan(1e-8);
      // No snap: per step the heading turns only as much as the up does (2π/n).
      expect(r.maxStepTurn).toBeLessThan((2 * Math.PI) / n + 1e-9);
    }
  });

  it('meridian loops over both poles, with headings along and across the path', () => {
    for (const lon of [0, 0.7, 2.1, Math.PI / 2]) {
      const a = v3(Math.cos(lon), 0, Math.sin(lon)); // equator
      const b = v3(0, 1, 0); // through the north pole first, then the south pole
      for (const offset of [0, 0.6, Math.PI / 2, -2.4, Math.PI]) {
        const r = loopDeviation(a, b, 720, offset);
        expect(r.maxDev).toBeLessThan(1e-9);
        expect(angleBetween(r.final, r.initial)).toBeLessThan(1e-8);
      }
    }
  });

  it('passes exactly through the poles (up = ±Y) without degeneracy', () => {
    const f = new RadialFrame(v3(1, 0, 0), v3(0, 1, 0));
    const steps = [v3(1, 1, 0), v3(0, 1, 0), v3(-1, 1, 0), v3(-1, 0, 0), v3(-1, -1, 0), v3(0, -1, 0), v3(1, -1, 0), v3(1, 0, 0)];
    for (const s of steps) {
      const up = normalize(v3(), s);
      f.transportTo(up);
      expectOrthonormal(f, up);
      // Heading stays in the meridian plane (z = 0): no sideways snap at the pole.
      expect(Math.abs(f.forward(v3()).z)).toBeLessThan(1e-9);
    }
    expect(dot(f.forward(v3()), v3(0, 1, 0))).toBeGreaterThan(1 - 1e-9);
  });

  it('antiparallel input is deterministic: π about the previous right, basis stays valid', () => {
    const up0 = normalize(v3(), v3(0.2, 0.9, -0.3));
    const fwd0 = normalize(v3(), cross(v3(), up0, v3(1, 0, 0)));
    const f1 = new RadialFrame(up0, fwd0);
    const f2 = new RadialFrame(up0, fwd0);
    const right0 = f1.right(v3());
    const down = v3(-up0.x, -up0.y, -up0.z);
    f1.transportTo(down);
    f2.transportTo(down);
    expectOrthonormal(f1, down);
    expect(f1.q).toEqual(f2.q);
    // Rotation by π about the old right flips forward, keeps right.
    expect(dot(f1.right(v3()), right0)).toBeGreaterThan(1 - 1e-9);
    expect(dot(f1.forward(v3()), fwd0)).toBeLessThan(-1 + 1e-9);
    // Nearly antiparallel inputs agree with the exact case (continuous, no random axis).
    const near = normalize(v3(), addScaled(v3(), down, right0, 1e-7));
    const f3 = new RadialFrame(up0, fwd0);
    f3.transportTo(near);
    expectOrthonormal(f3, near);
    expect(angleBetween(f3.forward(v3()), f1.forward(v3()))).toBeLessThan(1e-5);
    // Antiparallel with the axis orthogonal to the tangent plane — still valid.
    const f4 = new RadialFrame(v3(0, 1, 0), v3(0, 0, -1));
    f4.transportTo(v3(0, -1, 0));
    expectOrthonormal(f4, v3(0, -1, 0));
  });

  it('near-vertical pitch is clamped in camera space; heading and camera basis stay valid, no roll', () => {
    const rng = new Rng(77);
    const f = new RadialFrame(normalize(v3(), v3(0.5, -0.5, 0.7)), v3(1, 0, 0));
    for (const target of [10, -10, PITCH_LIMIT_RAD + 1e-6, -PITCH_LIMIT_RAD - 1e-3]) {
      f.pitch = 0;
      f.addPitch(target);
      expect(Math.abs(f.pitch)).toBeLessThanOrEqual(PITCH_LIMIT_RAD + 1e-12);
      expect(Math.abs(f.pitch)).toBeCloseTo(PITCH_LIMIT_RAD, 9);
      for (let i = 0; i < 50; i++) {
        f.yaw(rng.range(-0.4, 0.4));
        expectOrthonormal(f);
        const up = f.up(v3());
        const view = f.viewDir(v3());
        expect(Math.abs(length(view) - 1)).toBeLessThan(1e-9);
        expect(Math.abs(Math.asin(dot(view, up)) - f.pitch)).toBeLessThan(1e-9);
        // Camera basis from the camera quaternion: forward = view, right ⟂ radial up (no roll),
        // camera up on the radial-up side.
        const cq = f.cameraQuat(quat());
        const cf = qRotate(v3(), cq, v3(0, 0, -1));
        const cr = qRotate(v3(), cq, v3(1, 0, 0));
        const cu = qRotate(v3(), cq, v3(0, 1, 0));
        expect(dot(cf, view)).toBeGreaterThan(1 - 1e-9);
        expect(Math.abs(dot(cr, up))).toBeLessThan(1e-9);
        expect(dot(cu, up)).toBeGreaterThan(0);
      }
    }
    // Non-finite input is ignored.
    f.addPitch(Number.NaN);
    f.yaw(Number.POSITIVE_INFINITY);
    expect(f.isValid()).toBe(true);
  });

  it('random up walk with yaw: no snap, heading change bounded by up change + yaw', () => {
    const rng = new Rng(2024);
    const f = new RadialFrame(v3(0, 0, 1), v3(1, 0, 0));
    const up = v3(0, 0, 1);
    const prevFwd = f.forward(v3());
    const nu = v3();
    for (let i = 0; i < 20000; i++) {
      // Up moves by ≤ 2° in a random direction (crossing the poles many times).
      set(nu, up.x + rng.range(-0.035, 0.035), up.y + rng.range(-0.035, 0.035), up.z + rng.range(-0.035, 0.035));
      normalize(nu, nu);
      const dUp = angleBetween(up, nu);
      f.transportTo(nu);
      const yaw = rng.chance(0.3) ? rng.range(-0.05, 0.05) : 0;
      f.yaw(yaw);
      set(up, nu.x, nu.y, nu.z);
      const fw = f.forward(v3());
      expect(angleBetween(prevFwd, fw)).toBeLessThanOrEqual(dUp + Math.abs(yaw) + 1e-9);
      if (i % 97 === 0) expectOrthonormal(f, up);
      set(prevFwd, fw.x, fw.y, fw.z);
    }
    expectOrthonormal(f, up);
  });

  it('degenerate reset (forward parallel to up) falls back to a valid tangent', () => {
    const f = new RadialFrame(v3(0, 1, 0), v3(0, 5, 0));
    expectOrthonormal(f, v3(0, 1, 0));
    f.reset(v3(0, 0, 0.0001), v3(0, 0, 1));
    expectOrthonormal(f, v3(0, 0, 1));
  });

  it('on a real generated planet the controller keeps heading ⟂ radial up while turning and walking', () => {
    const pl = planet(12345);
    const pc = spawnPlayer(pl);
    const up = v3();
    run(pc, 900, (t, it) => {
      it.moveY = 1;
      it.moveX = t % 300 < 150 ? 0.4 : -0.4;
      it.yawDelta = 0.03 * Math.sin(t * 0.05);
      it.pitchDelta = t % 200 < 100 ? 0.02 : -0.02;
    }, () => {
      pl.collision.upAt(pc.position, up);
      expectOrthonormal(pc.frame);
      // Frame up is the radial up of the position at the start of the tick; the foot moves at
      // most ~0.25 m per tick on an 18 m world, so they agree within that arc.
      expect(angleBetween(pc.frame.up(v3()), up)).toBeLessThan(0.02);
      expect(Math.abs(pc.frame.pitch)).toBeLessThanOrEqual(PITCH_LIMIT_RAD + 1e-12);
    });
    expect(pc.recoveries).toBe(0);
  });
});
