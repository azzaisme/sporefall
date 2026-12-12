/**
 * Placement (spec §5.2 steps 5–6, §5.3) — deterministic spherical Poisson placement of reserved
 * anchor circles, deposits, solid landmark clusters, decorative scatter and gameplay anchors.
 *
 * Everything is in PLANET-LOCAL coordinates with geodesic (great-circle) spacing, never flat
 * XZ grids. Budgets come from `CONTENT_BUDGETS[role]`, look/weights from the biome, so every
 * world role uses the same code path. Pure and seeded: same inputs → identical layout.
 *
 * Pipeline: reserved circles (arrival, pads, terminal, heart arena) → terrain masks (flatten) →
 * deposits (two guaranteed near the arrival, value rising with distance) → solid clusters →
 * gameplay anchors (spore pods, ambient spawns, vein nodes, heart tendrils) → springcaps on pads →
 * decorative scatter (mostly grouped around cluster bases for an authored look).
 */
import type { Biome, SignatureCluster } from '../config/biomes';
import { BELT, CONTENT_BUDGETS, type WorldRoleId } from '../config/world';
import type { DepositTier, ModelDef } from '../art/ProceduralModels';
import { MODEL_KEYS } from '../art/ProceduralModels';
import { BIOME_MODEL_KEYS } from '../art/BiomeModels';
import { clamp } from '../math/noise';
import { deriveSeed, Rng } from '../math/seededRandom';
import { angleBetween, frameFromUpYaw, offsetDirection, randomDirection, tangentBasis, type Frame } from '../math/sphere';
import { clone, cross, dot, normalize, set, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { FlatMask, TerrainSampler } from './TerrainSampler';

/**
 * Reserved circle kinds (spec §5.2 step 5): safe arrival (6 m), launch pad + landing circle per
 * graph neighbour (3 m each), terminal approach (2.5 m), heart arena (10 m), extraction beacon
 * clearing (7 m, Last Light).
 */
export type ReservedKind = 'arrival' | 'pad' | 'landing' | 'terminal' | 'heart' | 'beacon';

export interface ReservedCircle {
  readonly id: string;
  readonly kind: ReservedKind;
  /** Unit direction of the centre. */
  readonly dir: V3;
  /** Reserved (flat, prop-free) radius in metres. */
  readonly radius: number;
}

export type PropCategory = 'deposit' | 'cluster' | 'decor' | 'springcap';

export interface PropInstance {
  readonly id: string;
  readonly model: string;
  readonly category: PropCategory;
  readonly tier?: DepositTier;
  readonly clusterId?: string;
  /** Unit direction of the base point. */
  readonly dir: V3;
  /** Planet-local base position (on/just under the surface). */
  readonly position: V3;
  readonly frame: Frame;
  readonly scale: number;
  /** True if the prop has collision shapes (blocks movement and rays). */
  readonly solid: boolean;
  /** Footprint radius at this scale (metres). */
  readonly footprint: number;
}

export type AnchorKind = 'sporePod' | 'ambientSpawn' | 'veinNode' | 'heartTendril';

export interface Anchor {
  readonly id: string;
  readonly kind: AnchorKind;
  readonly dir: V3;
  readonly position: V3;
}

export interface SpawnPoint {
  readonly dir: V3;
  readonly position: V3;
  /** Tangent forward the player faces at spawn (toward a landmark deposit). */
  readonly forward: V3;
  readonly facingId: string;
}

export interface PlanetLayout {
  readonly reserved: readonly ReservedCircle[];
  readonly masks: readonly FlatMask[];
  readonly props: readonly PropInstance[];
  readonly anchors: readonly Anchor[];
  readonly spawn: SpawnPoint;
  readonly stats: { readonly attempts: number; readonly decorTarget: number };
}

export interface PlacementInput {
  readonly role: WorldRoleId;
  readonly biome: Biome;
  readonly seed: number;
  /** Number of launch/landing pads (one per graph neighbour). */
  readonly padCount: number;
  /** Optional preferred pad directions (planet-local unit vectors toward neighbours). */
  readonly padDirections?: readonly ReadonlyV3[];
  /** Optional fixed arrival (spawn) direction (start world: chosen by the belt's spawn view). */
  readonly arrivalDir?: ReadonlyV3;
  /** Optional tangent direction the spawn view should face (start world). */
  readonly viewDir?: ReadonlyV3;
  readonly catalog: ReadonlyMap<string, ModelDef>;
}

/** Blend widths for terrain flattening around reserved circles (metres beyond the radius). */
const MASK_BLEND: Record<ReservedKind, number> = { arrival: 3.5, pad: 2.5, landing: 2.5, terminal: 2, heart: 4, beacon: 4 };

/** Beacon clearing radius on the extraction world (broad landing clearing, spec §5.1). */
export const BEACON_RADIUS = 7;

const MAX_TRIES = 400;

const SIGNATURE_CLUSTERS: readonly SignatureCluster[] = ['shelf', 'vent', 'coral', 'roots', 'canopy', 'spires'];

interface Occupied {
  dir: V3;
  /** Exclusion radius in metres. */
  r: number;
  solid: boolean;
}

/**
 * Choose reserved circles (no terrain dependency except slope checks done later via masks).
 * Order: [arrival when fixed] → pads (near the preferred directions toward neighbours) → one
 * landing circle 8–11 m from each pad → [random arrival ≥ 12 m from pads] → terminal (8–13 m
 * from the arrival) / heart arena (≈ antipode) / beacon clearing (14–22 m from the arrival).
 * Ids: `arrival`, `pad-<i>`, `landing-<i>` (i = neighbour/link index), `terminal`, `heart`, `beacon`.
 */
export function placeReserved(input: Pick<PlacementInput, 'role' | 'seed' | 'padCount' | 'padDirections' | 'arrivalDir' | 'viewDir'>, radius: number): ReservedCircle[] {
  const rng = new Rng(deriveSeed(input.seed, 'placement.reserved'));
  const R = BELT.reserved;
  const out: ReservedCircle[] = [];
  const far = (d: V3, min: number): boolean => out.every((c) => angleBetween(c.dir, d) * radius >= min + c.radius);
  let arrival: V3 | null = input.arrivalDir ? normalize(v3(), input.arrivalDir) : null;
  // The run's start world (it has a first-view direction) is never a flight destination through
  // its arrival circle, so it only keeps the spawn core clear: the onboarding deposit can sit
  // ~5 m in front of the player (§11.1). Other worlds keep the full safe-arrival circle.
  const arrivalRadius = input.viewDir ? R.startArrival : R.safeArrival;
  if (arrival) out.push({ id: 'arrival', kind: 'arrival', dir: arrival, radius: arrivalRadius });
  // Pads: prefer supplied directions, nudged away from conflicts; otherwise spread around.
  for (let i = 0; i < input.padCount; i++) {
    let best: V3 | null = null;
    const pref = input.padDirections?.[i];
    for (let t = 0; t < MAX_TRIES && !best; t++) {
      const d = v3();
      if (pref && t < 120) {
        normalize(d, pref);
        if (t > 0) {
          const j = v3();
          randomDirection(rng, j);
          offsetDirection(d, j, Math.min(12, t * 0.25), radius, d);
        }
      } else randomDirection(rng, d);
      if (arrival) {
        const distArrival = angleBetween(d, arrival) * radius;
        if (distArrival < 12 || (!pref && distArrival > radius * 2.4)) continue;
      }
      if (far(d, R.launchRadius + 7)) best = d;
    }
    out.push({ id: `pad-${i}`, kind: 'pad', dir: best ?? fallbackDir(rng, out, radius), radius: R.launchRadius });
  }
  // Landing circles beside their pads (arrivals from that neighbour come in over the pad).
  for (let i = 0; i < input.padCount; i++) {
    const pad = out.find((c) => c.id === `pad-${i}`) as ReservedCircle;
    let best: V3 | null = null;
    for (let t = 0; t < MAX_TRIES && !best; t++) {
      const j = randomDirection(rng, v3());
      const d = offsetDirection(pad.dir, j, rng.range(BELT.landingOffset[0], BELT.landingOffset[1] + Math.min(4, t * 0.02)), radius, v3());
      if (arrival && angleBetween(d, arrival) * radius < 10) continue;
      if (far(d, R.landingRadius + 3)) best = d;
    }
    out.push({ id: `landing-${i}`, kind: 'landing', dir: best ?? fallbackDir(rng, out, radius), radius: R.landingRadius });
  }
  if (!arrival) {
    let best: V3 | null = null;
    for (let t = 0; t < MAX_TRIES && !best; t++) {
      const d = randomDirection(rng, v3());
      if (far(d, R.safeArrival + 7)) best = d;
    }
    arrival = best ?? fallbackDir(rng, out, radius);
    out.unshift({ id: 'arrival', kind: 'arrival', dir: arrival, radius: arrivalRadius });
  }
  const arr = arrival;
  // Tangent basis at the arrival for view-relative placement.
  const t1 = v3();
  const t2 = v3();
  tangentBasis(arr, t1, t2);
  let viewAngle: number | null = null;
  if (input.viewDir) viewAngle = Math.atan2(dot(input.viewDir, t2), dot(input.viewDir, t1));
  const around = (angle: number, dist: number): V3 => {
    const dirT = set(v3(), t1.x * Math.cos(angle) + t2.x * Math.sin(angle), t1.y * Math.cos(angle) + t2.y * Math.sin(angle), t1.z * Math.cos(angle) + t2.z * Math.sin(angle));
    return offsetDirection(arr, dirT, dist, radius, v3());
  };
  if (input.role !== 'heart') {
    // Terminal: in sight of the arrival (8–13 m away); with a view direction it sits 60–80° off
    // the first view so it stays in peripheral vision.
    let best: V3 | null = null;
    for (let t = 0; t < MAX_TRIES && !best; t++) {
      let d: V3;
      // Start world: near the edge of the first view (peripheral, §11.1), 9–12 m away.
      const ob = BELT.onboarding.terminalBearing;
      if (viewAngle !== null && t < MAX_TRIES / 2) d = around(viewAngle + (rng.chance(0.5) ? 1 : -1) * rng.range(ob[0], ob[1] + Math.min(0.5, t * 0.004)), rng.range(R.safeArrival + 3, R.safeArrival + 6));
      else {
        const j = randomDirection(rng, v3());
        d = offsetDirection(arr, j, rng.range(R.safeArrival + 4, R.safeArrival + 8), radius, v3());
      }
      if (far(d, R.terminalApproach + 3)) best = d;
    }
    out.push({ id: 'terminal', kind: 'terminal', dir: best ?? fallbackDir(rng, out, radius), radius: R.terminalApproach });
  } else {
    // Heart arena: roughly opposite the arrival.
    let best: V3 | null = null;
    const anti = set(v3(), -arr.x, -arr.y, -arr.z);
    for (let t = 0; t < MAX_TRIES && !best; t++) {
      const j = randomDirection(rng, v3());
      const d = offsetDirection(anti, j, rng.range(0, 8 + t * 0.05), radius, v3());
      if (far(d, R.heartArena[1] + 2)) best = d;
    }
    out.push({ id: 'heart', kind: 'heart', dir: best ?? anti, radius: R.heartArena[1] });
  }
  if (input.role === 'extraction') {
    // Beacon: a broad clearing a short walk from the arrival (visible from it).
    let best: V3 | null = null;
    for (let t = 0; t < MAX_TRIES && !best; t++) {
      const j = randomDirection(rng, v3());
      const d = offsetDirection(arr, j, rng.range(14, 22 + Math.min(8, t * 0.03)), radius, v3());
      if (far(d, BEACON_RADIUS + 3)) best = d;
    }
    out.push({ id: 'beacon', kind: 'beacon', dir: best ?? fallbackDir(rng, out, radius), radius: BEACON_RADIUS });
  }
  return out;
}

function fallbackDir(rng: Rng, existing: readonly ReservedCircle[], radius: number): V3 {
  // Deterministic best-of-N: maximise clearance from existing circles.
  let best = v3(0, 1, 0);
  let bestScore = -Infinity;
  for (let i = 0; i < 200; i++) {
    const d = randomDirection(rng, v3());
    let score = Infinity;
    for (const c of existing) score = Math.min(score, angleBetween(c.dir, d) * radius - c.radius);
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

export function masksFor(reserved: readonly ReservedCircle[]): FlatMask[] {
  return reserved.map((c) => ({ dir: c.dir, radius: c.radius + 0.5, blend: MASK_BLEND[c.kind] }));
}

/**
 * Full placement on a sampler that already includes the reserved-circle masks.
 */
export function placeContent(input: PlacementInput, sampler: TerrainSampler, reserved: readonly ReservedCircle[], attempt = 0): PlanetLayout {
  return runToEnd(placeContentSteps(input, sampler, reserved, attempt));
}

/** Run a time-sliceable generation step function to completion. */
export function runToEnd<T>(gen: Generator<unknown, T>): T {
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
  }
}

/**
 * `placeContent` as a generator that yields between phases (and every few placements) so the
 * belt can be generated across frames without freezing the page. Same output as `placeContent`.
 */
export function* placeContentSteps(input: PlacementInput, sampler: TerrainSampler, reserved: readonly ReservedCircle[], attempt = 0): Generator<void, PlanetLayout> {
  const radius = sampler.radius;
  const rng = new Rng(deriveSeed(input.seed, `placement.content.${attempt}`));
  const budget = CONTENT_BUDGETS[input.role];
  const dens = input.biome.density;
  const props: PropInstance[] = [];
  const anchors: Anchor[] = [];
  const occupied: Occupied[] = [];
  const arrival = reserved.find((c) => c.kind === 'arrival') as ReservedCircle;
  const tmpN = v3();
  const scratch = v3();

  const geo = (a: ReadonlyV3, b: ReadonlyV3): number => angleBetween(a, b) * radius;
  const slopeOk = (d: V3, maxDeg: number): boolean => sampler.slopeDeg(d, scratch) <= maxDeg;
  /** Free of reserved circles (with margin) and occupied footprints. */
  const free = (d: V3, r: number, opts: { reservedMargin: number; solidOnly?: boolean; gap: number }): boolean => {
    for (const c of reserved) if (geo(c.dir, d) < c.radius + r + opts.reservedMargin) return false;
    for (const o of occupied) {
      if (opts.solidOnly && !o.solid) continue;
      if (geo(o.dir, d) < o.r + r + opts.gap) return false;
    }
    return true;
  };

  const makeProp = (id: string, model: string, category: PropCategory, d: V3, o: { scale: number; align: number; yaw?: number; tier?: DepositTier; clusterId?: string }): PropInstance => {
    const def = input.catalog.get(model);
    if (!def) throw new Error(`Model ${model} missing from catalogue`);
    sampler.surfaceNormal(d, tmpN);
    const up = normalize(v3(), set(v3(), d.x + (tmpN.x - d.x) * o.align, d.y + (tmpN.y - d.y) * o.align, d.z + (tmpN.z - d.z) * o.align));
    const frame = frameFromUpYaw(up, o.yaw ?? rng.range(0, Math.PI * 2), { right: v3(), up: v3(), forward: v3() });
    const footprint = def.footprint * o.scale;
    // Sink slightly on slopes so the downhill edge never floats.
    const cosSlope = clamp(dot(tmpN, d), 0, 1);
    const sinSlope = Math.sqrt(1 - cosSlope * cosSlope);
    const sink = Math.min(0.35, footprint * sinSlope * 0.45 + 0.03);
    const r = sampler.surfaceRadius(d) - sink;
    const prop: PropInstance = {
      id,
      model,
      category,
      ...(o.tier ? { tier: o.tier } : {}),
      ...(o.clusterId ? { clusterId: o.clusterId } : {}),
      dir: clone(d),
      position: v3(d.x * r, d.y * r, d.z * r),
      frame,
      scale: o.scale,
      solid: def.shapes.length > 0,
      footprint,
    };
    props.push(prop);
    occupied.push({ dir: prop.dir, r: footprint, solid: prop.solid });
    return prop;
  };

  // ---------------------------------------------------------------- deposits
  const [nStd, nRich, nRare] = budget.deposits;
  const tiers: DepositTier[] = [];
  for (let i = 0; i < nRare; i++) tiers.push('rare');
  for (let i = 0; i < nRich; i++) tiers.push('rich');
  for (let i = 0; i < nStd; i++) tiers.push('standard');
  // Two guaranteed easy-to-see standard deposits just outside the arrival circle, in a ±40° cone.
  const t1 = v3();
  const t2 = v3();
  tangentBasis(arrival.dir, t1, t2);
  // Face away from the terminal by ~60–80° so the first view shows deposits + a landmark while
  // the terminal stays in peripheral view; otherwise random.
  let facingAngle = rng.range(0, Math.PI * 2);
  const terminal = reserved.find((c) => c.kind === 'terminal');
  if (input.viewDir) {
    // Start world: the first view frames neighbouring worlds above the horizon (belt spawn view).
    facingAngle = Math.atan2(dot(input.viewDir, t2), dot(input.viewDir, t1));
  } else if (terminal) {
    const tx = dot(terminal.dir, t1);
    const ty = dot(terminal.dir, t2);
    facingAngle = Math.atan2(ty, tx) + (rng.chance(0.5) ? 1 : -1) * rng.range(1.05, 1.4);
  }
  const facing = normalize(v3(), set(v3(), t1.x * Math.cos(facingAngle) + t2.x * Math.sin(facingAngle), t1.y * Math.cos(facingAngle) + t2.y * Math.sin(facingAngle), t1.z * Math.cos(facingAngle) + t2.z * Math.sin(facingAngle)));
  let depositIndex = 0;
  const nearIds: string[] = [];
  const placeDeposit = (tier: DepositTier, pick: () => V3 | null, reservedMargin = 1.2): boolean => {
    const v = rng.int(0, 2);
    const model = MODEL_KEYS.crystal(tier, v);
    const def = input.catalog.get(model) as ModelDef;
    const scale = rng.range(0.92, 1.1);
    for (let t = 0; t < MAX_TRIES; t++) {
      const d = pick();
      if (!d) continue;
      if (!slopeOk(d, 28)) continue;
      if (!free(d, def.footprint * scale, { reservedMargin, gap: 3.2 })) continue;
      const id = `deposit-${depositIndex++}`;
      makeProp(id, model, 'deposit', d, { scale, align: 0.3, tier });
      if (nearIds.length < 2 && tier === 'standard') nearIds.push(id);
      return true;
    }
    return false;
  };
  const std = tiers.filter((t) => t === 'standard').length;
  let guaranteed = 0;
  const ob = BELT.onboarding;
  const firstSide = input.viewDir ? (rng.chance(0.5) ? 1 : -1) : 1;
  for (let k = 0; k < Math.min(2, std); k++) {
    // Start world, first deposit: ~5 m straight ahead, slightly off centre (the crosshair lands on
    // it after a small nudge), inside the reduced start-arrival margin. Retries widen the cone.
    const onboarding = !!input.viewDir && k === 0;
    let tries = 0;
    const ok = placeDeposit('standard', () => {
      tries++;
      const ang = onboarding ? firstSide * rng.range(ob.depositBearing[0], ob.depositBearing[1] + Math.min(0.5, tries * 0.004))
        : input.viewDir ? -firstSide * rng.range(0.12, 0.42) : rng.range(-0.7, 0.7);
      const c = Math.cos(ang), s = Math.sin(ang);
      // rotate facing around arrival normal by ang
      const side = cross(v3(), arrival.dir, facing);
      const dirT = set(v3(), facing.x * c + side.x * s, facing.y * c + side.y * s, facing.z * c + side.z * s);
      const dist = onboarding ? rng.range(ob.depositDistance[0], ob.depositDistance[1] + Math.min(3, tries * 0.02)) : rng.range(arrival.radius + 1.8, arrival.radius + 5);
      return offsetDirection(arrival.dir, dirT, dist, radius, v3());
    }, onboarding ? 0.35 : 1.2);
    if (ok) guaranteed++;
  }
  const minDist: Record<DepositTier, number> = { standard: 6.5, rich: radius * 0.75, rare: radius * 1.2 };
  let placedStd = guaranteed;
  for (const tier of tiers) {
    if (tier === 'standard') {
      if (placedStd >= std) continue;
      placedStd++;
    }
    placeDeposit(tier, () => {
      const d = randomDirection(rng, v3());
      return geo(d, arrival.dir) >= minDist[tier] ? d : null;
    });
  }

  yield;
  // ---------------------------------------------------------------- solid clusters
  type ClusterType = 'rocks' | 'arch' | 'fungi' | 'slab' | SignatureCluster;
  const weights: [ClusterType, number][] = [['rocks', dens.clusters.rocks], ['arch', dens.clusters.arch], ['fungi', dens.clusters.fungi], ['slab', dens.clusters.slab]];
  for (const k of SIGNATURE_CLUSTERS) {
    const w = dens.clusters[k];
    if (w && w > 0) weights.push([k, w]);
  }
  const signature = input.biome.signature;
  const pickType = (): ClusterType => {
    const total = weights.reduce((s, [, w]) => s + w, 0);
    let x = rng.range(0, total);
    for (const [k, w] of weights) {
      if ((x -= w) <= 0) return k;
    }
    return 'rocks';
  };
  const clusterCentres: { dir: V3; id: string }[] = [];
  const typesUsed = new Set<ClusterType>();
  for (let ci = 0; ci < budget.solidClusters; ci++) {
    // Guarantee variety: first clusters cycle through all types. Cluster 0 is the spawn
    // landmark: a tall silhouette placed in the spawn facing direction, just over the horizon.
    let type = pickType();
    if (ci === 0) type = signature && signature !== 'vent' ? signature : rng.chance(0.5) ? 'fungi' : 'rocks';
    else if (ci < 5) {
      const order: ClusterType[] = signature ? [signature, 'rocks', 'fungi', 'slab', 'arch'] : ['rocks', 'fungi', 'slab', 'arch'];
      const missing = order.find((t) => !typesUsed.has(t));
      if (missing) type = missing;
    }
    typesUsed.add(type);
    const cid = `cluster-${ci}`;
    for (let t = 0; t < MAX_TRIES; t++) {
      let d: V3;
      if (ci === 0 && t < MAX_TRIES / 2) {
        // With a framed first view (start world) the landmark stands off to one side so it does
        // not hide the worlds above the horizon.
        const ang = input.viewDir ? (rng.chance(0.5) ? 1 : -1) * rng.range(0.5, 0.85) : rng.range(-0.35, 0.35);
        const side = cross(v3(), arrival.dir, facing);
        const dirT = set(v3(), facing.x * Math.cos(ang) + side.x * Math.sin(ang), facing.y * Math.cos(ang) + side.y * Math.sin(ang), facing.z * Math.cos(ang) + side.z * Math.sin(ang));
        d = offsetDirection(arrival.dir, dirT, rng.range(arrival.radius + 6, arrival.radius + 10), radius, v3());
      } else d = randomDirection(rng, v3());
      const coreR = type === 'arch' ? 3.8 : type === 'roots' || type === 'canopy' || type === 'spires' ? 3.0 : 2.6;
      if (geo(d, arrival.dir) < arrival.radius + coreR + 2.5) continue;
      if (!slopeOk(d, 24)) continue;
      if (clusterCentres.some((c) => geo(c.dir, d) < 10.5)) continue;
      if (!free(d, coreR, { reservedMargin: 2.0, gap: 1.6 })) continue;
      buildCluster(type, cid, d);
      clusterCentres.push({ dir: d, id: cid });
      break;
    }
    if (ci % 3 === 2) yield;
  }

  function buildCluster(type: ClusterType, cid: string, d: V3): void {
    const yaw = rng.range(0, Math.PI * 2);
    const member = (model: string, dd: V3, scale: number, align: number, cat: PropCategory = 'cluster'): void => {
      makeProp(`${cid}-${props.length}`, model, cat, dd, { scale, align, clusterId: cid, yaw: rng.range(0, Math.PI * 2) });
    };
    const around = (dist: number, ang: number): V3 => {
      const a = v3();
      const b = v3();
      tangentBasis(d, a, b);
      const tv = set(v3(), a.x * Math.cos(ang) + b.x * Math.sin(ang), a.y * Math.cos(ang) + b.y * Math.sin(ang), a.z * Math.cos(ang) + b.z * Math.sin(ang));
      return offsetDirection(d, tv, dist, radius, v3());
    };
    const fits = (dd: V3, model: string, scale: number): boolean => {
      const def = input.catalog.get(model) as ModelDef;
      return slopeOk(dd, 32) && free(dd, def.footprint * scale, { reservedMargin: 1.5, gap: 0.2, solidOnly: true });
    };
    switch (type) {
      case 'rocks': {
        const hero = rng.chance(cid === 'cluster-0' ? 1 : 0.55) ? MODEL_KEYS.columns(rng.int(0, 1)) : rng.chance(0.5) ? MODEL_KEYS.shardRock(rng.int(0, 1)) : MODEL_KEYS.boulder(rng.int(0, 2));
        member(hero, d, rng.range(0.9, 1.2), 0.5);
        const n = rng.int(1, 3);
        for (let i = 0; i < n; i++) {
          const m = MODEL_KEYS.boulder(rng.int(0, 2));
          const s = rng.range(0.45, 0.8);
          const dd = around(rng.range(2.2, 3.4), yaw + (i / n) * Math.PI * 2 + rng.range(-0.4, 0.4));
          if (fits(dd, m, s)) member(m, dd, s, 0.7);
        }
        break;
      }
      case 'arch': {
        makeProp(`${cid}-${props.length}`, MODEL_KEYS.arch(rng.int(0, 1)), 'cluster', d, { scale: rng.range(0.9, 1.05), align: 0.15, clusterId: cid, yaw });
        break;
      }
      case 'fungi': {
        member(MODEL_KEYS.giantFungus(rng.int(0, 2)), d, rng.range(0.85, 1.2), 0.05);
        if (rng.chance(0.6)) {
          const m = MODEL_KEYS.boulder(rng.int(0, 2));
          const dd = around(rng.range(2.6, 3.4), yaw);
          if (fits(dd, m, 0.6)) member(m, dd, 0.6, 0.7);
        }
        break;
      }
      case 'slab': {
        member(MODEL_KEYS.slab(rng.int(0, 1)), d, rng.range(0.9, 1.15), 0.75);
        const m = MODEL_KEYS.boulder(rng.int(0, 2));
        const dd = around(rng.range(2.6, 3.4), yaw);
        if (fits(dd, m, 0.55)) member(m, dd, 0.55, 0.7);
        break;
      }
      case 'shelf': {
        member(BIOME_MODEL_KEYS.shelf(rng.int(0, 1)), d, rng.range(0.9, 1.15), 0.55);
        const n = rng.int(1, 2);
        for (let i = 0; i < n; i++) {
          const m = rng.chance(0.6) ? BIOME_MODEL_KEYS.shelf(rng.int(0, 1)) : MODEL_KEYS.boulder(rng.int(0, 2));
          const sc = rng.range(0.45, 0.65);
          const dd = around(rng.range(2.8, 3.6), yaw + i * 2.4 + rng.range(-0.3, 0.3));
          if (fits(dd, m, sc)) member(m, dd, sc, 0.6);
        }
        break;
      }
      case 'vent': {
        member(BIOME_MODEL_KEYS.vent(rng.int(0, 1)), d, rng.range(0.9, 1.15), 0.6);
        const m = BIOME_MODEL_KEYS.coral(rng.int(0, 1));
        const dd = around(rng.range(3.0, 3.6), yaw);
        if (fits(dd, m, 0.6)) member(m, dd, 0.6, 0.1);
        break;
      }
      case 'coral': {
        member(BIOME_MODEL_KEYS.coral(rng.int(0, 1)), d, rng.range(0.9, 1.2), 0.08);
        if (rng.chance(0.6)) {
          const m = BIOME_MODEL_KEYS.coral(rng.int(0, 1));
          const dd = around(rng.range(2.6, 3.2), yaw);
          if (fits(dd, m, 0.55)) member(m, dd, 0.55, 0.1);
        }
        break;
      }
      case 'roots':
      case 'canopy':
      case 'spires': {
        member(BIOME_MODEL_KEYS[type](rng.int(0, 1)), d, rng.range(0.9, 1.15), type === 'roots' ? 0.55 : 0.1);
        if (rng.chance(0.5)) {
          const m = MODEL_KEYS.boulder(rng.int(0, 2));
          const dd = around(rng.range(3.0, 3.6), yaw);
          if (fits(dd, m, 0.5)) member(m, dd, 0.5, 0.7);
        }
        break;
      }
    }
  }

  // ---------------------------------------------------------------- concentric heart growth
  // Heart worlds ring the arena with their signature growth (roots / canopies / bone spires),
  // leaving gaps as entrances; each ring member is its own solid landmark cluster.
  const heartArena = reserved.find((c) => c.kind === 'heart');
  if (heartArena && signature && (signature === 'roots' || signature === 'canopy' || signature === 'spires')) {
    const a1 = v3();
    const a2 = v3();
    tangentBasis(heartArena.dir, a1, a2);
    const count = 5;
    const phase = rng.range(0, Math.PI * 2);
    for (let i = 0; i < count; i++) {
      const ang = phase + (i / count) * Math.PI * 2 + rng.range(-0.15, 0.15);
      const tv = set(v3(), a1.x * Math.cos(ang) + a2.x * Math.sin(ang), a1.y * Math.cos(ang) + a2.y * Math.sin(ang), a1.z * Math.cos(ang) + a2.z * Math.sin(ang));
      const model = BIOME_MODEL_KEYS[signature](i % 2);
      const def = input.catalog.get(model) as ModelDef;
      const sc = rng.range(0.85, 1.05);
      for (let t = 0; t < 12; t++) {
        const dd = offsetDirection(heartArena.dir, tv, heartArena.radius + def.footprint * sc + 1.6 + t * 0.35, radius, v3());
        if (!slopeOk(dd, 30) || !free(dd, def.footprint * sc, { reservedMargin: 0.8, gap: 0.6 })) continue;
        makeProp(`ring-${i}-${props.length}`, model, 'cluster', dd, { scale: sc, align: signature === 'roots' ? 0.5 : 0.1, clusterId: `ring-${i}` });
        break;
      }
    }
  }

  yield;
  // ---------------------------------------------------------------- springcaps on pads
  for (const c of reserved) {
    if (c.kind !== 'pad') continue;
    makeProp(`springcap-${c.id}`, MODEL_KEYS.springcap(), 'springcap', c.dir, { scale: 1, align: 0, yaw: rng.range(0, Math.PI * 2) });
  }

  // ---------------------------------------------------------------- gameplay anchors
  const anchorFree = (d: V3, minArrival: number): boolean => geo(d, arrival.dir) >= minArrival && slopeOk(d, 30) && free(d, 1.2, { reservedMargin: 1.5, gap: 0.8, solidOnly: true }) && anchors.every((a) => geo(a.dir, d) > 6);
  const addAnchors = (kind: AnchorKind, count: number, minArrival: number, near?: ReservedCircle): void => {
    for (let i = 0; i < count; i++) {
      for (let t = 0; t < MAX_TRIES; t++) {
        let d: V3;
        if (near) {
          const j = randomDirection(rng, v3());
          d = offsetDirection(near.dir, j, near.radius + rng.range(1.5, 4), radius, v3());
        } else d = randomDirection(rng, v3());
        if (!anchorFree(d, minArrival)) continue;
        const r = sampler.surfaceRadius(d);
        anchors.push({ id: `${kind}-${i}`, kind, dir: d, position: v3(d.x * r, d.y * r, d.z * r) });
        break;
      }
    }
  };
  addAnchors('sporePod', rng.int(budget.sporePods[0], budget.sporePods[1]), 10);
  addAnchors('ambientSpawn', budget.ambientAnchors, 15);
  addAnchors('veinNode', budget.veinNodes, 12);
  const heart = reserved.find((c) => c.kind === 'heart');
  if (heart) addAnchors('heartTendril', budget.heartTendrils, 10, heart);

  yield;
  // ---------------------------------------------------------------- decorative scatter
  const decorTarget = rng.int(budget.decorative[0], budget.decorative[1]);
  const dw = dens.decor;
  const decorWeights: [string, number][] = [['sprout', dw.sprouts], ['smallFungi', dw.smallFungi], ['pebbles', dw.pebbles], ['shards', dw.shards], ['rootlets', dw.rootlets ?? 0]];
  const decorModel = (): string => {
    const total = decorWeights.reduce((s, [, w]) => s + w, 0);
    let x = rng.range(0, total);
    let kind = 'sprout';
    for (const [k, w] of decorWeights) {
      if ((x -= w) <= 0) {
        kind = k;
        break;
      }
    }
    if (kind === 'sprout') return MODEL_KEYS.sprout(rng.int(0, 2));
    if (kind === 'smallFungi') return MODEL_KEYS.smallFungus(rng.int(0, 2));
    if (kind === 'pebbles') return MODEL_KEYS.pebbles(rng.int(0, 2));
    if (kind === 'rootlets') return BIOME_MODEL_KEYS.rootlet(rng.int(0, 1));
    return MODEL_KEYS.shards(rng.int(0, 1));
  };
  const hosts = props.filter((p) => p.category === 'cluster' || p.category === 'deposit');
  let decorCount = 0;
  let decorAttempts = 0;
  while (decorCount < decorTarget && decorAttempts < decorTarget * 60) {
    decorAttempts++;
    const model = decorModel();
    const def = input.catalog.get(model) as ModelDef;
    const scale = rng.range(0.75, 1.35);
    let d: V3;
    if (decorCount < decorTarget * 0.12) {
      // Dress the arrival ring so the first view has foreground detail.
      const j = randomDirection(rng, v3());
      d = offsetDirection(arrival.dir, j, rng.range(2.5, arrival.radius + 1.5), radius, v3());
    } else if (hosts.length > 0 && rng.chance(dens.decorClustering)) {
      const host = rng.pick(hosts);
      const j = randomDirection(rng, v3());
      d = offsetDirection(host.dir, j, host.footprint + rng.range(0.25, 2.2), radius, v3());
    } else d = randomDirection(rng, v3());
    if (!slopeOk(d, 38)) continue;
    // Decor stays out of reserved cores and solid footprints; light overlap with other decor allowed.
    let ok = true;
    // The arrival circle only has to be free of SOLIDS; non-solid decor may dress its outer ring
    // (never the central 2 m). Pads, terminal and heart arena cores stay completely clear.
    for (const c of reserved) {
      const limit = c.kind === 'arrival' ? 2 : c.radius + 0.3;
      if (geo(c.dir, d) < limit) { ok = false; break; }
    }
    if (!ok) continue;
    for (const o of occupied) {
      const gap = o.solid ? 0.05 : -0.1;
      if (geo(o.dir, d) < o.r * (o.solid ? 0.95 : 0.6) + def.footprint * scale * 0.5 + gap) { ok = false; break; }
    }
    if (!ok) continue;
    makeProp(`decor-${decorCount}`, model, 'decor', d, { scale, align: 0.85 });
    decorCount++;
    if (decorCount % 32 === 0) yield;
  }

  // ---------------------------------------------------------------- spawn
  const facingProp = input.viewDir ? undefined : props.find((p) => p.id === nearIds[0]) ?? props.find((p) => p.category === 'deposit') ?? props[0];
  const spawnDir = clone(arrival.dir);
  const sr = sampler.surfaceRadius(spawnDir);
  const spawnPos = v3(spawnDir.x * sr, spawnDir.y * sr, spawnDir.z * sr);
  const fwd = v3();
  if (facingProp) {
    set(fwd, facingProp.position.x - spawnPos.x, facingProp.position.y - spawnPos.y, facingProp.position.z - spawnPos.z);
    const k = dot(fwd, spawnDir);
    set(fwd, fwd.x - spawnDir.x * k, fwd.y - spawnDir.y * k, fwd.z - spawnDir.z * k);
  }
  normalize(fwd, fwd, facing);
  return {
    reserved,
    masks: masksFor(reserved),
    props,
    anchors,
    spawn: { dir: spawnDir, position: spawnPos, forward: fwd, facingId: facingProp?.id ?? nearIds[0] ?? '' },
    stats: { attempts: attempt + 1, decorTarget },
  };
}
