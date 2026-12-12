/**
 * Headless contract harness (chunk 10): the travel rig (real belt, PlayerController, PlayerVitals,
 * Gameplay, TravelSystem, InputState) plus the real Contract (HeartSystem + ExtractionSystem) ticked
 * after gameplay exactly like RunSession. A scripted bot drives it with REAL inputs: it walks /
 * flies between worlds through real launch pads, shoots tendrils and wave creatures with the real
 * weapon (aim + held fire), presses / holds E at the heart, the beacon and the shuttle.
 */
import { Contract, type PhaseRequest } from '../../src/app/Contract';
import type { WorldId } from '../../src/config/world';
import { v3, type ReadonlyV3, type V3 } from '../../src/math/vec3';
import { shortestPath } from '../../src/world/BeltRoutes';
import { HEART_DIMENSIONS } from '../../src/world/ContractSites';
import type { PlanetData } from '../../src/world/Planet';
import { createRayHit, SOLID_MASK } from '../../src/world/CollisionWorld';
import { DT, tap, travelRig, type TravelRig } from './travelHarness';
import type { DIFFICULTIES } from '../../src/config/difficulty';

export interface ContractRig extends TravelRig {
  contract: Contract;
  phases: PhaseRequest[];
  terminalsLocked: boolean;
  /** Seconds of simulated time. */
  readonly seconds: number;
}

export function contractRig(seed: number, opts: { difficulty?: keyof typeof DIFFICULTIES; invulnerable?: boolean } = {}): ContractRig {
  const rig = travelRig(seed, { fresh: true, difficulty: opts.difficulty }) as ContractRig;
  const { travel, gameplay, interactables, planets, belt, player, vitals } = rig;
  rig.phases = [];
  rig.terminalsLocked = false;
  const contract = new Contract(belt, gameplay, interactables, gameplay.difficulty, seed, {
    lockLaunch: (k, r) => travel.lockLaunch(k, r),
    unlockLaunch: (k) => travel.unlockLaunch(k),
    lockTerminals: (l) => (rig.terminalsLocked = l),
    nearestHeart: () => travel.nearestHeart(),
  });
  for (const p of planets.values()) contract.addWorld(p);
  rig.contract = contract;
  if (opts.invulnerable) {
    vitals.maxHealth = 1e9;
    vitals.health = 1e9;
  }
  rig.afterGameplay = (snap, info) => {
    contract.tick(DT, {
      worldId: travel.worldId, foot: player.position, eye: player.eye, view: player.frame.viewDir(v3()),
      canAct: info.canAct, dead: info.dead,
      interactPressed: snap.pressed.has('interact') && !travel.pads.selected && !travel.flying,
      interactHeld: snap.down('interact'),
      fired: info.fired, damaged: info.damaged,
    });
    contract.takePhaseRequests(rig.phases);
  };
  Object.defineProperty(rig, 'seconds', { get: () => rig.time });
  return rig;
}

const planetOf = (rig: TravelRig): PlanetData => rig.planets.get(rig.travel.worldId) as PlanetData;

/** Place the player on the surface `dist` m from `target` (tangentially), facing it; avoids solids. */
export function standNear(rig: TravelRig, target: ReadonlyV3, dist: number, upHint?: ReadonlyV3): void {
  const C = planetOf(rig).collision;
  const up = upHint ? v3(upHint.x, upHint.y, upHint.z) : C.upAt(target, v3());
  const t1 = Math.abs(up.y) < 0.9 ? v3(up.z, 0, -up.x) : v3(0, -up.z, up.y);
  const l1 = Math.hypot(t1.x, t1.y, t1.z);
  t1.x /= l1; t1.y /= l1; t1.z /= l1;
  const t2 = v3(up.y * t1.z - up.z * t1.y, up.z * t1.x - up.x * t1.z, up.x * t1.y - up.y * t1.x);
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI * 2) / 16;
    const dx = t1.x * Math.cos(a) + t2.x * Math.sin(a), dy = t1.y * Math.cos(a) + t2.y * Math.sin(a), dz = t1.z * Math.cos(a) + t2.z * Math.sin(a);
    const foot = v3(target.x + dx * dist + up.x * 2, target.y + dy * dist + up.y * 2, target.z + dz * dist + up.z * 2);
    C.surfacePointBelow(foot, foot);
    const probe = v3(foot.x + up.x * 0.9, foot.y + up.y * 0.9, foot.z + up.z * 0.9);
    if (i < 15 && C.overlapSphere(probe, 0.5, SOLID_MASK, []) > 0) continue;
    rig.player.spawn(foot, v3(-dx, -dy, -dz));
    rig.player.lookAt(target);
    break;
  }
  rig.step(2);
}

/** Fly along the shortest route to `to` through real launch pads (E). Returns false on failure. */
export function travelTo(rig: TravelRig, to: WorldId, each?: (r: TravelRig) => void): boolean {
  for (let hop = 0; hop < 8 && rig.travel.worldId !== to; hop++) {
    const path = shortestPath(rig.belt, rig.travel.worldId, to);
    if (!path || path.worlds.length < 2) return false;
    const next = path.worlds[1] as WorldId;
    rig.standAtPad(next);
    rig.step(30, each);
    const flights = rig.travel.flights;
    tap(rig, 'KeyE');
    if (rig.travel.flights === flights) return false;
    rig.flyUntilLanded(900, each);
    rig.step(20, each);
  }
  return rig.travel.worldId === to;
}

/** Aim at a point and hold fire for up to `maxTicks` while `until()` is false. */
export function shootAt(rig: TravelRig, point: () => V3 | null, until: () => boolean, maxTicks = 1200, each?: (r: TravelRig) => void): boolean {
  rig.input.mouseDown(0);
  let n = 0;
  while (n < maxTicks && !until()) {
    const p = point();
    if (p) rig.player.lookAt(p);
    rig.step(1, each);
    n++;
  }
  rig.input.mouseUp(0);
  rig.step(1, each);
  return until();
}

/** Cut both tendrils of the active world's heart with the real weapon. */
export function cutTendrils(rig: ContractRig): boolean {
  const rec = rig.contract.hearts.hearts.get(rig.travel.worldId);
  if (!rec) return false;
  for (const t of rec.frame.tendrils) {
    if (rec.state.tendrilsDestroyed[t.index as 0 | 1]) continue;
    standNear(rig, t.node, 5, t.nodeUp);
    const ok = shootAt(rig, () => v3(t.node.x, t.node.y, t.node.z), () => rec.state.tendrilsDestroyed[t.index as 0 | 1], 1500);
    if (!ok) return false;
  }
  return rec.state.encounterStatus === 'exposed';
}

/** Stand within reach of the heart's cage, facing the core. */
export function standAtHeart(rig: ContractRig, offset = 1.1): void {
  const rec = rig.contract.hearts.hearts.get(rig.travel.worldId)!;
  const f = rec.frame;
  standNear(rig, f.base, HEART_DIMENSIONS.cageRadius + offset, f.up);
  rig.player.lookAt(f.core);
  rig.step(2);
}

/** Fight the encounter's waves with the real weapon until the channel stage (or failure). */
export function fightWaves(rig: ContractRig, maxSeconds = 240): boolean {
  const hs = rig.contract.hearts;
  const enc0 = hs.encounter;
  if (!enc0) return false;
  const deadline = rig.time + maxSeconds;
  rig.input.mouseDown(0);
  let lastTarget: string | null = null;
  while (rig.time < deadline && hs.encounter === enc0 && enc0.stage !== 'channel' && !rig.vitals.dead) {
    const members = hs.waveMembers();
    const eye = rig.player.eye;
    let best: { id: string; d: number } | null = null;
    for (const id of members) {
      const e = rig.gameplay.enemies.get(id);
      if (!e || e.state === 'spawn' || e.state === 'death') continue;
      const d = Math.hypot(e.foot.x - eye.x, e.foot.y - eye.y, e.foot.z - eye.z);
      if (!best || d < best.d) best = { id, d };
    }
    if (best) {
      const e = rig.gameplay.enemies.get(best.id)!;
      const c = rig.gameplay.enemies.centre(e, v3());
      rig.player.lookAt(c);
      lastTarget = best.id;
      // Walk toward far targets (keep the fight local and in line of sight).
      if (best.d > 14) rig.input.keyDown('KeyW');
      else rig.input.keyUp('KeyW');
    } else rig.input.keyUp('KeyW');
    rig.step(1);
  }
  void lastTarget;
  rig.input.keyUp('KeyW');
  rig.input.mouseUp(0);
  rig.step(1);
  return hs.encounter === enc0 && enc0.stage === 'channel';
}

/** Nearest living creature within `range` the player can actually shoot (clear line of sight). */
function nearestThreat(rig: ContractRig, range: number): V3 | null {
  let best: { c: V3; d: number } | null = null;
  const eye = rig.player.eye;
  const C = planetOf(rig).collision;
  for (const e of rig.gameplay.enemies.enemies) {
    if (e.state === 'spawn' || e.state === 'death') continue;
    const c = rig.gameplay.enemies.centre(e, v3());
    const d = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z);
    if (d >= range || (best && d >= best.d)) continue;
    const dir = v3((c.x - eye.x) / d, (c.y - eye.y) / d, (c.z - eye.z) / d);
    if (C.raycast(eye, dir, Math.max(0, d - 0.6), SOLID_MASK, createRayHit())) continue;
    best = { c, d };
  }
  return best?.c ?? null;
}

/**
 * Channel the harvest like a player would: clear creatures that are close enough to interrupt,
 * then hold E at the heart (real held interact) until harvested.
 */
export function channelHarvest(rig: ContractRig, maxSeconds = 120): boolean {
  const rec = rig.contract.hearts.hearts.get(rig.travel.worldId)!;
  const deadline = rig.time + maxSeconds;
  while (!rec.state.harvested && rig.time < deadline) {
    const threat = nearestThreat(rig, 16);
    if (threat) {
      rig.input.keyUp('KeyE');
      rig.input.mouseDown(0);
      rig.player.lookAt(threat);
      rig.step(1);
      continue;
    }
    rig.input.mouseUp(0);
    if (rig.contract.hearts.nearHeart !== rec) standAtHeart(rig);
    rig.input.keyDown('KeyE');
    rig.step(1);
  }
  rig.input.keyUp('KeyE');
  rig.input.mouseUp(0);
  rig.step(1);
  return rec.state.harvested;
}

/** Full heart: travel there, cut tendrils, begin (E), fight, channel. */
export function harvestHeart(rig: ContractRig, worldId: WorldId): boolean {
  if (!travelTo(rig, worldId)) throw new Error(`could not travel to ${worldId}`);
  if (!cutTendrils(rig)) throw new Error(`tendrils of ${worldId} not cut`);
  standAtHeart(rig);
  tap(rig, 'KeyE');
  if (!rig.contract.hearts.encounter) throw new Error(`encounter at ${worldId} did not start (${rig.contract.hearts.status(worldId)}, d=${rig.contract.hearts.distance.toFixed(2)})`);
  if (!fightWaves(rig)) throw new Error(`waves at ${worldId} not cleared (stage ${rig.contract.hearts.encounter?.stage}, remaining ${rig.contract.hearts.waveRemaining})`);
  if (!channelHarvest(rig)) throw new Error(`channel at ${worldId} failed`);
  return true;
}

/** Extraction: travel to X, activate the beacon, survive the holdout shooting, board. */
export function extract(rig: ContractRig): boolean {
  const ex = rig.contract.extraction;
  if (!travelTo(rig, ex.worldId as WorldId)) throw new Error('could not reach the extraction world');
  const b = ex.beacon!;
  standNear(rig, b.front, 1.2, b.up);
  rig.player.lookAt(b.console);
  rig.step(2);
  tap(rig, 'KeyE');
  if (ex.status !== 'arming') throw new Error(`beacon not armed (${ex.status}, near=${ex.nearBeacon}, d=${ex.beaconDistance.toFixed(2)})`);
  // Holdout: shoot the nearest creature until the shuttle opens.
  let guard = 0;
  rig.input.mouseDown(0);
  while ((ex.status as string) !== 'open' && guard++ < 60 * 120 && !rig.vitals.dead) {
    let best: { c: V3; d: number } | null = null;
    for (const e of rig.gameplay.enemies.enemies) {
      if (e.state === 'spawn' || e.state === 'death') continue;
      const c = rig.gameplay.enemies.centre(e, v3());
      const d = Math.hypot(c.x - rig.player.eye.x, c.y - rig.player.eye.y, c.z - rig.player.eye.z);
      if (!best || d < best.d) best = { c, d };
    }
    if (best) rig.player.lookAt(best.c);
    rig.step(1);
  }
  rig.input.mouseUp(0);
  if ((ex.status as string) !== 'open') throw new Error(`shuttle did not open (${ex.status})`);
  standNear(rig, b.rampFoot, 0.8, b.landingUp);
  tap(rig, 'KeyE');
  rig.step(Math.ceil(1.1 / DT));
  return (ex.status as string) === 'boarded';
}
