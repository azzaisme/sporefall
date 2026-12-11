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
import type { AudioManager } from '../audio/AudioManager';
import { GameAudio } from '../audio/GameAudio';
import { Gameplay, type FeedbackEvent, type GameplayState } from './Gameplay';
import { v3 } from '../math/vec3';
import type { EnemyId } from '../config/enemies';
import { bodyPoint } from '../combat/EnemyFactory';
import { generateBelt, type BeltLayout, type BeltWorldDef } from '../world/BeltGenerator';
import { BeltBuilder, worldSpec, type BeltProgress } from '../world/BeltBuilder';
import { generatePlanet } from '../world/Planet';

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

export interface BeltWorldState {
  id: string;
  name: string;
  role: string;
  radius: number;
  center: [number, number, number];
  neighbors: string[];
  generated: boolean;
  valid: boolean;
  generationMs: number;
  view: 'full' | 'distant' | 'hidden';
  pads: number;
  landings: number;
}

export interface BeltState {
  seed: number;
  version: number;
  attempts: number;
  usedFallback: boolean;
  ready: boolean;
  progress: BeltProgress;
  activeWorldId: string;
  issues: string[];
  generationMs: number;
  longestSliceMs: number;
  worlds: BeltWorldState[];
  edges: { id: string; a: string; b: string; length: number; corridorMargin: number }[];
  firstView: { id: string; elevationDeg: number; azimuthDeg: number; distance: number }[];
  render: RunWorld['beltStats'];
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
  viewmodel: { visible: boolean; triangles: number; recoil: number; landing: number; sway: number; stride: number; reload: number | null; swap: number; mining: number };
}

/** Feedback the HUD consumes (hit markers, rewards, numbers, damage indicators, markers). */
const HUD_EVENTS: ReadonlySet<FeedbackEvent['type']> = new Set(['hitMarker', 'pickupCollected', 'shot', 'dryFire', 'enemy', 'playerDamaged', 'depositShatter', 'killReward', 'shieldRegen']);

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
  readonly belt: BeltLayout;
  readonly builder: BeltBuilder;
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
  readonly gameplay: Gameplay;
  private readonly sound: GameAudio | null;
  /** Feedback produced by ticks since the last render (consumed once by VFX/audio). */
  private readonly pending: FeedbackEvent[] = [];
  /** HUD-facing feedback (hit markers, rewards) since the UI last drained it. */
  private readonly hudQueue: FeedbackEvent[] = [];
  private suspended = false;

  constructor(
    app: AppBase,
    bus: EventBus<GameEvents>,
    readonly config: RunConfig,
    settings: Readonly<Settings>,
    private readonly audio: AudioManager | null = null,
  ) {
    runSessionStats.created++;
    this.id = runSessionStats.created;
    this.scope = new ResourceScope(`run-${this.id}`);
    this.events = bus.scope();
    this.scope.add(this.events);
    // Belt (spec §5.1–5.2): graph + centres are cheap and synchronous; the start world is
    // generated now (needed for the spawn), the other six are generated across frames by the
    // BeltBuilder (`advanceGeneration`) and always complete before simulation starts.
    this.belt = generateBelt(config.seed);
    const startDef = this.belt.worlds.find((w) => w.id === 'S') as BeltWorldDef;
    const start = generatePlanet(worldSpec(startDef));
    this.builder = new BeltBuilder(this.belt, [start]);
    this.world = new RunWorld(app, this.scope, config.seed, this.belt, start);
    this.builder.onWorldReady((p) => this.world.addPlanet(p));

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

    this.gameplay = new Gameplay(planet, this.player, this.vitals, config.seed, DIFFICULTIES[config.difficulty]);
    this.world.attachGameplay(this.gameplay);
    this.scope.add(this.gameplay.onDepositDepleted((d) => this.events.emit('depositDepleted', { sessionId: this.id, ...d })));
    this.sound = audio ? new GameAudio(audio) : null;
    this.scope.add(() => {
      this.sound?.stop();
      this.audio?.stopAll();
    });

    this.applySettings(settings);
    this.world.render(this.player, 1, 0, { yawRate: 0, pitchRate: 0 });
    this.setCameraActive(false);
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  /** True once all seven worlds are generated, validated and visible. */
  get beltReady(): boolean {
    return this.builder.done && this.world.network !== null;
  }

  get generationProgress(): BeltProgress {
    return this.builder.progress;
  }

  /** Advance belt generation by about `budgetMs` of work (called once per frame until ready). */
  advanceGeneration(budgetMs: number): boolean {
    if (this.disposed) return false;
    if (this.builder.step(budgetMs)) this.onBeltComplete();
    return this.beltReady;
  }

  /** Complete belt generation synchronously (play is about to start). */
  finishGeneration(): void {
    if (this.disposed || this.beltReady) return;
    this.builder.finish();
    this.onBeltComplete();
  }

  private onBeltComplete(): void {
    if (this.world.network) return;
    this.world.buildNetwork();
    if (this.builder.issues.length > 0) console.warn(`[belt] seed ${this.belt.seed}: ${this.builder.issues.length} validation issue(s)\n  ${this.builder.issues.join('\n  ')}`);
  }

  /** Read-only belt snapshot (tests, diagnostics, chunk 07's map). */
  get beltState(): BeltState {
    const b = this.belt;
    const stats = this.world.beltStats;
    return {
      seed: b.seed,
      version: b.version,
      attempts: b.attempts,
      usedFallback: b.usedFallback,
      ready: this.beltReady,
      progress: this.builder.progress,
      activeWorldId: this.world.activeId,
      issues: this.builder.issues.slice(),
      generationMs: Math.round(this.builder.busyMs),
      longestSliceMs: Math.round(this.builder.longestSliceMs),
      worlds: b.worlds.map((w) => {
        const body = this.world.bodies.get(w.id);
        const p = body?.planet ?? null;
        return {
          id: w.id,
          name: w.name,
          role: w.role,
          radius: w.radius,
          center: [w.center.x, w.center.y, w.center.z] as [number, number, number],
          neighbors: w.neighbors.slice(),
          generated: p !== null,
          valid: p?.validation.ok ?? false,
          generationMs: Math.round(this.builder.timings.get(w.id) ?? 0),
          view: body?.near?.root.enabled ? 'full' : body?.far?.visible ? 'distant' : 'hidden',
          pads: p ? p.layout.reserved.filter((r) => r.kind === 'pad').length : 0,
          landings: p ? p.layout.reserved.filter((r) => r.kind === 'landing').length : 0,
        };
      }),
      edges: b.edges.map((e) => ({ id: e.id, a: e.a, b: e.b, length: e.length, corridorMargin: e.corridorMargin })),
      firstView: b.spawnView.visible.map((v) => ({ id: v.id, elevationDeg: v.elevationDeg, azimuthDeg: v.azimuthDeg, distance: v.distance })),
      render: stats,
    };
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
      viewmodel: { visible: vm.visible, triangles: vm.triangleCount, recoil: vs.recoil, landing: vs.landing, sway: vs.sway, stride: vs.stride, reload: vs.reload, swap: vs.swap, mining: vs.mining },
    };
  }

  /** Weapons / mining / economy snapshot (tests, diagnostics, HUD). */
  get gameplayState(): GameplayState & { fx: (NonNullable<RunWorld['fx']>['stats'] & NonNullable<RunWorld['fx']>['muzzleInfo']) | null; depositView: { entities: number; cracked: number } | null } {
    return { ...this.gameplay.state, fx: this.world.fx ? { ...this.world.fx.stats, ...this.world.fx.muzzleInfo } : null, depositView: this.world.deposits?.stats ?? null };
  }

  /**
   * Scenario setup (test hooks only): place the player on the surface `distance` metres from a
   * deposit (nearest live one by default) and aim at its core. Gameplay then runs normally.
   */
  scenarioApproachDeposit(id: string | null, distance: number): { id: string; distance: number } | null {
    const deps = this.gameplay.deposits.deposits.filter((d) => !d.depleted && (id === null || d.id === id));
    if (deps.length === 0) return null;
    const eye = this.player.eye;
    deps.sort((a, b) => Math.hypot(a.centre.x - eye.x, a.centre.y - eye.y, a.centre.z - eye.z) - Math.hypot(b.centre.x - eye.x, b.centre.y - eye.y, b.centre.z - eye.z));
    const d = deps[0]!;
    const C = this.world.planet.collision;
    // Walk along the surface from the deposit toward the player's side until `distance` is reached.
    const dir = v3(eye.x - d.base.x, eye.y - d.base.y, eye.z - d.base.z);
    const k = dir.x * d.up.x + dir.y * d.up.y + dir.z * d.up.z;
    dir.x -= d.up.x * k; dir.y -= d.up.y * k; dir.z -= d.up.z * k;
    const l = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const foot = v3(d.base.x + (dir.x / l) * distance + d.up.x * 1.5, d.base.y + (dir.y / l) * distance + d.up.y * 1.5, d.base.z + (dir.z / l) * distance + d.up.z * 1.5);
    C.surfacePointBelow(foot, foot);
    this.player.spawn(foot, v3(-dir.x, -dir.y, -dir.z));
    const aim = v3(d.base.x + d.up.x * Math.min(0.45, d.height * 0.35), d.base.y + d.up.y * Math.min(0.45, d.height * 0.35), d.base.z + d.up.z * Math.min(0.45, d.height * 0.35));
    this.player.lookAt(aim);
    return { id: d.id, distance: Math.hypot(aim.x - this.player.eye.x, aim.y - this.player.eye.y, aim.z - this.player.eye.z) };
  }

  /**
   * Scenario setup (test hooks only): spawn a creature on the surface `distance` m ahead of the
   * player (offset sideways by `lateral` m). It then runs the real AI. Returns its id.
   */
  scenarioSpawnEnemy(species: EnemyId, distance: number, o: { lateral?: number; emerge?: boolean; aggro?: boolean; intro?: boolean } = {}): string | null {
    const C = this.world.planet.collision;
    const p = this.player;
    const f = p.frame.forward(v3());
    const r = p.frame.right(v3());
    const pos = v3(p.position.x + f.x * distance + r.x * (o.lateral ?? 0), p.position.y + f.y * distance + r.y * (o.lateral ?? 0), p.position.z + f.z * distance + r.z * (o.lateral ?? 0));
    const up = C.upAt(pos, v3());
    pos.x += up.x * 2;
    pos.y += up.y * 2;
    pos.z += up.z * 2;
    const e = this.gameplay.enemies.spawn(species, pos, { emerge: o.emerge ?? false, aggro: o.aggro ?? false, intro: o.intro ?? false, forward: v3(-f.x, -f.y, -f.z) });
    return e?.id ?? null;
  }

  /** QA framing (screenshots only): orbit camera around an enemy (azimuth from its facing). */
  frameEnemy(id: string | null, distance = 3, azimuthDeg = 30, height = 1.2): boolean {
    if (id === null) {
      this.world.frameLook(null);
      return true;
    }
    const e = this.gameplay.enemies.get(id);
    if (!e) return false;
    const right = v3(e.forward.y * e.up.z - e.forward.z * e.up.y, e.forward.z * e.up.x - e.forward.x * e.up.z, e.forward.x * e.up.y - e.forward.y * e.up.x);
    const a = (azimuthDeg * Math.PI) / 180;
    const c = Math.cos(a), s = Math.sin(a);
    const pos = v3(
      e.foot.x + (e.forward.x * c + right.x * s) * distance + e.up.x * height,
      e.foot.y + (e.forward.y * c + right.y * s) * distance + e.up.y * height,
      e.foot.z + (e.forward.z * c + right.z * s) * distance + e.up.z * height,
    );
    const h = Math.min(0.9, e.ai.height * 0.5);
    const target = v3(e.foot.x + e.up.x * h, e.foot.y + e.up.y * h, e.foot.z + e.up.z * h);
    this.world.frameLook(pos, target, v3(e.up.x, e.up.y, e.up.z));
    return true;
  }

  /** Scenario: aim at an enemy's body centre (or weakspot). */
  scenarioAimAtEnemy(id: string, weakspot = false): boolean {
    const e = this.gameplay.enemies.get(id);
    if (!e) return false;
    const hb = e.ai.hitboxes.find((h) => !!h.weakspot === weakspot) ?? e.ai.hitboxes[0]!;
    const pt = bodyPoint(v3(), e.foot, e.up, e.forward, hb.offset[0], hb.offset[1], hb.offset[2]);
    this.player.lookAt(pt);
    return true;
  }

  /** UI: take the HUD feedback accumulated since the last call. */
  drainHudFeedback(out: FeedbackEvent[]): FeedbackEvent[] {
    for (const e of this.hudQueue) out.push(e);
    this.hudQueue.length = 0;
    return out;
  }

  /** Simulation stopped (pause/menus/blur): end continuous actions and silence loops now. */
  setSuspended(suspended: boolean): void {
    if (suspended === this.suspended) return;
    this.suspended = suspended;
    if (suspended) {
      this.gameplay.suspend();
      this.sound?.stop();
    }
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
    // §14.4 step 3–6: aim, mining, weapon → damage resolution → pickups/currency.
    const mode = this.player.mode;
    const canAct = !this.vitals.dead && (mode === 'surface' || mode === 'localAir');
    this.gameplay.tick(dt, input, canAct);
    this.vitals.tick(dt);
    this.drainFeedback();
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
    this.drainFeedback();
    const events = this.pending;
    const g = this.gameplay;
    // Viewmodel: recoil per shot, real reload / swap progress, mining emitter.
    const vm = this.world.viewmodel;
    for (const e of events) {
      if (e.type === 'shot') {
        vm.kick(1);
        this.world.camera.addShake(0.08);
      } else if (e.type === 'playerDamaged') {
        // Stagger feedback without taking control: view shake + weapon jolt (visual only).
        this.world.camera.addShake(e.healthDamage > 0 ? 0.34 : 0.18);
        vm.landingImpulse(e.healthDamage > 0 ? 7 : 4);
        if (e.killed) this.world.camera.landingImpulse(14);
      }
    }
    vm.setReloadProgress(g.weapons.reloadProgress);
    const sp = g.weapons.swapProgress;
    // Dead: the weapon drops out of view during the death beat.
    vm.setSwapProgress(this.vitals.dead ? 0 : Math.abs(1 - 2 * sp));
    vm.setMining(g.mining.active, g.mining.beam.hit ? 1 : 0.7);
    this.world.renderFx(dt, events, g, alpha);
    if (this.audio && this.sound) {
      const cam = this.world.camera.entity;
      const p = cam.getPosition();
      const f = cam.forward;
      const u = cam.up;
      this.audio.setListener(v3(p.x, p.y, p.z), v3(f.x, f.y, f.z), v3(u.x, u.y, u.z));
      this.sound.update(dt, events, g.weapons.reloadProgress, {
        enemies: g.enemies.enemies,
        listener: v3(p.x, p.y, p.z),
        healthFraction: this.vitals.health / this.vitals.maxHealth,
        dead: this.vitals.dead,
      });
    }
    for (const e of events) if (HUD_EVENTS.has(e.type)) this.hudQueue.push(e);
    if (this.hudQueue.length > 256) this.hudQueue.splice(0, this.hudQueue.length - 256);
    events.length = 0;
  }

  private drainFeedback(): void {
    const f = this.gameplay.feedback;
    for (const e of f) this.pending.push(e);
    f.length = 0;
    if (this.pending.length > 1024) this.pending.splice(0, this.pending.length - 1024);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    runSessionStats.disposed++;
    this.world.setActive(false); // restores global scene ambient
    this.scope.dispose();
  }
}

