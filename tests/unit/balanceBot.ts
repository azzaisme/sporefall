/**
 * Balance bot (chunk 14a, spec §16.4). Plays whole contracts headlessly through the REAL systems
 * (PlayerController, Gameplay, TravelSystem, Contract, UpgradeService) with REAL inputs only:
 * it walks with W/Shift along the planet's navigation graph, mines with a held RMB, shoots with a
 * held LMB (auto reload), strafes with A/D while fighting, launches from pads with E, presses /
 * holds E at hearts, the beacon and the shuttle. Purchases go through `UpgradeService.purchase`
 * after the bot has walked into terminal range (the menu itself is UI and is not simulated).
 *
 * It is NOT a human: it aims perfectly at body centres, never reads text, never gets lost (nav
 * graph), and never pauses. Its run time is therefore a LOWER bound on a human run, and its damage
 * taken is shaped by a crude "stand, strafe and shoot" fight policy. Numbers from it are used to
 * compare tunings, not as playtest statistics.
 */
import type { UpgradeId } from '../../src/config/upgrades';
import type { WorldId } from '../../src/config/world';
import { v3, type ReadonlyV3, type V3 } from '../../src/math/vec3';
import type { EnemyId } from '../../src/config/enemies';
import { shortestPath } from '../../src/world/BeltRoutes';
import { HEART_DIMENSIONS } from '../../src/world/ContractSites';
import { createRayHit, SOLID_MASK } from '../../src/world/CollisionWorld';
import type { PlanetData } from '../../src/world/Planet';
import { contractRig, standNear, type ContractRig } from './contractHarness';
import { DT, tap } from './travelHarness';
import { Rng } from '../../src/math/seededRandom';

export type BotBuild = 'balanced' | 'economy' | 'combat';

export interface BotOptions {
  difficulty?: 'easy' | 'normal' | 'hard';
  build?: BotBuild;
  /** Deposits mined per world before moving on (economy build mines more). */
  minePerWorld?: number;
  /** Hard stop (simulated seconds). */
  maxSeconds?: number;
  /** Stop after this many hearts (e.g. 1 for first-heart checks). */
  stopAfterHearts?: number;
  /** Upgrades allowed before the first heart (first-heart feasibility: 1). */
  upgradesBeforeFirstHeart?: number;
  /** Human model: 'average' (default), 'skilled', or 'perfect' (snap aim, no overhead). */
  skill?: BotSkill;
}

export type BotSkill = 'perfect' | 'skilled' | 'average';

/**
 * Human-like limits (assumptions, not measurements): aim turn rate, aim error (re-drawn every
 * 0.4 s), reaction time before firing at a newly noticed target, awareness cone (threats outside
 * it are only noticed when close or after taking damage) and per-activity overhead seconds that
 * stand in for looking around, reading the map, browsing the terminal and hesitating at pads.
 */
export const SKILLS: Record<BotSkill, { turnDegPerSec: number; aimErrorDeg: number; reaction: number; fovDeg: number; noticeRange: number; arrivalDwell: number; terminalDwell: number; padDwell: number }> = {
  perfect: { turnDegPerSec: 1e6, aimErrorDeg: 0, reaction: 0, fovDeg: 360, noticeRange: 99, arrivalDwell: 0, terminalDwell: 0, padDwell: 0 },
  skilled: { turnDegPerSec: 420, aimErrorDeg: 1.6, reaction: 0.25, fovDeg: 100, noticeRange: 7, arrivalDwell: 6, terminalDwell: 10, padDwell: 2 },
  average: { turnDegPerSec: 260, aimErrorDeg: 3.2, reaction: 0.4, fovDeg: 80, noticeRange: 5, arrivalDwell: 12, terminalDwell: 20, padDwell: 4 },
};

export interface EncounterRecord {
  readonly kind: 'heart' | 'holdout';
  readonly world: WorldId;
  readonly ordinal: number;
  readonly seconds: number;
  readonly damage: number;
  readonly minHpFraction: number;
  readonly upgradesOwned: number;
}

export interface BotReport {
  seed: number;
  difficulty: string;
  build: BotBuild;
  skill: BotSkill;
  outcome: 'victory' | 'defeat' | 'timeout' | 'stuck' | 'stopped';
  reason: string;
  seconds: number;
  hearts: number;
  heartTimes: number[];
  firstUpgradeAt: number | null;
  firstTransferAt: number | null;
  earned: number;
  spent: number;
  upgrades: number;
  purchases: UpgradeId[];
  depositsMined: number;
  kills: number;
  killsBySpecies: Partial<Record<EnemyId, number>>;
  damageTaken: number;
  ambientDamage: number;
  encounters: EncounterRecord[];
  maxAlive: number;
  meanAlive: number;
  flights: number;
  walkTeleports: number;
  deaths: number;
  /** Paused menu time a human would spend (terminal browsing; not simulated, not in `seconds`). */
  menuSeconds: number;
  /** Currency earned by source (crystal / kill / heart / tendril / …). */
  earnedBy: Record<string, number>;
  /** Simulated time spent fighting (fire held or strafing) vs walking/mining. */
  fightSeconds: number;
  /** Reward value created (paid out as orbs) by crystals and kills. */
  income: { crystals: number; kills: number };
  /** Kills while a heart encounter / holdout ran (scripted + ambient during it). */
  encounterKills: number;
}

const PRIORITY: Record<BotBuild, UpgradeId[]> = {
  balanced: ['weaponPower', 'extractionCoil', 'armourPlating', 'cycleAccelerator', 'shieldCapacitor', 'weaponPower', 'expandedMagazine', 'quickLoader', 'weaponPower', 'armourPlating', 'sprintActuator', 'cycleAccelerator', 'shieldCapacitor', 'extractionCoil'],
  economy: ['extractionCoil', 'highYieldRefining', 'magnetArray', 'extractionCoil', 'highYieldRefining', 'weaponPower', 'armourPlating', 'cycleAccelerator', 'weaponPower', 'shieldCapacitor', 'magnetArray', 'weaponPower'],
  combat: ['weaponPower', 'cycleAccelerator', 'weaponPower', 'armourPlating', 'expandedMagazine', 'shieldCapacitor', 'weaponPower', 'quickLoader', 'cycleAccelerator', 'armourPlating'],
};

class Stop extends Error {}

export class BalanceBot {
  readonly rig: ContractRig;
  readonly report: BotReport;
  private readonly opts: Required<BotOptions>;
  private readonly skill: (typeof SKILLS)[BotSkill];
  private readonly rng: Rng;
  private aimTarget: string | null = null;
  private acquiredAt = 0;
  private aimErr = { yaw: 0, pitch: 0, t: 0 };
  private lastDamageAt = -99;
  private strafeT = 0;
  private strafeLeft = false;
  private aliveSum = 0;
  private aliveTicks = 0;
  private lastHp = 0;
  private encounterDamage = 0;
  private inEncounter = false;

  constructor(readonly seed: number, opts: BotOptions = {}) {
    this.opts = {
      difficulty: opts.difficulty ?? 'normal',
      build: opts.build ?? 'balanced',
      minePerWorld: opts.minePerWorld ?? (opts.build === 'economy' ? 9 : 5),
      maxSeconds: opts.maxSeconds ?? 45 * 60,
      stopAfterHearts: opts.stopAfterHearts ?? 3,
      upgradesBeforeFirstHeart: opts.upgradesBeforeFirstHeart ?? 99,
      skill: opts.skill ?? 'average',
    };
    this.skill = SKILLS[this.opts.skill];
    this.rng = new Rng(seed ^ 0x5eed);
    this.rig = contractRig(seed, { difficulty: this.opts.difficulty });
    this.report = {
      seed, difficulty: this.opts.difficulty, build: this.opts.build, skill: this.opts.skill, outcome: 'timeout', reason: '', seconds: 0, hearts: 0, heartTimes: [],
      firstUpgradeAt: null, firstTransferAt: null, earned: 0, spent: 0, upgrades: 0, purchases: [], depositsMined: 0, kills: 0, killsBySpecies: {},
      damageTaken: 0, ambientDamage: 0, encounters: [], maxAlive: 0, meanAlive: 0, flights: 0, walkTeleports: 0, deaths: 0, menuSeconds: 0, earnedBy: {}, fightSeconds: 0, income: { crystals: 0, kills: 0 }, encounterKills: 0,
    };
    this.lastHp = this.hp();
    this.rig.gameplay.ledger.onChange((c) => {
      if (c.delta > 0) this.report.earnedBy[c.reason] = (this.report.earnedBy[c.reason] ?? 0) + c.delta;
    });
  }

  private hp(): number {
    return this.rig.vitals.health + this.rig.vitals.shield;
  }

  private get planet(): PlanetData {
    return this.rig.planets.get(this.rig.travel.worldId) as PlanetData;
  }

  /** One simulation tick with bookkeeping; throws Stop on death / time-out. */
  private tick(): void {
    const rig = this.rig;
    rig.step(1);
    const hp = this.hp();
    if (hp < this.lastHp) {
      const d = this.lastHp - hp;
      this.lastDamageAt = rig.time;
      if (this.inEncounter) this.encounterDamage += d;
      else this.report.ambientDamage += d;
    }
    this.lastHp = hp;
    const fb = rig.gameplay.feedback;
    for (const e of fb) {
      if (e.type === 'killReward') {
        this.report.income.kills += e.amount;
        if (this.inEncounter) this.report.encounterKills++;
      }
      else if (e.type === 'depositShatter') this.report.income.crystals += e.info.reward;
    }
    fb.length = 0;
    const alive = rig.gameplay.enemies.aliveCount;
    this.aliveSum += alive;
    this.aliveTicks++;
    this.report.maxAlive = Math.max(this.report.maxAlive, alive);
    if (rig.travel.flights > 0 && this.report.firstTransferAt === null) this.report.firstTransferAt = rig.time;
    if (rig.vitals.dead) {
      this.report.deaths++;
      throw new Stop('dead');
    }
    if (rig.time > this.opts.maxSeconds) throw new Stop('timeout');
  }

  private ticks(n: number): void {
    for (let i = 0; i < n; i++) this.tick();
  }

  /** Nearest living creature within `range` with a clear line of sight. */
  private threat(range: number, required?: ReadonlySet<string>): { c: V3; d: number; id: string } | null {
    const rig = this.rig;
    let best: { c: V3; d: number; id: string } | null = null;
    const eye = rig.player.eye;
    const C = this.planet.collision;
    for (const e of rig.gameplay.enemies.enemies) {
      if (e.state === 'spawn' || e.state === 'death') continue;
      if (required && !required.has(e.id)) continue;
      const c = rig.gameplay.enemies.centre(e, v3());
      const d = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z);
      if (d >= range || (best && d >= best.d)) continue;
      const dir = v3((c.x - eye.x) / d, (c.y - eye.y) / d, (c.z - eye.z) / d);
      // Awareness: outside the view cone a threat is only noticed when close, already being
      // fought, or right after taking damage.
      if (e.id !== this.aimTarget && d > this.skill.noticeRange && rig.time - this.lastDamageAt > 1.5) {
        const view = rig.player.frame.viewDir(v3());
        const cos = view.x * dir.x + view.y * dir.y + view.z * dir.z;
        if (cos < Math.cos((this.skill.fovDeg / 2) * (Math.PI / 180))) continue;
      }
      if (C.raycast(eye, dir, Math.max(0, d - 0.6), SOLID_MASK, createRayHit())) continue;
      best = { c, d, id: e.id };
    }
    return best;
  }

  /**
   * Human aim: turn toward `c` (plus a drifting aim error) at a limited rate; returns true when
   * the crosshair is close enough and the reaction time has passed (fire).
   */
  private aimAt(c: V3, id: string | null): boolean {
    const rig = this.rig;
    const sk = this.skill;
    if (id !== this.aimTarget) {
      this.aimTarget = id;
      this.acquiredAt = rig.time;
    }
    const eye = rig.player.eye;
    const dx = c.x - eye.x, dy = c.y - eye.y, dz = c.z - eye.z;
    const dist = Math.hypot(dx, dy, dz) || 1;
    if (rig.time >= this.aimErr.t) {
      this.aimErr = { yaw: this.rng.range(-1, 1) * sk.aimErrorDeg, pitch: this.rng.range(-1, 1) * sk.aimErrorDeg * 0.7, t: rig.time + 0.4 };
    }
    // Desired direction with the error applied (small-angle offsets along the view basis).
    const want = v3(dx / dist, dy / dist, dz / dist);
    const up = rig.player.up;
    const right = v3(want.y * up.z - want.z * up.y, want.z * up.x - want.x * up.z, want.x * up.y - want.y * up.x);
    const rl = Math.hypot(right.x, right.y, right.z) || 1;
    right.x /= rl; right.y /= rl; right.z /= rl;
    const vup = v3(right.y * want.z - right.z * want.y, right.z * want.x - right.x * want.z, right.x * want.y - right.y * want.x);
    const ey = Math.tan((this.aimErr.yaw * Math.PI) / 180), ep = Math.tan((this.aimErr.pitch * Math.PI) / 180);
    const des = v3(want.x + right.x * ey + vup.x * ep, want.y + right.y * ey + vup.y * ep, want.z + right.z * ey + vup.z * ep);
    const dl = Math.hypot(des.x, des.y, des.z);
    des.x /= dl; des.y /= dl; des.z /= dl;
    const cur = rig.player.frame.viewDir(v3());
    const cosA = Math.max(-1, Math.min(1, cur.x * des.x + cur.y * des.y + cur.z * des.z));
    const ang = Math.acos(cosA);
    const maxStep = (sk.turnDegPerSec * Math.PI / 180) * DT;
    let nd = des;
    if (ang > maxStep) {
      const t = maxStep / ang;
      nd = v3(cur.x + (des.x - cur.x) * t, cur.y + (des.y - cur.y) * t, cur.z + (des.z - cur.z) * t);
      const nl = Math.hypot(nd.x, nd.y, nd.z) || 1;
      nd.x /= nl; nd.y /= nl; nd.z /= nl;
    }
    rig.player.lookAt(v3(eye.x + nd.x * 10, eye.y + nd.y * 10, eye.z + nd.z * 10));
    const errNow = Math.acos(Math.max(-1, Math.min(1, nd.x * want.x + nd.y * want.y + nd.z * want.z))) * 180 / Math.PI;
    return rig.time - this.acquiredAt >= sk.reaction && errNow < Math.max(4, sk.aimErrorDeg * 1.6) + Math.atan(0.5 / dist) * 180 / Math.PI;
  }

  /** Stand around for `seconds` (human overhead), still reacting to threats. */
  private dwell(seconds: number): void {
    const end = this.rig.time + seconds;
    while (this.rig.time < end) {
      const t = this.threat(14);
      if (t) this.fightTick(t.c, t.d, t.id);
      else {
        this.stopFighting();
        this.tick();
      }
    }
    this.stopFighting();
  }

  /** Nearest living required creature regardless of line of sight. */
  private nearestMember(ids: ReadonlySet<string>): V3 | null {
    const rig = this.rig;
    let best: { c: V3; d: number } | null = null;
    const p = rig.player.position;
    for (const id of ids) {
      const e = rig.gameplay.enemies.get(id);
      if (!e || e.state === 'death') continue;
      const d = Math.hypot(e.foot.x - p.x, e.foot.y - p.y, e.foot.z - p.z);
      if (!best || d < best.d) best = { c: v3(e.foot.x, e.foot.y, e.foot.z), d };
    }
    return best?.c ?? null;
  }

  /** Press W toward `target` along the nav graph for this tick (no fighting). */
  private stepToward(target: ReadonlyV3): void {
    const rig = this.rig;
    const wp = v3();
    const p = rig.player.position;
    if (Math.hypot(target.x - p.x, target.y - p.y, target.z - p.z) > 3) this.planet.nav.nextWaypoint(p, target, wp);
    else wp.x = target.x, wp.y = target.y, wp.z = target.z;
    const up = rig.player.up;
    rig.player.lookAt(v3(wp.x + up.x * 1.2, wp.y + up.y * 1.2, wp.z + up.z * 1.2));
    rig.input.keyDown('KeyW');
  }

  private releaseAll(): void {
    const i = this.rig.input;
    for (const k of ['KeyW', 'KeyA', 'KeyD', 'KeyS', 'ShiftLeft', 'KeyE']) i.keyUp(k);
    i.mouseUp(0);
    i.mouseUp(2);
  }

  /** One tick of fighting `c`: aim, hold fire, strafe A/D in ~0.9 s bursts, back off if in melee. */
  private fightTick(c: V3, d: number, id: string | null = null): void {
    const i = this.rig.input;
    this.report.fightSeconds += DT;
    i.mouseUp(2);
    i.keyUp('ShiftLeft');
    if (this.aimAt(c, id)) i.mouseDown(0);
    else i.mouseUp(0);
    this.strafeT -= DT;
    if (this.strafeT <= 0) {
      this.strafeLeft = !this.strafeLeft;
      this.strafeT = 0.9;
    }
    i.keyUp(this.strafeLeft ? 'KeyD' : 'KeyA');
    i.keyDown(this.strafeLeft ? 'KeyA' : 'KeyD');
    if (d < 3) {
      i.keyUp('KeyW');
      i.keyDown('KeyS');
    } else if (d > 16) {
      i.keyUp('KeyS');
      i.keyDown('KeyW');
    } else {
      i.keyUp('KeyW');
      i.keyUp('KeyS');
    }
    this.tick();
  }

  private stopFighting(): void {
    const i = this.rig.input;
    this.aimTarget = null;
    i.mouseUp(0);
    i.keyUp('KeyA');
    i.keyUp('KeyD');
    i.keyUp('KeyS');
  }

  /** Clear nearby threats (returns when none within `range`). */
  private clearThreats(range = 16, maxSeconds = 60): void {
    const end = this.rig.time + maxSeconds;
    for (;;) {
      const t = this.threat(range);
      if (!t || this.rig.time > end) break;
      this.fightTick(t.c, t.d, t.id);
    }
    this.stopFighting();
  }

  /**
   * Walk to `target` (world space) along the nav graph with real W (+Shift), fighting anything
   * that comes within reach. Falls back to a teleport (counted) if hopelessly stuck.
   */
  private walkTo(target: ReadonlyV3, arrive: number, maxSeconds = 90): void {
    const rig = this.rig;
    const nav = this.planet.nav;
    const i = rig.input;
    const wp = v3();
    let lastPos = v3(rig.player.position.x, rig.player.position.y, rig.player.position.z);
    let lastCheck = rig.time;
    let stuckChecks = 0;
    const end = rig.time + maxSeconds;
    for (;;) {
      const p = rig.player.position;
      const dist = Math.hypot(target.x - p.x, target.y - p.y, target.z - p.z);
      if (dist <= arrive) break;
      if (rig.time > end || stuckChecks >= 4) {
        this.report.walkTeleports++;
        standNear(rig, target, Math.max(0.8, arrive * 0.6));
        break;
      }
      const t = this.threat(14);
      if (t) {
        this.fightTick(t.c, t.d, t.id);
        continue;
      }
      this.stopFighting();
      if (dist > 4) nav.nextWaypoint(p, target, wp);
      else wp.x = target.x, wp.y = target.y, wp.z = target.z;
      // Keep the view level-ish: aim at the waypoint lifted to eye height.
      const up = rig.player.up;
      rig.player.lookAt(v3(wp.x + up.x * 1.5, wp.y + up.y * 1.5, wp.z + up.z * 1.5));
      i.keyDown('KeyW');
      if (dist > 8) i.keyDown('ShiftLeft');
      else i.keyUp('ShiftLeft');
      this.tick();
      if (rig.time - lastCheck > 1.5) {
        const moved = Math.hypot(p.x - lastPos.x, p.y - lastPos.y, p.z - lastPos.z);
        stuckChecks = moved < 1 ? stuckChecks + 1 : 0;
        if (moved < 1) tap(rig, 'Space');
        lastPos = v3(p.x, p.y, p.z);
        lastCheck = rig.time;
      }
    }
    i.keyUp('KeyW');
    i.keyUp('ShiftLeft');
    this.tick();
  }

  /** Mine up to `n` live deposits on the active world, nearest first. */
  private mine(n: number): void {
    const rig = this.rig;
    for (let k = 0; k < n; k++) {
      const p = rig.player.position;
      let best: { d: number; dep: (typeof rig.gameplay.deposits.deposits)[number] } | null = null;
      for (const dep of rig.gameplay.deposits.deposits) {
        if (dep.depleted) continue;
        const d = Math.hypot(dep.base.x - p.x, dep.base.y - p.y, dep.base.z - p.z);
        if (!best || d < best.d) best = { d, dep };
      }
      if (!best) return;
      const dep = best.dep;
      this.walkTo(dep.base, 3.2);
      const end = rig.time + 25;
      while (!dep.depleted && rig.time < end) {
        const t = this.threat(10);
        if (t) {
          rig.input.mouseUp(2);
          this.fightTick(t.c, t.d, t.id);
          continue;
        }
        this.stopFighting();
        rig.player.lookAt(dep.centre);
        rig.input.mouseDown(2);
        this.tick();
        const q = rig.player.position;
        if (Math.hypot(dep.base.x - q.x, dep.base.y - q.y, dep.base.z - q.z) > 6) this.walkTo(dep.base, 3.2, 20);
      }
      rig.input.mouseUp(2);
      if (dep.depleted) this.report.depositsMined++;
      // Let the orbs fly in (magnet), fighting if needed.
      const settle = rig.time + 1.6;
      while (rig.time < settle) {
        const t = this.threat(12);
        if (t) this.fightTick(t.c, t.d, t.id);
        else {
          this.stopFighting();
          this.tick();
        }
      }
      this.stopFighting();
    }
  }

  /** Walk to the terminal (if any) and buy what the build wants while affordable. */
  private shop(): void {
    const rig = this.rig;
    const tf = this.planet.terminal;
    if (!tf || rig.terminalsLocked) return;
    const wants = (): UpgradeId | null => this.wants();
    if (!wants()) return;
    this.walkTo(tf.front, 2.0);
    this.clearThreats(14, 30);
    this.walkTo(tf.front, 2.0, 30);
    // Browsing the terminal: the menu pauses the run, so this costs real time only (no sim).
    this.report.menuSeconds += this.skill.terminalDwell;
    for (let guard = 0; guard < 20; guard++) {
      const id = wants();
      if (!id) break;
      const r = rig.gameplay.upgrades.purchase(id);
      if (!r.ok) break;
      if (id !== 'emergencyRepair') {
        this.report.upgrades++;
        this.report.purchases.push(id);
        if (this.report.firstUpgradeAt === null) this.report.firstUpgradeAt = rig.time;
      }
    }
    this.lastHp = this.hp();
  }

  /** Next purchase the build wants and can afford now (null = save / nothing). */
  private wants(): UpgradeId | null {
    const rig = this.rig;
    const up = rig.gameplay.upgrades;
    {
      if (rig.vitals.health < rig.vitals.maxHealth * 0.5 && up.check('emergencyRepair') === null) return 'emergencyRepair';
      if (this.report.hearts === 0 && this.report.upgrades >= this.opts.upgradesBeforeFirstHeart) return null;
      const counts = new Map<UpgradeId, number>();
      for (const id of PRIORITY[this.opts.build]) {
        const want = (counts.get(id) ?? 0) + 1;
        counts.set(id, want);
        if (up.rank(id) >= want) continue;
        return up.check(id) === null ? id : null; // buy strictly in order (save up for the next one)
      }
      return null;
    }
  }

  /** Walk to the pad toward the next world on the route and launch (real E). */
  private travelTo(to: WorldId): void {
    const rig = this.rig;
    for (let hop = 0; hop < 8 && rig.travel.worldId !== to; hop++) {
      const path = shortestPath(rig.belt, rig.travel.worldId, to);
      if (!path || path.worlds.length < 2) throw new Stop(`no route to ${to}`);
      const next = path.worlds[1] as WorldId;
      const pad = rig.travel.pads.pads.find((x) => x.to === next)!;
      this.walkTo(pad.foot, 1.0);
      this.clearThreats(14, 30);
      this.dwell(this.skill.padDwell);
      const flights = rig.travel.flights;
      for (let attempt = 0; attempt < 3 && rig.travel.flights === flights; attempt++) {
        if (attempt > 0) {
          rig.standAtPad(next);
          this.report.walkTeleports++;
        }
        rig.player.lookAt(pad.target);
        this.ticks(20);
        tap(rig, 'KeyE');
        this.tick();
      }
      if (rig.travel.flights === flights) throw new Stop(`could not launch toward ${next} (${rig.travel.lastCancel ?? 'no cancel'})`);
      this.report.flights++;
      let guard = 0;
      const landings = rig.travel.landings;
      while (rig.travel.landings === landings && guard++ < 1200) this.tick();
      this.ticks(20);
      this.dwell(this.skill.arrivalDwell);
    }
  }

  /**
   * Go to `to` hop by hop; on every terminal world passed, mine a little and shop. When the bot
   * can afford an upgrade and no terminal lies on the route, detour to the nearest terminal world
   * first (≤ 2 hops) — what a player saving for an upgrade would do.
   */
  private routeTo(to: WorldId): void {
    const rig = this.rig;
    const hasTerminal = (id: WorldId): boolean => !!(rig.planets.get(id) as PlanetData).terminal;
    const path = shortestPath(rig.belt, rig.travel.worldId, to);
    const onRoute = path?.worlds.some((w) => hasTerminal(w as WorldId)) ?? false;
    if (!onRoute && this.wants() && this.wants() !== 'emergencyRepair') {
      let best: { id: WorldId; hops: number } | null = null;
      for (const w of rig.belt.worlds) {
        if (!hasTerminal(w.id) || w.id === rig.travel.worldId) continue;
        const hops = (shortestPath(rig.belt, rig.travel.worldId, w.id)?.worlds.length ?? 99) - 1;
        if (hops <= 2 && (!best || hops < best.hops)) best = { id: w.id, hops };
      }
      if (best) {
        this.hop(best.id);
        this.mine(2);
        this.shop();
      }
    }
    while (rig.travel.worldId !== to) {
      const p = shortestPath(rig.belt, rig.travel.worldId, to);
      if (!p || p.worlds.length < 2) throw new Stop(`no route to ${to}`);
      this.hop(p.worlds[1] as WorldId);
      if (rig.travel.worldId !== to && hasTerminal(rig.travel.worldId)) {
        this.mine(2);
        this.shop();
      }
    }
  }

  /** One flight to an adjacent world. */
  private hop(next: WorldId): void {
    this.travelTo(next);
  }

  private nearestHeart(): WorldId | null {
    const rig = this.rig;
    let best: { id: WorldId; hops: number } | null = null;
    for (const [id, rec] of rig.contract.hearts.hearts) {
      if (rec.state.harvested) continue;
      const hops = shortestPath(rig.belt, rig.travel.worldId, id)?.worlds.length ?? 99;
      if (!best || hops < best.hops) best = { id, hops };
    }
    return best?.id ?? null;
  }

  private beginEncounter(): void {
    this.inEncounter = true;
    this.encounterDamage = 0;
  }

  private endEncounter(kind: 'heart' | 'holdout', world: WorldId, ordinal: number, start: number, minHp: number): void {
    this.inEncounter = false;
    this.report.encounters.push({ kind, world, ordinal, seconds: Math.round(this.rig.time - start), damage: Math.round(this.encounterDamage), minHpFraction: Math.round(minHp * 100) / 100, upgradesOwned: this.report.upgrades });
  }

  private harvest(world: WorldId): void {
    const rig = this.rig;
    const hs = rig.contract.hearts;
    const rec = hs.hearts.get(world)!;
    // Tendrils.
    for (const t of rec.frame.tendrils) {
      const idx = t.index as 0 | 1;
      let tries = 0;
      while (!rec.state.tendrilsDestroyed[idx] && tries++ < 4) {
        this.walkTo(t.node, 5.5, 40);
        const end = rig.time + 25;
        while (!rec.state.tendrilsDestroyed[idx] && rig.time < end) {
          const threat = this.threat(9);
          if (threat) this.fightTick(threat.c, threat.d, threat.id);
          else {
            if (this.aimAt(v3(t.node.x, t.node.y, t.node.z), `tendril-${idx}`)) rig.input.mouseDown(0);
            else rig.input.mouseUp(0);
            this.tick();
          }
        }
        this.stopFighting();
        if (!rec.state.tendrilsDestroyed[idx]) {
          standNear(rig, t.node, 5, t.nodeUp);
          this.report.walkTeleports++;
        }
      }
      if (!rec.state.tendrilsDestroyed[idx]) throw new Stop(`tendril ${idx} on ${world} not cut`);
    }
    this.clearThreats(14, 40);
    // Begin.
    const f = rec.frame;
    this.walkTo(f.base, HEART_DIMENSIONS.cageRadius + 1.2, 40);
    for (let k = 0; k < 4 && !hs.encounter; k++) {
      if (hs.nearHeart !== rec) {
        standNear(rig, f.base, HEART_DIMENSIONS.cageRadius + 1.1, f.up);
        if (k > 0) this.report.walkTeleports++;
      }
      rig.player.lookAt(f.core);
      this.tick();
      tap(rig, 'KeyE');
      this.tick();
    }
    const enc = hs.encounter;
    if (!enc) throw new Stop(`encounter on ${world} did not start`);
    const ordinal = rec.state.ordinal ?? hs.harvestedCount;
    const start = rig.time;
    let minHp = 1;
    this.beginEncounter();
    // Fight waves (required members first, ambient if close).
    while (hs.encounter === enc && enc.stage !== 'channel') {
      minHp = Math.min(minHp, rig.vitals.health / rig.vitals.maxHealth);
      const req = new Set(hs.waveMembers());
      const t = this.threat(30, req) ?? this.threat(10);
      if (t) this.fightTick(t.c, t.d, t.id);
      else {
        // Required creatures out of sight: walk toward the nearest one (nav graph), else hold.
        this.stopFighting();
        const target = this.nearestMember(req);
        if (target) this.stepToward(target);
        else rig.input.keyUp('KeyW');
        this.tick();
      }
      if (rig.time - start > 300) {
        const info = [...req].map((id) => { const e = rig.gameplay.enemies.get(id); if (!e) return `${id}:gone`; const c = rig.gameplay.enemies.centre(e, v3()); const p = rig.player.eye; return `${id}:${e.species}:${e.state}:${Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z).toFixed(1)}`; });
        throw new Stop(`waves on ${world} not cleared [${enc.stage} ${info.join(' ')}] hp ${rig.vitals.health}`);
      }
    }
    rig.input.keyUp('KeyW');
    this.stopFighting();
    // Channel.
    const chEnd = rig.time + 120;
    while (!rec.state.harvested && rig.time < chEnd) {
      minHp = Math.min(minHp, rig.vitals.health / rig.vitals.maxHealth);
      const t = this.threat(16);
      if (t) {
        rig.input.keyUp('KeyE');
        this.fightTick(t.c, t.d, t.id);
        continue;
      }
      this.stopFighting();
      if (hs.nearHeart !== rec) {
        rig.input.keyUp('KeyE');
        this.walkTo(f.base, HEART_DIMENSIONS.cageRadius + 1.1, 20);
        if (hs.nearHeart !== rec) standNear(rig, f.base, HEART_DIMENSIONS.cageRadius + 1.1, f.up);
      }
      rig.player.lookAt(f.core);
      rig.input.keyDown('KeyE');
      this.tick();
    }
    rig.input.keyUp('KeyE');
    if (!rec.state.harvested) throw new Stop(`channel on ${world} failed`);
    this.endEncounter('heart', world, ordinal, start, minHp);
    this.report.hearts++;
    this.report.heartTimes.push(Math.round(rig.time));
  }

  private extract(): void {
    const rig = this.rig;
    const ex = rig.contract.extraction;
    const xw = ex.worldId as WorldId;
    this.travelTo(xw);
    this.mine(2);
    this.shop();
    const b = ex.beacon!;
    this.walkTo(b.front, 1.4);
    this.clearThreats(14, 40);
    for (let k = 0; k < 4 && ex.status !== 'arming'; k++) {
      standNear(rig, b.front, 1.2, b.up);
      rig.player.lookAt(b.console);
      this.tick();
      tap(rig, 'KeyE');
      this.tick();
    }
    if ((ex.status as string) !== 'arming' && (ex.status as string) !== 'holdout') throw new Stop(`beacon not armed (${ex.status})`);
    const start = rig.time;
    let minHp = 1;
    this.beginEncounter();
    while ((ex.status as string) !== 'open' && rig.time - start < 200) {
      minHp = Math.min(minHp, rig.vitals.health / rig.vitals.maxHealth);
      const t = this.threat(25);
      if (t) this.fightTick(t.c, t.d, t.id);
      else {
        this.stopFighting();
        this.tick();
      }
    }
    this.stopFighting();
    if ((ex.status as string) !== 'open') throw new Stop(`shuttle did not open (${ex.status})`);
    for (let k = 0; k < 12 && (ex.status as string) !== 'boarded'; k++) {
      this.clearThreats(9, 20);
      this.walkTo(b.rampFoot, 1.2, 20);
      if (!ex.nearShuttle) standNear(rig, b.rampFoot, 0.8, b.landingUp);
      tap(rig, 'KeyE');
      for (let n = 0; n < Math.ceil(1.2 / DT) && (ex.status as string) !== 'boarded'; n++) this.tick();
      minHp = Math.min(minHp, rig.vitals.health / rig.vitals.maxHealth);
    }
    this.endEncounter('holdout', xw, 3, start, minHp);
    if ((ex.status as string) !== 'boarded') throw new Stop('boarding failed');
  }

  play(): BotReport {
    const rig = this.rig;
    const r = this.report;
    try {
      this.ticks(30);
      this.dwell(this.skill.arrivalDwell);
      for (;;) {
        this.mine(this.opts.minePerWorld);
        this.shop();
        if (r.hearts >= this.opts.stopAfterHearts) break;
        const h = this.nearestHeart();
        if (!h) break;
        // Detour through a terminal world first if the build is saving for something and one is
        // on the way (the route passes it anyway; this keeps purchases realistic).
        this.routeTo(h);
        this.mine(Math.max(2, Math.floor(this.opts.minePerWorld / 2)));
        this.harvest(h);
      }
      if (r.hearts >= 3 && this.opts.stopAfterHearts >= 3) {
        this.extract();
        r.outcome = 'victory';
      } else r.outcome = r.hearts >= this.opts.stopAfterHearts ? 'stopped' : 'timeout';
      r.reason = r.outcome;
    } catch (err) {
      if (err instanceof Stop) {
        r.outcome = err.message === 'dead' ? 'defeat' : err.message === 'timeout' ? 'timeout' : 'stuck';
        r.reason = err.message;
      } else throw err;
    } finally {
      this.releaseAll();
    }
    const g = rig.gameplay;
    r.seconds = Math.round(rig.time);
    r.earned = g.ledger.earned;
    r.spent = g.ledger.spent;
    r.kills = Object.values(g.killsBySpecies).reduce((a, b) => a + (b ?? 0), 0);
    r.killsBySpecies = { ...g.killsBySpecies };
    r.damageTaken = Math.round(rig.vitals.damageTaken);
    r.ambientDamage = Math.round(r.ambientDamage);
    r.meanAlive = Math.round((this.aliveSum / Math.max(1, this.aliveTicks)) * 10) / 10;
    return r;
  }
}

/** One-line summary for logs. */
export function summarize(r: BotReport): string {
  const enc = r.encounters.map((e) => `${e.kind === 'heart' ? `H${e.ordinal + 1}` : 'X'}:${e.damage}dmg/${e.seconds}s/min${Math.round(e.minHpFraction * 100)}%`).join(' ');
  return `seed ${r.seed} ${r.difficulty}/${r.build}/${r.skill}: ${r.outcome}${r.outcome === 'victory' ? '' : ` (${r.reason})`} ${(r.seconds / 60).toFixed(1)} min, hearts ${r.hearts} @${r.heartTimes.map((t) => (t / 60).toFixed(1)).join('/')} min, first upgrade ${r.firstUpgradeAt === null ? '-' : (r.firstUpgradeAt / 60).toFixed(2)} min, first transfer ${r.firstTransferAt === null ? '-' : (r.firstTransferAt / 60).toFixed(2)} min, earned ${r.earned} (crystals ${r.income.crystals}, kills ${r.income.kills}, hearts ${r.earnedBy.heart ?? 0}) spent ${r.spent}, upgrades ${r.upgrades}, mined ${r.depositsMined}, kills ${r.kills} (in encounters ${r.encounterKills}), dmg ${r.damageTaken} (ambient ${r.ambientDamage}), alive max ${r.maxAlive} mean ${r.meanAlive}, teleports ${r.walkTeleports} | ${enc}`;
}
