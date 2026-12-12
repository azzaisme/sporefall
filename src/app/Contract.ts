/**
 * Contract — the run's objective layer (spec §2.1, §2.4, §9, §10.3), pure: owns the HeartSystem and
 * the ExtractionSystem, turns their progress into the HUD objective (`RECOVER 3 CORES • 0/3` →
 * `FUNGAL HEARTS • n/3` + nearest-heart / beacon guidance), the narrative system messages, the
 * single centre interaction prompt, objective markers and the phase requests the app acts on
 * (`extraction` when the beacon is armed, `escape` when the shuttle is boarded).
 *
 * Tick order (inside `RunSession.tick`, after damage resolution — spec §14.4 step 5): a death this
 * tick is checked FIRST, so lethal damage always wins over a same-tick harvest / boarding.
 */
import { HEART, STORY } from '../config/hostility';
import type { DifficultyTuning } from '../config/difficulty';
import type { WorldId } from '../config/world';
import { v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { BeltLayout } from '../world/BeltGenerator';
import { hopCounts } from '../world/BeltRoutes';
import type { Interactables } from '../world/Interactables';
import type { PlanetData } from '../world/Planet';
import { BEACON_DIMENSIONS } from '../world/ContractSites';
import { ExtractionSystem, type ExtractionEvent } from './ExtractionSystem';
import type { Gameplay } from './Gameplay';
import { HeartSystem, waveSize, type HeartEvent } from './HeartSystem';

export type ContractEvent =
  | { readonly type: 'heart'; readonly ev: HeartEvent }
  | { readonly type: 'extraction'; readonly ev: ExtractionEvent }
  | { readonly type: 'story'; readonly text: string; readonly index: number };

export type PhaseRequest = 'extraction' | 'escape';

export interface ContractPrompt {
  readonly main: string;
  readonly sub: string;
  readonly kind: 'heart' | 'heartLocked' | 'abort' | 'channel' | 'beacon' | 'beaconOffline' | 'shuttle' | 'boarding';
  /** 0–1 progress (channel / boarding / arming) or null. */
  readonly progress: number | null;
}

export interface ContractObjective {
  readonly title: string;
  readonly detail: string;
  readonly hearts: number;
}

export interface ObjectiveMarker {
  readonly id: string;
  readonly label: string;
  readonly position: V3;
}

export interface ContractTickInput {
  readonly worldId: WorldId;
  readonly foot: ReadonlyV3;
  readonly eye: ReadonlyV3;
  readonly view: ReadonlyV3;
  readonly canAct: boolean;
  readonly dead: boolean;
  /** E pressed this tick and not consumed by a launch pad / terminal. */
  readonly interactPressed: boolean;
  readonly interactHeld: boolean;
  readonly fired: boolean;
  readonly damaged: boolean;
}

export interface ContractHooks {
  lockLaunch(key: string, reason: string): void;
  unlockLaunch(key: string): void;
  lockTerminals(locked: boolean): void;
  /** Nearest unharvested heart from the active world by jumps (travel guidance), or null. */
  nearestHeart(): { id: WorldId; jumps: number } | null;
}

export class Contract {
  readonly hearts: HeartSystem;
  readonly extraction: ExtractionSystem;
  readonly events: ContractEvent[] = [];
  /** Narrative messages shown so far (index into STORY.afterHeart). */
  readonly story: string[] = [];
  private readonly phaseRequests: PhaseRequest[] = [];
  private lastHarvests = 0;
  prompt: ContractPrompt | null = null;

  constructor(
    private readonly belt: BeltLayout,
    gameplay: Gameplay,
    interactables: Interactables,
    readonly difficulty: DifficultyTuning,
    seed: number,
    private readonly hooks: ContractHooks,
  ) {
    this.hearts = new HeartSystem(gameplay, interactables, difficulty, seed, hooks);
    this.extraction = new ExtractionSystem(gameplay, interactables, difficulty, hooks);
  }

  /** A world finished generating (heart / beacon sites). */
  addWorld(planet: PlanetData): void {
    this.hearts.addWorld(planet);
    this.extraction.addWorld(planet);
  }

  get harvested(): number {
    return this.hearts.harvestedCount;
  }

  /** App: take the pending phase requests (once). */
  takePhaseRequests(out: PhaseRequest[] = []): PhaseRequest[] {
    for (const r of this.phaseRequests) out.push(r);
    this.phaseRequests.length = 0;
    return out;
  }

  tick(dt: number, inp: ContractTickInput): void {
    // Lethal damage this tick wins: no harvest / beacon / boarding progress for a dead player.
    const dead = inp.dead;
    const canAct = inp.canAct && !dead;
    const interactPressed = inp.interactPressed && canAct;
    const interactHeld = inp.interactHeld && canAct;
    this.hearts.tick(dt, { worldId: inp.worldId, foot: inp.foot, eye: inp.eye, view: inp.view, canAct, interactPressed: interactPressed && !this.extraction.nearBeacon, interactHeld, fired: inp.fired, damaged: inp.damaged });
    const ex = this.extraction;
    const before = ex.status;
    ex.tick(dt, { worldId: inp.worldId, foot: inp.foot, eye: inp.eye, view: inp.view, canAct, interactPressed, damaged: inp.damaged, dead });
    if (before !== 'arming' && ex.status === 'arming') this.phaseRequests.push('extraction');
    if (!dead && ex.boardingDue && ex.completeBoarding()) this.phaseRequests.push('escape');
    // Harvest count → narrative + beacon activation.
    const n = this.hearts.harvestedCount;
    while (this.lastHarvests < n) {
      const i = this.lastHarvests++;
      const text = STORY.afterHeart[i] ?? '';
      if (text) {
        this.story.push(text);
        this.events.push({ type: 'story', text, index: i });
      }
      if (i === 2) ex.activate();
    }
    for (const e of this.hearts.events) this.events.push({ type: 'heart', ev: e });
    this.hearts.events.length = 0;
    for (const e of ex.events) this.events.push({ type: 'extraction', ev: e });
    ex.events.length = 0;
    if (this.events.length > 256) this.events.splice(0, this.events.length - 256);
    this.prompt = this.computePrompt(inp.worldId);
  }

  // ---------------------------------------------------------------- HUD data

  /** HUD objective block (spec §2.1 wording, always heart count + guidance). */
  objective(worldId: WorldId, inFlight: boolean): ContractObjective {
    const n = this.hearts.harvestedCount;
    const title = n === 0 ? `${STORY.objectiveCores} • 0/3` : `${STORY.objectiveHearts} • ${n}/3`;
    const name = (id: WorldId) => this.belt.worlds.find((w) => w.id === id)?.name.toUpperCase() ?? id;
    const ex = this.extraction;
    let detail = '';
    if (ex.active) {
      const xid = ex.worldId;
      switch (ex.status) {
        case 'ready':
          if (xid && xid === worldId && !inFlight) detail = 'ACTIVATE THE EXTRACTION BEACON';
          else if (xid) {
            const j = hopCounts(this.belt, worldId).get(xid);
            detail = `EXTRACTION BEACON ACTIVE: ${name(xid)}${j !== undefined ? ` — ${j} JUMP${j === 1 ? '' : 'S'}` : ''}`;
          }
          break;
        case 'arming': detail = 'CALLING THE SHUTTLE…'; break;
        case 'holdout': detail = `SURVIVE — EXTRACTION IN ${Math.ceil(ex.countdown)}s`; break;
        case 'open': detail = 'SHUTTLE DOWN — BOARD THE SHUTTLE'; break;
        case 'boarding': detail = 'BOARDING…'; break;
        case 'boarded': detail = 'EXTRACTED'; break;
        default: break;
      }
      return { title, detail, hearts: n };
    }
    const here = this.hearts.hearts.get(worldId);
    if (here && !here.state.harvested && !inFlight) {
      const s = here.state;
      const enc = this.hearts.encounter;
      if (s.encounterStatus === 'shielded') {
        const cut = (s.tendrilsDestroyed[0] ? 1 : 0) + (s.tendrilsDestroyed[1] ? 1 : 0);
        detail = `HEART SHIELDED — CUT THE TENDRILS ${cut}/2`;
      } else if (s.encounterStatus === 'exposed') detail = 'HEART EXPOSED — BEGIN EXTRACTION AT THE CORE';
      else if (enc && enc.heart === here) {
        if (enc.stage === 'channel') detail = 'WAVES CLEARED — HOLD E AT THE HEART';
        else {
          const rem = this.hearts.waveRemaining;
          detail = enc.stage === 'telegraph' ? `WAVE ${enc.wave + 1}/${enc.waves.length} INCOMING` : enc.stage === 'interval' ? `WAVE ${enc.wave + 1}/${enc.waves.length} CLEARED` : `DEFEND THE HARVEST — WAVE ${enc.wave + 1}/${enc.waves.length} · ${rem} LEFT`;
        }
      }
      return { title, detail, hearts: n };
    }
    const h = this.hooks.nearestHeart();
    detail = h ? `NEAREST HEART: ${name(h.id)} — ${h.jumps} JUMP${h.jumps === 1 ? '' : 'S'}` : '';
    return { title, detail, hearts: n };
  }

  /** Objective markers for the active world (heart until harvested, beacon, shuttle). */
  markers(worldId: WorldId): ObjectiveMarker[] {
    const out: ObjectiveMarker[] = [];
    const h = this.hearts.hearts.get(worldId);
    if (h && !h.state.harvested) {
      const s = h.state.encounterStatus;
      const label = s === 'shielded' ? 'FUNGAL HEART · SHIELDED' : s === 'exposed' ? 'FUNGAL HEART · EXPOSED' : s === 'channel' ? 'FUNGAL HEART · HARVEST' : 'FUNGAL HEART';
      const f = h.frame;
      out.push({ id: `heart-${worldId}`, label, position: v3(f.base.x + f.up.x * 3.6, f.base.y + f.up.y * 3.6, f.base.z + f.up.z * 3.6) });
    }
    const ex = this.extraction;
    const b = ex.beacon;
    if (b && ex.worldId === worldId && ex.active && ex.status !== 'boarded') {
      if (ex.status === 'open' || ex.status === 'boarding') {
        out.push({ id: 'shuttle', label: 'SHUTTLE', position: v3(b.rampFoot.x + b.landingUp.x * 1.6, b.rampFoot.y + b.landingUp.y * 1.6, b.rampFoot.z + b.landingUp.z * 1.6) });
      } else out.push({ id: 'beacon', label: ex.status === 'ready' ? 'EXTRACTION BEACON' : 'LANDING ZONE', position: v3(b.base.x + b.up.x * 5, b.base.y + b.up.y * 5, b.base.z + b.up.z * 5) });
    }
    return out;
  }

  private computePrompt(worldId: WorldId): ContractPrompt | null {
    const ex = this.extraction;
    if (ex.worldId === worldId) {
      if (ex.status === 'boarding') return { main: 'BOARDING…', sub: 'STAY ON THE RAMP · DAMAGE INTERRUPTS', kind: 'boarding', progress: 1 - Math.max(0, ex.timer) / 1 };
      if (ex.status === 'open' && ex.nearShuttle) return { main: 'E — BOARD SHUTTLE', sub: 'LAST LIGHT EXTRACTION · 1 s BOARDING', kind: 'shuttle', progress: null };
      if (ex.nearBeacon) {
        if (ex.status === 'dormant') return { main: 'BEACON OFFLINE', sub: `HARVEST ALL THREE HEARTS FIRST · ${this.hearts.harvestedCount}/3`, kind: 'beaconOffline', progress: null };
        if (ex.status === 'ready') return { main: 'E — ACTIVATE EXTRACTION BEACON', sub: `CALLS THE SHUTTLE · SURVIVE ${Math.round(ex.holdoutSeconds)} s · NO TRAVEL UNTIL EXTRACTED`, kind: 'beacon', progress: null };
        if (ex.status === 'arming') return { main: 'TRANSMITTING…', sub: 'LAST LIGHT // SHUTTLE REQUESTED', kind: 'beacon', progress: 1 - Math.max(0, ex.timer) / 2 };
      }
    }
    const hs = this.hearts;
    const rec = hs.nearHeart;
    if (!rec) return null;
    const s = rec.state;
    const enc = hs.encounter;
    if (s.encounterStatus === 'shielded') {
      const cut = (s.tendrilsDestroyed[0] ? 1 : 0) + (s.tendrilsDestroyed[1] ? 1 : 0);
      return { main: 'HEART SHIELDED', sub: `CUT BOTH SHIELD TENDRILS · ${cut}/2 SEVERED`, kind: 'heartLocked', progress: null };
    }
    if (s.encounterStatus === 'exposed') {
      const ordinal = Math.min(2, hs.harvestedCount);
      return { main: 'E — BEGIN EXTRACTION', sub: `HEART ${ordinal + 1} OF 3 · WAVES WILL DEFEND IT · LAUNCH LOCKED UNTIL HARVEST OR ABORT`, kind: 'heart', progress: null };
    }
    if (enc && enc.heart === rec) {
      if (enc.stage === 'channel') {
        const p = enc.channel / HEART.channelSeconds;
        return { main: p > 0 ? `EXTRACTING CORE ${Math.round(p * 100)}%` : 'HOLD E — HARVEST CORE', sub: 'HOLD STILL · MOVING, FIRING OR DAMAGE RESETS', kind: 'channel', progress: p > 0 ? p : null };
      }
      if (hs.abortConfirm > 0) return { main: 'E AGAIN — CONFIRM ABORT HARVEST', sub: 'WAVES RESET · CUT TENDRILS STAY CUT · LAUNCH UNLOCKS', kind: 'abort', progress: null };
      const total = enc.waves.length;
      const left = enc.stage === 'fighting' ? `${hs.waveRemaining} LEFT` : enc.stage === 'telegraph' ? `${waveSize(enc.waves[enc.wave]!)} INCOMING` : 'NEXT WAVE';
      return { main: 'E — ABORT HARVEST', sub: `WAVE ${enc.wave + 1}/${total} · ${left}`, kind: 'abort', progress: null };
    }
    return null;
  }

  /** Beacon interaction range helper for markers / tests. */
  static readonly beaconRange = BEACON_DIMENSIONS.interactRange;

  dispose(): void {
    this.hearts.dispose();
    this.extraction.dispose();
  }
}
