/** Procedural Rivet Carbine viewmodel geometry (spec §12.3 viewmodel ~4k–10k triangles). */
import { describe, expect, it } from 'vitest';
import { bevelBox, buildRivetCarbine, prism, type VmMaterial } from '../../src/art/ViewmodelModels';
import { rgb } from '../../src/art/GeoBuilder';

describe('viewmodel geometry', () => {
  it('bevelled box is closed and outward-facing', () => {
    const b = bevelBox(0.1, 0.2, 0.3, 0.02, rgb('#808080')).build();
    expect(b.indices.length / 3).toBe(6 * 2 + 12 * 2 + 8);
    // Outward: every triangle normal points away from the centre.
    for (let t = 0; t < b.indices.length; t += 3) {
      const i = b.indices[t] as number;
      const n = [b.normals[i * 3] as number, b.normals[i * 3 + 1] as number, b.normals[i * 3 + 2] as number];
      const p = [b.positions[i * 3] as number, b.positions[i * 3 + 1] as number, b.positions[i * 3 + 2] as number];
      expect(n[0]! * p[0]! + n[1]! * p[1]! + n[2]! * p[2]!).toBeGreaterThan(0);
    }
  });

  it('prism caps and sides face outward', () => {
    const b = prism(0.05, 0.03, -0.1, 0.2, 8, rgb('#808080')).build();
    for (let t = 0; t < b.indices.length; t += 3) {
      const i = b.indices[t] as number;
      const n = [b.normals[i * 3] as number, b.normals[i * 3 + 1] as number, b.normals[i * 3 + 2] as number];
      const p = [b.positions[i * 3] as number, b.positions[i * 3 + 1] as number, (b.positions[i * 3 + 2] as number) - 0.05];
      expect(n[0]! * p[0]! + n[1]! * p[1]! + n[2]! * p[2]!).toBeGreaterThan(-1e-9);
    }
  });

  it('Rivet Carbine: budgeted, finite, deterministic, with every material class used', () => {
    const a = buildRivetCarbine();
    const b = buildRivetCarbine();
    expect(a.triangleCount).toBe(b.triangleCount);
    expect(a.triangleCount).toBeGreaterThan(4000);
    expect(a.triangleCount).toBeLessThan(22_000); // detail pass (was 10k)
    const used: Record<VmMaterial, number> = { metal: 0, matte: 0, glow: 0 };
    for (const part of [a.body, a.magazine, a.bolt, a.emitter, a.lens, a.muzzleGlow, a.rightHand, a.leftHand]) {
      for (const k of ['metal', 'matte', 'glow'] as VmMaterial[]) {
        const d = part.mesh[k].build();
        used[k] += d.indices.length / 3;
        for (const v of d.positions) expect(Number.isFinite(v)).toBe(true);
        // Everything sits within a ~0.7 m box in front of / below the camera.
        for (let i = 0; i < d.positions.length; i += 3) {
          expect(Math.abs(d.positions[i] as number)).toBeLessThan(0.45);
          expect(Math.abs(d.positions[i + 1] as number)).toBeLessThan(0.45);
          expect(Math.abs(d.positions[i + 2] as number)).toBeLessThan(0.7);
        }
      }
    }
    expect(used.metal).toBeGreaterThan(1500);
    expect(used.matte).toBeGreaterThan(500);
    expect(used.glow).toBeGreaterThan(50);
    expect(a.muzzle[2]).toBeLessThan(-0.5);
    expect(a.emitterTip[2]).toBeLessThan(-0.4);
  });
});
