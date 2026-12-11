/**
 * RunSession — owns everything that belongs to a single run (spec §14.3): entities, systems,
 * subscriptions, the active clock and run configuration. `dispose()` tears all of it down so a
 * restart can never leave duplicate loops, listeners, entities or stale callbacks behind.
 *
 * Chunk 02: the run owns one real generated planet (Safehaven) via `RunWorld`, viewed through the
 * TEMPORARY survey camera until chunk 03 adds the radial player controller.
 */
import type { AppBase } from 'playcanvas';
import type { DifficultyId } from '../config/difficulty';
import type { EventBus, EventScope } from './EventBus';
import type { GameEvents } from './events';
import type { InputSnapshot } from './InputState';
import { ResourceScope } from './ResourceScope';
import type { Settings } from './SettingsStore';
import { RunWorld } from '../scene/RunWorld';

export interface RunConfig {
  readonly seed: number;
  readonly seedLabel: string;
  readonly difficulty: DifficultyId;
}

export interface ViewState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  fov: number;
  up: [number, number, number];
  heading: [number, number, number];
  altitude: number;
}

export interface WorldState {
  id: string;
  name: string;
  seed: number;
  radius: number;
  deposits: number;
  solidProps: number;
  decor: number;
  anchors: number;
  reserved: number;
  navNodes: number;
  navMain: number;
  valid: boolean;
  generationMs: number;
  terrainTriangles: number;
  propTriangles: number;
  instanceGroups: number;
  highLod: boolean;
}

export const runSessionStats = {
  created: 0,
  disposed: 0,
  get live(): number {
    return this.created - this.disposed;
  },
};

export class RunSession {
  readonly id: number;
  readonly scope: ResourceScope;
  readonly events: EventScope<GameEvents>;
  /** Active run time: advances only inside fixed simulation steps (excludes pause/menus/briefing). */
  activeSeconds = 0;
  ticks = 0;
  private disposed = false;
  readonly world: RunWorld;
  private look = { sensitivity: 1, invertY: false };

  constructor(
    app: AppBase,
    bus: EventBus<GameEvents>,
    readonly config: RunConfig,
    settings: Readonly<Settings>,
  ) {
    runSessionStats.created++;
    this.id = runSessionStats.created;
    this.scope = new ResourceScope(`run-${this.id}`);
    this.events = bus.scope();
    this.scope.add(this.events);
    this.world = new RunWorld(app, this.scope, config.seed);
    this.applySettings(settings);
    this.setCameraActive(false);
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  get camera() {
    return this.world.camera;
  }

  /** Snapshot of the (temporary survey) camera state for tests/diagnostics. */
  get viewState(): ViewState {
    const s = this.world.survey;
    const p = s.position;
    return {
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: s.yaw,
      pitch: s.pitch,
      fov: s.camera.camera?.fov ?? 0,
      up: [s.up.x, s.up.y, s.up.z],
      heading: [s.heading.x, s.heading.y, s.heading.z],
      altitude: s.altitude,
    };
  }

  /** Read-only summary of the generated world for tests/diagnostics. */
  get worldState(): WorldState {
    const pl = this.world.planet;
    const props = pl.layout.props;
    const v = this.world.view.stats;
    return {
      id: pl.spec.id,
      name: pl.spec.name,
      seed: pl.spec.seed,
      radius: pl.spec.radius,
      deposits: props.filter((p) => p.category === 'deposit').length,
      solidProps: props.filter((p) => p.solid).length,
      decor: props.filter((p) => p.category === 'decor').length,
      anchors: pl.layout.anchors.length,
      reserved: pl.layout.reserved.length,
      navNodes: pl.nav.nodeCount,
      navMain: pl.nav.mainComponentSize,
      valid: pl.validation.ok,
      generationMs: Math.round(pl.timings.totalMs),
      terrainTriangles: v.terrainTrianglesHigh,
      propTriangles: v.propTriangles,
      instanceGroups: v.instanceGroups,
      highLod: this.world.view.usingHighLod,
    };
  }

  applySettings(s: Readonly<Settings>): void {
    this.look = { sensitivity: s.sensitivity, invertY: s.invertY };
    this.world.setFov(s.fov);
  }

  setCameraActive(active: boolean): void {
    this.world.setActive(active);
  }

  /** One fixed simulation step (spec §14.4 order; M1: survey camera over the real world). */
  tick(dt: number, input: InputSnapshot): void {
    if (this.disposed) throw new Error(`RunSession ${this.id} ticked after dispose`);
    this.world.tick(dt, input, this.look);
    this.ticks++;
    this.activeSeconds += dt;
    this.events.emit('simTick', { sessionId: this.id, tick: this.ticks, activeSeconds: this.activeSeconds });
  }

  render(alpha: number): void {
    if (this.disposed) return;
    this.world.render(alpha);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    runSessionStats.disposed++;
    this.world.setActive(false); // restores global scene ambient
    this.scope.dispose();
  }
}
