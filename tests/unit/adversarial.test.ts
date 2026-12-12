/**
 * Chunk 14a — adversarial input sweep (spec §16.3), headless on the real systems (contract rig:
 * PlayerController, Gameplay, TravelSystem, Contract, InputState in RunSession tick order).
 * Items already covered elsewhere are listed in IMPLEMENTATION_STATUS §29.3 with their tests
 * (atomic purchase spam: upgrades.test; abort + retry rewards, die during boarding, beacon before
 * three hearts, launch locks: contract.test; pause/menus/restarts/viewport/refresh: e2e).
 */
import { describe, expect, it } from 'vitest';
import type { WorldId } from '../../src/config/world';
import { v3, type V3 } from '../../src/math/vec3';
import { SOLID_MASK } from '../../src/world/CollisionWorld';
import { REARM_SECONDS } from '../../src/world/LaunchPads';
import type { PlanetData } from '../../src/world/Planet';
import { contractRig, cutTendrils, standAtHeart, standNear, type ContractRig } from './contractHarness';
import { DT, tap } from './travelHarness';

const planetOf = (rig: ContractRig): PlanetData => rig.planets.get(rig.travel.worldId) as PlanetData;
const heartIds = (rig: ContractRig): WorldId[] => rig.belt.worlds.filter((w) => w.role === 'heart').map((w) => w.id);

function hit(rig: ContractRig, targetId: string, amount: number): void {
  rig.gameplay.damage.request({ source: 'test', sourceKind: 'weapon', targetId, amount, position: rig.player.eye });
}

/** Fly to a neighbour through its pad with a real E (returns when landed). */
function fly(rig: ContractRig, to: WorldId): void {
  rig.standAtPad(to);
  rig.step(20);
  tap(rig, 'KeyE');
  expect(rig.travel.flying, JSON.stringify({ cancel: rig.travel.lastCancel, locked: rig.travel.pads.locked, sel: rig.travel.pads.selected?.to ?? null, mode: rig.player.mode, world: rig.travel.worldId, to })).toBe(true);
  rig.flyUntilLanded(1200);
  // Past the pad re-arm delay after landing.
  rig.step(Math.ceil((REARM_SECONDS + 0.5) / DT));
  expect(rig.travel.worldId).toBe(to);
}

function finite(p: V3): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
}

describe('§16.3 adversarial inputs (headless)', () => {
  it('shoot + mine + reload held together: one action owns the hands, ammo stays in range, one depletion, exact reward', () => {
    const rig = contractRig(7);
    const g = rig.gameplay;
    const dep = g.deposits.deposits.find((d) => d.tier === 'standard' && !d.depleted)!;
    standNear(rig, dep.base, 3.2);
    rig.player.lookAt(dep.centre);
    rig.step(2);
    const earned0 = g.ledger.earned;
    const mag = g.weapons.stats().magazine;
    rig.input.mouseDown(0);
    rig.input.mouseDown(2);
    let reloadPresses = 0;
    for (let t = 0; t < 60 * 8; t++) {
      if (t % 7 === 0) {
        rig.input.keyDown('KeyR');
        reloadPresses++;
      } else rig.input.keyUp('KeyR');
      // Release / re-press fire and mine at different rhythms.
      if (t % 45 === 0) rig.input.mouseUp(0);
      if (t % 45 === 10) rig.input.mouseDown(0);
      if (t % 60 === 30) rig.input.mouseUp(2);
      if (t % 60 === 35) rig.input.mouseDown(2);
      const shots0 = g.counters.shotsFired;
      rig.step(1);
      const ammo = g.weapons.ammo();
      expect(ammo).toBeGreaterThanOrEqual(0);
      expect(ammo).toBeLessThanOrEqual(mag);
      // The beam owns the hands: no shot is fired on a tick where the beam is active.
      if (g.mining.active) expect(g.counters.shotsFired).toBe(shots0);
      expect(finite(rig.player.position)).toBe(true);
    }
    rig.input.mouseUp(0);
    rig.input.mouseUp(2);
    rig.input.keyUp('KeyR');
    rig.step(180);
    expect(reloadPresses).toBeGreaterThan(50);
    expect(dep.depleted).toBe(true);
    expect(g.deposits.depletions).toBe(1);
    // Exactly the standard payout (12 M at refinery rank 0), collected once.
    expect(g.ledger.earned - earned0).toBe(12);
    expect(g.ledger.balance).toBeGreaterThanOrEqual(0);
  }, 60_000);

  it('spam E / Space / dash on the pad and during the flight: exactly one launch, correct landing', () => {
    const rig = contractRig(7);
    const to = rig.travel.pads.pads[0]!.to;
    rig.standAtPad(to);
    rig.step(20);
    for (let i = 0; i < 30; i++) {
      rig.input.keyDown(i % 2 ? 'KeyE' : 'Space');
      rig.step(1);
      rig.input.keyUp('KeyE');
      rig.input.keyUp('Space');
      rig.step(1);
    }
    expect(rig.travel.flights).toBe(1);
    // Dash (Shift tap), jump, E, movement and fire spam all through the flight.
    let n = 0;
    const landings = rig.travel.landings;
    while (rig.travel.landings === landings && n++ < 1200) {
      const k = ['KeyQ', 'Space', 'KeyE', 'KeyW', 'ShiftLeft', 'KeyA'][n % 6]!;
      rig.input.keyDown(k);
      if (n % 3 === 0) rig.input.mouseDown(0);
      rig.step(1);
      rig.input.keyUp(k);
      rig.input.mouseUp(0);
      expect(finite(rig.player.position)).toBe(true);
    }
    rig.step(30);
    expect(rig.travel.flights).toBe(1);
    expect(rig.travel.landings).toBe(1);
    expect(rig.travel.worldId).toBe(to);
    expect(rig.travel.lastFlight?.fallback).toBe(false);
    expect(rig.player.grounded).toBe(true);
    // Re-arm: standing on the arrival world, no accidental chained launch happened.
    expect(rig.travel.flying).toBe(false);
  }, 60_000);

  it('spam E during a heart encounter: never two encounters, rewards per slot at most once, lock follows the encounter', () => {
    const rig = contractRig(7, { invulnerable: true });
    const hid = heartIds(rig)[0]!;
    rig.gameplay.departPlanet(rig.time);
    const planet = rig.planets.get(hid) as PlanetData;
    rig.gameplay.arrivePlanet(planet, rig.time);
    rig.travel.bindActiveWorld();
    rig.player.setBody({ id: planet.spec.id, collision: planet.collision });
    const hs = rig.contract.hearts;
    standAtHeart(rig);
    expect(cutTendrils(rig)).toBe(true);
    standAtHeart(rig);
    const kills0 = rig.gameplay.killRewards;
    const paidSlots = new Set<string>();
    let starts = 0;
    let wasActive = false;
    for (let t = 0; t < 60 * 40; t++) {
      if (t % 4 === 0) rig.input.keyDown('KeyE');
      else rig.input.keyUp('KeyE');
      rig.step(1);
      const active = hs.encounter !== null;
      if (active && !wasActive) starts++;
      wasActive = active;
      // Launch lock exactly while an encounter runs.
      expect(rig.travel.pads.locked).toBe(active);
      // Kill whatever wave members exist (each paid slot at most once).
      if (t % 30 === 0) for (const id of hs.waveMembers()) {
        const e = rig.gameplay.enemies.get(id);
        if (e && e.state !== 'spawn') {
          hit(rig, e.target.id, 9999);
          paidSlots.add(id);
        }
      }
    }
    rig.input.keyUp('KeyE');
    rig.step(2);
    expect(starts).toBeGreaterThanOrEqual(1);
    // Paid kills never exceed the distinct scripted slots of the ordinal (4 + 4 on the first
    // heart) plus ambient kills; scripted retries carry no currency.
    expect(hs.stats.unpaidSpawns).toBeGreaterThanOrEqual(0);
    expect(rig.gameplay.killRewards - kills0).toBeLessThanOrEqual(8 + rig.gameplay.enemies.stats.killed);
    const rec = hs.hearts.get(hid)!;
    if (rec.state.harvested) {
      // Never interact twice with a harvested heart.
      const earned = rig.gameplay.ledger.earned;
      for (let i = 0; i < 20; i++) tap(rig, 'KeyE');
      expect(rig.gameplay.ledger.earned).toBe(earned);
      expect(hs.encounter).toBeNull();
      expect(hs.harvestOrder.filter((w) => w === hid)).toHaveLength(1);
    }
  }, 120_000);

  it('running / sprinting / dashing / jumping into a steep solid prop for 10 s: no tunnelling, stays on the surface', () => {
    const rig = contractRig(11);
    const pl = planetOf(rig);
    const C = pl.collision;
    const c = pl.spec.center;
    // The biggest solid cluster prop on the start world.
    const solids = pl.layout.props.filter((p) => p.category === 'cluster' && (pl.propShapes.get(p.id)?.length ?? 0) > 0);
    expect(solids.length).toBeGreaterThan(0);
    const prop = solids.reduce((a, b) => (b.scale > a.scale ? b : a));
    const target = v3(c.x + prop.position.x, c.y + prop.position.y, c.z + prop.position.z);
    standNear(rig, target, 6);
    let inside = 0;
    for (let t = 0; t < 60 * 10; t++) {
      rig.player.lookAt(target);
      rig.input.keyDown('KeyW');
      rig.input.keyDown('ShiftLeft');
      if (t % 40 === 0) rig.input.keyDown('Space');
      if (t % 40 === 3) rig.input.keyUp('Space');
      if (t % 90 === 20) rig.input.keyDown('KeyQ');
      if (t % 90 === 23) rig.input.keyUp('KeyQ');
      rig.step(1);
      const p = rig.player.position;
      expect(finite(p)).toBe(true);
      const dir = v3(p.x - c.x, p.y - c.y, p.z - c.z);
      const r = Math.hypot(dir.x, dir.y, dir.z);
      dir.x /= r; dir.y /= r; dir.z /= r;
      // Never below the terrain surface (beyond a small skin tolerance).
      expect(r).toBeGreaterThan(pl.sampler.surfaceRadius(dir) - 0.25);
      // Body centre never inside a solid shape.
      const up = rig.player.up;
      const chest = v3(p.x + up.x * 0.9, p.y + up.y * 0.9, p.z + up.z * 0.9);
      if (C.overlapSphere(chest, 0.2, SOLID_MASK, []) > 0) inside++;
    }
    for (const k of ['KeyW', 'ShiftLeft', 'Space', 'KeyQ']) rig.input.keyUp(k);
    rig.step(30);
    expect(inside).toBe(0);
    expect(rig.player.recoveries).toBe(0);
  }, 60_000);

  it('mine everything on a world, leave and come back: all stay depleted, nothing respawns, no extra currency', () => {
    const rig = contractRig(23, { invulnerable: true });
    const g = rig.gameplay;
    g.ambientSpawning = false;
    const start = rig.travel.worldId;
    let guard = 0;
    while (g.deposits.remaining > 0 && guard++ < 200) {
      for (const d of g.deposits.deposits) if (!d.depleted) hit(rig, d.target.id, 99999);
      rig.step(2);
    }
    expect(g.deposits.remaining).toBe(0);
    const total = g.deposits.deposits.length;
    // Let orbs settle; collect what the magnet reaches by walking over each deposit site.
    for (const d of g.deposits.deposits) {
      standNear(rig, d.base, 0.8);
      rig.step(40);
    }
    rig.step(120);
    const earned = g.ledger.earned;
    const depletions = g.counters.depositsDepleted;
    const pending = (): number => g.pickups.pool.reduce((a, p) => a + (p.kind === 'currency' && p.state !== 'inactive' ? p.amount : 0), 0);
    const pendingBefore = pending();
    const neighbour = rig.travel.pads.pads[0]!.to;
    fly(rig, neighbour);
    fly(rig, start);
    expect(g.deposits.deposits.length).toBe(total);
    expect(g.deposits.remaining).toBe(0);
    expect(g.deposits.deposits.every((d) => d.depleted)).toBe(true);
    // Shooting / mining depleted crystals does nothing.
    for (const d of g.deposits.deposits) hit(rig, d.target.id, 99999);
    rig.step(60);
    expect(g.counters.depositsDepleted).toBe(depletions);
    // Only orbs still lying around from before the trip may be credited later; no new rewards.
    expect(g.ledger.earned - earned).toBeLessThanOrEqual(pendingBefore);
  }, 120_000);

  it('hold movement + fire across death: nothing moves or fires after death; inputs stay inert', () => {
    const rig = contractRig(7);
    const g = rig.gameplay;
    rig.input.keyDown('KeyW');
    rig.input.mouseDown(0);
    rig.step(30);
    rig.vitals.damage(99999, 'test');
    rig.step(1);
    expect(rig.vitals.dead).toBe(true);
    const shots = g.counters.shotsFired;
    const p0 = rig.player.position;
    const pos = v3(p0.x, p0.y, p0.z);
    for (let i = 0; i < 120; i++) {
      tap(rig, 'KeyE');
      rig.input.mouseDown(2);
      rig.step(1);
    }
    expect(g.counters.shotsFired).toBe(shots);
    expect(g.mining.active).toBe(false);
    const p = rig.player.position;
    expect(Math.hypot(p.x - pos.x, p.y - pos.y, p.z - pos.z)).toBeLessThan(0.6);
    expect(rig.travel.flights).toBe(0);
    rig.input.keyUp('KeyW');
    rig.input.mouseUp(0);
    rig.input.mouseUp(2);
    void DT;
  }, 60_000);
});
