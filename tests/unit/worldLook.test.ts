/** Chunk 16a world look: render-only additions must not touch placement, collision or gameplay. */
import { describe, expect, it } from 'vitest';
import { buildModel, allModelKeys, fungalVeins, fungalPod } from '../../src/art/ProceduralModels';
import { GeoBuilder, rgb } from '../../src/art/GeoBuilder';
import { BIOMES, type PropPalette } from '../../src/config/biomes';
import { enemyModel } from '../../src/art/EnemyModels';
import { Rng } from '../../src/math/seededRandom';
import { angleBetween } from '../../src/math/sphere';
import { surveyPlanet, safehavenSpec } from '../../src/world/Planet';
import { floraEchoes } from '../../src/world/FloraScatter';

describe('world look (chunk 16a)', () => {
  it('model RNG is pinned by rngKey: retinting a palette never changes geometry or collision', () => {
    for (const biome of Object.values(BIOMES)) {
      const pal = biome.props;
      expect(pal.rngKey).toBeTruthy();
      const recoloured: PropPalette = { ...pal, crystal: ['#000000', '#111111', '#222222'], rock: ['#333333', '#444444'] };
      for (const key of allModelKeys().filter((k) => k.startsWith('rock.') || k.startsWith('fungi.giant') || k.startsWith('crystal.'))) {
        const a = buildModel(key, pal);
        const b = buildModel(key, recoloured);
        expect(b.shapes).toEqual(a.shapes);
        expect(b.footprint).toBe(a.footprint);
        expect(b.parts.matte?.vertexCount).toBe(a.parts.matte?.vertexCount);
      }
    }
  });

  it('fungal veins and pods are emissive-masked (vertex alpha) and finite', () => {
    const b = new GeoBuilder();
    fungalVeins(b, new Rng(3), { c: [0, 0.5, 0], r: 1, ry: 0.7, count: 3, accent: rgb('#ff4fc4') });
    fungalPod(b, { at: [0, 2, 0], r: 0.4, accent: rgb('#ff4fc4'), core: rgb('#ffb070') });
    const d = b.build();
    expect(d.indices.length).toBeGreaterThan(300);
    for (const v of d.positions) expect(Number.isFinite(v)).toBe(true);
    let lit = 0;
    for (let i = 3; i < d.colors.length; i += 4) if ((d.colors[i] as number) > 100) lit++;
    expect(lit / (d.colors.length / 4)).toBeGreaterThan(0.5);
  });

  it('flora echoes: deterministic, existing decor models only, clear of reserved circles and deposits', () => {
    const planet = surveyPlanet(safehavenSpec(4242));
    const { layout, sampler } = planet;
    const a = floraEchoes(layout, sampler, 4242);
    const b = floraEchoes(layout, sampler, 4242);
    expect(a.length).toBeGreaterThan(40);
    expect(b.map((e) => e.position)).toEqual(a.map((e) => e.position));
    const models = new Set(layout.props.map((p) => p.model));
    const deposits = layout.props.filter((p) => p.category === 'deposit');
    for (const e of a) {
      expect(models.has(e.model)).toBe(true);
      expect(e.model.startsWith('decor.sprout.') || e.model.startsWith('fungi.small.')).toBe(true);
      const l = Math.hypot(e.position.x, e.position.y, e.position.z);
      const d = { x: e.position.x / l, y: e.position.y / l, z: e.position.z / l };
      for (const c of layout.reserved) {
        const margin = c.kind === 'arrival' ? -c.radius * 0.35 : 0.4;
        expect(angleBetween(c.dir, d) * sampler.radius).toBeGreaterThanOrEqual(c.radius + margin - 1e-6);
      }
      for (const p of deposits) expect(angleBetween(p.dir, d) * sampler.radius).toBeGreaterThanOrEqual(p.footprint + 1.2 - 1e-6);
      expect(Math.abs(l - sampler.surfaceRadius(d))).toBeLessThan(0.1);
    }
  });

  it('enemy models stay inside the §12.3 triangle budget with the new pustules / maw', () => {
    for (const s of ['skitter', 'sporeling', 'leaper', 'bulwark', 'nodekeeper'] as const) {
      const t = enemyModel(s).triangles;
      expect(t).toBeGreaterThan(1000);
      expect(t).toBeLessThan(4000);
    }
  });
});
