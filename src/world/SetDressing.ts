/**
 * SetDressing (chunk 16c) — visual-only density toward the owner's target image, WITHOUT touching
 * placement, collision, navigation or gameplay:
 *
 *  1. ANCHORED pieces on every world: towering mushroom groves, decorative crystal outcrops and
 *     vein-covered rock piles rooted INSIDE the footprint of existing solid landmark clusters
 *     (rocks, arches, giant fungi, biome signature clusters). The stalks / plinths sit in or
 *     against collision that already exists, so nothing new can be walked into; caps tower
 *     overhead. Pieces are sized so they never spread more than ~0.5 m past the cluster footprint.
 *  2. FRAMING pieces on the start world only (the reference's first-view composition): a grove on
 *     one side and a crystal outcrop + rocks on the other side of the Safehaven spawn, plus tall
 *     groves rising over the horizon. They keep clear of the arrival core, the onboarding deposit
 *     (and every deposit), the terminal and its sight line, the centre of the first view, pads,
 *     landing circles, gameplay anchors and the walking corridors between them.
 *  3. GROUND VEINS everywhere: glowing branching vein decals hugging the terrain (flat, walkable),
 *     kept off reserved circles and away from deposits.
 *
 * Everything is CPU-merged into ONE planet-local mesh per material class (`buildDressingMeshes`):
 * three draw calls on the active world whatever the piece count. Essential pieces (framing, a
 * third of the anchored pieces and veins) are written first, so Low quality draws only that
 * index range (`lowIndexCount`) without a rebuild. Distant world views merge the tall pieces'
 * `far` LOD into their existing landmark meshes (no extra draws) so neighbour worlds are crowned
 * with mushrooms and crystals. Own seeded RNG (`dressing`): no other generator is disturbed.
 */
import type { Biome } from '../config/biomes';
import { BUTTON_VARIANTS, DRESSING_KEYS, GROVE_VARIANTS, OUTCROP_VARIANTS, ROCK_VARIANTS, RUBBLE_VARIANTS, SHARD_VARIANTS, dressingModel, type DressingLod } from '../art/DressingModels';
import { GeoBuilder, mixColor, rgb, shade, type RGBA } from '../art/GeoBuilder';
import type { MaterialClass } from '../art/ProceduralModels';
import { deriveSeed, Rng } from '../math/seededRandom';
import { angleBetween, frameFromUpYaw, offsetDirection, type Frame } from '../math/sphere';
import { cross, dot, normalize, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { PlanetLayout, PropInstance } from './Placement';
import type { MeshData } from './PlanetGeometry';
import type { TerrainSampler } from './TerrainSampler';

/**
 * `vista` (chunk 18): low walk-over pieces (≤ `VISTA_MAX_HEIGHT`) framing the arrival views —
 * dark rubble in the lower corners of the first view, a rim of rubble / amethyst / button
 * mushrooms along the horizon — plus a glowing pod growth rooted inside a solid cluster. Planned
 * LAST from their own RNG, so every 16c piece, vein and framing collider is unchanged.
 */
export type DressingRole = 'anchored' | 'framing' | 'vista';

export interface DressingPiece {
  readonly model: string;
  readonly role: DressingRole;
  /** Unit direction of the base point (planet-local). */
  readonly dir: V3;
  readonly position: V3;
  readonly frame: Frame;
  readonly scale: number;
  /** Drawn on Low quality too. */
  readonly essential: boolean;
  /** Solid cluster this piece is rooted in (anchored pieces). */
  readonly anchorId?: string;
}

export interface GroundVein {
  /** Planet-local polyline points (on the surface + lift). */
  readonly points: readonly V3[];
  readonly widths: readonly number[];
  readonly color: RGBA;
  readonly essential: boolean;
}

export interface DressingPlan {
  readonly pieces: readonly DressingPiece[];
  readonly veins: readonly GroundVein[];
}

export interface DressingInput {
  readonly layout: PlanetLayout;
  readonly sampler: TerrainSampler;
  readonly biome: Biome;
  readonly seed: number;
  /** Start world: add the first-view framing set. */
  readonly start: boolean;
}

/** Clearances (metres) kept by free (framing) pieces and ground veins. */
export const DRESSING_RULES = {
  /** Tall free pieces: beyond reserved circle radius + this. */
  reservedMargin: 1.4,
  /** Tall pieces (any): beyond a deposit's footprint + this (decor crystals: `outcropDeposit`). */
  depositMargin: 2.2,
  outcropDeposit: 4,
  /** Tall free pieces: beyond gameplay anchors (pods, spawns, vein nodes, tendrils). */
  anchorMargin: 1.8,
  /** Tall free pieces: half-width of the walking corridors between key sites. */
  corridor: 1.7,
  /** Start world: no free tall piece within this angle (deg) of the first-view centre line. */
  viewCentreDeg: 17,
  /** Start world: keep this angle (deg) around the terminal bearing clear up to the terminal. */
  terminalWedgeDeg: 10,
  /** Ground veins: beyond a deposit's footprint + this; never inside reserved circles. */
  veinDeposit: 0.8,
  /** Anchored pieces never spread more than this past their cluster's footprint. */
  anchorSpill: 0.5,
  /** Vista pieces (chunk 18): nearest distance to the arrival centre (the player's spawn). */
  vistaSpawn: 2.5,
  /** Vista pieces: beyond other reserved circles' radius + this. */
  vistaReserved: 0.3,
  /** Vista pieces: half-width kept clear along the walking corridors. */
  vistaCorridor: 0.7,
  /** Vista pieces (low): beyond a deposit's footprint + this (+ the piece radius). */
  vistaDeposit: 1.1,
  /** Start world: no vista piece within this bearing (deg) of a deposit, nearer than it + 1 m. */
  vistaDepositSightDeg: 9,
} as const;

/** QA A/B switches (test build only; set from `renderDebug()` by GameApp). */
export const DRESSING_DEBUG = { vista: true };

/** Footprint radius (scale 1) of the vista models. */
export const VISTA_RADIUS = { rubble: 0.95, shards: 0.5, buttons: 0.5 } as const;

/** Model-space footprint radii (scale 1) used for the spill rule. */
const PIECE_RADIUS = { grove: 0.9, outcrop: 1.4, rocks: 1.9 } as const;

function surfacePos(sampler: TerrainSampler, d: ReadonlyV3, sink: number): V3 {
  const r = sampler.surfaceRadius(d) - sink;
  return v3(d.x * r, d.y * r, d.z * r);
}

/** Geodesic distance (m) from `d` to the great-circle arc a→b on radius R. */
export function arcDistance(d: ReadonlyV3, a: ReadonlyV3, b: ReadonlyV3, R: number): number {
  const n = cross(v3(), a, b);
  const nl = Math.hypot(n.x, n.y, n.z);
  const end = Math.min(angleBetween(d, a), angleBetween(d, b)) * R;
  if (nl < 1e-9) return end;
  n.x /= nl; n.y /= nl; n.z /= nl;
  const k = dot(d, n);
  const p = normalize(v3(), v3(d.x - n.x * k, d.y - n.y * k, d.z - n.z * k));
  const ab = angleBetween(a, b);
  if (Math.abs(angleBetween(a, p) + angleBetween(p, b) - ab) < 1e-6) return Math.asin(Math.min(1, Math.abs(k))) * R;
  return end;
}

export function planDressing(input: DressingInput): DressingPlan {
  const { layout, sampler, biome, start } = input;
  const R = sampler.radius;
  const rng = new Rng(deriveSeed(input.seed, 'dressing'));
  const deposits = layout.props.filter((p) => p.category === 'deposit');
  const springcaps = layout.props.filter((p) => p.category === 'springcap');
  const solids = layout.props.filter((p) => p.solid && p.category === 'cluster');
  const pieces: DressingPiece[] = [];
  const geo = (a: ReadonlyV3, b: ReadonlyV3): number => angleBetween(a, b) * R;

  // Walking corridors: arrival / landing circles ↔ terminal, pads, heart, beacon, near deposits.
  const hubs = layout.reserved.filter((c) => c.kind === 'arrival' || c.kind === 'landing');
  const sites = [...layout.reserved.filter((c) => c.kind !== 'arrival' && c.kind !== 'landing').map((c) => c.dir), ...deposits.map((p) => p.dir)];
  const corridors: [V3, V3][] = [];
  for (const h of hubs) for (const s of sites) if (geo(h.dir, s) < R * 1.6) corridors.push([h.dir, s]);

  const depositClear = (d: ReadonlyV3, margin: number): boolean => deposits.every((p) => geo(p.dir, d) >= p.footprint + margin);
  const freeClear = (d: ReadonlyV3, r: number): boolean => {
    for (const c of layout.reserved) if (geo(c.dir, d) < c.radius + DRESSING_RULES.reservedMargin + r) return false;
    if (!depositClear(d, DRESSING_RULES.depositMargin + r)) return false;
    for (const a of layout.anchors) if (geo(a.dir, d) < DRESSING_RULES.anchorMargin + r) return false;
    for (const p of springcaps) if (geo(p.dir, d) < p.footprint + 1 + r) return false;
    for (const p of solids) if (geo(p.dir, d) < p.footprint + 0.6 + r) return false;
    for (const [a, b] of corridors) if (arcDistance(d, a, b, R) < DRESSING_RULES.corridor + r * 0.5) return false;
    for (const q of pieces) if (geo(q.dir, d) < 2.2 + r) return false;
    return true;
  };
  const add = (model: string, role: DressingRole, d: V3, scale: number, essential: boolean, yaw: number, anchorId?: string): void => {
    pieces.push({ model, role, dir: d, position: surfacePos(sampler, d, 0.12 * scale), frame: frameFromUpYaw(d, yaw, { right: v3(), up: v3(), forward: v3() }), scale, essential, ...(anchorId ? { anchorId } : {}) });
  };

  // ---- 2. start-world framing (planned first: these are the composition, anchored fill follows)
  const framed = new Set<string>();
  if (start) {
    const up = layout.spawn.dir;
    const fw = layout.spawn.forward;
    const right = normalize(v3(), cross(v3(), fw, up));
    const bearing = (d: ReadonlyV3): number => (Math.atan2(dot(d, right), dot(d, fw)) * 180) / Math.PI;
    const term = layout.reserved.find((c) => c.kind === 'terminal');
    const termAz = term ? bearing(term.dir) : null;
    const termDist = term ? geo(up, term.dir) : 0;
    // The terminal's side gets the low crystal outcrop; the other side the mushroom grove.
    const groveSide = termAz !== null && termAz < 0 ? 1 : -1;
    const at = (az: number, dist: number): V3 => {
      const a = (az * Math.PI) / 180;
      const t = v3(fw.x * Math.cos(a) + right.x * Math.sin(a), fw.y * Math.cos(a) + right.y * Math.sin(a), fw.z * Math.cos(a) + right.z * Math.sin(a));
      return offsetDirection(up, t, dist, R, v3());
    };
    const viewOk = (d: ReadonlyV3, r: number): boolean => {
      const az = bearing(d);
      const dist = geo(up, d);
      if (Math.abs(az) < DRESSING_RULES.viewCentreDeg && dist < 18) return false;
      if (termAz !== null && Math.abs(az - termAz) < DRESSING_RULES.terminalWedgeDeg + (r * 57.3) / Math.max(1, dist) && dist < termDist + 3) return false;
      return true;
    };
    // Existing solid clusters inside the first view are dressed first (cannot be walked into).
    const count = new Map<string, number>();
    const bump = (k: string): number => {
      const c = (count.get(k) ?? 0) + 1;
      count.set(k, c);
      return c;
    };
    const has = (k: string): number => count.get(k) ?? 0;
    const inView = solids
      .map((p) => ({ p, az: bearing(p.dir), dist: geo(up, p.dir) }))
      .filter((x) => Math.abs(x.az) <= 62 && x.dist <= 17 && x.dist >= 4)
      .sort((a, b) => a.dist - b.dist);
    for (const { p, az, dist } of inView) {
      const side = Math.sign(az) || 1;
      let kind: 'grove' | 'outcrop' | 'rocks';
      if (side === groveSide || p.model.startsWith('fungi.')) kind = has(`grove${side}`) < 2 ? 'grove' : 'rocks';
      else kind = has(`outcrop${side}`) < 2 && depositClear(p.dir, DRESSING_RULES.outcropDeposit + p.footprint) ? 'outcrop' : 'rocks';
      const off = rng.range(0.15, 0.35) * p.footprint;
      const d = offsetDirection(p.dir, v3(-up.x, -up.y, -up.z), off, R, v3()); // behind the cluster (away from the spawn)
      let model: string, sc: number;
      if (kind === 'grove') {
        model = DRESSING_KEYS.grove(rng.int(0, GROVE_VARIANTS - 1));
        sc = dist < 9.5 ? rng.range(0.55, 0.65) : rng.range(0.82, 0.98);
      } else if (kind === 'outcrop') {
        model = DRESSING_KEYS.outcrop(rng.int(0, OUTCROP_VARIANTS - 1));
        sc = Math.min(1.1, Math.max(0.6, (p.footprint + DRESSING_RULES.anchorSpill) / PIECE_RADIUS.outcrop));
      } else {
        sc = (p.footprint + DRESSING_RULES.anchorSpill - off) / PIECE_RADIUS.rocks;
        if (sc < 0.42 || !depositClear(d, 0.6 + sc * PIECE_RADIUS.rocks)) continue;
        model = DRESSING_KEYS.rocks(rng.int(0, ROCK_VARIANTS - 1));
        sc = Math.min(1.2, sc);
      }
      bump(`${kind}${side}`);
      add(model, 'framing', d, sc, true, rng.range(0, 6.28), p.id);
      framed.add(p.id);
    }
    // Free framing slots: [side sign, azimuth range, distance range, kind, scale range, max of that kind on the side].
    type Slot = [number, [number, number], [number, number], 'grove' | 'outcrop' | 'rocks', [number, number], number];
    const slots: Slot[] = [
      [groveSide, [30, 50], [8, 10.5], 'grove', [0.52, 0.62], 1],
      [groveSide, [22, 44], [12, 15], 'grove', [0.9, 1.05], 2],
      [-groveSide, [22, 40], [5.5, 8], 'outcrop', [0.7, 0.82], 1],
      [-groveSide, [30, 56], [7.5, 10], 'rocks', [0.7, 0.85], 1],
      [-groveSide, [40, 62], [12, 15], 'grove', [0.85, 1.0], 1],
    ];
    // Crystals rising behind the terminal frame it at the edge of the view.
    if (termAz !== null) slots.splice(3, 0, [Math.sign(termAz) || 1, [Math.abs(termAz) - 6, Math.abs(termAz) + 8], [termDist + 4, termDist + 6.5], 'outcrop', [0.8, 0.95], 2]);
    for (const [side, [a0, a1], [d0, d1], kind, [s0, s1], max] of slots) {
      if (has(`${kind}${side}`) >= max) continue;
      const s = rng.range(s0, s1);
      const r = (kind === 'grove' ? PIECE_RADIUS.grove : kind === 'outcrop' ? PIECE_RADIUS.outcrop : PIECE_RADIUS.rocks) * s;
      for (let i = 0; i < 36; i++) {
        const az = side * (a0 + (((i * 7) % 12) / 11) * (a1 - a0));
        const dist = d0 + (((i * 5) % 9) / 8) * (d1 - d0);
        const d = at(az, dist);
        if (!viewOk(d, r) || !freeClear(d, r)) continue;
        if (kind === 'outcrop' && !depositClear(d, DRESSING_RULES.outcropDeposit + r)) continue;
        if (sampler.slopeDeg(d, v3()) > 30) continue;
        const model = kind === 'grove' ? DRESSING_KEYS.grove(rng.int(0, GROVE_VARIANTS - 1)) : kind === 'outcrop' ? DRESSING_KEYS.outcrop(rng.int(0, OUTCROP_VARIANTS - 1)) : DRESSING_KEYS.rocks(rng.int(0, ROCK_VARIANTS - 1));
        add(model, 'framing', d, s, true, rng.range(0, 6.28));
        bump(`${kind}${side}`);
        break;
      }
    }
  }

  // ---- 1. anchored pieces on solid clusters (every world)
  let n = 0;
  for (const p of solids) {
    if (framed.has(p.id)) continue;
    const isFungus = p.model.startsWith('fungi.');
    const big = p.footprint >= 1.0;
    const essential = n++ % 3 === 0;
    const yaw = rng.range(0, 6.28);
    const dir = rng.range(0, 6.28);
    const tang = tangentAt(p.dir, dir);
    // Grove: stalk inside the footprint (or beside a giant fungus: a taller sibling).
    const groveRoll = rng.next();
    const outcropRoll = rng.next();
    const rockRoll = rng.next();
    if (groveRoll < (isFungus ? 0.85 : big ? 0.5 : 0.38) && depositClear(p.dir, DRESSING_RULES.depositMargin)) {
      const off = isFungus ? p.footprint * 0.55 : p.footprint * rng.range(0.15, 0.4);
      const d = offsetDirection(p.dir, tang, off, R, v3());
      add(DRESSING_KEYS.grove(rng.int(0, GROVE_VARIANTS - 1)), 'anchored', d, rng.range(0.82, 1.12), essential, yaw, p.id);
    } else if (big && outcropRoll < 0.55 && depositClear(p.dir, DRESSING_RULES.outcropDeposit + p.footprint)) {
      const off = p.footprint * 0.3;
      const s = Math.min(1.15, Math.max(0.55, (p.footprint + DRESSING_RULES.anchorSpill - off) / PIECE_RADIUS.outcrop));
      add(DRESSING_KEYS.outcrop(rng.int(0, OUTCROP_VARIANTS - 1)), 'anchored', offsetDirection(p.dir, tang, off, R, v3()), s, essential, yaw, p.id);
    }
    if (big && rockRoll < 0.6) {
      const off = p.footprint * 0.45;
      const s = (p.footprint + DRESSING_RULES.anchorSpill - off) / PIECE_RADIUS.rocks;
      if (s >= 0.42) {
        const d = offsetDirection(p.dir, v3(-tang.x, -tang.y, -tang.z), off, R, v3());
        if (depositClear(d, 0.6 + s * PIECE_RADIUS.rocks)) add(DRESSING_KEYS.rocks(rng.int(0, ROCK_VARIANTS - 1)), 'anchored', d, Math.min(1.2, s), essential, rng.range(0, 6.28), p.id);
      }
    }
  }

  // ---- 3. ground veins
  const veins: GroundVein[] = [];
  const accent = rgb(biome.props.root[2], 1);
  const cyan = rgb(biome.props.sprout[1], 1);
  const veinOk = (d: ReadonlyV3): boolean => {
    for (const c of layout.reserved) if (geo(c.dir, d) < c.radius + (c.kind === 'arrival' ? -1 : 0.3)) return false;
    return depositClear(d, DRESSING_RULES.veinDeposit);
  };
  const seeds: { d: V3; essential: boolean }[] = [];
  // Creeping out from cluster bases (two per cluster), then a free scatter.
  solids.forEach((p, i) => {
    for (let k = 0; k < 2; k++) seeds.push({ d: offsetDirection(p.dir, tangentAt(p.dir, rng.range(0, 6.28)), p.footprint + 0.2, R, v3()), essential: (i + k) % 3 === 0 });
  });
  // Roots creeping out from the dressing pieces, and (start world) around the spawn view.
  for (const q of pieces) for (let k = 0; k < 2; k++) seeds.push({ d: offsetDirection(q.dir, tangentAt(q.dir, rng.range(0, 6.28)), 1.0 * q.scale, R, v3()), essential: true });
  if (start) {
    for (let k = 0; k < 10; k++) {
      const d = offsetDirection(layout.spawn.dir, tangentAt(layout.spawn.dir, (k / 10) * Math.PI * 2 + rng.range(-0.2, 0.2)), rng.range(3, 9), R, v3());
      seeds.push({ d, essential: true });
    }
  }
  const free = Math.round(R * 4.5);
  for (let i = 0; i < free; i++) {
    const d = normalize(v3(), v3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)));
    seeds.push({ d, essential: i % 3 === 0 });
  }
  for (const sd of seeds) {
    if (!veinOk(sd.d)) continue;
    const col = rng.chance(0.18) ? cyan : accent;
    let heading = rng.range(0, Math.PI * 2);
    const main = walkVein(sampler, rng, sd.d, heading, rng.int(6, 10), veinOk);
    if (main.points.length < 3) continue;
    veins.push({ ...main, color: col, essential: sd.essential });
    const branches = rng.int(1, 3);
    for (let b = 0; b < branches; b++) {
      const j = rng.int(1, main.dirs.length - 2);
      heading += rng.chance(0.5) ? 0.9 : -0.9;
      const br = walkVein(sampler, rng, main.dirs[j]!, heading + rng.range(-0.4, 0.4), rng.int(3, 5), veinOk, main.widths[j]! * 0.75);
      if (br.points.length >= 2) veins.push({ ...br, color: col, essential: sd.essential });
    }
  }
  if (DRESSING_DEBUG.vista) planVista(input, pieces, corridors);
  return { pieces, veins };
}

/**
 * Chunk 18 composition (see `DressingRole` 'vista'). Start world: dark rubble in the lower corners
 * of the first view, a broken rim of low silhouettes along the horizon arc (the bald dome edge),
 * and a glowing pod growth on the nearest solid rock cluster in view as a mid-ground feature.
 * Every world: a sparse rim around each landing circle. Own RNG; appends to `pieces`.
 */
function planVista(input: DressingInput, pieces: DressingPiece[], corridors: readonly [V3, V3][]): void {
  const { layout, sampler, start } = input;
  const R = sampler.radius;
  const rng = new Rng(deriveSeed(input.seed, 'dressing-vista'));
  const geo = (a: ReadonlyV3, b: ReadonlyV3): number => angleBetween(a, b) * R;
  const deposits = layout.props.filter((p) => p.category === 'deposit');
  const solidsAll = layout.props.filter((p) => p.solid);
  const arrival = layout.reserved.find((c) => c.kind === 'arrival');
  // `paths: false` (first-view foreground only): every corridor radiates from the spawn, so near
  // it they cover all bearings; low walk-over rubble there is kept off the bearings of the key
  // sites instead (`viewOk`).
  const ok = (d: ReadonlyV3, r: number, paths = true): boolean => {
    for (const c of layout.reserved) {
      if (c.kind === 'arrival') { if (geo(c.dir, d) < DRESSING_RULES.vistaSpawn + r * 0.5) return false; }
      else if (geo(c.dir, d) < c.radius + DRESSING_RULES.vistaReserved + r) return false;
    }
    for (const p of deposits) if (geo(p.dir, d) < p.footprint + DRESSING_RULES.vistaDeposit + r) return false;
    for (const a of layout.anchors) if (geo(a.dir, d) < DRESSING_RULES.anchorMargin + r) return false;
    for (const p of solidsAll) if (geo(p.dir, d) < p.footprint + 0.3 + r) return false;
    if (paths) for (const [a, b] of corridors) if (arcDistance(d, a, b, R) < DRESSING_RULES.vistaCorridor + r * 0.5) return false;
    for (const q of pieces) if (geo(q.dir, d) < (q.role === 'vista' ? 1.1 : 1.3) + r) return false;
    return sampler.slopeDeg(d, v3()) <= 32;
  };
  const kinds = ['rubble', 'shards', 'buttons'] as const;
  type Kind = (typeof kinds)[number];
  const modelOf = (k: Kind): string => k === 'rubble' ? DRESSING_KEYS.rubble(rng.int(0, RUBBLE_VARIANTS - 1)) : k === 'shards' ? DRESSING_KEYS.shards(rng.int(0, SHARD_VARIANTS - 1)) : DRESSING_KEYS.buttons(rng.int(0, BUTTON_VARIANTS - 1));
  const add = (k: Kind, d: V3, scale: number, essential: boolean): void => {
    pieces.push({ model: modelOf(k), role: 'vista', dir: d, position: surfacePos(sampler, d, 0.05 * scale), frame: frameFromUpYaw(d, rng.range(0, 6.28), { right: v3(), up: v3(), forward: v3() }), scale, essential });
  };

  const firstView: { ok: ((d: ReadonlyV3) => boolean) | null } = { ok: null };
  if (start && arrival) {
    const up = layout.spawn.dir;
    const fw = layout.spawn.forward;
    const right = normalize(v3(), cross(v3(), fw, up));
    const bearing = (d: ReadonlyV3): number => (Math.atan2(dot(d, right), dot(d, fw)) * 180) / Math.PI;
    const at = (az: number, dist: number): V3 => {
      const a = (az * Math.PI) / 180;
      const t = v3(fw.x * Math.cos(a) + right.x * Math.sin(a), fw.y * Math.cos(a) + right.y * Math.sin(a), fw.z * Math.cos(a) + right.z * Math.sin(a));
      return offsetDirection(up, t, dist, R, v3());
    };
    const term = layout.reserved.find((c) => c.kind === 'terminal');
    const termAz = term ? bearing(term.dir) : null;
    const termDist = term ? geo(up, term.dir) : 0;
    // Deposits visible from the spawn (the horizon of a small world is 7–8 m away).
    const sights = deposits.map((p) => ({ az: bearing(p.dir), dist: geo(up, p.dir) })).filter((x) => x.dist < 14);
    // Bearings of the first-minute targets (deposits and the terminal within 14 m).
    const keyBearings = [...deposits.map((p) => p.dir), ...(term ? [term.dir] : [])]
      .filter((d) => geo(up, d) < 14)
      .map((d) => bearing(d));
    const viewOk = (d: ReadonlyV3): boolean => {
      const az = bearing(d), dist = geo(up, d);
      if (Math.abs(az) < 10 && dist < 8) return false;
      if (termAz !== null && Math.abs(az - termAz) < DRESSING_RULES.terminalWedgeDeg && dist < termDist + 3) return false;
      for (const s of sights) if (Math.abs(az - s.az) < DRESSING_RULES.vistaDepositSightDeg && dist < s.dist + 1) return false;
      return true;
    };
    // Lower corners of the first view: dark chunky rubble (with a crystal or button cluster).
    for (const side of [-1, 1]) {
      let placed = 0;
      for (let i = 0; i < 40 && placed < 2; i++) {
        const az = side * (24 + ((i * 7) % 11) * 3);
        const dist = 2.9 + ((i * 5) % 9) * 0.3;
        const d = at(az, dist);
        const kind: Kind = placed === 0 ? 'rubble' : side > 0 ? 'shards' : 'buttons';
        const sc = kind === 'rubble' ? rng.range(1.0, 1.25) : rng.range(0.85, 1.0);
        if (keyBearings.some((b) => Math.abs(az - b) < 11)) continue;
        if (!viewOk(d) || !ok(d, VISTA_RADIUS[kind] * sc, false)) continue;
        add(kind, d, sc, true);
        placed++;
      }
    }
    // The horizon rim (~8–11 m: just past the 7–8 m horizon of a small world) gets broken
    // silhouettes across the whole view.
    for (let az = -54; az <= 54; az += 7) {
      for (let k = 0; k < 6; k++) {
        const d = at(az + rng.range(-2.5, 2.5), rng.range(7.5, 11));
        const kind: Kind = kinds[rng.int(0, 2)]!;
        const sc = rng.range(0.85, 1.1);
        if (!viewOk(d) || !ok(d, VISTA_RADIUS[kind] * sc)) continue;
        add(kind, d, sc, true);
        break;
      }
    }
    // Mid-ground feature: a glowing pod growth inside the nearest solid rock cluster in view.
    const host = solidsAll
      .filter((p) => p.category === 'cluster' && p.model.startsWith('rock.'))
      .map((p) => ({ p, az: bearing(p.dir), dist: geo(up, p.dir) }))
      .filter((x) => Math.abs(x.az) <= 50 && x.dist >= 6 && x.dist <= 16)
      .sort((a, b) => a.dist - b.dist)[0];
    if (host) {
      const tang = normalize(v3(), cross(v3(), host.p.dir, cross(v3(), up, host.p.dir)));
      // Toward the camera side of the cluster, inside its footprint.
      const off = host.p.footprint * 0.15;
      const d = offsetDirection(host.p.dir, v3(-tang.x, -tang.y, -tang.z), off, R, v3());
      const sc = Math.min(1.0, (host.p.footprint + DRESSING_RULES.anchorSpill - off) / 1.4);
      if (sc >= 0.5 && deposits.every((q) => geo(q.dir, d) >= q.footprint + DRESSING_RULES.depositMargin)) {
        pieces.push({ model: DRESSING_KEYS.pod(0), role: 'vista', dir: d, position: surfacePos(sampler, d, 0.1 * sc), frame: frameFromUpYaw(d, rng.range(0, 6.28), { right: v3(), up: v3(), forward: v3() }), scale: sc, essential: true, anchorId: host.p.id });
      }
    }
  }
  // Every world: a sparse low rim around each landing circle (arrival views from the pads).
  for (const c of layout.reserved.filter((x) => x.kind === 'landing')) {
    let placed = 0;
    for (let i = 0; i < 30 && placed < 5; i++) {
      const d = offsetDirection(c.dir, tangentAt(c.dir, rng.range(0, Math.PI * 2)), c.radius + rng.range(4, 9), R, v3());
      const kind: Kind = kinds[rng.int(0, 2)]!;
      const sc = rng.range(0.85, 1.1);
      if (!ok(d, VISTA_RADIUS[kind] * sc) || (firstView.ok && !firstView.ok(d))) continue;
      add(kind, d, sc, placed % 2 === 0);
      placed++;
    }
  }
}

function tangentAt(d: ReadonlyV3, a: number): V3 {
  const t1 = v3(), t2 = v3();
  const ref = Math.abs(d.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0);
  normalize(t1, cross(t1, ref, d));
  cross(t2, d, t1);
  return v3(t1.x * Math.cos(a) + t2.x * Math.sin(a), t1.y * Math.cos(a) + t2.y * Math.sin(a), t1.z * Math.cos(a) + t2.z * Math.sin(a));
}

function walkVein(sampler: TerrainSampler, rng: Rng, start: V3, heading: number, steps: number, ok: (d: ReadonlyV3) => boolean, w0 = 0.065): { points: V3[]; widths: number[]; dirs: V3[] } {
  const R = sampler.radius;
  const dirs: V3[] = [v3(start.x, start.y, start.z)];
  let h = heading;
  for (let i = 0; i < steps; i++) {
    h += rng.range(-0.45, 0.45);
    const prev = dirs[dirs.length - 1]!;
    const d = offsetDirection(prev, tangentAt(prev, h), rng.range(0.32, 0.55), R, v3());
    if (!ok(d)) break;
    dirs.push(d);
  }
  const widths = dirs.map((_, i) => Math.max(0.018, w0 * (1 - i / (dirs.length + 1))));
  const points = dirs.map((d) => surfacePos(sampler, d, -0.035));
  return { points, widths, dirs };
}

// ------------------------------------------------------------------ mesh merge

export interface DressingMesh {
  readonly data: MeshData;
  /** Index count of the essential (Low quality) range at the start of the index buffer. */
  readonly lowIndexCount: number;
  readonly triangles: number;
}

/** Merge a plan into one planet-local mesh per material class (essential pieces first). */
export function buildDressingMeshes(plan: DressingPlan, biome: Biome, lod: DressingLod = 'near', filter?: (p: DressingPiece) => boolean): Map<MaterialClass, DressingMesh> {
  const gen = buildDressingMeshesSteps(plan, biome, lod, filter);
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
  }
}

/** `buildDressingMeshes` as time-sliced steps (one piece / a batch of veins per step, spec §14.6). */
export function* buildDressingMeshesSteps(plan: DressingPlan, biome: Biome, lod: DressingLod = 'near', filter?: (p: DressingPiece) => boolean): Generator<void, Map<MaterialClass, DressingMesh>> {
  const pal = biome.props;
  const out = new Map<MaterialClass, DressingMesh>();
  const tiers: Record<MaterialClass, [GeoBuilder, GeoBuilder]> = {
    matte: [new GeoBuilder(), new GeoBuilder()],
    waxy: [new GeoBuilder(), new GeoBuilder()],
    glow: [new GeoBuilder(), new GeoBuilder()],
  };
  for (const p of plan.pieces) {
    if (filter && !filter(p)) continue;
    const m = dressingModel(p.model, pal, lod);
    const f = p.frame, s = p.scale;
    const aff = [f.right.x * s, f.up.x * s, f.forward.x * s, p.position.x, f.right.y * s, f.up.y * s, f.forward.y * s, p.position.y, f.right.z * s, f.up.z * s, f.forward.z * s, p.position.z] as const;
    for (const cls of ['matte', 'waxy', 'glow'] as MaterialClass[]) {
      const b = m.parts[cls];
      if (b) tiers[cls][p.essential ? 0 : 1].append(b, aff);
    }
    yield;
  }
  if (lod === 'near') {
    plan.veins.forEach((v) => veinRibbon(tiers.glow[v.essential ? 0 : 1], v));
    yield;
  }
  for (const cls of ['matte', 'waxy', 'glow'] as MaterialClass[]) {
    yield;
    const [a, b] = tiers[cls];
    if (a.triangleCount + b.triangleCount === 0) continue;
    const lowIndexCount = a.triangleCount * 3;
    // Detail pass: the merged meshes are ~2× larger — build each tier in its own step and join
    // the typed arrays (essential range first) instead of re-appending vertex by vertex.
    const da = a.build();
    yield;
    const db = b.build();
    yield;
    out.set(cls, { data: concatMesh(da, db), lowIndexCount, triangles: a.triangleCount + b.triangleCount });
  }
  return out;
}

function concatMesh(a: MeshData, b: MeshData): MeshData {
  const va = a.positions.length / 3;
  const vc = va + b.positions.length / 3;
  const positions = new Float32Array(a.positions.length + b.positions.length);
  positions.set(a.positions); positions.set(b.positions, a.positions.length);
  const normals = new Float32Array(a.normals.length + b.normals.length);
  normals.set(a.normals); normals.set(b.normals, a.normals.length);
  const colors = new Uint8Array(a.colors.length + b.colors.length);
  colors.set(a.colors); colors.set(b.colors, a.colors.length);
  const n = a.indices.length + b.indices.length;
  const indices = vc > 65535 ? new Uint32Array(n) : new Uint16Array(n);
  indices.set(a.indices);
  for (let i = 0; i < b.indices.length; i++) indices[a.indices.length + i] = (b.indices[i] as number) + va;
  return { positions, normals, colors, indices };
}

/** Flat glowing ribbon along a vein polyline, facing the local up, with a hot centre line. */
function veinRibbon(b: GeoBuilder, v: GroundVein): void {
  const pts = v.points;
  const dim = shade(v.color, 0.22);
  const hot = mixColor(v.color, rgb('#ffffff', 1), 0.35);
  const side: V3[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const a = pts[Math.max(0, i - 1)]!, c = pts[Math.min(pts.length - 1, i + 1)]!;
    const t = v3(c.x - a.x, c.y - a.y, c.z - a.z);
    const up = normalize(v3(), p);
    side.push(normalize(v3(), cross(v3(), up, t)));
  }
  const L = (i: number, k: number): [number, number, number] => {
    const p = pts[i]!, s = side[i]!, w = v.widths[i]! * k;
    return [p.x + s.x * w, p.y + s.y * w, p.z + s.z * w];
  };
  for (let i = 0; i < pts.length - 1; i++) {
    // Outer soft band (dim) and inner hot core: two strips → reads as a glowing vein, not a line.
    b.flatQuad(L(i, -1), L(i + 1, -1), L(i + 1, 0), L(i, 0), dim, hot);
    b.flatQuad(L(i, 0), L(i + 1, 0), L(i + 1, 1), L(i, 1), hot, dim);
  }
}

/**
 * Chunk 16b: simple static collision for FREE framing pieces (start world, `role: 'framing'`
 * without an anchor). 16c left them visual-only, so a player who walked to one passed through it.
 * Shapes are planet-local (the caller offsets by the planet centre) and deliberately simple: a
 * collar sphere at the foot plus, for tall pieces, a stalk / shard capsule. They are registered in
 * `buildCollision` BEFORE the navigation graph is built, so wildlife routes around them, and the
 * framing rules already keep free pieces clear of spawns, reserved circles, anchors and corridors.
 * Anchored pieces need nothing: they stand inside existing solid clusters.
 */
export interface DressingCollider {
  readonly kind: 'sphere' | 'capsule';
  /** Sphere centre or capsule start (planet-local). */
  readonly a: V3;
  /** Capsule end (planet-local); equals `a` for spheres. */
  readonly b: V3;
  readonly r: number;
  /** Index of the piece in `plan.pieces`. */
  readonly piece: number;
}

/** [collar radius, collar lift, stalk radius, stalk top] per model family at scale 1 (m). */
const COLLIDER_DIMS = { grove: [1.15, 0.15, 0.6, 4.5], outcrop: [1.05, 0.2, 0.45, 2.4], rocks: [1.35, 0.05, 0, 0] } as const;

export function framingColliders(plan: DressingPlan): DressingCollider[] {
  const out: DressingCollider[] = [];
  plan.pieces.forEach((q, i) => {
    if (q.role !== 'framing' || q.anchorId) return;
    const fam = q.model.startsWith('dress.grove.') ? 'grove' : q.model.startsWith('dress.outcrop.') ? 'outcrop' : 'rocks';
    const [cr, lift, sr, top] = COLLIDER_DIMS[fam];
    const up = q.frame.up;
    const s = q.scale;
    const at = (h: number): V3 => v3(q.position.x + up.x * h * s, q.position.y + up.y * h * s, q.position.z + up.z * h * s);
    const c = at(lift);
    out.push({ kind: 'sphere', a: c, b: c, r: cr * s, piece: i });
    if (sr > 0) out.push({ kind: 'capsule', a: at(lift + cr * 0.5), b: at(top), r: sr * s, piece: i });
  });
  return out;
}

/** Planet-local positions of pieces (tests / diagnostics). */
export function dressingSummary(plan: DressingPlan): { pieces: number; framing: number; anchored: number; veins: number } {
  return { pieces: plan.pieces.length, framing: plan.pieces.filter((p) => p.role === 'framing').length, anchored: plan.pieces.filter((p) => p.role === 'anchored').length, veins: plan.veins.length };
}

export type { PropInstance };
