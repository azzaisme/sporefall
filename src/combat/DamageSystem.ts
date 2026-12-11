/**
 * DamageSystem + HitTargetRegistry (spec §7.2, §14.4 step 5).
 *
 * Gameplay code never edits target health directly: it queues typed `DamageRequest`s (source,
 * target, amount, weakspot/crit, position, direction, knockback) during the tick; `resolve()`
 * applies each request EXACTLY once, in order, after all systems have acted:
 *  - target-kind multipliers per source kind (`DAMAGE_MATRIX`: mining 20 % vs enemies, weapons
 *    25 % vs deposits, …), weakspot × 1.5 (`crit`), optional per-target armour multiplier;
 *  - clamp to remaining HP; dead / unknown targets ignore late requests (no overkill duplicates);
 *  - death fires exactly once (`killed` on the event + `onKilled` on the target);
 *  - listeners (HUD hit markers, deposit stages, stats, damage numbers) see one event per request.
 *
 * Hitboxes: a target owns one or more CollisionWorld shapes (spheres/capsules for enemies, the
 * generated shapes for deposits). The registry maps shape handle → (target, weakspot) so a
 * hitscan ray that hits a shape resolves to its target in O(1). Chunk 05 registers enemies with
 * `addSphereHitbox` / `addCapsuleHitbox` and moves them with `CollisionWorld.updateSphere/updateCapsule`.
 */
import { DAMAGE_MATRIX, WEAKSPOT_MULTIPLIER, type DamageSourceKind, type HitTargetKind } from '../config/weapons';
import { v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { CollisionLayer, type CollisionWorld, type ShapeHandle } from '../world/CollisionWorld';

export interface HitTarget {
  readonly id: string;
  readonly kind: HitTargetKind;
  hp: number;
  readonly maxHp: number;
  alive: boolean;
  /** Multiplier applied after kind/weakspot multipliers (armour < 1). Default 1. */
  readonly armourMultiplier?: number;
  /**
   * Per-hit armour (e.g. Bulwark front shell by hit direction vs facing); overrides
   * `armourMultiplier` when present. Called once per request.
   */
  armourFor?(req: DamageRequest): number;
  /** Weakspot multiplier where authored (default `WEAKSPOT_MULTIPLIER`). */
  readonly weakspotMultiplier?: number;
  onDamaged?(event: DamageEvent): void;
  onKilled?(event: DamageEvent): void;
}

export interface DamageRequest {
  /** Weapon id, 'miningBeam', enemy id, hazard id… */
  readonly source: string;
  readonly sourceKind: DamageSourceKind;
  readonly targetId: string;
  /** Base amount before target-kind / weakspot / armour multipliers. */
  readonly amount: number;
  readonly weakspot?: boolean;
  readonly position: ReadonlyV3;
  /** Unit direction of travel (for knockback / directional feedback). */
  readonly direction?: ReadonlyV3;
  /** Knockback impulse (m/s) for enemies. */
  readonly knockback?: number;
}

export interface DamageEvent {
  /** Unique, monotonically increasing per DamageSystem. */
  readonly id: number;
  readonly source: string;
  readonly sourceKind: DamageSourceKind;
  readonly targetId: string;
  readonly targetKind: HitTargetKind;
  /** HP actually removed (after multipliers and clamping). */
  readonly amount: number;
  /** Amount after multipliers before clamping to remaining HP. */
  readonly rawAmount: number;
  readonly crit: boolean;
  /** True if armour reduced this hit (deflect cue / grey number). */
  readonly armoured: boolean;
  readonly killed: boolean;
  readonly hpAfter: number;
  readonly maxHp: number;
  readonly position: V3;
  readonly direction: V3;
  readonly knockback: number;
}

export type DamageListener = (event: DamageEvent) => void;

interface HitboxEntry {
  readonly targetId: string;
  readonly weakspot: boolean;
  /** True if the registry created the shape (and must remove it with the target). */
  readonly owned: boolean;
}

export class HitTargetRegistry {
  private readonly targets = new Map<string, HitTarget>();
  private readonly hitboxes = new Map<ShapeHandle, HitboxEntry>();
  private readonly byTarget = new Map<string, ShapeHandle[]>();

  constructor(readonly collision: CollisionWorld) {}

  register(target: HitTarget): void {
    if (this.targets.has(target.id)) throw new Error(`Hit target ${target.id} already registered`);
    this.targets.set(target.id, target);
    this.byTarget.set(target.id, []);
  }

  get(id: string): HitTarget | undefined {
    return this.targets.get(id);
  }

  get size(): number {
    return this.targets.size;
  }

  /** Bind existing collision shapes (e.g. generated deposit shapes) to a target. */
  bindShapes(targetId: string, handles: readonly ShapeHandle[], weakspot = false): void {
    const list = this.requireList(targetId);
    for (const h of handles) {
      this.hitboxes.set(h, { targetId, weakspot, owned: false });
      list.push(h);
    }
  }

  addSphereHitbox(targetId: string, centre: ReadonlyV3, r: number, opts: { weakspot?: boolean; layer?: number } = {}): ShapeHandle {
    const h = this.collision.addSphere(centre, r, opts.layer ?? CollisionLayer.ENEMY, targetId);
    this.hitboxes.set(h, { targetId, weakspot: !!opts.weakspot, owned: true });
    this.requireList(targetId).push(h);
    return h;
  }

  addCapsuleHitbox(targetId: string, a: ReadonlyV3, b: ReadonlyV3, r: number, opts: { weakspot?: boolean; layer?: number } = {}): ShapeHandle {
    const h = this.collision.addCapsule(a, b, r, opts.layer ?? CollisionLayer.ENEMY, targetId);
    this.hitboxes.set(h, { targetId, weakspot: !!opts.weakspot, owned: true });
    this.requireList(targetId).push(h);
    return h;
  }

  /** Target + weakspot flag for a collision shape handle, or null if the shape is not a hitbox. */
  lookup(handle: ShapeHandle): { target: HitTarget; weakspot: boolean } | null {
    const e = this.hitboxes.get(handle);
    if (!e) return null;
    const target = this.targets.get(e.targetId);
    return target ? { target, weakspot: e.weakspot } : null;
  }

  /** Disable (or re-enable) a target's hitboxes without forgetting the target. */
  setHitboxesEnabled(targetId: string, enabled: boolean): void {
    for (const h of this.byTarget.get(targetId) ?? []) this.collision.setEnabled(h, enabled);
  }

  /** Forget a target; removes shapes the registry created, disables bound ones. */
  unregister(targetId: string): void {
    for (const h of this.byTarget.get(targetId) ?? []) {
      const e = this.hitboxes.get(h);
      if (e?.owned) this.collision.remove(h);
      else this.collision.setEnabled(h, false);
      this.hitboxes.delete(h);
    }
    this.byTarget.delete(targetId);
    this.targets.delete(targetId);
  }

  handles(targetId: string): readonly ShapeHandle[] {
    return this.byTarget.get(targetId) ?? [];
  }

  private requireList(targetId: string): ShapeHandle[] {
    const l = this.byTarget.get(targetId);
    if (!l) throw new Error(`Unknown hit target ${targetId}`);
    return l;
  }
}

export class DamageSystem {
  private queue: DamageRequest[] = [];
  private spare: DamageRequest[] = [];
  private nextId = 1;
  private readonly listeners = new Set<DamageListener>();
  /** Counters (diagnostics / tests). */
  applied = 0;
  ignored = 0;
  kills = 0;

  constructor(readonly targets: HitTargetRegistry) {}

  /** Queue a request; applied in `resolve()` (once). Invalid amounts are dropped immediately. */
  request(req: DamageRequest): void {
    if (!Number.isFinite(req.amount) || req.amount <= 0) {
      this.ignored++;
      return;
    }
    this.queue.push(req);
  }

  get pending(): number {
    return this.queue.length;
  }

  onDamage(listener: DamageListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Multiplier a source kind applies to a target kind (for previews / tests). */
  static multiplier(sourceKind: DamageSourceKind, kind: HitTargetKind): number {
    return DAMAGE_MATRIX[sourceKind][kind];
  }

  /** Apply every queued request exactly once. Requests queued by listeners run next resolve. */
  resolve(): number {
    if (this.queue.length === 0) return 0;
    const batch = this.queue;
    this.queue = this.spare;
    this.spare = batch;
    let n = 0;
    for (const req of batch) {
      if (this.applyOne(req)) n++;
    }
    batch.length = 0;
    return n;
  }

  private applyOne(req: DamageRequest): boolean {
    const t = this.targets.get(req.targetId);
    if (!t || !t.alive || !(t.hp > 0)) {
      this.ignored++;
      return false;
    }
    const kindMul = DAMAGE_MATRIX[req.sourceKind][t.kind];
    if (!(kindMul > 0)) {
      this.ignored++;
      return false;
    }
    const crit = !!req.weakspot;
    const armour = t.armourFor ? t.armourFor(req) : (t.armourMultiplier ?? 1);
    const raw = req.amount * kindMul * (crit ? (t.weakspotMultiplier ?? WEAKSPOT_MULTIPLIER) : 1) * armour;
    const amount = Math.min(t.hp, raw);
    t.hp = Math.max(0, t.hp - amount);
    // Tiny float residue never keeps a target alive.
    if (t.hp < 1e-6) t.hp = 0;
    const killed = t.hp === 0;
    if (killed) t.alive = false;
    const ev: DamageEvent = {
      id: this.nextId++,
      source: req.source,
      sourceKind: req.sourceKind,
      targetId: t.id,
      targetKind: t.kind,
      amount,
      rawAmount: raw,
      crit,
      armoured: armour < 1 - 1e-6,
      killed,
      hpAfter: t.hp,
      maxHp: t.maxHp,
      position: v3(req.position.x, req.position.y, req.position.z),
      direction: req.direction ? v3(req.direction.x, req.direction.y, req.direction.z) : v3(),
      knockback: (req.knockback ?? 0) * kindMul,
    };
    this.applied++;
    if (killed) this.kills++;
    t.onDamaged?.(ev);
    if (killed) t.onKilled?.(ev);
    for (const l of [...this.listeners]) l(ev);
    return true;
  }
}
