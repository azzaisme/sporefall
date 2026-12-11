/**
 * RunSession — owns everything that belongs to a single run (spec §14.3): entities, systems,
 * subscriptions, the active clock and run configuration. `dispose()` tears all of it down so a
 * restart can never leave duplicate loops, listeners, entities or stale callbacks behind.
 *
 * In M0 the only gameplay content is the TEMPORARY TempPlayScene (replaced by chunks 02/03).
 */
import type { AppBase } from 'playcanvas';
import type { DifficultyId } from '../config/difficulty';
import type { EventBus, EventScope } from './EventBus';
import type { GameEvents } from './events';
import type { InputSnapshot } from './InputState';
import { ResourceScope } from './ResourceScope';
import type { Settings } from './SettingsStore';
import { TempPlayScene } from '../scene/TempPlayScene';

export interface RunConfig {
  readonly seed: number;
  readonly seedLabel: string;
  readonly difficulty: DifficultyId;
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
  private readonly scene: TempPlayScene;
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
    this.scene = new TempPlayScene(app, this.scope);
    this.applySettings(settings);
    this.setCameraActive(false);
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  get camera() {
    return this.scene.camera;
  }

  /** Snapshot of the temporary camera state for tests/diagnostics. */
  get viewState(): { x: number; y: number; z: number; yaw: number; pitch: number; fov: number } {
    const p = this.scene.position;
    return { x: p.x, y: p.y, z: p.z, yaw: this.scene.yaw, pitch: this.scene.pitch, fov: this.scene.camera.camera?.fov ?? 0 };
  }

  applySettings(s: Readonly<Settings>): void {
    this.look = { sensitivity: s.sensitivity, invertY: s.invertY };
    this.scene.setFov(s.fov);
  }

  setCameraActive(active: boolean): void {
    this.scene.setActive(active);
  }

  /** One fixed simulation step (spec §14.4 order; only the temp scene exists in M0). */
  tick(dt: number, input: InputSnapshot): void {
    if (this.disposed) throw new Error(`RunSession ${this.id} ticked after dispose`);
    this.scene.tick(dt, input, this.look);
    this.ticks++;
    this.activeSeconds += dt;
    this.events.emit('simTick', { sessionId: this.id, tick: this.ticks, activeSeconds: this.activeSeconds });
  }

  render(alpha: number): void {
    if (this.disposed) return;
    this.scene.render(alpha);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    runSessionStats.disposed++;
    this.scope.dispose();
  }
}
