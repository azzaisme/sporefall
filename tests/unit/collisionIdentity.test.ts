/**
 * Chunk 17 (render & geometry audit): the render geometry factories (lathe, tubes, limbs,
 * ellipsoids, boulders, normals, vertex AO, tessellation) were reworked. Collision is analytic
 * (`ModelDef.shapes`, planet `CollisionWorld`, set-dressing framing colliders) and seeded from
 * `PropPalette.rngKey`, so none of it may change. This test pins a digest of every collision
 * shape, footprint and height, for every model key × biome, at BOTH detail levels, plus the full
 * collision worlds of every planet of two belts and the framing colliders. The expected digests
 * were recorded from the pre-chunk-17 code (commit 8b0dbee) and must never be regenerated to
 * make a geometry change pass.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { allModelKeys, buildModel } from '../../src/art/ProceduralModels';
import { allBiomeModelKeys, buildBiomeModel } from '../../src/art/BiomeModels';
import { setDetailLevel, type DetailLevel } from '../../src/art/Detail';
import { BIOMES } from '../../src/config/biomes';
import { generateBelt } from '../../src/world/BeltGenerator';
import { worldSpec } from '../../src/world/BeltBuilder';
import { surveyPlanet } from '../../src/world/Planet';
import { framingColliders, planDressing } from '../../src/world/SetDressing';
import { parseSeedInput } from '../../src/math/seededRandom';

afterEach(() => setDetailLevel('base'));

/** FNV-1a over a canonical string (numbers rounded to 1 µm so float noise cannot flip it). */
function digest(value: unknown): string {
  const s = JSON.stringify(value, (_k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v));
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${h.toString(16).padStart(8, '0')}:${s.length}`;
}

function modelShapes(level: DetailLevel): string {
  setDetailLevel(level);
  const out: unknown[] = [];
  for (const biome of Object.values(BIOMES)) {
    const pal = biome.props;
    for (const key of allModelKeys()) {
      const m = buildModel(key, pal);
      out.push([biome.id, key, m.shapes, m.footprint, m.height]);
    }
    for (const key of allBiomeModelKeys()) {
      const m = buildBiomeModel(key, pal);
      if (m) out.push([biome.id, key, m.shapes, m.footprint, m.height]);
    }
  }
  return digest(out);
}

function worldCollision(level: DetailLevel): string {
  setDetailLevel(level);
  const out: unknown[] = [];
  for (const label of ['CONTRACT-7', 'SURVEY-12']) {
    const belt = generateBelt(parseSeedInput(label)!.seed);
    for (const def of belt.worlds) {
      const p = surveyPlanet(worldSpec(def));
      const shapes: unknown[] = [];
      for (let h = 0; ; h++) {
        const s = p.collision.getShape(h);
        if (!s) {
          if (shapes.length >= p.collision.shapeCount) break;
          if (h > 100_000) break;
          continue;
        }
        shapes.push(s);
      }
      const plan = planDressing({ layout: p.layout, sampler: p.sampler, biome: p.biome, seed: p.spec.seed, start: !!p.spec.viewDir });
      out.push([label, def.id, shapes, framingColliders(plan)]);
    }
  }
  return digest(out);
}

// Recorded from the pre-chunk-17 code (commit 8b0dbee) at the BASE level (Low / Medium). Do not
// regenerate. (At that commit High gave 'f993aafc:118247' / '62467dba:170964': the bug fixed here.)
const EXPECTED = {
  modelsBase: '343bc67c:118351',
  worldsBase: '24f01531:171505',
};

describe('collision identity across the chunk 17 geometry rework', () => {
  it('model collision shapes, footprints and heights are unchanged (base and high)', () => {
    const got = { modelsBase: modelShapes('base'), modelsHigh: modelShapes('high') };
    if (process.env.RECORD_COLLISION) console.log('RECORD', JSON.stringify(got));
    expect(got.modelsBase).toBe(EXPECTED.modelsBase);
    // High must build the SAME collision as Low / Medium (16b's High drew extra RNG in `boulder`
    // and moved shelf / spire collision; fixed in chunk 17).
    expect(got.modelsHigh).toBe(EXPECTED.modelsBase);
  });

  it('every planet collision world and framing collider is unchanged (base and high)', () => {
    const got = { worldsBase: worldCollision('base'), worldsHigh: worldCollision('high') };
    if (process.env.RECORD_COLLISION) console.log('RECORD', JSON.stringify(got));
    expect(got.worldsBase).toBe(EXPECTED.worldsBase);
    expect(got.worldsHigh).toBe(EXPECTED.worldsBase);
  }, 60_000);
});
