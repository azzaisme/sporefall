/**
 * Planet generation (spec §5.2 steps 3–8 for ONE world): seeded terrain sampler → reserved
 * circles + flattening masks → prop catalogue → placement → collision → navigation → validation.
 * Pure (no GPU); `PlanetView` renders the result. Chunk 06's belt generator calls
 * `generatePlanet` once per world with the role, template key, radius, centre, seed and pad
 * directions toward graph neighbours.
 */
import { biomeFor, type Biome } from '../config/biomes';
import { BELT, type WorldRoleId } from '../config/world';
import { buildModelCatalog, type ModelDef, type ShapeDef } from '../art/ProceduralModels';
import { deriveSeed } from '../math/seededRandom';
import { angleBetween } from '../math/sphere';
import { set, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { CollisionLayer, CollisionWorld } from './CollisionWorld';
import { NavigationGraph, DEFAULT_NAV_OPTIONS } from './NavigationGraph';
import { masksFor, placeContentSteps, placeReserved, runToEnd, type PlanetLayout, type PropInstance, type ReservedCircle } from './Placement';
import { TerrainSampler } from './TerrainSampler';
import { addTerminalCollision, terminalFrame, type TerminalFrame } from './TerminalSite';
import { framingColliders, planSolidDressing } from './SetDressing';
import { addBeaconCollision, addHeartCollision, beaconFrame, heartFrame, type BeaconFrame, type HeartFrame, type HeartShapes } from './ContractSites';

export interface PlanetSpec {
  readonly id: string;
  /** World template key (S, G, C, A, B, D, X) — selects the biome. */
  readonly templateKey: string;
  readonly role: WorldRoleId;
  readonly name: string;
  readonly radius: number;
  /** Planet seed (derive from the run seed + world id). */
  readonly seed: number;
  readonly center: ReadonlyV3;
  /** Launch/landing pads, one per graph neighbour. */
  readonly padCount: number;
  /** Optional planet-local unit directions toward neighbours (pads are placed near them). */
  readonly padDirections?: readonly ReadonlyV3[];
  /** Optional fixed arrival direction + first-view tangent (start world, from the belt). */
  readonly arrivalDir?: ReadonlyV3;
  readonly viewDir?: ReadonlyV3;
}

export interface PlanetValidation {
  readonly ok: boolean;
  readonly issues: readonly string[];
}

export interface PlanetData {
  readonly spec: PlanetSpec;
  readonly biome: Biome;
  readonly sampler: TerrainSampler;
  readonly layout: PlanetLayout;
  readonly catalog: ReadonlyMap<string, ModelDef>;
  readonly collision: CollisionWorld;
  readonly nav: NavigationGraph;
  readonly validation: PlanetValidation;
  /** Shape handles per prop id (for removal when deposits deplete). */
  readonly propShapes: ReadonlyMap<string, readonly number[]>;
  /** VANTA supply station frame (start / resource / extraction worlds), or null. */
  readonly terminal: TerminalFrame | null;
  /** Fungal heart + tendrils (heart worlds), or null; `heartShapes` = its solid cage/core shapes. */
  readonly heart: HeartFrame | null;
  readonly heartShapes: HeartShapes | null;
  /** Last Light beacon + shuttle landing zone (extraction world), or null. */
  readonly beacon: BeaconFrame | null;
  readonly timings: { readonly totalMs: number; readonly attempts: number };
}

/** Transform a model-space point by a placed prop's frame/scale/position into world space. */
export function propToWorld(prop: PropInstance, center: ReadonlyV3, p: readonly [number, number, number], out: V3): V3 {
  const f = prop.frame;
  const s = prop.scale;
  return set(
    out,
    center.x + prop.position.x + (f.right.x * p[0] + f.up.x * p[1] + f.forward.x * p[2]) * s,
    center.y + prop.position.y + (f.right.y * p[0] + f.up.y * p[1] + f.forward.y * p[2]) * s,
    center.z + prop.position.z + (f.right.z * p[0] + f.up.z * p[1] + f.forward.z * p[2]) * s,
  );
}

function registerShape(world: CollisionWorld, prop: PropInstance, def: ShapeDef, layer: number): number {
  const c = world.center;
  const s = prop.scale;
  if (def.type === 'sphere') return world.addSphere(propToWorld(prop, c, def.c, v3()), def.r * s, layer, prop.id);
  if (def.type === 'capsule') return world.addCapsule(propToWorld(prop, c, def.a, v3()), propToWorld(prop, c, def.b, v3()), def.r * s, layer, prop.id);
  const f = prop.frame;
  const cy = Math.cos(def.yaw);
  const sy = Math.sin(def.yaw);
  // Model-space box axes rotated by yaw around +Y, then into the prop frame.
  const toWorldDir = (x: number, y: number, z: number): V3 => {
    const o = v3(f.right.x * x + f.up.x * y + f.forward.x * z, f.right.y * x + f.up.y * y + f.forward.y * z, f.right.z * x + f.up.z * y + f.forward.z * z);
    const l = Math.hypot(o.x, o.y, o.z);
    return set(o, o.x / l, o.y / l, o.z / l);
  };
  return world.addBox(
    propToWorld(prop, c, def.c, v3()),
    toWorldDir(cy, 0, -sy),
    toWorldDir(0, 1, 0),
    toWorldDir(sy, 0, cy),
    v3(def.half[0] * s, def.half[1] * s, def.half[2] * s),
    layer,
    prop.id,
  );
}

export interface CollisionBuild {
  world: CollisionWorld;
  propShapes: Map<string, number[]>;
  terminal: TerminalFrame | null;
  heart: HeartFrame | null;
  heartShapes: HeartShapes | null;
  beacon: BeaconFrame | null;
}

/** Owner tag of the free framing set-dressing colliders (chunk 16b). */
export const DRESSING_OWNER = 'dressing';
/** Owner tag of the chunk 19 tall framing colliders (every world). */
export const DRESSING_TALL_OWNER = 'dressing-tall';

export function buildCollision(sampler: TerrainSampler, center: ReadonlyV3, layout: PlanetLayout, catalog: ReadonlyMap<string, ModelDef>, dressing?: { biome: Biome; seed: number; start: boolean }): CollisionBuild {
  const world = new CollisionWorld(center, sampler);
  const propShapes = new Map<string, number[]>();
  for (const prop of layout.props) {
    if (!prop.solid) continue;
    const def = catalog.get(prop.model);
    if (!def) continue;
    const layer = prop.category === 'deposit' ? CollisionLayer.DEPOSIT : CollisionLayer.PROP;
    const handles = def.shapes.map((sh) => registerShape(world, prop, sh, layer));
    propShapes.set(prop.id, handles);
  }
  // The upgrade station on its reserved site is solid (walk around it; shots stop on it).
  const terminal = terminalFrame(layout, sampler, center);
  if (terminal) addTerminalCollision(world, terminal);
  // Contract sites (spec §9): the heart's root cage + core and the Last Light beacon are solid.
  const heart = heartFrame(layout, sampler, center);
  const heartShapes = heart ? addHeartCollision(world, heart) : null;
  const beacon = beaconFrame(layout, sampler, center);
  if (beacon) addBeaconCollision(world, beacon);
  // Chunk 16b: the start world's free framing set dressing is solid; chunk 19: so is the tall
  // framing on EVERY world (giant mushrooms, crystal walls, boulders, arches). Registered before the
  // nav graph is built, so wildlife routes around them. Same pieces as `PlanetView` draws (same
  // layout, seed and RNG) and identical on every quality preset (no detail-level input).
  if (dressing) {
    const plan = planSolidDressing({ layout, sampler, biome: dressing.biome, seed: dressing.seed, start: dressing.start });
    const w = (p: ReadonlyV3): V3 => v3(p.x + center.x, p.y + center.y, p.z + center.z);
    for (const c of framingColliders(plan)) {
      const owner = plan.pieces[c.piece]?.role === 'tall' ? DRESSING_TALL_OWNER : DRESSING_OWNER;
      if (c.kind === 'sphere') world.addSphere(w(c.a), c.r, CollisionLayer.PROP, owner);
      else world.addCapsule(w(c.a), w(c.b), c.r, CollisionLayer.PROP, owner);
    }
  }
  return { world, propShapes, terminal, heart, heartShapes, beacon };
}

/** Validate reachability/clearance of the mandatory points (spec §5.2 step 8). */
export function validatePlanet(layout: PlanetLayout, world: CollisionWorld, nav: NavigationGraph): PlanetValidation {
  const issues: string[] = [];
  const c = world.center;
  const R = world.sampler.radius;
  const p = v3();
  const tolerance = DEFAULT_NAV_OPTIONS.spacing * 2.2;
  const reach = (label: string, dir: ReadonlyV3, extra = 0): void => {
    const r = world.sampler.surfaceRadius(dir);
    set(p, c.x + dir.x * r, c.y + dir.y * r, c.z + dir.z * r);
    const d = nav.distanceToGraph(p);
    if (d > tolerance + extra) issues.push(`${label} unreachable (${d.toFixed(1)} m from nav graph)`);
  };
  for (const rc of layout.reserved) reach(`reserved ${rc.id}`, rc.dir);
  for (const prop of layout.props) if (prop.category === 'deposit') reach(`deposit ${prop.id}`, prop.dir, prop.footprint);
  for (const a of layout.anchors) reach(`anchor ${a.id}`, a.dir);
  // Spawn body must be clear.
  const sp = layout.spawn.position;
  set(p, c.x + sp.x + layout.spawn.dir.x * 0.9, c.y + sp.y + layout.spawn.dir.y * 0.9, c.z + sp.z + layout.spawn.dir.z * 0.9);
  const hits: number[] = [];
  if (world.overlapSphere(p, 0.5, CollisionLayer.PROP | CollisionLayer.DEPOSIT, hits) > 0) issues.push('spawn overlaps a solid prop');
  // Solid props never intrude into reserved circles.
  for (const prop of layout.props) {
    if (!prop.solid) continue;
    for (const rc of layout.reserved) {
      const d = angleBetween(prop.dir, rc.dir) * R;
      if (d < rc.radius + prop.footprint * 0.5) issues.push(`${prop.id} intrudes into ${rc.id}`);
    }
  }
  if (nav.mainComponentSize < nav.nodeCount * 0.85) issues.push(`nav graph fragmented (${nav.mainComponentSize}/${nav.nodeCount} in main component)`);
  return { ok: issues.length === 0, issues };
}

/** The data a belt-level validation needs (a full `PlanetData`, or a survey without nav). */
export type PlanetSurvey = Pick<PlanetData, 'spec' | 'biome' | 'sampler' | 'layout' | 'catalog' | 'collision'> & { readonly validation?: PlanetValidation };

/**
 * Terrain + reserved circles + placement + collision for one world WITHOUT the navigation graph
 * (≈ 6 ms instead of ≈ 170 ms): what the belt-wide seed sweeps validate (landing circles, role
 * sites, budgets, real extents). Same layout as `generatePlanet`'s first attempt.
 */
export function surveyPlanet(spec: PlanetSpec): PlanetSurvey {
  const biome = biomeFor(spec.templateKey);
  const base = new TerrainSampler({ radius: spec.radius, seed: deriveSeed(spec.seed, 'terrain'), shape: biome.terrain });
  const hints = {
    ...(spec.padDirections ? { padDirections: spec.padDirections } : {}),
    ...(spec.arrivalDir ? { arrivalDir: spec.arrivalDir } : {}),
    ...(spec.viewDir ? { viewDir: spec.viewDir } : {}),
  };
  const reserved = placeReserved({ role: spec.role, seed: spec.seed, padCount: spec.padCount, ...hints }, spec.radius);
  const sampler = base.withMasks(masksFor(reserved));
  const catalog = buildModelCatalog(biome.props);
  const layout = runToEnd(placeContentSteps({ role: spec.role, biome, seed: spec.seed, padCount: spec.padCount, catalog, ...hints }, sampler, reserved, 0));
  const { world } = buildCollision(sampler, spec.center, layout, catalog, { biome, seed: spec.seed, start: !!spec.viewDir });
  return { spec, biome, sampler, layout, catalog, collision: world };
}

const MAX_ATTEMPTS = 4;

/** Generate one planet. Deterministic for a given spec. Bounded retries; never loops forever. */
export function generatePlanet(spec: PlanetSpec): PlanetData {
  return runToEnd(generatePlanetSteps(spec));
}

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * `generatePlanet` as a generator yielding between (and inside) the expensive steps — placement,
 * collision, navigation — so callers can spread generation across frames (`BeltBuilder`).
 * `timings.totalMs` counts only time spent inside the generator (excludes time between yields).
 */
export function* generatePlanetSteps(spec: PlanetSpec): Generator<void, PlanetData> {
  let busy = 0;
  let t = now();
  const pause = function* (): Generator<void, void> {
    busy += now() - t;
    yield;
    t = now();
  };
  const biome = biomeFor(spec.templateKey);
  const base = new TerrainSampler({ radius: spec.radius, seed: deriveSeed(spec.seed, 'terrain'), shape: biome.terrain });
  const hints = {
    ...(spec.padDirections ? { padDirections: spec.padDirections } : {}),
    ...(spec.arrivalDir ? { arrivalDir: spec.arrivalDir } : {}),
    ...(spec.viewDir ? { viewDir: spec.viewDir } : {}),
  };
  const reserved: ReservedCircle[] = placeReserved({ role: spec.role, seed: spec.seed, padCount: spec.padCount, ...hints }, spec.radius);
  const sampler = base.withMasks(masksFor(reserved));
  const catalog = buildModelCatalog(biome.props);
  const input = { role: spec.role, biome, seed: spec.seed, padCount: spec.padCount, catalog, ...hints };
  yield* pause();
  let layout: PlanetLayout | null = null;
  let world: CollisionWorld | null = null;
  let propShapes = new Map<string, number[]>();
  let terminal: TerminalFrame | null = null;
  let heart: HeartFrame | null = null;
  let heartShapes: HeartShapes | null = null;
  let beacon: BeaconFrame | null = null;
  let nav: NavigationGraph | null = null;
  let validation: PlanetValidation = { ok: false, issues: ['not generated'] };
  let attempts = 0;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    attempts++;
    const place = placeContentSteps(input, sampler, reserved, attempt);
    for (;;) {
      const r = place.next();
      if (r.done) {
        layout = r.value;
        break;
      }
      yield* pause();
    }
    ({ world, propShapes, terminal, heart, heartShapes, beacon } = buildCollision(sampler, spec.center, layout, catalog, { biome, seed: spec.seed, start: !!spec.viewDir }));
    yield* pause();
    const navSteps = NavigationGraph.buildSteps(world);
    for (;;) {
      const r = navSteps.next();
      if (r.done) {
        nav = r.value;
        break;
      }
      yield* pause();
    }
    validation = validatePlanet(layout, world, nav);
    if (validation.ok) break;
    yield* pause();
  }
  if (!validation.ok && layout && world && nav) {
    // Deterministic fallback: drop solid cluster props one at a time (nearest to a problem first
    // is not needed for correctness) until valid, then rebuild.
    let props = layout.props.slice();
    const clusters = props.filter((p) => p.category === 'cluster');
    for (const victim of clusters) {
      props = props.filter((p) => p.clusterId !== victim.clusterId);
      layout = { ...layout, props };
      ({ world, propShapes, terminal, heart, heartShapes, beacon } = buildCollision(sampler, spec.center, layout, catalog, { biome, seed: spec.seed, start: !!spec.viewDir }));
      nav = NavigationGraph.build(world);
      validation = validatePlanet(layout, world, nav);
      attempts++;
      if (validation.ok) break;
      yield* pause();
    }
  }
  busy += now() - t;
  return {
    spec,
    biome,
    sampler,
    layout: layout as PlanetLayout,
    catalog,
    collision: world as CollisionWorld,
    nav: nav as NavigationGraph,
    validation,
    propShapes,
    terminal,
    heart,
    heartShapes,
    beacon,
    timings: { totalMs: busy, attempts },
  };
}

/** Default Safehaven spec for a run seed (chunk 06 replaces with the belt generator). */
export function safehavenSpec(runSeed: number): PlanetSpec {
  return {
    id: 'S',
    templateKey: 'S',
    role: 'start',
    name: 'Safehaven',
    radius: 18,
    seed: deriveSeed(runSeed, 'world.S'),
    center: { x: 0, y: 0, z: 0 },
    padCount: 2,
  };
}

export { BELT };
