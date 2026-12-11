/**
 * PickupSystem — pooled currency orbs and health packs on the active planet (spec §6.2).
 *  - `spawnReward(total, count)`: 2–5 orbs whose denominations sum EXACTLY to the reward, burst
 *    outward along the tangent plane with an upward impulse, fall under radial gravity, settle on
 *    the surface and float (render bob). Cheap analytic motion, never a physics sink.
 *  - Magnet: once older than a short delay and within the magnet radius (4.5 m, upgradeable) of the
 *    player, a pickup flies a curved 0.18–0.4 s path to the player's chest and is credited ONCE on
 *    arrival (then returned to the pool). Health packs only magnetise while health is missing and
 *    restore HP only.
 *  - Cap 120 active: a reward that does not fit is spawned as fewer orbs, merged into the nearest
 *    resting orb, or credited immediately with feedback — earned currency is never discarded.
 *  - `snapshot()/restore()` persist uncollected pickups per planet; `creditMagnetised()` credits
 *    in-flight orbs on transfer (chunk 07).
 */
import { ECONOMY } from '../config/player';
import { addScaled, copy, cross, distance, dot, length, normalize, set, sub, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { Rng } from '../math/seededRandom';
import { CollisionLayer, type CollisionWorld } from '../world/CollisionWorld';
import type { PickupSnapshot } from '../world/WorldRunState';
import type { CurrencyLedger } from './CurrencyLedger';
import { splitReward } from './rewards';

export type PickupKind = 'currency' | 'health';
export type PickupState = 'free' | 'magnet' | 'inactive';

export interface Pickup {
  readonly index: number;
  kind: PickupKind;
  amount: number;
  state: PickupState;
  readonly pos: V3;
  readonly vel: V3;
  readonly prevPos: V3;
  age: number;
  grounded: boolean;
  /** Magnet flight. */
  magnetT: number;
  magnetDuration: number;
  readonly start: V3;
  readonly ctrl: V3;
  /** Reward group (deposit id …) for aggregated feedback. */
  group: string;
  /** Render phase for the float bob/spin. */
  phase: number;
}

export type PickupEvent =
  | { readonly type: 'spawned'; readonly kind: PickupKind; readonly count: number; readonly total: number; readonly group: string }
  | { readonly type: 'magnet'; readonly index: number; readonly kind: PickupKind }
  | { readonly type: 'collected'; readonly kind: PickupKind; readonly amount: number; readonly group: string; readonly position: V3 }
  | { readonly type: 'merged'; readonly amount: number; readonly intoIndex: number }
  | { readonly type: 'creditedImmediately'; readonly amount: number; readonly group: string; readonly position: V3 };

export interface PickupHost {
  /** Current magnet radius in metres (base 4.5 + Magnet Array). */
  magnetRadius(): number;
  /** True while the player may collect health (alive and missing HP). */
  needsHealth(): boolean;
  /** Restore HP; returns the amount healed. */
  heal(amount: number): number;
}

const PICKUP_RADIUS = 0.16;
const PROP_MASK = CollisionLayer.PROP | CollisionLayer.DEPOSIT;

export class PickupSystem {
  readonly pool: Pickup[] = [];
  private readonly freeList: number[] = [];
  readonly events: PickupEvent[] = [];
  /** Lifetime counters (tests / diagnostics). */
  spawnedTotal = 0;
  creditedTotal = 0;
  mergedCount = 0;
  immediateCredits = 0;
  private readonly tmp = v3();
  private readonly tmp2 = v3();
  private readonly up = v3();
  private readonly target = v3();

  constructor(
    private readonly collision: CollisionWorld,
    private readonly ledger: CurrencyLedger,
    private readonly rng: Rng,
    private readonly host: PickupHost,
    readonly capacity = ECONOMY.maxActivePickups,
  ) {
    for (let i = capacity - 1; i >= 0; i--) {
      this.pool[i] = {
        index: i, kind: 'currency', amount: 0, state: 'inactive', pos: v3(), vel: v3(), prevPos: v3(), age: 0, grounded: false,
        magnetT: 0, magnetDuration: 0.3, start: v3(), ctrl: v3(), group: '', phase: 0,
      };
      this.freeList.push(i);
    }
  }

  get activeCount(): number {
    return this.capacity - this.freeList.length;
  }

  /** Currency held by active (uncollected) orbs. */
  get pendingCurrency(): number {
    let s = 0;
    for (const p of this.pool) if (p.state !== 'inactive' && p.kind === 'currency') s += p.amount;
    return s;
  }

  /**
   * Spawn a currency reward at `origin` (world) as `count` orbs summing to `total`. Returns the
   * number of orbs spawned (0 if it was merged or credited immediately because of the cap).
   */
  spawnReward(origin: ReadonlyV3, up: ReadonlyV3, total: number, count: number, group = ''): number {
    const t = Math.floor(total);
    if (!(t > 0)) return 0;
    const free = this.freeList.length;
    let n = Math.max(1, Math.min(Math.floor(count), t));
    if (free === 0) {
      this.absorbOverflow(origin, t, group);
      return 0;
    }
    if (n > free) n = free;
    const parts = splitReward(t, n, this.rng);
    for (const amount of parts) this.spawnOne('currency', amount, origin, up, group);
    this.events.push({ type: 'spawned', kind: 'currency', count: parts.length, total: t, group });
    return parts.length;
  }

  /** Spawn a health pack (restores `heal` HP when collected). Spawned by encounters / enemies. */
  spawnHealth(origin: ReadonlyV3, up: ReadonlyV3, heal: number = ECONOMY.healthPack.heal, group = 'health'): boolean {
    if (this.freeList.length === 0) {
      // Health packs are not currency: if the pool is full, recycle the oldest resting health pack.
      return false;
    }
    this.spawnOne('health', Math.max(1, Math.round(heal)), origin, up, group);
    this.events.push({ type: 'spawned', kind: 'health', count: 1, total: heal, group });
    return true;
  }

  /** Advance pickups; `playerFoot`/`playerUp` locate the magnet target; `canCollect` false = dead/transfer. */
  tick(dt: number, playerFoot: ReadonlyV3, playerUp: ReadonlyV3, canCollect: boolean): void {
    addScaled(this.target, playerFoot, playerUp, ECONOMY.pickupTargetHeight);
    const radius = this.host.magnetRadius();
    for (const p of this.pool) {
      if (p.state === 'inactive') continue;
      copy(p.prevPos, p.pos);
      p.age += dt;
      if (p.state === 'free') {
        this.integrate(p, dt);
        if (canCollect && p.age >= ECONOMY.pickupMinAgeBeforeMagnet && distance(p.pos, this.target) <= radius && (p.kind === 'currency' || this.host.needsHealth())) {
          this.beginMagnet(p, radius);
        }
      } else if (p.state === 'magnet') {
        p.magnetT += dt / p.magnetDuration;
        if (p.magnetT >= 1) {
          copy(p.pos, this.target);
          this.collect(p);
          continue;
        }
        bezier(p.pos, p.start, p.ctrl, this.target, easeIn(p.magnetT));
      }
    }
  }

  /** Transfer hook: credit every orb already flying to the player (remaining ones persist). */
  creditMagnetised(): number {
    let n = 0;
    for (const p of this.pool) {
      if (p.state === 'magnet') {
        this.collect(p);
        n++;
      }
    }
    return n;
  }

  /** Uncollected free pickups as planet-local snapshots (magnetised ones must be credited first). */
  snapshot(center: ReadonlyV3): PickupSnapshot[] {
    const out: PickupSnapshot[] = [];
    for (const p of this.pool) {
      if (p.state !== 'free') continue;
      out.push({ kind: p.kind, amount: p.amount, local: [p.pos.x - center.x, p.pos.y - center.y, p.pos.z - center.z] });
    }
    return out;
  }

  /** Replace all pickups with a saved snapshot (no duplicates: the pool is cleared first). */
  restore(center: ReadonlyV3, list: readonly PickupSnapshot[]): void {
    this.clear();
    for (const s of list) {
      const i = this.freeList.pop();
      if (i === undefined) {
        // More saved than capacity cannot happen (snapshots come from this pool) — credit rather than lose.
        if (s.kind === 'currency') this.ledger.credit(s.amount, 'merge');
        continue;
      }
      const p = this.pool[i]!;
      p.kind = s.kind;
      p.amount = s.amount;
      p.state = 'free';
      set(p.pos, center.x + s.local[0], center.y + s.local[1], center.z + s.local[2]);
      copy(p.prevPos, p.pos);
      set(p.vel, 0, 0, 0);
      p.age = ECONOMY.pickupMinAgeBeforeMagnet;
      p.grounded = true;
      p.group = 'restored';
      p.phase = this.rng.next() * Math.PI * 2;
    }
  }

  /** Return everything to the pool without crediting (planet deactivation after snapshot / restart). */
  clear(): void {
    for (const p of this.pool) if (p.state !== 'inactive') this.release(p);
  }

  drainEvents(out: PickupEvent[]): PickupEvent[] {
    for (const e of this.events) out.push(e);
    this.events.length = 0;
    return out;
  }

  // ---------------------------------------------------------------- internals

  private spawnOne(kind: PickupKind, amount: number, origin: ReadonlyV3, up: ReadonlyV3, group: string): Pickup {
    const i = this.freeList.pop();
    if (i === undefined) throw new Error('pickup pool exhausted');
    const p = this.pool[i]!;
    p.kind = kind;
    p.amount = amount;
    p.state = 'free';
    p.age = 0;
    p.grounded = false;
    p.group = group;
    p.magnetT = 0;
    p.phase = this.rng.next() * Math.PI * 2;
    copy(p.pos, origin);
    copy(p.prevPos, origin);
    // Outward burst: random tangent direction + upward impulse.
    const u = normalize(this.up, up);
    const a = this.rng.next() * Math.PI * 2;
    const t1 = this.tmp;
    const t2 = this.tmp2;
    anyTangent(u, t1);
    cross(t2, u, t1);
    const ts = this.rng.range(ECONOMY.pickupBurstTangent[0], ECONOMY.pickupBurstTangent[1]);
    const us = this.rng.range(ECONOMY.pickupBurstUp[0], ECONOMY.pickupBurstUp[1]);
    set(p.vel, (t1.x * Math.cos(a) + t2.x * Math.sin(a)) * ts + u.x * us, (t1.y * Math.cos(a) + t2.y * Math.sin(a)) * ts + u.y * us, (t1.z * Math.cos(a) + t2.z * Math.sin(a)) * ts + u.z * us);
    if (kind === 'currency') this.spawnedTotal += amount;
    return p;
  }

  private integrate(p: Pickup, dt: number): void {
    const C = this.collision;
    const up = sub(this.up, p.pos, C.center);
    normalize(up, up);
    if (!p.grounded) addScaled(p.vel, p.vel, up, -ECONOMY.pickupGravity * dt);
    addScaled(p.pos, p.pos, p.vel, dt);
    // Keep out of solid props/deposits (cheap sphere resolve).
    C.resolveSphere(p.pos, PICKUP_RADIUS, PROP_MASK);
    const h = C.terrainHeightAbove(p.pos);
    const floatH = ECONOMY.pickupFloatHeight;
    if (h <= floatH) {
      addScaled(p.pos, p.pos, up, floatH - h);
      const vr = dot(p.vel, up);
      if (vr < 0) addScaled(p.vel, p.vel, up, -vr * (vr < -1.5 ? 1.3 : 1)); // small bounce, then rest
      const k = Math.max(0, 1 - ECONOMY.pickupFriction * dt);
      // Friction on the tangential part.
      const vr2 = dot(p.vel, up);
      set(p.vel, (p.vel.x - up.x * vr2) * k + up.x * vr2, (p.vel.y - up.y * vr2) * k + up.y * vr2, (p.vel.z - up.z * vr2) * k + up.z * vr2);
      if (length(p.vel) < 0.12) {
        set(p.vel, 0, 0, 0);
        p.grounded = true;
      }
    } else if (p.grounded && h > floatH + 0.05) {
      p.grounded = false;
    }
  }

  private beginMagnet(p: Pickup, radius: number): void {
    p.state = 'magnet';
    p.magnetT = 0;
    const d = distance(p.pos, this.target);
    const f = Math.min(1, d / Math.max(0.01, radius));
    p.magnetDuration = ECONOMY.pickupMagnetTimeMin + (ECONOMY.pickupMagnetTimeMax - ECONOMY.pickupMagnetTimeMin) * f;
    copy(p.start, p.pos);
    // Curved streak: control point lifted along the local up and pushed sideways.
    const up = normalize(this.up, sub(this.up, p.pos, this.collision.center));
    const dir = normalize(this.tmp, sub(this.tmp, this.target, p.pos));
    const side = cross(this.tmp2, dir, up);
    normalize(side, side);
    const s = (this.rng.next() - 0.5) * 1.2 * (0.4 + f);
    set(p.ctrl, (p.pos.x + this.target.x) / 2, (p.pos.y + this.target.y) / 2, (p.pos.z + this.target.z) / 2);
    addScaled(p.ctrl, p.ctrl, up, 0.5 + 0.6 * f);
    addScaled(p.ctrl, p.ctrl, side, s);
    this.events.push({ type: 'magnet', index: p.index, kind: p.kind });
  }

  private collect(p: Pickup): void {
    if (p.state === 'inactive') return;
    const pos = v3(p.pos.x, p.pos.y, p.pos.z);
    if (p.kind === 'currency') {
      this.ledger.credit(p.amount, 'pickup');
      this.creditedTotal += p.amount;
    } else {
      this.host.heal(p.amount);
    }
    this.events.push({ type: 'collected', kind: p.kind, amount: p.amount, group: p.group, position: pos });
    this.release(p);
  }

  private release(p: Pickup): void {
    p.state = 'inactive';
    p.amount = 0;
    this.freeList.push(p.index);
  }

  /** Pool full: merge into the nearest free currency orb, else credit immediately. */
  private absorbOverflow(origin: ReadonlyV3, amount: number, group: string): void {
    let best: Pickup | null = null;
    let bestD = Infinity;
    for (const p of this.pool) {
      if (p.state !== 'free' || p.kind !== 'currency') continue;
      const d = distance(p.pos, origin);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best && bestD <= ECONOMY.pickupMergeRadius) {
      best.amount += amount;
      this.spawnedTotal += amount;
      this.mergedCount++;
      this.events.push({ type: 'merged', amount, intoIndex: best.index });
      return;
    }
    this.ledger.credit(amount, 'merge');
    this.spawnedTotal += amount;
    this.creditedTotal += amount;
    this.immediateCredits++;
    this.events.push({ type: 'creditedImmediately', amount, group, position: v3(origin.x, origin.y, origin.z) });
  }
}

function anyTangent(n: ReadonlyV3, out: V3): V3 {
  const ref = Math.abs(n.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0);
  cross(out, ref, n);
  return normalize(out, out);
}

function bezier(out: V3, a: ReadonlyV3, c: ReadonlyV3, b: ReadonlyV3, t: number): V3 {
  const u = 1 - t;
  return set(out, u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y, u * u * a.z + 2 * u * t * c.z + t * t * b.z);
}

function easeIn(t: number): number {
  return t * t * (1.6 - 0.6 * t);
}
