/**
 * RunSession — owns everything that belongs to a single run (spec §14.3): entities, systems,
 * subscriptions, the active clock and run configuration. `dispose()` tears all of it down so a
 * restart can never leave duplicate loops, listeners, entities or stale callbacks behind.
 *
 * Chunk 03: the run owns the generated Safehaven (`RunWorld`), the radial `PlayerController`
 * (authoritative movement), `PlayerVitals` (health/shield) and the first-person camera/viewmodel.
 */
import { QUALITY_PROFILES, renderDebug } from '../scene/RenderQuality';
import type { AppBase } from 'playcanvas';
import { DIFFICULTIES, type DifficultyId, type DifficultyTuning, type RunRules } from '../config/difficulty';
import { TerminalSystem } from './TerminalSystem';
import { PLAYER } from '../config/player';
import type { EventBus, EventScope } from './EventBus';
import type { GameEvents } from './events';
import type { InputSnapshot } from './InputState';
import { ResourceScope } from './ResourceScope';
import type { Settings } from './SettingsStore';
import { emptyIntent, PlayerController, type MotionMode, type PlayerSnapshot } from '../player/PlayerController';
import { intentFromInput, type LookSettings } from '../player/PlayerInput';
import { PlayerVitals } from '../player/PlayerVitals';
import { RunWorld } from '../scene/RunWorld';
import { WEAPON_RECOIL } from '../player/Viewmodel';
import type { WeaponId } from '../config/weapons';
import type { AudioManager } from '../audio/AudioManager';
import { GameAudio, type PlayerAudioInfo } from '../audio/GameAudio';
import type { MusicInputs } from '../audio/MusicDirector';
import { ATTACK_STATES } from '../combat/Enemy';
import { Gameplay, type FeedbackEvent, type GameplayState } from './Gameplay';
import { v3 } from '../math/vec3';
import type { EnemyId } from '../config/enemies';
import { bodyPoint } from '../combat/EnemyFactory';
import { generateBelt, type BeltLayout, type BeltWorldDef } from '../world/BeltGenerator';
import { BeltBuilder, worldSpec, type BeltProgress } from '../world/BeltBuilder';
import { generatePlanet } from '../world/Planet';
import { TravelSystem, type TravelFeedback } from './TravelSystem';
import { Interactables } from '../world/Interactables';
import { planTransfer, type TransferRoute } from '../world/TransferRoute';
import type { TravelVisualState } from '../fx/TransferFx';
import type { WorldId } from '../config/world';
import { SOLID_MASK } from '../world/CollisionWorld';
import type { LaunchPad } from '../world/LaunchPads';
import { Contract, type ContractEvent } from './Contract';
import { buildResults, type RunResults } from './RunResults';
import type { HeartTickInput } from './HeartSystem';
import { HEART_DIMENSIONS } from '../world/ContractSites';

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
  /** The most expensive single generation unit (what bounds a slice) and per-kind maxima. */
  worstUnit: { label: string; ms: number };
  unitMaxMs: Record<string, number>;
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
  camera: { bob: number; dip: number; shake: number; shakes: number; overridden: boolean };
  viewmodel: { visible: boolean; triangles: number; recoil: number; landing: number; sway: number; stride: number; reload: number | null; swap: number; mining: number; weapon: WeaponId; rigTriangles: Record<WeaponId, number> };
}

/** Feedback the HUD consumes (hit markers, rewards, numbers, damage indicators, markers). */
const HUD_EVENTS: ReadonlySet<FeedbackEvent['type']> = new Set(['hitMarker', 'pickupCollected', 'shot', 'dryFire', 'enemy', 'playerDamaged', 'depositShatter', 'killReward', 'shieldRegen', 'alarmChange', 'alarmBand', 'globalTier', 'environment']);

export const runSessionStats = {
  created: 0,
  disposed: 0,
  get live(): number {
    return this.created - this.disposed;
  },
};

/** First-view pitch (rad) at the start of a contract (chunk 18: was −0.12). */
export const SPAWN_PITCH = -0.2;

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
  private readonly viewTmp = v3();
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
  readonly interactables = new Interactables();
  readonly travel: TravelSystem;
  /** VANTA supply stations (upgrade terminals, §10.1). */
  readonly terminals: TerminalSystem;
  /** Difficulty fixed for the whole run (§10.2): chosen before the run, never changed by settings. */
  readonly difficulty: DifficultyTuning;
  readonly rules: RunRules;
  private reducedMotion = false;
  /** Travel feedback since the last render (VFX/audio/HUD). */
  private readonly travelPending: TravelFeedback[] = [];
  private readonly travelHud: TravelFeedback[] = [];
  /** Cached path preview for the selected pad. */
  private previewKey = '';
  private previewRoute: TransferRoute | null = null;
  /** Frame-time samples (ms) around world switches (tests: no hitch). */
  readonly travelFrames: { t: number; ms: number; mode: string }[] = [];
  private lastFrameWall = 0;
  private travelTail = 0;
  /** Hearts, extraction, objective text, narrative (spec §2, §9). */
  readonly contract: Contract;
  /** Contract feedback since the last render (VFX/audio) and for the HUD. */
  private readonly contractPending: ContractEvent[] = [];
  private readonly contractHud: ContractEvent[] = [];
  /** Set when any scenario / debug hook touched this run (its score is never saved). */
  debugUsed = false;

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
    this.builder.onWorldReady((p) => this.world.addPlanetSteps(p));
    this.terminals = new TerminalSystem(this.interactables);
    this.terminals.addWorld(start);
    this.builder.onWorldReady((p) => this.terminals.addWorld(p));
    this.scope.add(() => this.terminals.dispose());

    const planet = this.world.planet;
    this.player = new PlayerController({ id: planet.spec.id, collision: planet.collision });
    // Chunk 16c: a slightly lower first-view pitch (−6.9°, was −4.6°) puts more of the dressed
    // ground in frame like the target image. Chunk 18: −11.5° — on an 18 m world the horizon dips
    // 23.6° below eye level, so the old pitch left the ground a thin band under a mostly empty
    // sky; the lower pitch shows the dressed foreground, the rim and the onboarding deposit
    // while the framed worlds (centres ≤ ~20°) stay in the 65° FOV. Eye height / FOV unchanged.
    this.player.spawn(this.world.spawnFoot(), planet.layout.spawn.forward, renderDebug().spawnPitch ?? SPAWN_PITCH);
    this.player.listener = {
      onLand: (speed) => {
        this.world.camera.landingImpulse(speed);
        this.world.viewmodel.landingImpulse(speed);
      },
    };
    this.difficulty = DIFFICULTIES[config.difficulty];
    this.vitals = PlayerVitals.forDifficulty(this.difficulty);
    this.rules = Object.freeze({
      difficulty: this.difficulty.id,
      name: this.difficulty.name,
      escapeSeconds: this.difficulty.escapeSeconds,
      omitOneBasicPerWave: this.difficulty.omitOneBasicPerWave,
      shieldRegenDelay: this.difficulty.shieldRegenDelay ?? PLAYER.shieldRegenDelay,
      initialMaxHealth: this.vitals.maxHealth,
    });
    this.scope.add(this.vitals.onDeath((source) => this.events.emit('playerDied', { sessionId: this.id, source })));
    this.scope.add(() => (this.player.listener = null));

    this.gameplay = new Gameplay(planet, this.player, this.vitals, config.seed, this.difficulty);
    this.gameplay.worldStates.initBelt(this.belt.worlds);
    this.world.attachGameplay(this.gameplay);
    this.travel = new TravelSystem(this.belt, this.builder.planets, this.player, this.gameplay, {
      prepareWorld: (id) => this.world.prepareWorld(id),
      prepareWorldSoon: (id) => this.world.prepareWorldSoon(id),
      activateWorld: (id) => {
        this.world.setActiveWorld(id);
        this.world.rebindGameplay(this.gameplay);
      },
    }, this.interactables, () => this.reducedMotion);
    this.travel.bindActiveWorld();
    this.world.setPads(this.travel.pads.pads);
    this.scope.add(() => this.travel.dispose());
    this.scope.add(this.gameplay.onDepositDepleted((d) => this.events.emit('depositDepleted', { sessionId: this.id, ...d })));
    // Contract (spec §9): hearts register as their worlds finish generating; extraction on X.
    this.contract = new Contract(this.belt, this.gameplay, this.interactables, this.difficulty, config.seed, {
      lockLaunch: (k, r) => this.travel.lockLaunch(k, r),
      unlockLaunch: (k) => this.travel.unlockLaunch(k),
      lockTerminals: (l) => (this.terminals.locked = l),
      nearestHeart: () => this.travel.nearestHeart(),
    });
    this.contract.addWorld(start);
    this.builder.onWorldReady((p) => this.contract.addWorld(p));
    this.world.attachContract(this.contract);
    this.builder.onWorldReady((p) => this.world.contractView?.addWorld(p));
    // The network strands are built inside a generation slice of their own (spec §14.6).
    this.builder.onComplete('network', () => this.world.buildNetwork());
    this.scope.add(() => this.contract.dispose());
    this.sound = audio ? new GameAudio(audio) : null;
    this.scope.add(() => {
      this.sound?.stop();
      this.audio?.stopAll();
    });

    this.applySettings(settings);
    this.world.render(this.player, 1, 0, { yawRate: 0, pitchRate: 0 });
    this.setCameraActive(false);
  }

  private beltLogged = false;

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
    if (this.beltLogged) return;
    this.beltLogged = true;
    this.world.buildNetwork(); // no-op: built by the builder's final unit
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
      worstUnit: { label: this.builder.worstUnit.label, ms: Math.round(this.builder.worstUnit.ms) },
      unitMaxMs: Object.fromEntries([...this.builder.unitMaxMs].map(([k, v]) => [k, Math.round(v)])),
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
      camera: { bob: cam.bob, dip: cam.dip, shake: cam.shake, shakes: cam.shakes, overridden: cam.overridden },
      viewmodel: { visible: vm.visible, triangles: vm.triangleCount, recoil: vs.recoil, landing: vs.landing, sway: vs.sway, stride: vs.stride, reload: vs.reload, swap: vs.swap, mining: vs.mining, weapon: vs.weapon, rigTriangles: vm.rigTriangles },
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
   * Scenario (test hooks only): stand `distance` m from spore pod / vein node `index` (intact ones
   * only) of the active world and aim at it. Shooting still goes through real input.
   */
  scenarioApproachTarget(kind: 'pod' | 'vein', index: number, distance: number): { id: string; targetId: string; distance: number } | null {
    const env = this.gameplay.environment;
    const list = (kind === 'pod' ? env.pods : env.veins).filter((x) => !x.destroyed);
    const t = list[Math.max(0, Math.min(list.length - 1, index))];
    if (!t) return null;
    const C = this.world.planet.collision;
    const eye = this.player.eye;
    const dir = v3(eye.x - t.base.x, eye.y - t.base.y, eye.z - t.base.z);
    const k = dir.x * t.up.x + dir.y * t.up.y + dir.z * t.up.z;
    dir.x -= t.up.x * k; dir.y -= t.up.y * k; dir.z -= t.up.z * k;
    const l = Math.hypot(dir.x, dir.y, dir.z) || 1;
    // Try a few bearings so the player does not stand inside a prop.
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const c = Math.cos(a), sn = Math.sin(a);
      const side = v3(t.up.y * dir.z - t.up.z * dir.y, t.up.z * dir.x - t.up.x * dir.z, t.up.x * dir.y - t.up.y * dir.x);
      const dx = (dir.x / l) * c + (side.x / l) * sn, dy = (dir.y / l) * c + (side.y / l) * sn, dz = (dir.z / l) * c + (side.z / l) * sn;
      const foot = v3(t.base.x + dx * distance + t.up.x * 1.5, t.base.y + dy * distance + t.up.y * 1.5, t.base.z + dz * distance + t.up.z * 1.5);
      C.surfacePointBelow(foot, foot);
      const probe = v3(foot.x + t.up.x * 0.9, foot.y + t.up.y * 0.9, foot.z + t.up.z * 0.9);
      if (i < 7 && C.overlapSphere(probe, 0.45, SOLID_MASK, []) > 0) continue;
      this.player.spawn(foot, v3(-dx, -dy, -dz));
      this.player.lookAt(t.centre);
      break;
    }
    return { id: t.id, targetId: t.target.id, distance: Math.hypot(t.centre.x - this.player.eye.x, t.centre.y - this.player.eye.y, t.centre.z - this.player.eye.z) };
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

  /** UI: take the travel events (launch / land / cancel …) since the last call. */
  drainTravelHud(out: TravelFeedback[]): TravelFeedback[] {
    for (const e of this.travelHud) out.push(e);
    this.travelHud.length = 0;
    return out;
  }

  /** The planned route of the selected pad (path preview), cached per pad. */
  get previewRouteForSelected(): TransferRoute | null {
    const pad = this.travel.pads.selected;
    if (!pad || this.travel.flying) return null;
    const key = `${pad.worldId}-${pad.index}`;
    if (key !== this.previewKey) {
      this.previewKey = key;
      const plan = planTransfer({ belt: this.belt, from: pad.worldId, to: pad.to, planets: this.builder.planets });
      this.previewRoute = plan.ok ? plan.route : null;
    }
    return this.previewRoute;
  }

  /** Pad to highlight: the guided route's next pad, else the §11.1 first-travel pad. */
  get beckonPad(): LaunchPad | null {
    const g = this.gameplay;
    return this.travel.beckonPad(g.ledger.balance, g.totals.killed > 0 || g.counters.enemyHits > 0);
  }

  /** §11.1 beat: the player has some currency and has fought → the nearby springcap glows. */
  get readyToTravel(): boolean {
    const g = this.gameplay;
    return this.travel.onboardingPad(g.ledger.balance, g.totals.killed > 0 || g.counters.enemyHits > 0, this.player.position) !== null;
  }

  private travelVisualState(): TravelVisualState {
    const t = this.travel;
    const tc = t.transfer;
    return {
      pads: t.pads.pads,
      selected: t.pads.selected,
      beckon: this.beckonPad,
      locked: t.pads.locked,
      hold: t.pads.holdTime / 0.25,
      preview: this.previewRouteForSelected,
      flight: tc ? { phase: tc.phase, speed: tc.speed, progress: tc.progress } : null,
      playerPos: this.player.position,
      playerVel: this.player.velocity,
      playerUp: this.player.up,
    };
  }

  /**
   * Scenario setup (test hooks only): stand `distance` m from the launch pad toward `to` on the
   * active world (default: first pad), facing the pad with the destination in view. Launching
   * still requires the real interact / jump input.
   */
  scenarioApproachPad(to: WorldId | null, distance: number): { to: WorldId; index: number } | null {
    const pads = this.travel.pads.pads;
    const pad = (to ? pads.find((p) => p.to === to) : pads[0]) ?? null;
    if (!pad) return null;
    const C = this.world.planet.collision;
    // Stand on the side of the pad away from the destination's tangent direction.
    const dir = v3(pad.target.x - pad.foot.x, pad.target.y - pad.foot.y, pad.target.z - pad.foot.z);
    const k = dir.x * pad.up.x + dir.y * pad.up.y + dir.z * pad.up.z;
    dir.x -= pad.up.x * k; dir.y -= pad.up.y * k; dir.z -= pad.up.z * k;
    let l = Math.hypot(dir.x, dir.y, dir.z);
    if (l < 1e-3) {
      dir.x = pad.up.y; dir.y = -pad.up.x; dir.z = 0;
      l = Math.hypot(dir.x, dir.y, dir.z) || 1;
    }
    dir.x /= l; dir.y /= l; dir.z /= l;
    const foot = v3(pad.foot.x - dir.x * distance + pad.up.x * 1.5, pad.foot.y - dir.y * distance + pad.up.y * 1.5, pad.foot.z - dir.z * distance + pad.up.z * 1.5);
    C.surfacePointBelow(foot, foot);
    this.player.spawn(foot, dir);
    this.player.lookAt(pad.target);
    return { to: pad.to, index: pad.index };
  }

  /**
   * Scenario setup (test hooks only): stand `distance` m in front of the active world's upgrade
   * station, facing it. Opening it still requires walking into reach and pressing the real E key.
   */
  scenarioApproachTerminal(distance: number): { worldId: string; distance: number } | null {
    const site = this.terminals.sites.get(this.travel.worldId);
    if (!site) return null;
    const f = site.frame;
    const C = this.world.planet.collision;
    const d = Math.max(0.6, distance);
    const foot = v3(f.front.x + f.facing.x * d + f.up.x * 1.5, f.front.y + f.facing.y * d + f.up.y * 1.5, f.front.z + f.facing.z * d + f.up.z * 1.5);
    C.surfacePointBelow(foot, foot);
    this.player.spawn(foot, v3(-f.facing.x, -f.facing.y, -f.facing.z));
    this.player.lookAt(f.console);
    return { worldId: site.worldId, distance: Math.hypot(foot.x - f.front.x, foot.y - f.front.y, foot.z - f.front.z) };
  }

  /** Terminal snapshot (tests / diagnostics). */
  get terminalState() {
    const t = this.terminals;
    const u = this.gameplay.upgrades;
    return {
      sites: [...t.sites.values()].map((s) => ({ id: s.id, worldId: s.worldId, base: [s.frame.base.x, s.frame.base.y, s.frame.base.z] as [number, number, number] })),
      nearby: t.nearby?.id ?? null,
      distance: Number.isFinite(t.distance) ? t.distance : null,
      inRange: t.inRange,
      lineOfSight: t.lineOfSight,
      facing: t.facing,
      opens: t.opens,
      purchases: u.history.map((h) => ({ ...h })),
      rules: { ...this.rules },
    };
  }

  /** Read-only travel snapshot (tests / diagnostics / HUD). */
  get travelState() {
    const t = this.travel;
    const tc = t.transfer;
    const sel = t.pads.selected;
    const route = t.route;
    return {
      activeWorldId: t.worldId,
      bodyId: this.player.body.id,
      flying: t.flying,
      phase: tc?.phase ?? null,
      progress: tc?.progress ?? 0,
      flightFrom: t.flightFrom,
      flightTo: tc?.route.to ?? null,
      protected: tc?.protected ?? false,
      selectedPad: sel ? { to: sel.to, index: sel.index, name: sel.toName } : null,
      candidates: t.pads.candidates.map((p) => p.to),
      holdTime: t.pads.holdTime,
      armed: t.pads.armed,
      locked: t.pads.locked,
      lockReason: t.pads.lockReason,
      requests: t.pads.requests,
      flights: t.flights,
      landings: t.landings,
      cancels: t.cancels,
      fallbacks: t.fallbacks,
      lastCancel: t.lastCancel,
      lastFlight: t.lastFlight,
      waypoint: t.waypoint,
      guideTarget: t.guideTarget,
      route: route ? route.worlds.slice() : null,
      nextPad: t.nextPad ? { to: t.nextPad.to, index: t.nextPad.index } : null,
      beckon: this.beckonPad?.to ?? null,
      readyToTravel: this.readyToTravel,
      pads: t.pads.pads.map((p) => ({ to: p.to, index: p.index, foot: [p.foot.x, p.foot.y, p.foot.z] as [number, number, number] })),
      fullViews: this.world.fullViews,
      worldSwitches: this.world.worldSwitches,
      lastPrepareMs: Math.round(this.world.lastPrepareMs),
      lastPrepareSyncMs: Math.round(this.world.lastPrepareSyncMs),
      prepareSliceMaxMs: Math.round(this.world.prepareSliceMaxMs),
      preparing: this.world.preparingId,
      lastRebindMs: Math.round(this.world.lastRebindMs),
      visited: this.belt.worlds.filter((w) => this.gameplay.worldStates.get(w.id).visited).map((w) => w.id),
      frames: this.travelFrames.slice(-400),
    };
  }

  /** UI: take the contract events (story messages, waves, extraction) since the last call. */
  drainContractHud(out: ContractEvent[]): ContractEvent[] {
    for (const e of this.contractHud) out.push(e);
    this.contractHud.length = 0;
    return out;
  }

  /** End-of-run summary (spec §10.3) from the authoritative state. */
  results(victory: boolean): RunResults {
    const g = this.gameplay;
    const visited = this.belt.worlds.filter((w) => g.worldStates.get(w.id).visited).map((w) => w.name);
    return buildResults({
      victory,
      seed: this.config.seed,
      seedLabel: this.config.seedLabel,
      difficulty: this.config.difficulty,
      hearts: this.contract.harvested,
      activeSeconds: this.activeSeconds,
      visitedWorlds: visited,
      crystalsMined: g.totals.depletions,
      currencyEarned: g.ledger.earned,
      currencySpent: g.ledger.spent,
      killsBySpecies: g.killsBySpecies,
      damageDealt: g.damageDealt,
      damageReceived: this.vitals.damageTaken,
      eligibleShots: g.accuracy.eligibleShots,
      enemyHitShots: g.accuracy.enemyHitShots,
      purchases: g.upgrades.history,
      cause: this.vitals.lastSource,
    });
  }

  /** Contract snapshot (tests / diagnostics / HUD). */
  get contractState() {
    const c = this.contract;
    const hs = c.hearts;
    const enc = hs.encounter;
    const ex = c.extraction;
    const wid = this.travel.worldId;
    return {
      harvested: c.harvested,
      harvestOrder: hs.harvestOrder.slice(),
      hearts: [...hs.hearts.values()].map((h) => ({
        worldId: h.worldId, name: h.name, status: h.state.encounterStatus, harvested: h.state.harvested, tendrils: h.state.tendrilsDestroyed.slice(), tendrilHp: h.state.tendrilHp.slice(), attempts: h.state.attempts, ordinal: h.state.ordinal,
        base: [h.frame.base.x, h.frame.base.y, h.frame.base.z] as [number, number, number],
        core: [h.frame.core.x, h.frame.core.y, h.frame.core.z] as [number, number, number],
        nodes: h.frame.tendrils.map((t) => [t.node.x, t.node.y, t.node.z] as [number, number, number]),
        coreSolid: (h.planet.heartShapes?.core ?? -1) >= 0,
      })),
      encounter: enc ? { worldId: enc.heart.worldId, ordinal: enc.ordinal, attempt: enc.attempt, wave: enc.wave, waves: enc.waves.length, stage: enc.stage, remaining: hs.waveRemaining, channel: enc.channel, members: hs.waveMembers(), species: hs.waveSpecies() } : null,
      heartDistance: Number.isFinite(hs.distance) ? hs.distance : null,
      nearHeart: hs.nearHeart?.worldId ?? null,
      abortConfirm: hs.abortConfirm,
      stats: { ...hs.stats },
      extraction: {
        status: ex.status, timer: ex.timer, countdown: ex.countdown, holdoutSeconds: ex.holdoutSeconds, worldId: ex.worldId, descent: ex.shuttleDescent,
        nearBeacon: ex.nearBeacon, nearShuttle: ex.nearShuttle, beaconDistance: Number.isFinite(ex.beaconDistance) ? ex.beaconDistance : null, rampDistance: Number.isFinite(ex.rampDistance) ? ex.rampDistance : null,
        schedule: ex.schedule.map((w) => ({ at: w.at, fired: w.fired, optional: w.optional })), deferred: ex.deferred.length, shuttleSolid: ex.shuttleSolid, stats: { ...ex.stats },
        beacon: ex.beacon ? [ex.beacon.base.x, ex.beacon.base.y, ex.beacon.base.z] as [number, number, number] : null,
      },
      objective: c.objective(wid, this.travel.flying),
      prompt: c.prompt ? { ...c.prompt } : null,
      story: c.story.slice(),
      terminalsLocked: this.terminals.locked,
      immune: this.vitals.immune,
    };
  }

  // ---------------------------------------------------------------- contract scenario hooks (tests)

  /** Scenario: stand `distance` m from the active world's heart cage, facing the core. */
  scenarioApproachHeart(distance: number): { worldId: string; distance: number } | null {
    this.debugUsed = true;
    const rec = this.contract.hearts.hearts.get(this.travel.worldId);
    if (!rec) return null;
    const f = rec.frame;
    this.placeNear(f.base, f.up, HEART_DIMENSIONS.cageRadius + Math.max(0.6, distance), f.core);
    return { worldId: rec.worldId, distance: Math.max(0.6, distance) };
  }

  /** Scenario: stand `distance` m from tendril `index`'s weak segment, aiming at it. */
  scenarioApproachTendril(index: number, distance: number): { worldId: string; index: number } | null {
    this.debugUsed = true;
    const rec = this.contract.hearts.hearts.get(this.travel.worldId);
    const t = rec?.frame.tendrils[index];
    if (!rec || !t) return null;
    this.placeNear(t.node, t.nodeUp, distance, t.node);
    return { worldId: rec.worldId, index };
  }

  /** Scenario: stand at the beacon console (`which = 'beacon'`) or the shuttle ramp (`'shuttle'`). */
  scenarioApproachExtraction(which: 'beacon' | 'shuttle', distance: number): boolean {
    this.debugUsed = true;
    const b = this.contract.extraction.beacon;
    if (!b || this.contract.extraction.worldId !== this.travel.worldId) return false;
    if (which === 'beacon') this.placeNear(b.front, b.up, Math.max(0.2, distance), b.console, b.facing);
    else this.placeNear(b.rampFoot, b.landingUp, Math.max(0.2, distance), v3(b.landing.x + b.landingUp.x * 1.2, b.landing.y + b.landingUp.y * 1.2, b.landing.z + b.landingUp.z * 1.2), b.rampDir);
    return true;
  }

  /**
   * Scenario (accelerated travel for tests): move to world `id` through the same depart / arrive /
   * activate path a real flight uses, landing in its first landing circle. Gameplay continues there
   * with the real systems (persistence, grace, director, contract).
   */
  scenarioWarpTo(id: WorldId): boolean {
    this.debugUsed = true;
    if (this.travel.flying || id === this.travel.worldId || !this.beltReady) return false;
    const planet = this.builder.planets.get(id);
    if (!planet) return false;
    this.gameplay.departPlanet(this.activeSeconds);
    this.world.prepareWorld(id);
    this.gameplay.arrivePlanet(planet, this.activeSeconds);
    this.world.setActiveWorld(id);
    this.world.rebindGameplay(this.gameplay);
    this.travel.bindActiveWorld();
    this.world.setPads(this.travel.pads.pads);
    this.player.setBody({ id: planet.spec.id, collision: planet.collision });
    const landing = planet.layout.reserved.find((r) => r.kind === 'landing') ?? planet.layout.reserved.find((r) => r.kind === 'arrival')!;
    const c = planet.spec.center;
    const r = planet.sampler.surfaceRadius(landing.dir);
    const foot = v3(c.x + landing.dir.x * (r + 1), c.y + landing.dir.y * (r + 1), c.z + landing.dir.z * (r + 1));
    planet.collision.surfacePointBelow(foot, foot);
    const fwd = v3(1, 0, 0);
    const k = fwd.x * landing.dir.x + fwd.y * landing.dir.y + fwd.z * landing.dir.z;
    fwd.x -= landing.dir.x * k; fwd.y -= landing.dir.y * k; fwd.z -= landing.dir.z * k;
    if (Math.hypot(fwd.x, fwd.y, fwd.z) < 1e-3) { fwd.x = 0; fwd.z = 1; }
    this.player.spawn(foot, fwd);
    return true;
  }

  /** Scenario: apply weapon damage to an enemy through the real DamageSystem (resolved next tick). */
  scenarioDamageEnemy(id: string, amount: number): boolean {
    this.debugUsed = true;
    const e = this.gameplay.enemies.get(id);
    if (!e || e.state === 'death') return false;
    const c = this.gameplay.enemies.centre(e, v3());
    this.gameplay.damage.request({ source: 'test', sourceKind: 'weapon', targetId: e.target.id, amount, position: c });
    return true;
  }

  private placeNear(target: { x: number; y: number; z: number }, up: { x: number; y: number; z: number }, distance: number, look: { x: number; y: number; z: number }, prefer?: { x: number; y: number; z: number }): void {
    const C = this.world.planet.collision;
    const u = v3(up.x, up.y, up.z);
    const t1 = prefer ? v3(prefer.x, prefer.y, prefer.z) : (Math.abs(u.y) < 0.9 ? v3(u.z, 0, -u.x) : v3(0, -u.z, u.y));
    const k0 = t1.x * u.x + t1.y * u.y + t1.z * u.z;
    t1.x -= u.x * k0; t1.y -= u.y * k0; t1.z -= u.z * k0;
    const l1 = Math.hypot(t1.x, t1.y, t1.z) || 1;
    t1.x /= l1; t1.y /= l1; t1.z /= l1;
    const t2 = v3(u.y * t1.z - u.z * t1.y, u.z * t1.x - u.x * t1.z, u.x * t1.y - u.y * t1.x);
    for (let i = 0; i < 16; i++) {
      const a = (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 8);
      const dx = t1.x * Math.cos(a) + t2.x * Math.sin(a), dy = t1.y * Math.cos(a) + t2.y * Math.sin(a), dz = t1.z * Math.cos(a) + t2.z * Math.sin(a);
      const foot = v3(target.x + dx * distance + u.x * 2, target.y + dy * distance + u.y * 2, target.z + dz * distance + u.z * 2);
      C.surfacePointBelow(foot, foot);
      const probe = v3(foot.x + u.x * 0.9, foot.y + u.y * 0.9, foot.z + u.z * 0.9);
      if (i < 15 && C.overlapSphere(probe, 0.45, SOLID_MASK, []) > 0) continue;
      this.player.spawn(foot, v3(-dx, -dy, -dz));
      this.player.lookAt(look);
      return;
    }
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
    this.reducedMotion = s.reducedMotion;
    this.look = { sensitivity: s.sensitivity, invertY: s.invertY };
    this.world.setFov(s.fov);
    this.world.setFx({ reducedMotion: s.reducedMotion, headBob: s.headBob, cameraShake: s.cameraShake, highContrast: s.highContrast });
    this.player.sprintMode = s.sprintMode;
    this.world.applyQuality(QUALITY_PROFILES[s.quality]);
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
    // §14.4 step 2: launch pads (E / hold Space) → transfer flight owns the player step.
    const dead = this.vitals.dead;
    this.travel.beforePlayer(dt, intent, !dead && input.pressed.has('interact'), dead);
    this.player.tick(intent, dt);
    this.travel.afterPlayer(this.activeSeconds);
    this.yawAccum += intent.yawDelta;
    this.pitchAccum += intent.pitchDelta;
    // §14.4 step 3–6: aim, mining, weapon → damage resolution → pickups/currency.
    const mode = this.player.mode;
    const inFlight = mode === 'transfer' || mode === 'capture';
    const canAct = !dead && (mode === 'surface' || mode === 'localAir');
    // §10.1 terminal: in reach (2.5 m + line of sight); E opens the upgrade overlay (GameApp)
    // unless a launch pad zone owns the key.
    this.terminals.update(this.travel.worldId, this.player.position, this.player.eye, this.player.frame.viewDir(this.viewTmp), this.world.planet.collision, canAct && !this.travel.flying);
    if (canAct && input.pressed.has('interact') && !this.travel.pads.selected && !this.travel.flying) this.terminals.interact();
    // Nearby shots may still land during the launch window; protected in transit/capture.
    const targetable = canAct || (inFlight && !dead && !(this.travel.transfer?.protected ?? true));
    const hits0 = this.vitals.hits;
    const shots0 = this.gameplay.counters.shotsFired;
    this.gameplay.tick(dt, input, canAct, inFlight, targetable);
    // §14.4 step 5: contract interactions AFTER damage resolution — a death this tick wins over a
    // same-tick harvest / boarding. E goes to a launch pad zone, then an (unlocked) terminal, then
    // the heart / beacon / shuttle.
    const terminalOwnsE = this.terminals.nearby !== null && !this.terminals.locked;
    this.contract.tick(dt, {
      worldId: this.travel.worldId, foot: this.player.position, eye: this.player.eye, view: this.player.frame.viewDir(this.viewTmp),
      canAct: canAct && !this.travel.flying, dead: this.vitals.dead,
      interactPressed: input.pressed.has('interact') && !this.travel.pads.selected && !this.travel.flying && !terminalOwnsE,
      interactHeld: input.down('interact'),
      fired: this.gameplay.counters.shotsFired !== shots0,
      damaged: this.vitals.hits !== hits0,
    });
    for (const e of this.contract.events) {
      this.contractPending.push(e);
      if (e.type === 'extraction' && e.ev.type === 'beaconActive' && this.contract.extraction.worldId) this.travel.guideToExtraction(this.contract.extraction.worldId);
    }
    this.contract.events.length = 0;
    if (this.contractPending.length > 256) this.contractPending.splice(0, this.contractPending.length - 256);
    for (const r of this.contract.takePhaseRequests()) this.events.emit('contractPhase', { sessionId: this.id, phase: r });
    for (const e of this.travel.feedback) this.travelPending.push(e);
    this.travel.feedback.length = 0;
    this.vitals.tick(dt);
    this.drainFeedback();
    this.ticks++;
    this.activeSeconds += dt;
    this.events.emit('simTick', { sessionId: this.id, tick: this.ticks, activeSeconds: this.activeSeconds });
  }

  /**
   * Adaptive-music inputs (spec §13): alarm band, global tier, heart encounter stage, extraction
   * status + countdown, flight, creatures engaging the player within 25 m, death.
   */
  musicInputs(phase: MusicInputs['phase']): MusicInputs {
    const g = this.gameplay;
    const eye = this.player.eye;
    let engaged = 0;
    for (const e of g.enemies.enemies) {
      if (e.state !== 'chase' && e.state !== 'strafe' && !ATTACK_STATES.has(e.state)) continue;
      if (Math.hypot(e.foot.x - eye.x, e.foot.y - eye.y, e.foot.z - eye.z) < 25) engaged++;
    }
    const enc = this.contract.hearts.encounter;
    const x = this.contract.extraction;
    return {
      phase,
      band: g.alarm.band,
      tier: g.hostility.tier,
      encounter: enc ? enc.stage : 'none',
      extraction: x.status,
      countdown: x.countdown,
      flying: this.travel.flying,
      engaged,
      dead: this.vitals.dead,
    };
  }

  /** End-of-run musical sting (victory / defeat). */
  playSting(victory: boolean): void {
    this.sound?.stop();
    this.sound?.sting(victory);
  }

  /**
   * Render: `alpha` interpolates sim states; `dt` is real frame time while simulating, else 0.
   * `ambientDt` (real time) keeps the belt's fungal pulse, hearts and the escape effects moving
   * while the run itself is frozen (escape sequence, death beat, results).
   */
  render(alpha: number, dt = 0, ambientDt = 0): void {
    if (this.disposed) return;
    if (dt > 0) {
      const k = Math.min(1, dt * 12);
      this.yawRate += (this.yawAccum / dt - this.yawRate) * k;
      this.pitchRate += (this.pitchAccum / dt - this.pitchRate) * k;
      this.yawAccum = 0;
      this.pitchAccum = 0;
    }
    this.world.render(this.player, alpha, dt, { yawRate: this.yawRate, pitchRate: this.pitchRate }, ambientDt);
    this.drainFeedback();
    const events = this.pending;
    const g = this.gameplay;
    // Viewmodel: recoil per shot, real reload / swap progress, mining emitter.
    const vm = this.world.viewmodel;
    for (const e of events) {
      if (e.type === 'shot') {
        const r = WEAPON_RECOIL[e.record.weapon as WeaponId] ?? WEAPON_RECOIL.rivetCarbine;
        vm.kick(r.kick, r.pitch);
        this.world.camera.addShake(r.shake);
      } else if (e.type === 'globalTier') {
        // §8.4: a visible pulse leaves the world that triggered it and travels the network hop by
        // hop; the strands/veins ease to the new tier behind it (no rapid belt-wide flashing).
        this.world.network?.triggerGlobalPulse((e.change.worldId ?? this.world.activeId) as WorldId);
        this.world.camera.addShake(0.22);
      } else if (e.type === 'playerDamaged') {
        // Stagger feedback without taking control: view shake + weapon jolt (visual only).
        this.world.camera.addShake(e.healthDamage > 0 ? 0.34 : 0.18);
        vm.landingImpulse(e.healthDamage > 0 ? 7 : 4);
        if (e.killed) this.world.camera.landingImpulse(14);
      }
    }
    vm.setWeapon(g.weapons.displayed);
    vm.setReloadProgress(g.weapons.reloadProgress);
    const sp = g.weapons.swapProgress;
    // Dead: the weapon drops out of view during the death beat.
    vm.setSwapProgress(this.vitals.dead ? 0 : Math.abs(1 - 2 * sp));
    vm.setMining(g.mining.active, g.mining.beam.hit ? 1 : 0.7);
    this.world.renderFx(dt, events, g, alpha);
    // Travel: pads, path preview, flight streaks/spores, launch/landing bursts.
    const tev = this.travelPending;
    for (const e of tev) {
      if (e.type === 'captureStart') this.world.camera.addShake(0.16);
      else if (e.type === 'launch') this.world.camera.addShake(0.12);
      else if (e.type === 'arrive') this.world.setPads(this.travel.pads.pads);
    }
    this.world.renderTravel(dt, this.travelVisualState(), tev);
    // Contract: hearts (breath, shield, shatter, harvest fragments), beacon / landing zone / shuttle.
    const cev = this.contractPending;
    this.world.renderContract(dt > 0 ? dt : ambientDt, this.contract, cev, this.player.eye, this.gameplay);
    if (this.audio && this.sound) this.sound.contract(cev, this.contract);
    for (const e of cev) this.contractHud.push(e);
    if (this.contractHud.length > 64) this.contractHud.splice(0, this.contractHud.length - 64);
    cev.length = 0;
    // Real (unclamped) frame intervals around travel: world switches / view builds must not hitch.
    const wall = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (dt > 0 && this.lastFrameWall > 0 && (this.travel.flying || tev.length > 0 || this.travelTail > 0)) {
      this.travelFrames.push({ t: this.activeSeconds, ms: wall - this.lastFrameWall, mode: this.player.mode });
      if (this.travelFrames.length > 600) this.travelFrames.splice(0, this.travelFrames.length - 600);
    }
    this.travelTail = this.travel.flying ? 1.5 : Math.max(0, this.travelTail - dt);
    this.lastFrameWall = wall;
    if (this.audio && this.sound) {
      const cam = this.world.camera.entity;
      const p = cam.getPosition();
      const f = cam.forward;
      const u = cam.up;
      this.audio.setListener(v3(p.x, p.y, p.z), v3(f.x, f.y, f.z), v3(u.x, u.y, u.z));
      this.sound.travel(tev, this.travel.transfer ? { speed: this.travel.transfer.speed, phase: this.travel.transfer.phase } : null, this.travel.pads.selected !== null);
      this.sound.update(dt, events, g.weapons.reloadProgress, {
        enemies: g.enemies.enemies,
        projectiles: g.enemies.projectiles.projectiles,
        listener: v3(p.x, p.y, p.z),
        healthFraction: this.vitals.health / this.vitals.maxHealth,
        dead: this.vitals.dead,
      });
      if (dt > 0) {
        const pl = this.player;
        const info: PlayerAudioInfo = {
          grounded: pl.grounded, tangentSpeed: pl.tangentSpeed, groundLayer: pl.groundLayer, sprinting: pl.sprinting,
          jumps: pl.jumps, dashes: pl.dashes, landings: pl.landings, lastLandingSpeed: pl.lastLandingSpeed, mode: pl.mode,
          biome: this.world.planet.biome.key, eye: pl.eye, up: pl.up, forward: v3(f.x, f.y, f.z),
        };
        if (!this.vitals.dead) this.sound.movement(dt, info);
        const flying = this.travel.flying || pl.mode === 'transfer' || pl.mode === 'capture';
        const quiet = this.contract.hearts.encounter !== null || this.contract.extraction.status === 'holdout';
        this.sound.ambience(dt, this.vitals.dead ? null : this.world.planet.biome.key, flying, g.alarm.band, info, quiet);
      }
    }
    for (const e of tev) this.travelHud.push(e);
    if (this.travelHud.length > 32) this.travelHud.splice(0, this.travelHud.length - 32);
    tev.length = 0;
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

  /** Unused input type re-export guard (keeps HeartTickInput referenced for API docs). */
  static readonly heartInput: HeartTickInput | null = null;

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    runSessionStats.disposed++;
    this.world.setActive(false); // restores global scene ambient
    this.scope.dispose();
  }
}

