/**
 * DepositSystem — Mycelite deposits of the active planet as damageable hit targets (spec §6.1).
 *  - HP 40 / 72 / 110 (standard / rich / rare); damaged by the mining beam (100 %) or weapons
 *    (25 %) through the DamageSystem only; rewards are identical regardless of damage source.
 *  - Damage stages: 0 intact → 1 fissures (first hit) → 2 deep cracks (≥ 50 % dealt) → 3 shattered.
 *  - Depletion happens exactly once (the DamageSystem's single `killed` event): collision shapes are
 *    removed, the payout is computed NOW from the refinery rank (so upgrades only affect future
 *    deposits), 2–5 orbs summing exactly to it are spawned, and a `depleted` event (alarm hook for
 *    chunk 09) is emitted.
 *  - Every change is written to the planet's `PlanetRunState` so revisits keep depleted deposits.
 */
import { ALARM } from '../config/hostility';
import { MINING } from '../config/player';
import type { DepositTier } from '../art/ProceduralModels';
import type { DamageEvent, HitTarget, HitTargetRegistry } from '../combat/DamageSystem';
import type { DamageSourceKind } from '../config/weapons';
import { addScaled, normalize, sub, v3, type V3 } from '../math/vec3';
import type { Rng } from '../math/seededRandom';
import type { PlanetData } from '../world/Planet';
import type { PlanetRunState } from '../world/WorldRunState';
import { depositPayout, orbCount } from './rewards';
import type { PickupSystem } from './PickupSystem';

export type DepositStage = 0 | 1 | 2 | 3;

export interface DepositRecord {
  readonly id: string;
  readonly tier: DepositTier;
  readonly model: string;
  /** World-space base point and visual centre (mid-height). */
  readonly base: V3;
  readonly centre: V3;
  /** Radial up at the deposit. */
  readonly up: V3;
  readonly height: number;
  readonly radius: number;
  readonly target: HitTarget;
  stage: DepositStage;
  depleted: boolean;
  /** Seconds since the last hit (presentation: shudder/glow). */
  lastHitAge: number;
}

export interface DepositDepletion {
  readonly worldId: string;
  readonly depositId: string;
  readonly tier: DepositTier;
  readonly reward: number;
  readonly orbs: number;
  readonly alarmGain: number;
  readonly position: V3;
  readonly sourceKind: DamageSourceKind;
}

export type DepositEvent =
  | { readonly type: 'hit'; readonly id: string; readonly point: V3; readonly amount: number; readonly sourceKind: DamageSourceKind }
  | { readonly type: 'stage'; readonly id: string; readonly stage: DepositStage }
  | { readonly type: 'depleted'; readonly info: DepositDepletion };

export class DepositSystem {
  readonly deposits: DepositRecord[] = [];
  private readonly byId = new Map<string, DepositRecord>();
  readonly events: DepositEvent[] = [];
  /** Refinery rank provider (High-Yield Refining, chunk 08). */
  refineryRank: () => number = () => 0;
  depletions = 0;
  private readonly depletionListeners = new Set<(d: DepositDepletion) => void>();

  constructor(
    private readonly planet: PlanetData,
    private readonly registry: HitTargetRegistry,
    private readonly state: PlanetRunState,
    private readonly pickups: PickupSystem,
    private readonly rng: Rng,
  ) {
    const c = planet.spec.center;
    for (const prop of planet.layout.props) {
      if (prop.category !== 'deposit' || !prop.tier) continue;
      const def = planet.catalog.get(prop.model);
      const tier = prop.tier;
      const maxHp = MINING.depositHp[tier];
      const saved = state.deposits[prop.id] ?? (state.deposits[prop.id] = { hp: maxHp, depleted: false });
      const base = v3(c.x + prop.position.x, c.y + prop.position.y, c.z + prop.position.z);
      const up = normalize(v3(), prop.dir);
      const height = (def?.height ?? 1) * prop.scale;
      const centre = addScaled(v3(), base, up, height * 0.45);
      const rec: DepositRecord = {
        id: prop.id,
        tier,
        model: prop.model,
        base,
        centre,
        up,
        height,
        radius: prop.footprint,
        stage: saved.depleted ? 3 : saved.hp < maxHp ? (saved.hp <= maxHp * (1 - MINING.crackStage2Fraction) ? 2 : 1) : 0,
        depleted: saved.depleted,
        lastHitAge: 99,
        target: {
          id: prop.id,
          kind: 'deposit',
          hp: saved.depleted ? 0 : Math.min(maxHp, Math.max(0, saved.hp)),
          maxHp,
          alive: !saved.depleted,
          onDamaged: (ev) => this.onDamaged(rec, ev),
          onKilled: (ev) => this.onKilled(rec, ev),
        },
      };
      this.deposits.push(rec);
      this.byId.set(rec.id, rec);
      registry.register(rec.target);
      const handles = planet.propShapes.get(prop.id) ?? [];
      registry.bindShapes(prop.id, handles);
      if (saved.depleted) this.removeShapes(rec);
    }
  }

  get(id: string): DepositRecord | undefined {
    return this.byId.get(id);
  }

  get remaining(): number {
    return this.deposits.filter((d) => !d.depleted).length;
  }

  /** Alarm-increment hook (chunk 09 subscribes; also bridged to the bus by RunSession). */
  onDepleted(listener: (d: DepositDepletion) => void): () => void {
    this.depletionListeners.add(listener);
    return () => this.depletionListeners.delete(listener);
  }

  tick(dt: number): void {
    for (const d of this.deposits) d.lastHitAge += dt;
  }

  drainEvents(out: DepositEvent[]): DepositEvent[] {
    for (const e of this.events) out.push(e);
    this.events.length = 0;
    return out;
  }

  private onDamaged(rec: DepositRecord, ev: DamageEvent): void {
    const saved = this.state.deposits[rec.id];
    if (saved) saved.hp = rec.target.hp;
    rec.lastHitAge = 0;
    this.events.push({ type: 'hit', id: rec.id, point: ev.position, amount: ev.amount, sourceKind: ev.sourceKind });
    if (ev.killed) return; // shatter handled in onKilled
    const dealt = 1 - rec.target.hp / rec.target.maxHp;
    const stage: DepositStage = dealt >= MINING.crackStage2Fraction ? 2 : 1;
    if (stage > rec.stage) {
      rec.stage = stage;
      this.events.push({ type: 'stage', id: rec.id, stage });
    }
  }

  private onKilled(rec: DepositRecord, ev: DamageEvent): void {
    if (rec.depleted) return; // defensive: DamageSystem already guarantees once
    rec.depleted = true;
    rec.stage = 3;
    this.depletions++;
    const saved = this.state.deposits[rec.id];
    if (saved) {
      saved.hp = 0;
      saved.depleted = true;
    }
    this.state.depletedCount++;
    this.removeShapes(rec);
    const reward = depositPayout(rec.tier, this.refineryRank());
    const n = orbCount(rec.tier, this.rng);
    const spawnAt = addScaled(v3(), rec.base, rec.up, Math.min(0.8, rec.height * 0.4));
    this.pickups.spawnReward(spawnAt, rec.up, reward, n, rec.id);
    const info: DepositDepletion = {
      worldId: this.planet.spec.id,
      depositId: rec.id,
      tier: rec.tier,
      reward,
      orbs: n,
      alarmGain: ALARM.depletionGain[rec.tier],
      position: v3(rec.centre.x, rec.centre.y, rec.centre.z),
      sourceKind: ev.sourceKind,
    };
    this.events.push({ type: 'stage', id: rec.id, stage: 3 });
    this.events.push({ type: 'depleted', info });
    for (const l of [...this.depletionListeners]) l(info);
  }

  private removeShapes(rec: DepositRecord): void {
    // Unregister the hit target (disables its bound shapes) and drop the generated shapes so the
    // empty spot no longer blocks movement or rays.
    const handles = this.planet.propShapes.get(rec.id) ?? [];
    this.registry.setHitboxesEnabled(rec.id, false);
    for (const h of handles) this.planet.collision.remove(h);
  }

  /** Direction from a deposit's centre to a point (helper for VFX). */
  static outward(rec: DepositRecord, p: V3, out: V3): V3 {
    return normalize(out, sub(out, p, rec.centre));
  }
}
