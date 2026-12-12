/**
 * BeltBuilder — generates the seven worlds of a belt (spec §5.2 steps 3–8 per world, step 8
 * belt-wide) WITHOUT freezing the page: each world runs as a `generatePlanetSteps` generator and
 * `step(budgetMs)` advances the queue for at most ~budget milliseconds of work per frame. Tests
 * and synchronous callers use `finish()`. Pure data (no GPU); the render side observes
 * `onWorldReady` to build each world's distant view as soon as its data exists.
 *
 * Order: the start world first (normally passed in pre-generated), then the others by distance
 * from Safehaven so the worlds in the first view appear first.
 */
import type { WorldId } from '../config/world';
import type { BeltLayout, BeltWorldDef } from './BeltGenerator';
import { validateBeltWorlds } from './BeltValidator';
import { generatePlanetSteps, type PlanetData, type PlanetSpec } from './Planet';

/** PlanetSpec for one belt world (pads toward neighbours in link order; spawn view on S). */
export function worldSpec(def: BeltWorldDef): PlanetSpec {
  return {
    id: def.id,
    templateKey: def.key,
    role: def.role,
    name: def.name,
    radius: def.radius,
    seed: def.seed,
    center: def.center,
    padCount: def.links.length,
    padDirections: def.links.map((l) => l.launchDir),
    ...(def.arrivalDir ? { arrivalDir: def.arrivalDir } : {}),
    ...(def.viewDir ? { viewDir: def.viewDir } : {}),
  };
}

export interface BeltProgress {
  /** Worlds fully generated. */
  readonly completed: number;
  readonly total: number;
  /** Honest stage label for loading UI ("Generating Glass Reef (3/7)" / "Validating belt"). */
  readonly label: string;
  readonly done: boolean;
}

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Per-world listener. It may do its work right away, or return an iterator whose steps the
 * builder runs as separate time-sliced units (e.g. a distant view built piece by piece).
 */
export type WorldListener = (p: PlanetData) => Iterator<unknown> | void;

function drainSteps(it: Iterator<unknown> | void): void {
  if (it) while (!it.next().done) { /* run to completion */ }
}

/** One indivisible piece of builder work, with a label for the slice breakdown. */
interface WorkUnit {
  readonly label: string;
  run(): void;
}

export class BeltBuilder {
  readonly planets = new Map<WorldId, PlanetData>();
  /** Belt-wide validation issues (spec §5.2 step 8), available once done. */
  issues: readonly string[] = [];
  /** Busy generation time per world (ms, excludes time between frames). */
  readonly timings = new Map<WorldId, number>();
  /** Total busy time spent in `step`/`finish` (ms). */
  busyMs = 0;
  /** Longest single `step` slice (ms) — the worst frame hitch caused by generation. */
  longestSliceMs = 0;
  /** The most expensive single work unit seen (label + ms) — what bounds `longestSliceMs`. */
  worstUnit: { label: string; ms: number } = { label: '', ms: 0 };
  /** Per-label maximum unit cost (ms): generator steps, view builds, validation, final tasks. */
  readonly unitMaxMs = new Map<string, number>();
  /** Per-kind moving average of unit cost (ms) — the scheduling estimate. */
  private readonly unitAvgMs = new Map<string, number>();
  private readonly queue: BeltWorldDef[];
  private current: { def: BeltWorldDef; gen: Generator<void, PlanetData> } | null = null;
  /** Listener notifications and final tasks run as their own units (never stacked onto a generator step). */
  private readonly pending: WorkUnit[] = [];
  private readonly finals: WorkUnit[] = [];
  private finalsQueued = false;
  private validated = false;
  private complete = false;
  private readonly listeners: WorldListener[] = [];

  constructor(readonly layout: BeltLayout, pregenerated: readonly PlanetData[] = []) {
    for (const p of pregenerated) {
      this.planets.set(p.spec.id as WorldId, p);
      this.timings.set(p.spec.id as WorldId, p.timings.totalMs);
    }
    const s = layout.worlds.find((w) => w.id === 'S') as BeltWorldDef;
    this.queue = layout.worlds
      .filter((w) => !this.planets.has(w.id))
      .sort((a, b) => (a.id === 'S' ? -1 : b.id === 'S' ? 1 : dist(a, s) - dist(b, s)));
  }

  /**
   * Called once per world as soon as its data is complete (also, immediately, for worlds already
   * done). Each world × listener call is its own scheduled unit, so an expensive listener (the
   * distant-view build) never lands in the same slice as an expensive generator step.
   */
  onWorldReady(cb: WorldListener): void {
    this.listeners.push(cb);
    for (const p of this.planets.values()) drainSteps(cb(p));
  }

  /**
   * Work that must run once every world exists and the belt is validated (e.g. the network
   * strands), scheduled as its own unit inside the time-sliced `step` — `done` turns true only
   * after every final task ran.
   */
  onComplete(label: string, task: () => void): void {
    if (this.complete) {
      task();
      return;
    }
    this.finals.push({ label, run: task });
  }

  get done(): boolean {
    return this.complete;
  }

  get progress(): BeltProgress {
    const total = this.layout.worlds.length;
    const completed = this.planets.size;
    let label: string;
    if (this.complete) label = 'Belt ready';
    else if (this.validated) label = 'Growing the fungal network';
    else if (completed === total && !this.current && this.queue.length === 0) label = 'Validating transfer corridors';
    else {
      const next = this.current?.def ?? this.queue[0];
      label = `Generating ${next?.name ?? 'world'} (${Math.min(total, completed + 1)}/${total})`;
    }
    return { completed, total, label, done: this.complete };
  }

  /**
   * Advance generation for about `budgetMs` of work. A unit is only started when the slice has
   * room for it by the TYPICAL (moving-average) cost of that kind of unit; the first unit of a
   * slice always runs. A slice therefore overshoots the budget by at most one unit, and only when
   * that unit is unusually long (the worst unit is reported). Using the average rather than the
   * maximum keeps throughput up with small budgets: one 30 ms outlier must not throttle every
   * later slice to a single unit.
   * Returns true when everything is done.
   */
  step(budgetMs: number): boolean {
    if (this.complete) return true;
    const t0 = now();
    const deadline = t0 + budgetMs;
    let ran = 0;
    while (!this.complete) {
      const key = unitKey(this.nextLabel());
      if (ran > 0 && now() + (this.unitAvgMs.get(key) ?? 0) > deadline) break;
      this.advance();
      ran++;
      if (now() >= deadline) break;
    }
    const slice = now() - t0;
    this.busyMs += slice;
    this.longestSliceMs = Math.max(this.longestSliceMs, slice);
    return this.complete;
  }

  /** Complete all remaining work synchronously (tests, or when play must start now). */
  finish(): void {
    const t0 = now();
    while (!this.complete) this.advance();
    this.busyMs += now() - t0;
  }

  /**
   * A listener call as a unit; when it returns a step iterator, every further step is queued as
   * its own unit right behind it (ahead of other pending work, so a view completes in order).
   */
  private listenerUnit(label: string, call: () => Iterator<unknown> | void): WorkUnit {
    return {
      label,
      run: () => {
        const it = call();
        if (it) this.pending.unshift(this.iteratorUnit(`${label}+`, it));
      },
    };
  }

  private iteratorUnit(label: string, it: Iterator<unknown>): WorkUnit {
    return {
      label,
      run: () => {
        if (!it.next().done) this.pending.unshift(this.iteratorUnit(label, it));
      },
    };
  }

  private nextLabel(): string {
    const p = this.pending[0];
    if (p) return p.label;
    if (this.current) return `gen:${this.current.def.id}`;
    if (this.queue.length > 0) return 'gen:start';
    if (!this.validated) return 'validate';
    return this.finals[0]?.label ?? 'done';
  }

  private advance(): void {
    const label = this.nextLabel();
    const t0 = now();
    this.runUnit();
    const ms = now() - t0;
    const key = unitKey(label);
    if (ms > (this.unitMaxMs.get(key) ?? 0)) this.unitMaxMs.set(key, ms);
    const avg = this.unitAvgMs.get(key);
    this.unitAvgMs.set(key, avg === undefined ? ms : avg * 0.8 + ms * 0.2);
    if (key !== label && ms > (this.unitMaxMs.get(label) ?? 0)) this.unitMaxMs.set(label, ms);
    if (ms > this.worstUnit.ms) this.worstUnit = { label, ms };
  }

  private runUnit(): void {
    const p = this.pending.shift();
    if (p) {
      p.run();
      return;
    }
    if (!this.current) {
      const def = this.queue.shift();
      if (def) this.current = { def, gen: generatePlanetSteps(worldSpec(def)) };
    }
    if (this.current) {
      const r = this.current.gen.next();
      if (!r.done) return;
      const planet = r.value;
      const id = this.current.def.id;
      this.planets.set(id, planet);
      this.timings.set(id, planet.timings.totalMs);
      this.current = null;
      this.listeners.forEach((cb, i) => this.pending.push(this.listenerUnit(`ready:${i}`, () => cb(planet))));
      return;
    }
    if (!this.validated) {
      this.issues = validateBeltWorlds(this.layout, this.planets);
      this.validated = true;
      return;
    }
    if (!this.finalsQueued) {
      this.finalsQueued = true;
      this.pending.push(...this.finals.splice(0));
      if (this.pending.length > 0) return;
    }
    this.complete = true;
  }
}

/** Generator steps share one estimate (their cost depends on the step, not the world). */
function unitKey(label: string): string {
  return label.startsWith('gen:') ? 'gen' : label;
}

function dist(a: BeltWorldDef, b: BeltWorldDef): number {
  return Math.hypot(a.center.x - b.center.x, a.center.y - b.center.y, a.center.z - b.center.z);
}
