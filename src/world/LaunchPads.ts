/**
 * LaunchPads — the springcap launch markers of the ACTIVE world and the launch request logic
 * (spec §4.4, §11.1). Pure simulation (no GPU).
 *
 *  - Every graph edge has a pad (`pad-i`) on each of its worlds, facing the neighbour.
 *  - A pad is a *candidate* when the player's foot is within `launchApproachRange` (3 m) of the
 *    pad centre along the surface and at most `ZONE_HEIGHT` above it (a jump off the pad still
 *    counts). With several candidates (the generator prevents overlap, but the rule exists) the
 *    one whose destination is nearest the view direction (≤ 25°) is selected, else the nearest pad;
 *    the HUD lists the alternatives (a choice, never a silent guess).
 *  - Launch request: an `interact` (E) PRESS while a pad is selected, or `jump` held for
 *    `launchHoldSeconds` (0.25 s) where the hold STARTED inside the zone. A tap jump (released
 *    sooner), a dash, or a jump started elsewhere never transfers.
 *  - After a landing (or a cancelled launch) a short re-arm cooldown + fresh press is required, so
 *    a held key can never re-trigger.
 *  - Lock API (chunk 10: heart encounter / extraction holdout): `lock(key, reason)` disables every
 *    pad with an explanation until `unlock(key)`.
 */
import { BELT, type WorldId } from '../config/world';
import { dot, length, normalize, set, sub, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { BeltLayout, BeltWorldDef } from './BeltGenerator';
import { padSite, type RoutePlanet } from './TransferRoute';

/** Max height of the player's foot above a pad for it to count as "in the zone" (m). */
export const ZONE_HEIGHT = 3.2;
/** Aim cone for choosing between overlapping pads (degrees). */
const AIM_CONE_DEG = 25;
/** Seconds after a landing / cancel before a pad can be triggered again. */
export const REARM_SECONDS = 0.6;

export interface LaunchPad {
  readonly worldId: WorldId;
  readonly index: number;
  readonly to: WorldId;
  readonly toName: string;
  readonly toRole: string;
  readonly edgeId: string;
  /** Pad centre on the surface (world) and its radial up. */
  readonly foot: V3;
  readonly up: V3;
  /** Destination world centre (projected target). */
  readonly target: V3;
  /** Centre-to-centre distance to the destination (m). */
  readonly distance: number;
}

export interface PadQuery {
  readonly foot: ReadonlyV3;
  readonly eye: ReadonlyV3;
  readonly viewDir: ReadonlyV3;
  /** Player may launch at all (alive, on the surface / local air, not already flying). */
  readonly canLaunch: boolean;
  readonly interactPressed: boolean;
  readonly jumpPressed: boolean;
  readonly jumpHeld: boolean;
}

export class LaunchPads {
  pads: LaunchPad[] = [];
  worldId: WorldId | null = null;
  /** Pads in range this tick (nearest first). */
  readonly candidates: LaunchPad[] = [];
  selected: LaunchPad | null = null;
  /** Seconds the jump key has been held inside the zone (0 … launchHoldSeconds). */
  holdTime = 0;
  private holdArmed = false;
  private rearm = 0;
  private readonly locks = new Map<string, string>();
  /** Launch requests issued (tests: no repeated trigger). */
  requests = 0;
  private readonly tmp = v3();
  private readonly tmp2 = v3();

  /** Build the pads of world `def` (its generated planet). */
  setWorld(belt: BeltLayout, def: BeltWorldDef, planet: RoutePlanet): void {
    this.worldId = def.id;
    this.pads = [];
    for (const link of def.links) {
      const site = padSite(def, planet, link.to);
      const dest = belt.worlds.find((w) => w.id === link.to);
      if (!site || !dest) continue;
      this.pads.push({
        worldId: def.id, index: link.index, to: link.to, toName: dest.name, toRole: dest.role, edgeId: link.edgeId,
        foot: site.foot, up: site.up, target: v3(dest.center.x, dest.center.y, dest.center.z),
        distance: Math.hypot(dest.center.x - def.center.x, dest.center.y - def.center.y, dest.center.z - def.center.z),
      });
    }
    this.candidates.length = 0;
    this.selected = null;
    this.resetHold();
  }

  /** Disable all pads (e.g. heart encounter, extraction holdout) with a player-facing reason. */
  lock(key: string, reason: string): void {
    this.locks.set(key, reason);
    this.resetHold();
  }

  unlock(key: string): void {
    this.locks.delete(key);
  }

  get locked(): boolean {
    return this.locks.size > 0;
  }

  /** The most recent lock reason (HUD), or null. */
  get lockReason(): string | null {
    let r: string | null = null;
    for (const v of this.locks.values()) r = v;
    return r;
  }

  /** Re-arm delay after a landing or a cancelled launch; holds must be re-pressed. */
  disarm(seconds = REARM_SECONDS): void {
    this.rearm = Math.max(this.rearm, seconds);
    this.resetHold();
  }

  /** Set the re-arm delay exactly (e.g. after touchdown); holds must be re-pressed. */
  setRearm(seconds: number): void {
    this.rearm = Math.max(0, seconds);
    this.resetHold();
  }

  get armed(): boolean {
    return this.rearm <= 0;
  }

  /** Surface distance from a foot position to a pad centre, and height above it. */
  zoneDistance(pad: LaunchPad, foot: ReadonlyV3): { horizontal: number; height: number } {
    const d = sub(this.tmp, foot, pad.foot);
    const h = dot(d, pad.up);
    set(this.tmp2, d.x - pad.up.x * h, d.y - pad.up.y * h, d.z - pad.up.z * h);
    return { horizontal: length(this.tmp2), height: h };
  }

  /** Nearest pad to a foot position (any distance) — markers / hints. */
  nearest(foot: ReadonlyV3): { pad: LaunchPad; distance: number } | null {
    let best: { pad: LaunchPad; distance: number } | null = null;
    for (const p of this.pads) {
      const d = Math.hypot(foot.x - p.foot.x, foot.y - p.foot.y, foot.z - p.foot.z);
      if (!best || d < best.distance) best = { pad: p, distance: d };
    }
    return best;
  }

  padTo(to: WorldId): LaunchPad | null {
    return this.pads.find((p) => p.to === to) ?? null;
  }

  /** One fixed tick. Returns the pad to launch from, or null. */
  update(dt: number, q: PadQuery): LaunchPad | null {
    this.rearm = Math.max(0, this.rearm - dt);
    this.candidates.length = 0;
    for (const p of this.pads) {
      const z = this.zoneDistance(p, q.foot);
      if (z.horizontal <= BELT.launchApproachRange && z.height > -1 && z.height <= ZONE_HEIGHT) this.candidates.push(p);
    }
    this.candidates.sort((a, b) => this.zoneDistance(a, q.foot).horizontal - this.zoneDistance(b, q.foot).horizontal);
    this.selected = this.choose(q);
    const inZone = this.selected !== null;
    // Hold-to-launch: the jump press must start inside the zone; leaving / releasing resets.
    if (!inZone || !q.jumpHeld) this.resetHold();
    else if (q.jumpPressed && this.armed) this.holdArmed = true;
    if (this.holdArmed && q.jumpHeld && inZone) this.holdTime = Math.min(BELT.launchHoldSeconds, this.holdTime + dt);
    if (!q.canLaunch || this.locked || !this.armed || !this.selected) return null;
    const viaHold = this.holdArmed && this.holdTime >= BELT.launchHoldSeconds - 1e-9;
    if (q.interactPressed || viaHold) {
      this.requests++;
      const pad = this.selected;
      this.disarm(REARM_SECONDS);
      return pad;
    }
    return null;
  }

  private choose(q: PadQuery): LaunchPad | null {
    const c = this.candidates;
    if (c.length === 0) return null;
    if (c.length === 1) return c[0]!;
    let best: LaunchPad | null = null;
    let bestAng = (AIM_CONE_DEG * Math.PI) / 180;
    for (const p of c) {
      const d = normalize(this.tmp, sub(this.tmp, p.target, q.eye));
      const ang = Math.acos(Math.max(-1, Math.min(1, dot(d, q.viewDir))));
      if (ang < bestAng) {
        bestAng = ang;
        best = p;
      }
    }
    return best ?? c[0]!;
  }

  private resetHold(): void {
    this.holdTime = 0;
    this.holdArmed = false;
  }
}
