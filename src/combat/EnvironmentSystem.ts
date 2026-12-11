/**
 * EnvironmentSystem — destructible spore pods and mycelium vein nodes of the active planet
 * (spec §7.3), built from the generator's `sporePod` / `veinNode` anchors and the planet's
 * persistent run state (`state.pods`, `state.veins`: destroyed ones stay destroyed on revisits).
 *
 * Spore pods (22 HP, bulging orange): when destroyed they rupture (warning ring of the blast
 * radius) and detonate ONCE — 45 explosion damage to enemies within 4 m (linear falloff to 40 % at
 * the edge, line of sight required: cover blocks), 12 to the player within 2 m, and 45 to other pods
 * and vein nodes in range. A pod destroyed by another pod's blast detonates after the 0.12 s chain
 * delay; at most `MAX_DETONATIONS_PER_TICK` blasts are processed per tick (excess waits a tick).
 *
 * Vein nodes (60 HP): severing one reduces the local alarm by 12, cuts the director's budget rate
 * (25 % for 45 s, ≤ 50 %) and drops 12 M — via the `onVeinSevered` hook (Gameplay). Pure simulation.
 */
import { ENVIRONMENT } from '../config/enemies';
import { addScaled, copy, normalize, sub, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { createRayHit, SOLID_MASK } from '../world/CollisionWorld';
import type { PlanetData } from '../world/Planet';
import type { PlanetRunState } from '../world/WorldRunState';
import type { DamageEvent, DamageSystem, HitTarget, HitTargetRegistry } from './DamageSystem';
import type { Enemy } from './Enemy';

export const MAX_DETONATIONS_PER_TICK = 3;
/** Pod bulb centre height and hit radius; vein node bulb. */
export const POD_SHAPE = { height: 0.55, radius: 0.5 } as const;
export const VEIN_SHAPE = { height: 0.42, radius: 0.5 } as const;
/** Damage at the edge of a pod blast as a fraction of the centre damage. */
export const POD_FALLOFF_EDGE = 0.4;

export interface PodRecord {
  readonly id: string;
  readonly base: V3;
  readonly centre: V3;
  readonly up: V3;
  readonly target: HitTarget;
  destroyed: boolean;
  detonated: boolean;
  /** Seconds until detonation once ruptured (-1 = intact). */
  fuse: number;
  /** Seconds since the last hit (presentation wobble). */
  lastHitAge: number;
}

export interface VeinRecord {
  readonly id: string;
  readonly base: V3;
  readonly centre: V3;
  readonly up: V3;
  readonly target: HitTarget;
  destroyed: boolean;
  lastHitAge: number;
}

export type EnvironmentEvent =
  | { readonly type: 'podHit'; readonly id: string; readonly position: V3 }
  | { readonly type: 'podRupture'; readonly id: string; readonly position: V3; readonly up: V3; readonly radius: number; readonly chained: boolean }
  | { readonly type: 'podBlast'; readonly id: string; readonly position: V3; readonly up: V3; readonly enemiesHit: number; readonly playerHit: boolean }
  | { readonly type: 'veinHit'; readonly id: string; readonly position: V3 }
  | { readonly type: 'veinSevered'; readonly id: string; readonly position: V3; readonly up: V3 };

export interface EnvironmentHooks {
  /** Living enemies of the planet (blast targets). */
  enemies(): readonly Enemy[];
  enemyCentre(e: Enemy, out: V3): V3;
  /** The player (foot/up/chest) for the 2 m blast check. */
  player(): { readonly foot: ReadonlyV3; readonly up: ReadonlyV3; readonly chest: ReadonlyV3; readonly alive: boolean };
  damagePlayer(amount: number, from: ReadonlyV3): void;
  onVeinSevered(v: VeinRecord, ev: DamageEvent): void;
}

export class EnvironmentSystem {
  readonly pods: PodRecord[] = [];
  readonly veins: VeinRecord[] = [];
  readonly events: EnvironmentEvent[] = [];
  private readonly byId = new Map<string, PodRecord | VeinRecord>();
  private readonly ray = createRayHit();
  private readonly t0 = v3();
  private readonly t1 = v3();
  readonly stats = { podsDestroyed: 0, detonations: 0, chained: 0, deferred: 0, veinsSevered: 0, maxDetonationsInTick: 0 };

  constructor(
    readonly planet: PlanetData,
    private readonly registry: HitTargetRegistry,
    private readonly damage: DamageSystem,
    private readonly state: PlanetRunState,
    private readonly hooks: EnvironmentHooks,
  ) {
    const c = planet.spec.center;
    for (const a of planet.layout.anchors) {
      if (a.kind !== 'sporePod' && a.kind !== 'veinNode') continue;
      const up = normalize(v3(), a.dir);
      const base = v3(c.x + a.position.x, c.y + a.position.y, c.z + a.position.z);
      if (a.kind === 'sporePod') {
        const saved = state.pods[a.id] ?? (state.pods[a.id] = { destroyed: false });
        const centre = addScaled(v3(), base, up, POD_SHAPE.height);
        const rec: PodRecord = {
          id: a.id, base, centre, up, destroyed: saved.destroyed, detonated: saved.destroyed, fuse: -1, lastHitAge: 99,
          target: {
            id: `${planet.spec.id}-${a.id}`, kind: 'pod', hp: saved.destroyed ? 0 : ENVIRONMENT.sporePod.hp, maxHp: ENVIRONMENT.sporePod.hp, alive: !saved.destroyed,
            onDamaged: (ev) => this.onPodDamaged(rec, ev),
            onKilled: (ev) => this.onPodKilled(rec, ev),
          },
        };
        this.pods.push(rec);
        this.byId.set(rec.target.id, rec);
        if (!saved.destroyed) {
          registry.register(rec.target);
          registry.addSphereHitbox(rec.target.id, centre, POD_SHAPE.radius);
        }
      } else {
        const max = ENVIRONMENT.veinNode.hp;
        const saved = state.veins[a.id] ?? (state.veins[a.id] = { hp: max, destroyed: false });
        const centre = addScaled(v3(), base, up, VEIN_SHAPE.height);
        const rec: VeinRecord = {
          id: a.id, base, centre, up, destroyed: saved.destroyed, lastHitAge: 99,
          target: {
            id: `${planet.spec.id}-${a.id}`, kind: 'vein', hp: saved.destroyed ? 0 : Math.max(1, Math.min(max, saved.hp)), maxHp: max, alive: !saved.destroyed,
            onDamaged: (ev) => this.onVeinDamaged(rec, ev),
            onKilled: (ev) => this.onVeinKilled(rec, ev),
          },
        };
        this.veins.push(rec);
        this.byId.set(rec.target.id, rec);
        if (!saved.destroyed) {
          registry.register(rec.target);
          registry.addSphereHitbox(rec.target.id, centre, VEIN_SHAPE.radius);
        }
      }
    }
  }

  get intactVeins(): number {
    return this.veins.filter((v) => !v.destroyed).length;
  }

  // ---------------------------------------------------------------- damage callbacks

  private onPodDamaged(rec: PodRecord, ev: DamageEvent): void {
    rec.lastHitAge = 0;
    if (!ev.killed) this.events.push({ type: 'podHit', id: rec.id, position: copy(v3(), ev.position) });
  }

  private onPodKilled(rec: PodRecord, ev: DamageEvent): void {
    if (rec.destroyed) return;
    rec.destroyed = true;
    this.state.pods[rec.id] = { destroyed: true };
    this.registry.unregister(rec.target.id);
    this.stats.podsDestroyed++;
    const chained = ev.sourceKind === 'explosion';
    if (chained) this.stats.chained++;
    rec.fuse = chained ? ENVIRONMENT.sporePod.chainDelay : 0;
    this.events.push({ type: 'podRupture', id: rec.id, position: copy(v3(), rec.centre), up: copy(v3(), rec.up), radius: ENVIRONMENT.sporePod.enemyRadius, chained });
  }

  private onVeinDamaged(rec: VeinRecord, ev: DamageEvent): void {
    rec.lastHitAge = 0;
    const s = this.state.veins[rec.id];
    if (s) s.hp = rec.target.hp;
    if (!ev.killed) this.events.push({ type: 'veinHit', id: rec.id, position: copy(v3(), ev.position) });
  }

  private onVeinKilled(rec: VeinRecord, ev: DamageEvent): void {
    if (rec.destroyed) return;
    rec.destroyed = true;
    this.state.veins[rec.id] = { hp: 0, destroyed: true };
    this.registry.unregister(rec.target.id);
    this.stats.veinsSevered++;
    this.events.push({ type: 'veinSevered', id: rec.id, position: copy(v3(), rec.centre), up: copy(v3(), rec.up) });
    this.hooks.onVeinSevered(rec, ev);
  }

  // ---------------------------------------------------------------- tick

  /** Fuses + detonations (capped per tick). Damage requests are resolved by the caller. */
  tick(dt: number): void {
    for (const p of this.pods) p.lastHitAge += dt;
    for (const v of this.veins) v.lastHitAge += dt;
    let done = 0;
    for (const p of this.pods) {
      if (!p.destroyed || p.detonated || p.fuse < 0) continue;
      p.fuse -= dt;
      if (p.fuse > 0) continue;
      if (done >= MAX_DETONATIONS_PER_TICK) {
        this.stats.deferred++;
        continue;
      }
      this.detonate(p);
      done++;
    }
    this.stats.maxDetonationsInTick = Math.max(this.stats.maxDetonationsInTick, done);
  }

  private clearLine(a: ReadonlyV3, b: ReadonlyV3): boolean {
    const d = sub(this.t0, b, a);
    const len = Math.hypot(d.x, d.y, d.z);
    if (len < 1e-3) return true;
    normalize(d, d);
    return !this.planet.collision.raycast(a, d, Math.max(0, len - 0.25), SOLID_MASK, this.ray);
  }

  private detonate(p: PodRecord): void {
    p.detonated = true;
    this.stats.detonations++;
    const cfg = ENVIRONMENT.sporePod;
    const origin = p.centre;
    let enemiesHit = 0;
    for (const e of this.hooks.enemies()) {
      if (!e.target.alive || e.state === 'death') continue;
      const c = this.hooks.enemyCentre(e, this.t1);
      const d = Math.hypot(c.x - origin.x, c.y - origin.y, c.z - origin.z);
      const reach = d - e.ai.radius * 0.5;
      if (reach > cfg.enemyRadius || !this.clearLine(origin, c)) continue;
      const k = 1 - (1 - POD_FALLOFF_EDGE) * Math.max(0, Math.min(1, reach / cfg.enemyRadius));
      const dir = normalize(v3(), sub(v3(), c, origin));
      this.damage.request({ source: `pod-${p.id}`, sourceKind: 'explosion', targetId: e.id, amount: cfg.enemyDamage * k, position: copy(v3(), c), direction: dir, knockback: 4 });
      enemiesHit++;
    }
    // Other pods / vein nodes in range (chains).
    for (const o of [...this.pods, ...this.veins]) {
      if (o === p || o.destroyed || !o.target.alive) continue;
      const d = Math.hypot(o.centre.x - origin.x, o.centre.y - origin.y, o.centre.z - origin.z);
      if (d > cfg.enemyRadius || !this.clearLine(origin, o.centre)) continue;
      this.damage.request({ source: `pod-${p.id}`, sourceKind: 'explosion', targetId: o.target.id, amount: cfg.enemyDamage, position: copy(v3(), o.centre), direction: normalize(v3(), sub(v3(), o.centre, origin)) });
    }
    // Player within 2 m (nearest point of the capsule axis), cover blocks.
    const P = this.hooks.player();
    let playerHit = false;
    if (P.alive) {
      const top = addScaled(v3(), P.foot, P.up, 1.6);
      const d = distToSegment(origin, P.foot, top);
      if (d <= cfg.playerRadius && this.clearLine(origin, P.chest)) {
        playerHit = true;
        this.hooks.damagePlayer(cfg.playerDamage, origin);
      }
    }
    this.events.push({ type: 'podBlast', id: p.id, position: copy(v3(), origin), up: copy(v3(), p.up), enemiesHit, playerHit });
  }

  /** Unregister every live target (planet deactivated). */
  dispose(): void {
    for (const p of this.pods) if (!p.destroyed) this.registry.unregister(p.target.id);
    for (const v of this.veins) if (!v.destroyed) this.registry.unregister(v.target.id);
  }

  get(targetId: string): PodRecord | VeinRecord | undefined {
    return this.byId.get(targetId);
  }
}

function distToSegment(p: ReadonlyV3, a: ReadonlyV3, b: ReadonlyV3): number {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const l2 = abx * abx + aby * aby + abz * abz;
  let t = l2 > 0 ? ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t), p.z - (a.z + abz * t));
}
