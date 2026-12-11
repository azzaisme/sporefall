/**
 * WeaponController — data-driven primary weapon state (spec §7.1, §7.2), pure and fixed-step.
 *
 * Designed for all three weapons (Rivet Carbine now; Scatter Drill / Arc Driver in chunk 08):
 *  - stats always computed from `WEAPONS[id]` + `WeaponModifiers` (upgrade hooks),
 *  - SEPARATE state for cooldown, reload, equipped/swap and the external interaction lock,
 *  - automatic fire: elapsed cooldown with bounded catch-up (≤ `maxShotsPerTick`, no banked debt),
 *  - semi-auto: edge-triggered with a short input buffer,
 *  - reload: R (if not full) or automatically when the magazine empties; no firing until the
 *    reload completes; dry-fire click on an empty trigger pull; unlimited reserve,
 *  - weapon switch cancels a reload and keeps that weapon's magazine; swap < 0.25 s.
 * It never performs hit queries itself: each shot calls the `ShotHandler` (RunSession → Hitscan →
 * DamageSystem) with the current stats and a monotonically increasing shot index (deterministic
 * per-shot spread RNG). Presentation reads `events` (drained every tick) and the read-only state.
 */
import { WEAPON_ORDER, WEAPON_STATE, WEAPONS, STARTING_WEAPON, type FireMode, type WeaponId } from '../config/weapons';

export interface WeaponModifiers {
  /** Multipliers (1 = base). Chunk 08's UpgradeService provides these. */
  readonly damage: number;
  readonly fireRate: number;
  readonly magazine: number;
  readonly reload: number;
}

export const BASE_MODIFIERS: WeaponModifiers = { damage: 1, fireRate: 1, magazine: 1, reload: 1 };

export interface WeaponStats {
  readonly id: WeaponId;
  readonly name: string;
  readonly fireMode: FireMode;
  readonly damage: number;
  readonly pellets: number;
  readonly fireRate: number;
  /** Seconds between shots. */
  readonly interval: number;
  readonly magazine: number;
  readonly reloadSeconds: number;
  readonly range: number;
  readonly spreadStillDeg: number;
  readonly spreadMovingDeg: number;
  readonly falloffStart: number;
  readonly falloffMin: number;
  /** Arc Driver chain: damage per chained enemy (scaled like `damage`), max extra targets, hop radius. */
  readonly chainDamage: number;
  readonly chainTargets: number;
  readonly chainRadius: number;
}

/** Effective stats = base table × modifiers (magazine rounds up, §10.1). */
export function computeWeaponStats(id: WeaponId, m: WeaponModifiers = BASE_MODIFIERS): WeaponStats {
  const t = WEAPONS[id];
  const fireRate = t.fireRate * Math.max(0.05, m.fireRate);
  const dmg = Math.max(0, m.damage);
  return {
    id,
    name: t.name,
    fireMode: t.fireMode,
    damage: t.damage * dmg,
    pellets: t.pellets,
    fireRate,
    interval: 1 / fireRate,
    magazine: Math.max(1, Math.ceil(t.magazine * Math.max(0.05, m.magazine) - 1e-9)),
    reloadSeconds: t.reloadSeconds * Math.max(0.05, m.reload),
    range: t.range,
    spreadStillDeg: t.spreadDeg[0],
    spreadMovingDeg: t.spreadDeg[1],
    falloffStart: t.falloff.start,
    falloffMin: t.falloff.minFraction,
    chainDamage: t.chain ? t.chain.damage * dmg : 0,
    chainTargets: t.chain ? t.chain.maxTargets : 0,
    chainRadius: t.chain ? t.chain.radius : 0,
  };
}

export interface WeaponInput {
  fireHeld: boolean;
  firePressed: boolean;
  reloadPressed: boolean;
  /** Direct selection (1/2/3) or null. */
  select: WeaponId | null;
  /** −1 previous, +1 next (wheel), 0 none. */
  cycle: number;
}

export function emptyWeaponInput(): WeaponInput {
  return { fireHeld: false, firePressed: false, reloadPressed: false, select: null, cycle: 0 };
}

export interface WeaponContext {
  /** False while dead, in transfer/capture, menus, or interaction-locked. */
  canAct: boolean;
  /** Player moving (ground speed above threshold or airborne): moving spread. */
  moving: boolean;
  /** Mining beam active: the trigger is ignored (the emitter owns the hands). */
  mining: boolean;
  /** In transfer flight: reloads (manual / automatic) continue although nothing can fire (§4.4). */
  canReload?: boolean;
}

export type WeaponEvent =
  | { readonly type: 'shot'; readonly weapon: WeaponId; readonly shotIndex: number; readonly ammo: number }
  | { readonly type: 'dryFire'; readonly weapon: WeaponId }
  | { readonly type: 'reloadStart'; readonly weapon: WeaponId; readonly duration: number; readonly auto: boolean }
  | { readonly type: 'reloadComplete'; readonly weapon: WeaponId }
  | { readonly type: 'reloadCancelled'; readonly weapon: WeaponId }
  | { readonly type: 'swapStart'; readonly from: WeaponId; readonly to: WeaponId; readonly duration: number }
  | { readonly type: 'swapComplete'; readonly weapon: WeaponId };

export type ShotHandler = (stats: WeaponStats, shotIndex: number, spreadDeg: number) => void;

interface Slot {
  readonly id: WeaponId;
  ammo: number;
}

export class WeaponController {
  private readonly slots = new Map<WeaponId, Slot>();
  private equippedId: WeaponId;
  /** Weapon being lowered during a swap (the viewmodel shows it for the first half). */
  private previousId: WeaponId;
  /** Seconds until the next shot may fire (≤ 0 = ready). */
  cooldown = 0;
  /** Reload seconds left (0 = not reloading) and its total duration. */
  reloadLeft = 0;
  reloadTotal = 0;
  /** Swap seconds left (0 = ready). */
  swapLeft = 0;
  /** Interaction lock (terminal / channel / menus): no firing, reloading continues. */
  interactionLock = false;
  private semiBuffer = 0;
  private dryClickedThisEmpty = false;
  private lastSpreadDeg = 0;
  shotsFired = 0;
  readonly events: WeaponEvent[] = [];
  modifiers: () => WeaponModifiers = () => BASE_MODIFIERS;

  constructor(private readonly onShot: ShotHandler, owned: readonly WeaponId[] = [STARTING_WEAPON]) {
    for (const id of owned) this.own(id, false);
    this.equippedId = owned[0] ?? STARTING_WEAPON;
    this.previousId = this.equippedId;
    if (!this.slots.has(this.equippedId)) this.own(this.equippedId, false);
  }

  // ---------------------------------------------------------------- queries

  get equipped(): WeaponId {
    return this.equippedId;
  }

  /** The weapon in the hands right now: the old one while it is being lowered, then the new one. */
  get displayed(): WeaponId {
    return this.swapLeft > 0 && this.swapProgress < 0.5 ? this.previousId : this.equippedId;
  }

  get owned(): WeaponId[] {
    return WEAPON_ORDER.filter((id) => this.slots.has(id));
  }

  owns(id: WeaponId): boolean {
    return this.slots.has(id);
  }

  ammo(id: WeaponId = this.equippedId): number {
    return this.slots.get(id)?.ammo ?? 0;
  }

  stats(id: WeaponId = this.equippedId): WeaponStats {
    return computeWeaponStats(id, this.modifiers());
  }

  get reloading(): boolean {
    return this.reloadLeft > 0;
  }

  /** 0→1 progress of the current reload, or null. */
  get reloadProgress(): number | null {
    return this.reloadLeft > 0 && this.reloadTotal > 0 ? 1 - this.reloadLeft / this.reloadTotal : null;
  }

  get swapping(): boolean {
    return this.swapLeft > 0;
  }

  /** 0→1 progress through the swap (0.5 = lowered), or 1 when idle. */
  get swapProgress(): number {
    return this.swapLeft > 0 ? 1 - this.swapLeft / WEAPON_STATE.swapSeconds : 1;
  }

  /** Spread (degrees, half-angle) used by the latest tick (crosshair). */
  get spreadDeg(): number {
    return this.lastSpreadDeg;
  }

  // ---------------------------------------------------------------- ownership (chunk 08)

  /** Add a weapon (full magazine). `equip` switches to it immediately (terminal unlock). */
  own(id: WeaponId, equip = true): void {
    if (!this.slots.has(id)) this.slots.set(id, { id, ammo: computeWeaponStats(id, this.modifiers()).magazine });
    if (equip) this.beginSwap(id);
  }

  /** Refill every owned magazine to the current capacity (e.g. after a capacity upgrade). */
  refillAll(): void {
    for (const s of this.slots.values()) s.ammo = computeWeaponStats(s.id, this.modifiers()).magazine;
  }

  // ---------------------------------------------------------------- simulation

  tick(dt: number, input: WeaponInput, ctx: WeaponContext): void {
    const stats = this.stats();
    this.lastSpreadDeg = ctx.moving ? stats.spreadMovingDeg : stats.spreadStillDeg;
    const canAct = ctx.canAct && !this.interactionLock;

    // 1. Switching (allowed whenever the player can act, even mid-reload: cancels it).
    if (canAct) {
      let target: WeaponId | null = input.select && this.slots.has(input.select) ? input.select : null;
      if (!target && input.cycle !== 0) target = this.cycleTarget(input.cycle);
      if (target && target !== this.equippedId) this.beginSwap(target);
    }

    // 2. Timers.
    if (this.swapLeft > 0) {
      this.swapLeft = Math.max(0, this.swapLeft - dt);
      if (this.swapLeft === 0) this.events.push({ type: 'swapComplete', weapon: this.equippedId });
    }
    this.cooldown -= dt;
    this.semiBuffer = Math.max(0, this.semiBuffer - dt);
    if (this.reloadLeft > 0) {
      this.reloadLeft = Math.max(0, this.reloadLeft - dt);
      if (this.reloadLeft === 0) {
        const slot = this.slot();
        slot.ammo = stats.magazine;
        this.dryClickedThisEmpty = false;
        this.events.push({ type: 'reloadComplete', weapon: slot.id });
      }
    }

    const slot = this.slot();
    // 3. Reload request (manual) — not while swapping, not when full.
    const reloadAllowed = canAct || (!!ctx.canReload && !this.interactionLock);
    if (reloadAllowed && input.reloadPressed && this.reloadLeft === 0 && this.swapLeft === 0 && slot.ammo < stats.magazine) {
      this.startReload(stats, false);
    }
    // Auto reload: an empty magazine starts reloading as soon as the weapon is ready.
    if (reloadAllowed && slot.ammo === 0 && this.reloadLeft === 0 && this.swapLeft === 0) this.startReload(stats, true);

    // 4. Trigger.
    const triggerAllowed = canAct && !ctx.mining;
    if (stats.fireMode === 'semi' && input.firePressed && triggerAllowed) this.semiBuffer = WEAPON_STATE.semiBufferSeconds;
    const wantsFire = triggerAllowed && (stats.fireMode === 'auto' ? input.fireHeld : this.semiBuffer > 0);
    const ready = this.swapLeft === 0 && this.reloadLeft === 0;

    if (wantsFire && ready && slot.ammo > 0) {
      let shots = 0;
      while (this.cooldown <= 1e-9 && slot.ammo > 0 && shots < WEAPON_STATE.maxShotsPerTick) {
        slot.ammo--;
        const idx = this.shotsFired++;
        this.cooldown += stats.interval;
        shots++;
        this.semiBuffer = 0;
        this.events.push({ type: 'shot', weapon: slot.id, shotIndex: idx, ammo: slot.ammo });
        this.onShot(stats, idx, this.lastSpreadDeg);
        if (stats.fireMode === 'semi') break;
      }
      // Bounded catch-up: never bank more than one interval of debt.
      if (this.cooldown < -stats.interval) this.cooldown = 0;
      if (slot.ammo === 0) {
        this.dryClickedThisEmpty = false;
        this.startReload(stats, true);
      }
    } else {
      // Not firing: an elapsed cooldown never accumulates into a burst later.
      if (this.cooldown < 0) this.cooldown = 0;
      // Dry fire: trigger pulled on an empty magazine — one click per pull (and one when the
      // magazine runs dry under a held trigger), never a click every tick.
      const pulled = triggerAllowed && (input.firePressed || input.fireHeld);
      if (pulled && slot.ammo === 0 && this.swapLeft === 0 && (input.firePressed || !this.dryClickedThisEmpty)) {
        this.events.push({ type: 'dryFire', weapon: slot.id });
        this.dryClickedThisEmpty = true;
      }
    }
  }

  /** Cancel any reload (death / transfer) without touching magazines. */
  cancelReload(): void {
    if (this.reloadLeft > 0) {
      this.reloadLeft = 0;
      this.reloadTotal = 0;
      this.events.push({ type: 'reloadCancelled', weapon: this.equippedId });
    }
  }

  drainEvents(out: WeaponEvent[]): WeaponEvent[] {
    for (const e of this.events) out.push(e);
    this.events.length = 0;
    return out;
  }

  private slot(): Slot {
    const s = this.slots.get(this.equippedId);
    if (!s) throw new Error(`Equipped weapon ${this.equippedId} not owned`);
    return s;
  }

  private startReload(stats: WeaponStats, auto: boolean): void {
    this.reloadTotal = stats.reloadSeconds;
    this.reloadLeft = stats.reloadSeconds;
    this.semiBuffer = 0;
    this.events.push({ type: 'reloadStart', weapon: stats.id, duration: stats.reloadSeconds, auto });
  }

  private beginSwap(to: WeaponId): void {
    if (!this.slots.has(to) || to === this.equippedId) return;
    this.cancelReload();
    const from = this.equippedId;
    // Swapping back mid-swap (the old weapon still lowering): keep showing what is in the hands.
    this.previousId = this.swapLeft > 0 ? this.displayed : from;
    this.equippedId = to;
    this.swapLeft = WEAPON_STATE.swapSeconds;
    this.semiBuffer = 0;
    this.events.push({ type: 'swapStart', from, to, duration: WEAPON_STATE.swapSeconds });
  }

  private cycleTarget(dir: number): WeaponId | null {
    const owned = this.owned;
    if (owned.length < 2) return null;
    const i = owned.indexOf(this.equippedId);
    const n = owned.length;
    return owned[(((i + (dir > 0 ? 1 : -1)) % n) + n) % n] ?? null;
  }
}
