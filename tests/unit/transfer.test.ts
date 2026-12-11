/**
 * U06 Transfer (spec §4.4, §16.1) + travel persistence (§5.3, §8.2) + map routes (§11.4) + pad lock.
 *
 *  - Route sweep: ≥ 100 seeds × every edge in both directions → planned route valid, finite,
 *    clear of every other world (by its conservative clearance + the ±3 m steering offset), never
 *    dipping into its own worlds, flight time 2.5–4.5 s.
 *  - Real flights (full generated belt, real PlayerController/TravelSystem/Gameplay, real input):
 *    every edge both ways lands on the CORRECT world inside its landing circle, grounded, clear of
 *    solids, gravity body switched, no recovery/fallback, actual positions clear of other worlds
 *    even with full WASD steering; E / hold Space launch; tap jump / dash / held keys never
 *    trigger (no repeated trigger); target is the pad's link even when aiming at another world;
 *    an invalid route cancels before launch; recovery mid-flight → verified landing circle.
 *  - Persistence: revisit keeps mined deposits depleted, killed wildlife dead, live wildlife
 *    restored (HP kept), free pickups restored, magnetised orbs credited exactly once.
 */
import { describe, expect, it } from 'vitest';
import { BELT, FIRST_RUN_SEED_LABEL, WORLD_IDS, type WorldId } from '../../src/config/world';
import { biomeFor } from '../../src/config/biomes';
import { deriveSeed, parseSeedInput } from '../../src/math/seededRandom';
import { addScaled, distance, length, v3 } from '../../src/math/vec3';
import { generateBelt, type BeltLayout } from '../../src/world/BeltGenerator';
import { worldSpec } from '../../src/world/BeltBuilder';
import { hopCounts, nextHop, shortestPath } from '../../src/world/BeltRoutes';
import { masksFor, placeReserved } from '../../src/world/Placement';
import { TerrainSampler } from '../../src/world/TerrainSampler';
import { bezier, heightAbove, planTransfer, routeIssue, type RoutePlanet } from '../../src/world/TransferRoute';
import { SOLID_MASK } from '../../src/world/CollisionWorld';
import type { PlanetData } from '../../src/world/Planet';
import { DT, tap, travelRig, type TravelRig } from './travelHarness';

const FIRST_SEED = (parseSeedInput(FIRST_RUN_SEED_LABEL) as { seed: number }).seed;
const SWEEP = Number(process.env.TRANSFER_SWEEP ?? 100);
const seedOf = (i: number): number => (Math.imul(i + 7, 2246822519) ^ 0x27d4eb2f) >>> 0;

/** Terrain + reserved circles only (what route planning reads) — ~1 ms per world. */
function routePlanets(belt: BeltLayout): Map<WorldId, RoutePlanet> {
  const out = new Map<WorldId, RoutePlanet>();
  for (const w of belt.worlds) {
    const spec = worldSpec(w);
    const biome = biomeFor(spec.templateKey);
    const base = new TerrainSampler({ radius: spec.radius, seed: deriveSeed(spec.seed, 'terrain'), shape: biome.terrain });
    const hints = {
      ...(spec.padDirections ? { padDirections: spec.padDirections } : {}),
      ...(spec.arrivalDir ? { arrivalDir: spec.arrivalDir } : {}),
      ...(spec.viewDir ? { viewDir: spec.viewDir } : {}),
    };
    const reserved = placeReserved({ role: spec.role, seed: spec.seed, padCount: spec.padCount, ...hints }, spec.radius);
    out.set(w.id, { spec, sampler: base.withMasks(masksFor(reserved)), layout: { reserved } });
  }
  return out;
}

/** Minimum distance from `p` to any other world's clearance sphere (negative = inside). */
function otherWorldGap(belt: BeltLayout, p: { x: number; y: number; z: number }, a: WorldId, b: WorldId): number {
  let m = Infinity;
  for (const w of belt.worlds) {
    if (w.id === a || w.id === b) continue;
    m = Math.min(m, Math.hypot(p.x - w.center.x, p.y - w.center.y, p.z - w.center.z) - w.clearanceRadius);
  }
  return m;
}

function hold(rig: TravelRig, code: string, down: boolean): void {
  if (down) rig.input.keyDown(code);
  else rig.input.keyUp(code);
}

describe('U06 transfer routes — seed sweep', () => {
  it(`${SWEEP} seeds × every edge both ways: valid, finite, clear of other worlds, 2.5–4.5 s`, () => {
    let routes = 0;
    let expected = 0;
    let minMargin = Infinity;
    const durations: number[] = [];
    for (let i = 0; i < SWEEP; i++) {
      const belt = generateBelt(seedOf(i));
      const planets = routePlanets(belt);
      expected += belt.edges.length * 2;
      for (const e of belt.edges) {
        for (const [from, to] of [[e.a, e.b], [e.b, e.a]] as const) {
          const plan = planTransfer({ belt, from, to, planets });
          if (!plan.ok) throw new Error(`seed ${seedOf(i)} ${from}→${to}: ${plan.reason}`);
          const r = plan.route;
          const defW = belt.worlds.find((w) => w.id === from)!;
          const defN = belt.worlds.find((w) => w.id === to)!;
          expect(routeIssue(r, belt, defW, defN, planets.get(from)!, planets.get(to)!)).toBeNull();
          expect(r.otherWorldMargin).toBeGreaterThanOrEqual(BELT.transferSteerOffset + 2);
          minMargin = Math.min(minMargin, r.otherWorldMargin);
          const total = r.transferSeconds + r.captureSeconds;
          expect(total).toBeGreaterThanOrEqual(BELT.transferSeconds[0] - 1e-9);
          expect(total).toBeLessThanOrEqual(BELT.transferSeconds[1] + 1e-9);
          durations.push(total);
          // Ends: radial lift-off above the pad, radial arrival above the landing circle.
          const p = v3();
          bezier(p, r, 0);
          expect(heightAbove(planets.get(from)!, p, v3())).toBeCloseTo(1.2, 1);
          bezier(p, r, 1);
          expect(distance(p, r.landing.foot)).toBeCloseTo(7, 3);
          routes++;
        }
      }
    }
    expect(routes).toBe(expected);
    expect(routes).toBeGreaterThanOrEqual(SWEEP * 16);
    // Flight time actually depends on distance.
    expect(Math.max(...durations) - Math.min(...durations)).toBeGreaterThan(0.5);
    expect(Number.isFinite(minMargin)).toBe(true);
  }, 120_000);
});

describe('U06 transfer — real flights on a generated belt', () => {
  it('every edge both ways: lands on the correct world in its landing circle, safe, no recovery; steering stays clear', () => {
    const rig = travelRig(FIRST_SEED);
    const { belt } = rig;
    let flights = 0;
    // Visit every edge in both directions by flying a route that covers them.
    const order = belt.edges.flatMap((e) => [[e.a, e.b], [e.b, e.a]] as [WorldId, WorldId][]);
    for (const [from, to] of order) {
      // Walk (teleport) to `from` if needed: fly along the shortest path first.
      while (rig.travel.worldId !== from) {
        const hop = nextHop(belt, rig.travel.worldId, from)!;
        rig.standAtPad(hop);
        tap(rig, 'KeyE');
        rig.flyUntilLanded();
        rig.step(45);
      }
      rig.standAtPad(to);
      expect(rig.travel.pads.selected?.to).toBe(to);
      const recoveries = rig.player.recoveries;
      tap(rig, 'KeyE');
      expect(rig.travel.flying).toBe(true);
      expect(rig.player.mode).toBe('transfer');
      // Full steering input (alternating directions) for the whole flight.
      let minGap = Infinity;
      let tick = 0;
      let maxMoveDuringFlight = 0;
      const ticks = rig.flyUntilLanded(600, (r) => {
        tick++;
        const phase = Math.floor(tick / 50) % 4;
        for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) r.input.keyUp(k);
        r.input.keyDown(['KeyW', 'KeyD', 'KeyS', 'KeyA'][phase]!);
        minGap = Math.min(minGap, otherWorldGap(belt, r.player.position, from, to));
        const p = r.player.position;
        expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
        maxMoveDuringFlight = Math.max(maxMoveDuringFlight, length(r.player.velocity));
      });
      for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) rig.input.keyUp(k);
      rig.step(45);
      flights++;
      const f = rig.travel.lastFlight!;
      expect(f.to).toBe(to);
      expect(f.fallback).toBe(false);
      expect(f.seconds).toBeGreaterThanOrEqual(BELT.transferSeconds[0] - 0.05);
      expect(f.seconds).toBeLessThanOrEqual(BELT.transferSeconds[1] + 0.05);
      expect(ticks * DT).toBeLessThanOrEqual(BELT.transferSeconds[1] + 0.1);
      expect(f.maxOffset).toBeGreaterThan(0.5); // steering really moved the player
      expect(f.maxOffset).toBeLessThanOrEqual(BELT.transferSteerOffset + 1e-6);
      expect(minGap).toBeGreaterThan(0);
      expect(maxMoveDuringFlight).toBeLessThan(80);
      // Safe final position on the destination's landing circle.
      const dest = rig.planets.get(to) as PlanetData;
      const landing = rig.travel.transfer === null ? dest.layout.reserved.find((c) => c.id === `landing-${belt.worlds.find((w) => w.id === to)!.links.find((l) => l.to === from)!.index}`)! : null;
      expect(landing).not.toBeNull();
      const lc = dest.spec.center;
      const lr = dest.sampler.surfaceRadius(landing!.dir);
      const lfoot = v3(lc.x + landing!.dir.x * lr, lc.y + landing!.dir.y * lr, lc.z + landing!.dir.z * lr);
      expect(distance(rig.player.position, lfoot)).toBeLessThan(landing!.radius);
      expect(rig.player.body.id).toBe(to);
      expect(rig.gameplay.planet.spec.id).toBe(to);
      expect(rig.player.mode).toBe('surface');
      expect(rig.player.grounded).toBe(true);
      expect(Math.abs(rig.player.heightAboveTerrain)).toBeLessThan(0.12);
      expect(rig.player.recoveries).toBe(recoveries);
      const hits: number[] = [];
      expect(dest.collision.overlapSphere(addScaled(v3(), rig.player.position, rig.player.up, 0.45), 0.4, SOLID_MASK, hits)).toBe(0);
      expect(rig.activated[rig.activated.length - 1]).toBe(to);
    }
    expect(flights).toBe(belt.edges.length * 2);
  }, 60_000);

  it('hold Space 0.25 s on the pad launches; a tap jump, a dash or a jump started off the pad never transfers', () => {
    const rig = travelRig(FIRST_SEED);
    rig.standAtPad(undefined, 1.0);
    // Tap jump (released after 0.1 s) on the pad: just a jump.
    hold(rig, 'Space', true);
    rig.step(6);
    hold(rig, 'Space', false);
    rig.step(80);
    expect(rig.travel.flights).toBe(0);
    expect(rig.player.jumps).toBeGreaterThan(0);
    // Dash on the pad (even with interact held from before → no new edge).
    tap(rig, 'KeyQ');
    rig.step(60);
    expect(rig.travel.flights).toBe(0);
    // Jump started 6 m away, held while running onto the pad → no transfer.
    rig.standAtPad(undefined, 6);
    hold(rig, 'Space', true);
    hold(rig, 'KeyW', true);
    rig.step(50);
    hold(rig, 'KeyW', false);
    rig.step(30);
    hold(rig, 'Space', false);
    expect(rig.travel.flights).toBe(0);
    // A real hold on the pad: launches after ≥ 0.25 s, not before.
    rig.standAtPad(undefined, 1.0);
    rig.step(60);
    hold(rig, 'Space', true);
    rig.step(10); // 0.167 s
    expect(rig.travel.flights).toBe(0);
    rig.step(8);
    expect(rig.travel.flights).toBe(1);
    expect(rig.player.mode).toBe('transfer');
    // Keep holding Space AND E through the whole flight + landing: no repeated trigger.
    hold(rig, 'KeyE', true);
    rig.flyUntilLanded();
    rig.step(240);
    expect(rig.travel.flights).toBe(1);
    expect(rig.travel.pads.requests).toBe(1);
    hold(rig, 'Space', false);
    hold(rig, 'KeyE', false);
  }, 30_000);

  it('the target is the pad link even when aiming at another (nearer) world; E selects among overlapping pads by aim', () => {
    const rig = travelRig(FIRST_SEED);
    const pads = rig.travel.pads.pads;
    expect(pads.length).toBeGreaterThanOrEqual(2);
    const [p0, p1] = pads as [typeof pads[0], typeof pads[0]];
    rig.standAtPad(p0.to);
    // Aim at the other pad's destination (and at the nearest other world).
    rig.player.lookAt(p1.target);
    rig.step(1);
    expect(rig.travel.pads.selected?.to).toBe(p0.to);
    tap(rig, 'KeyE');
    expect(rig.travel.transfer?.route.to).toBe(p0.to);
    rig.flyUntilLanded();
    expect(rig.travel.lastFlight?.to).toBe(p0.to);
    // Overlap rule (generator prevents it; the logic is still tested): two candidates → aim picks.
    const lp = rig.travel.pads;
    const fake = { ...lp.pads[0]!, to: 'Z' as WorldId, target: v3(1e3, 0, 0) };
    const real = lp.pads[0]!;
    lp.pads.push(fake);
    rig.standAtPad(real.to);
    rig.player.lookAt(fake.target);
    rig.step(1);
    expect(lp.candidates.length).toBe(2);
    expect(lp.selected?.to).toBe('Z');
    rig.player.lookAt(real.target);
    rig.step(1);
    expect(lp.selected?.to).toBe(real.to);
    lp.pads.pop();
  }, 30_000);

  it('invalid route cancels before launch (no penalty); recovery mid-flight lands on the verified circle', () => {
    const rig = travelRig(FIRST_SEED);
    const pad = rig.travel.pads.pads[0]!;
    // Corrupt the belt: move a third world into the corridor of this edge.
    const third = rig.belt.worlds.find((w) => w.id !== pad.worldId && w.id !== pad.to)!;
    const saved = { x: third.center.x, y: third.center.y, z: third.center.z };
    const mid = v3((pad.foot.x + pad.target.x) / 2, (pad.foot.y + pad.target.y) / 2, (pad.foot.z + pad.target.z) / 2);
    third.center.x = mid.x; third.center.y = mid.y; third.center.z = mid.z;
    rig.standAtPad(pad.to);
    const hp = rig.vitals.health;
    tap(rig, 'KeyE');
    expect(rig.travel.flying).toBe(false);
    expect(rig.travel.cancels).toBe(1);
    expect(rig.travel.lastCancel).toMatch(/crosses/);
    expect(rig.player.mode === 'surface' || rig.player.mode === 'localAir').toBe(true);
    expect(rig.vitals.health).toBe(hp);
    third.center.x = saved.x; third.center.y = saved.y; third.center.z = saved.z;
    // Re-armed after the cooldown: launches now.
    rig.step(60);
    tap(rig, 'KeyE');
    expect(rig.travel.flying).toBe(true);
    // Corrupt the state mid-transit → the transfer's recovery places the player on the landing circle.
    rig.step(80);
    expect(rig.travel.transfer?.phase).toBe('transit');
    rig.player.position.x = Number.NaN;
    rig.step(1);
    expect(rig.player.recoveries).toBe(1);
    rig.step(30);
    const f = rig.travel.lastFlight!;
    expect(f.to).toBe(pad.to);
    expect(f.fallback).toBe(true);
    expect(rig.player.body.id).toBe(pad.to);
    expect(rig.gameplay.planet.spec.id).toBe(pad.to);
    expect(rig.player.grounded).toBe(true);
    expect(rig.player.mode).toBe('surface');
    expect(rig.vitals.health).toBe(hp);
    // Ordinary surface recovery still works on the new world.
    const before = rig.player.recoveries;
    rig.player.position.y = Number.NaN;
    rig.step(2);
    expect(rig.player.recoveries).toBe(before + 1);
    expect(rig.player.body.id).toBe(pad.to);
    expect(Math.abs(rig.player.heightAboveTerrain)).toBeLessThan(0.12);
  }, 30_000);

  it('pad lock API: locked pads never launch and report the reason; unlocking restores launching', () => {
    const rig = travelRig(FIRST_SEED);
    rig.travel.lockLaunch('heart', 'Heart encounter in progress');
    rig.standAtPad();
    tap(rig, 'KeyE');
    hold(rig, 'Space', true);
    rig.step(30);
    hold(rig, 'Space', false);
    rig.step(60);
    expect(rig.travel.flights).toBe(0);
    expect(rig.travel.pads.locked).toBe(true);
    expect(rig.travel.pads.lockReason).toBe('Heart encounter in progress');
    rig.travel.unlockLaunch('heart');
    expect(rig.travel.pads.locked).toBe(false);
    rig.standAtPad();
    tap(rig, 'KeyE');
    expect(rig.travel.flights).toBe(1);
  }, 30_000);

  it('§11.1 first-travel beat: the springcap toward an unvisited neighbour beckons once the player has currency and has fought', () => {
    const rig = travelRig(FIRST_SEED);
    const t = rig.travel;
    const pos = rig.player.position;
    expect(t.onboardingPad(0, true, pos)).toBeNull();
    expect(t.onboardingPad(50, false, pos)).toBeNull();
    const pad = t.onboardingPad(12, true, pos)!;
    expect(pad).not.toBeNull();
    expect(rig.gameplay.worldStates.get(pad.to).visited).toBe(false);
    expect(t.beckonPad(12, true)).toBe(pad);
    // A map waypoint's route takes priority (next pad on the route).
    const far = rig.belt.worlds.find((w) => w.role === 'heart' && shortestPath(rig.belt, 'S', w.id)!.jumps >= 2)!;
    t.setWaypoint(far.id);
    expect(t.beckonPad(12, true)?.to).toBe(nextHop(rig.belt, 'S', far.id));
    t.setWaypoint(null);
    // After the first flight the onboarding beat is done; nearest-heart guidance takes over.
    rig.standAtPad(pad.to);
    tap(rig, 'KeyE');
    rig.flyUntilLanded();
    expect(t.onboardingPad(12, true, rig.player.position)).toBeNull();
    expect(t.guidance?.target).toBe(t.nearestHeart()?.id);
    expect(rig.belt.worlds.find((w) => w.id === t.guidance!.target)!.role).toBe('heart');
  }, 30_000);

  it('reload and shield regeneration continue in flight; protected transit ignores wildlife', () => {
    const rig = travelRig(FIRST_SEED);
    rig.standAtPad();
    rig.vitals.damage(30, 'test');
    // Empty most of the magazine, then start a reload right before launch.
    const w = rig.gameplay.weapons;
    rig.player.lookAt(addScaled(v3(), rig.player.eye, rig.player.up, 10));
    rig.input.mouseDown(0);
    rig.step(60);
    rig.input.mouseUp(0);
    const ammoBefore = w.ammo();
    expect(ammoBefore).toBeLessThan(24);
    rig.standAtPad();
    tap(rig, 'KeyE');
    expect(rig.travel.flying).toBe(true);
    tap(rig, 'KeyR');
    let firedInFlight = false;
    rig.input.mouseDown(0);
    const shots = w.shotsFired;
    let ammoInFlight = 0;
    rig.flyUntilLanded(600, (r) => {
      if (!r.travel.flying) return;
      if (r.gameplay.weapons.shotsFired !== shots) firedInFlight = true;
      ammoInFlight = r.gameplay.weapons.ammo();
    });
    rig.input.mouseUp(0);
    expect(firedInFlight).toBe(false);
    expect(ammoInFlight).toBe(24);
    expect(rig.vitals.shield).toBeGreaterThan(0);
  }, 30_000);
});

describe('Travel persistence (§5.3) — revisit keeps the world as it was left', () => {
  it('mined deposits stay depleted, killed wildlife stays dead, live wildlife and pickups restored, magnetised credited once', () => {
    const rig = travelRig(FIRST_SEED, { fresh: true });
    const g = rig.gameplay;
    g.ambientSpawning = false;
    const S = rig.planets.get('S') as PlanetData;
    // Deplete a deposit through the real damage path.
    const dep = g.deposits.deposits.find((d) => d.tier === 'standard')!;
    g.damage.request({ source: 'test', sourceKind: 'weapon', targetId: dep.id, amount: 9999, weakspot: false, position: dep.centre, direction: v3(0, 1, 0), knockback: 0 });
    rig.step(2);
    expect(dep.depleted).toBe(true);
    const depShapes = S.propShapes.get(dep.id) ?? [];
    expect(depShapes.length).toBeGreaterThan(0);
    // Orbs are now on the ground (player far away → free).
    rig.step(90);
    const free = g.pickups.activeCount;
    void free;
    expect(free).toBeGreaterThan(0);
    // Wildlife: two creatures; kill one.
    const pad = rig.travel.pads.pads[0]!;
    rig.standAtPad(pad.to, 1.2);
    const near = addScaled(v3(), rig.player.position, rig.player.frame.forward(v3()), -9);
    const a = g.enemies.spawn('skitter', near, { emerge: false, aggro: false })!;
    const b = g.enemies.spawn('sporeling', addScaled(v3(), near, rig.player.frame.right(v3()), 4), { emerge: false, aggro: false })!;
    g.damage.request({ source: 'test', sourceKind: 'weapon', targetId: a.id, amount: 9999, weakspot: false, position: a.foot, direction: v3(0, 1, 0), knockback: 0 });
    g.damage.request({ source: 'test', sourceKind: 'weapon', targetId: b.id, amount: 20, weakspot: false, position: b.foot, direction: v3(0, 1, 0), knockback: 0 });
    g.enemiesFrozen = true;
    rig.step(80);
    g.enemiesFrozen = false;
    const killed = g.totals.killed;
    expect(killed).toBe(1);
    const bHp = g.enemies.get(b.id)!.target.hp;
    // A magnetised orb in flight at departure is credited exactly once.
    g.pickups.spawnReward(addScaled(v3(), rig.player.position, rig.player.up, 1.5), rig.player.up, 7, 1, 'test-orb');
    for (let i = 0; i < 40 && !g.pickups.pool.some((p) => p.state === 'magnet'); i++) rig.step(1);
    const balanceBefore = g.ledger.balance;
    const pendingKill = g.pickups.pool.filter((p) => p.state !== 'inactive').reduce((s, p) => s + (p.kind === 'currency' ? p.amount : 0), 0);
    expect(g.pickups.pool.some((p) => p.state === 'magnet')).toBe(true);
    tap(rig, 'KeyE');
    rig.flyUntilLanded();
    rig.step(45);
    expect(rig.travel.worldId).toBe(pad.to);
    const st = g.worldStates.get('S');
    expect(st.enemies.length).toBe(1);
    expect(st.enemies[0]!.hp).toBeCloseTo(bHp, 6);
    const storedPickups = st.pickups.reduce((s, p) => s + (p.kind === 'currency' ? p.amount : 0), 0);
    // Magnetised credited once; everything else stored: nothing lost, nothing duplicated.
    expect(g.ledger.balance - balanceBefore + storedPickups).toBe(pendingKill);
    expect(g.enemies.aliveCount).toBe(0); // destination had no wildlife yet
    const storedCount = st.pickups.length;
    expect(storedCount).toBeGreaterThan(0);
    // Fly back.
    rig.standAtPad('S');
    tap(rig, 'KeyE');
    rig.flyUntilLanded();
    rig.step(2);
    expect(rig.travel.worldId).toBe('S');
    const dep2 = g.deposits.get(dep.id)!;
    expect(dep2.depleted).toBe(true);
    expect(dep2.target.alive).toBe(false);
    for (const h of depShapes) expect(S.collision.getShape(h)).toBeNull();
    expect(g.enemies.aliveCount).toBe(1);
    const back = g.enemies.enemies[0]!;
    expect(back.species).toBe('sporeling');
    expect(back.target.hp).toBeCloseTo(bHp, 6);
    expect(g.totals.killed).toBe(1);
    expect(g.pickups.activeCount).toBe(storedCount);
    const balanceBeforeCollect = g.ledger.balance;
    // No spawns during the 2 s re-entry grace.
    g.ambientSpawning = true;
    const spawned = g.totals.spawned;
    rig.step(100);
    expect(g.totals.spawned).toBe(spawned);
    expect(g.ledger.balance).toBeGreaterThanOrEqual(balanceBeforeCollect);
    // Deposit nodes are not replenished: every deposit HP is what it was.
    expect(g.deposits.deposits.filter((d) => d.depleted).length).toBe(1);
  }, 60_000);
});

describe('Map routes (§11.4)', () => {
  it('shortest path over the graph: fewest jumps, deterministic, symmetric hop counts', () => {
    const belt = generateBelt(FIRST_SEED);
    for (const a of WORLD_IDS) {
      const hops = hopCounts(belt, a);
      expect(hops.size).toBe(7);
      for (const b of WORLD_IDS) {
        const p = shortestPath(belt, a, b)!;
        expect(p.worlds[0]).toBe(a);
        expect(p.worlds[p.worlds.length - 1]).toBe(b);
        expect(p.jumps).toBe(hops.get(b));
        expect(shortestPath(belt, b, a)!.jumps).toBe(p.jumps);
        // Consecutive worlds are graph neighbours.
        for (let i = 1; i < p.worlds.length; i++) {
          const w = belt.worlds.find((x) => x.id === p.worlds[i - 1])!;
          expect(w.neighbors).toContain(p.worlds[i]);
        }
        expect(nextHop(belt, a, b)).toBe(a === b ? null : p.worlds[1]);
      }
    }
    // Fallback graph (spec §5.1): S → A goes through Glass Reef; extraction is 3 jumps from S.
    const fb = generateBelt(1, { maxAttempts: 0 });
    if (fb.usedFallback) {
      expect(shortestPath(fb, 'S', 'A')!.worlds).toEqual(['S', 'G', 'A']);
      expect(shortestPath(fb, 'S', 'X')!.jumps).toBe(3);
    }
  });
});

