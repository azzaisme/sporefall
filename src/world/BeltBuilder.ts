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
  private readonly queue: BeltWorldDef[];
  private current: { def: BeltWorldDef; gen: Generator<void, PlanetData> } | null = null;
  private validated = false;
  private readonly listeners: ((p: PlanetData) => void)[] = [];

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

  /** Called once per world as soon as its data is complete (also for worlds already done). */
  onWorldReady(cb: (p: PlanetData) => void): void {
    this.listeners.push(cb);
    for (const p of this.planets.values()) cb(p);
  }

  get done(): boolean {
    return this.validated;
  }

  get progress(): BeltProgress {
    const total = this.layout.worlds.length;
    const completed = this.planets.size;
    let label: string;
    if (this.validated) label = 'Belt ready';
    else if (completed === total) label = 'Validating transfer corridors';
    else {
      const next = this.current?.def ?? this.queue[0];
      label = `Generating ${next?.name ?? 'world'} (${completed + 1}/${total})`;
    }
    return { completed, total, label, done: this.validated };
  }

  /** Advance generation for about `budgetMs` of work. Returns true when everything is done. */
  step(budgetMs: number): boolean {
    if (this.validated) return true;
    const t0 = now();
    const deadline = t0 + budgetMs;
    while (!this.validated && now() < deadline) this.advance();
    const slice = now() - t0;
    this.busyMs += slice;
    this.longestSliceMs = Math.max(this.longestSliceMs, slice);
    return this.validated;
  }

  /** Complete all remaining work synchronously (tests, or when play must start now). */
  finish(): void {
    const t0 = now();
    while (!this.validated) this.advance();
    this.busyMs += now() - t0;
  }

  private advance(): void {
    if (!this.current) {
      const def = this.queue.shift();
      if (!def) {
        this.issues = validateBeltWorlds(this.layout, this.planets);
        this.validated = true;
        return;
      }
      this.current = { def, gen: generatePlanetSteps(worldSpec(def)) };
    }
    const r = this.current.gen.next();
    if (!r.done) return;
    const planet = r.value;
    this.planets.set(this.current.def.id, planet);
    this.timings.set(this.current.def.id, planet.timings.totalMs);
    this.current = null;
    for (const cb of this.listeners) cb(planet);
  }
}

function dist(a: BeltWorldDef, b: BeltWorldDef): number {
  return Math.hypot(a.center.x - b.center.x, a.center.y - b.center.y, a.center.z - b.center.z);
}
