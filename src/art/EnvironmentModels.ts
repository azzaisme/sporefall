/**
 * Environmental combat models (spec §7.3, §12.3 "Mycelium" row):
 *  - spore pod: a clear bulging ORANGE sac on a short stalk, dark ribs, glowing pores, a root collar
 *    (read at a glance as "shoot me, I explode");
 *  - vein network of a world: tapered mycelium tubes following the terrain between the destructible
 *    vein nodes (great-circle paths with an organic wiggle), branching roots radiating from each node,
 *    and the node itself — a gnarled knot with luminous pores (the clear destructible target).
 * Pure geometry (MeshData via GeoBuilder). Vein vertex alpha = position along the vein (0..1) for the
 * pulse shader; one builder per node (its knot, roots and half of each connection), so a severed node
 * can go dark on its own.
 */
import { mulberry32 } from '../math/seededRandom';
import { offsetDirection, tangentBasis } from '../math/sphere';
import { normalize, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { MeshData } from '../world/PlanetGeometry';
import type { TerrainSampler } from '../world/TerrainSampler';
import { ellipsoid, limb, orb } from './EnemyModels';
import { GeoBuilder, mixColor, rgb, type P3, type RGBA } from './GeoBuilder';

const POD_ORANGE = rgb('#e8741f', 0.3);
const POD_HOT = rgb('#ffc36a', 1);
const POD_RIB = rgb('#3a1f16', 0.05);
const POD_STALK = rgb('#3a2c30');
const POD_COLLAR = rgb('#5b4b5e');

/** Spore pod mesh (model space: +Y up, base at the origin; ≈ 0.55 m tall bulb centre). */
export function buildPodMesh(): { mesh: MeshData; triangles: number } {
  const b = new GeoBuilder();
  // root collar
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    limb(b, [Math.sin(a) * 0.08, 0.12, Math.cos(a) * 0.08], [Math.sin(a) * 0.38, -0.02, Math.cos(a) * 0.38], 0.05, 0.02, 4, POD_COLLAR, POD_STALK);
  }
  limb(b, [0, -0.02, 0], [0, 0.26, 0], 0.11, 0.09, 6, POD_STALK, POD_COLLAR);
  // bulging sac with rib bands and glowing gaps
  ellipsoid(b, {
    c: [0, 0.58, 0], r: [0.4, 0.46, 0.4], seg: 14, rings: 9,
    color: (n, lat, si) => {
      if (si % 4 === 0 && lat > 0.12 && lat < 0.9) return POD_RIB;
      return mixColor(POD_ORANGE, POD_HOT, Math.max(0, n[1]) * 0.5);
    },
  });
  // crown pores (bright) and small side blisters
  orb(b, [0, 1.03, 0], 0.07, POD_HOT, 6, 4);
  const rnd = mulberry32(17);
  for (let i = 0; i < 6; i++) {
    const a = rnd() * Math.PI * 2, y = 0.4 + rnd() * 0.35;
    const r = 0.4 * Math.sqrt(Math.max(0, 1 - ((y - 0.58) / 0.46) ** 2));
    orb(b, [Math.sin(a) * r, y, Math.cos(a) * r], 0.045 + rnd() * 0.03, POD_HOT, 5, 3);
  }
  return { mesh: b.build(), triangles: b.triangleCount };
}

const VEIN_BARK = (t: number): RGBA => rgb('#a8473a', t);
const VEIN_PALE = (t: number): RGBA => rgb('#c89a88', t);
const KNOT = rgb('#2d2330', 0);
const KNOT_RIM = rgb('#5c4560', 0);
const PORE = rgb('#ff7a4a', 0);

export interface VeinNodeInput {
  readonly id: string;
  /** Unit direction (planet-local) of the node. */
  readonly dir: V3;
}

export interface VeinNodeGeometry {
  readonly id: string;
  readonly mesh: MeshData;
  readonly triangles: number;
}

/** Point on the surface (planet-local) along a direction, lifted slightly. */
function surf(sampler: TerrainSampler, dir: ReadonlyV3, lift: number): P3 {
  const d = normalize(v3(), dir);
  const r = sampler.surfaceRadius(d) + lift;
  return [d.x * r, d.y * r, d.z * r];
}

/** Great-circle path a → b with a lateral organic wiggle; returns unit directions. */
function veinPath(a: ReadonlyV3, b: ReadonlyV3, radius: number, seed: number): V3[] {
  const ang = Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z)));
  const len = ang * radius;
  const n = Math.max(4, Math.ceil(len / 0.6));
  const out: V3[] = [];
  const rnd = mulberry32(seed);
  const f1 = 1 + rnd() * 2, f2 = 3 + rnd() * 3, p1 = rnd() * 6, p2 = rnd() * 6;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const s = Math.sin(ang) || 1;
    const ka = ang < 1e-5 ? 1 - t : Math.sin((1 - t) * ang) / s, kb = ang < 1e-5 ? t : Math.sin(t * ang) / s;
    const d = normalize(v3(), v3(a.x * ka + b.x * kb, a.y * ka + b.y * kb, a.z * ka + b.z * kb));
    // Lateral offset: tangent ⟂ the path, fading at the ends.
    const fwd = v3(b.x - a.x, b.y - a.y, b.z - a.z);
    const side = normalize(v3(), v3(d.y * fwd.z - d.z * fwd.y, d.z * fwd.x - d.x * fwd.z, d.x * fwd.y - d.y * fwd.x));
    const w = Math.sin(t * Math.PI) * (Math.sin(t * Math.PI * f1 + p1) * 1.4 + Math.sin(t * Math.PI * f2 + p2) * 0.5);
    out.push(Number.isFinite(side.x) ? offsetDirection(d, side, w, radius, v3()) : d);
  }
  return out;
}

/**
 * Per-node vein geometry for a world: node knot + 4 branching roots + half of each connection
 * (nodes are linked as a chain by nearest neighbour). Positions are planet-local (metres).
 */
export function buildVeinNetwork(sampler: TerrainSampler, radius: number, nodes: readonly VeinNodeInput[], seed: number): VeinNodeGeometry[] {
  const builders = nodes.map(() => new GeoBuilder());
  const rnd = mulberry32(seed);
  // Chain by nearest neighbour from node 0.
  const order: number[] = [];
  const left = new Set(nodes.map((_, i) => i));
  let cur = 0;
  while (left.size > 0 && nodes.length > 0) {
    left.delete(cur);
    order.push(cur);
    let best = -1, bd = Infinity;
    for (const j of left) {
      const d = 1 - (nodes[cur]!.dir.x * nodes[j]!.dir.x + nodes[cur]!.dir.y * nodes[j]!.dir.y + nodes[cur]!.dir.z * nodes[j]!.dir.z);
      if (d < bd) { bd = d; best = j; }
    }
    if (best < 0) break;
    cur = best;
  }
  const tube = (bld: GeoBuilder, path: V3[], r0: number, r1: number, t0: number, t1: number, from = 0, to = path.length - 1): void => {
    for (let i = from; i < to; i++) {
      const u0 = i / (path.length - 1), u1 = (i + 1) / (path.length - 1);
      const ta = t0 + (t1 - t0) * u0, tb = t0 + (t1 - t0) * u1;
      const ra = r0 + (r1 - r0) * u0, rb = r0 + (r1 - r0) * u1;
      const pa = surf(sampler, path[i]!, ra * 0.6), pb = surf(sampler, path[i + 1]!, rb * 0.6);
      const ca = i % 9 === 4 ? VEIN_PALE(ta) : VEIN_BARK(ta), cb = (i + 1) % 9 === 4 ? VEIN_PALE(tb) : VEIN_BARK(tb);
      limb(bld, pa, pb, ra, rb, 5, ca, cb, false);
    }
  };
  // Connections: the first half belongs to node a, the second to node b.
  for (let k = 0; k + 1 < order.length; k++) {
    const ia = order[k]!, ib = order[k + 1]!;
    const path = veinPath(nodes[ia]!.dir, nodes[ib]!.dir, radius, seed + k * 31);
    const mid = Math.floor(path.length / 2);
    const swell = (t: number) => 0.085 - 0.03 * Math.sin(t * Math.PI);
    tube(builders[ia]!, path, swell(0), swell(0.5), 0, 0.5, 0, mid);
    tube(builders[ib]!, path, swell(0.5), swell(1), 0.5, 1, mid, path.length - 1);
  }
  // Roots + knot per node.
  nodes.forEach((n, i) => {
    const bld = builders[i]!;
    const t1 = v3(), t2 = v3();
    tangentBasis(n.dir, t1, t2);
    const roots = 4 + Math.floor(rnd() * 2);
    for (let r = 0; r < roots; r++) {
      const a = (r / roots) * Math.PI * 2 + rnd() * 0.6;
      const tan = v3(t1.x * Math.cos(a) + t2.x * Math.sin(a), t1.y * Math.cos(a) + t2.y * Math.sin(a), t1.z * Math.cos(a) + t2.z * Math.sin(a));
      const len = 3 + rnd() * 3.5;
      const end = offsetDirection(n.dir, tan, len, radius, v3());
      const path = veinPath(n.dir, end, radius, seed + i * 97 + r);
      tube(bld, path, 0.065, 0.012, 0, 0.8);
      // one side branch
      const at = path[Math.floor(path.length * 0.45)]!;
      const bt = v3(t1.x * Math.cos(a + 0.9) + t2.x * Math.sin(a + 0.9), t1.y * Math.cos(a + 0.9) + t2.y * Math.sin(a + 0.9), t1.z * Math.cos(a + 0.9) + t2.z * Math.sin(a + 0.9));
      const bend = offsetDirection(at, bt, 1.5 + rnd() * 1.5, radius, v3());
      tube(bld, veinPath(at, bend, radius, seed + i * 131 + r), 0.035, 0.008, 0.35, 0.9);
    }
    // Knot: gnarled flattened bulb with glowing pores (the destructible node).
    const base = surf(sampler, n.dir, 0);
    const up: P3 = [n.dir.x, n.dir.y, n.dir.z];
    const c: P3 = [base[0] + up[0] * 0.42, base[1] + up[1] * 0.42, base[2] + up[2] * 0.42];
    const kb = new GeoBuilder();
    ellipsoid(kb, { c: [0, 0, 0], r: [0.46, 0.38, 0.46], seg: 12, rings: 7, flat: true, jitter: 0.12, seed: i * 7 + 3, color: (nn) => mixColor(KNOT, KNOT_RIM, Math.max(0, 1 - nn[1]) * 0.5) });
    for (let p = 0; p < 7; p++) {
      const a = (p / 7) * Math.PI * 2;
      const y = -0.05 + (p % 3) * 0.12;
      orb(kb, [Math.sin(a) * 0.43, y, Math.cos(a) * 0.43], 0.045 + (p % 2) * 0.02, PORE, 5, 3);
    }
    orb(kb, [0, 0.37, 0], 0.08, PORE, 6, 4);
    // Orient the knot to the radial up and place it.
    const yaw = rnd() * Math.PI * 2;
    const r1 = [t1.x * Math.cos(yaw) + t2.x * Math.sin(yaw), t1.y * Math.cos(yaw) + t2.y * Math.sin(yaw), t1.z * Math.cos(yaw) + t2.z * Math.sin(yaw)];
    const r2 = [up[1] * r1[2]! - up[2] * r1[1]!, up[2] * r1[0]! - up[0] * r1[2]!, up[0] * r1[1]! - up[1] * r1[0]!];
    bld.append(kb, [r1[0]!, up[0], r2[0]!, c[0], r1[1]!, up[1], r2[1]!, c[1], r1[2]!, up[2], r2[2]!, c[2]]);
  });
  return nodes.map((n, i) => ({ id: n.id, mesh: builders[i]!.build(), triangles: builders[i]!.triangleCount }));
}
