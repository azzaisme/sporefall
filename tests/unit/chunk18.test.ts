/**
 * Chunk 18 (composition and material richness): shader-generated surface detail per preset, the
 * decorative-only vista set dressing and the CPU-side material changes stay inside their rules.
 * Collision identity is pinned separately (collisionIdentity.test.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { SHADERLANGUAGE_GLSL, StandardMaterial } from 'playcanvas';
import { QUALITY_PROFILES } from '../../src/scene/RenderQuality';
import { applySurface, SURFACES, type SurfaceName } from '../../src/art/Surfaces';
import { setShaderDetail, shaderDetail } from '../../src/art/ShaderDetail';
import { boulder } from '../../src/art/ProceduralModels';
import { GeoBuilder, rgb } from '../../src/art/GeoBuilder';
import { Rng, parseSeedInput } from '../../src/math/seededRandom';
import { angleBetween } from '../../src/math/sphere';
import { cross, dot, normalize, v3 } from '../../src/math/vec3';
import { generateBelt } from '../../src/world/BeltGenerator';
import { worldSpec } from '../../src/world/BeltBuilder';
import { surveyPlanet } from '../../src/world/Planet';
import { DRESSING_DEBUG, DRESSING_RULES, framingColliders, planDressing } from '../../src/world/SetDressing';
import { dressingModel, VISTA_MAX_HEIGHT } from '../../src/art/DressingModels';

afterEach(() => {
  DRESSING_DEBUG.vista = true;
  setShaderDetail(1);
});

describe('chunk 18 shader detail', () => {
  it('Low keeps the chunk-17 shading, Medium is albedo-level, High adds the rest', () => {
    expect(QUALITY_PROFILES.low.shaderDetail).toBe(0);
    expect(QUALITY_PROFILES.medium.shaderDetail).toBe(1);
    // Chunk 19: High 3 (relief, wet ground, gill veins, subsurface, chromatic refraction), Ultra 4.
    expect(QUALITY_PROFILES.high.shaderDetail).toBe(3);
    expect(QUALITY_PROFILES.ultra.shaderDetail).toBe(4);
  });

  it('every shared surface installs its detail class; the level reaches every material', () => {
    const mats = new Map<SurfaceName, StandardMaterial>();
    for (const name of Object.keys(SURFACES) as SurfaceName[]) {
      const m = new StandardMaterial();
      applySurface(m, name);
      mats.set(name, m);
      const chunks = m.getShaderChunks(SHADERLANGUAGE_GLSL);
      // Every lit material carries the shared declarations and the violet ground haze.
      expect(chunks.get('litUserDeclarationPS'), name).toContain('sfNoise');
      expect(chunks.get('fogPS'), name).toContain('sf_active');
      expect(m.defines.get('SF_DETAIL'), name).toBe(String(shaderDetail()));
    }
    for (const n of ['terrain', 'rock', 'waxy', 'crystal', 'creature'] as const) expect(mats.get(n)!.getShaderChunks(SHADERLANGUAGE_GLSL).get('diffusePS'), n).toContain('SF_CLASS');
    expect(mats.get('crystal')!.getShaderChunks(SHADERLANGUAGE_GLSL).get('emissivePS')).toContain('fres');
    expect(mats.get('waxy')!.defines.has('SF_EXTRA_EMISSION')).toBe(true);
    // Creatures: bind-pose pattern (does not swim while they move).
    expect(mats.get('creature')!.defines.has('SF_OBJ')).toBe(true);
    expect(mats.get('paint')!.getShaderChunks(SHADERLANGUAGE_GLSL).get('diffusePS')).toBeUndefined();
    setShaderDetail(2);
    for (const [name, m] of mats) expect(m.defines.get('SF_DETAIL'), name).toBe('2');
    setShaderDetail(0);
    for (const [name, m] of mats) expect(m.defines.get('SF_DETAIL'), name).toBe('0');
  });
});

describe('chunk 18 rock edge wear', () => {
  it('boulder corners carry per-vertex wear (lighter convex corners) without changing shape', () => {
    const pal = { base: rgb('#3a2e4e'), top: rgb('#6a5a82') };
    const a = new GeoBuilder();
    boulder(a, new Rng(7), { r: 1, flat: 0.7, ...pal });
    const d = a.build();
    let varied = 0;
    const faces = d.indices.length / 3;
    for (let f = 0; f < faces; f++) {
      const i = [d.indices[f * 3]!, d.indices[f * 3 + 1]!, d.indices[f * 3 + 2]!];
      const lum = i.map((k) => d.colors[k * 4]! + d.colors[k * 4 + 1]! + d.colors[k * 4 + 2]!);
      if (Math.max(...lum) - Math.min(...lum) > 6) varied++;
    }
    expect(varied / faces).toBeGreaterThan(0.5);
    // Colour only: the caller's RNG advances exactly as without the wear pass (collision shapes
    // drawn after a boulder are pinned by collisionIdentity.test.ts).
  });
});

describe('chunk 18 vista set dressing (decorative only)', () => {
  const starts = ['CONTRACT-7', 'SURVEY-12', 'ORBIT-3'].map((label) => {
    const belt = generateBelt(parseSeedInput(label)!.seed);
    return { label, planet: surveyPlanet(worldSpec(belt.worlds.find((w) => w.id === 'S')!)) };
  });

  it('adds pieces without touching any 16c piece, vein or framing collider', () => {
    for (const { label, planet: p } of starts) {
      const input = { layout: p.layout, sampler: p.sampler, biome: p.biome, seed: p.spec.seed, start: true };
      DRESSING_DEBUG.vista = false;
      const base = planDressing(input);
      DRESSING_DEBUG.vista = true;
      const withVista = planDressing(input);
      expect(withVista.pieces.filter((q) => q.role !== 'vista'), label).toEqual(base.pieces);
      expect(withVista.veins, label).toEqual(base.veins);
      expect(framingColliders(withVista), label).toEqual(framingColliders(base));
      expect(withVista.pieces.length, label).toBeGreaterThan(base.pieces.length);
    }
  });

  it('free vista pieces are low walk-over decor, clear of reserved circles, deposits and sight lines', () => {
    const bad: string[] = [];
    for (const { label, planet: p } of starts) {
      const R = p.sampler.radius;
      const plan = planDressing({ layout: p.layout, sampler: p.sampler, biome: p.biome, seed: p.spec.seed, start: true });
      const up = p.layout.spawn.dir, fw = p.layout.spawn.forward;
      const right = normalize(v3(), cross(v3(), fw, up));
      const bearing = (x: { x: number; y: number; z: number }) => (Math.atan2(dot(x, right), dot(x, fw)) * 180) / Math.PI;
      const deposits = p.layout.props.filter((q) => q.category === 'deposit');
      let fore = 0, rim = 0;
      for (const q of plan.pieces.filter((x) => x.role === 'vista' && !x.anchorId)) {
        const m = dressingModel(q.model, p.biome.props);
        if (!(m.height * q.scale <= VISTA_MAX_HEIGHT + 1e-6)) bad.push(`${label} ${q.model} too tall`);
        for (const c of p.layout.reserved) {
          const g = angleBetween(c.dir, q.dir) * R;
          if (c.kind === 'arrival' ? g < DRESSING_RULES.vistaSpawn : g < c.radius + DRESSING_RULES.vistaReserved) bad.push(`${label} ${q.model} in ${c.kind}`);
        }
        for (const d of deposits) if (angleBetween(d.dir, q.dir) * R < d.footprint + DRESSING_RULES.vistaDeposit) bad.push(`${label} ${q.model} on a deposit`);
        const az = bearing(q.dir), dist = angleBetween(up, q.dir) * R;
        for (const d of deposits) {
          const daz = bearing(d.dir), dd = angleBetween(up, d.dir) * R;
          // Deposits visible from the spawn (beyond ~14 m they are under the horizon).
          if (dd < 14 && dist < dd + 1 && Math.abs(az - daz) < DRESSING_RULES.vistaDepositSightDeg - 1e-6) bad.push(`${label} ${q.model} hides a deposit`);
        }
        if (Math.abs(az) <= 60 && dist < 6) fore++;
        if (Math.abs(az) <= 55 && dist >= 7 && dist <= 12) rim++;
      }
      // Anchored vista pieces (the pod growth) stand inside a solid cluster.
      for (const q of plan.pieces.filter((x) => x.role === 'vista' && x.anchorId)) {
        const c = p.layout.props.find((x) => x.id === q.anchorId)!;
        if (!c.solid || angleBetween(c.dir, q.dir) * R + 1.4 * q.scale > c.footprint + DRESSING_RULES.anchorSpill + 1e-6) bad.push(`${label} pod spills`);
      }
      if (fore < 1) bad.push(`${label}: no foreground rubble`);
      if (rim < 3) bad.push(`${label}: only ${rim} rim pieces`);
    }
    expect(bad).toEqual([]);
  });
});
