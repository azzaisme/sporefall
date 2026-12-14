/**
 * Chunk 17 render & geometry audit: the shared fixes stay in place.
 * (Collision identity across the geometry rework is pinned in collisionIdentity.test.ts.)
 */
import { afterEach, describe, expect, it } from 'vitest';
import { GeoBuilder, rgb } from '../../src/art/GeoBuilder';
import { sweep, organicLimb } from '../../src/art/Organic';
import { lathe, withContactAO, buildModel, allModelKeys } from '../../src/art/ProceduralModels';
import { ellipsoid, enemyModel } from '../../src/art/EnemyModels';
import { curvedSegments, setDetailLevel, DETAIL } from '../../src/art/Detail';
import { SURFACES } from '../../src/art/Surfaces';
import { DynamicResolution } from '../../src/scene/DynamicResolution';
import { backbufferPixelRatio, effectivePixelRatio, EXPOSURE, QUALITY_PROFILES, sceneRenderScale } from '../../src/scene/RenderQuality';
import { distantLodFrequency, midLodFrequency } from '../../src/world/LandmarkMerge';
import { BIOMES } from '../../src/config/biomes';

afterEach(() => setDetailLevel('base'));

/** Max angle (deg) between normals of vertices that share a position (a shading seam). */
function seamAngle(b: GeoBuilder): number {
  const d = b.build();
  const groups = new Map<string, number[]>();
  for (let i = 0; i < d.positions.length / 3; i++) {
    const k = [0, 1, 2].map((c) => Math.round(d.positions[i * 3 + c]! * 1e4)).join(',');
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(i);
  }
  let worst = 0;
  for (const g of groups.values()) {
    for (let a = 1; a < g.length; a++) {
      const i = g[0]!, j = g[a]!;
      const dot = d.normals[i * 3]! * d.normals[j * 3]! + d.normals[i * 3 + 1]! * d.normals[j * 3 + 1]! + d.normals[i * 3 + 2]! * d.normals[j * 3 + 2]!;
      worst = Math.max(worst, (Math.acos(Math.min(1, Math.max(-1, dot))) * 180) / Math.PI);
    }
  }
  return worst;
}

/** Fraction of vertices whose normal points away from the centroid of their model (outward check). */
function outwardFraction(b: GeoBuilder, c: [number, number, number]): number {
  const d = b.build();
  let ok = 0;
  const n = d.positions.length / 3;
  for (let i = 0; i < n; i++) {
    const v = [0, 1, 2].map((k) => d.positions[i * 3 + k]! - c[k]!);
    if (v[0]! * d.normals[i * 3]! + v[1]! * d.normals[i * 3 + 1]! + v[2]! * d.normals[i * 3 + 2]! > 0) ok++;
  }
  return ok / n;
}

describe('chunk 17: geometry factories', () => {
  it('smooth surfaces have no shading seams after displacement (lathe ruffle / knobs / wobble, jittered ellipsoid)', () => {
    const b = new GeoBuilder();
    lathe(b, { profile: [[0.5, 0], [0.6, 0.4], [0.3, 0.8], [0.001, 0.9]], colors: [rgb('#ff00ff'), rgb('#ff00ff'), rgb('#ff00ff'), rgb('#ff00ff')], seg: 12, ruffle: { n: 7, amp: 0.08 }, knobs: 0.05 });
    expect(seamAngle(b)).toBeLessThan(1);
    const e = new GeoBuilder();
    ellipsoid(e, { c: [0, 0, 0], r: [0.3, 0.2, 0.4], seg: 10, rings: 6, jitter: 0.08, color: () => rgb('#884488') });
    expect(seamAngle(e)).toBeLessThan(1);
    expect(outwardFraction(e, [0, 0, 0])).toBeGreaterThan(0.95);
  });

  it('organic sweep: one closed, outward-shaded surface with domed caps', () => {
    const b = new GeoBuilder();
    sweep(b, { pts: [[0, 0, 0], [0.05, 0.5, 0], [0, 1, 0]], radii: [0.1, 0.12, 0.06], colors: [rgb('#ffffff'), rgb('#ffffff'), rgb('#ffffff')], sides: 7 });
    expect(b.triangleCount).toBe(2 * 2 * 7 + 2 * 7);
    expect(outwardFraction(b, [0.02, 0.5, 0])).toBeGreaterThan(0.95);
    expect(seamAngle(b)).toBeLessThan(1);
    const l = new GeoBuilder();
    organicLimb(l, [0, 0, 0], [0, 1, 0], 0.1, 0.06, 6, rgb('#ffffff'), rgb('#888888'));
    expect(l.triangleCount).toBe(6 * 6);
  });

  it('creatures stay inside the §12.3 budget (base < 4k) and the high budget (< 16k) with organic limbs', () => {
    for (const s of ['skitter', 'sporeling', 'leaper', 'bulwark', 'nodekeeper'] as const) {
      expect(enemyModel(s).triangles, s).toBeLessThan(4000);
    }
    setDetailLevel('high');
    for (const s of ['skitter', 'sporeling', 'leaper', 'bulwark', 'nodekeeper'] as const) {
      expect(enemyModel(s).triangles, s).toBeLessThan(16000);
    }
  });

  it('tessellation floor: big curved meshes get more segments, small ones keep their authored count', () => {
    expect(curvedSegments(8, 0.05)).toBe(8);
    expect(curvedSegments(8, 1.5)).toBe(16);
    expect(curvedSegments(8, 2.5) % 8).toBe(0); // whole multiples: authored rib / stripe patterns survive
    expect(curvedSegments(8, 2.5)).toBeLessThanOrEqual(DETAIL.maxSeg);
    setDetailLevel('high');
    expect(curvedSegments(8, 2.5)).toBeGreaterThan(16);
    expect(curvedSegments(16, 2.5) % 16).toBe(0);
  });

  it('baked contact AO darkens towards the ground and never touches the emissive-mask alpha', () => {
    const pal = Object.values(BIOMES)[0]!.props;
    const key = allModelKeys().find((k) => k.startsWith('fungi.giant'))!;
    const m = buildModel(key, pal);
    const g = m.parts.waxy ?? m.parts.matte!;
    const d = g.build();
    let low = 0, lowN = 0, high = 0, highN = 0;
    for (let i = 0; i < d.positions.length / 3; i++) {
      const y = d.positions[i * 3 + 1]!;
      const lum = d.colors[i * 4]! + d.colors[i * 4 + 1]! + d.colors[i * 4 + 2]!;
      if (y < 0.1) { low += lum; lowN++; } else if (y > m.height * 0.5) { high += lum; highN++; }
    }
    if (lowN && highN) expect(low / lowN).toBeLessThan(high / highN);
    // Alpha untouched: AO applied twice changes RGB only.
    const fake = { parts: { matte: new GeoBuilder() }, height: 1 };
    fake.parts.matte.vertex([0, 0, 0], [0, 1, 0], [200, 200, 200, 123]);
    withContactAO(fake);
    const c = fake.parts.matte.build().colors;
    expect(c[3]).toBe(123);
    expect(c[0]).toBeLessThan(200);
  });
});

describe('chunk 17: render pipeline settings', () => {
  it('every preset anti-aliases; Low stays light (no bloom, no SSAO, 1 cascade); only High has SSAO', () => {
    for (const p of Object.values(QUALITY_PROFILES)) expect(p.aa.smaa, p.level).toBe(true);
    expect(QUALITY_PROFILES.low.post).toBe(false);
    expect(QUALITY_PROFILES.low.shadows.cascades).toBe(1);
    expect(QUALITY_PROFILES.low.ssao).toBe(false);
    expect(QUALITY_PROFILES.medium.ssao).toBe(false);
    expect(QUALITY_PROFILES.high.ssao).toBe(true);
  });

  it('bloom only catches emissives: thresholds sit above lit albedo (soft knee = threshold × 0.5 ≥ 0.75)', () => {
    for (const p of [QUALITY_PROFILES.medium, QUALITY_PROFILES.high]) expect(p.bloom.threshold * 0.5).toBeGreaterThanOrEqual(0.75);
    expect(EXPOSURE).toBeGreaterThan(1);
  });

  it('shadow bias shrinks as shadow texels shrink', () => {
    const [l, m, h] = [QUALITY_PROFILES.low, QUALITY_PROFILES.medium, QUALITY_PROFILES.high].map((p) => p.shadows);
    expect(m!.bias).toBeLessThan(l!.bias);
    expect(h!.bias).toBeLessThan(m!.bias);
    expect(h!.resolution).toBeGreaterThanOrEqual(m!.resolution);
  });

  it('native backbuffer: CSS × min(DPR, cap); render scale applies inside the frame only', () => {
    expect(backbufferPixelRatio('medium', 1)).toBe(1);
    expect(backbufferPixelRatio('medium', 2)).toBe(1.25);
    // Chunk 19: High caps at 2, Ultra at 3 (native on today's phones).
    expect(backbufferPixelRatio('high', 3)).toBe(2);
    expect(backbufferPixelRatio('ultra', 3)).toBe(3);
    expect(backbufferPixelRatio('ultra', 2.81)).toBe(2.81);
    expect(backbufferPixelRatio('low', 2)).toBe(1);
    expect(sceneRenderScale('medium', 1)).toBeCloseTo(0.9);
    expect(sceneRenderScale('low', 0.5)).toBe(0.5);
    expect(effectivePixelRatio('medium', 1, 1)).toBeCloseTo(0.9);
  });

  it('surfaces: only crystals / glass keep crisp, strong highlights; rough mineral surfaces stay matte', () => {
    expect(SURFACES.terrain.gloss).toBeLessThan(0.2);
    expect(SURFACES.rock.specularity).toBeLessThan(0.5);
    expect(SURFACES.crystal.gloss).toBeGreaterThan(SURFACES.waxy.gloss);
    expect(SURFACES.waxy.gloss).toBeGreaterThan(SURFACES.rock.gloss);
    for (const s of Object.values(SURFACES)) expect(s.metalness).toBeLessThanOrEqual(0.25);
  });

  it('a distant world never gets coarser as it comes closer (mid LOD ≥ far LOD at every level)', () => {
    for (const lvl of ['base', 'high'] as const) {
      setDetailLevel(lvl);
      for (const r of [14, 18, 22, 26]) expect(midLodFrequency(r), `${lvl} r${r}`).toBeGreaterThan(distantLodFrequency(r));
    }
    setDetailLevel('base');
    expect(midLodFrequency(18)).toBe(19);
  });
});

describe('chunk 17: dynamic resolution', () => {
  const feed = (d: DynamicResolution, ms: number, seconds: number) => {
    let changed = 0;
    for (let t = 0; t < seconds; t += ms / 1000) if (d.update(ms / 1000)) changed++;
    return changed;
  };
  it('holds the preset at 60 fps, lowers under sustained slow frames, recovers when fast again', () => {
    const d = new DynamicResolution();
    feed(d, 16.7, 10);
    expect(d.scale).toBe(1);
    feed(d, 30, 10);
    expect(d.scale).toBeLessThan(1);
    expect(d.scale).toBeGreaterThanOrEqual(0.72);
    const low = d.scale;
    feed(d, 14, 40);
    expect(d.scale).toBeGreaterThan(low);
    expect(d.scale).toBeLessThanOrEqual(1);
  });
  it('ignores isolated hitches (loading, shader compiles)', () => {
    const d = new DynamicResolution();
    for (let i = 0; i < 20; i++) {
      feed(d, 16.7, 0.5);
      d.update(0.6);
    }
    expect(d.scale).toBe(1);
  });
});
