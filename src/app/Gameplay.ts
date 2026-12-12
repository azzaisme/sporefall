/**
 * Gameplay — the run's combat/mining/economy systems wired together for the ACTIVE planet
 * (spec §14.4 steps 3, 5 and 6). Owned by RunSession; pure simulation (no PlayCanvas), so the whole
 * mine → reward → currency loop is also exercised headless in tests.
 *
 * Run-wide parts (ledger, weapons, world states, counters, health-pack rule, kill bookkeeping)
 * live for the whole run; per-planet parts (hit registry, damage, hitscan, mining beam, pickups,
 * deposits, enemies, spawn anchors, ambient spawner) are bound to ONE planet at a time
 * (`bindPlanet`). Travel (chunk 07): `departPlanet()` credits magnetised orbs, snapshots the
 * remaining pickups, the live wildlife and the spawner beat into the planet's `PlanetRunState` and
 * clears them (no off-world simulation, no shots through space); `arrivePlanet()` rebuilds the
 * per-planet systems for the destination from its state (depleted deposits stay depleted, killed
 * wildlife stays dead, pickups reappear) with a 2 s re-entry spawn grace (§8.2).
 *
 * Per fixed tick (after the player controller moved):
 *   3. aim query; weapon switch/reload/fire (hitscan → damage requests); mining beam (10 Hz ticks)
 *   5. DamageSystem.resolve() — every request applied exactly once (deposit stages / depletion)
 *   6. pickups (burst, settle, magnet, credit once), deposit timers
 * Everything presentation needs (shots, impacts, beam, stages, shatter, rewards, hit markers) is
 * appended to `feedback`, consumed once by VFX/audio/HUD at render time.
 */
import type { InputSnapshot } from './InputState';
import { ECONOMY, MINING } from '../config/player';
import { WEAPON_ORDER, WEAPON_STATE, type WeaponId } from '../config/weapons';
import { DamageSystem, HitTargetRegistry, type DamageEvent } from '../combat/DamageSystem';
import { createShotHit, Hitscan, type ShotHit } from '../combat/Hitscan';
import { WeaponFire, type ShotRecord } from '../combat/WeaponFire';
import { CurrencyLedger } from '../economy/CurrencyLedger';
import { DepositSystem, type DepositDepletion, type DepositStage } from '../economy/DepositSystem';
import { PickupSystem, type PickupKind } from '../economy/PickupSystem';
import { deriveSeed, Rng } from '../math/seededRandom';
import { v3, type V3 } from '../math/vec3';
import { MiningController } from '../player/MiningController';
import type { PlayerController } from '../player/PlayerController';
import type { PlayerVitals } from '../player/PlayerVitals';
import { emptyWeaponInput, WeaponController, type WeaponEvent, type WeaponInput } from '../player/WeaponController';
import { UpgradeService } from '../player/UpgradeService';
import type { ChainCandidate } from '../combat/WeaponFire';
import { isActive } from '../combat/Enemy';

import type { PlanetData } from '../world/Planet';
import { RunWorldStates } from '../world/WorldRunState';
import type { DepositTier } from '../art/ProceduralModels';
import { combinedEnemyScales, DIFFICULTIES, type DifficultyTuning } from '../config/difficulty';
import { ENEMIES, ENVIRONMENT, type EnemyId } from '../config/enemies';
import { GLOBAL_TIERS } from '../config/hostility';
import { PLAYER } from '../config/player';
import { AI } from '../config/enemies';
import type { Enemy, EnemyState } from '../combat/Enemy';
import { EnemySystem, type EnemyEvent, type PlayerHitKind } from '../combat/EnemySystem';
import { SpawnDirector, type DirectorStage } from '../combat/SpawnDirector';
import { EnvironmentSystem, type EnvironmentEvent } from '../combat/EnvironmentSystem';
import { HazardSystem, type HazardEvent } from '../combat/HazardSystem';
import { alarmBand, alarmLabel, GlobalHostility, initialAlarm, LocalAlarm, offworldAlarm, type AlarmBand, type TierChange } from '../combat/Hostility';
import { ALARM } from '../config/hostility';
import type { WorldRoleId } from '../config/world';
import type { ProjectileEvent } from '../combat/ProjectileSystem';
import { SpawnAnchors } from '../combat/SpawnAnchors';
import { HealthPackRule, killOrbCount } from '../economy/KillRewards';

/** Presentation feedback produced by the simulation (consumed once per render). */
export type FeedbackEvent =
  | { readonly type: 'shot'; readonly record: ShotRecord }
  | { readonly type: 'dryFire' }
  | { readonly type: 'reloadStart'; readonly duration: number; readonly weapon: WeaponId }
  | { readonly type: 'reloadComplete' }
  | { readonly type: 'reloadCancelled' }
  | { readonly type: 'swapStart'; readonly to: WeaponId; readonly duration: number }
  | { readonly type: 'beamStart' }
  | { readonly type: 'beamStop' }
  | { readonly type: 'miningTick'; readonly point: V3; readonly normal: V3; readonly layer: number; readonly targetId: string | null }
  | { readonly type: 'depositHit'; readonly id: string; readonly point: V3; readonly sourceKind: string }
  | { readonly type: 'depositStage'; readonly id: string; readonly stage: DepositStage }
  | { readonly type: 'depositShatter'; readonly info: DepositDepletion }
  | { readonly type: 'hitMarker'; readonly crit: boolean; readonly kill: boolean; readonly targetKind: string }
  | { readonly type: 'pickupMagnet'; readonly kind: PickupKind }
  | { readonly type: 'pickupCollected'; readonly kind: PickupKind; readonly amount: number; readonly group: string; readonly position: V3 }
  | { readonly type: 'enemy'; readonly ev: EnemyEvent }
  | { readonly type: 'projectile'; readonly ev: ProjectileEvent }
  | { readonly type: 'playerDamaged'; readonly amount: number; readonly shieldDamage: number; readonly healthDamage: number; readonly from: V3; readonly kind: PlayerHitKind; readonly species: EnemyId | null; readonly shieldBroken: boolean; readonly killed: boolean }
  | { readonly type: 'environment'; readonly ev: EnvironmentEvent }
  | { readonly type: 'hazard'; readonly ev: HazardEvent }
  | { readonly type: 'alarmBand'; readonly worldId: string; readonly band: AlarmBand; readonly previous: AlarmBand; readonly value: number }
  | { readonly type: 'alarmChange'; readonly worldId: string; readonly reason: string; readonly delta: number; readonly value: number }
  | { readonly type: 'globalTier'; readonly change: TierChange }
  | { readonly type: 'shieldRegen' }
  | { readonly type: 'killReward'; readonly id: string; readonly species: EnemyId; readonly amount: number; readonly position: V3; readonly healthPack: boolean };

/** What the crosshair is over (≤ weapon range), for HUD target bar, reticle and hints. */
export interface AimInfo {
  hit: boolean;
  distance: number;
  targetId: string | null;
  targetKind: string | null;
  depositTier: DepositTier | null;
  enemySpecies: EnemyId | null;
  hp: number;
  maxHp: number;
  inMiningRange: boolean;
  /** Targeted creature's weakspot is exposed (Bulwark seam / Nodekeeper core). */
  exposed: boolean;
}

export interface GameplayState {
  weapon: { id: WeaponId; displayed: WeaponId; name: string; ammo: number; magazine: number; reloading: boolean; reloadProgress: number | null; swapping: boolean; spreadDeg: number; shotsFired: number; owned: WeaponId[]; ammoByWeapon: Partial<Record<WeaponId, number>>; damage: number; fireRate: number; reloadSeconds: number };
  accuracy: { eligibleShots: number; enemyHitShots: number; ratio: number | null; byWeapon: Partial<Record<WeaponId, { shots: number; hits: number }>> };
  upgrades: { purchases: number; spent: number; rejected: number; ranks: Record<string, number> };
  mining: { active: boolean; targetId: string | null; beamHit: boolean; beamDistance: number; ticks: number };
  currency: number;
  earned: number;
  pickups: { active: number; pending: number; credited: number; positions: [number, number, number][] };
  deposits: { id: string; tier: DepositTier; hp: number; maxHp: number; stage: number; depleted: boolean; centre: [number, number, number] }[];
  depletions: number;
  damage: { applied: number; ignored: number; kills: number };
  aim: AimInfo;
  enemies: EnemySummary[];
  combat: { alive: number; spawned: number; killed: number; killRewards: number; healthPacks: number; projectiles: number; projectilesFired: number; windups: number; maxWindups: number; spawner: DirectorStage; alarm: number; playerHits: number; damageTaken: number };
  hostility: HostilitySummary;
}

export interface HostilitySummary {
  worldId: string;
  alarm: number;
  band: AlarmBand;
  bandLabel: string;
  tier: number;
  tierLabel: string;
  alarms: Record<string, number>;
  director: { stage: DirectorStage; budget: number; cap: number; reserved: number; frozen: boolean; veinReduction: number; mercyDelay: number; pending: number; elites: number };
  pods: { id: string; destroyed: boolean; detonated: boolean; centre: [number, number, number] }[];
  veins: { id: string; destroyed: boolean; hp: number; centre: [number, number, number] }[];
  hazards: { active: number; spawned: number; refused: number; ticks: number };
  waves: number;
  env: EnvironmentSystem['stats'];
  balance: BalanceCounters;
}

/** Debug-only run-local balance counters (§16.4; never sent anywhere). */
export interface BalanceCounters {
  activeEnemies: number;
  spawnsBySpecies: Partial<Record<EnemyId, number>>;
  damageTakenPerMinute: number;
  secondsSinceLastSpawn: number | null;
  totalSpawns: number;
}

export interface EnemySummary {
  id: string;
  species: EnemyId;
  state: EnemyState;
  hp: number;
  maxHp: number;
  aggro: boolean;
  intro: boolean;
  los: boolean;
  distance: number;
  foot: [number, number, number];
  centre: [number, number, number];
}

/** Run-level counters used by hints (reset per run). */
export interface HintCounters {
  depositsDepleted: number;
  shotsFired: number;
  manualReloads: number;
  beamSeconds: number;
  /** Shots that hit an enemy (first-contact LMB hint). */
  enemyHits: number;
}

const AIM_RANGE = 45;

export class Gameplay {
  // ---- per-planet (rebound by bindPlanet) ----
  planet!: PlanetData;
  registry!: HitTargetRegistry;
  damage!: DamageSystem;
  hitscan!: Hitscan;
  weaponFire!: WeaponFire;
  mining!: MiningController;
  pickups!: PickupSystem;
  deposits!: DepositSystem;
  enemies!: EnemySystem;
  anchors!: SpawnAnchors;
  director!: SpawnDirector;
  environment!: EnvironmentSystem;
  hazards!: HazardSystem;
  alarm!: LocalAlarm;
  /** Run-wide global hostility (tier 0–3, monotonic). */
  readonly hostility = new GlobalHostility();
  /** A heart / extraction encounter is running on the active world (chunk 10): no alarm decay. */
  encounterActive = false;
  private firedThisTick = false;
  private lastBand: AlarmBand = 0;
  /** Run time (s) used for balance counters. */
  private runTime = 0;
  private readonly damageLog: { t: number; amount: number }[] = [];
  private readonly spawnsBySpecies: Partial<Record<EnemyId, number>> = {};
  private lastSpawnRunTime = -1;
  // ---- run-wide ----
  readonly weapons: WeaponController;
  readonly ledger = new CurrencyLedger();
  readonly worldStates = new RunWorldStates();
  readonly feedback: FeedbackEvent[] = [];
  readonly counters: HintCounters = { depositsDepleted: 0, shotsFired: 0, manualReloads: 0, beamSeconds: 0, enemyHits: 0 };
  readonly healthRule = new HealthPackRule();
  /** True between `departPlanet` and `arrivePlanet` (in flight: no world simulation). */
  detached = false;
  /** Seconds left of the re-entry spawn grace (§8.2: ≥ 2 s before new spawns on arrival). */
  spawnGrace = 0;
  /** Planets bound so far this run (enemy id prefixes stay unique across visits). */
  private bindings = 0;
  /** Counters of previously bound planets (run totals = past + current). */
  private past = { spawned: 0, killed: 0, depletions: 0, projectilesFired: 0, maxWindups: 0 };
  private readonly runSeed: number;
  readonly difficulty: DifficultyTuning;
  /** Global hostility tier (0–3). Only new spawns use it (§8.4). Setting it is test/debug only. */
  get globalTier(): number {
    return this.hostility.tier;
  }

  set globalTier(t: number) {
    this.hostility.debugSetTier(t);
  }
  /** Spawning switch (tests / scripted scenarios). */
  ambientSpawning = true;
  /** QA only: hold wildlife still (framed screenshots). */
  enemiesFrozen = false;
  private readonly rewarded = new Set<string>();
  killRewards = 0;
  healthPacksDropped = 0;
  playerHits = 0;
  private sinceShot = Infinity;
  private wasRegenerating = false;
  /** Upgrade ranks read live by mining / pickups / deposits (written by `upgrades.apply()`). */
  magnetRank = 0;
  refineryRank = 0;
  extractionCoilRank = 0;
  /** Terminal purchases (spec §10.1). */
  readonly upgrades: UpgradeService;
  /**
   * Accuracy (§10.3): every hitscan shot is eligible (all three weapons are hitscan); a shot
   * counts as a hit if at least one pellet / the arc struck an enemy.
   */
  readonly accuracy = { eligibleShots: 0, enemyHitShots: 0, byWeapon: {} as Partial<Record<WeaponId, { shots: number; hits: number }>> };
  private readonly chainCandidates: ChainCandidate[] = [];
  readonly aim: AimInfo = { hit: false, distance: 0, targetId: null, targetKind: null, depositTier: null, enemySpecies: null, hp: 0, maxHp: 0, inMiningRange: false, exposed: false };
  private readonly aimHit: ShotHit = createShotHit();
  private readonly viewDir = v3();
  private readonly weaponInput: WeaponInput = emptyWeaponInput();
  private readonly weaponEvents: WeaponEvent[] = [];
  private readonly depletionListeners = new Set<(d: DepositDepletion) => void>();
  private readonly boundListeners = new Set<(planet: PlanetData) => void>();
  private readonly departListeners = new Set<(planet: PlanetData) => void>();
  /**
   * Kill-reward gate (chunk 10): returns false for creatures whose currency was already paid in an
   * earlier attempt (scripted encounter slots pay once across aborted attempts). Health packs and
   * kill bookkeeping are unaffected.
   */
  killRewardFilter: ((e: Enemy) => boolean) | null = null;
  /** Run-wide results stats (§10.3): kills by species, damage the player dealt to wildlife. */
  readonly killsBySpecies: Partial<Record<EnemyId, number>> = {};
  damageDealt = 0;

  constructor(
    planet: PlanetData,
    private readonly player: PlayerController,
    private readonly vitals: PlayerVitals,
    runSeed: number,
    difficulty: DifficultyTuning = DIFFICULTIES.normal,
  ) {
    this.difficulty = difficulty;
    this.runSeed = runSeed;
    this.weapons = new WeaponController((stats, shotIndex, spreadDeg) => {
      const rec = this.weaponFire.fire(stats, shotIndex, spreadDeg, this.player.eye, this.viewDir);
      this.player.notifyShotFired();
      this.counters.shotsFired++;
      this.sinceShot = 0;
      this.firedThisTick = true;
      if (rec.hitEnemy) this.counters.enemyHits++;
      const acc = this.accuracy;
      acc.eligibleShots++;
      if (rec.hitEnemy) acc.enemyHitShots++;
      const bw = (acc.byWeapon[stats.id] ??= { shots: 0, hits: 0 });
      bw.shots++;
      if (rec.hitEnemy) bw.hits++;
      this.feedback.push({ type: 'shot', record: rec });
    });
    this.upgrades = new UpgradeService({
      ledger: this.ledger,
      weapons: this.weapons,
      vitals,
      movement: player,
      economy: this,
      baseMaxHealth: vitals.maxHealth,
      baseMaxShield: vitals.maxShield,
    });
    this.hostility.onChange((change) => this.feedback.push({ type: 'globalTier', change }));
    this.bindPlanet(planet);
  }

  /**
   * Build the per-planet systems for `planet` from its persistent run state (first visit or
   * revisit). The previous planet must have been departed (`departPlanet`) first.
   */
  bindPlanet(planet: PlanetData): void {
    const runSeed = this.runSeed;
    const difficulty = this.difficulty;
    const id = planet.spec.id;
    const visit = ++this.bindings;
    this.planet = planet;
    this.registry = new HitTargetRegistry(planet.collision);
    this.damage = new DamageSystem(this.registry);
    this.hitscan = new Hitscan(planet.collision, this.registry);
    this.weaponFire = new WeaponFire(this.hitscan, this.damage, deriveSeed(runSeed, 'weapon-spread'), () => this.livingEnemies());
    this.mining = new MiningController(this.hitscan, this.damage);
    this.mining.modifiers = () => ({ dps: 1 + 0.35 * this.extractionCoilRank });
    this.pickups = new PickupSystem(planet.collision, this.ledger, new Rng(deriveSeed(runSeed, `pickups-${id}-${visit}`)), {
      magnetRadius: () => ECONOMY.pickupMagnetRadius + ECONOMY.magnetPerRank * this.magnetRank,
      needsHealth: () => !this.vitals.dead && this.vitals.health < this.vitals.maxHealth - 1e-6,
      heal: (n) => this.vitals.heal(n),
    });
    const state = this.worldStates.get(id, initialAlarm(planet.spec.role));
    state.visited = true;
    this.deposits = new DepositSystem(planet, this.registry, state, this.pickups, new Rng(deriveSeed(runSeed, `deposits-${id}-${visit}`)));
    this.deposits.refineryRank = () => this.refineryRank;
    this.alarm = new LocalAlarm(() => state.alarm, (v) => (state.alarm = v));
    this.alarm.restore(state.alarmTimers);
    this.lastBand = alarmBand(state.alarm);
    this.deposits.onDepleted((d) => {
      this.counters.depositsDepleted++;
      this.alarm.add(d.alarmGain, 'depletion');
      for (const l of [...this.depletionListeners]) l(d);
    });
    this.damage.onDamage((ev) => this.onDamage(ev));

    // Wildlife (§8): enemies, projectiles, spawn anchors and the basic ambient spawner.
    this.enemies = new EnemySystem(planet, this.registry, {
      seed: deriveSeed(runSeed, `enemies-${id}`),
      idPrefix: `${id}${visit}-`,
      maxMeleeWindups: difficulty.id === 'easy' ? 2 : 3,
      scales: () => {
        const tier = GLOBAL_TIERS[Math.max(0, Math.min(GLOBAL_TIERS.length - 1, this.globalTier))]!;
        const sc = combinedEnemyScales(difficulty, tier);
        return { hp: sc.hp, damage: sc.damage, speed: 1 };
      },
    });
    this.enemies.onPlayerHit = (amount, src, from, kind) => this.applyPlayerDamage(amount, src.species, from, kind);
    this.enemies.onDeath((e) => {
      // Kill reward exactly once (death fires once; the set guards any future double path).
      if (this.rewarded.has(e.id)) return;
      this.rewarded.add(e.id);
      this.killsBySpecies[e.species] = (this.killsBySpecies[e.species] ?? 0) + 1;
      const paid = this.killRewardFilter ? this.killRewardFilter(e) : true;
      const reward = paid ? e.tuning.reward : 0;
      const pos = this.enemies.centre(e, v3());
      if (reward > 0) {
        this.pickups.spawnReward(pos, e.up, reward, killOrbCount(reward, e.tuning.elite), `kill-${e.id}`);
        this.killRewards++;
      }
      const pack = this.healthRule.onKill(e.id, e.tuning.elite, this.vitals.health);
      if (pack) {
        this.pickups.spawnHealth(pos, e.up);
        this.healthPacksDropped++;
      }
      this.feedback.push({ type: 'killReward', id: e.id, species: e.species, amount: reward, position: pos, healthPack: pack });
    });
    this.anchors = new SpawnAnchors(planet);
    const role = (this.worldStates.role(id) ?? planet.spec.role) as WorldRoleId;
    this.director = new SpawnDirector(this.enemies, this.anchors, new Rng(deriveSeed(runSeed, `director-${id}-${visit}`)), {
      role, spawnRate: difficulty.spawnRate, populationScale: difficulty.populationScale,
    });
    if (state.director) this.director.setState(state.director);
    this.enemies.summonLimit = () => this.director.ambientRoom(state.alarm, this.hostility.tier) + this.director.reservedSlots;
    this.hazards = new HazardSystem();
    this.environment = new EnvironmentSystem(planet, this.registry, this.damage, state, {
      enemies: () => this.enemies.enemies,
      enemyCentre: (e, out) => this.enemies.centre(e, out),
      player: () => this.enemies.player,
      damagePlayer: (amount, from) => this.applyPlayerDamage(amount, null, from, 'explosion', 'Spore pod'),
      onVeinSevered: (v) => {
        this.alarm.add(-ALARM.veinDestroyedReduction, 'vein');
        this.director.addVeinReduction();
        this.pickups.spawnReward(v.centre, v.up, ENVIRONMENT.veinNode.reward, 3, `vein-${id}-${v.id}`);
      },
    });
    this.resetAim();
    for (const l of [...this.boundListeners]) l(planet);
  }

  /** The active planet is about to be deactivated (unregister per-planet targets / shapes). */
  onDepart(listener: (planet: PlanetData) => void): () => void {
    this.departListeners.add(listener);
    return () => this.departListeners.delete(listener);
  }

  /** Per-planet systems were (re)built for `planet` (heart tendrils re-register their targets). */
  onPlanetBound(listener: (planet: PlanetData) => void): () => void {
    this.boundListeners.add(listener);
    return () => this.boundListeners.delete(listener);
  }

  /**
   * Leaving the active planet (transfer departure, spec §5.3 / §8.2): credit orbs already flying
   * to the player, persist the remaining pickups, the live wildlife (planet-local snapshots) and
   * the spawner beat, then clear them — off-world worlds do not simulate; projectiles expire.
   */
  departPlanet(activeSeconds: number): { credited: number; pickups: number; enemies: number } {
    if (this.detached) return { credited: 0, pickups: 0, enemies: 0 };
    const c = this.planet.spec.center;
    const state = this.worldStates.get(this.planet.spec.id);
    this.mining.stop();
    this.player.mining = false;
    const credited = this.pickups.creditMagnetised();
    state.pickups = this.pickups.snapshot(c);
    this.pickups.clear();
    state.enemies = this.enemies.snapshot(c);
    this.enemies.clear();
    this.environment.dispose();
    for (const l of [...this.departListeners]) l(this.planet);
    this.hazards.clear();
    state.director = this.director.state;
    state.alarmTimers = this.alarm.timers;
    state.lastActiveTime = activeSeconds;
    const st = this.enemies.stats;
    this.past.spawned += st.spawned;
    this.past.killed += st.killed;
    this.past.maxWindups = Math.max(this.past.maxWindups, st.maxWindups);
    this.past.depletions += this.deposits.depletions;
    this.past.projectilesFired += this.enemies.projectiles.fired;
    this.collectFeedback();
    this.detached = true;
    this.resetAim();
    return { credited, pickups: state.pickups.length, enemies: state.enemies.length };
  }

  /**
   * Arriving on `planet` (transfer capture): rebuild its systems from its run state, restore
   * pickups and suspended wildlife in place, resume its spawner beat after a 2 s re-entry grace.
   * Off-world time since departure is passed to the alarm decay hook (chunk 09).
   */
  arrivePlanet(planet: PlanetData, activeSeconds: number): { restoredEnemies: number; restoredPickups: number; revisit: boolean } {
    const id = planet.spec.id;
    const state = this.worldStates.get(id);
    const revisit = state.visited;
    if (revisit) state.alarm = offworldAlarm(state.alarm, Math.max(0, activeSeconds - state.lastActiveTime), this.hostility.tier);
    this.bindPlanet(planet);
    const c = planet.spec.center;
    this.pickups.restore(c, state.pickups);
    state.pickups = [];
    const restoredEnemies = this.enemies.restore(c, state.enemies);
    state.enemies = [];
    this.spawnGrace = AI.reentryGraceSeconds;
    this.detached = false;
    return { restoredEnemies, restoredPickups: this.pickups.activeCount, revisit };
  }

  /** Arc chain candidates: the active planet's living, interactive enemies (not emerging / dying). */
  private livingEnemies(): readonly ChainCandidate[] {
    const out = this.chainCandidates;
    out.length = 0;
    for (const e of this.enemies.enemies) {
      if (!e.target.alive || !isActive(e)) continue;
      out.push({ id: e.id, centre: this.enemies.centre(e, v3()) });
    }
    return out;
  }

  private resetAim(): void {
    const a = this.aim;
    a.hit = false; a.distance = 0; a.targetId = null; a.targetKind = null; a.depositTier = null; a.enemySpecies = null; a.hp = 0; a.maxHp = 0; a.inMiningRange = false; a.exposed = false;
  }

  /** Run totals across every planet bound so far. */
  get totals(): { spawned: number; killed: number; depletions: number; projectilesFired: number; maxWindups: number } {
    const st = this.enemies.stats;
    return {
      spawned: this.past.spawned + st.spawned,
      killed: this.past.killed + st.killed,
      depletions: this.past.depletions + this.deposits.depletions,
      projectilesFired: this.past.projectilesFired + this.enemies.projectiles.fired,
      maxWindups: Math.max(this.past.maxWindups, st.maxWindups),
    };
  }

  /** Hit on the player (enemy attack, pod blast, hazard): shield first, then HP (PlayerVitals). */
  private applyPlayerDamage(amount: number, species: EnemyId | null, from: V3 | { x: number; y: number; z: number }, kind: PlayerHitKind, sourceName?: string): void {
    const v = this.vitals;
    if (v.dead) return;
    const shieldBefore = v.shield;
    const r = v.damage(amount, sourceName ?? (species ? (ENEMIES[species]?.name ?? species) : 'hazard'));
    if (r.ignored) return;
    this.playerHits++;
    this.damageLog.push({ t: this.runTime, amount: r.applied });
    if (this.damageLog.length > 256) this.damageLog.splice(0, this.damageLog.length - 256);
    this.feedback.push({
      type: 'playerDamaged', amount: r.applied, shieldDamage: r.shieldDamage, healthDamage: r.healthDamage,
      from: v3(from.x, from.y, from.z), kind, species, shieldBroken: shieldBefore > 0 && v.shield <= 0, killed: r.killed,
    });
  }

  /** Alarm/stat hook: fired once per depleted deposit. */
  onDepositDepleted(listener: (d: DepositDepletion) => void): () => void {
    this.depletionListeners.add(listener);
    return () => this.depletionListeners.delete(listener);
  }

  /**
   * Fixed tick, after the player controller. `canAct` = alive and on the surface/local air;
   * `inFlight` = transfer/capture (weapons may reload, nothing fires); `targetable` = enemies may
   * hit the player (false during protected transit/capture).
   */
  tick(dt: number, input: InputSnapshot, canAct: boolean, inFlight = false, targetable = canAct): void {
    const p = this.player;
    p.frame.viewDir(this.viewDir);
    if (this.detached) {
      // Between worlds: only run-wide state advances (reload, shield-regen feedback).
      this.weapons.tick(dt, this.readWeaponInput(input), { canAct: false, canReload: inFlight && !this.vitals.dead, moving: true, mining: false });
      this.trackRegen();
      this.collectFeedback();
      return;
    }

    // Aim query (HUD target, reticle, hints).
    this.updateAim();

    // Mining beam first: it owns the hands while active (no firing during extraction).
    const mineHeld = input.down('mine');
    this.mining.tick(dt, mineHeld, canAct, p.eye, this.viewDir);
    p.mining = this.mining.active;
    if (this.mining.active) this.counters.beamSeconds += dt;

    // Weapon.
    const wi = this.readWeaponInput(input);
    const moving = !p.grounded || p.tangentSpeed > WEAPON_STATE.movingSpeedThreshold;
    const wasReloading = this.weapons.reloading;
    const canReload = inFlight && !this.vitals.dead;
    this.weapons.tick(dt, wi, { canAct, canReload, moving, mining: this.mining.active });
    if (!wasReloading && this.weapons.reloading && wi.reloadPressed) this.counters.manualReloads++;
    if (!canAct && !canReload) this.weapons.cancelReload();

    // Step 4: wildlife AI + projectiles (player damage is applied inside, shield first).
    this.sinceShot += dt;
    this.updateEnemyPlayer(targetable);
    if (!this.enemiesFrozen) this.enemies.tick(dt);

    // Step 4b: hazard pools (player damage in discrete ticks, one cooldown per target).
    const ep = this.enemies.player;
    this.hazards.tick(dt, ep, (amount, pool) => this.applyPlayerDamage(amount, null, pool.pos, 'hazard', 'Spore pool'));

    // Step 5: resolve damage (deposit stages / depletion → pickups; enemy deaths → kill rewards),
    // then pod fuses/blasts (capped per tick) and their damage in the same tick.
    this.damage.resolve();
    this.environment.tick(dt);
    this.damage.resolve();

    // Step 6: pickups + deposit timers + local alarm + spawn director.
    this.pickups.tick(dt, p.position, p.up, canAct);
    this.deposits.tick(dt);
    const st = this.worldStates.get(this.planet.spec.id);
    this.alarm.tick(dt, { firing: this.firedThisTick, mining: this.mining.active, encounter: this.encounterActive, tier: this.hostility.tier });
    this.firedThisTick = false;
    this.enemies.sporelingPools = alarmBand(st.alarm) >= 2;
    this.spawnGrace = Math.max(0, this.spawnGrace - dt);
    if (this.ambientSpawning) {
      this.director.tick(dt, {
        alarm: st.alarm,
        tier: this.hostility.tier,
        depleted: st.depletedCount > 0 ? st.depletedCount : this.deposits.depletions,
        playerHp: this.vitals.health,
        healNearby: this.healNearby(p.position),
        canSpawn: canAct && !this.vitals.dead,
        grace: this.spawnGrace > 0,
        playerFoot: p.position,
        playerEye: p.eye,
        viewDir: this.viewDir,
      });
    }
    this.runTime += dt;
    this.trackRegen();
    this.collectFeedback();
  }

  /** A health pickup lies within 20 m (no low-HP mercy delay needed). */
  private healNearby(pos: V3): boolean {
    for (const pk of this.pickups.pool) {
      if (pk.state === 'inactive' || pk.kind !== 'health') continue;
      if (Math.hypot(pk.pos.x - pos.x, pk.pos.y - pos.y, pk.pos.z - pos.z) < 20) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- chunk 10 hooks

  /** Read-only view of the player's vitals (contract systems). */
  get vitalsView(): Readonly<PlayerVitals> {
    return this.vitals;
  }

  /** Boarded the escape shuttle: the player no longer receives damage. */
  setPlayerImmune(on: boolean): void {
    this.vitals.immune = on;
  }

  /** Heal the player (heart harvest +25 HP). Returns the amount healed. */
  healPlayer(amount: number): number {
    return this.vitals.heal(amount);
  }

  /** Heart encounter started on the active world: +8 local alarm, decay paused while active. */
  heartEncounterStarted(): void {
    this.alarm.add(ALARM.heartEncounterGain, 'heart');
    this.encounterActive = true;
  }

  /** Heart arena floor (35) while its encounter is active; `false` clears it. */
  setArenaFloor(active: boolean): void {
    this.alarm.arenaFloor = active ? ALARM.heartArenaFloor : null;
  }

  /** A heart was harvested on `worldId`: global tier +1 (monotonic). Returns true if it rose. */
  heartHarvested(worldId: string): boolean {
    return this.hostility.advanceTier(`heart harvested on ${worldId}`, worldId);
  }

  /** Debug-only run-local counters (§16.4). */
  get balance(): BalanceCounters {
    const cutoff = this.runTime - 60;
    let dmg = 0;
    for (const d of this.damageLog) if (d.t >= cutoff) dmg += d.amount;
    const window = Math.min(60, Math.max(1, this.runTime));
    let total = 0;
    for (const k of Object.keys(this.spawnsBySpecies) as EnemyId[]) total += this.spawnsBySpecies[k] ?? 0;
    return {
      activeEnemies: this.enemies.aliveCount,
      spawnsBySpecies: { ...this.spawnsBySpecies },
      damageTakenPerMinute: (dmg / window) * 60,
      secondsSinceLastSpawn: this.lastSpawnRunTime < 0 ? null : this.runTime - this.lastSpawnRunTime,
      totalSpawns: total,
    };
  }

  private trackRegen(): void {
    const regen = this.vitals.shieldRegenerating;
    if (regen && !this.wasRegenerating && this.vitals.shield < this.vitals.maxShield - 0.5) this.feedback.push({ type: 'shieldRegen' });
    this.wasRegenerating = regen;
  }

  private readWeaponInput(input: InputSnapshot): WeaponInput {
    const wi = this.weaponInput;
    wi.fireHeld = input.down('fire');
    wi.firePressed = input.pressed.has('fire');
    wi.reloadPressed = input.pressed.has('reload');
    wi.select = input.pressed.has('weapon1') ? WEAPON_ORDER[0]! : input.pressed.has('weapon2') ? WEAPON_ORDER[1]! : input.pressed.has('weapon3') ? WEAPON_ORDER[2]! : null;
    wi.cycle = (input.pressed.has('weaponNext') ? 1 : 0) - (input.pressed.has('weaponPrev') ? 1 : 0);
    return wi;
  }

  /** Force-stop continuous actions (pause/death/transfer); presentation stops loops on beamStop. */
  suspend(): void {
    this.mining.stop();
    this.player.mining = false;
    this.collectFeedback();
  }

  get state(): GameplayState {
    const w = this.weapons;
    const tot = this.totals;
    const st = w.stats();
    const acc = this.accuracy;
    const ammoByWeapon: Partial<Record<WeaponId, number>> = {};
    for (const id of w.owned) ammoByWeapon[id] = w.ammo(id);
    const ranks: Record<string, number> = {};
    for (const h of this.upgrades.history) ranks[h.id] = Math.max(ranks[h.id] ?? 0, h.rank);
    return {
      weapon: { id: w.equipped, displayed: w.displayed, name: st.name, ammo: w.ammo(), magazine: st.magazine, reloading: w.reloading, reloadProgress: w.reloadProgress, swapping: w.swapping, spreadDeg: w.spreadDeg, shotsFired: w.shotsFired, owned: w.owned, ammoByWeapon, damage: st.damage, fireRate: st.fireRate, reloadSeconds: st.reloadSeconds },
      accuracy: { eligibleShots: acc.eligibleShots, enemyHitShots: acc.enemyHitShots, ratio: acc.eligibleShots > 0 ? acc.enemyHitShots / acc.eligibleShots : null, byWeapon: cloneByWeapon(acc.byWeapon) },
      upgrades: { purchases: this.upgrades.purchases, spent: this.upgrades.spent, rejected: this.upgrades.rejected, ranks },
      mining: { active: this.mining.active, targetId: this.mining.beam.target?.id ?? null, beamHit: this.mining.beam.hit, beamDistance: this.mining.beam.distance, ticks: this.mining.ticksDelivered },
      currency: this.ledger.balance,
      earned: this.ledger.earned,
      pickups: { active: this.pickups.activeCount, pending: this.pickups.pendingCurrency, credited: this.pickups.creditedTotal, positions: this.pickups.pool.filter((p) => p.state !== 'inactive').slice(0, 16).map((p) => [p.pos.x, p.pos.y, p.pos.z] as [number, number, number]) },
      deposits: this.deposits.deposits.map((d) => ({ id: d.id, tier: d.tier, hp: d.target.hp, maxHp: d.target.maxHp, stage: d.stage, depleted: d.depleted, centre: [d.centre.x, d.centre.y, d.centre.z] })),
      depletions: this.totals.depletions,
      damage: { applied: this.damage.applied, ignored: this.damage.ignored, kills: this.damage.kills },
      aim: { ...this.aim },
      enemies: this.enemies.enemies.map((e) => {
        const c = this.enemies.centre(e, v3());
        return {
          id: e.id, species: e.species, state: e.state, hp: e.target.hp, maxHp: e.target.maxHp, aggro: e.aggro, intro: e.intro, los: e.los,
          distance: e.distance, foot: [e.foot.x, e.foot.y, e.foot.z] as [number, number, number], centre: [c.x, c.y, c.z] as [number, number, number],
        };
      }),
      combat: {
        alive: this.enemies.aliveCount, spawned: tot.spawned, killed: tot.killed,
        killRewards: this.killRewards, healthPacks: this.healthPacksDropped,
        projectiles: this.enemies.projectiles.activeCount, projectilesFired: tot.projectilesFired,
        windups: this.enemies.windupCount, maxWindups: tot.maxWindups, spawner: this.director.stage,
        alarm: this.worldStates.get(this.planet.spec.id).alarm, playerHits: this.playerHits, damageTaken: this.vitals.damageTaken,
      },
      hostility: this.hostilitySummary,
    };
  }

  get hostilitySummary(): HostilitySummary {
    const id = this.planet.spec.id;
    const st = this.worldStates.get(id);
    const d = this.director;
    const alarms: Record<string, number> = {};
    for (const w of this.worldStates.ids) alarms[w] = Math.round(this.worldStates.get(w).alarm * 100) / 100;
    const tier = this.hostility.tier;
    const c3 = (v: V3): [number, number, number] => [v.x, v.y, v.z];
    return {
      worldId: id, alarm: st.alarm, band: alarmBand(st.alarm), bandLabel: alarmLabel(st.alarm), tier, tierLabel: GLOBAL_TIERS[tier]!.label, alarms,
      director: { stage: d.stage, budget: d.budget, cap: d.populationCap(st.alarm, tier), reserved: d.reservedSlots, frozen: d.frozen, veinReduction: d.veinReduction, mercyDelay: d.mercyDelay, pending: d.pendingEncounterSpawns, elites: d.ambientElites() },
      pods: this.environment.pods.map((p) => ({ id: p.id, destroyed: p.destroyed, detonated: p.detonated, centre: c3(p.centre) })),
      veins: this.environment.veins.map((v) => ({ id: v.id, destroyed: v.destroyed, hp: v.target.hp, centre: c3(v.centre) })),
      hazards: { active: this.hazards.pools.length, spawned: this.hazards.stats.spawned, refused: this.hazards.stats.refused, ticks: this.hazards.stats.ticks },
      waves: this.enemies.waves.length,
      env: { ...this.environment.stats },
      balance: this.balance,
    };
  }

  /** Copy the player's body into the AI's view of it. */
  private updateEnemyPlayer(targetable: boolean): void {
    const ep = this.enemies.player;
    const p = this.player;
    ep.foot.x = p.position.x; ep.foot.y = p.position.y; ep.foot.z = p.position.z;
    ep.up.x = p.up.x; ep.up.y = p.up.y; ep.up.z = p.up.z;
    ep.eye.x = p.eye.x; ep.eye.y = p.eye.y; ep.eye.z = p.eye.z;
    const ch = PLAYER.capsuleHeight * 0.6;
    ep.chest.x = p.position.x + p.up.x * ch; ep.chest.y = p.position.y + p.up.y * ch; ep.chest.z = p.position.z + p.up.z * ch;
    ep.vel.x = p.velocity.x; ep.vel.y = p.velocity.y; ep.vel.z = p.velocity.z;
    p.frame.forward(ep.forward);
    p.frame.right(ep.right);
    ep.radius = PLAYER.capsuleRadius;
    ep.height = PLAYER.capsuleHeight;
    ep.alive = !this.vitals.dead && targetable;
    ep.sinceShot = this.sinceShot;
  }

  private updateAim(): void {
    const h = this.hitscan.cast(this.player.eye, this.viewDir, AIM_RANGE, this.aimHit);
    const a = this.aim;
    a.hit = h.hit;
    a.distance = h.distance;
    const t = h.hit ? h.target : null;
    a.targetId = t ? t.id : null;
    a.targetKind = t ? t.kind : null;
    a.hp = t ? t.hp : 0;
    a.maxHp = t ? t.maxHp : 0;
    a.depositTier = t && t.kind === 'deposit' ? (this.deposits.get(t.id)?.tier ?? null) : null;
    const en = t && t.kind === 'enemy' ? this.enemies.get(t.id) : undefined;
    a.enemySpecies = en?.species ?? null;
    a.exposed = !!en && en.exposed > 0;
    a.inMiningRange = h.hit && h.distance <= MINING.range;
  }

  private onDamage(ev: DamageEvent): void {
    if (ev.targetKind === 'enemy' && ev.sourceKind !== 'enemy' && ev.sourceKind !== 'hazard') this.damageDealt += ev.amount;
    // Hit markers for weapon hits only (mining has its own beam feedback).
    if (ev.sourceKind === 'weapon') this.feedback.push({ type: 'hitMarker', crit: ev.crit, kill: ev.killed, targetKind: ev.targetKind });
  }

  private collectFeedback(): void {
    const f = this.feedback;
    for (const e of this.weapons.drainEvents(this.weaponEvents)) {
      switch (e.type) {
        case 'dryFire': f.push({ type: 'dryFire' }); break;
        case 'reloadStart': f.push({ type: 'reloadStart', duration: e.duration, weapon: e.weapon }); break;
        case 'reloadComplete': f.push({ type: 'reloadComplete' }); break;
        case 'reloadCancelled': f.push({ type: 'reloadCancelled' }); break;
        case 'swapStart': f.push({ type: 'swapStart', to: e.to, duration: e.duration }); break;
        default: break; // 'shot' already pushed with its hit record; swapComplete is implicit
      }
    }
    this.weaponEvents.length = 0;
    for (const e of this.mining.drainEvents([])) {
      if (e.type === 'beamStart' || e.type === 'beamStop') f.push({ type: e.type });
      else f.push({ type: 'miningTick', point: e.point, normal: e.normal, layer: e.layer, targetId: e.targetId });
    }
    for (const e of this.deposits.drainEvents([])) {
      if (e.type === 'hit') f.push({ type: 'depositHit', id: e.id, point: e.point, sourceKind: e.sourceKind });
      else if (e.type === 'stage' && e.stage < 3) f.push({ type: 'depositStage', id: e.id, stage: e.stage });
      else if (e.type === 'depleted') f.push({ type: 'depositShatter', info: e.info });
    }
    for (const e of this.enemies.events) {
      f.push({ type: 'enemy', ev: e });
      if (e.type === 'spawn' && !e.relocated) {
        this.spawnsBySpecies[e.species] = (this.spawnsBySpecies[e.species] ?? 0) + 1;
        this.lastSpawnRunTime = this.runTime;
      }
    }
    this.enemies.events.length = 0;
    const pe = this.enemies.projectiles.events;
    for (const e of pe) {
      f.push({ type: 'projectile', ev: e });
      // Spore splashes on the ground leave a short-lived hazard pool (capped, merged).
      if (e.type === 'impact' && e.pool && !e.hitPlayer && !this.detached) {
        const up = this.planet.collision.upAt(e.position, v3());
        const ground = this.planet.collision.surfacePointBelow(e.position, v3());
        if (Math.hypot(ground.x - e.position.x, ground.y - e.position.y, ground.z - e.position.z) < 1.2) this.hazards.add(ground, up, e.species);
      }
    }
    pe.length = 0;
    for (const e of this.environment.events) f.push({ type: 'environment', ev: e });
    this.environment.events.length = 0;
    for (const e of this.hazards.events) f.push({ type: 'hazard', ev: e });
    this.hazards.events.length = 0;
    if (!this.detached) {
      const wid = this.planet.spec.id;
      for (const c of this.alarm.changes) if (c.reason !== 'decay') f.push({ type: 'alarmChange', worldId: wid, reason: c.reason, delta: c.delta, value: this.alarm.value });
      this.alarm.changes.length = 0;
      const band = this.alarm.band;
      if (band !== this.lastBand) {
        f.push({ type: 'alarmBand', worldId: wid, band, previous: this.lastBand, value: this.alarm.value });
        this.lastBand = band;
      }
    }
    for (const e of this.pickups.drainEvents([])) {
      if (e.type === 'magnet') f.push({ type: 'pickupMagnet', kind: e.kind });
      else if (e.type === 'collected') f.push({ type: 'pickupCollected', kind: e.kind, amount: e.amount, group: e.group, position: e.position });
      else if (e.type === 'creditedImmediately') f.push({ type: 'pickupCollected', kind: 'currency', amount: e.amount, group: e.group, position: e.position });
    }
    // Bound the queue if nothing consumes it (e.g. headless): presentation-only data.
    if (f.length > 512) f.splice(0, f.length - 512);
  }
}

function cloneByWeapon(src: Partial<Record<WeaponId, { shots: number; hits: number }>>): Partial<Record<WeaponId, { shots: number; hits: number }>> {
  const out: Partial<Record<WeaponId, { shots: number; hits: number }>> = {};
  for (const k of Object.keys(src) as WeaponId[]) {
    const v = src[k];
    if (v) out[k] = { shots: v.shots, hits: v.hits };
  }
  return out;
}
