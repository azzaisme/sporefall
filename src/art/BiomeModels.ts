/**
 * Biome-signature landmark models (spec §5.1 table, §12.3 "Mycelium"/"Fungi"/"Crystals"):
 *  - `land.shelf.*`  Glass Reef — terraced cyan crystal shelves on a basalt foot,
 *  - `land.vent.*`   Cinder Bloom — rust-black chimney vents with a luminous ember throat,
 *  - `land.coral.*`  Cinder Bloom — branching coral fungi with glowing bulb tips,
 *  - `land.roots.*`  The Graft — dark plum root arches with luminous sap nodules,
 *  - `land.canopy.*` Violet Lung — tall magenta canopy mushrooms with hanging spore sacs,
 *  - `land.spires.*` Marrow Knot — curved bone-white tendril spires on an indigo knot,
 *  - `decor.rootlet.*` small root / tendril clumps in the biome's root palette.
 * Same conventions as `ProceduralModels`: model space, +Y up, origin at ground contact, bases sunk
 * below 0, material classes matte / waxy / glow, deterministic per key + palette, collision
 * shapes declared in model space.
 */
import { curvedSegments } from './Detail';
import type { PropPalette } from '../config/biomes';
import type { Rng } from '../math/seededRandom';
import { affine, GeoBuilder, mixColor, rgb, shade, type P3, type RGBA } from './GeoBuilder';
import { boulder, lathe, mushroomGeometry, parts, rngFor, slabLayer, type ModelDef, type ShapeDef } from './ProceduralModels';

/**
 * Tapered tube along a polyline (parallel-transported ring frames, smooth radial normals).
 * `radii`/`colors` per point; a final radius ≤ 0.001 closes to a point.
 */
export function tube(b: GeoBuilder, o0: { pts: readonly P3[]; radii: readonly number[]; colors: readonly RGBA[]; seg: number }): void {
  const o = { ...o0, seg: curvedSegments(o0.seg, Math.max(...o0.radii)) };
  const n = o.pts.length;
  if (n < 2) return;
  const tangent = (i: number): P3 => {
    const a = o.pts[Math.max(0, i - 1)] as P3, c = o.pts[Math.min(n - 1, i + 1)] as P3;
    const t: P3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const l = Math.hypot(t[0], t[1], t[2]) || 1;
    return [t[0] / l, t[1] / l, t[2] / l];
  };
  let t = tangent(0);
  const ref: P3 = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  // U ⟂ T; V = U × T keeps the lathe winding (outward faces).
  let u: P3 = norm(cross3(ref, t));
  const base = b.vertexCount;
  const idx0 = b.indexCount;
  for (let i = 0; i < n; i++) {
    t = tangent(i);
    // Parallel transport: remove the tangent component from the previous U.
    const k = u[0] * t[0] + u[1] * t[1] + u[2] * t[2];
    u = norm([u[0] - t[0] * k, u[1] - t[1] * k, u[2] - t[2] * k]);
    const v = cross3(u, t);
    const p = o.pts[i] as P3;
    const r = o.radii[i] as number;
    for (let s = 0; s < o.seg; s++) {
      const a = (s / o.seg) * Math.PI * 2;
      const c = Math.cos(a), sn = Math.sin(a);
      const nx = u[0] * c + v[0] * sn, ny = u[1] * c + v[1] * sn, nz = u[2] * c + v[2] * sn;
      b.vertex([p[0] + nx * r, p[1] + ny * r, p[2] + nz * r], [nx, ny, nz], o.colors[i] as RGBA);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let s = 0; s < o.seg; s++) {
      const s2 = (s + 1) % o.seg;
      const a = base + i * o.seg + s;
      const bq = base + i * o.seg + s2;
      const c = base + (i + 1) * o.seg + s;
      const d = base + (i + 1) * o.seg + s2;
      b.tri(a, d, bq);
      b.tri(a, c, d);
    }
  }
  // Chunk 17: radial normals ignored the taper / bends; recompute from the surface.
  b.smoothNormals(base, idx0);
}

function cross3(a: P3, b: P3): P3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(a: P3): P3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

/** Quadratic Bézier sampled into `n + 1` points. */
function bezier(a: P3, c: P3, b: P3, n: number): P3[] {
  const out: P3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = 1 - t;
    out.push([a[0] * s * s + c[0] * 2 * s * t + b[0] * t * t, a[1] * s * s + c[1] * 2 * s * t + b[1] * t * t, a[2] * s * s + c[2] * 2 * s * t + b[2] * t * t]);
  }
  return out;
}

/** Capsules approximating a polyline (every `step` points). */
function capsulesAlong(pts: readonly P3[], r: number, step: number, out: ShapeDef[]): void {
  for (let i = 0; i + step < pts.length; i += step) out.push({ type: 'capsule', a: pts[i] as P3, b: pts[Math.min(pts.length - 1, i + step)] as P3, r });
}

// ------------------------------------------------------------------ Glass Reef: crystal shelves

function shelfModel(key: string, variant: number, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const rockBase = rgb(pal.rock[0]);
  const rockTop = rgb(pal.rock[1]);
  const shell = rgb(pal.crystal[0]);
  const light = rgb(pal.crystal[1]);
  // Basalt foot the shelves grow from.
  boulder(p.matte, rng, { r: 1.25, flat: 0.75, base: rockBase, top: rockTop, jitter: 0.2 });
  boulder(p.matte, rng, { r: 0.7, flat: 0.8, base: rockBase, top: rockTop, at: [0.9, -0.05, -0.5], yaw: 1 });
  const tiers = variant === 0 ? 4 : 3;
  let y = 0.55;
  let maxR = 0;
  let top = 0;
  for (let i = 0; i < tiers; i++) {
    const g = new GeoBuilder();
    const r = (variant === 0 ? 1.55 : 1.9) * (1 - i * 0.16) * rng.range(0.9, 1.08);
    const thick = rng.range(0.2, 0.3);
    // Cool translucent-looking slab: darker body, bright rim facets, light top.
    slabLayer(g, rng, { at: [0, 0, 0], r, thick, sides: rng.int(6, 7), base: shade(shell, 0.62), top: mixColor(shell, light, 0.35), stretch: rng.range(1.05, 1.35) });
    const ang = (i / tiers) * Math.PI * 2 * 0.62 + rng.range(-0.3, 0.3);
    const off = 0.55 + i * 0.12;
    p.glow.append(g, affine(rng.range(0, Math.PI * 2), rng.range(-0.22, 0.22), rng.range(-0.22, 0.22), 1, [Math.cos(ang) * off, y, Math.sin(ang) * off]));
    maxR = Math.max(maxR, r * 1.3 + off);
    top = y + thick;
    y += rng.range(0.55, 0.75);
  }
  // A central spine of crystal tying the shelves together.
  lathe(p.glow, { profile: [[0.32, -0.1], [0.26, top * 0.5], [0.16, top + 0.4], [0.001, top + 0.9]], colors: [shade(shell, 0.7), shell, mixColor(shell, light, 0.5), light], seg: 6 });
  return {
    key,
    parts: p,
    shapes: [{ type: 'capsule', a: [0, 0.3, 0], b: [0, top, 0], r: Math.min(1.5, maxR * 0.6) }, { type: 'sphere', c: [0.9, 0.3, -0.5], r: 0.6 }],
    footprint: Math.max(1.6, maxR * 0.85),
    height: top + 0.9,
  };
}

// ------------------------------------------------------------------ Cinder Bloom: vents + coral fungi

function ventModel(key: string, variant: number, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const base = rgb(pal.rock[0]);
  const top = rgb(pal.rock[1]);
  const ember = rgb(pal.root[2]);
  const h = variant === 0 ? 2.1 : 1.5;
  const r0 = variant === 0 ? 1.5 : 1.9;
  const prof: [number, number][] = [[r0, -0.25], [r0 * 0.82, h * 0.25], [r0 * 0.55, h * 0.7], [r0 * 0.42, h * 0.95], [r0 * 0.5, h]];
  lathe(p.matte, { profile: prof, colors: [shade(base, 0.8), base, mixColor(base, top, 0.4), top, shade(top, 1.1)], seg: 12, rng, wobble: 0.12 });
  // Ember throat: glowing crater dish + inner core.
  const rim = r0 * 0.46;
  lathe(p.glow, { profile: [[rim, h - 0.02], [rim * 0.7, h - 0.22], [0.001, h - 0.35]], colors: [shade(ember, 0.7), ember, mixColor(ember, rgb('#fff0c0'), 0.5)], seg: 12, flipNormals: true });
  // Glowing fissures down the flanks.
  const cracks = rng.int(3, 5);
  for (let i = 0; i < cracks; i++) {
    const a = rng.range(0, Math.PI * 2);
    const pts: P3[] = [];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const y = h * (0.92 - t * 0.85);
      const rr = (r0 * (0.47 + t * 0.4)) * 1.02;
      const aa = a + Math.sin(t * 5 + i) * 0.12;
      pts.push([Math.cos(aa) * rr, y, Math.sin(aa) * rr]);
    }
    tube(p.glow, { pts, radii: pts.map((_, k) => 0.07 - k * 0.012), colors: pts.map((_, k) => shade(ember, 1 - k * 0.15)), seg: 4 });
  }
  // Cinder rubble at the foot.
  for (let i = 0; i < 3; i++) {
    const a = rng.range(0, Math.PI * 2);
    boulder(p.matte, rng, { r: rng.range(0.3, 0.5), flat: 0.6, base, top, at: [Math.cos(a) * r0 * 1.05, -0.05, Math.sin(a) * r0 * 1.05], yaw: a, coarse: true });
  }
  return { key, parts: p, shapes: [{ type: 'capsule', a: [0, 0.3, 0], b: [0, h * 0.75, 0], r: r0 * 0.7 }], footprint: r0 * 1.15, height: h };
}

function coralModel(key: string, variant: number, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const [capHex, lightHex, gillHex, stemHex] = pal.fungi[0] as readonly [string, string, string, string];
  const cap = rgb(capHex);
  const capLight = rgb(lightHex);
  const stem = mixColor(rgb(stemHex), cap, 0.55);
  const tipGlow = rgb(gillHex);
  const H = variant === 0 ? 3.4 : 2.6;
  const trunkTop: P3 = [rng.range(-0.2, 0.2), H * 0.42, rng.range(-0.2, 0.2)];
  tube(p.waxy, { pts: bezier([0, -0.2, 0], [0, H * 0.2, 0], trunkTop, 4), radii: [0.42, 0.34, 0.28, 0.26, 0.25], colors: [shade(stem, 0.7), stem, stem, mixColor(stem, cap, 0.4), cap], seg: 9 });
  const shapes: ShapeDef[] = [{ type: 'capsule', a: [0, 0.2, 0], b: trunkTop, r: 0.4 }];
  const branches = variant === 0 ? 5 : 4;
  let top = 0;
  for (let i = 0; i < branches; i++) {
    const a = (i / branches) * Math.PI * 2 + rng.range(-0.35, 0.35);
    const reach = rng.range(0.8, 1.4);
    const h = H * rng.range(0.75, 1.05);
    const end: P3 = [trunkTop[0] + Math.cos(a) * reach, h, trunkTop[2] + Math.sin(a) * reach];
    const ctrl: P3 = [trunkTop[0] + Math.cos(a) * reach * 0.9, trunkTop[1] + (h - trunkTop[1]) * 0.25, trunkTop[2] + Math.sin(a) * reach * 0.9];
    const pts = bezier(trunkTop, ctrl, end, 5);
    tube(p.waxy, { pts, radii: pts.map((_, k) => 0.22 - k * 0.025), colors: pts.map((_, k) => mixColor(cap, capLight, k / 5)), seg: 7 });
    // Glowing bulb tip.
    boulder(p.glow, rng, { r: 0.16, flat: 1.1, base: shade(tipGlow, 0.85), top: tipGlow, at: end, coarse: true });
    // Small side twig.
    const mid = pts[2] as P3;
    const twig = bezier(mid, [mid[0] + Math.cos(a + 1.2) * 0.35, mid[1] + 0.3, mid[2] + Math.sin(a + 1.2) * 0.35], [mid[0] + Math.cos(a + 1) * 0.5, mid[1] + 0.75, mid[2] + Math.sin(a + 1) * 0.5], 3);
    tube(p.waxy, { pts: twig, radii: [0.1, 0.08, 0.06, 0.04], colors: twig.map((_, k) => mixColor(cap, capLight, 0.4 + k * 0.15)), seg: 5 });
    boulder(p.glow, rng, { r: 0.08, flat: 1, base: tipGlow, top: tipGlow, at: twig[3] as P3, coarse: true });
    top = Math.max(top, h);
  }
  shapes.push({ type: 'capsule', a: [trunkTop[0], trunkTop[1] + 0.3, trunkTop[2]], b: [trunkTop[0], top - 0.3, trunkTop[2]], r: 0.95 });
  return { key, parts: p, shapes, footprint: 1.5, height: top + 0.2 };
}

// ------------------------------------------------------------------ The Graft: root arches

function rootArch(p: ReturnType<typeof parts>, rng: Rng, pal: PropPalette, o: { from: P3; to: P3; h: number; r: number }, shapes: ShapeDef[]): void {
  const base = rgb(pal.root[0]);
  const top = rgb(pal.root[1]);
  const sap = rgb(pal.root[2]);
  const mid: P3 = [(o.from[0] + o.to[0]) / 2 + rng.range(-0.3, 0.3), o.h * 2 - 0.2, (o.from[2] + o.to[2]) / 2 + rng.range(-0.3, 0.3)];
  const pts = bezier(o.from, mid, o.to, 9);
  // Thick where it enters the ground, thinner over the crest, with knotty bulges.
  const radii = pts.map((_, k) => {
    const t = k / (pts.length - 1);
    return o.r * (0.62 + 0.38 * Math.abs(2 * t - 1) ** 1.5) * (1 + 0.12 * Math.sin(k * 2.3));
  });
  tube(p.matte, { pts, radii, colors: pts.map((pt) => mixColor(base, top, Math.min(1, Math.max(0, pt[1] / (o.h + 0.01))) * 0.8)), seg: 8 });
  // Luminous sap nodules along the crest.
  for (let k = 3; k < pts.length - 2; k += 2) {
    const q = pts[k] as P3;
    boulder(p.glow, rng, { r: o.r * 0.36, flat: 0.9, base: shade(sap, 0.75), top: sap, at: [q[0], q[1] + radii[k]! * 0.7, q[2]], coarse: true });
  }
  capsulesAlong(pts, o.r * 0.8, 3, shapes);
}

function rootsModel(key: string, variant: number, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const shapes: ShapeDef[] = [];
  const n = variant === 0 ? 4 : 3;
  let maxH = 0;
  let ext = 0;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const len = rng.range(2.2, 3.4) * (variant === 1 ? 1.2 : 1);
    const h = rng.range(1.2, 2.3) * (i === 0 ? 1.25 : 1);
    const ox = rng.range(-0.4, 0.4), oz = rng.range(-0.4, 0.4);
    const from: P3 = [ox - Math.cos(a) * len * 0.5, -0.35, oz - Math.sin(a) * len * 0.5];
    const to: P3 = [ox + Math.cos(a) * len * 0.5, -0.35, oz + Math.sin(a) * len * 0.5];
    rootArch(p, rng, pal, { from, to, h, r: rng.range(0.26, 0.38) }, shapes);
    maxH = Math.max(maxH, h);
    ext = Math.max(ext, len * 0.5 + Math.hypot(ox, oz));
  }
  // A swollen knot where the roots cross.
  boulder(p.matte, rng, { r: 0.75, flat: 0.8, base: rgb(pal.root[0]), top: rgb(pal.root[1]), jitter: 0.3 });
  shapes.push({ type: 'sphere', c: [0, 0.35, 0], r: 0.7 });
  return { key, parts: p, shapes, footprint: ext + 0.3, height: maxH + 0.4 };
}

// ------------------------------------------------------------------ Violet Lung: canopies

function canopyModel(key: string, variant: number, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const colors = pal.fungi[0] as readonly [string, string, string, string];
  const h = variant === 0 ? 5.2 : 4.4;
  const capR = variant === 0 ? 2.7 : 2.3;
  mushroomGeometry(p, rng, { family: 1, h, capR, colors, seg: 18, bend: 0.55 });
  // Companion canopy and a ring of young stems.
  const k = 0.55;
  mushroomGeometry(p, rng, { family: 1, h: h * k, capR: capR * 0.6, colors: pal.fungi[1] ?? colors, at: [1.7, 0, 0.8], seg: 12, bend: 0.25 });
  mushroomGeometry(p, rng, { family: 0, h: 1.1, capR: 0.5, colors, at: [-1.2, 0, 1.0], seg: 8, bend: 0.1 });
  // Hanging spore sacs under the main canopy.
  const sac = rgb(colors[2]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const rr = capR * rng.range(0.45, 0.8);
    const y = h - rng.range(0.25, 0.7);
    tube(p.waxy, { pts: [[Math.cos(a) * rr, h + 0.05, Math.sin(a) * rr], [Math.cos(a) * rr, y + 0.15, Math.sin(a) * rr]], radii: [0.03, 0.025], colors: [rgb(colors[3]), rgb(colors[3])], seg: 4 });
    boulder(p.glow, rng, { r: rng.range(0.13, 0.2), flat: 1.3, base: shade(sac, 0.8), top: sac, at: [Math.cos(a) * rr, y, Math.sin(a) * rr], coarse: true });
  }
  const stemR = capR * 0.16;
  return {
    key,
    parts: p,
    shapes: [
      { type: 'capsule', a: [0, 0.2, 0], b: [0, h, 0], r: Math.max(0.35, stemR * 1.2) },
      { type: 'capsule', a: [-capR * 0.55, h + capR * 0.12, 0], b: [capR * 0.55, h + capR * 0.12, 0], r: capR * 0.45 },
      { type: 'capsule', a: [1.7, 0.2, 0.8], b: [1.7, h * k, 0.8], r: 0.3 },
    ],
    footprint: 1.9,
    height: h + capR * 0.35,
  };
}

// ------------------------------------------------------------------ Marrow Knot: bone spires

function spiresModel(key: string, variant: number, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const bone = rgb(pal.root[0]);
  const boneLight = rgb(pal.root[1]);
  const vein = rgb(pal.root[2]);
  const knotBase = rgb(pal.rock[0]);
  const knotTop = rgb(pal.rock[1]);
  boulder(p.matte, rng, { r: 1.0, flat: 0.6, base: knotBase, top: knotTop, jitter: 0.25 });
  const shapes: ShapeDef[] = [{ type: 'sphere', c: [0, 0.25, 0], r: 0.95 }];
  const n = variant === 0 ? 4 : 5;
  let top = 0;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const h = rng.range(2.4, 4.3) * (i === 0 ? 1.15 : 1);
    const lean = rng.range(0.6, 1.4);
    const root: P3 = [Math.cos(a) * 0.55, 0.1, Math.sin(a) * 0.55];
    const ctrl: P3 = [Math.cos(a) * (0.6 + lean * 0.9), h * 0.55, Math.sin(a) * (0.6 + lean * 0.9)];
    // Tip curls back inward like a rib / tusk.
    const tip: P3 = [Math.cos(a) * (0.3 + lean * 0.5), h, Math.sin(a) * (0.3 + lean * 0.5)];
    const pts = bezier(root, ctrl, tip, 8);
    tube(p.matte, { pts, radii: pts.map((_, k) => 0.3 * (1 - k / 8) ** 0.8 + 0.012), colors: pts.map((_, k) => mixColor(bone, boneLight, k / 8)), seg: 7 });
    // Faint indigo vein glow at the joint rings.
    for (const k of [2, 5]) {
      const q = pts[k] as P3;
      tube(p.glow, { pts: [[q[0], q[1] - 0.04, q[2]], [q[0], q[1] + 0.04, q[2]]], radii: [0.3 * (1 - k / 8) ** 0.8 + 0.03, 0.3 * (1 - k / 8) ** 0.8 + 0.03], colors: [vein, vein], seg: 7 });
    }
    capsulesAlong(pts, 0.24, 4, shapes);
    top = Math.max(top, h);
  }
  return { key, parts: p, shapes, footprint: 1.9, height: top };
}

// ------------------------------------------------------------------ decor: rootlets

function rootletModel(key: string, variant: number, pal: PropPalette): ModelDef {
  const rng = rngFor(key, pal);
  const p = parts();
  const base = rgb(pal.root[0]);
  const top = rgb(pal.root[1]);
  const glow = rgb(pal.root[2]);
  const n = rng.int(2, 4);
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, Math.PI * 2);
    if (variant === 0) {
      // Low looping root breaking the surface.
      const len = rng.range(0.5, 0.9);
      const from: P3 = [Math.cos(a) * len * -0.5, -0.12, Math.sin(a) * len * -0.5];
      const to: P3 = [Math.cos(a) * len * 0.5, -0.12, Math.sin(a) * len * 0.5];
      const pts = bezier(from, [0, rng.range(0.25, 0.45), 0], to, 5);
      tube(p.matte, { pts, radii: pts.map((_, k) => 0.07 - Math.abs(k - 2.5) * 0.008), colors: pts.map((_, k) => mixColor(base, top, k === 2 || k === 3 ? 0.8 : 0.3)), seg: 5 });
    } else {
      // Small curled tendril spike with a glowing tip.
      const h = rng.range(0.4, 0.8);
      const at: P3 = [Math.cos(a) * rng.range(0, 0.2), -0.05, Math.sin(a) * rng.range(0, 0.2)];
      const pts = bezier(at, [at[0] + Math.cos(a) * 0.25, h * 0.6, at[2] + Math.sin(a) * 0.25], [at[0] + Math.cos(a) * 0.1, h, at[2] + Math.sin(a) * 0.1], 4);
      tube(p.matte, { pts, radii: [0.06, 0.05, 0.035, 0.02, 0.006], colors: pts.map((_, k) => mixColor(base, top, k / 4)), seg: 5 });
      boulder(p.glow, rng, { r: 0.035, flat: 1, base: glow, top: glow, at: pts[4] as P3, coarse: true });
    }
  }
  return { key, parts: p, shapes: [], footprint: 0.4, height: 0.5 };
}

export const BIOME_MODEL_KEYS = {
  shelf: (v: number) => `land.shelf.${v}`,
  vent: (v: number) => `land.vent.${v}`,
  coral: (v: number) => `land.coral.${v}`,
  roots: (v: number) => `land.roots.${v}`,
  canopy: (v: number) => `land.canopy.${v}`,
  spires: (v: number) => `land.spires.${v}`,
  rootlet: (v: number) => `decor.rootlet.${v}`,
} as const;

export function allBiomeModelKeys(): string[] {
  const keys: string[] = [];
  for (const k of ['shelf', 'vent', 'coral', 'roots', 'canopy', 'spires'] as const) for (let v = 0; v < 2; v++) keys.push(BIOME_MODEL_KEYS[k](v));
  for (let v = 0; v < 2; v++) keys.push(BIOME_MODEL_KEYS.rootlet(v));
  return keys;
}

/** Build a biome-signature model, or null if the key is not one of them. */
export function buildBiomeModel(key: string, pal: PropPalette): ModelDef | null {
  const [family, kind, vs] = key.split('.');
  const v = Number(vs ?? 0);
  if (family === 'decor' && kind === 'rootlet') return rootletModel(key, v, pal);
  if (family !== 'land') return null;
  switch (kind) {
    case 'shelf': return shelfModel(key, v, pal);
    case 'vent': return ventModel(key, v, pal);
    case 'coral': return coralModel(key, v, pal);
    case 'roots': return rootsModel(key, v, pal);
    case 'canopy': return canopyModel(key, v, pal);
    case 'spires': return spiresModel(key, v, pal);
    default: return null;
  }
}
