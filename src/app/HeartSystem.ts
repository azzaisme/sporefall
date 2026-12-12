/**
 * HeartSystem — the three fungal hearts and their order-based encounters (spec §9.1), pure
 * simulation (no GPU / DOM): the same code runs in the browser and in the headless contract bot.
 *
 * Per heart world (registered as each world finishes generating):
 *  - two shield tendrils (90 HP each, a weak luminous segment is the hit target, no regeneration —
 *    partial damage persists across revisits). Each severed tendril drops 10 M once and permanently
 *    removes its shield contribution; when both are cut the shield collapses (`shieldBreak`). The
 *    heart itself is never a hit target (its cage/core are plain solid shapes: shots stop on it).
 *  - `E — BEGIN EXTRACTION` within 2.8 m of the cage once exposed starts the encounter (no holding
 *    E while fighting): +8 local alarm + arena floor 35 (`heartEncounterStarted`), ambient director
 *    budget frozen, encounter slots reserved, launch pads locked with the reason.
 *  - waves from the ORDINAL table (first / second / third heart harvested — not the named world, so
 *    every heart order works). Each wave: 2 s telegraph → spawns through the director's encounter
 *    queue around the arena (never stalled by budget/cap; adopts an ambient creature at the hard
 *    cap) → cleared when every required creature is dead → next wave 2–3 s later. Easy omits one
 *    basic creature per wave (never below one). A required creature that makes no progress toward
 *    the fight for 8 s burrows out again near the arena (same creature: no duplicate reward).
 *  - `ABORT HARVEST` (E twice at the heart while waves run) cancels the encounter: queued spawns
 *    dropped, waves and channel reset, tendrils stay cut, ambient threat remains. Wave currency
 *    is paid once per scripted SLOT across all attempts (a retry's creatures for an already-paid
 *    slot carry no reward).
 *  - channel: once every required creature is dead, hold E at the heart for 2.2 s; moving out of
 *    range, firing or taking damage interrupts and resets the progress.
 *  - harvest (exactly once per world): +80 M and +25 HP once, `heartHarvested(worldId)` (global
 *    tier + pulse + banner + audio drop), the core's collision is removed, launch re-enabled, a 2 s
 *    director cooldown. A harvested heart is never interactable again.
 */
import { HEART, HEART_WAVES, type WaveSpec } from '../config/hostility';
import { DIRECTOR } from '../config/hostility';
import { ENEMIES, ENVIRONMENT, type EnemyId } from '../config/enemies';
import { waveBasicCount, type DifficultyTuning } from '../config/difficulty';
import type { WorldId } from '../config/world';
import { deriveSeed, Rng } from '../math/seededRandom';
import { v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { Enemy } from '../combat/Enemy';
import type { DamageEvent, HitTarget } from '../combat/DamageSystem';
import type { Interactables } from '../world/Interactables';
import type { PlanetData } from '../world/Planet';
import { HEART_DIMENSIONS, type HeartFrame } from '../world/ContractSites';
import type { HeartRunState, HeartStatus } from '../world/WorldRunState';
import type { Gameplay } from './Gameplay';

export const HEART_LOCK_KEY = 'heart-encounter';
export const HEART_LOCK_REASON = 'HEART ENCOUNTER IN PROGRESS — FINISH OR ABORT THE HARVEST';
const FREEZE_KEY = 'heart-encounter';

export type HeartEvent =
  | { readonly type: 'tendrilHit'; readonly worldId: WorldId; readonly index: number; readonly position: V3 }
  | { readonly type: 'tendrilCut'; readonly worldId: WorldId; readonly index: number; readonly position: V3; readonly up: V3; readonly remaining: number }
  | { readonly type: 'shieldBreak'; readonly worldId: WorldId; readonly position: V3; readonly up: V3 }
  | { readonly type: 'encounterStart'; readonly worldId: WorldId; readonly ordinal: number; readonly waves: number; readonly attempt: number }
  | { readonly type: 'waveTelegraph'; readonly worldId: WorldId; readonly wave: number; readonly total: number; readonly seconds: number }
  | { readonly type: 'waveStart'; readonly worldId: WorldId; readonly wave: number; readonly total: number; readonly count: number }
  | { readonly type: 'waveCleared'; readonly worldId: WorldId; readonly wave: number; readonly total: number }
  | { readonly type: 'channelReady'; readonly worldId: WorldId }
  | { readonly type: 'channelStart'; readonly worldId: WorldId }
  | { readonly type: 'channelInterrupted'; readonly worldId: WorldId; readonly reason: 'moved' | 'fired' | 'damaged' | 'released' }
  | { readonly type: 'harvest'; readonly worldId: WorldId; readonly ordinal: number; readonly position: V3; readonly up: V3 }
  | { readonly type: 'abortArmed'; readonly worldId: WorldId }
  | { readonly type: 'abort'; readonly worldId: WorldId }
  | { readonly type: 'relocate'; readonly worldId: WorldId; readonly enemyId: string; readonly position: V3 }
  | { readonly type: 'healthPack'; readonly worldId: WorldId };

export interface HeartRecord {
  readonly worldId: WorldId;
  readonly name: string;
  readonly planet: PlanetData;
  readonly frame: HeartFrame;
  readonly state: HeartRunState;
  /** Scripted slots already claimed by a spawned creature (any attempt): pay at most once. */
  readonly claimedSlots: Set<string>;
}

interface Member {
  readonly slot: string;
  readonly wave: number;
  /** False when the slot was claimed by an earlier attempt (no currency). */
  readonly paid: boolean;
  /** Seconds without progress toward the fight (stuck watchdog). */
  idle: number;
  bestDist: number;
}

export type EncounterStage = 'telegraph' | 'fighting' | 'interval' | 'channel';

export interface Encounter {
  readonly heart: HeartRecord;
  readonly ordinal: number;
  readonly attempt: number;
  readonly key: string;
  readonly waves: readonly WaveSpec[];
  wave: number;
  stage: EncounterStage;
  timer: number;
  /** Requests for the current wave (planned) and spawned so far. */
  expected: number;
  spawned: number;
  readonly members: Map<string, Member>;
  channel: number;
  healthPackGiven: boolean;
}

/** Per-tick inputs the contract passes in (after damage resolution). */
export interface HeartTickInput {
  readonly worldId: WorldId;
  readonly foot: ReadonlyV3;
  readonly eye: ReadonlyV3;
  readonly view: ReadonlyV3;
  /** Alive and on the surface / local air (not flying). */
  readonly canAct: boolean;
  readonly interactPressed: boolean;
  readonly interactHeld: boolean;
  /** A weapon shot was fired this tick. */
  readonly fired: boolean;
  /** The player took damage this tick. */
  readonly damaged: boolean;
}

export interface HeartHooks {
  lockLaunch(key: string, reason: string): void;
  unlockLaunch(key: string): void;
}

/** The authored wave with the difficulty rule applied (Easy: one basic creature fewer, min one). */
export function applyWaveRule(d: DifficultyTuning, wave: WaveSpec): WaveSpec {
  const out: Partial<Record<EnemyId, number>> = { ...wave };
  const basic: EnemyId | null = (out.skitter ?? 0) > 0 ? 'skitter' : (out.sporeling ?? 0) > 0 ? 'sporeling' : null;
  if (basic) out[basic] = waveBasicCount(d, out[basic] ?? 0);
  return out;
}

export function waveSize(w: WaveSpec): number {
  let n = 0;
  for (const k of Object.keys(w) as EnemyId[]) n += w[k] ?? 0;
  return n;
}

/** Spawn order inside a wave: heavy creatures first (they take longest to arrive). */
const SPAWN_ORDER: readonly EnemyId[] = ['nodekeeper', 'bulwark', 'leaper', 'sporeling', 'skitter'];

export class HeartSystem {
  readonly hearts = new Map<WorldId, HeartRecord>();
  encounter: Encounter | null = null;
  readonly events: HeartEvent[] = [];
  /** Harvest order (world ids). */
  readonly harvestOrder: WorldId[] = [];
  /** Range / facing / abort-confirm state at the active world's heart (HUD prompt). */
  nearHeart: HeartRecord | null = null;
  distance = Infinity;
  abortConfirm = 0;
  /** Diagnostics. */
  readonly stats = { encounters: 0, aborts: 0, harvests: 0, relocations: 0, wavesCleared: 0, unpaidSpawns: 0, channelInterrupts: 0 };
  private readonly targets = new Map<string, { heart: HeartRecord; index: number; target: HitTarget }>();
  private readonly offs: (() => void)[] = [];
  private readonly rng: Rng;
  private readonly paidByEnemy = new Map<string, boolean>();

  constructor(
    private readonly gameplay: Gameplay,
    private readonly interactables: Interactables,
    private readonly difficulty: DifficultyTuning,
    seed: number,
    private readonly hooks: HeartHooks,
  ) {
    this.rng = new Rng(deriveSeed(seed, 'heart-encounters'));
    this.offs.push(gameplay.onPlanetBound((p) => this.bindPlanet(p)));
    this.offs.push(gameplay.onDepart((p) => this.departPlanet(p)));
    // Encounter creatures whose slot was already paid in an earlier attempt drop no currency.
    gameplay.killRewardFilter = (e: Enemy) => this.paidByEnemy.get(e.id) ?? true;
  }

  get harvestedCount(): number {
    let n = 0;
    for (const h of this.hearts.values()) if (h.state.harvested) n++;
    return n;
  }

  /** A heart world finished generating: record its heart and register the interactable. */
  addWorld(planet: PlanetData): void {
    const id = planet.spec.id as WorldId;
    const frame = planet.heart;
    if (!frame || this.hearts.has(id)) return;
    const state = this.gameplay.worldStates.get(id).heart;
    if (!state) return;
    const rec: HeartRecord = { worldId: id, name: planet.spec.name, planet, frame, state, claimedSlots: new Set() };
    this.hearts.set(id, rec);
    this.offs.push(this.interactables.register({
      id: `heart-${id}`, kind: 'heart', worldId: id, position: frame.base, up: frame.up, range: HEART.interactRange + HEART_DIMENSIONS.cageRadius,
      label: 'FUNGAL HEART', enabled: () => !rec.state.harvested,
    }));
    // The active world may already be this heart world (tests start there).
    if (this.gameplay.planet === planet && !this.gameplay.detached) this.bindPlanet(planet);
  }

  /** Status of a world's heart (null when the world has no heart). */
  status(worldId: WorldId): HeartStatus | null {
    return this.hearts.get(worldId)?.state.encounterStatus ?? null;
  }

  // ---------------------------------------------------------------- planet binding (tendril targets)

  private bindPlanet(planet: PlanetData): void {
    const id = planet.spec.id as WorldId;
    // An encounter never survives leaving its world (launch is locked; only scenario warps can).
    if (this.encounter && this.encounter.heart.worldId !== id) this.abort(true);
    const rec = this.hearts.get(id);
    if (!rec) return;
    const reg = this.gameplay.registry;
    for (const t of rec.frame.tendrils) {
      const i = t.index;
      if (i > 1 || rec.state.tendrilsDestroyed[i as 0 | 1]) continue;
      const tid = `${id}-tendril-${i}`;
      if (reg.get(tid)) continue;
      const max = ENVIRONMENT.heartTendril.hp;
      const hp = Math.max(1, Math.min(max, rec.state.tendrilHp[i as 0 | 1]));
      const target: HitTarget = {
        id: tid, kind: 'tendril', hp, maxHp: max, alive: true,
        onDamaged: (ev) => this.onTendrilDamaged(rec, i, ev),
        onKilled: (ev) => this.onTendrilKilled(rec, i, ev),
      };
      reg.register(target);
      reg.addSphereHitbox(tid, t.node, HEART_DIMENSIONS.nodeRadius);
      this.targets.set(tid, { heart: rec, index: i, target });
    }
  }

  private departPlanet(planet: PlanetData): void {
    const id = planet.spec.id as WorldId;
    if (this.encounter && this.encounter.heart.worldId === id) this.abort(true);
    for (const [tid, t] of this.targets) {
      if (t.heart.worldId !== id) continue;
      if (t.target.alive) this.gameplay.registry.unregister(tid);
      this.targets.delete(tid);
    }
  }

  private onTendrilDamaged(rec: HeartRecord, i: number, ev: DamageEvent): void {
    rec.state.tendrilHp[i as 0 | 1] = Math.max(0, ev.hpAfter);
    if (!ev.killed) this.events.push({ type: 'tendrilHit', worldId: rec.worldId, index: i, position: v3(ev.position.x, ev.position.y, ev.position.z) });
  }

  private onTendrilKilled(rec: HeartRecord, i: number, _ev: DamageEvent): void {
    const s = rec.state;
    if (s.tendrilsDestroyed[i as 0 | 1]) return;
    s.tendrilsDestroyed[i as 0 | 1] = true;
    s.tendrilHp[i as 0 | 1] = 0;
    const tid = `${rec.worldId}-tendril-${i}`;
    this.gameplay.registry.unregister(tid);
    this.targets.delete(tid);
    const t = rec.frame.tendrils[i]!;
    // 10 M, exactly once per tendril (the destroyed flag persists).
    this.gameplay.pickups.spawnReward(t.node, t.nodeUp, ENVIRONMENT.heartTendril.reward, 3, `tendril-${rec.worldId}-${i}`);
    const remaining = (s.tendrilsDestroyed[0] ? 0 : 1) + (s.tendrilsDestroyed[1] ? 0 : 1);
    this.events.push({ type: 'tendrilCut', worldId: rec.worldId, index: i, position: v3(t.node.x, t.node.y, t.node.z), up: v3(t.nodeUp.x, t.nodeUp.y, t.nodeUp.z), remaining });
    if (remaining === 0 && s.encounterStatus === 'shielded') {
      s.encounterStatus = 'exposed';
      this.events.push({ type: 'shieldBreak', worldId: rec.worldId, position: v3(rec.frame.core.x, rec.frame.core.y, rec.frame.core.z), up: v3(rec.frame.up.x, rec.frame.up.y, rec.frame.up.z) });
    }
  }

  // ---------------------------------------------------------------- tick

  tick(dt: number, inp: HeartTickInput): void {
    this.abortConfirm = Math.max(0, this.abortConfirm - dt);
    const rec = this.hearts.get(inp.worldId) ?? null;
    this.nearHeart = null;
    this.distance = Infinity;
    if (rec && !this.gameplay.detached) {
      const f = rec.frame;
      const dx = inp.foot.x - f.base.x, dy = inp.foot.y - f.base.y, dz = inp.foot.z - f.base.z;
      const along = dx * f.up.x + dy * f.up.y + dz * f.up.z;
      const axis = Math.hypot(dx - f.up.x * along, dy - f.up.y * along, dz - f.up.z * along);
      this.distance = Math.max(0, axis - HEART_DIMENSIONS.cageRadius);
      if (inp.canAct && this.distance <= HEART.interactRange && !rec.state.harvested) this.nearHeart = rec;
    }
    const enc = this.encounter;
    if (enc) this.tickEncounter(dt, enc, inp);
    else if (this.nearHeart && inp.interactPressed && this.nearHeart.state.encounterStatus === 'exposed') this.begin(this.nearHeart);
  }

  /** Start the encounter at an exposed heart (E). Returns false when not allowed. */
  begin(rec: HeartRecord): boolean {
    if (this.encounter || rec.state.harvested || rec.state.encounterStatus !== 'exposed') return false;
    if (this.gameplay.planet.spec.id !== rec.worldId || this.gameplay.detached) return false;
    const ordinal = Math.min(HEART_WAVES.length - 1, this.harvestedCount);
    const attempt = ++rec.state.attempts;
    const waves = HEART_WAVES[ordinal]!.map((w) => applyWaveRule(this.difficulty, w));
    const key = `heart-${rec.worldId}-a${attempt}`;
    this.encounter = {
      heart: rec, ordinal, attempt, key, waves, wave: 0, stage: 'telegraph', timer: HEART.waveTelegraphSeconds,
      expected: 0, spawned: 0, members: new Map(), channel: 0, healthPackGiven: false,
    };
    rec.state.encounterStatus = 'waves';
    this.stats.encounters++;
    const g = this.gameplay;
    g.setArenaFloor(true);
    g.heartEncounterStarted();
    g.director.freezeAmbient(FREEZE_KEY, true);
    g.director.reserveSlots(key, waveSize(waves[0]!));
    this.hooks.lockLaunch(HEART_LOCK_KEY, HEART_LOCK_REASON);
    this.events.push({ type: 'encounterStart', worldId: rec.worldId, ordinal, waves: waves.length, attempt });
    this.events.push({ type: 'waveTelegraph', worldId: rec.worldId, wave: 0, total: waves.length, seconds: HEART.waveTelegraphSeconds });
    return true;
  }

  /** Living required creatures of the current wave + its not-yet-spawned requests (HUD). */
  get waveRemaining(): number {
    const enc = this.encounter;
    if (!enc || (enc.stage !== 'fighting' && enc.stage !== 'telegraph')) return 0;
    if (enc.stage === 'telegraph') return waveSize(enc.waves[enc.wave]!);
    let n = enc.expected - enc.spawned;
    for (const [id, m] of enc.members) if (m.wave === enc.wave && this.alive(id)) n++;
    return n;
  }

  private alive(id: string): boolean {
    const e = this.gameplay.enemies.get(id);
    return !!e && e.state !== 'death';
  }

  private tickEncounter(dt: number, enc: Encounter, inp: HeartTickInput): void {
    const rec = enc.heart;
    const g = this.gameplay;
    // Abort (E twice at the heart) while waves run; during the channel stage E is the channel.
    if (enc.stage !== 'channel' && this.nearHeart === rec && inp.interactPressed) {
      if (this.abortConfirm > 0) {
        this.abort(false);
        return;
      }
      this.abortConfirm = HEART.abortConfirmSeconds;
      this.events.push({ type: 'abortArmed', worldId: rec.worldId });
    }
    switch (enc.stage) {
      case 'telegraph':
        enc.timer -= dt;
        if (enc.timer <= 0) this.spawnWave(enc);
        break;
      case 'fighting': {
        this.watchMembers(dt, enc, inp);
        if (enc.spawned >= enc.expected && this.waveRemaining === 0) {
          this.stats.wavesCleared++;
          this.events.push({ type: 'waveCleared', worldId: rec.worldId, wave: enc.wave, total: enc.waves.length });
          // Final encounter: a health pack after its second wave if the player is hurt.
          if (enc.ordinal === HEART_WAVES.length - 1 && enc.wave === HEART.finalHealthPackAfterWave && !enc.healthPackGiven && g.state && this.needsHealth()) {
            enc.healthPackGiven = true;
            const up = g.planet.collision.upAt(inp.foot, v3());
            const p = v3(inp.foot.x + up.x * 0.8, inp.foot.y + up.y * 0.8, inp.foot.z + up.z * 0.8);
            g.pickups.spawnHealth(p, up);
            this.events.push({ type: 'healthPack', worldId: rec.worldId });
          }
          if (enc.wave + 1 < enc.waves.length) {
            enc.stage = 'interval';
            enc.timer = this.rng.range(HEART.interWaveSeconds[0], HEART.interWaveSeconds[1]);
            g.director.reserveSlots(enc.key, waveSize(enc.waves[enc.wave + 1]!));
          } else {
            enc.stage = 'channel';
            enc.channel = 0;
            g.director.releaseSlots(enc.key);
            rec.state.encounterStatus = 'channel';
            this.events.push({ type: 'channelReady', worldId: rec.worldId });
          }
        }
        break;
      }
      case 'interval':
        enc.timer -= dt;
        if (enc.timer <= 0) {
          enc.wave++;
          enc.stage = 'telegraph';
          enc.timer = HEART.waveTelegraphSeconds;
          this.events.push({ type: 'waveTelegraph', worldId: rec.worldId, wave: enc.wave, total: enc.waves.length, seconds: HEART.waveTelegraphSeconds });
        }
        break;
      case 'channel': {
        const holding = inp.interactHeld && this.nearHeart === rec && inp.canAct;
        let reason: 'moved' | 'fired' | 'damaged' | 'released' | null = null;
        if (enc.channel > 0) {
          if (inp.damaged) reason = 'damaged';
          else if (inp.fired) reason = 'fired';
          else if (this.nearHeart !== rec || !inp.canAct) reason = 'moved';
          else if (!inp.interactHeld) reason = 'released';
        }
        if (reason) {
          enc.channel = 0;
          this.stats.channelInterrupts++;
          this.events.push({ type: 'channelInterrupted', worldId: rec.worldId, reason });
          break;
        }
        if (holding && !inp.damaged && !inp.fired) {
          if (enc.channel === 0) this.events.push({ type: 'channelStart', worldId: rec.worldId });
          enc.channel += dt;
          if (enc.channel >= HEART.channelSeconds - 1e-9) this.harvest(enc);
        }
        break;
      }
    }
  }

  private needsHealth(): boolean {
    const v = this.gameplay.vitalsView;
    return !v.dead && v.health < v.maxHealth - 1e-6;
  }

  private spawnWave(enc: Encounter): void {
    const rec = enc.heart;
    const g = this.gameplay;
    const wave = enc.waves[enc.wave]!;
    enc.stage = 'fighting';
    enc.expected = waveSize(wave);
    enc.spawned = 0;
    g.director.reserveSlots(enc.key, enc.expected);
    const [lo, hi] = HEART.waveSpawnBand;
    for (const species of SPAWN_ORDER) {
      const n = wave[species] ?? 0;
      for (let j = 0; j < n; j++) {
        const slot = `${rec.worldId}-o${enc.ordinal}-w${enc.wave}-${species}-${j}`;
        const firstClaim = !rec.claimedSlots.has(slot);
        rec.claimedSlots.add(slot);
        const waveIndex = enc.wave;
        g.director.enqueue({
          key: enc.key, species, near: rec.frame.base, minDistance: lo, maxDistance: hi,
          onSpawn: (e, substitute) => {
            if (this.encounter !== enc) return;
            enc.spawned++;
            // Substitutes are adopted ambient creatures: they keep their own (ambient) reward.
            const paid = substitute || firstClaim;
            if (!substitute) this.paidByEnemy.set(e.id, paid);
            if (!paid) this.stats.unpaidSpawns++;
            enc.members.set(e.id, { slot, wave: waveIndex, paid, idle: 0, bestDist: Infinity });
            // Shrink the reservation as slots fill (the creature now counts as alive).
            g.director.reserveSlots(enc.key, Math.max(0, enc.expected - enc.spawned));
          },
        });
      }
    }
    this.events.push({ type: 'waveStart', worldId: rec.worldId, wave: enc.wave, total: enc.waves.length, count: enc.expected });
  }

  /** Keep wave creatures hunting; burrow out again any that make no progress for 8 s. */
  private watchMembers(dt: number, enc: Encounter, inp: HeartTickInput): void {
    const g = this.gameplay;
    for (const [id, m] of enc.members) {
      if (m.wave !== enc.wave) continue;
      const e = g.enemies.get(id);
      if (!e || e.state === 'death' || e.state === 'spawn') continue;
      // Encounter creatures never lose interest (no de-aggro wandering).
      if (!e.aggro || !e.hasLastKnown) {
        e.aggro = true;
        e.lastKnown.x = inp.foot.x; e.lastKnown.y = inp.foot.y; e.lastKnown.z = inp.foot.z;
        e.hasLastKnown = true;
      }
      const d = Math.hypot(e.foot.x - inp.foot.x, e.foot.y - inp.foot.y, e.foot.z - inp.foot.z);
      const engaged = d < 12 || e.state === 'telegraph' || e.state === 'attack' || e.state === 'recover' || (e.los && d < 22);
      if (engaged || d < m.bestDist - 1) {
        m.bestDist = Math.min(m.bestDist, d);
        m.idle = 0;
        continue;
      }
      m.idle += dt;
      if (m.idle >= HEART.stuckRelocateSeconds) {
        m.idle = 0;
        m.bestDist = Infinity;
        this.relocate(enc, e, inp);
      }
    }
  }

  private relocate(enc: Encounter, e: Enemy, inp: HeartTickInput): void {
    const g = this.gameplay;
    const occupied: V3[] = [];
    for (const o of g.enemies.enemies) if (o.state !== 'death' && o !== e) occupied.push(o.foot);
    const choice = g.anchors.find({ player: inp.foot, eye: inp.eye, view: inp.view, occupied, minDistance: 7, maxDistance: 16, avoidView: false }, this.rng)
      ?? g.anchors.find({ player: enc.heart.frame.base, eye: inp.eye, view: inp.view, occupied, minDistance: 4, maxDistance: 20, avoidView: false }, this.rng);
    if (!choice) return;
    if (g.enemies.burrowRelocate(e, choice.position)) {
      this.stats.relocations++;
      this.events.push({ type: 'relocate', worldId: enc.heart.worldId, enemyId: e.id, position: v3(choice.position.x, choice.position.y, choice.position.z) });
    }
  }

  private endEncounter(enc: Encounter): void {
    const g = this.gameplay;
    g.director.cancel(enc.key);
    g.director.releaseSlots(enc.key);
    g.director.freezeAmbient(FREEZE_KEY, false);
    g.setArenaFloor(false);
    g.encounterActive = false;
    this.hooks.unlockLaunch(HEART_LOCK_KEY);
    this.encounter = null;
    this.abortConfirm = 0;
  }

  /** ABORT HARVEST: waves + channel reset, tendrils stay cut, launch re-enabled, ambient threat stays. */
  abort(silent = false): boolean {
    const enc = this.encounter;
    if (!enc) return false;
    this.endEncounter(enc);
    enc.heart.state.encounterStatus = enc.heart.state.harvested ? 'harvested' : 'exposed';
    this.stats.aborts++;
    if (!silent) this.events.push({ type: 'abort', worldId: enc.heart.worldId });
    return true;
  }

  /**
   * Test/QA scenario only: harvest a heart without fighting its encounter (same rules and events
   * as a real harvest: ledger, tier, pulse, husk). Aborts a running encounter first.
   */
  scenarioHarvest(worldId: WorldId): boolean {
    const rec = this.hearts.get(worldId);
    if (!rec || rec.state.harvested) return false;
    if (this.encounter) this.abort(true);
    const ordinal = Math.min(HEART_WAVES.length - 1, this.harvestedCount);
    this.harvest({
      heart: rec, ordinal, attempt: 0, key: `heart-${worldId}-scenario`, waves: [], wave: 0, stage: 'channel', timer: 0,
      expected: 0, spawned: 0, members: new Map(), channel: 0, healthPackGiven: false,
    });
    return true;
  }

  private harvest(enc: Encounter): void {
    const rec = enc.heart;
    const s = rec.state;
    if (s.harvested) return;
    const g = this.gameplay;
    s.harvested = true;
    s.encounterStatus = 'harvested';
    s.ordinal = this.harvestedCount - 1;
    this.endEncounter(enc);
    this.harvestOrder.push(rec.worldId);
    this.stats.harvests++;
    // Rewards exactly once: 80 M straight into the ledger (the fragments drawn to the player are
    // presentation), +25 HP.
    g.ledger.credit(HEART.harvestReward, 'heart');
    g.healPlayer(HEART.harvestHeal);
    // The consumed core no longer blocks movement or shots (the dry husk cage remains).
    const shapes = rec.planet.heartShapes;
    if (shapes && shapes.core >= 0) {
      rec.planet.collision.remove(shapes.core);
      shapes.core = -1;
    }
    // Short director cooldown, no forced cinematic.
    g.spawnGrace = Math.max(g.spawnGrace, DIRECTOR.postHarvestCooldownSeconds);
    const f = rec.frame;
    this.events.push({ type: 'harvest', worldId: rec.worldId, ordinal: s.ordinal, position: v3(f.core.x, f.core.y, f.core.z), up: v3(f.up.x, f.up.y, f.up.z) });
    // Global tier + pulse + banner + audio (chunk 09 hook).
    g.heartHarvested(rec.worldId);
  }

  /** Encounter enemies' species of the current wave (tests / HUD). */
  waveSpecies(): EnemyId[] {
    const enc = this.encounter;
    if (!enc) return [];
    const out: EnemyId[] = [];
    for (const [id, m] of enc.members) {
      if (m.wave !== enc.wave) continue;
      const e = this.gameplay.enemies.get(id);
      if (e) out.push(e.species);
    }
    return out;
  }

  /** Ids of the current wave's living required creatures. */
  waveMembers(): string[] {
    const enc = this.encounter;
    if (!enc) return [];
    const out: string[] = [];
    for (const [id, m] of enc.members) if (m.wave === enc.wave && this.alive(id)) out.push(id);
    return out;
  }

  /** Total currency a slot is worth (tests: authored rewards). */
  static waveReward(w: WaveSpec): number {
    let n = 0;
    for (const k of Object.keys(w) as EnemyId[]) n += (w[k] ?? 0) * ENEMIES[k].reward;
    return n;
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.gameplay.killRewardFilter = null;
    this.hearts.clear();
    this.targets.clear();
    this.encounter = null;
  }
}
