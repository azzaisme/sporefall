/**
 * RunSession — owns everything that belongs to a single run (spec §14.3): entities, systems,
 * subscriptions, the active clock and run configuration. `dispose()` tears all of it down so a
 * restart can never leave duplicate loops, listeners, entities or stale callbacks behind.
 *
 * Chunk 03: the run owns the generated Safehaven (`RunWorld`), the radial `PlayerController`
 * (authoritative movement), `PlayerVitals` (health/shield) and the first-person camera/viewmodel.
 */
import type { AppBase } from 'playcanvas';
import { DIFFICULTIES, type DifficultyId } from '../config/difficulty';
import type { EventBus, EventScope } from './EventBus';
import type { GameEvents } from './events';
import type { InputSnapshot } from './InputState';
import { ResourceScope } from './ResourceScope';
import type { Settings } from './SettingsStore';
import { emptyIntent, PlayerController, type MotionMode, type PlayerSnapshot } from '../player/PlayerController';
import { intentFromInput, type LookSettings } from '../player/PlayerInput';
import { PlayerVitals } from '../player/PlayerVitals';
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
  /** Camera (eye) height above the terrain directly below it. */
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

export interface PlayerState extends PlayerSnapshot {
  health: number;
  maxHealth: number;
  shield: number;
  maxShield: number;
  dead: boolean;
  shieldRegenerating: boolean;
  mining: boolean;
  sprintMode: 'hold' | 'toggle';
  camera: { bob: number; dip: number; shake: number; overridden: boolean };
  viewmodel: { visible: boolean; triangles: number; recoil: number; landing: number; sway: number; stride: number };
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
  readonly player: PlayerController;
  readonly vitals: PlayerVitals;
  private look: LookSettings = { sensitivity: 1, invertY: false };
  private readonly intent = emptyIntent();
  /** Smoothed look rates (rad/s) for viewmodel sway. */
  private yawRate = 0;
  private pitchRate = 0;
  /** Look deltas (radians) accumulated by ticks since the last rendered frame. */
  private yawAccum = 0;
  private pitchAccum = 0;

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

    const planet = this.world.planet;
    this.player = new PlayerController({ id: planet.spec.id, collision: planet.collision });
    this.player.spawn(this.world.spawnFoot(), planet.layout.spawn.forward, -0.08);
    this.player.listener = {
      onLand: (speed) => {
        this.world.camera.landingImpulse(speed);
        this.world.viewmodel.landingImpulse(speed);
      },
    };
    this.vitals = PlayerVitals.forDifficulty(DIFFICULTIES[config.difficulty]);
    this.scope.add(this.vitals.onDeath((source) => this.events.emit('playerDied', { sessionId: this.id, source })));
    this.scope.add(() => (this.player.listener = null));

    this.applySettings(settings);
    this.world.render(this.player, 1, 0, { yawRate: 0, pitchRate: 0 });
    this.setCameraActive(false);
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  get camera() {
    return this.world.camera.entity;
  }

  /** Snapshot of the first-person view for tests/diagnostics. */
  get viewState(): ViewState {
    const cam = this.world.camera.state;
    const p = this.player;
    const up = p.frame.up({ x: 0, y: 0, z: 0 });
    const f = p.frame.forward({ x: 0, y: 0, z: 0 });
    return {
      x: cam.x,
      y: cam.y,
      z: cam.z,
      yaw: p.yawTotal,
      pitch: p.frame.pitch,
      fov: cam.fov,
      up: [up.x, up.y, up.z],
      heading: [f.x, f.y, f.z],
      altitude: this.world.planet.collision.terrainHeightAbove({ x: cam.x, y: cam.y, z: cam.z }),
    };
  }

  /** Read-only player snapshot (movement + vitals + presentation) for tests/diagnostics/HUD. */
  get playerState(): PlayerState {
    const v = this.vitals;
    const cam = this.world.camera.state;
    const vm = this.world.viewmodel;
    const vs = vm.state;
    return {
      ...this.player.snapshot(),
      health: v.health,
      maxHealth: v.maxHealth,
      shield: v.shield,
      maxShield: v.maxShield,
      dead: v.dead,
      shieldRegenerating: v.shieldRegenerating,
      mining: this.player.mining,
      sprintMode: this.player.sprintMode,
      camera: { bob: cam.bob, dip: cam.dip, shake: cam.shake, overridden: cam.overridden },
      viewmodel: { visible: vm.visible, triangles: vm.triangleCount, recoil: vs.recoil, landing: vs.landing, sway: vs.sway, stride: vs.stride },
    };
  }

  get motionMode(): MotionMode {
    return this.player.mode;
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
    this.world.setFx({ reducedMotion: s.reducedMotion, headBob: s.headBob, cameraShake: s.cameraShake });
    this.player.sprintMode = s.sprintMode;
  }

  setCameraActive(active: boolean): void {
    this.world.setActive(active);
  }

  /** One fixed simulation step (spec §14.4 order: player movement/orientation, then vitals). */
  tick(dt: number, input: InputSnapshot): void {
    if (this.disposed) throw new Error(`RunSession ${this.id} ticked after dispose`);
    const intent = intentFromInput(input, this.look, this.intent);
    if (this.vitals.dead) {
      // No new player actions once dead (defeat flow arrives in chunk 10): keep looking only.
      intent.moveX = 0;
      intent.moveY = 0;
      intent.jumpPressed = false;
      intent.dashPressed = false;
    }
    this.player.tick(intent, dt);
    this.yawAccum += intent.yawDelta;
    this.pitchAccum += intent.pitchDelta;
    this.vitals.tick(dt);
    this.ticks++;
    this.activeSeconds += dt;
    this.events.emit('simTick', { sessionId: this.id, tick: this.ticks, activeSeconds: this.activeSeconds });
  }

  /** Render: `alpha` interpolates sim states; `dt` is real frame time while simulating, else 0. */
  render(alpha: number, dt = 0): void {
    if (this.disposed) return;
    if (dt > 0) {
      const k = Math.min(1, dt * 12);
      this.yawRate += (this.yawAccum / dt - this.yawRate) * k;
      this.pitchRate += (this.pitchAccum / dt - this.pitchRate) * k;
      this.yawAccum = 0;
      this.pitchAccum = 0;
    }
    this.world.render(this.player, alpha, dt, { yawRate: this.yawRate, pitchRate: this.pitchRate });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    runSessionStats.disposed++;
    this.world.setActive(false); // restores global scene ambient
    this.scope.dispose();
  }
}

