/**
 * RunWorld — the in-run 3D scene: the whole seven-world belt at true gameplay positions (spec
 * §5.1, §14.5–14.6). The ACTIVE world renders in full detail (`PlanetView`: high-LOD terrain,
 * instanced props, deposits, shadows); every other world renders as a `DistantPlanetView` (low
 * LOD + baked landmark silhouettes, no shadows), and the active world swaps to its distant view
 * beyond 4 R. Fungal network strands join the worlds along the graph edges. Plus the sky, the
 * single shadow-casting sun, the first-person RadialCamera and the Viewmodel.
 *
 * Worlds other than the start world arrive progressively from the `BeltBuilder` (`addPlanet`);
 * the network appears once all seven exist (`buildNetwork`). Rendering only: authoritative
 * player/gameplay state lives in the RunSession. Owns nothing outside its ResourceScope.
 *
 * Active-world API (chunk 07): `activeId`, `planet`/`view` (active), `prepareWorld(id)` builds a
 * world's full view ahead of arrival, `setActiveWorld(id)` swaps full/distant views. Gameplay-bound
 * views (`deposits`, `fx`, `enemyView`, `combatFx`) are built for the active planet in
 * `attachGameplay` and must be rebuilt by the caller after a switch.
 */
import { Color, Entity, FOG_LINEAR, FogParams, Vec3, type AppBase } from 'playcanvas';
import { hexColor } from './materials';
import type { ResourceScope } from '../app/ResourceScope';
import { Lighting, sunDirectionForSpawn } from '../art/Lighting';
import { createWorldMaterials, type WorldMaterials } from '../art/MaterialLibrary';
import { setDetailGlobals } from '../art/ShaderDetail';
import { NetworkVisuals } from '../art/NetworkVisuals';
import { Sky } from '../art/Sky';
import { Debris } from '../art/Debris';
import { PLAYER } from '../config/player';
import type { WorldId } from '../config/world';
import { deriveSeed } from '../math/seededRandom';
import { fibonacciDirection } from '../math/sphere';
import { addScaled, cross, v3, type V3 } from '../math/vec3';
import type { PlayerController } from '../player/PlayerController';
import { RadialCamera, type CameraFxSettings } from '../player/RadialCamera';
import { Viewmodel } from '../player/Viewmodel';
import type { BeltLayout, BeltWorldDef } from '../world/BeltGenerator';
import { DistantPlanetView } from '../world/DistantPlanetView';
import type { PlanetData } from '../world/Planet';
import { PlanetView } from '../world/PlanetView';
import type { FeedbackEvent, Gameplay } from '../app/Gameplay';
import { DepositView } from '../fx/DepositView';
import { FxSystem } from '../fx/FxSystem';
import { EnemyView } from '../fx/EnemyView';
import { CombatFx } from '../fx/CombatFx';
import { EnvironmentView } from '../fx/EnvironmentView';
import { glowTexture } from '../fx/FxBatch';
import { TransferFx, type TravelVisualState } from '../fx/TransferFx';
import type { TravelFeedback } from '../app/TravelSystem';
import type { LaunchPad } from '../world/LaunchPads';
import { ContractView } from '../fx/ContractView';
import { hopCounts } from '../world/BeltRoutes';
import type { Contract, ContractEvent } from '../app/Contract';
import { EXTRACTION } from '../config/hostility';
import { qFromBasis, quat } from '../math/quat';
import { Quat } from 'playcanvas';
import { PostFx, renderDebug, type QualityProfile } from './RenderQuality';
import { SceneWarmup } from './ShaderWarmup';
import { environmentWarmMaterials } from '../fx/EnvironmentView';

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Distance haze between worlds (linear fog on the run camera, metres). */
const BELT_HAZE = { color: '#2a1a4a', start: 30, end: 950 } as const;
/** Pre-chunk-18 belt haze (QA A/B: `renderDebug().haze === false`). */
const BELT_HAZE_OLD = { color: '#140c28', start: 90, end: 1100 } as const;

/**
 * Sun placement relative to the Safehaven first view (degrees). Chunk 18: 19° up (was 24°) so the
 * disc and its glow stay inside the frame with the lower spawn pitch (visual only: the shadowing
 * key light is `KEY_*`; the sun drives the rim light and the sky's warm side).
 */
const SUN_AZIMUTH_DEG = 38;
const SUN_ELEVATION_DEG = 19;
/**
 * Key light relative to the Safehaven first view (chunk 16c): from behind the camera, over the
 * shoulder opposite the sun, so the spawn ground, creatures and the framed neighbour worlds read
 * front-lit (the visible sun becomes a rim light instead of backlighting everything).
 */
const KEY_AZIMUTH_DEG = 145;
const KEY_ELEVATION_DEG = 38;

/** One belt world as rendered: distant view always (once generated), full view when active. */
export interface WorldBody {
  readonly def: BeltWorldDef;
  planet: PlanetData | null;
  far: DistantPlanetView | null;
  near: PlanetView | null;
  nearScope: ResourceScope | null;
}

export type FramePreset = 'spawn-wide' | 'orbit' | 'ridge' | 'belt';

/** Per-frame budget for the background destination-view build (ms, spec §14.6). */
export const PREPARE_FRAME_BUDGET_MS = 6;

export class RunWorld {
  readonly root: Entity;
  readonly sky: Sky;
  /** Drifting asteroid rubble around the belt (chunk 16a). */
  readonly debris: Debris;
  readonly lighting: Lighting;
  readonly camera: RadialCamera;
  readonly viewmodel: Viewmodel;
  readonly sunDir: V3;
  /** Direction toward the shadow-casting key light (chunk 16c; differs from the sun disc). */
  readonly keyDir: V3;
  readonly bodies = new Map<WorldId, WorldBody>();
  /** Shared vertex-colour materials for every distant world (one material set → fewer switches). */
  private readonly farMaterials: WorldMaterials;
  network: NetworkVisuals | null = null;
  /** QA: distant worlds hidden for an A/B visibility check. */
  private beltHidden = false;
  activeId: WorldId;
  deposits: DepositView | null = null;
  fx: FxSystem | null = null;
  enemyView: EnemyView | null = null;
  combatFx: CombatFx | null = null;
  environment: EnvironmentView | null = null;
  transferFx: TransferFx | null = null;
  /** Hearts, beacon, landing zone and shuttle (chunk 10). */
  contractView: ContractView | null = null;
  /** Escape sequence state (spec §9.2), null outside the ESCAPE phase. */
  escape: { t: number; readonly duration: number; readonly from: V3; readonly up: V3; readonly dir: V3; readonly axis: V3; readonly camNear: V3; readonly camFar: V3; readonly lookFar: V3 } | null = null;
  private reducedMotion = false;
  private highContrast = false;
  /** Non-active world whose full view was built ahead of a transfer. */
  preparedId: WorldId | null = null;
  /** Previous active world whose full view is kept until the camera leaves its LOD range. */
  fadingId: WorldId | null = null;
  worldSwitches = 0;
  /** Cost of the last full-view build / gameplay-view rebind (ms, diagnostics). */
  lastPrepareMs = 0;
  /** Synchronous part of the last prepare (whole build, or the remainder of a background job). */
  lastPrepareSyncMs = 0;
  /** Longest single frame slice of a background full-view build (ms). */
  prepareSliceMaxMs = 0;
  prepareJobsStarted = 0;
  private prepareJob: { id: WorldId; scope: ResourceScope; gen: Generator<void, PlanetView>; busyMs: number } | null = null;
  lastRebindMs = 0;

  constructor(private readonly app: AppBase, private readonly scope: ResourceScope, runSeed: number, readonly belt: BeltLayout, start: PlanetData) {
    this.root = scope.own(new Entity('run-root'));
    app.root.addChild(this.root);
    this.farMaterials = createWorldMaterials(start.biome, scope);
    for (const def of belt.worlds) this.bodies.set(def.id, { def, planet: null, far: null, near: null, nearScope: null });
    this.activeId = start.spec.id as WorldId;
    const { layout, biome } = start;
    // Belt-wide sun: off to the side of the first view, away from the framed worlds, so the
    // neighbouring worlds read half-lit with depth while the spawn terrain gets raking light.
    const framedAz = belt.spawnView.visible.reduce((m, w) => m + w.azimuthDeg, 0);
    const sunAz = framedAz > 0 ? -SUN_AZIMUTH_DEG : SUN_AZIMUTH_DEG;
    this.sunDir = sunDirectionForSpawn(layout.spawn.dir, layout.spawn.forward, v3(), sunAz, SUN_ELEVATION_DEG);
    this.keyDir = sunDirectionForSpawn(layout.spawn.dir, layout.spawn.forward, v3(), sunAz > 0 ? -KEY_AZIMUTH_DEG : KEY_AZIMUTH_DEG, KEY_ELEVATION_DEG);
    // The shared FX glow texture belongs to the run scope (per-world scopes come and go).
    glowTexture(app.graphicsDevice, scope);
    this.addPlanet(start);
    this.prepareWorld(this.activeId);
    const active = this.bodies.get(this.activeId) as WorldBody;
    (active.near as PlanetView).root.enabled = true;

    this.lighting = new Lighting(app, scope, { sunDir: this.sunDir, keyDir: this.keyDir });
    this.root.addChild(this.lighting.root);
    this.sky = new Sky(app, scope, { seed: deriveSeed(runSeed, 'sky'), sunDir: this.sunDir, zenith: biome.sky[0], haze: biome.sky[1] });
    this.root.addChild(this.sky.root);
    {
      const cen = v3();
      for (const w of belt.worlds) addScaled(cen, cen, w.center, 1 / belt.worlds.length);
      let span = 0;
      for (const w of belt.worlds) span = Math.max(span, Math.hypot(w.center.x - cen.x, w.center.y - cen.y, w.center.z - cen.z) + w.radius);
      this.debris = new Debris(app, scope, { seed: deriveSeed(runSeed, 'debris'), center: cen, span, sunDir: this.sunDir });
      this.root.addChild(this.debris.root);
    }

    this.camera = new RadialCamera(app, scope, this.root, new Color(0.027, 0.016, 0.059), this.keyDir);
    // Aerial perspective for the belt (spec §12.1 "depth"): a faint violet haze (chunk 18: was
    // navy from 90 m) that starts just past the active world's horizon and thickens toward the far
    // worlds; the ground veil hugging the active world is in the shared fog chunk (ShaderDetail). Camera-scoped (the title backdrop and
    // the viewmodel camera are unaffected); sky, stars and FX opt out of fog.
    const fog = new FogParams();
    fog.type = FOG_LINEAR;
    const haze = renderDebug().haze === false ? BELT_HAZE_OLD : BELT_HAZE;
    fog.color = hexColor(haze.color);
    fog.start = haze.start;
    fog.end = haze.end;
    if (this.camera.entity.camera) this.camera.entity.camera.fog = fog;
    this.viewmodel = new Viewmodel(scope, app, this.camera.viewmodelCamera, this.camera.viewmodelLayer.id);
    this.postFx = new PostFx(app, this.camera.entity.camera!, { camera: this.camera.viewmodelCamera.camera!, layer: this.camera.viewmodelLayer });
    scope.add(() => this.postFx.destroy());
  }

  /** HDR frame on the run camera (AA, tone mapping, bloom, SSAO; viewmodel composited inside). */
  readonly postFx: PostFx;
  private readonly lightUp = v3();
  /** Visual flora echoes drawn (Medium/High); Low draws placed props only. */
  private floraFull = true;
  private readonly lightView = v3();
  private readonly detailActive = { x: 0, y: 0, z: 0, radius: 0 };
  /** QA A/B (test build): ground veil off. */
  private readonly hazeOff = renderDebug().haze === false;

  /** Quality preset → shadows + post (spec §14.6). Safe mid-run; never rebuilds the world. */
  applyQuality(p: QualityProfile): void {
    this.lighting.applyQuality(p);
    this.debris.setLow(p.level === 'low');
    // Chunk 19 atmosphere: richer sky layers and more drifting rocks on High / Ultra; the volumetric
    // light shafts scatter the shadowing key light.
    this.debris.setRich(p.atmosphere.richSky);
    this.sky.setRich(p.atmosphere.richSky);
    this.postFx.setShaftLight(this.lighting.sun);
    this.floraFull = p.level !== 'low';
    for (const b of this.bodies.values()) b.near?.setFloraDensity(this.floraFull);
    this.postFx.apply(p);
  }

  /** The active world's generated data. */
  get planet(): PlanetData {
    return (this.bodies.get(this.activeId) as WorldBody).planet as PlanetData;
  }

  /** The active world's full-detail view. */
  get view(): PlanetView {
    return (this.bodies.get(this.activeId) as WorldBody).near as PlanetView;
  }

  /** A newly generated world: build its distant view (GPU) at its true position. */
  addPlanet(planet: PlanetData): void {
    const steps = this.addPlanetSteps(planet);
    while (!steps.next().done) { /* synchronous */ }
  }

  /**
   * `addPlanet` as time-sliced steps (the BeltBuilder runs each as its own unit, spec §14.6).
   * The world's data is registered at once; its distant view appears when the last step ran.
   */
  *addPlanetSteps(planet: PlanetData): Generator<void, void> {
    const body = this.bodies.get(planet.spec.id as WorldId);
    if (!body || body.planet) return;
    body.planet = planet;
    const far = yield* DistantPlanetView.buildSteps(this.app, this.scope, planet, this.farMaterials);
    if (this.scope.isDisposed) return;
    body.far = far;
    far.visible = body.def.id !== this.activeId && !this.beltHidden;
    this.root.addChild(far.root);
  }

  /** All seven worlds exist: grow the fungal network strands between them. */
  buildNetwork(): void {
    if (this.network) return;
    const planets = new Map<WorldId, PlanetData>();
    for (const [id, b] of this.bodies) if (b.planet) planets.set(id, b.planet);
    if (planets.size !== this.bodies.size) return;
    this.network = new NetworkVisuals(this.app, this.scope, this.belt, planets);
    this.root.addChild(this.network.root);
  }

  /**
   * Build a world's full-detail view ahead of time (chunk 07: while the player approaches the
   * pad toward it). Shown by distance-based LOD like the active world, so the destination's
   * detail is already there when the flight brings it close. At most one prepared (non-active)
   * world is kept; preparing another releases the previous one unless it is still in view.
   */
  prepareWorld(id: WorldId): boolean {
    const body = this.bodies.get(id);
    if (!body?.planet) return false;
    // A job already building this world in the background: finish it now (the rest of its work).
    if (this.prepareJob?.id === id) {
      const t0 = now();
      while (this.prepareJob && !this.stepPrepareJob()) { /* drain */ }
      this.lastPrepareSyncMs = now() - t0;
      return true;
    }
    this.abandonPrepareJob();
    if (body.near) {
      if (id !== this.activeId) this.preparedId = id;
      this.lastPrepareSyncMs = 0;
      return true;
    }
    if (this.preparedId && this.preparedId !== id && this.preparedId !== this.activeId) this.releaseWorld(this.preparedId);
    const t0 = now();
    body.nearScope = this.scope.child(`world-${id}`);
    body.near = new PlanetView(this.app, body.nearScope, body.planet, true, false);
    body.near.setFloraDensity(this.floraFull);
    body.near.root.enabled = false;
    this.root.addChild(body.near.root);
    this.lastPrepareMs = now() - t0;
    this.lastPrepareSyncMs = this.lastPrepareMs;
    if (id !== this.activeId) this.preparedId = id;
    return true;
  }

  /**
   * Start building a world's full view in the background (spec §14.6: no hitch on the way to a
   * pad). `pumpPrepare` advances it a few milliseconds per frame; `prepareWorld(id)` finishes the
   * remainder at once if a launch comes first. Returns false if the world is not generated.
   */
  prepareWorldSoon(id: WorldId): boolean {
    const body = this.bodies.get(id);
    if (!body?.planet) return false;
    if (this.prepareJob?.id === id) return true;
    if (body.near) return this.prepareWorld(id);
    this.abandonPrepareJob();
    if (this.preparedId && this.preparedId !== id && this.preparedId !== this.activeId) this.releaseWorld(this.preparedId);
    const scope = this.scope.child(`world-${id}`);
    this.prepareJob = { id, scope, gen: PlanetView.buildSteps(this.app, scope, body.planet, true, false), busyMs: 0 };
    this.prepareJobsStarted++;
    return true;
  }

  /** Advance the background full-view build for about `budgetMs` (called once per frame). */
  pumpPrepare(budgetMs: number): void {
    if (!this.prepareJob) return;
    const t0 = now();
    const deadline = t0 + budgetMs;
    while (this.prepareJob && !this.stepPrepareJob() && now() < deadline) { /* keep going */ }
    this.prepareSliceMaxMs = Math.max(this.prepareSliceMaxMs, now() - t0);
  }

  /** One step of the background job; true when the job finished (view installed). */
  private stepPrepareJob(): boolean {
    const job = this.prepareJob;
    if (!job) return true;
    const t0 = now();
    const r = job.gen.next();
    job.busyMs += now() - t0;
    if (!r.done) return false;
    this.prepareJob = null;
    const body = this.bodies.get(job.id) as WorldBody;
    body.nearScope = job.scope;
    body.near = r.value;
    body.near.setFloraDensity(this.floraFull);
    body.near.root.enabled = false;
    this.root.addChild(body.near.root);
    this.lastPrepareMs = job.busyMs;
    if (job.id !== this.activeId) this.preparedId = job.id;
    return true;
  }

  private abandonPrepareJob(): void {
    if (!this.prepareJob) return;
    this.prepareJob.scope.dispose();
    this.prepareJob = null;
  }

  /** Background full-view build in progress (world id), for diagnostics/tests. */
  get preparingId(): WorldId | null {
    return this.prepareJob?.id ?? null;
  }

  /** Release a non-active world's full view (back to its distant view). */
  releaseWorld(id: WorldId): void {
    if (id === this.activeId) return;
    const b = this.bodies.get(id);
    if (!b?.near) return;
    b.nearScope?.dispose();
    b.near = null;
    b.nearScope = null;
    if (b.far) b.far.visible = !this.beltHidden;
    if (this.preparedId === id) this.preparedId = null;
    if (this.fadingId === id) this.fadingId = null;
  }

  /**
   * Make `id` the active world (chunk 07): its full view is used (LOD by distance), the previous
   * active world keeps its full view only while it is still within LOD range of the camera (it
   * is released once the flight carries the camera away — no pop while it is large on screen).
   * Gameplay-bound views are rebound with `rebindGameplay`. Returns false if not generated.
   */
  setActiveWorld(id: WorldId): boolean {
    if (id === this.activeId) return true;
    if (!this.prepareWorld(id)) return false;
    if (this.fadingId && this.fadingId !== id) this.releaseWorld(this.fadingId);
    const prevId = this.activeId;
    this.activeId = id;
    this.fadingId = prevId;
    if (this.preparedId === id) this.preparedId = null;
    this.worldSwitches++;
    return true;
  }

  /** Active world switched (transfer arrival): rebuild/rebind every gameplay-bound view. */
  rebindGameplay(gameplay: Gameplay): void {
    const body = this.bodies.get(this.activeId) as WorldBody;
    if (!body.near || !body.nearScope) return;
    const t0 = now();
    this.deposits = new DepositView(this.app, body.nearScope, this.planet, this.view, gameplay.deposits);
    this.deposits.reducedMotion = this.reducedMotion;
    this.environment = new EnvironmentView(this.app, body.nearScope, this.planet, this.view, gameplay.environment);
    this.environment.reducedMotion = this.reducedMotion;
    this.fx?.rebind(this.planet, this.view, this.deposits);
    this.contractView?.setCollision(this.planet.collision);
    this.enemyView?.setCollision(this.planet.collision);
    this.combatFx?.setCenter(this.planet.spec.center, this.planet.collision);
    this.lastRebindMs = now() - t0;
  }

  /** QA only: hide/show every distant world view and the network (A/B screenshot checks). */
  setBeltVisible(on: boolean): boolean {
    this.beltHidden = !on;
    for (const [id, b] of this.bodies) if (b.far && id !== this.activeId) b.far.root.enabled = on;
    if (this.network) this.network.root.enabled = on;
    return true;
  }

  /** QA framing: look at world `id` from `distance` m out on its sun-lit side (`null` = first person). */
  frameWorld(id: WorldId | null, distance: number): boolean {
    if (id === null) {
      this.frameLook(null);
      return true;
    }
    const w = this.belt.worlds.find((x) => x.id === id);
    if (!w) return false;
    const toSun = this.keyDir;
    // Three-quarter view: between the key light and the belt's up so the lit face and limb both show.
    const d = v3(toSun.x * 0.75, toSun.y * 0.75 + 0.5, toSun.z * 0.75);
    const l = Math.hypot(d.x, d.y, d.z);
    const pos = v3(w.center.x + (d.x / l) * distance, w.center.y + (d.y / l) * distance, w.center.z + (d.z / l) * distance);
    this.frameLook(pos, v3(w.center.x, w.center.y, w.center.z), v3(0, 1, 0));
    return true;
  }

  /** Render statistics for diagnostics/tests. */
  get beltStats(): { worlds: number; distant: number; distantTriangles: number; distantDrawCalls: number; strands: number; strandTriangles: number } {
    let worlds = 0, distant = 0, tris = 0, calls = 0;
    for (const b of this.bodies.values()) {
      if (!b.planet) continue;
      worlds++;
      if (b.far?.visible) {
        distant++;
        tris += b.far.triangles;
        calls += b.far.drawCalls;
      }
    }
    return { worlds, distant, distantTriangles: tris, distantDrawCalls: calls, strands: this.network?.strandCount ?? 0, strandTriangles: this.network?.triangles ?? 0 };
  }

  /** Create the per-deposit views and the VFX system once the gameplay systems exist. */
  attachGameplay(gameplay: Gameplay): void {
    const body = this.bodies.get(this.activeId) as WorldBody;
    this.deposits = new DepositView(this.app, body.nearScope ?? this.scope, this.planet, this.view, gameplay.deposits);
    this.environment = new EnvironmentView(this.app, body.nearScope ?? this.scope, this.planet, this.view, gameplay.environment);
    this.environment.reducedMotion = this.reducedMotion;
    this.fx = new FxSystem(this.app, this.scope, this.root, this.planet, this.view, this.camera, this.viewmodel, this.deposits);
    this.enemyView = new EnemyView(this.app, this.scope, this.root, this.planet.collision);
    this.enemyView.reducedMotion = this.reducedMotion;
    this.enemyView.highContrast = this.highContrast;
    this.combatFx = new CombatFx(this.app, this.scope, this.root, this.planet.spec.center, this.camera, this.planet.collision);
    this.combatFx.decals.contrast = this.highContrast ? 'threat' : 'none';
    this.transferFx = new TransferFx(this.app, this.scope, this.root, this.camera);
    this.transferFx.reducedMotion = this.reducedMotion;
    this.deposits.reducedMotion = this.reducedMotion;
    this.fx.reducedMotion = this.reducedMotion;
    this.pendingWarm = true;
  }

  /** Chunk 17: shader warm-up pending (runs on the first FX frame after gameplay attaches). */
  private pendingWarm = false;
  /** Chunk 19: scene-wide shader warm-up (ShaderWarmup.ts). */
  private warmup: SceneWarmup | null = null;
  /** Proxies drawn by the scene warm-up (diagnostics). */
  get warmupProxies(): number {
    return this.warmup?.proxies ?? 0;
  }

  /** Build the contract visuals (hearts / beacon / shuttle) for every generated world. */
  attachContract(_contract: Contract): void {
    if (this.contractView) return;
    this.contractView = new ContractView(this.app, this.scope, this.root, this.camera, this.planet.collision);
    this.contractView.reducedMotion = this.reducedMotion;
    this.contractView.decals.contrast = this.highContrast ? 'objective' : 'none';
    this.contractView.worlds = this.belt.worlds.map((w) => ({ id: w.id, centre: v3(w.center.x, w.center.y, w.center.z), radius: w.radius }));
    this.contractView.hops = (from) => hopCounts(this.belt, from);
    for (const b of this.bodies.values()) if (b.planet) this.contractView.addWorld(b.planet);
  }

  /** Per-frame contract visuals + network dimming around harvested hearts. */
  renderContract(dt: number, contract: Contract, events: readonly ContractEvent[], eye: { x: number; y: number; z: number }, gameplay: Gameplay): void {
    this.contractView?.update(dt, contract, events, eye, gameplay);
    if (this.network) {
      this.network.setHarvested(contract.hearts.harvestOrder);
      this.network.dimTarget = this.escape ? 1 : contract.hearts.harvestOrder.length > 0 ? 0.55 : 0;
    }
  }

  /**
   * Escape sequence (spec §9.2): a real-time external camera over the ACTUAL belt — the shuttle
   * lifts off Last Light and accelerates away while the camera pulls back to frame the belt, the
   * worlds pulse in synchrony and the strands dim around the harvested hearts.
   */
  startEscape(contract: Contract): boolean {
    const b = contract.extraction.beacon;
    if (!b) return false;
    const up = v3(b.landingUp.x, b.landingUp.y, b.landingUp.z);
    const axis = v3(b.hullAxis.x, b.hullAxis.y, b.hullAxis.z);
    // Course: climb off the extraction world toward a point between the final belt vantage and
    // the belt centre — in front of every world from the pull-back camera — so the departing
    // shuttle is never hidden behind a world and stays in frame on every seed.
    const v = this.beltVantage();
    const aim = v3(v.pos.x * 0.45 + v.target.x * 0.55, v.pos.y * 0.45 + v.target.y * 0.55, v.pos.z * 0.45 + v.target.z * 0.55);
    const toCen = v3(aim.x - b.landing.x, aim.y - b.landing.y, aim.z - b.landing.z);
    const tl = Math.hypot(toCen.x, toCen.y, toCen.z) || 1;
    toCen.x /= tl; toCen.y /= tl; toCen.z /= tl;
    const dir = v3(toCen.x, toCen.y, toCen.z);
    const ku = dir.x * up.x + dir.y * up.y + dir.z * up.z;
    if (ku < 0.4) { dir.x += up.x * (0.4 - ku); dir.y += up.y * (0.4 - ku); dir.z += up.z * (0.4 - ku); }
    const l = Math.hypot(dir.x, dir.y, dir.z) || 1;
    dir.x /= l; dir.y /= l; dir.z /= l;
    const from = v3(b.landing.x, b.landing.y, b.landing.z);
    const camNear = v3(from.x + up.x * 3.2 + b.rampDir.x * 13 - axis.x * 5, from.y + up.y * 3.2 + b.rampDir.y * 13 - axis.y * 5, from.z + up.z * 3.2 + b.rampDir.z * 13 - axis.z * 5);
    this.escape = { t: 0, duration: EXTRACTION.escapeSeconds, from, up, dir, axis, camNear, camFar: v.pos, lookFar: v.target };
    this.viewmodel.setVisible(false);
    return true;
  }

  /** Advance the escape sequence by real time; returns true when it has finished. */
  updateEscape(dt: number, contract: Contract): boolean {
    const e = this.escape;
    const cv = this.contractView;
    if (!e) return true;
    e.t += dt;
    const t = e.t;
    // Shuttle: lift off (0–0.9 s), then accelerate away along a climbing course.
    const lift = 3.2 * smooth01(t / 0.9);
    const s = t > 0.9 ? 0.5 * 22 * (t - 0.9) * (t - 0.9) : 0;
    const pos = v3(e.from.x + e.up.x * lift + e.dir.x * s, e.from.y + e.up.y * lift + e.dir.y * s, e.from.z + e.up.z * lift + e.dir.z * s);
    const k = smooth01((t - 0.7) / 1.4);
    const fwd = v3(e.axis.x * (1 - k) + e.dir.x * k, e.axis.y * (1 - k) + e.dir.y * k, e.axis.z * (1 - k) + e.dir.z * k);
    const fl = Math.hypot(fwd.x, fwd.y, fwd.z) || 1;
    fwd.x /= fl; fwd.y /= fl; fwd.z /= fl;
    const side = v3(e.up.y * fwd.z - e.up.z * fwd.y, e.up.z * fwd.x - e.up.x * fwd.z, e.up.x * fwd.y - e.up.y * fwd.x);
    const sl = Math.hypot(side.x, side.y, side.z) || 1;
    side.x /= sl; side.y /= sl; side.z /= sl;
    const upS = v3(fwd.y * side.z - fwd.z * side.y, fwd.z * side.x - fwd.x * side.z, fwd.x * side.y - fwd.y * side.x);
    // Model basis: +X = nose (fwd), +Y = up, +Z = side.
    const q = qFromBasis(quat(), fwd, upS, v3(-side.x, -side.y, -side.z));
    cv?.setShuttlePose(pos, new Quat(q.x, q.y, q.z, q.w));
    this.escapeShuttle.x = pos.x; this.escapeShuttle.y = pos.y; this.escapeShuttle.z = pos.z;
    if (cv && dt > 0) {
      const back = v3(-fwd.x, -fwd.y, -fwd.z);
      const cp = this.camera.worldPosition;
      const cd = Math.hypot(pos.x - cp.x, pos.y - cp.y, pos.z - cp.z);
      cv.glint(v3(pos.x - fwd.x * 2.4 + upS.x * 1.2, pos.y - fwd.y * 2.4 + upS.y * 1.2, pos.z - fwd.z * 2.4 + upS.z * 1.2), Math.max(1.4, cd * 0.05), Math.min(1, t / 0.9) * 1.2);
      for (let i = 0; i < 2; i++) cv.thrust(v3(pos.x + back.x * 2.6 + upS.x * 1.2, pos.y + back.y * 2.6 + upS.y * 1.2, pos.z + back.z * 2.6 + upS.z * 1.2), back, 1 + Math.min(2, s / 40));
    }
    // Camera: close external shot → chase behind the climbing shuttle (the extraction world falls
    // away below, so it can never hide the craft) → pull back and up to frame the whole belt, the
    // look target keeping the shuttle weighted in frame until the end.
    const side0 = v3(e.up.y * e.dir.z - e.up.z * e.dir.y, e.up.z * e.dir.x - e.up.x * e.dir.z, e.up.x * e.dir.y - e.up.y * e.dir.x);
    const s0 = Math.hypot(side0.x, side0.y, side0.z) || 1;
    const chase = v3(
      pos.x - e.dir.x * 16 + e.up.x * 6 + (side0.x / s0) * 7,
      pos.y - e.dir.y * 16 + e.up.y * 6 + (side0.y / s0) * 7,
      pos.z - e.dir.z * 16 + e.up.z * 6 + (side0.z / s0) * 7,
    );
    const ch = smooth01((t - 0.8) / 1.2);
    const near = v3(e.camNear.x + (chase.x - e.camNear.x) * ch, e.camNear.y + (chase.y - e.camNear.y) * ch, e.camNear.z + (chase.z - e.camNear.z) * ch);
    const c = smooth01((t - 1.9) / 3.0);
    const camPos = v3(near.x + (e.camFar.x - near.x) * c, near.y + (e.camFar.y - near.y) * c, near.z + (e.camFar.z - near.z) * c);
    const lk = smooth01((t - 2.1) / 2.8) * 0.65;
    const look = v3(pos.x + (e.lookFar.x - pos.x) * lk, pos.y + (e.lookFar.y - pos.y) * lk, pos.z + (e.lookFar.z - pos.z) * lk);
    const camUp = c < 0.5 ? e.up : v3(0, 1, 0);
    this.camera.setOverride(new Vec3(camPos.x, camPos.y, camPos.z), new Vec3(look.x, look.y, look.z), new Vec3(camUp.x, camUp.y, camUp.z));
    // The organism: every world pulses in synchrony; strands breathe together and dim at the nodes.
    const pulse = this.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 0.8);
    if (cv) for (const w of this.belt.worlds) cv.halo(w.center, w.radius * 2.7, (0.1 + 0.32 * pulse) * Math.min(1, t / 1.2), camPos);
    if (this.network) this.network.sync = 0.35 * pulse * Math.min(1, t / 1.2);
    void contract;
    return t >= e.duration;
  }

  /** Last escape shuttle position (tests: framing check). */
  readonly escapeShuttle = v3();

  /** Escape framing check (tests): the shuttle's position in screen pixels and whether it is in front. */
  escapeShuttleScreen(): { x: number; y: number; z: number } | null {
    const cam = this.camera.entity.camera;
    if (!this.escape || !cam) return null;
    const out = new Vec3();
    cam.worldToScreen(new Vec3(this.escapeShuttle.x, this.escapeShuttle.y, this.escapeShuttle.z), out);
    return { x: out.x, y: out.y, z: out.z };
  }

  /** Viewpoint above the band where the seven worlds overlap least, looking at the centroid. */
  beltVantage(scale = 1.5): { pos: V3; target: V3 } {
    const cen = v3();
    for (const w of this.belt.worlds) addScaled(cen, cen, w.center, 1 / this.belt.worlds.length);
    let span = 0;
    for (const w of this.belt.worlds) span = Math.max(span, Math.hypot(w.center.x - cen.x, w.center.y - cen.y, w.center.z - cen.z) + w.radius);
    const dir = v3();
    const pos = v3(cen.x, cen.y + span * scale, cen.z);
    let best = -Infinity;
    const N = 240;
    for (let i = 0; i < N; i++) {
      fibonacciDirection(i, N, dir);
      if (dir.y < 0.3 || dir.y > 0.85) continue;
      const cam = addScaled(v3(), cen, dir, span * scale);
      const proj = this.belt.worlds.map((w) => {
        const d = v3(w.center.x - cam.x, w.center.y - cam.y, w.center.z - cam.z);
        const l = Math.hypot(d.x, d.y, d.z);
        return { d: v3(d.x / l, d.y / l, d.z / l), r: Math.asin(Math.min(1, (w.radius + 2) / l)) };
      });
      let score = Infinity;
      for (let a = 0; a < proj.length; a++) for (let b = a + 1; b < proj.length; b++) {
        const pa = proj[a]!, pb = proj[b]!;
        const sep = Math.acos(Math.max(-1, Math.min(1, pa.d.x * pb.d.x + pa.d.y * pb.d.y + pa.d.z * pb.d.z)));
        score = Math.min(score, sep - pa.r - pb.r);
      }
      if (score > best) {
        best = score;
        pos.x = cam.x; pos.y = cam.y; pos.z = cam.z;
      }
    }
    return { pos, target: cen };
  }

  /** Targeting devices beside the active world's launch pads (built once per full view). */
  setPads(pads: readonly LaunchPad[]): void {
    const body = this.bodies.get(this.activeId) as WorldBody;
    if (body.near && body.nearScope) this.transferFx?.buildDevices(body.near, body.nearScope, pads);
  }

  /** Per-frame pad / path-preview / flight effects. */
  renderTravel(dt: number, state: TravelVisualState, events: readonly TravelFeedback[]): void {
    this.transferFx?.update(dt, state, events);
  }

  /** Per-frame VFX + deposit reactions (after `render`, so mounts use this frame's camera). */
  renderFx(dt: number, events: readonly FeedbackEvent[], gameplay: Gameplay, alpha = 1): void {
    // Only once the run camera is live (the root is disabled behind the deploy screen, so nothing
    // would be drawn — the first attempt compiled nothing).
    if (this.pendingWarm && this.root.enabled && this.enemyView && this.fx) {
      // Shader warm-up (GPU_QA §3.3): creature forward + shadow programs and the muzzle flashes
      // compile now, as sub-pixel specks 1.2 m ahead of the camera, not at first contact / shot.
      this.pendingWarm = false;
      const p = this.camera.worldPosition;
      const f = this.camera.entity.forward;
      const at = v3(p.x + f.x * 1.2, p.y + f.y * 1.2, p.z + f.z * 1.2);
      this.enemyView.warmUp(at);
      this.fx.warmFrames = 3;
      // Chunk 19: every other material of the run (flight FX, pods behind the player, contract
      // visuals, destination-only views) — so the first flight / arrival compiles nothing.
      this.warmup ??= new SceneWarmup(this.app.graphicsDevice, this.scope, this.app.root);
      this.warmup.warm(this.root, at, [...environmentWarmMaterials(this.scope), ...(this.contractView?.warmMaterials() ?? [])]);
    }
    this.warmup?.update();
    this.deposits?.update(dt);
    if (!gameplay.detached) this.environment?.update(dt, gameplay.worldStates.get(gameplay.planet.spec.id).alarm, gameplay.globalTier);
    if (this.network) this.network.targetTier = gameplay.globalTier;
    this.enemyView?.update(gameplay.enemies.enemies, alpha, dt, gameplay.enemies.time, this.camera.worldPosition, this.combatFx?.batch ?? null);
    this.combatFx?.update(dt, events, gameplay);
    this.fx?.update(dt, events, gameplay);
  }

  /** World-space spawn foot position. */
  spawnFoot(out: V3 = v3()): V3 {
    const c = this.planet.spec.center;
    const p = this.planet.layout.spawn.position;
    out.x = c.x + p.x;
    out.y = c.y + p.y;
    out.z = c.z + p.z;
    return out;
  }

  setActive(active: boolean): void {
    this.root.enabled = active;
    this.lighting.setActive(active);
  }

  /** Ground telegraph colour mode in effect (tests: high-contrast setting reaches the 3D decals). */
  get telegraphContrast(): string {
    return this.combatFx?.decals.contrast ?? 'none';
  }

  setFov(fov: number): void {
    this.camera.setFov(fov);
  }

  setFx(fx: CameraFxSettings): void {
    this.camera.setFx(fx);
    this.viewmodel.reducedMotion = fx.reducedMotion;
    this.reducedMotion = fx.reducedMotion;
    this.debris.reducedMotion = fx.reducedMotion;
    this.postFx.setReducedMotion(fx.reducedMotion);
    if (this.deposits) this.deposits.reducedMotion = fx.reducedMotion;
    if (this.fx) this.fx.reducedMotion = fx.reducedMotion;
    if (this.enemyView) this.enemyView.reducedMotion = fx.reducedMotion;
    if (this.environment) this.environment.reducedMotion = fx.reducedMotion;
    if (this.combatFx) this.combatFx.reducedMotion = fx.reducedMotion;
    if (this.transferFx) this.transferFx.reducedMotion = fx.reducedMotion;
    if (this.contractView) this.contractView.reducedMotion = fx.reducedMotion;
    this.highContrast = !!fx.highContrast;
    if (this.enemyView) this.enemyView.highContrast = this.highContrast;
    if (this.combatFx) this.combatFx.decals.contrast = this.highContrast ? 'threat' : 'none';
    if (this.contractView) this.contractView.decals.contrast = this.highContrast ? 'objective' : 'none';
  }

  /** Per-frame: camera from interpolated player state, viewmodel animation, sky + LOD follow. */
  render(player: PlayerController, alpha: number, dt: number, look: { yawRate: number; pitchRate: number }, ambientDt = 0): void {
    this.pumpPrepare(PREPARE_FRAME_BUDGET_MS);
    this.camera.render(player, alpha, dt);
    this.viewmodel.update({
      dt,
      speed: player.grounded ? player.tangentSpeed : 0,
      grounded: player.grounded,
      yawRate: look.yawRate,
      pitchRate: look.pitchRate,
      radialSpeed: player.radialSpeed,
    }, PLAYER.walkSpeed);
    const p = this.camera.worldPosition;
    this.sky.follow(p);
    this.debris.update(dt > 0 ? dt : ambientDt);
    const c = (this.bodies.get(this.activeId) as WorldBody).def.center;
    const lu = this.lightUp;
    lu.x = p.x - c.x; lu.y = p.y - c.y; lu.z = p.z - c.z;
    const ll = Math.hypot(lu.x, lu.y, lu.z) || 1;
    lu.x /= ll; lu.y /= ll; lu.z /= ll;
    const fw = this.camera.entity.forward;
    this.lightView.x = fw.x; this.lightView.y = fw.y; this.lightView.z = fw.z;
    this.lighting.update(lu, this.lightView);
    // Chunk 18 shader detail: light directions for cap translucency and the active world for the
    // violet ground haze (art/ShaderDetail.ts).
    const def = (this.bodies.get(this.activeId) as WorldBody).def;
    this.detailActive.x = c.x; this.detailActive.y = c.y; this.detailActive.z = c.z; this.detailActive.radius = def.radius;
    setDetailGlobals(this.app.graphicsDevice, { sunDir: this.sunDir, keyDir: this.keyDir, active: this.hazeOff ? null : this.detailActive });
    this.updateLod(p);
    // Results / escape: the fungal pulse keeps moving on real time while the run is frozen.
    this.network?.update(dt > 0 ? dt : ambientDt);
  }

  /**
   * Every world with a full view (active, prepared destination, departing world) shows it within
   * 4 R of the camera and its distant view beyond; other worlds are always distant. The departing
   * world's full view is released once the camera is well beyond its LOD range.
   */
  private updateLod(p: { x: number; y: number; z: number }): void {
    for (const [id, b] of this.bodies) {
      b.far?.updateLod(p);
      if (!b.near) continue;
      const high = b.near.updateLod(p);
      b.near.root.enabled = high;
      if (b.far) b.far.visible = !high && !(this.beltHidden && id !== this.activeId);
      if (id === this.fadingId && !high) {
        const c = b.def.center;
        if (Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) > b.def.radius * 4 + 12) this.releaseWorld(id);
      }
    }
  }

  /** Worlds currently holding a full-detail view (diagnostics/tests). */
  get fullViews(): WorldId[] {
    return [...this.bodies].filter(([, b]) => b.near).map(([id]) => id);
  }

  /** QA framing: camera at `pos` looking at `target` (viewmodel hidden), or back to first person. */
  frameLook(pos: V3 | null, target?: V3, up?: V3): void {
    if (!pos || !target || !up) {
      this.camera.setOverride(null);
      this.viewmodel.setVisible(true);
      return;
    }
    this.camera.setOverride(new Vec3(pos.x, pos.y, pos.z), new Vec3(target.x, target.y, target.z), new Vec3(up.x, up.y, up.z));
    this.viewmodel.setVisible(false);
  }

  /**
   * QA framing presets (test hooks only): detach the camera to a world pose for screenshots.
   * 'spawn-wide' pulls back and up behind the spawn; 'ridge' is a low grazing view; 'orbit'
   * frames the whole planet. `null` returns to the first-person view.
   */
  framePreset(preset: FramePreset | null): boolean {
    if (preset === null) {
      this.camera.setOverride(null);
      this.viewmodel.setVisible(true);
      return true;
    }
    const { layout, spec } = this.planet;
    const c = spec.center;
    const up = layout.spawn.dir;
    const f = layout.spawn.forward;
    const base = this.spawnFoot();
    const pos = v3();
    const target = v3();
    if (preset === 'spawn-wide') {
      addScaled(pos, base, f, -6);
      addScaled(pos, pos, up, 5.5);
      addScaled(target, base, f, 10);
      addScaled(target, target, up, -1.5);
    } else if (preset === 'ridge') {
      addScaled(pos, base, up, 1.0);
      addScaled(target, base, f, 14);
      addScaled(target, target, up, -1.5);
    } else if (preset === 'belt') {
      // Overview of the whole belt: search viewpoints above the band for the one where the seven
      // discs overlap least (every biome visible), looking at the centroid.
      const cen = v3();
      for (const w of this.belt.worlds) addScaled(cen, cen, w.center, 1 / this.belt.worlds.length);
      let span = 0;
      for (const w of this.belt.worlds) span = Math.max(span, Math.hypot(w.center.x - cen.x, w.center.y - cen.y, w.center.z - cen.z) + w.radius);
      const dir = v3();
      let best = -Infinity;
      const N = 240;
      for (let i = 0; i < N; i++) {
        fibonacciDirection(i, N, dir);
        if (dir.y < 0.3 || dir.y > 0.85) continue;
        const cam = addScaled(v3(), cen, dir, span * 1.5);
        const proj = this.belt.worlds.map((w) => {
          const d = v3(w.center.x - cam.x, w.center.y - cam.y, w.center.z - cam.z);
          const l = Math.hypot(d.x, d.y, d.z);
          return { d: v3(d.x / l, d.y / l, d.z / l), r: Math.asin(Math.min(1, (w.radius + 2) / l)) };
        });
        let score = Infinity;
        for (let a = 0; a < proj.length; a++) for (let b = a + 1; b < proj.length; b++) {
          const pa = proj[a]!, pb = proj[b]!;
          const sep = Math.acos(Math.max(-1, Math.min(1, pa.d.x * pb.d.x + pa.d.y * pb.d.y + pa.d.z * pb.d.z)));
          score = Math.min(score, sep - pa.r - pb.r);
        }
        if (score > best) {
          best = score;
          pos.x = cam.x; pos.y = cam.y; pos.z = cam.z;
        }
      }
      target.x = cen.x; target.y = cen.y; target.z = cen.z;
      this.camera.setOverride(new Vec3(pos.x, pos.y, pos.z), new Vec3(target.x, target.y, target.z), new Vec3(0, 1, 0));
      this.viewmodel.setVisible(false);
      return true;
    } else {
      const R = spec.radius;
      const side = cross(v3(), f, up);
      addScaled(pos, c, up, R * 2.2);
      addScaled(pos, pos, side, R * 1.3);
      addScaled(pos, pos, f, -R * 0.8);
      addScaled(target, c, up, R * 0.15);
    }
    this.camera.setOverride(new Vec3(pos.x, pos.y, pos.z), new Vec3(target.x, target.y, target.z), new Vec3(up.x, up.y, up.z));
    this.viewmodel.setVisible(false);
    return true;
  }
}

function smooth01(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}
