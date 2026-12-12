/**
 * TerminalSystem — the VANTA supply stations of a run (spec §10.1), pure (no GPU / DOM).
 *
 *  - One station per world with a `terminal` site (Safehaven, both resource worlds, Last Light),
 *    registered with the run's `Interactables` as each world finishes generating (nearest-
 *    interactable marker), unregistered with the run.
 *  - Each tick: the station on the ACTIVE world is "in reach" when the player's foot is within
 *    2.5 m of the console anchor AND the eye has a clear line of sight to the console screen
 *    (terrain / props / crystals block it; the station's own shapes do not) AND the player is
 *    looking toward it (within 70° of the view direction) — no prompt with your back to it.
 *  - Interact (E) while in reach — and not standing in a launch-pad zone, which owns E there —
 *    raises a one-shot open request that `GameApp` turns into the upgrade overlay (pausing the run).
 */
import { UPGRADE_TERMINAL } from '../config/upgrades';
import type { WorldId } from '../config/world';
import { v3, type ReadonlyV3 } from '../math/vec3';
import { createRayHit, SOLID_MASK, type CollisionWorld } from '../world/CollisionWorld';
import type { Interactables } from '../world/Interactables';
import type { PlanetData } from '../world/Planet';
import { TERMINAL_OWNER, type TerminalFrame } from '../world/TerminalSite';

/** The station must be within 70° of the view direction to prompt / open. */
const FACING_COS = Math.cos((70 * Math.PI) / 180);

export interface TerminalInfo {
  readonly id: string;
  readonly worldId: WorldId;
  readonly frame: TerminalFrame;
}

export class TerminalSystem {
  readonly sites = new Map<WorldId, TerminalInfo>();
  /** The active world's station when in reach (range + LOS), else null. */
  nearby: TerminalInfo | null = null;
  /** Diagnostics for the active world's station. */
  distance = Infinity;
  inRange = false;
  lineOfSight = false;
  facing = false;
  /** Successful open requests this run. */
  opens = 0;
  /** Extraction holdout (spec §9.2): stations refuse to open (the prompt explains). */
  locked = false;
  private requested: TerminalInfo | null = null;
  private readonly offs: (() => void)[] = [];
  private readonly ray = createRayHit();
  private readonly dir = v3();

  constructor(private readonly interactables: Interactables) {}

  /** Register a generated world's station (idempotent per world). */
  addWorld(planet: PlanetData): void {
    const id = planet.spec.id as WorldId;
    const f = planet.terminal;
    if (!f || this.sites.has(id)) return;
    const info: TerminalInfo = { id: `terminal-${id}`, worldId: id, frame: f };
    this.sites.set(id, info);
    this.offs.push(this.interactables.register({
      id: info.id, kind: 'terminal', worldId: id, position: f.base, up: f.up, range: UPGRADE_TERMINAL.interactRange, label: 'UPGRADE TERMINAL',
    }));
  }

  /** Per fixed tick after the player moved. `canUse` = alive, on the surface / local air. */
  update(worldId: WorldId, foot: ReadonlyV3, eye: ReadonlyV3, viewDir: ReadonlyV3, collision: CollisionWorld, canUse: boolean): void {
    const info = this.sites.get(worldId) ?? null;
    this.nearby = null;
    this.inRange = false;
    this.lineOfSight = false;
    this.facing = false;
    this.distance = Infinity;
    if (!info) return;
    const f = info.frame;
    this.distance = Math.hypot(foot.x - f.front.x, foot.y - f.front.y, foot.z - f.front.z);
    this.inRange = this.distance <= UPGRADE_TERMINAL.interactRange;
    if (!this.inRange) return;
    this.lineOfSight = this.clearLine(eye, f.console, collision);
    const dx = f.console.x - eye.x, dy = f.console.y - eye.y, dz = f.console.z - eye.z;
    const dl = Math.hypot(dx, dy, dz) || 1;
    this.facing = (dx * viewDir.x + dy * viewDir.y + dz * viewDir.z) / dl >= FACING_COS;
    if (canUse && this.lineOfSight && this.facing) this.nearby = info;
  }

  /** E pressed (pads did not take it): request the overlay if a station is in reach. */
  interact(): boolean {
    if (!this.nearby || this.locked) return false;
    this.requested = this.nearby;
    return true;
  }

  /** GameApp: take the pending open request (once). */
  takeRequest(): TerminalInfo | null {
    const r = this.requested;
    this.requested = null;
    if (r) this.opens++;
    return r;
  }

  get pending(): boolean {
    return this.requested !== null;
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.sites.clear();
    this.nearby = null;
    this.requested = null;
  }

  private clearLine(eye: ReadonlyV3, target: ReadonlyV3, collision: CollisionWorld): boolean {
    const d = this.dir;
    d.x = target.x - eye.x;
    d.y = target.y - eye.y;
    d.z = target.z - eye.z;
    const len = Math.hypot(d.x, d.y, d.z);
    if (len < 1e-4) return true;
    d.x /= len;
    d.y /= len;
    d.z /= len;
    const r = this.ray;
    if (!collision.raycast(eye, d, len, SOLID_MASK, r)) return true;
    // Hitting the station itself (its screen / cabinet) is the target, not an obstruction.
    return r.owner === TERMINAL_OWNER || r.distance >= len - 0.05;
  }
}
