/**
 * Geometric detail levels (owner request after 16b): High quality builds the dense geometry,
 * Low / Medium keep the 16c geometry. The base-level budgets stay in the original tests; this
 * file checks the high level and that switching levels never mixes cached models.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DETAIL, detailForQuality, detailLevel, setDetailLevel } from '../../src/art/Detail';
import { enemyModel } from '../../src/art/EnemyModels';
import { buildRivetCarbine } from '../../src/art/ViewmodelModels';
import { buildModelCatalog } from '../../src/art/ProceduralModels';
import { BIOMES } from '../../src/config/biomes';
import { buildPlanetGeometry, geodesicTriangleCount, highLodFrequency, planetLodLow } from '../../src/world/PlanetGeometry';
import { TerrainSampler } from '../../src/world/TerrainSampler';
import { generateBelt } from '../../src/world/BeltGenerator';
import { worldSpec } from '../../src/world/BeltBuilder';
import { surveyPlanet } from '../../src/world/Planet';
import { buildDressingMeshes, planDressing } from '../../src/world/SetDressing';
import { parseSeedInput } from '../../src/math/seededRandom';
import { normalize, v3 } from '../../src/math/vec3';

afterEach(() => setDetailLevel('base'));

const tris = (pal: typeof BIOMES[keyof typeof BIOMES]['props'], key: string) => {
  const m = buildModelCatalog(pal).get(key)!;
  return Object.values(m.parts).reduce((n, b) => n + (b?.triangleCount ?? 0), 0);
};

describe('detail levels', () => {
  it('only the High preset selects the high level; base is the default', () => {
    expect(detailLevel()).toBe('base');
    expect(detailForQuality('high')).toBe('high');
    expect(detailForQuality('ultra')).toBe('ultra');
    expect(detailForQuality('medium')).toBe('base');
    expect(detailForQuality('low')).toBe('base');
  });

  it('high terrain: 4× the triangles, within ±micro-relief of the collision height', () => {
    expect(geodesicTriangleCount(highLodFrequency(18))).toBe(20480);
    setDetailLevel('high');
    expect(geodesicTriangleCount(highLodFrequency(18))).toBe(128000); // chunk 19: f = 80
    expect(geodesicTriangleCount(planetLodLow())).toBe(8000);
    const biome = Object.values(BIOMES)[0]!;
    const s = new TerrainSampler({ radius: 18, seed: 77, shape: biome.terrain });
    const g = buildPlanetGeometry(s, biome.strata, 24);
    const d = v3();
    let worst = 0;
    for (let i = 0; i < g.positions.length; i += 3) {
      const p = v3(g.positions[i]!, g.positions[i + 1]!, g.positions[i + 2]!);
      normalize(d, p);
      worst = Math.max(worst, Math.abs(Math.hypot(p.x, p.y, p.z) - s.surfaceRadius(d)));
    }
    expect(worst).toBeGreaterThan(0.005);
    expect(worst).toBeLessThanOrEqual(DETAIL.microRelief + 1e-4);
  });

  it('high models are denser and stay within the high budgets; caches never mix levels', () => {
    const pal = Object.values(BIOMES)[0]!.props;
    const baseGiant = tris(pal, 'fungi.giant.0');
    const baseSkitter = enemyModel('skitter').triangles;
    const baseGun = buildRivetCarbine().triangleCount;
    setDetailLevel('high');
    expect(tris(pal, 'fungi.giant.0')).toBeGreaterThan(baseGiant * 3);
    for (const s of ['skitter', 'sporeling', 'leaper', 'bulwark', 'nodekeeper'] as const) {
      expect(enemyModel(s).triangles, s).toBeLessThan(16_000);
    }
    expect(enemyModel('skitter').triangles).toBeGreaterThan(baseSkitter * 2.5);
    const gun = buildRivetCarbine().triangleCount;
    expect(gun).toBeGreaterThan(baseGun);
    expect(gun).toBeLessThan(22_000);
    for (const [key, m] of buildModelCatalog(pal)) {
      const t = Object.values(m.parts).reduce((n, b) => n + (b?.triangleCount ?? 0), 0);
      if (key.startsWith('crystal.')) expect(t, key).toBeLessThanOrEqual(900);
      if (key.startsWith('decor.')) expect(t, key).toBeLessThanOrEqual(2000);
    }
    setDetailLevel('base');
    expect(tris(pal, 'fungi.giant.0')).toBe(baseGiant);
    expect(enemyModel('skitter').triangles).toBe(baseSkitter);
  });

  it('high set dressing stays under 520k triangles per world (chunk 19: + tall framing, ≈ 85–220k)', () => {
    setDetailLevel('high');
    const belt = generateBelt(parseSeedInput('SURVEY-12')!.seed);
    for (const def of belt.worlds) {
      const p = surveyPlanet(worldSpec(def));
      const plan = planDressing({ layout: p.layout, sampler: p.sampler, biome: p.biome, seed: p.spec.seed, start: !!p.spec.viewDir });
      let n = 0;
      for (const [, m] of buildDressingMeshes(plan, p.biome)) n += m.triangles;
      expect(n, p.spec.id).toBeLessThan(520_000);
    }
  }, 60_000);
});
