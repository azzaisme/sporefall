/**
 * ExtractionSystem — the Last Light beacon, the scripted holdout and the shuttle (spec §9.2), pure.
 *
 *  dormant  → the beacon is offline until all three hearts are harvested (`activate()`, called by
 *             the contract on the third harvest, regardless of the current world).
 *  ready    → beacon active: map icon / world marker / route guidance; terminals still usable.
 *             E within 2.5 m of the beacon console (facing it) → arming.
 *  arming   → 2 s radio animation; launch pads lock ("contract locked"), the X terminal locks,
 *             the ambient director is frozen (the scripted holdout replaces it).
 *  holdout  → `EXTRACTION IN <35/45/55>s` (difficulty). Scripted waves at 0 / 12 / 25 / 38 s of the
 *             Normal 45 s schedule, scaled proportionally to the difficulty's duration (the last one
 *             still before the timer). Wave 3's non-essential creatures wait in a queue while the
 *             population cap is reached; wave 4 spawns only if capacity is available. The shuttle
 *             descends onto the painted landing zone during the last seconds.
 *  open     → timer expired: the shuttle is down, its ramp open; unlimited time to board while the
 *             (capped) ambient director resumes. E within 2.5 m of the ramp → boarding.
 *  boarding → 1.0 s channel; taking damage or leaving the range interrupts (back to open).
 *  boarded  → hostiles frozen, player immune; the run enters the escape sequence. Victory only ever
 *             follows a successful boarding (never the timer), and a death in the same tick wins
 *             (the contract checks death first).
 */
import { EXTRACTION, type WaveSpec } from '../config/hostility';
import type { DifficultyTuning } from '../config/difficulty';
import type { EnemyId } from '../config/enemies';
import { ENEMIES } from '../config/enemies';
import type { WorldId } from '../config/world';
import { v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { Interactables } from '../world/Interactables';
import type { PlanetData } from '../world/Planet';
import { addShuttleCollision, BEACON_DIMENSIONS, insideShuttleFootprint, type BeaconFrame } from '../world/ContractSites';
import type { Gameplay } from './Gameplay';
import { applyWaveRule } from './HeartSystem';

export type ExtractionStatus = 'dormant' | 'ready' | 'arming' | 'holdout' | 'open' | 'boarding' | 'boarded';

export const EXTRACTION_LOCK_KEY = 'extraction';
export const EXTRACTION_LOCK_REASON = 'EXTRACTION IN PROGRESS — CONTRACT LOCKED';
const FREEZE_KEY = 'extraction-holdout';
const FACING_COS = Math.cos((75 * Math.PI) / 180);

export type ExtractionEvent =
  | { readonly type: 'beaconActive' }
  | { readonly type: 'arming'; readonly position: V3 }
  | { readonly type: 'holdoutStart'; readonly seconds: number }
  | { readonly type: 'holdoutWave'; readonly index: number; readonly count: number; readonly deferred: number }
  | { readonly type: 'countdownWarning'; readonly seconds: number }
  | { readonly type: 'shuttleInbound' }
  | { readonly type: 'shuttleLanded'; readonly position: V3; readonly up: V3 }
  | { readonly type: 'boardingStart' }
  | { readonly type: 'boardingInterrupted'; readonly reason: 'damaged' | 'moved' }
  | { readonly type: 'boarded' };

export interface ScheduledWave {
  readonly at: number;
  readonly wave: WaveSpec;
  readonly optional: boolean;
  fired: boolean;
}

export interface ExtractionTickInput {
  readonly worldId: WorldId;
  readonly foot: ReadonlyV3;
  readonly eye: ReadonlyV3;
  readonly view: ReadonlyV3;
  readonly canAct: boolean;
  readonly interactPressed: boolean;
  readonly damaged: boolean;
  readonly dead: boolean;
}

export interface ExtractionHooks {
  lockLaunch(key: string, reason: string): void;
  unlockLaunch(key: string): void;
  lockTerminals(locked: boolean): void;
}

/** The Normal schedule scaled to a holdout of `seconds` (proportional; last wave before the timer). */
export function scaledSchedule(d: DifficultyTuning, seconds: number): ScheduledWave[] {
  const k = seconds / EXTRACTION.baseSeconds;
  return EXTRACTION.schedule.map((s) => ({ at: s.atSeconds * k, wave: applyWaveRule(d, s.wave), optional: s.optional, fired: false }));
}

/** Non-essential creatures of a holdout wave (may wait in a queue at the cap): everything but elites and the first heavy. */
function isEssential(species: EnemyId, indexInWave: number): boolean {
  return ENEMIES[species].elite || (indexInWave === 0 && species !== 'skitter' && species !== 'sporeling');
}

export class ExtractionSystem {
  status: ExtractionStatus = 'dormant';
  /** Seconds left: arming (2 s), holdout (countdown), boarding (1 s). */
  timer = 0;
  readonly holdoutSeconds: number;
  schedule: ScheduledWave[];
  readonly events: ExtractionEvent[] = [];
  /** Non-essential holdout creatures waiting for room under the cap. */
  readonly deferred: EnemyId[] = [];
  beacon: BeaconFrame | null = null;
  worldId: WorldId | null = null;
  private planet: PlanetData | null = null;
  shuttleSolid = false;
  /** Seconds since the shuttle opened (ramp animation). */
  openAge = 0;
  /** Proximity (HUD prompt): beacon console in reach / shuttle ramp in reach. */
  nearBeacon = false;
  nearShuttle = false;
  beaconDistance = Infinity;
  rampDistance = Infinity;
  private warned = new Set<number>();
  private inbound = false;
  readonly stats = { holdoutSpawns: 0, deferredSpawns: 0, optionalSkipped: 0, boardingInterrupts: 0, waves: 0 };
  private readonly offs: (() => void)[] = [];

  constructor(
    private readonly gameplay: Gameplay,
    private readonly interactables: Interactables,
    readonly difficulty: DifficultyTuning,
    private readonly hooks: ExtractionHooks,
  ) {
    this.holdoutSeconds = difficulty.escapeSeconds;
    this.schedule = scaledSchedule(difficulty, this.holdoutSeconds);
  }

  /** The extraction world finished generating: record the beacon and register the interactables. */
  addWorld(planet: PlanetData): void {
    if (!planet.beacon || this.beacon) return;
    this.beacon = planet.beacon;
    this.planet = planet;
    this.worldId = planet.spec.id as WorldId;
    const b = planet.beacon;
    this.offs.push(this.interactables.register({
      id: 'beacon', kind: 'beacon', worldId: this.worldId, position: b.base, up: b.up, range: BEACON_DIMENSIONS.interactRange,
      label: 'EXTRACTION BEACON', enabled: () => this.status === 'ready',
    }));
    this.offs.push(this.interactables.register({
      id: 'shuttle', kind: 'beacon', worldId: this.worldId, position: b.rampFoot, up: b.landingUp, range: BEACON_DIMENSIONS.boardRange,
      label: 'SHUTTLE RAMP', enabled: () => this.status === 'open',
    }));
  }

  get active(): boolean {
    return this.status !== 'dormant';
  }

  /** In the scripted holdout or later (no transfer; the run is in the EXTRACTION phase). */
  get engaged(): boolean {
    return this.status === 'arming' || this.status === 'holdout' || this.status === 'open' || this.status === 'boarding' || this.status === 'boarded';
  }

  /** Third heart harvested: the beacon comes online (wherever the player is). */
  activate(): boolean {
    if (this.status !== 'dormant') return false;
    this.status = 'ready';
    this.events.push({ type: 'beaconActive' });
    return true;
  }

  /** Remaining countdown (holdout) or 0. */
  get countdown(): number {
    return this.status === 'holdout' ? Math.max(0, this.timer) : 0;
  }

  /** Shuttle descent progress 0 (out of sight) → 1 (landed). */
  get shuttleDescent(): number {
    if (this.status === 'open' || this.status === 'boarding' || this.status === 'boarded') return 1;
    if (this.status !== 'holdout') return 0;
    const d = EXTRACTION.shuttleDescentSeconds;
    return Math.max(0, Math.min(1, 1 - this.timer / d));
  }

  tick(dt: number, inp: ExtractionTickInput): void {
    const b = this.beacon;
    this.nearBeacon = false;
    this.nearShuttle = false;
    this.beaconDistance = Infinity;
    this.rampDistance = Infinity;
    if (!b || inp.worldId !== this.worldId || this.gameplay.detached) {
      return;
    }
    // Proximity.
    this.beaconDistance = Math.hypot(inp.foot.x - b.front.x, inp.foot.y - b.front.y, inp.foot.z - b.front.z);
    const dx = b.console.x - inp.eye.x, dy = b.console.y - inp.eye.y, dz = b.console.z - inp.eye.z;
    const dl = Math.hypot(dx, dy, dz) || 1;
    const facing = (dx * inp.view.x + dy * inp.view.y + dz * inp.view.z) / dl >= FACING_COS;
    this.nearBeacon = inp.canAct && this.beaconDistance <= BEACON_DIMENSIONS.interactRange && facing;
    this.rampDistance = this.distanceToRamp(inp.foot);
    this.nearShuttle = inp.canAct && this.rampDistance <= BEACON_DIMENSIONS.boardRange;

    switch (this.status) {
      case 'ready':
        if (this.nearBeacon && inp.interactPressed) this.arm();
        break;
      case 'arming':
        this.timer -= dt;
        if (this.timer <= 0) this.startHoldout();
        break;
      case 'holdout':
        this.tickHoldout(dt);
        break;
      case 'open':
        this.openAge += dt;
        this.trySolidShuttle(inp.foot);
        if (this.nearShuttle && inp.interactPressed && !inp.dead) {
          this.status = 'boarding';
          this.timer = EXTRACTION.boardSeconds;
          this.events.push({ type: 'boardingStart' });
        }
        break;
      case 'boarding': {
        this.openAge += dt;
        if (inp.damaged || !this.nearShuttle || inp.dead) {
          this.status = 'open';
          this.stats.boardingInterrupts++;
          this.events.push({ type: 'boardingInterrupted', reason: inp.damaged || inp.dead ? 'damaged' : 'moved' });
          break;
        }
        this.timer -= dt;
        // Completion is decided by the contract AFTER the death check (`completeBoarding`).
        break;
      }
      default:
        break;
    }
  }

  /** Boarding channel finished this tick (the contract boards only if the player is alive). */
  get boardingDue(): boolean {
    return this.status === 'boarding' && this.timer <= 1e-9;
  }

  /** Board: hostiles freeze, the player stops receiving damage. */
  completeBoarding(): boolean {
    if (!this.boardingDue) return false;
    this.status = 'boarded';
    const g = this.gameplay;
    g.enemiesFrozen = true;
    g.ambientSpawning = false;
    g.setPlayerImmune(true);
    this.events.push({ type: 'boarded' });
    return true;
  }

  private arm(): void {
    if (this.status !== 'ready' || !this.beacon) return;
    this.status = 'arming';
    this.timer = EXTRACTION.armSeconds;
    this.hooks.lockLaunch(EXTRACTION_LOCK_KEY, EXTRACTION_LOCK_REASON);
    this.hooks.lockTerminals(true);
    const g = this.gameplay;
    g.director.freezeAmbient(FREEZE_KEY, true);
    g.encounterActive = true;
    this.events.push({ type: 'arming', position: v3(this.beacon.console.x, this.beacon.console.y, this.beacon.console.z) });
  }

  private startHoldout(): void {
    this.status = 'holdout';
    this.timer = this.holdoutSeconds;
    this.warned.clear();
    this.events.push({ type: 'holdoutStart', seconds: this.holdoutSeconds });
  }

  /** Living creatures + queued scripted spawns vs the holdout cap. */
  private room(): number {
    const g = this.gameplay;
    const st = g.worldStates.get(g.planet.spec.id);
    const cap = g.director.populationCap(st.alarm, g.globalTier);
    return Math.min(cap, g.enemies.hardCap) - g.enemies.aliveCount - g.director.pendingEncounterSpawns;
  }

  private enqueue(species: EnemyId, deferred: boolean): void {
    const [lo, hi] = EXTRACTION.spawnBand;
    this.gameplay.director.enqueue({ key: 'extraction', species, minDistance: lo, maxDistance: hi });
    this.stats.holdoutSpawns++;
    if (deferred) this.stats.deferredSpawns++;
  }

  private tickHoldout(dt: number): void {
    this.timer -= dt;
    const elapsed = this.holdoutSeconds - this.timer;
    for (let i = 0; i < this.schedule.length; i++) {
      const w = this.schedule[i]!;
      if (w.fired || elapsed < w.at) continue;
      if (w.optional) {
        // "Only if capacity available": wait for room until 3 s before the timer, else skip.
        const need = Object.values(w.wave).reduce((s: number, n) => s + (n ?? 0), 0);
        if (this.room() < need) {
          if (this.timer > 3) continue;
          w.fired = true;
          this.stats.optionalSkipped++;
          continue;
        }
      }
      w.fired = true;
      this.stats.waves++;
      let count = 0;
      let deferred = 0;
      for (const species of Object.keys(w.wave) as EnemyId[]) {
        const n = w.wave[species] ?? 0;
        for (let j = 0; j < n; j++) {
          if (!w.optional && !isEssential(species, count) && this.room() <= 0) {
            this.deferred.push(species);
            deferred++;
          } else this.enqueue(species, false);
          count++;
        }
      }
      this.events.push({ type: 'holdoutWave', index: i, count, deferred });
    }
    // Queued non-essential creatures join as room frees up (never above the cap).
    while (this.deferred.length > 0 && this.room() > 0) this.enqueue(this.deferred.shift() as EnemyId, true);
    for (const s of [10, 5]) {
      if (this.timer <= s && !this.warned.has(s)) {
        this.warned.add(s);
        this.events.push({ type: 'countdownWarning', seconds: s });
      }
    }
    if (!this.inbound && this.timer <= EXTRACTION.shuttleDescentSeconds) {
      this.inbound = true;
      this.events.push({ type: 'shuttleInbound' });
    }
    if (this.timer <= 0) this.open();
  }

  private open(): void {
    this.status = 'open';
    this.timer = 0;
    this.openAge = 0;
    this.deferred.length = 0;
    const g = this.gameplay;
    // Unlimited time to board while capped ambient pressure continues (not increasing without bound).
    g.director.freezeAmbient(FREEZE_KEY, false);
    const b = this.beacon!;
    this.events.push({ type: 'shuttleLanded', position: v3(b.landing.x, b.landing.y, b.landing.z), up: v3(b.landingUp.x, b.landingUp.y, b.landingUp.z) });
  }

  /** The landed hull becomes solid once the player is not standing in its footprint. */
  private trySolidShuttle(foot: ReadonlyV3): void {
    if (this.shuttleSolid || !this.beacon || !this.planet) return;
    if (insideShuttleFootprint(this.beacon, foot)) return;
    addShuttleCollision(this.planet.collision, this.beacon);
    this.shuttleSolid = true;
  }

  /** Distance from the foot to the ramp (segment from its foot to the hull door). */
  distanceToRamp(foot: ReadonlyV3): number {
    const b = this.beacon;
    if (!b) return Infinity;
    const D = BEACON_DIMENSIONS;
    const ax = b.rampFoot.x, ay = b.rampFoot.y, az = b.rampFoot.z;
    const door = v3(b.landing.x + b.rampDir.x * D.hullHalfWidth, b.landing.y + b.rampDir.y * D.hullHalfWidth, b.landing.z + b.rampDir.z * D.hullHalfWidth);
    const ex = door.x - ax, ey = door.y - ay, ez = door.z - az;
    const L2 = ex * ex + ey * ey + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((foot.x - ax) * ex + (foot.y - ay) * ey + (foot.z - az) * ez) / L2));
    return Math.hypot(foot.x - (ax + ex * t), foot.y - (ay + ey * t), foot.z - (az + ez * t));
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
  }
}
