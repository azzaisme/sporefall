/**
 * SpawnDirector — ambient wildlife pressure on the ACTIVE world (spec §8.5), replacing chunk 05's
 * AmbientSpawner (its first-contact beat on Safehaven is kept as the director's opening stages).
 *
 *  Stages: dormant (start world: nothing until the first deposit is depleted) → intro (ONE
 *  telegraphed Skitter) → second (the second Skitter after the first encounter) → active.
 *  Other worlds: the initial ambient group (resource 2–3, heart 3–4, extraction 2, patrolling,
 *  independent of the budget) after the re-entry grace, then active.
 *
 *  Active: budget += (0.12 + alarm/100·0.42 + tier·0.13) · spawnRate · (1 − vein reduction) per s,
 *  capped at 12, spent at most every 1.5 s on species costs (Skitter 1, Sporeling 2, Leaper 3,
 *  Bulwark 4, Nodekeeper 8). Population cap = clamp(6 + tier·3 + ⌊alarm/35⌋, 6, 18) on Normal,
 *  scaled by difficulty; reserved encounter slots count against it; never above the hard cap 24.
 *  Unlocks: Sporeling at alarm 25 or on heart worlds, Leaper from tier 1, Bulwark from tier 2,
 *  Nodekeeper only at tier 3 (critical), at most one ambient elite alive. Composition grows with the
 *  alarm band (groups of 1 → 3), so pressure comes from mixes, not just HP.
 *  Low-HP mercy: HP < 25 with no heal nearby delays ambient reinforcements 6 s, once per 45 s.
 *  Vein nodes cut the budget rate by 25 % each for 45 s (max 50 %).
 *
 *  Encounter API (chunk 10): `reserveSlots(key, n)` / `releaseSlots(key)`; `freezeAmbient(key,
 *  on)` stops budget gain and ambient spawns; `enqueue(request)` is a SEPARATE queue processed
 *  every tick regardless of budget, cap, grace, mercy or freeze (hard cap 24 only — when full it
 *  adopts a living ambient creature as a substitute so an objective never stalls).
 *
 *  The director only ticks while its world is active and the run simulates: transit, pause,
 *  menus and hidden tabs freeze it (no time debt). State persists per planet (`state`).
 */
import { DIRECTOR } from '../config/hostility';
import { ENEMIES, type EnemyId } from '../config/enemies';
import type { WorldRoleId } from '../config/world';
import type { Rng } from '../math/seededRandom';
import type { ReadonlyV3, V3 } from '../math/vec3';
import type { Enemy } from './Enemy';
import type { EnemySystem } from './EnemySystem';
import type { SpawnAnchors } from './SpawnAnchors';
import { alarmBand } from './Hostility';

/** Opening beat (Safehaven first contact, chunk 05). */
export const DIRECTOR_BEAT = {
  firstDelaySeconds: 2.2,
  secondTimeoutSeconds: 14,
  secondAfterEngageSeconds: 3,
  secondAfterKillSeconds: 1.5,
  retrySeconds: 1,
} as const;

export const VEIN_BUDGET = { reduction: 0.25, cap: 0.5, seconds: 45 } as const;

export type DirectorStage = 'dormant' | 'intro' | 'second' | 'initial' | 'active';

export interface DirectorState {
  stage: DirectorStage;
  timer: number;
  introId: string | null;
  budget: number;
  spendTimer: number;
  veinReductions: number[];
  mercyDelay: number;
  mercyCooldown: number;
  time: number;
  spawned: number;
}

export interface DirectorInputs {
  readonly alarm: number;
  readonly tier: number;
  readonly depleted: number;
  readonly playerHp: number;
  /** A health pickup is within reach (no mercy delay needed). */
  readonly healNearby: boolean;
  /** Player alive and on the surface (no spawns during death / transfer). */
  readonly canSpawn: boolean;
  /** Re-entry grace running (≥ 2 s after arrival): no ambient spawns. */
  readonly grace: boolean;
  readonly playerFoot: ReadonlyV3;
  readonly playerEye: ReadonlyV3;
  readonly viewDir: ReadonlyV3;
}

export interface EncounterRequest {
  /** Owner key (e.g. `heart-A-wave-2`). */
  readonly key: string;
  readonly species: EnemyId;
  /** Spawn around this point instead of the player (arena centre); default the player. */
  readonly near?: ReadonlyV3;
  readonly minDistance?: number;
  readonly maxDistance?: number;
  /** Called once with the spawned (or substituted) creature. */
  readonly onSpawn?: (e: Enemy, substitute: boolean) => void;
}

interface QueuedRequest {
  readonly req: EncounterRequest;
  waited: number;
}

/** Spawn cost of a species (§8.5). */
export function spawnCost(species: EnemyId): number {
  return ENEMIES[species].spawnCost;
}

/** Budget gain per second (before the 12 cap). */
export function budgetRate(alarm: number, tier: number, spawnRate: number, veinReduction = 0): number {
  const a = Math.max(0, Math.min(100, alarm));
  return (DIRECTOR.budgetBase + (a / 100) * DIRECTOR.budgetAlarmScale + tier * DIRECTOR.budgetTierScale) * spawnRate * (1 - Math.min(VEIN_BUDGET.cap, Math.max(0, veinReduction)));
}

/** Active population cap (§8.5), difficulty-adjusted, never above the hard cap. */
export function populationCap(alarm: number, tier: number, populationScale = 1): number {
  const base = Math.max(DIRECTOR.populationMin, Math.min(DIRECTOR.populationMax, DIRECTOR.populationBase + tier * DIRECTOR.populationPerTier + Math.floor(Math.max(0, alarm) / DIRECTOR.populationAlarmDivisor)));
  return Math.max(1, Math.min(DIRECTOR.hardCap, Math.round(base * populationScale)));
}

/** Is a species available to the AMBIENT director (§8.1 unlocks; encounters are exempt)? */
export function speciesUnlocked(species: EnemyId, tier: number, alarm: number, heartWorld: boolean): boolean {
  switch (species) {
    case 'skitter': return true;
    case 'sporeling': return alarm >= 25 || heartWorld;
    case 'leaper': return tier >= 1;
    case 'bulwark': return tier >= 2;
    case 'nodekeeper': return tier >= 3;
  }
}

export interface DirectorOptions {
  readonly role: WorldRoleId;
  readonly spawnRate: number;
  readonly populationScale: number;
}

export class SpawnDirector {
  stage: DirectorStage;
  timer = 0;
  introId: string | null = null;
  budget = 0;
  spendTimer: number = DIRECTOR.spendIntervalSeconds;
  time = 0;
  spawned = 0;
  mercyDelay = 0;
  mercyCooldown = 0;
  private veinReductions: number[] = [];
  /** A stronger creature the director is saving budget for (kept until affordable or locked). */
  private savingFor: EnemyId | null = null;
  private readonly reserved = new Map<string, number>();
  private readonly freezes = new Set<string>();
  private readonly queue: QueuedRequest[] = [];
  /** Enemies owned by encounters (never substituted again, never counted as ambient elites). */
  private readonly encounterOwned = new Set<string>();
  private readonly occupied: V3[] = [];
  /** Debug-only run-local counters (§16.4). */
  readonly counters = { ambient: 0, initial: 0, encounter: 0, substitutes: 0, mercyDelays: 0, failedAnchors: 0, bySpecies: {} as Partial<Record<EnemyId, number>>, lastSpawnAt: -1, capBlocks: 0 };

  constructor(
    private readonly enemies: EnemySystem,
    private readonly anchors: SpawnAnchors,
    private readonly rng: Rng,
    readonly opts: DirectorOptions,
  ) {
    this.stage = opts.role === 'start' ? 'dormant' : 'initial';
  }

  // ---------------------------------------------------------------- encounter API (chunk 10)

  /** Hold `n` population slots for a scripted wave (ambient spawning stays below cap − reserved). */
  reserveSlots(key: string, n: number): void {
    this.reserved.set(key, Math.max(0, Math.floor(n)));
  }

  releaseSlots(key: string): void {
    this.reserved.delete(key);
  }

  get reservedSlots(): number {
    let n = 0;
    for (const v of this.reserved.values()) n += v;
    return n;
  }

  /** Freeze ambient budget gain and ambient spawns while any key holds a freeze. */
  freezeAmbient(key: string, on: boolean): void {
    if (on) this.freezes.add(key);
    else this.freezes.delete(key);
  }

  get frozen(): boolean {
    return this.freezes.size > 0;
  }

  /** Queue a scripted spawn (processed every tick, never stalled by budget/cap/grace/mercy). */
  enqueue(req: EncounterRequest): void {
    this.queue.push({ req, waited: 0 });
  }

  get pendingEncounterSpawns(): number {
    return this.queue.length;
  }

  /** Cancel queued (not yet spawned) requests of an encounter (abort). */
  cancel(key: string): number {
    let n = 0;
    for (let i = this.queue.length - 1; i >= 0; i--) {
      if (this.queue[i]!.req.key === key) {
        this.queue.splice(i, 1);
        n++;
      }
    }
    return n;
  }

  isEncounterOwned(id: string): boolean {
    return this.encounterOwned.has(id);
  }

  // ---------------------------------------------------------------- vein reduction

  /** A vein node was destroyed on this world: −25 % budget rate for 45 s (stacked ≤ 50 %). */
  addVeinReduction(): void {
    this.veinReductions.push(VEIN_BUDGET.seconds);
  }

  get veinReduction(): number {
    return Math.min(VEIN_BUDGET.cap, this.veinReductions.length * VEIN_BUDGET.reduction);
  }

  // ---------------------------------------------------------------- caps

  populationCap(alarm: number, tier: number): number {
    return populationCap(alarm, tier, this.opts.populationScale);
  }

  /** Room for ambient spawns now (cap − reserved − alive, also under the hard cap). */
  ambientRoom(alarm: number, tier: number): number {
    const alive = this.enemies.aliveCount;
    const cap = Math.min(this.populationCap(alarm, tier), DIRECTOR.hardCap);
    return Math.max(0, Math.min(cap - this.reservedSlots - alive, this.enemies.hardCap - alive));
  }

  // ---------------------------------------------------------------- persistence

  get state(): DirectorState {
    return {
      stage: this.stage, timer: this.timer, introId: this.introId, budget: this.budget, spendTimer: this.spendTimer,
      veinReductions: this.veinReductions.slice(), mercyDelay: this.mercyDelay, mercyCooldown: this.mercyCooldown, time: this.time, spawned: this.spawned,
    };
  }

  setState(s: DirectorState): void {
    this.stage = s.stage;
    this.timer = s.timer;
    this.introId = s.introId;
    this.budget = Math.max(0, Math.min(DIRECTOR.budgetMax, s.budget));
    this.spendTimer = s.spendTimer;
    this.veinReductions = s.veinReductions.slice();
    this.mercyDelay = s.mercyDelay;
    this.mercyCooldown = s.mercyCooldown;
    this.time = s.time;
    this.spawned = s.spawned;
  }

  // ---------------------------------------------------------------- tick

  tick(dt: number, inp: DirectorInputs): void {
    this.time += dt;
    for (let i = this.veinReductions.length - 1; i >= 0; i--) {
      this.veinReductions[i]! -= dt;
      if (this.veinReductions[i]! <= 0) this.veinReductions.splice(i, 1);
    }
    this.mercyCooldown = Math.max(0, this.mercyCooldown - dt);
    this.mercyDelay = Math.max(0, this.mercyDelay - dt);
    // Scripted spawns first: never stalled by anything but the hard cap (then substitution).
    this.processQueue(dt, inp);

    if (inp.playerHp < DIRECTOR.lowHpThreshold && !inp.healNearby && this.mercyCooldown <= 0 && inp.canSpawn && this.stage !== 'dormant') {
      this.mercyDelay = DIRECTOR.lowHpDelaySeconds;
      this.mercyCooldown = DIRECTOR.lowHpDelayCooldownSeconds;
      this.counters.mercyDelays++;
    }
    const held = !inp.canSpawn || inp.grace || this.frozen || this.mercyDelay > 0;
    switch (this.stage) {
      case 'dormant':
        if (inp.depleted >= 1) {
          this.stage = 'intro';
          this.timer = DIRECTOR_BEAT.firstDelaySeconds;
        }
        return;
      case 'intro': {
        this.timer -= dt;
        if (this.timer > 0 || held) return;
        const e = this.spawnAmbient('skitter', inp, { intro: true, aggro: true });
        if (!e) {
          this.timer = DIRECTOR_BEAT.retrySeconds;
          return;
        }
        this.introId = e.id;
        this.stage = 'second';
        this.timer = DIRECTOR_BEAT.secondTimeoutSeconds;
        return;
      }
      case 'second': {
        const intro = this.introId ? this.enemies.get(this.introId) : undefined;
        if (!intro || intro.state === 'death') this.timer = Math.min(this.timer, DIRECTOR_BEAT.secondAfterKillSeconds);
        else if (intro.attacks > 0 || Number.isFinite(intro.lastHitAt)) this.timer = Math.min(this.timer, DIRECTOR_BEAT.secondAfterEngageSeconds);
        this.timer -= dt;
        if (this.timer > 0 || held) return;
        if (!this.spawnAmbient('skitter', inp, { aggro: true })) {
          this.timer = DIRECTOR_BEAT.retrySeconds;
          return;
        }
        this.enterActive();
        return;
      }
      case 'initial': {
        if (held) return;
        this.spawnInitialGroup(inp);
        this.enterActive();
        return;
      }
      case 'active':
        this.tickActive(dt, inp, held);
        return;
    }
  }

  private enterActive(): void {
    this.stage = 'active';
    this.spendTimer = DIRECTOR.spendIntervalSeconds;
  }

  private tickActive(dt: number, inp: DirectorInputs, held: boolean): void {
    if (!this.frozen) {
      this.budget = Math.min(DIRECTOR.budgetMax, this.budget + budgetRate(inp.alarm, inp.tier, this.opts.spawnRate, this.veinReduction) * dt);
    }
    this.spendTimer -= dt;
    if (this.spendTimer > 0) return;
    this.spendTimer = DIRECTOR.spendIntervalSeconds;
    if (held) return;
    let room = this.ambientRoom(inp.alarm, inp.tier);
    if (room <= 0) {
      this.counters.capBlocks++;
      return;
    }
    const band = alarmBand(inp.alarm);
    const groupMax = band === 0 ? 1 : band === 1 ? 2 : band === 2 ? 2 : 3;
    if (this.savingFor && (!speciesUnlocked(this.savingFor, inp.tier, inp.alarm, this.opts.role === 'heart') || (ENEMIES[this.savingFor].elite && this.ambientElites() >= DIRECTOR.maxAmbientElites))) this.savingFor = null;
    const lead = this.savingFor ?? this.chooseSpecies(inp);
    if (!lead) return;
    if (spawnCost(lead) > this.budget) {
      // Saving up for a stronger creature (pressure through composition); the save survives
      // until it is affordable. A cheap Skitter may slip through only while the save stays reachable.
      this.savingFor = lead;
      if (this.budget >= 1 && this.rng.next() < 0.15 && this.budget - 1 + 6 * budgetRate(inp.alarm, inp.tier, this.opts.spawnRate, this.veinReduction) >= spawnCost(lead)) this.trySpawnPaid('skitter', inp, band);
      return;
    }
    if (!this.trySpawnPaid(lead, inp, band)) return;
    this.savingFor = null;
    room--;
    for (let n = 1; n < groupMax && room > 0; n++) {
      const fill: EnemyId = speciesUnlocked('sporeling', inp.tier, inp.alarm, this.opts.role === 'heart') && this.rng.next() < 0.4 ? 'sporeling' : 'skitter';
      if (spawnCost(fill) > this.budget) break;
      if (!this.trySpawnPaid(fill, inp, band)) break;
      room--;
    }
  }

  private trySpawnPaid(species: EnemyId, inp: DirectorInputs, band: number): boolean {
    const e = this.spawnAmbient(species, inp, { aggro: band >= 1 || species !== 'skitter' });
    if (!e) return false;
    this.budget = Math.max(0, this.budget - spawnCost(species));
    return true;
  }

  /** Weighted species pick among the unlocked ones (alarm band shifts the mix). */
  chooseSpecies(inp: Pick<DirectorInputs, 'alarm' | 'tier'>): EnemyId | null {
    const band = alarmBand(inp.alarm);
    const heart = this.opts.role === 'heart';
    const count = (s: EnemyId): number => {
      let n = 0;
      for (const e of this.enemies.enemies) if (e.species === s && e.state !== 'death') n++;
      return n;
    };
    const w: [EnemyId, number][] = [['skitter', 1]];
    if (speciesUnlocked('sporeling', inp.tier, inp.alarm, heart) && count('sporeling') < 3 + inp.tier) w.push(['sporeling', 0.35 + 0.15 * band]);
    if (speciesUnlocked('leaper', inp.tier, inp.alarm, heart) && count('leaper') < 2 + inp.tier) w.push(['leaper', 0.3 + 0.12 * band]);
    if (speciesUnlocked('bulwark', inp.tier, inp.alarm, heart) && count('bulwark') < 2) w.push(['bulwark', 0.18 + 0.08 * band]);
    if (speciesUnlocked('nodekeeper', inp.tier, inp.alarm, heart) && band >= 1 && this.ambientElites() < DIRECTOR.maxAmbientElites) w.push(['nodekeeper', 0.22]);
    let total = 0;
    for (const [, x] of w) total += x;
    let r = this.rng.next() * total;
    for (const [s, x] of w) {
      if ((r -= x) <= 0) return s;
    }
    return 'skitter';
  }

  /** Living ambient elites (encounter-owned elites are exempt). */
  ambientElites(): number {
    let n = 0;
    for (const e of this.enemies.enemies) if (e.tuning.elite && e.state !== 'death' && !this.encounterOwned.has(e.id)) n++;
    return n;
  }

  private spawnInitialGroup(inp: DirectorInputs): void {
    const [lo, hi] = DIRECTOR.initialAmbient[this.opts.role];
    const n = this.rng.int(lo, hi);
    for (let i = 0; i < n; i++) {
      let species: EnemyId = 'skitter';
      if (this.opts.role === 'heart' && i === n - 1) species = 'sporeling';
      else if (inp.tier >= 1 && i === 1) species = 'leaper';
      const e = this.spawnAmbient(species, inp, { aggro: false, minDistance: 12, maxDistance: 30 });
      if (e) this.counters.initial++;
    }
  }

  private spawnAmbient(species: EnemyId, inp: DirectorInputs, o: { aggro: boolean; intro?: boolean; minDistance?: number; maxDistance?: number }): Enemy | null {
    if (this.enemies.aliveCount >= this.enemies.hardCap) return null;
    this.fillOccupied();
    const choice = this.anchors.find({ player: inp.playerFoot, eye: inp.playerEye, view: inp.viewDir, occupied: this.occupied, minDistance: o.minDistance, maxDistance: o.maxDistance }, this.rng);
    if (!choice) {
      this.counters.failedAnchors++;
      return null;
    }
    const e = this.enemies.spawn(species, choice.position, { aggro: o.aggro, intro: !!o.intro, emerge: true });
    if (!e) return null;
    this.noteSpawn(species);
    this.counters.ambient++;
    return e;
  }

  private noteSpawn(species: EnemyId): void {
    this.spawned++;
    this.counters.bySpecies[species] = (this.counters.bySpecies[species] ?? 0) + 1;
    this.counters.lastSpawnAt = this.time;
  }

  private fillOccupied(): void {
    this.occupied.length = 0;
    for (const e of this.enemies.enemies) if (e.state !== 'death') this.occupied.push(e.foot);
  }

  /** Up to two scripted spawns per tick (staggered emergence); substitutes at the hard cap. */
  private processQueue(dt: number, inp: DirectorInputs): void {
    let budget = 2;
    for (let i = 0; i < this.queue.length && budget > 0; ) {
      const q = this.queue[i]!;
      q.waited += dt;
      const r = q.req;
      if (this.enemies.aliveCount >= this.enemies.hardCap) {
        const sub = this.substitute();
        if (!sub) {
          i++;
          continue;
        }
        this.encounterOwned.add(sub.id);
        this.counters.substitutes++;
        this.queue.splice(i, 1);
        budget--;
        r.onSpawn?.(sub, true);
        continue;
      }
      this.fillOccupied();
      // Relax the band / view rule the longer a request waits (never stall an objective).
      const relax = q.waited > 1.5;
      const choice = this.anchors.find({
        player: r.near ?? inp.playerFoot, eye: inp.playerEye, view: inp.viewDir, occupied: this.occupied,
        minDistance: r.minDistance ?? (r.near ? 3 : undefined), maxDistance: relax ? Math.max(r.maxDistance ?? 20, 30) : r.maxDistance, avoidView: relax ? false : undefined,
      }, this.rng);
      if (!choice) {
        this.counters.failedAnchors++;
        i++;
        continue;
      }
      const e = this.enemies.spawn(r.species, choice.position, { aggro: true, emerge: true });
      if (!e) {
        i++;
        continue;
      }
      this.encounterOwned.add(e.id);
      this.noteSpawn(r.species);
      this.counters.encounter++;
      this.queue.splice(i, 1);
      budget--;
      r.onSpawn?.(e, false);
    }
  }

  /** A living, active ambient creature to hand to an encounter when the hard cap is full. */
  private substitute(): Enemy | null {
    let best: Enemy | null = null;
    for (const e of this.enemies.enemies) {
      if (e.state === 'death' || this.encounterOwned.has(e.id)) continue;
      if (!best || e.distance < best.distance) best = e;
    }
    if (best) {
      best.aggro = true;
      copy3(best.lastKnown, this.enemies.player.foot);
      best.hasLastKnown = true;
    }
    return best;
  }
}

function copy3(out: V3, a: ReadonlyV3): void {
  out.x = a.x;
  out.y = a.y;
  out.z = a.z;
}
