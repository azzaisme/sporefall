/**
 * TravelSystem — launch pads, transfer flights, active-world switching, waypoints and travel
 * guidance for one run (spec §4.4, §5.3, §8.2, §11.1, §11.4). Pure simulation: rendering is driven
 * through `TravelHooks` (prepare / activate a world's full-detail view) and `feedback` events.
 *
 * Fixed-tick order inside `RunSession.tick` (spec §14.4 step 2):
 *   `beforePlayer` — pad zones / launch request (E press or Space held 0.25 s); the route is
 *                    planned and validated first — an invalid route cancels with a notice;
 *   player.tick    — the TransferController owns the step while flying;
 *   `afterPlayer`  — flight events: depart (end of the launch window → the departure world's
 *                    pickups/wildlife/spawner are persisted and cleared), arrive (55 % of the
 *                    transit → the destination becomes the active gameplay world and gravity
 *                    body), land (re-arm cooldown, waypoint reached, nearest-heart guidance).
 */
import type { WorldId } from '../config/world';
import { v3, type V3 } from '../math/vec3';
import type { PlayerController, PlayerIntent } from '../player/PlayerController';
import { TransferController, type TransferEvent } from '../player/TransferController';
import type { BeltLayout, BeltWorldDef } from '../world/BeltGenerator';
import { hopCounts, shortestPath, type BeltPath } from '../world/BeltRoutes';
import type { Interactables } from '../world/Interactables';
import { LaunchPads, REARM_SECONDS, type LaunchPad } from '../world/LaunchPads';
import type { PlanetData } from '../world/Planet';
import { planTransfer } from '../world/TransferRoute';
import type { Gameplay } from './Gameplay';

export interface TravelHooks {
  /** Build a world's full-detail view ahead of arrival (hidden until near). */
  prepareWorld(id: WorldId): void;
  /** Start building it in the background (finished by `prepareWorld` if a launch comes first). */
  prepareWorldSoon?(id: WorldId): void;
  /** The destination became the active gameplay world: switch views / rebind gameplay visuals. */
  activateWorld(id: WorldId): void;
}

export type TravelFeedback =
  | { readonly type: 'launch'; readonly from: WorldId; readonly to: WorldId; readonly position: V3; readonly up: V3 }
  | { readonly type: 'depart'; readonly from: WorldId }
  | { readonly type: 'arrive'; readonly to: WorldId }
  | { readonly type: 'captureStart'; readonly to: WorldId }
  | { readonly type: 'land'; readonly to: WorldId; readonly position: V3; readonly up: V3; readonly fallback: boolean }
  | { readonly type: 'cancel'; readonly reason: string };

export interface FlightRecord {
  readonly from: WorldId;
  readonly to: WorldId;
  readonly seconds: number;
  readonly maxOffset: number;
  readonly fallback: boolean;
  readonly fallbackReason: string | null;
  readonly landing: [number, number, number];
}

/**
 * Distance at which a pad's destination view starts building in the background (m): far enough
 * that a few milliseconds per frame finish it before a walking player reaches the pad.
 */
const PREPARE_RANGE = 16;
/** Nearest-heart guidance shows this long after a landing when no waypoint is set (s). */
const GUIDANCE_SECONDS = 10;
/** "Some currency" for the first-travel beat (one standard deposit's payout). */
export const ONBOARDING_CURRENCY = 12;

export class TravelSystem {
  readonly pads = new LaunchPads();
  transfer: TransferController | null = null;
  /** Map waypoint (selected world) or null. */
  waypoint: WorldId | null = null;
  /** Auto guidance target after a landing (nearest unharvested heart), with seconds left. */
  guidance: { target: WorldId; seconds: number } | null = null;
  readonly feedback: TravelFeedback[] = [];
  flights = 0;
  landings = 0;
  cancels = 0;
  fallbacks = 0;
  lastCancel: string | null = null;
  lastFlight: FlightRecord | null = null;
  /** Extraction world once its beacon is active (guidance after landings points there). */
  extractionWorld: WorldId | null = null;
  /** World the current flight departed from (null when not flying). */
  flightFrom: WorldId | null = null;
  private prepared: WorldId | null = null;
  private padUnregister: (() => void)[] = [];

  constructor(
    readonly belt: BeltLayout,
    private readonly planets: ReadonlyMap<WorldId, PlanetData>,
    private readonly player: PlayerController,
    private readonly gameplay: Gameplay,
    private readonly hooks: TravelHooks,
    private readonly interactables: Interactables,
    private readonly reducedMotion: () => boolean = () => false,
  ) {}

  /** Id of the active (gameplay) world. */
  get worldId(): WorldId {
    return this.gameplay.planet.spec.id as WorldId;
  }

  def(id: WorldId): BeltWorldDef {
    return this.belt.worlds.find((w) => w.id === id) as BeltWorldDef;
  }

  get flying(): boolean {
    return this.transfer !== null;
  }

  /** (Re)build the pads of the active world and register them as interactables. */
  bindActiveWorld(): void {
    const id = this.worldId;
    const planet = this.planets.get(id);
    if (!planet) return;
    this.pads.setWorld(this.belt, this.def(id), planet);
    for (const off of this.padUnregister) off();
    this.padUnregister = this.pads.pads.map((p) =>
      this.interactables.register({
        id: `pad-${p.worldId}-${p.index}`, kind: 'pad', worldId: p.worldId, position: p.foot, up: p.up, range: 3,
        label: `PAD → ${p.toName.toUpperCase()}`, enabled: () => !this.pads.locked,
      }),
    );
  }

  /** Lock API (chunk 10): disable launching with a reason (heart encounter / extraction holdout). */
  lockLaunch(key: string, reason: string): void {
    this.pads.lock(key, reason);
  }

  unlockLaunch(key: string): void {
    this.pads.unlock(key);
  }

  /** Map: select a waypoint world (null clears). */
  setWaypoint(id: WorldId | null): void {
    this.waypoint = id && id !== this.worldId ? id : null;
    if (this.waypoint) this.guidance = null;
  }

  /** The guidance target in effect: the map waypoint, else the post-landing heart guidance. */
  get guideTarget(): WorldId | null {
    return this.waypoint ?? this.guidance?.target ?? null;
  }

  /** Shortest route from the current world to the guide target. */
  get route(): BeltPath | null {
    const t = this.guideTarget;
    return t ? shortestPath(this.belt, this.flightFrom ? (this.transfer?.target.id as WorldId) : this.worldId, t) : null;
  }

  /** Launch pad on the active world that starts the guided route (null when none / flying). */
  get nextPad(): LaunchPad | null {
    if (this.flying) return null;
    const r = this.route;
    return r && r.worlds.length > 1 ? this.pads.padTo(r.worlds[1] as WorldId) : null;
  }

  /**
   * §11.1 onboarding beat: once the player has some currency and has fought (and has not
   * travelled yet), the springcap toward an unvisited neighbour (nearest such pad; any pad if all
   * neighbours were visited) is highlighted with `E — JUMP TO <NEIGHBOUR>`.
   */
  onboardingPad(currency: number, fought: boolean, from: { x: number; y: number; z: number }): LaunchPad | null {
    if (this.flying || this.landings > 0 || currency < ONBOARDING_CURRENCY || !fought) return null;
    let best: { pad: LaunchPad; d: number } | null = null;
    for (const pad of this.pads.pads) {
      const unvisited = !this.gameplay.worldStates.get(pad.to).visited;
      const d = Math.hypot(pad.foot.x - from.x, pad.foot.y - from.y, pad.foot.z - from.z) - (unvisited ? 1e4 : 0);
      if (!best || d < best.d) best = { pad, d };
    }
    return best?.pad ?? null;
  }

  /** Pad to highlight: the guided route's next pad, else the onboarding pad (or null). */
  beckonPad(currency: number, fought: boolean): LaunchPad | null {
    if (this.flying) return null;
    return this.nextPad ?? this.onboardingPad(currency, fought, this.player.position);
  }

  /** Nearest unharvested heart from the active world by jumps (ties → distance), or null. */
  nearestHeart(): { id: WorldId; jumps: number } | null {
    const hops = hopCounts(this.belt, this.worldId);
    let best: { id: WorldId; jumps: number; dist: number } | null = null;
    for (const w of this.belt.worlds) {
      if (w.role !== 'heart' || w.id === this.worldId) continue;
      if (this.gameplay.worldStates.get(w.id).heart?.harvested) continue;
      const j = hops.get(w.id);
      if (j === undefined) continue;
      const dist = shortestPath(this.belt, this.worldId, w.id)?.distance ?? Infinity;
      if (!best || j < best.jumps || (j === best.jumps && dist < best.dist)) best = { id: w.id, jumps: j, dist };
    }
    return best ? { id: best.id, jumps: best.jumps } : null;
  }

  /** Beacon came online (third heart): route guidance to the extraction world. */
  guideToExtraction(id: WorldId): void {
    this.extractionWorld = id;
    if (!this.waypoint && this.worldId !== id) this.guidance = { target: id, seconds: GUIDANCE_SECONDS * 1.5 };
  }

  /** Before the player tick: pad zones, prepare destinations, launch requests. */
  beforePlayer(dt: number, intent: PlayerIntent, interactPressed: boolean, dead: boolean): void {
    if (this.guidance) {
      this.guidance.seconds -= dt;
      if (this.guidance.seconds <= 0) this.guidance = null;
    }
    const p = this.player;
    const surface = p.mode === 'surface' || p.mode === 'localAir';
    const eye = p.eye;
    const view = p.frame.viewDir(v3());
    const pad = this.pads.update(dt, {
      foot: p.position, eye, viewDir: view, canLaunch: surface && !dead && !this.flying,
      interactPressed, jumpPressed: intent.jumpPressed, jumpHeld: intent.jumpHeld,
    });
    // Build the likely destination's full view while the player approaches its pad.
    if (!this.flying) {
      const near = this.pads.selected ?? this.pads.nearest(p.position)?.pad ?? null;
      if (near && Math.hypot(near.foot.x - p.position.x, near.foot.y - p.position.y, near.foot.z - p.position.z) < PREPARE_RANGE) this.prepare(near.to);
    }
    if (pad) this.launch(pad);
  }

  /** Request a launch from `pad` (validated route, else cancelled with a reason). */
  launch(pad: LaunchPad): boolean {
    if (this.flying) return false;
    const plan = planTransfer({ belt: this.belt, from: pad.worldId, to: pad.to, planets: this.planets });
    if (!plan.ok) {
      this.cancels++;
      this.lastCancel = plan.reason;
      this.pads.disarm();
      this.feedback.push({ type: 'cancel', reason: plan.reason });
      return false;
    }
    const target = this.planets.get(pad.to) as PlanetData;
    this.prepare(pad.to, true);
    const tc = new TransferController(plan.route, this.player, { id: target.spec.id, collision: target.collision }, { reducedMotion: this.reducedMotion() });
    this.transfer = tc;
    this.flightFrom = pad.worldId;
    this.flights++;
    // Leaving the surface ends continuous actions immediately (beam, mining slow-down).
    this.gameplay.suspend();
    this.player.beginExternal(tc);
    return true;
  }

  /** After the player tick: consume flight events (depart / arrive / land). */
  afterPlayer(activeSeconds: number): void {
    const tc = this.transfer;
    if (!tc) return;
    for (const e of tc.events) this.onTransferEvent(tc, e, activeSeconds);
    tc.events.length = 0;
    if (this.player.externalMotion !== tc) {
      // Completed (or recovered): normal control resumed.
      this.transfer = null;
      this.flightFrom = null;
    }
  }

  private onTransferEvent(tc: TransferController, e: TransferEvent, activeSeconds: number): void {
    const from = this.flightFrom as WorldId;
    const to = tc.route.to;
    switch (e.type) {
      case 'launch':
        this.feedback.push({ type: 'launch', from, to, position: v3(tc.route.pad.foot.x, tc.route.pad.foot.y, tc.route.pad.foot.z), up: v3(tc.route.pad.up.x, tc.route.pad.up.y, tc.route.pad.up.z) });
        break;
      case 'depart':
        this.gameplay.departPlanet(activeSeconds);
        this.feedback.push({ type: 'depart', from });
        break;
      case 'arrive': {
        const planet = this.planets.get(to) as PlanetData;
        if (!this.gameplay.detached) this.gameplay.departPlanet(activeSeconds);
        this.gameplay.arrivePlanet(planet, activeSeconds);
        this.hooks.activateWorld(to);
        this.bindActiveWorld();
        this.pads.disarm(99);
        this.feedback.push({ type: 'arrive', to });
        break;
      }
      case 'captureStart':
        this.feedback.push({ type: 'captureStart', to });
        break;
      case 'land': {
        this.landings++;
        if (e.fallback) this.fallbacks++;
        this.pads.setRearm(REARM_SECONDS);
        const pos = this.player.position;
        this.lastFlight = {
          from, to, seconds: tc.time, maxOffset: tc.maxOffset, fallback: e.fallback, fallbackReason: e.reason,
          landing: [pos.x, pos.y, pos.z],
        };
        if (this.waypoint === to) this.waypoint = null;
        if (!this.waypoint) {
          const x = this.extractionWorld && this.extractionWorld !== to ? this.extractionWorld : null;
          const h = x ? null : this.nearestHeart();
          this.guidance = x ? { target: x, seconds: GUIDANCE_SECONDS } : h ? { target: h.id, seconds: GUIDANCE_SECONDS } : null;
        }
        this.prepared = null;
        this.feedback.push({ type: 'land', to, position: v3(pos.x, pos.y, pos.z), up: v3(tc.route.landing.up.x, tc.route.landing.up.y, tc.route.landing.up.z), fallback: e.fallback });
        break;
      }
    }
  }

  /** Approach: build the destination view in the background (`now` = launch: finish it). */
  private prepare(id: WorldId, now = false): void {
    if (id === this.worldId) return;
    if (now) {
      this.prepared = id;
      this.hooks.prepareWorld(id);
      return;
    }
    if (this.prepared === id) return;
    this.prepared = id;
    if (this.hooks.prepareWorldSoon) this.hooks.prepareWorldSoon(id);
    else this.hooks.prepareWorld(id);
  }

  dispose(): void {
    for (const off of this.padUnregister) off();
    this.padUnregister = [];
  }
}
