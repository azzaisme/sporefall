/**
 * TransferRoute — the deterministic flight between two neighbouring worlds (spec §4.4).
 *
 * A route for the edge W → N is a cubic Bézier from just above W's launch pad (`pad-i`, i = link to
 * N) to a capture point `CAPTURE_HEIGHT` above N's landing circle (`landing-j`, j = link to W),
 * followed by a radial capture descent onto the landing circle:
 *
 *   P0 = padFoot + p · LAUNCH_LIFT          P1 = P0 + p · k·L      (leaves W radially)
 *   P3 = landingFoot + l · CAPTURE_HEIGHT    P2 = P3 + l · k·L      (arrives along −l, radially)
 *
 * where p / l are the unit radial ups of the pad / landing circle and L = |P3 − P0|. Both ends are
 * radial, so the launch column above the pad and the descent column above the landing circle are
 * inside their reserved (flat, solid-free) 3 m circles. The middle bows naturally because pads sit
 * within ~12 m of the ideal direction. Timing: total flight 2.5–4.5 s by arc length (§4.4), of
 * which `captureSeconds` is the descent; a Hermite speed profile starts with the launch impulse,
 * peaks mid-flight and decelerates into capture.
 *
 * `planTransfer` validates BEFORE launch (finite, clear of every other world by its conservative
 * clearance radius + the steering offset, never dipping into its own two worlds); an invalid
 * route is reported and the launch is cancelled (no penalty). Pure — no GPU, testable in node.
 */
import { BELT, type WorldId } from '../config/world';
import { addScaled, copy, length, normalize, set, sub, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { BeltLayout, BeltWorldDef } from './BeltGenerator';
import type { ReservedCircle } from './Placement';

/** Height of the launch point above the pad surface (m). */
export const LAUNCH_LIFT = 1.2;
/** Height above the landing circle where the radial capture descent starts (m). */
export const CAPTURE_HEIGHT = 7;
/** Bézier handle length as a fraction of the endpoint distance. */
const HANDLE = 0.4;
/** Capture descent duration (s). */
export const CAPTURE_SECONDS = 0.75;
/** Launch impulse speed (m/s) and speed entering capture (m/s); landing touch-down speed. */
export const LAUNCH_SPEED = 15;
export const CAPTURE_ENTRY_SPEED = 9;
export const TOUCHDOWN_SPEED = 2.4;
/** Samples of the arc-length table. */
const TABLE_N = 96;
/** Extra clearance demanded from other worlds beyond the steering offset (m). */
const OTHER_WORLD_MARGIN = 2;

/** What route planning needs to know about a generated world (PlanetData or PlanetSurvey). */
export interface RoutePlanet {
  readonly spec: { readonly id: string; readonly center: ReadonlyV3; readonly radius: number };
  readonly sampler: { surfaceRadius(dir: ReadonlyV3): number; readonly maxRadius: number };
  readonly layout: { readonly reserved: readonly ReservedCircle[] };
}

/** A launch pad or landing circle in world space. */
export interface RouteSite {
  readonly worldId: WorldId;
  readonly circleId: string;
  /** Link index on this world. */
  readonly index: number;
  /** Unit radial up at the circle centre (planet-local direction == world direction). */
  readonly up: V3;
  /** Surface point at the circle centre (world). */
  readonly foot: V3;
  readonly radius: number;
}

export interface TransferRoute {
  readonly from: WorldId;
  readonly to: WorldId;
  readonly edgeId: string;
  readonly pad: RouteSite;
  readonly landing: RouteSite;
  /** Bézier control points (world). */
  readonly p0: V3;
  readonly p1: V3;
  readonly p2: V3;
  readonly p3: V3;
  /** Arc length of the Bézier (m). */
  readonly length: number;
  /** Seconds on the Bézier, then seconds of radial capture descent. */
  readonly transferSeconds: number;
  readonly captureSeconds: number;
  /** Cumulative arc length at TABLE_N+1 uniform Bézier parameters. */
  readonly table: Float64Array;
  /** Smallest margin to any other world's clearance sphere along the curve (m). */
  readonly otherWorldMargin: number;
}

export type RoutePlan = { readonly ok: true; readonly route: TransferRoute } | { readonly ok: false; readonly reason: string };

export function totalFlightSeconds(length: number): number {
  const [lo, hi] = BELT.transferSeconds;
  return Math.max(lo, Math.min(hi, lo + ((length - 45) / 70) * (hi - lo)));
}

/** The pad (`pad-i`) on world `def` toward neighbour `to`, or null. */
export function padSite(def: BeltWorldDef, planet: RoutePlanet, to: WorldId): RouteSite | null {
  const link = def.links.find((l) => l.to === to);
  if (!link) return null;
  return circleSite(def.id, planet, `pad-${link.index}`, link.index);
}

/** The landing circle (`landing-j`) on world `def` for arrivals from `from`, or null. */
export function landingSite(def: BeltWorldDef, planet: RoutePlanet, from: WorldId): RouteSite | null {
  const link = def.links.find((l) => l.to === from);
  if (!link) return null;
  return circleSite(def.id, planet, `landing-${link.index}`, link.index);
}

function circleSite(worldId: WorldId, planet: RoutePlanet, id: string, index: number): RouteSite | null {
  const c = planet.layout.reserved.find((r) => r.id === id);
  if (!c) return null;
  const up = normalize(v3(), c.dir);
  const r = planet.sampler.surfaceRadius(up);
  const ctr = planet.spec.center;
  return { worldId, circleId: id, index, up, foot: v3(ctr.x + up.x * r, ctr.y + up.y * r, ctr.z + up.z * r), radius: c.radius };
}

/** Bézier point at parameter t. */
export function bezier(out: V3, r: Pick<TransferRoute, 'p0' | 'p1' | 'p2' | 'p3'>, t: number): V3 {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return set(
    out,
    r.p0.x * a + r.p1.x * b + r.p2.x * c + r.p3.x * d,
    r.p0.y * a + r.p1.y * b + r.p2.y * c + r.p3.y * d,
    r.p0.z * a + r.p1.z * b + r.p2.z * c + r.p3.z * d,
  );
}

/** Unnormalised Bézier derivative at t. */
export function bezierTangent(out: V3, r: Pick<TransferRoute, 'p0' | 'p1' | 'p2' | 'p3'>, t: number): V3 {
  const u = 1 - t;
  const a = 3 * u * u, b = 6 * u * t, c = 3 * t * t;
  return set(
    out,
    (r.p1.x - r.p0.x) * a + (r.p2.x - r.p1.x) * b + (r.p3.x - r.p2.x) * c,
    (r.p1.y - r.p0.y) * a + (r.p2.y - r.p1.y) * b + (r.p3.y - r.p2.y) * c,
    (r.p1.z - r.p0.z) * a + (r.p2.z - r.p1.z) * b + (r.p3.z - r.p2.z) * c,
  );
}

/** Bézier parameter at arc-length fraction `s` ∈ [0, 1] (table inversion, linear in-cell). */
export function paramAtFraction(route: TransferRoute, s: number): number {
  const tbl = route.table;
  const target = Math.max(0, Math.min(1, s)) * route.length;
  let lo = 0, hi = TABLE_N;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((tbl[mid] as number) < target) lo = mid;
    else hi = mid;
  }
  const a = tbl[lo] as number, b = tbl[hi] as number;
  const f = b > a ? (target - a) / (b - a) : 0;
  return (lo + f) / TABLE_N;
}

/** Cubic Hermite on [0,1] from 0 to 1 with end slopes m0, m1 (normalised speeds). */
export function hermite01(u: number, m0: number, m1: number): number {
  const x = Math.max(0, Math.min(1, u));
  const x2 = x * x, x3 = x2 * x;
  return (-2 * x3 + 3 * x2) + m0 * (x3 - 2 * x2 + x) + m1 * (x3 - x2);
}

export function hermite01Slope(u: number, m0: number, m1: number): number {
  const x = Math.max(0, Math.min(1, u));
  const x2 = x * x;
  return (-6 * x2 + 6 * x) + m0 * (3 * x2 - 4 * x + 1) + m1 * (3 * x2 - 2 * x);
}

/** Arc-length fraction along the Bézier at flight time `t` (0 … transferSeconds). */
export function transferFraction(route: TransferRoute, t: number): number {
  const T = route.transferSeconds;
  const m0 = Math.min(2.2, (LAUNCH_SPEED * T) / route.length);
  const m1 = Math.min(2.2, (CAPTURE_ENTRY_SPEED * T) / route.length);
  return hermite01(t / T, m0, m1);
}

/** Distance travelled down the capture column at capture time `t` (0 … captureSeconds). */
export function captureFraction(route: TransferRoute, t: number): number {
  const Tc = route.captureSeconds;
  const m0 = Math.min(2.5, (CAPTURE_ENTRY_SPEED * Tc) / CAPTURE_HEIGHT);
  const m1 = Math.min(2.5, (TOUCHDOWN_SPEED * Tc) / CAPTURE_HEIGHT);
  return hermite01(t / Tc, m0, m1);
}

export interface PlanInput {
  readonly belt: BeltLayout;
  readonly from: WorldId;
  readonly to: WorldId;
  /** Generated worlds (at least `from` and `to`). */
  readonly planets: ReadonlyMap<WorldId, RoutePlanet>;
}

/** Plan + validate the route W → N. Invalid routes cancel the launch (no penalty). */
export function planTransfer(input: PlanInput): RoutePlan {
  const { belt, from, to, planets } = input;
  const defW = belt.worlds.find((w) => w.id === from);
  const defN = belt.worlds.find((w) => w.id === to);
  if (!defW || !defN) return { ok: false, reason: 'unknown world' };
  const link = defW.links.find((l) => l.to === to);
  if (!link || !defN.links.some((l) => l.to === from)) return { ok: false, reason: 'not neighbours' };
  const pw = planets.get(from);
  const pn = planets.get(to);
  if (!pw || !pn) return { ok: false, reason: 'destination not charted' };
  const pad = padSite(defW, pw, to);
  const landing = landingSite(defN, pn, from);
  if (!pad || !landing) return { ok: false, reason: 'missing pad or landing circle' };

  const p0 = addScaled(v3(), pad.foot, pad.up, LAUNCH_LIFT);
  const p3 = addScaled(v3(), landing.foot, landing.up, CAPTURE_HEIGHT);
  const L = length(sub(v3(), p3, p0));
  if (!(L > 1)) return { ok: false, reason: 'degenerate route' };
  const p1 = addScaled(v3(), p0, pad.up, HANDLE * L);
  const p2 = addScaled(v3(), p3, landing.up, HANDLE * L);
  const table = new Float64Array(TABLE_N + 1);
  const a = v3(), b = v3();
  bezier(a, { p0, p1, p2, p3 }, 0);
  for (let i = 1; i <= TABLE_N; i++) {
    bezier(b, { p0, p1, p2, p3 }, i / TABLE_N);
    table[i] = (table[i - 1] as number) + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    copy(a, b);
  }
  const arc = table[TABLE_N] as number;
  const total = totalFlightSeconds(arc + CAPTURE_HEIGHT);
  const route: TransferRoute = {
    from, to, edgeId: link.edgeId, pad, landing, p0, p1, p2, p3, length: arc,
    transferSeconds: total - CAPTURE_SECONDS, captureSeconds: CAPTURE_SECONDS, table, otherWorldMargin: Infinity,
  };
  const issue = routeIssue(route, belt, defW, defN, pw, pn);
  if (issue) return { ok: false, reason: issue.reason };
  return { ok: true, route: { ...route, otherWorldMargin: measureMargin(route, belt) } };
}

function measureMargin(route: TransferRoute, belt: BeltLayout): number {
  let m = Infinity;
  const p = v3();
  for (let i = 0; i <= 128; i++) {
    bezier(p, route, i / 128);
    for (const w of belt.worlds) {
      if (w.id === route.from || w.id === route.to) continue;
      m = Math.min(m, Math.hypot(p.x - w.center.x, p.y - w.center.y, p.z - w.center.z) - w.clearanceRadius);
    }
  }
  return m;
}

/**
 * Route validation (also used by tests over many seeds): finite control points and timing; every
 * curve sample (plus the ±3 m steering offset) clear of every OTHER world's clearance sphere; the
 * curve never dips back into its own two worlds (height above the terrain shell rises monotonically
 * enough out of W and falls only into N's capture column).
 */
export function routeIssue(route: TransferRoute, belt: BeltLayout, defW: BeltWorldDef, defN: BeltWorldDef, pw: RoutePlanet, pn: RoutePlanet): { reason: string } | null {
  const finite = (q: ReadonlyV3) => Number.isFinite(q.x) && Number.isFinite(q.y) && Number.isFinite(q.z);
  if (![route.p0, route.p1, route.p2, route.p3].every(finite) || !Number.isFinite(route.length)) return { reason: 'non-finite route' };
  const total = route.transferSeconds + route.captureSeconds;
  if (!(total >= BELT.transferSeconds[0] - 1e-9 && total <= BELT.transferSeconds[1] + 1e-9)) return { reason: 'flight time out of range' };
  const steer = BELT.transferSteerOffset;
  const p = v3(), d = v3();
  const N = 128;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    bezier(p, route, t);
    if (!finite(p)) return { reason: 'non-finite sample' };
    for (const w of belt.worlds) {
      if (w.id === defW.id || w.id === defN.id) continue;
      const dist = Math.hypot(p.x - w.center.x, p.y - w.center.y, p.z - w.center.z);
      if (dist < w.clearanceRadius + steer + OTHER_WORLD_MARGIN) return { reason: `route crosses ${w.name}` };
    }
    // Own worlds: never below LAUNCH_LIFT · 0.8 above W / capture column only near N.
    const hw = heightAbove(pw, p, d);
    const hn = heightAbove(pn, p, d);
    if (hw < LAUNCH_LIFT * 0.8 || hn < CAPTURE_HEIGHT * 0.8) return { reason: 'route grazes its own world' };
  }
  return null;
}

/** Height of world point `p` above a world's terrain shell along its radial (m). */
export function heightAbove(planet: RoutePlanet, p: ReadonlyV3, scratch: V3): number {
  const c = planet.spec.center;
  set(scratch, p.x - c.x, p.y - c.y, p.z - c.z);
  const r = length(scratch);
  if (!(r > 1e-6)) return -Infinity;
  scratch.x /= r; scratch.y /= r; scratch.z /= r;
  return r - planet.sampler.surfaceRadius(scratch);
}

/** Unit radial up of world point `p` on a planet. */
export function radialUp(out: V3, center: ReadonlyV3, p: ReadonlyV3): V3 {
  set(out, p.x - center.x, p.y - center.y, p.z - center.z);
  return normalize(out, out);
}

