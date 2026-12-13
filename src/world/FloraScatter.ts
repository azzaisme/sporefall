/**
 * FloraScatter (chunk 16a) — purely visual extra instances of the non-solid decor models a world
 * already uses (glowing sprouts / grass tufts, small fungi), so ground cover reads dense like a
 * fungal garden WITHOUT touching placement, collision, navigation or gameplay:
 *  - "echoes" around existing sprout / small-fungus decor (tight patches instead of singletons),
 *  - tufts and small fungi around the feet of solid landmark clusters (rocks, arches, giants).
 * Only models already placed on the world are reused, so every echo joins an existing instanced
 * draw (no extra draw calls). Own seeded RNG; never inside reserved circles (pads, landing, the
 * terminal, the arrival core) and never near a deposit (they must stay the clearest objects).
 */
import { DETAIL } from '../art/Detail';
import { deriveSeed, Rng } from '../math/seededRandom';
import { angleBetween, frameFromUpYaw, tangentBasis, type Frame } from '../math/sphere';
import { normalize, v3, type V3 } from '../math/vec3';
import type { PlanetLayout } from './Placement';
import type { TerrainSampler } from './TerrainSampler';

export interface FloraInstance {
  readonly model: string;
  readonly position: V3;
  readonly frame: Frame;
  readonly scale: number;
}

/** Multipliers per quality level are applied by the caller; this is the full (Medium) set. */
export function floraEchoes(layout: PlanetLayout, sampler: TerrainSampler, seed: number): FloraInstance[] {
  const rng = new Rng(deriveSeed(seed, 'flora.echoes'));
  const radius = sampler.radius;
  const out: FloraInstance[] = [];
  const sprouts = [...new Set(layout.props.filter((p) => p.model.startsWith('decor.sprout.')).map((p) => p.model))].sort();
  const fungi = [...new Set(layout.props.filter((p) => p.model.startsWith('fungi.small.')).map((p) => p.model))].sort();
  const pebbles = [...new Set(layout.props.filter((p) => p.model.startsWith('decor.pebbles.')).map((p) => p.model))].sort();
  if (sprouts.length === 0 && fungi.length === 0) return out;
  const deposits = layout.props.filter((p) => p.category === 'deposit');
  const t1 = v3(), t2 = v3();

  const ok = (d: V3): boolean => {
    for (const c of layout.reserved) {
      const margin = c.kind === 'arrival' ? -c.radius * 0.35 : 0.4;
      if (angleBetween(c.dir, d) * radius < c.radius + margin) return false;
    }
    for (const p of deposits) if (angleBetween(p.dir, d) * radius < p.footprint + 1.2) return false;
    return true;
  };
  const add = (model: string, base: V3, dist: number, scale: number): void => {
    tangentBasis(base, t1, t2);
    const a = rng.range(0, Math.PI * 2);
    const k = dist / radius;
    const d = normalize(v3(), v3(base.x + (t1.x * Math.cos(a) + t2.x * Math.sin(a)) * k, base.y + (t1.y * Math.cos(a) + t2.y * Math.sin(a)) * k, base.z + (t1.z * Math.cos(a) + t2.z * Math.sin(a)) * k));
    if (!ok(d)) return;
    if (sampler.slopeDeg(d, v3()) > 34) return;
    const r = sampler.surfaceRadius(d) - 0.04;
    out.push({ model, position: v3(d.x * r, d.y * r, d.z * r), frame: frameFromUpYaw(d, rng.range(0, Math.PI * 2), { right: v3(), up: v3(), forward: v3() }), scale });
  };

  for (const p of layout.props) {
    if (p.category === 'decor') {
      if (p.model.startsWith('decor.sprout.')) {
        for (let i = 0; i < 2; i++) add(rng.pick(sprouts), p.dir, rng.range(0.45, 1.5), p.scale * rng.range(0.75, 1.15));
      } else if (p.model.startsWith('fungi.small.')) {
        add(p.model, p.dir, rng.range(0.4, 1.1), p.scale * rng.range(0.6, 0.95));
        if (sprouts.length > 0) add(rng.pick(sprouts), p.dir, rng.range(0.5, 1.4), rng.range(0.8, 1.1));
      }
    } else if (p.category === 'cluster') {
      const n = Math.min(5, 2 + Math.round(p.footprint * 0.8));
      for (let i = 0; i < n; i++) {
        const dist = p.footprint * rng.range(0.85, 1.15) + rng.range(0.1, 0.9);
        if (sprouts.length > 0 && (i % 3 !== 2 || fungi.length === 0)) add(rng.pick(sprouts), p.dir, dist, rng.range(0.85, 1.3));
        else if (fungi.length > 0) add(rng.pick(fungi), p.dir, dist, rng.range(0.8, 1.2));
      }
    }
  }
  // Chunk 16c: glowing meadows — free patches of sprouts (and the odd small fungus) across open
  // ground, so the ground cover reads like the target image's glowing grass. Appended after the
  // echoes above (their RNG sequence is unchanged).
  const meadows = Math.round(radius * 3.2);
  for (let i = 0; i < meadows && sprouts.length > 0; i++) {
    const base = normalize(v3(), v3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)));
    if (!ok(base)) continue;
    const n = rng.int(2, 5);
    for (let k = 0; k < n; k++) add(rng.pick(sprouts), base, rng.range(0, 1.4), rng.range(0.8, 1.35));
    if (fungi.length > 0 && rng.chance(0.3)) add(rng.pick(fungi), base, rng.range(0.3, 1.2), rng.range(0.7, 1.0));
    if (pebbles.length > 0 && rng.chance(0.45)) add(rng.pick(pebbles), base, rng.range(0.4, 1.6), rng.range(0.9, 1.6));
  }
  // High detail level (visual only, appended last so the sequence above is unchanged): rubble
  // fields of pebbles and denser glowing meadows, toward the reference's busy ground.
  const extra = Math.round(radius * 4 * DETAIL.scatter);
  for (let i = 0; i < extra; i++) {
    const base = normalize(v3(), v3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)));
    if (!ok(base)) continue;
    if (pebbles.length > 0) for (let k = rng.int(2, 4); k > 0; k--) add(rng.pick(pebbles), base, rng.range(0, 1.8), rng.range(1.0, 2.2));
    if (sprouts.length > 0) for (let k = rng.int(1, 4); k > 0; k--) add(rng.pick(sprouts), base, rng.range(0, 1.4), rng.range(0.8, 1.4));
  }
  return out;
}
