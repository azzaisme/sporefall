/**
 * Gameplay — the run's combat/mining/economy systems wired together for the ACTIVE planet
 * (spec §14.4 steps 3, 5 and 6). Owned by RunSession; pure simulation (no PlayCanvas), so the whole
 * mine → reward → currency loop is also exercised headless in tests.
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
import type { PlanetData } from '../world/Planet';
import { RunWorldStates } from '../world/WorldRunState';
import type { DepositTier } from '../art/ProceduralModels';

/** Presentation feedback produced by the simulation (consumed once per render). */
export type FeedbackEvent =
  | { readonly type: 'shot'; readonly record: ShotRecord }
  | { readonly type: 'dryFire' }
  | { readonly type: 'reloadStart'; readonly duration: number }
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
  | { readonly type: 'pickupCollected'; readonly kind: PickupKind; readonly amount: number; readonly group: string; readonly position: V3 };

/** What the crosshair is over (≤ weapon range), for HUD target bar, reticle and hints. */
export interface AimInfo {
  hit: boolean;
  distance: number;
  targetId: string | null;
  targetKind: string | null;
  depositTier: DepositTier | null;
  hp: number;
  maxHp: number;
  inMiningRange: boolean;
}

export interface GameplayState {
  weapon: { id: WeaponId; name: string; ammo: number; magazine: number; reloading: boolean; reloadProgress: number | null; swapping: boolean; spreadDeg: number; shotsFired: number; owned: WeaponId[] };
  mining: { active: boolean; targetId: string | null; beamHit: boolean; beamDistance: number; ticks: number };
  currency: number;
  earned: number;
  pickups: { active: number; pending: number; credited: number };
  deposits: { id: string; tier: DepositTier; hp: number; maxHp: number; stage: number; depleted: boolean; centre: [number, number, number] }[];
  depletions: number;
  damage: { applied: number; ignored: number; kills: number };
  aim: AimInfo;
}

/** Run-level counters used by hints (reset per run). */
export interface HintCounters {
  depositsDepleted: number;
  shotsFired: number;
  manualReloads: number;
  beamSeconds: number;
}

const AIM_RANGE = 45;

export class Gameplay {
  readonly registry: HitTargetRegistry;
  readonly damage: DamageSystem;
  readonly hitscan: Hitscan;
  readonly weaponFire: WeaponFire;
  readonly weapons: WeaponController;
  readonly mining: MiningController;
  readonly ledger = new CurrencyLedger();
  readonly worldStates = new RunWorldStates();
  readonly pickups: PickupSystem;
  readonly deposits: DepositSystem;
  readonly feedback: FeedbackEvent[] = [];
  readonly counters: HintCounters = { depositsDepleted: 0, shotsFired: 0, manualReloads: 0, beamSeconds: 0 };
  /** Upgrade hooks (chunk 08): ranks read live. */
  magnetRank = 0;
  refineryRank = 0;
  extractionCoilRank = 0;
  readonly aim: AimInfo = { hit: false, distance: 0, targetId: null, targetKind: null, depositTier: null, hp: 0, maxHp: 0, inMiningRange: false };
  private readonly aimHit: ShotHit = createShotHit();
  private readonly viewDir = v3();
  private readonly weaponInput: WeaponInput = emptyWeaponInput();
  private readonly weaponEvents: WeaponEvent[] = [];
  private readonly depletionListeners = new Set<(d: DepositDepletion) => void>();

  constructor(
    readonly planet: PlanetData,
    private readonly player: PlayerController,
    private readonly vitals: PlayerVitals,
    runSeed: number,
  ) {
    this.registry = new HitTargetRegistry(planet.collision);
    this.damage = new DamageSystem(this.registry);
    this.hitscan = new Hitscan(planet.collision, this.registry);
    this.weaponFire = new WeaponFire(this.hitscan, this.damage, deriveSeed(runSeed, 'weapon-spread'));
    this.weapons = new WeaponController((stats, shotIndex, spreadDeg) => {
      const rec = this.weaponFire.fire(stats, shotIndex, spreadDeg, this.player.eye, this.viewDir);
      this.player.notifyShotFired();
      this.counters.shotsFired++;
      this.feedback.push({ type: 'shot', record: rec });
    });
    this.mining = new MiningController(this.hitscan, this.damage);
    this.mining.modifiers = () => ({ dps: 1 + 0.35 * this.extractionCoilRank });
    this.pickups = new PickupSystem(planet.collision, this.ledger, new Rng(deriveSeed(runSeed, `pickups-${planet.spec.id}`)), {
      magnetRadius: () => ECONOMY.pickupMagnetRadius + ECONOMY.magnetPerRank * this.magnetRank,
      needsHealth: () => !this.vitals.dead && this.vitals.health < this.vitals.maxHealth - 1e-6,
      heal: (n) => this.vitals.heal(n),
    });
    const state = this.worldStates.get(planet.spec.id);
    state.visited = true;
    this.deposits = new DepositSystem(planet, this.registry, state, this.pickups, new Rng(deriveSeed(runSeed, `deposits-${planet.spec.id}`)));
    this.deposits.refineryRank = () => this.refineryRank;
    this.deposits.onDepleted((d) => {
      this.counters.depositsDepleted++;
      for (const l of [...this.depletionListeners]) l(d);
    });
    this.damage.onDamage((ev) => this.onDamage(ev));
  }

  /** Alarm/stat hook: fired once per depleted deposit. */
  onDepositDepleted(listener: (d: DepositDepletion) => void): () => void {
    this.depletionListeners.add(listener);
    return () => this.depletionListeners.delete(listener);
  }

  /** Fixed tick, after the player controller. `canAct` = alive and on the surface/local air. */
  tick(dt: number, input: InputSnapshot, canAct: boolean): void {
    const p = this.player;
    p.frame.viewDir(this.viewDir);

    // Aim query (HUD target, reticle, hints).
    this.updateAim();

    // Mining beam first: it owns the hands while active (no firing during extraction).
    const mineHeld = input.down('mine');
    this.mining.tick(dt, mineHeld, canAct, p.eye, this.viewDir);
    p.mining = this.mining.active;
    if (this.mining.active) this.counters.beamSeconds += dt;

    // Weapon.
    const wi = this.weaponInput;
    wi.fireHeld = input.down('fire');
    wi.firePressed = input.pressed.has('fire');
    wi.reloadPressed = input.pressed.has('reload');
    wi.select = input.pressed.has('weapon1') ? WEAPON_ORDER[0]! : input.pressed.has('weapon2') ? WEAPON_ORDER[1]! : input.pressed.has('weapon3') ? WEAPON_ORDER[2]! : null;
    wi.cycle = (input.pressed.has('weaponNext') ? 1 : 0) - (input.pressed.has('weaponPrev') ? 1 : 0);
    const moving = !p.grounded || p.tangentSpeed > WEAPON_STATE.movingSpeedThreshold;
    const wasReloading = this.weapons.reloading;
    this.weapons.tick(dt, wi, { canAct, moving, mining: this.mining.active });
    if (!wasReloading && this.weapons.reloading && wi.reloadPressed) this.counters.manualReloads++;
    if (!canAct) this.weapons.cancelReload();

    // Step 5: resolve damage (deposit stages / depletion → pickups spawn inside).
    this.damage.resolve();

    // Step 6: pickups + deposit timers.
    this.pickups.tick(dt, p.position, p.up, canAct);
    this.deposits.tick(dt);
    this.collectFeedback();
  }

  /** Force-stop continuous actions (pause/death/transfer); presentation stops loops on beamStop. */
  suspend(): void {
    this.mining.stop();
    this.player.mining = false;
    this.collectFeedback();
  }

  get state(): GameplayState {
    const w = this.weapons;
    const st = w.stats();
    return {
      weapon: { id: w.equipped, name: st.name, ammo: w.ammo(), magazine: st.magazine, reloading: w.reloading, reloadProgress: w.reloadProgress, swapping: w.swapping, spreadDeg: w.spreadDeg, shotsFired: w.shotsFired, owned: w.owned },
      mining: { active: this.mining.active, targetId: this.mining.beam.target?.id ?? null, beamHit: this.mining.beam.hit, beamDistance: this.mining.beam.distance, ticks: this.mining.ticksDelivered },
      currency: this.ledger.balance,
      earned: this.ledger.earned,
      pickups: { active: this.pickups.activeCount, pending: this.pickups.pendingCurrency, credited: this.pickups.creditedTotal },
      deposits: this.deposits.deposits.map((d) => ({ id: d.id, tier: d.tier, hp: d.target.hp, maxHp: d.target.maxHp, stage: d.stage, depleted: d.depleted, centre: [d.centre.x, d.centre.y, d.centre.z] })),
      depletions: this.deposits.depletions,
      damage: { applied: this.damage.applied, ignored: this.damage.ignored, kills: this.damage.kills },
      aim: { ...this.aim },
    };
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
    a.inMiningRange = h.hit && h.distance <= MINING.range;
  }

  private onDamage(ev: DamageEvent): void {
    // Hit markers for weapon hits only (mining has its own beam feedback).
    if (ev.sourceKind === 'weapon') this.feedback.push({ type: 'hitMarker', crit: ev.crit, kill: ev.killed, targetKind: ev.targetKind });
  }

  private collectFeedback(): void {
    const f = this.feedback;
    for (const e of this.weapons.drainEvents(this.weaponEvents)) {
      switch (e.type) {
        case 'dryFire': f.push({ type: 'dryFire' }); break;
        case 'reloadStart': f.push({ type: 'reloadStart', duration: e.duration }); break;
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
    for (const e of this.pickups.drainEvents([])) {
      if (e.type === 'magnet') f.push({ type: 'pickupMagnet', kind: e.kind });
      else if (e.type === 'collected') f.push({ type: 'pickupCollected', kind: e.kind, amount: e.amount, group: e.group, position: e.position });
      else if (e.type === 'creditedImmediately') f.push({ type: 'pickupCollected', kind: 'currency', amount: e.amount, group: e.group, position: e.position });
    }
    // Bound the queue if nothing consumes it (e.g. headless): presentation-only data.
    if (f.length > 512) f.splice(0, f.length - 512);
  }
}
