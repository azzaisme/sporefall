/**
 * DressingModels (chunk 16c) — the visual-only set-dressing family that packs the worlds toward
 * the owner's target image: towering mushroom groves (6–10 m), decorative crystal outcrops and
 * chunky rock piles with glowing fungal veins. None of them has collision; `SetDressing` places
 * them where they cannot be walked into (inside / behind existing solid landmark clusters) or, on
 * the start world only, as a few framing pieces kept off every route and the first-minute targets.
 *
 * Readability rule: decorative crystals are VIOLET-BLUE amethyst (chunk 18; 16c: frost-blue) shards on top of rock, taller
 * and thinner than any deposit, with a dimmer emission and no sparkles. Mining deposits stay the
 * only saturated cyan crystals in the world (their colour, sparkles and prompt are unchanged).
 *
 * Pure, deterministic geometry from the biome palette (own RNG namespace: `dress|…`, so no
 * existing model's geometry changes). Two LODs: `near` for the active world, `far` (fewer
 * segments, no small fry) for the CPU-merged distant world views.
 */
import { detailLevel } from './Detail';
import type { PropPalette } from '../config/biomes';
import { hashString, Rng } from '../math/seededRandom';
import { GeoBuilder, mixColor, rgb, shade, type P3, type RGBA } from './GeoBuilder';
import { boulder, crystalPrism, fungalPod, fungalVeins, mushroomGeometry, parts, withA, withContactAO, type MaterialClass, type Parts } from './ProceduralModels';

export type DressingLod = 'near' | 'far';

export interface DressingModel {
  readonly key: string;
  readonly parts: Partial<Record<MaterialClass, GeoBuilder>>;
  /** Ground footprint radius at scale 1 (m). */
  readonly footprint: number;
  /** Approximate height at scale 1 (m). */
  readonly height: number;
}

export const DRESSING_KEYS = {
  grove: (v: number) => `dress.grove.${v}`,
  outcrop: (v: number) => `dress.outcrop.${v}`,
  rocks: (v: number) => `dress.rocks.${v}`,
  // Chunk 18 vista set (low, walk-over pieces; never taller than the non-solid small fungi).
  rubble: (v: number) => `dress.rubble.${v}`,
  shards: (v: number) => `dress.shards.${v}`,
  buttons: (v: number) => `dress.buttons.${v}`,
  pod: (v: number) => `dress.pod.${v}`,
} as const;

export const GROVE_VARIANTS = 3;
export const OUTCROP_VARIANTS = 2;
export const ROCK_VARIANTS = 3;
export const RUBBLE_VARIANTS = 3;
export const SHARD_VARIANTS = 2;
export const BUTTON_VARIANTS = 2;
export const POD_VARIANTS = 1;
/**
 * Height limit (m, at scale 1) of the chunk 18 vista pieces: rubble, small amethyst clusters and
 * glowing button mushrooms are walk-over decor like the existing non-solid small fungi (0.8 m),
 * so they need no collision and the collision worlds stay identical.
 */
export const VISTA_MAX_HEIGHT = 0.8;

/**
 * Decorative crystal colours (chunk 18: violet-blue amethyst instead of 16c's frost-blue): violet
 * shell, pale lilac light, orchid core. Never deposit cyan — the minable crystals stay the only
 * cyan / teal-green glow in the world.
 */
export const DECOR_CRYSTAL = { shell: '#6f4cf2', light: '#f0e6ff', core: '#b896ff' } as const;

function dressRng(key: string, pal: PropPalette): Rng {
  return new Rng(hashString(`dress|${key}|${pal.rngKey ?? pal.rock.join()}`));
}

function finish(key: string, p: Parts, footprint: number, height: number): DressingModel {
  const out: Partial<Record<MaterialClass, GeoBuilder>> = {};
  for (const cls of ['matte', 'waxy', 'glow'] as MaterialClass[]) if (p[cls].triangleCount > 0) out[cls] = p[cls];
  return withContactAO({ key, parts: out, footprint, height });
}

/** A towering grove: one giant (6–9.5 m) with one or two companions and a rock collar with veins. */
function groveModel(key: string, v: number, pal: PropPalette, lod: DressingLod): DressingModel {
  const rng = dressRng(key, pal);
  const p = parts();
  const far = lod === 'far';
  const family = v === 1 ? 1 : 0;
  // Magenta families only (the hot-orange third family stays on the small fungi).
  const colors = pal.fungi[(v === 2 ? 1 : 0) % pal.fungi.length]!;
  const other = pal.fungi[(v === 2 ? 0 : 1) % pal.fungi.length]!;
  const h = [7.2, 8.6, 6.0][v] ?? 7;
  const capR = [2.7, 3.2, 2.3][v] ?? 2.6;
  mushroomGeometry(p, rng, { family, h, capR, colors, seg: far ? 9 : 16, bend: 0.55 });
  const comps: [number, number, number][] = v === 1 ? [[1.6, 0.58, -0.7], [-1.3, 0.36, 1.0]] : [[-1.5, 0.52, 0.5]];
  for (const [dx, k, dz] of comps) mushroomGeometry(p, rng, { family: v === 2 ? 2 : family, h: h * k, capR: capR * k * 0.95, colors: other, at: [dx, 0, dz], seg: far ? 7 : 12, bend: 0.3 });
  if (!far) {
    // Small fry and a mossy rock collar the stalks rise from (veins crawl over it).
    for (let i = 0; i < 3; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(1.0, 1.9);
      mushroomGeometry(p, rng, { family: 2, h: rng.range(0.6, 1.1), capR: rng.range(0.3, 0.45), colors: pal.fungi[2 % pal.fungi.length]!, at: [Math.cos(a) * d, 0, Math.sin(a) * d], seg: 7, bend: 0.08 });
    }
  }
  const base = rgb(pal.rock[0]);
  const top = rgb(pal.rock[1]);
  const accent = rgb(pal.root[2], 1);
  for (let i = 0; i < (far ? 1 : 3); i++) {
    const a = (i / 3) * Math.PI * 2 + rng.range(0, 1);
    const r = rng.range(0.55, 0.85);
    const at: P3 = [Math.cos(a) * 0.7, -0.15, Math.sin(a) * 0.7];
    boulder(p.matte, rng, { r, flat: 0.6, base, top, at, yaw: rng.range(0, 6.28), coarse: far });
    if (!far && i === 0) fungalVeins(p.matte, rng, { c: [at[0], at[1] + r * 0.2, at[2]], r: r * 0.95, ry: r * 0.6, count: 2, accent });
  }
  return finish(key, p, 1.6, h + capR * 0.6);
}

/** Decorative crystal outcrop: a rock plinth with tall, thin frost-blue shards erupting from it. */
function outcropModel(key: string, v: number, pal: PropPalette, lod: DressingLod): DressingModel {
  const rng = dressRng(key, pal);
  const p = parts();
  const far = lod === 'far';
  const base = rgb(pal.rock[0]);
  const top = rgb(pal.rock[1]);
  const shell = rgb(DECOR_CRYSTAL.shell, 0.62);
  const light = rgb(DECOR_CRYSTAL.light, 0.75);
  const core = rgb(DECOR_CRYSTAL.core, 0.7);
  // Rock plinth: two to three boulders.
  const plinth = far ? 1 : 3;
  for (let i = 0; i < plinth; i++) {
    const a = (i / plinth) * Math.PI * 2 + rng.range(0, 1);
    const d = i === 0 ? 0 : rng.range(0.6, 0.9);
    boulder(p.matte, rng, { r: i === 0 ? 1.05 : rng.range(0.55, 0.75), flat: 0.55, base, top, at: [Math.cos(a) * d, -0.2, Math.sin(a) * d], yaw: rng.range(0, 6.28), coarse: far });
  }
  // A fan (v0) or a crown (v1) of tall shards, rooted on the plinth top.
  const n = far ? 4 : v === 0 ? 8 : 9;
  for (let i = 0; i < n; i++) {
    const a = v === 0 ? -0.9 + (i / Math.max(1, n - 1)) * 1.8 + rng.range(-0.12, 0.12) : (i / n) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const d = v === 0 ? rng.range(0.1, 0.45) : rng.range(0.15, 0.55);
    const hero = i === Math.floor(n / 2);
    const lean = v === 0 ? 0.35 : 0.28;
    const bx = v === 0 ? Math.sin(a) * d : Math.cos(a) * d;
    const bz = v === 0 ? rng.range(-0.15, 0.15) : Math.sin(a) * d;
    const dir: P3 = v === 0 ? [Math.sin(a) * lean, 1, rng.range(-0.12, 0.12)] : [Math.cos(a) * lean, 1, Math.sin(a) * lean];
    crystalPrism(p.glow, rng, { base: [bx, 0.45, bz], dir, r: hero ? 0.26 : rng.range(0.11, 0.2), h: hero ? 3.1 : rng.range(1.2, 2.5), sides: far ? 4 : 5, shell, light, core });
  }
  return finish(key, p, 1.4, 3.6);
}

/** Chunky rock pile with crawling glowing veins (and sometimes a glowing fungal pod). */
function rocksModel(key: string, v: number, pal: PropPalette, lod: DressingLod): DressingModel {
  const rng = dressRng(key, pal);
  const p = parts();
  const far = lod === 'far';
  const base = rgb(pal.rock[0]);
  const top = rgb(pal.rock[1]);
  const band = mixColor(base, top, 0.4);
  const accent = rgb(pal.root[2], 1);
  const n = [4, 3, 5][v] ?? 4;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng.range(0, 0.9);
    const d = i === 0 ? 0 : rng.range(0.8, 1.3);
    const r = i === 0 ? rng.range(1.1, 1.45) : rng.range(0.5, 0.95);
    const flat = rng.range(0.6, 0.85);
    const at: P3 = [Math.cos(a) * d, -0.18, Math.sin(a) * d];
    boulder(p.matte, rng, { r, flat, base, top, band, at, yaw: rng.range(0, 6.28), jitter: 0.22, coarse: far });
    if (!far && (i === 0 || i === 2)) fungalVeins(p.matte, rng, { c: [at[0], at[1] + r * flat * 0.3, at[2]], r: r * 0.98, ry: r * flat, count: i === 0 ? 3 : 2, accent });
  }
  if (!far && v === 1) fungalPod(p.matte, { at: [0.2, 1.15, 0.3], r: 0.32, accent, core: rgb('#ffb070') });
  return finish(key, p, 1.8, 1.8);
}

/**
 * Chunk 18: dark, chunky, low rubble (foreground corners and horizon rim). Darker than the
 * landmark rock (the reference frames its view with near-black boulders), ≤ 0.45 m high.
 */
function rubbleModel(key: string, v: number, pal: PropPalette, lod: DressingLod): DressingModel {
  const rng = dressRng(key, pal);
  const p = parts();
  const far = lod === 'far';
  const base = shade(rgb(pal.rock[0]), 0.62);
  const top = shade(rgb(pal.rock[1]), 0.72);
  const accent = rgb(pal.root[2], 1);
  const n = far ? 2 : [5, 4, 6][v] ?? 5;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng.range(0, 0.8);
    const d = i === 0 ? 0 : rng.range(0.35, 0.75);
    const r = i === 0 ? rng.range(0.34, 0.42) : rng.range(0.14, 0.28);
    const flat = rng.range(0.55, 0.75);
    const at: P3 = [Math.cos(a) * d, -0.08, Math.sin(a) * d];
    boulder(p.matte, rng, { r, flat, base, top, at, yaw: rng.range(0, 6.28), jitter: 0.26, coarse: far || i > 1 });
    if (!far && i === 0 && v !== 1) fungalVeins(p.matte, rng, { c: [at[0], at[1] + r * flat * 0.3, at[2]], r: r * 0.98, ry: r * flat, count: 1, accent, thick: 0.6 });
  }
  return finish(key, p, 0.95, 0.45);
}

/** Chunk 18: a small amethyst cluster (decor violet, never deposit cyan) on a dark stone. */
function shardsModel(key: string, v: number, pal: PropPalette, lod: DressingLod): DressingModel {
  const rng = dressRng(key, pal);
  const p = parts();
  const far = lod === 'far';
  const shell = rgb(DECOR_CRYSTAL.shell, 0.62);
  const light = rgb(DECOR_CRYSTAL.light, 0.75);
  const core = rgb(DECOR_CRYSTAL.core, 0.7);
  boulder(p.matte, rng, { r: 0.3, flat: 0.5, base: shade(rgb(pal.rock[0]), 0.6), top: shade(rgb(pal.rock[1]), 0.7), at: [0, -0.1, 0], yaw: rng.range(0, 6.28), coarse: true });
  const n = far ? 3 : v === 0 ? 6 : 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const d = i === 0 ? 0 : rng.range(0.08, 0.32);
    const l = rng.range(0.2, 0.55);
    crystalPrism(p.glow, rng, { base: [Math.cos(a) * d, 0.05, Math.sin(a) * d], dir: [Math.cos(a) * l, 1, Math.sin(a) * l], r: i === 0 ? 0.09 : rng.range(0.04, 0.07), h: i === 0 ? 0.62 : rng.range(0.22, 0.5), sides: far ? 4 : 5, shell, light, core });
  }
  return finish(key, p, 0.5, 0.72);
}

/** Chunk 18: a cluster of small glowing button mushrooms (biome fungus colours), ≤ 0.7 m. */
function buttonsModel(key: string, v: number, pal: PropPalette, lod: DressingLod): DressingModel {
  const rng = dressRng(key, pal);
  const p = parts();
  const far = lod === 'far';
  const colors = pal.fungi[(v + 1) % pal.fungi.length]!;
  const n = far ? 2 : v === 0 ? 3 : 4;
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, Math.PI * 2);
    const d = i === 0 ? 0 : rng.range(0.14, 0.4);
    const k = i === 0 ? 1 : rng.range(0.4, 0.8);
    mushroomGeometry(p, rng, { family: i % 2 === 0 ? 0 : 2, h: 0.46 * k, capR: 0.2 * k, colors, at: [Math.cos(a) * d, 0, Math.sin(a) * d], seg: 6, bend: 0.06 });
  }
  return finish(key, p, 0.5, 0.62);
}

/**
 * Chunk 18 mid-ground feature: a glowing heart-like pod growth wrapped in veins, rooted INSIDE an
 * existing solid cluster (anchored: no collision of its own).
 */
function podModel(key: string, _v: number, pal: PropPalette, lod: DressingLod): DressingModel {
  const rng = dressRng(key, pal);
  const p = parts();
  const far = lod === 'far';
  const accent = rgb(pal.root[2], 1);
  const base = rgb(pal.rock[0]);
  const top = rgb(pal.rock[1]);
  boulder(p.matte, rng, { r: 0.75, flat: 0.75, base, top, at: [0, -0.12, 0], yaw: rng.range(0, 6.28), coarse: far });
  fungalPod(p.matte, { at: [0, 1.12, 0], r: 0.5, accent, core: rgb('#ffb070') });
  if (!far) {
    fungalPod(p.matte, { at: [0.55, 0.62, 0.25], r: 0.24, accent, core: rgb('#ffc890') });
    fungalVeins(p.matte, rng, { c: [0, 0.2, 0], r: 0.75, ry: 0.56, count: 3, accent });
  }
  return finish(key, p, 0.9, 1.7);
}

const cache = new WeakMap<PropPalette, Map<string, DressingModel>>();

export function dressingModel(key: string, pal: PropPalette, lod: DressingLod = 'near'): DressingModel {
  let m = cache.get(pal);
  if (!m) cache.set(pal, (m = new Map()));
  const ck = `${key}|${lod}|${detailLevel()}`;
  const hit = m.get(ck);
  if (hit) return hit;
  const [, kind, vs] = key.split('.');
  const v = Number(vs ?? 0);
  let model: DressingModel;
  if (kind === 'grove') model = groveModel(key, v, pal, lod);
  else if (kind === 'outcrop') model = outcropModel(key, v, pal, lod);
  else if (kind === 'rocks') model = rocksModel(key, v, pal, lod);
  else if (kind === 'rubble') model = rubbleModel(key, v, pal, lod);
  else if (kind === 'shards') model = shardsModel(key, v, pal, lod);
  else if (kind === 'buttons') model = buttonsModel(key, v, pal, lod);
  else if (kind === 'pod') model = podModel(key, v, pal, lod);
  else throw new Error(`Unknown dressing key "${key}"`);
  m.set(ck, model);
  return model;
}

export function allDressingKeys(): string[] {
  const out: string[] = [];
  for (let v = 0; v < GROVE_VARIANTS; v++) out.push(DRESSING_KEYS.grove(v));
  for (let v = 0; v < OUTCROP_VARIANTS; v++) out.push(DRESSING_KEYS.outcrop(v));
  for (let v = 0; v < ROCK_VARIANTS; v++) out.push(DRESSING_KEYS.rocks(v));
  for (let v = 0; v < RUBBLE_VARIANTS; v++) out.push(DRESSING_KEYS.rubble(v));
  for (let v = 0; v < SHARD_VARIANTS; v++) out.push(DRESSING_KEYS.shards(v));
  for (let v = 0; v < BUTTON_VARIANTS; v++) out.push(DRESSING_KEYS.buttons(v));
  for (let v = 0; v < POD_VARIANTS; v++) out.push(DRESSING_KEYS.pod(v));
  return out;
}

/** Vertex colour helpers re-exported for the ground-vein builder. */
export { mixColor, rgb, shade, withA, type RGBA };
