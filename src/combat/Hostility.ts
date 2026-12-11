/**
 * Local alarm (spec §8.3) and global hostility (spec §8.4) — pure rules, no rendering.
 *
 * Local alarm lives in each world's `PlanetRunState.alarm` (0–100). `LocalAlarm` advances the
 * ACTIVE world: gains (+6/9/14 deposit depletion, +8 heart encounter start, +3 for every 5 s of
 * sustained combat — accumulated combat time, never per shot, −12 per vein node), and decay of
 * 2 points/s after 8 s of quiet (not mining, not firing, not in an encounter) down to the floor
 * `globalTier * 8` (decay never raises the alarm). A heart arena holds a floor of 35 while active.
 * Inactive worlds decay by the RUN time spent away (`offworldAlarm`), not wall time.
 *
 * Global hostility: tier 0–3 = hearts harvested; never decreases (`advanceTier`). Multipliers
 * apply only to newly spawned enemies (Gameplay reads the tier at spawn time).
 */
import { ALARM, GLOBAL_TIERS, type GlobalTier } from '../config/hostility';
import type { WorldRoleId } from '../config/world';

export type AlarmBand = 0 | 1 | 2 | 3;

export function clampAlarm(a: number): number {
  return Number.isFinite(a) ? Math.max(ALARM.min, Math.min(ALARM.max, a)) : ALARM.min;
}

/** 0 Dormant (0–24), 1 Alert (25–49), 2 Agitated (50–74), 3 Hostile (75–100). */
export function alarmBand(a: number): AlarmBand {
  const v = clampAlarm(a);
  return v >= 75 ? 3 : v >= 50 ? 2 : v >= 25 ? 1 : 0;
}

export function alarmLabel(a: number): string {
  return ALARM.bands[alarmBand(a)]!.label;
}

export function initialAlarm(role: string): number {
  return ALARM.initial[role as WorldRoleId] ?? ALARM.initial.resource;
}

export function alarmFloor(tier: number): number {
  return Math.max(0, Math.min(3, Math.floor(tier))) * ALARM.floorPerGlobalTier;
}

/** Decay `seconds` of quiet time (after the quiet delay has elapsed) toward the floor; never raises. */
export function decayAlarm(alarm: number, seconds: number, floor: number): number {
  if (alarm <= floor || seconds <= 0) return clampAlarm(alarm);
  return clampAlarm(Math.max(floor, alarm - ALARM.decayPerSecond * seconds));
}

/**
 * Inactive-world decay applied on return: the world has been quiet for the whole run time spent
 * away, so it decays at the normal rate once the 8 s quiet delay has passed.
 */
export function offworldAlarm(alarm: number, offworldSeconds: number, tier: number): number {
  return decayAlarm(alarm, Math.max(0, offworldSeconds - ALARM.quietSecondsBeforeDecay), alarmFloor(tier));
}

export interface AlarmTickInput {
  /** The player fired a weapon this tick. */
  readonly firing: boolean;
  /** The mining beam is active. */
  readonly mining: boolean;
  /** A heart / extraction encounter is running on this world (no decay). */
  readonly encounter: boolean;
  readonly tier: number;
}

export type AlarmChange = { readonly reason: 'depletion' | 'combat' | 'vein' | 'heart' | 'decay' | 'floor'; readonly delta: number };

/** Advances the active world's alarm (state lives in the planet run state; this holds timers). */
export class LocalAlarm {
  /** Seconds since the last loud/mining/encounter activity. */
  quiet = 0;
  /** Accumulated seconds of sustained combat toward the next +3. */
  combatTime = 0;
  /** Seconds since the last shot (combat counts while shots keep coming within this window). */
  private sinceShot = Infinity;
  /** Heart arena floor while an arena encounter is active (null = none). */
  arenaFloor: number | null = null;
  readonly changes: AlarmChange[] = [];

  constructor(private readonly get: () => number, private readonly set: (v: number) => void) {}

  get value(): number {
    return this.get();
  }

  get band(): AlarmBand {
    return alarmBand(this.get());
  }

  add(delta: number, reason: AlarmChange['reason']): number {
    const before = this.get();
    let v = clampAlarm(before + delta);
    if (this.arenaFloor !== null) v = Math.max(v, this.arenaFloor);
    this.set(v);
    if (v !== before) this.changes.push({ reason, delta: v - before });
    return v - before;
  }

  /** Persisted timers (survive a revisit). */
  get timers(): { quiet: number; combatTime: number } {
    return { quiet: this.quiet, combatTime: this.combatTime };
  }

  restore(t: { quiet: number; combatTime: number } | null): void {
    if (!t) return;
    this.quiet = Math.max(0, t.quiet);
    this.combatTime = Math.max(0, t.combatTime);
  }

  tick(dt: number, inp: AlarmTickInput): void {
    if (inp.firing) this.sinceShot = 0;
    else this.sinceShot += dt;
    // Sustained combat: time counts while shots keep coming (≤ 1.25 s apart); a lull > 2.5 s
    // ends the engagement and drops the partial window (isolated shots never add up).
    if (this.sinceShot > 2.5) this.combatTime = 0;
    else if (this.sinceShot <= 1.25) {
      this.combatTime += dt;
      if (this.combatTime >= ALARM.sustainedCombatWindowSeconds) {
        this.combatTime -= ALARM.sustainedCombatWindowSeconds;
        this.add(ALARM.sustainedCombatGain, 'combat');
      }
    }
    const loud = inp.firing || inp.mining || inp.encounter;
    this.quiet = loud ? 0 : this.quiet + dt;
    if (this.arenaFloor !== null && this.get() < this.arenaFloor) this.add(this.arenaFloor - this.get(), 'floor');
    if (!loud && this.quiet > ALARM.quietSecondsBeforeDecay) {
      const floor = Math.max(alarmFloor(inp.tier), this.arenaFloor ?? 0);
      const before = this.get();
      const v = decayAlarm(before, dt, floor);
      if (v < before) {
        this.set(v);
        // Coalesce decay into the last change record (HUD/tests only).
        const last = this.changes[this.changes.length - 1];
        if (last && last.reason === 'decay') this.changes[this.changes.length - 1] = { reason: 'decay', delta: last.delta + v - before };
        else this.changes.push({ reason: 'decay', delta: v - before });
      }
    }
    if (this.changes.length > 64) this.changes.splice(0, this.changes.length - 64);
  }
}

export interface TierChange {
  readonly tier: number;
  readonly previous: number;
  readonly cause: string;
  /** World whose heart was harvested (null for debug/test). */
  readonly worldId: string | null;
}

/** Permanent global hostility (§8.4): tier = hearts harvested, monotonic. */
export class GlobalHostility {
  private tierValue = 0;
  readonly history: TierChange[] = [];
  private readonly listeners = new Set<(c: TierChange) => void>();

  get tier(): number {
    return this.tierValue;
  }

  get info(): GlobalTier {
    return GLOBAL_TIERS[this.tierValue]!;
  }

  onChange(l: (c: TierChange) => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  /** Raise the tier by one (heart harvested, chunk 10). Never decreases; capped at 3. */
  advanceTier(cause: string, worldId: string | null = null): boolean {
    return this.raiseTo(this.tierValue + 1, cause, worldId);
  }

  /** Raise to at least `tier` (monotonic). Returns true if it changed. */
  raiseTo(tier: number, cause: string, worldId: string | null = null): boolean {
    const t = Math.max(0, Math.min(GLOBAL_TIERS.length - 1, Math.floor(tier)));
    if (t <= this.tierValue) return false;
    const c: TierChange = { tier: t, previous: this.tierValue, cause, worldId };
    this.tierValue = t;
    this.history.push(c);
    for (const l of [...this.listeners]) l(c);
    return true;
  }

  /** TEST/DEBUG ONLY (test hooks): set any tier, including lowering it. */
  debugSetTier(tier: number): void {
    const t = Math.max(0, Math.min(GLOBAL_TIERS.length - 1, Math.floor(tier)));
    if (t === this.tierValue) return;
    const c: TierChange = { tier: t, previous: this.tierValue, cause: 'debug', worldId: null };
    this.tierValue = t;
    this.history.push(c);
    for (const l of [...this.listeners]) l(c);
  }
}

/** Player-facing explanation of a tier (HUD banner, §8.4 "Hostility UI explains cause"). */
export const TIER_EXPLANATION: readonly string[] = [
  'The network is dormant. Wildlife is sparse.',
  'Heart harvested — the network is AWARE. Leapers now hunt; veins brighten across the belt.',
  'Second heart taken — the network turns DEFENSIVE. Bulwarks join coordinated packs.',
  'Third heart taken — CRITICAL. The bridges pulse, elites stalk the belt. Get to extraction.',
];
