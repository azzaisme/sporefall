/**
 * M1 gate (spec §15) headless simulation on generated Safehaven worlds:
 *  - full laps over BOTH poles (nav-guided, through the real props) and a straight great-circle
 *    lap: no tunnelling, no stuck states, ground hover/penetration ≤ 0.12 m (exact surface
 *    distance), no recoveries;
 *  - sprint/dash straight into every solid prop and deposit: never inside a solid;
 *  - 10 simulated minutes of random movement / jump / dash / sprint / look: finite, grounded
 *    sensibly, never inside terrain or props, no recoveries.
 */
import { describe, expect, it } from 'vitest';
import { PLAYER } from '../../src/config/player';
import { Rng } from '../../src/math/seededRandom';
import { angleBetween } from '../../src/math/sphere';
import { addScaled, cross, distance, dot, isFiniteV3, normalize, sub, v3, type V3 } from '../../src/math/vec3';
import { PlayerController } from '../../src/player/PlayerController';
import { CollisionLayer } from '../../src/world/CollisionWorld';
import type { PlanetData } from '../../src/world/Planet';
import { DT, exactTerrainGap, overlapsSolid, Pilot, planet, run, signedAngle, spawnPlayer, surfaceAt } from './playerHarness';

interface Stats {
  ticks: number;
  groundedTicks: number;
  maxGap: number;
  minGap: number;
  gapSamples: number;
  overlaps: number;
  minHeight: number;
}

function newStats(): Stats {
  return { ticks: 0, groundedTicks: 0, maxGap: -Infinity, minGap: Infinity, gapSamples: 0, overlaps: 0, minHeight: Infinity };
}

function sample(pl: PlanetData, pc: PlayerController, st: Stats, gapEvery = 3): void {
  st.ticks++;
  expect(isFiniteV3(pc.position)).toBe(true);
  expect(isFiniteV3(pc.velocity)).toBe(true);
  st.minHeight = Math.min(st.minHeight, pc.heightAboveTerrain);
  if (pc.grounded) st.groundedTicks++;
  if (st.ticks % 2 === 0 && overlapsSolid(pl.collision, pc.position)) st.overlaps++;
  if (pc.grounded && pc.groundLayer === CollisionLayer.TERRAIN && st.ticks % gapEvery === 0) {
    const g = exactTerrainGap(pl.collision, pc.position);
    st.maxGap = Math.max(st.maxGap, g);
    st.minGap = Math.min(st.minGap, g);
    st.gapSamples++;
  }
}

/** Nav waypoints for a lap spawn → north pole → antipode → south pole → spawn. */
function poleLapWaypoints(pl: PlanetData): { points: V3[]; poles: V3[] } {
  const sp = pl.layout.spawn.dir;
  const north = v3(0, 1, 0);
  const south = v3(0, -1, 0);
  const anti = v3(-sp.x, -sp.y, -sp.z);
  const stops = [sp, north, anti, south, sp].map((d) => surfaceAt(pl, d));
  const nav = pl.nav;
  const points: V3[] = [];
  const nodes: number[] = [];
  for (let i = 0; i + 1 < stops.length; i++) {
    expect(nav.findPath(stops[i] as V3, stops[i + 1] as V3, nodes)).toBe(true);
    for (const n of nodes) points.push(nav.nodePosition(n, v3()));
  }
  points.push(stops[stops.length - 1] as V3);
  return { points, poles: [north, south] };
}

describe('M1 headless simulation — laps', () => {
  for (const seed of (process.env.LAP_SWEEP ? Array.from({ length: Number(process.env.LAP_SWEEP) || 40 }, (_, i) => 1000 + i * 37) : [12345, 424242, 'SAFEHAVEN', 7, 99, 2027, 31337, 'GLASS REEF'])) {
    it(`seed ${seed}: nav-guided lap over both poles, no stuck states, ground error ≤ 0.12 m`, () => {
      const pl = planet(seed);
      const pc = spawnPlayer(pl);
      const { points, poles } = poleLapWaypoints(pl);
      const pilot = new Pilot(points, 1.0);
      const st = newStats();
      const closest = poles.map(() => Infinity);
      let pathLen = 0;
      for (let i = 1; i < points.length; i++) pathLen += distance(points[i - 1] as V3, points[i] as V3);
      // Generous budget: path length at walk speed × 1.8 + 5 s.
      const budget = Math.ceil(((pathLen / PLAYER.walkSpeed) * 1.8 + 5) / DT);
      let lastIndex = 1;
      let lastProgressTick = 0;
      let ticks = 0;
      const up = v3();
      while (!pilot.done && ticks < budget) {
        pc.tick(pilot.next(pc, DT), DT);
        ticks++;
        sample(pl, pc, st);
        pl.collision.upAt(pc.position, up);
        poles.forEach((p, i) => (closest[i] = Math.min(closest[i] as number, angleBetween(up, p))));
        if (pilot.index !== lastIndex) {
          lastIndex = pilot.index;
          lastProgressTick = ticks;
        }
        // Stuck: no waypoint reached for 3 s.
        expect(ticks - lastProgressTick, `stuck near waypoint ${pilot.index}/${points.length}`).toBeLessThan(180);
      }
      expect(pilot.done).toBe(true);
      expect(pathLen).toBeGreaterThan(2 * Math.PI * pl.spec.radius * 0.95);
      // Crossed both poles (nav nodes are ~2 m apart → within ~6°).
      // (The nav node nearest a pole may be displaced by a prop standing on it.)
      for (const a of closest) expect(a).toBeLessThan((10 * Math.PI) / 180);
      // Rarely needed: a jump over a borderline (~50°) spot just off the nav line.
      if (process.env.LAP_SWEEP && pilot.unstickJumps > 0) console.log(`UNSTICK ${seed} ${pilot.unstickJumps}`);
      expect(pilot.unstickJumps).toBeLessThanOrEqual(3);
      expect(pc.recoveries).toBe(0);
      expect(st.overlaps).toBe(0);
      expect(st.minHeight).toBeGreaterThan(-PLAYER.maxGroundError);
      expect(st.gapSamples).toBeGreaterThan(100);
      expect(st.maxGap).toBeLessThanOrEqual(PLAYER.maxGroundError);
      expect(st.minGap).toBeGreaterThanOrEqual(-PLAYER.maxGroundError);
      expect(st.groundedTicks / st.ticks).toBeGreaterThan(0.85);
    }, 60_000);
  }

  it('straight great-circle lap over both poles (clear meridian) holds the line', () => {
    // Find a seed + meridian whose whole loop is walkable and solid-free with margin.
    let found: { pl: PlanetData; normal: V3 } | null = null;
    // Chunk 19: the tall framing (solid, every world) blocks more meridians, so the search scans
    // more seeds; the lap requirements below are unchanged.
    for (const seed of [3, 2, 11, 17, 23, 31, 5, 7, 13, 19, 29, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97, 101, 103, 107, 109, 113]) {
      const pl = planet(seed);
      const hits: number[] = [];
      for (let lon = 0; lon < 180 && !found; lon += 2) {
        const a = (lon * Math.PI) / 180;
        const n = v3(Math.cos(a), 0, Math.sin(a));
        const w = cross(v3(), n, v3(0, 1, 0));
        let ok = true;
        for (let k = 0; k < 600 && ok; k++) {
          const t = (k / 600) * Math.PI * 2;
          const d = normalize(v3(), v3(w.x * Math.sin(t), Math.cos(t), w.z * Math.sin(t)));
          if (pl.sampler.slopeDeg(d) > 35) ok = false;
          for (const h of [0.42, 0.9, 1.38]) {
            if (pl.collision.overlapSphere(surfaceAt(pl, d, h), 0.42 + 0.5, CollisionLayer.PROP | CollisionLayer.DEPOSIT, hits) > 0) ok = false;
          }
        }
        if (ok) found = { pl, normal: n };
      }
      if (found) break;
    }
    expect(found).not.toBeNull();
    const { pl, normal } = found as { pl: PlanetData; normal: V3 };
    // Start on the equator of that meridian, heading along normal × up (south first).
    const w = cross(v3(), normal, v3(0, 1, 0));
    const startDir = normalize(v3(), w);
    const pc = new PlayerController({ id: 'S', collision: pl.collision });
    pc.spawn(surfaceAt(pl, startDir), cross(v3(), normal, startDir));
    const st = newStats();
    const up = v3();
    let maxOff = 0;
    let travelled = 0;
    let prev = v3(pc.position.x, pc.position.y, pc.position.z);
    let north = Infinity;
    let south = Infinity;
    const lapTicks = Math.ceil((2 * Math.PI * pl.spec.radius) / PLAYER.walkSpeed / DT) + 40;
    run(pc, lapTicks, (_t, it) => {
      // Steer along the circle: desired tangent = normal × up (direction of travel), with a
      // small cross-track correction.
      pl.collision.upAt(pc.position, up);
      const tan = normalize(v3(), cross(v3(), normal, up));
      const off = dot(sub(v3(), pc.position, pl.spec.center), normal);
      addScaled(tan, tan, normal, -Math.max(-0.5, Math.min(0.5, off * 0.8)));
      addScaled(tan, tan, up, -dot(tan, up));
      normalize(tan, tan);
      const ang = signedAngle(pc.frame.forward(v3()), tan, up);
      it.yawDelta = Math.max(-0.1, Math.min(0.1, ang));
      it.moveY = 1;
    }, () => {
      sample(pl, pc, st, 2);
      pl.collision.upAt(pc.position, up);
      north = Math.min(north, angleBetween(up, v3(0, 1, 0)));
      south = Math.min(south, angleBetween(up, v3(0, -1, 0)));
      maxOff = Math.max(maxOff, Math.abs(dot(sub(v3(), pc.position, pl.spec.center), normal)));
      travelled += distance(prev, pc.position);
      prev = v3(pc.position.x, pc.position.y, pc.position.z);
    });
    expect(travelled).toBeGreaterThan(2 * Math.PI * pl.spec.radius);
    expect(north).toBeLessThan(0.01);
    expect(south).toBeLessThan(0.01);
    expect(maxOff).toBeLessThan(0.25);
    expect(pc.recoveries).toBe(0);
    expect(st.overlaps).toBe(0);
    expect(st.groundedTicks).toBe(st.ticks);
    expect(st.maxGap).toBeLessThanOrEqual(PLAYER.maxGroundError);
    expect(st.minGap).toBeGreaterThanOrEqual(-PLAYER.maxGroundError);
  }, 60_000);
});

describe('M1 headless simulation — no tunnelling', () => {
  it('sprint + dash (ground and air) straight into every solid prop never ends inside it', () => {
    const pl = planet(12345);
    const C = pl.collision;
    const R = pl.spec.radius;
    const solids = pl.layout.props.filter((p) => p.solid);
    expect(solids.length).toBeGreaterThan(10);
    let runs = 0;
    for (const prop of solids) {
      for (const [approach, airborne] of [[5, false], [4, true]] as const) {
        // Start `approach` metres away (along a deterministic tangent), facing the prop.
        const pd = normalize(v3(), prop.dir);
        const t = normalize(v3(), cross(v3(), pd, Math.abs(pd.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0)));
        const ang = approach / R;
        const d = normalize(v3(), v3(pd.x * Math.cos(ang) + t.x * Math.sin(ang), pd.y * Math.cos(ang) + t.y * Math.sin(ang), pd.z * Math.cos(ang) + t.z * Math.sin(ang)));
        const foot = surfaceAt(pl, d);
        if (overlapsSolid(C, foot, -0.2)) continue; // start spot occupied by another prop
        const pc = new PlayerController({ id: 'S', collision: C });
        const toward = sub(v3(), surfaceAt(pl, pd), foot);
        pc.spawn(foot, toward);
        runs++;
        run(pc, 70, (k, it) => {
          it.moveY = 1;
          it.sprintHeld = true;
          it.jumpPressed = airborne && k === 2;
          it.dashPressed = k === (airborne ? 12 : 4);
        }, () => {
          expect(overlapsSolid(C, pc.position), `inside ${prop.id}`).toBe(false);
          expect(pc.heightAboveTerrain).toBeGreaterThan(-PLAYER.maxGroundError);
        });
        expect(pc.recoveries).toBe(0);
        expect(pc.dashes).toBe(1);
      }
    }
    expect(runs).toBeGreaterThan(15);
  }, 60_000);
});

describe('M1 headless simulation — 10 minute soak', () => {
  it('10 simulated minutes of random movement/jump/dash/sprint/look stay finite and grounded sensibly', () => {
    const pl = planet('SAFEHAVEN');
    const pc = spawnPlayer(pl);
    const rng = new Rng(0x5eed);
    const st = newStats();
    let mx = 0;
    let my = 1;
    let yawRate = 0;
    let sprint = false;
    let nextChange = 0;
    let maxHeight = 0;
    let airStreak = 0;
    let maxAirStreak = 0;
    const visited = new Set<string>();
    const ticks = 10 * 60 * 60;
    const up = v3();
    run(pc, ticks, (t, it) => {
      if (t >= nextChange) {
        nextChange = t + rng.int(20, 150);
        mx = rng.chance(0.4) ? rng.pick([-1, 0, 1]) : 0;
        my = rng.pick([1, 1, 1, 0, -1]);
        yawRate = rng.chance(0.5) ? rng.range(-4, 4) : 0;
        sprint = rng.chance(0.4);
        if (pc.sprintMode === 'hold' && rng.chance(0.05)) pc.sprintMode = 'toggle';
        else if (rng.chance(0.05)) pc.sprintMode = 'hold';
        pc.mining = rng.chance(0.15);
      }
      it.moveX = mx;
      it.moveY = my;
      it.yawDelta = yawRate * DT;
      it.pitchDelta = rng.range(-0.05, 0.05);
      it.sprintHeld = sprint;
      it.sprintPressed = rng.chance(0.01);
      it.jumpPressed = rng.chance(0.012);
      it.jumpHeld = it.jumpPressed;
      it.dashPressed = rng.chance(0.006);
      if (rng.chance(0.002)) pc.notifyShotFired();
    }, () => {
      sample(pl, pc, st, 25);
      const h = pc.heightAboveTerrain;
      maxHeight = Math.max(maxHeight, h);
      airStreak = pc.grounded ? 0 : airStreak + 1;
      maxAirStreak = Math.max(maxAirStreak, airStreak);
      pl.collision.upAt(pc.position, up);
      visited.add(`${Math.round(up.x * 9)},${Math.round(up.y * 9)},${Math.round(up.z * 9)}`);
      expect(pc.frame.isValid()).toBe(true);
      expect(Math.abs(dot(pc.frame.up(v3()), up))).toBeGreaterThan(0.999);
    });
    expect(st.ticks).toBe(ticks);
    expect(pc.recoveries).toBe(0);
    expect(st.overlaps).toBe(0);
    expect(st.minHeight).toBeGreaterThan(-PLAYER.maxGroundError);
    expect(st.maxGap).toBeLessThanOrEqual(PLAYER.maxGroundError);
    expect(st.minGap).toBeGreaterThanOrEqual(-PLAYER.maxGroundError);
    // Grounded most of the time; never airborne longer than a jump off the tallest prop.
    expect(st.groundedTicks / st.ticks).toBeGreaterThan(0.6);
    expect(maxAirStreak * DT).toBeLessThan(2.5);
    expect(maxHeight).toBeLessThan(9);
    // Actually roamed the world (many distinct regions).
    expect(visited.size).toBeGreaterThan(40);
    expect(pc.jumps).toBeGreaterThan(200);
    expect(pc.dashes).toBeGreaterThan(50);
  }, 60_000);
});
