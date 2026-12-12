/**
 * ContractSites — where the contract's objectives stand (spec §9, §5.2 role sites), pure.
 *
 *  - Heart (heart worlds): the fungal heart at the centre of the flattened `heart` arena circle —
 *    a root cage around a luminous core — and its two shield tendrils, one per `heartTendril`
 *    anchor (1.5–4 m outside the arena), each running along the ground from its root to the cage
 *    with a weak luminous segment (the hit target) near the root. The cage and the core are solid
 *    (walk around it; shots stop on it — the heart never takes weapon damage); the core's shape is
 *    removed when it is consumed by a harvest.
 *  - Beacon (Last Light): the Last Light extraction beacon on the broad `beacon` clearing, facing
 *    the arrival side, with the shuttle landing zone on the far half of the clearing and the
 *    shuttle's ramp pointing back toward the beacon. The beacon cabinet + mast are solid; the shuttle
 *    hull becomes solid only once it has landed (`addShuttleCollision`).
 * The same frames drive collision, the procedural models and the interaction anchors.
 */
import { cross, normalize, set, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { offsetDirection, tangentBasis } from '../math/sphere';
import { CollisionLayer, type CollisionWorld } from './CollisionWorld';
import type { PlanetLayout } from './Placement';
import type { TerrainSampler } from './TerrainSampler';

/** Heart dimensions (metres) — shared by collision, the model and the interaction range. */
export const HEART_DIMENSIONS = {
  cageRadius: 1.5,
  cageHeight: 3.1,
  cageShapeHeight: 1.0,
  cageShapeRadius: 1.45,
  coreHeight: 2.05,
  coreRadius: 0.78,
  coreShapeRadius: 0.95,
  membraneRadius: 1.35,
  /** Weak segment (tendril node) distance from the tendril root along the ground, and its lift. */
  nodeFromRoot: 1.7,
  nodeLift: 0.55,
  nodeRadius: 0.48,
} as const;

export const HEART_CAGE_OWNER = 'heart-cage';
export const HEART_CORE_OWNER = 'heart-core';

export interface TendrilFrame {
  readonly index: number;
  readonly anchorId: string;
  /** Root on the ground (world), its radial up. */
  readonly root: V3;
  readonly up: V3;
  /** Centre of the weak luminous segment (the hit target). */
  readonly node: V3;
  readonly nodeUp: V3;
  /** Polyline (world) from the root to the cage, lifted off the ground. */
  readonly path: readonly V3[];
}

export interface HeartFrame {
  readonly base: V3;
  readonly up: V3;
  /** Tangent toward the arrival (players usually approach from there) and right. */
  readonly facing: V3;
  readonly right: V3;
  /** Core centre (world). */
  readonly core: V3;
  readonly tendrils: readonly TendrilFrame[];
}

export interface HeartShapes {
  readonly cage: number;
  /** Removed when the core is consumed (−1 afterwards). */
  core: number;
}

function surfacePoint(sampler: TerrainSampler, center: ReadonlyV3, dir: ReadonlyV3, out: V3): V3 {
  const r = sampler.surfaceRadius(dir);
  return set(out, center.x + dir.x * r, center.y + dir.y * r, center.z + dir.z * r);
}

/** Tangent at `up` pointing toward `toward` (fallback: any tangent). */
function tangentToward(up: ReadonlyV3, toward: ReadonlyV3 | null, out: V3): V3 {
  if (toward) {
    const k = toward.x * up.x + toward.y * up.y + toward.z * up.z;
    set(out, toward.x - up.x * k, toward.y - up.y * k, toward.z - up.z * k);
  } else set(out, 0, 0, 0);
  if (Math.hypot(out.x, out.y, out.z) < 1e-5) tangentBasis(up, out, v3());
  return normalize(out, out);
}

function arrivalDir(layout: PlanetLayout): ReadonlyV3 | null {
  return layout.reserved.find((r) => r.kind === 'arrival')?.dir ?? layout.reserved.find((r) => r.kind === 'landing')?.dir ?? null;
}

/** Normalised spherical interpolation between unit directions. */
function slerpDir(a: ReadonlyV3, b: ReadonlyV3, t: number, out: V3): V3 {
  set(out, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
  return normalize(out, out);
}

/** Heart frame of a heart world (null elsewhere). */
export function heartFrame(layout: PlanetLayout, sampler: TerrainSampler, center: ReadonlyV3): HeartFrame | null {
  const site = layout.reserved.find((r) => r.kind === 'heart');
  if (!site) return null;
  const D = HEART_DIMENSIONS;
  const up = normalize(v3(), site.dir);
  const base = surfacePoint(sampler, center, up, v3());
  const facing = tangentToward(up, arrivalDir(layout), v3());
  const right = normalize(v3(), cross(v3(), facing, up));
  const core = v3(base.x + up.x * D.coreHeight, base.y + up.y * D.coreHeight, base.z + up.z * D.coreHeight);
  const R = sampler.radius;
  const tendrils: TendrilFrame[] = [];
  const anchors = layout.anchors.filter((a) => a.kind === 'heartTendril');
  anchors.forEach((a, index) => {
    const aDir = normalize(v3(), a.dir);
    const root = surfacePoint(sampler, center, aDir, v3());
    const tUp = v3(aDir.x, aDir.y, aDir.z);
    // Arc length root → heart axis (metres along the surface); the tendril ends at the cage.
    const ang = Math.acos(Math.max(-1, Math.min(1, aDir.x * up.x + aDir.y * up.y + aDir.z * up.z)));
    const len = Math.max(0.1, ang * R);
    const endT = Math.max(0.2, 1 - (D.cageRadius * 0.92) / len);
    const nodeT = Math.min(endT * 0.5, D.nodeFromRoot / len);
    const path: V3[] = [];
    const N = 14;
    const d = v3();
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * endT;
      slerpDir(aDir, up, t, d);
      const p = surfacePoint(sampler, center, d, v3());
      // Low arch near the root, rising to the membrane at the cage.
      const u = t / endT;
      const lift = 0.18 + 0.32 * Math.sin(Math.PI * Math.min(1, u * 1.3)) + 1.25 * Math.pow(u, 3);
      path.push(set(p, p.x + d.x * lift, p.y + d.y * lift, p.z + d.z * lift));
    }
    const nd = slerpDir(aDir, up, nodeT, v3());
    const np = surfacePoint(sampler, center, nd, v3());
    const node = set(np, np.x + nd.x * D.nodeLift, np.y + nd.y * D.nodeLift, np.z + nd.z * D.nodeLift);
    tendrils.push({ index, anchorId: a.id, root, up: tUp, node, nodeUp: v3(nd.x, nd.y, nd.z), path });
  });
  return { base, up, facing, right, core, tendrils };
}

/** Register the heart's solid shapes (root cage + core). */
export function addHeartCollision(world: CollisionWorld, f: HeartFrame): HeartShapes {
  const D = HEART_DIMENSIONS;
  const c = v3(f.base.x + f.up.x * D.cageShapeHeight, f.base.y + f.up.y * D.cageShapeHeight, f.base.z + f.up.z * D.cageShapeHeight);
  const cage = world.addSphere(c, D.cageShapeRadius, CollisionLayer.PROP, HEART_CAGE_OWNER);
  const core = world.addSphere(f.core, D.coreShapeRadius, CollisionLayer.PROP, HEART_CORE_OWNER);
  return { cage, core };
}

// ---------------------------------------------------------------- beacon

export const BEACON_DIMENSIONS = {
  /** Beacon offset from the clearing centre toward the arrival, shuttle offset away from it. */
  beaconOffset: 3.4,
  shuttleOffset: 2.1,
  cabinetHalf: [0.5, 0.62, 0.42] as const,
  mastHeight: 4.6,
  mastRadius: 0.14,
  consoleHeight: 1.05,
  frontDistance: 0.85,
  interactRange: 2.5,
  /** Shuttle hull half extents (right = along the hull, ramp axis = toward the beacon). */
  hullHalfLength: 2.5,
  hullHalfWidth: 1.25,
  hullHeight: 2.3,
  rampLength: 1.7,
  boardRange: 2.5,
} as const;

export const BEACON_OWNER = 'last-light-beacon';
export const SHUTTLE_OWNER = 'extraction-shuttle';

export interface BeaconFrame {
  readonly base: V3;
  readonly up: V3;
  /** Faces the arrival side (approach). */
  readonly facing: V3;
  readonly right: V3;
  readonly console: V3;
  /** Interaction anchor on the ground in front of the console. */
  readonly front: V3;
  /** Shuttle landing zone centre on the ground, its up, hull axis and ramp direction (toward the beacon). */
  readonly landing: V3;
  readonly landingUp: V3;
  readonly hullAxis: V3;
  readonly rampDir: V3;
  /** Foot of the lowered ramp (boarding range is measured from here). */
  readonly rampFoot: V3;
  /** Landing zone radius (painted ring). */
  readonly zoneRadius: number;
}

/** Beacon frame of the extraction world (null elsewhere). */
export function beaconFrame(layout: PlanetLayout, sampler: TerrainSampler, center: ReadonlyV3): BeaconFrame | null {
  const site = layout.reserved.find((r) => r.kind === 'beacon');
  if (!site) return null;
  const D = BEACON_DIMENSIONS;
  const R = sampler.radius;
  const cDir = normalize(v3(), site.dir);
  const toArrival = tangentToward(cDir, arrivalDir(layout), v3());
  const bDir = offsetDirection(cDir, toArrival, D.beaconOffset, R, v3());
  const back = v3(-toArrival.x, -toArrival.y, -toArrival.z);
  const sDir = offsetDirection(cDir, back, D.shuttleOffset, R, v3());
  const up = normalize(v3(), bDir);
  const base = surfacePoint(sampler, center, up, v3());
  const facing = tangentToward(up, toArrival, v3());
  const right = normalize(v3(), cross(v3(), facing, up));
  const console = v3(base.x + up.x * D.consoleHeight + facing.x * 0.38, base.y + up.y * D.consoleHeight + facing.y * 0.38, base.z + up.z * D.consoleHeight + facing.z * 0.38);
  const front = v3(base.x + facing.x * D.frontDistance, base.y + facing.y * D.frontDistance, base.z + facing.z * D.frontDistance);
  const landingUp = normalize(v3(), sDir);
  const landing = surfacePoint(sampler, center, landingUp, v3());
  const rampDir = tangentToward(landingUp, bDir, v3());
  const hullAxis = normalize(v3(), cross(v3(), landingUp, rampDir));
  const rf = offsetDirection(landingUp, rampDir, D.hullHalfWidth + D.rampLength, R, v3());
  const rampFoot = surfacePoint(sampler, center, rf, v3());
  return { base, up, facing, right, console, front, landing, landingUp, hullAxis, rampDir, rampFoot, zoneRadius: D.hullHalfLength + 0.9 };
}

/** Register the beacon's solid shapes (cabinet box + mast capsule). */
export function addBeaconCollision(world: CollisionWorld, f: BeaconFrame): number[] {
  const D = BEACON_DIMENSIONS;
  const h = D.cabinetHalf;
  const c = v3(f.base.x + f.up.x * h[1], f.base.y + f.up.y * h[1], f.base.z + f.up.z * h[1]);
  const box = world.addBox(c, f.right, f.up, f.facing, v3(h[0], h[1], h[2]), CollisionLayer.PROP, BEACON_OWNER);
  const a = v3(f.base.x + f.up.x * h[1] * 2 - f.facing.x * 0.2, f.base.y + f.up.y * h[1] * 2 - f.facing.y * 0.2, f.base.z + f.up.z * h[1] * 2 - f.facing.z * 0.2);
  const b = v3(f.base.x + f.up.x * D.mastHeight - f.facing.x * 0.2, f.base.y + f.up.y * D.mastHeight - f.facing.y * 0.2, f.base.z + f.up.z * D.mastHeight - f.facing.z * 0.2);
  const mast = world.addCapsule(a, b, D.mastRadius, CollisionLayer.PROP, BEACON_OWNER);
  return [box, mast];
}

/** True when the foot point lies inside the shuttle hull footprint (+ margin). */
export function insideShuttleFootprint(f: BeaconFrame, foot: ReadonlyV3, margin = 0.5): boolean {
  const D = BEACON_DIMENSIONS;
  const dx = foot.x - f.landing.x, dy = foot.y - f.landing.y, dz = foot.z - f.landing.z;
  const along = dx * f.hullAxis.x + dy * f.hullAxis.y + dz * f.hullAxis.z;
  const across = dx * f.rampDir.x + dy * f.rampDir.y + dz * f.rampDir.z;
  const height = dx * f.landingUp.x + dy * f.landingUp.y + dz * f.landingUp.z;
  return Math.abs(along) < D.hullHalfLength + margin && Math.abs(across) < D.hullHalfWidth + margin && height < D.hullHeight + 1;
}

/** The landed shuttle's hull (solid box; the ramp stays walkable). */
export function addShuttleCollision(world: CollisionWorld, f: BeaconFrame): number {
  const D = BEACON_DIMENSIONS;
  const hh = D.hullHeight * 0.5;
  const c = v3(f.landing.x + f.landingUp.x * (hh + 0.25), f.landing.y + f.landingUp.y * (hh + 0.25), f.landing.z + f.landingUp.z * (hh + 0.25));
  return world.addBox(c, f.hullAxis, f.landingUp, f.rampDir, v3(D.hullHalfLength, hh, D.hullHalfWidth * 0.95), CollisionLayer.PROP, SHUTTLE_OWNER);
}
