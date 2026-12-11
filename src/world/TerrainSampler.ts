/**
 * TerrainSampler (spec §5.2 steps 3–4, §4.3, §14.5) — the single source of truth for a planet's
 * surface. Render meshes (all LODs), collision, ray queries, placement and navigation all call
 * the same pure, deterministic `surfaceRadius(dir)`, so render and collision terrain can never
 * disagree.
 *
 * Coordinates are PLANET-LOCAL: the planet centre is the origin and `dir` is a unit vector.
 * The height field is a smooth function of the 3D direction (seeded simplex noise sampled on
 * the unit sphere), so there are no pole, seam or cube-face discontinuities.
 *
 * Height = rolling fbm (amplitude ~0.6–1.5 m) + occasional ridges (soft-limited to ridgeMax,
 * ≤ 2.2 m) + gentle basalt terracing, then flattened inside reserved anchor circles (`FlatMask`)
 * so pads, arrivals, terminals and heart arenas are level and walkable.
 */
import type { TerrainShape } from '../config/biomes';
import { clamp, SimplexNoise3, smoothstep } from '../math/noise';
import { deriveSeed } from '../math/seededRandom';
import { tangentBasis } from '../math/sphere';
import { cross, normalize, set, v3, type ReadonlyV3, type V3 } from '../math/vec3';

/** A reserved, flattened circle on the surface. */
export interface FlatMask {
  /** Unit direction of the circle centre. */
  readonly dir: ReadonlyV3;
  /** Fully-flat core radius in metres (geodesic). */
  readonly radius: number;
  /** Blend width in metres beyond the core. */
  readonly blend: number;
}

export interface TerrainSamplerOptions {
  readonly radius: number;
  readonly seed: number;
  readonly shape: TerrainShape;
  readonly masks?: readonly FlatMask[];
}

interface ResolvedMask {
  readonly dir: V3;
  readonly cosOuter: number;
  readonly coreAngle: number;
  readonly outerAngle: number;
  readonly height: number;
}

/** Finite-difference step for normals, in metres along the surface. */
const NORMAL_EPS_M = 0.05;

export class TerrainSampler {
  readonly radius: number;
  readonly seed: number;
  readonly shape: TerrainShape;
  readonly masks: readonly FlatMask[];
  /** Conservative bounds of the surface radius (for ray/shell clipping). */
  readonly minRadius: number;
  readonly maxRadius: number;
  private readonly base: SimplexNoise3;
  private readonly ridge: SimplexNoise3;
  private readonly ridgeMask: SimplexNoise3;
  private readonly resolved: ResolvedMask[];
  private readonly freqScale: number;
  // scratch
  private readonly t1 = v3();
  private readonly t2 = v3();
  private readonly fpT1 = v3();
  private readonly fpT2 = v3();
  private readonly fpQ = v3();
  private readonly d = v3();
  private readonly pa = v3();
  private readonly pb = v3();
  private readonly pc = v3();
  private readonly pd = v3();
  private readonly e1 = v3();
  private readonly e2 = v3();

  constructor(opts: TerrainSamplerOptions) {
    this.radius = opts.radius;
    this.seed = opts.seed >>> 0;
    this.shape = opts.shape;
    this.masks = opts.masks ?? [];
    this.base = new SimplexNoise3(deriveSeed(this.seed, 'terrain.base'));
    this.ridge = new SimplexNoise3(deriveSeed(this.seed, 'terrain.ridge'));
    this.ridgeMask = new SimplexNoise3(deriveSeed(this.seed, 'terrain.ridgeMask'));
    // Keep feature size in metres roughly constant across planet radii.
    this.freqScale = opts.radius / 18;
    this.resolved = this.masks.map((m) => {
      const dir = normalize(v3(), m.dir);
      const coreAngle = m.radius / this.radius;
      const outerAngle = (m.radius + Math.max(0.01, m.blend)) / this.radius;
      // Flatten to the unmasked height at the centre, pulled toward 0 so pads never sit on peaks.
      const height = this.rawHeight(dir) * 0.35;
      return { dir, coreAngle, outerAngle, cosOuter: Math.cos(outerAngle), height };
    });
    const s = opts.shape;
    const maxH = s.ridgeMax + 0.05;
    const minH = -(s.amplitude * 1.15 + 0.05);
    this.minRadius = this.radius + minH;
    this.maxRadius = this.radius + maxH;
  }

  /** Create a sampler with the same noise but additional flattened circles. */
  withMasks(masks: readonly FlatMask[]): TerrainSampler {
    return new TerrainSampler({ radius: this.radius, seed: this.seed, shape: this.shape, masks: [...this.masks, ...masks] });
  }

  /** Unmasked terrain height in metres relative to `radius` for unit `dir`. */
  rawHeight(dir: ReadonlyV3): number {
    const s = this.shape;
    const fs = this.freqScale;
    const f = s.frequency * fs;
    const x = dir.x;
    const y = dir.y;
    const z = dir.z;
    // Rolling base terrain.
    let h = s.amplitude * this.base.fbm(x * f, y * f, z * f, s.octaves);
    // Occasional ridges: a Gaussian crest across the zero set of a low-frequency ridge noise,
    // gated by a second mask so only some regions get ridges. Crest width/frequency are kept
    // broad so the curvature stays low enough for the render mesh to follow the function within
    // the 0.12 m ground-error budget (verified by tests/unit/terrain.test.ts).
    const rf = s.ridgeFrequency * fs;
    const rn = this.ridge.noise(x * rf + 11.3, y * rf - 4.1, z * rf + 7.9);
    const ridgeShape = Math.exp((-rn * rn) / (2 * s.ridgeWidth * s.ridgeWidth));
    const mf = 0.9 * fs;
    const gate = smoothstep(s.ridgeRarity, s.ridgeRarity + 0.3, this.ridgeMask.noise(x * mf - 3.3, y * mf + 8.8, z * mf + 1.7) * 0.5 + 0.5);
    h += s.ridgeAmplitude * ridgeShape * gate;
    // Basalt terracing: smooth staircase that keeps the function C1.
    if (s.terrace > 0 && s.terraceStep > 0) {
      const k = (2 * Math.PI) / s.terraceStep;
      h -= (s.terrace * Math.sin(k * h)) / k;
    }
    // Soft upper limit (ridges up to ridgeMax) and soft lower limit.
    if (h > 0) h = s.ridgeMax * Math.tanh(h / s.ridgeMax);
    else if (s.amplitude > 0) h = -s.amplitude * 1.15 * Math.tanh(-h / (s.amplitude * 1.15));
    return h;
  }

  /** Terrain height in metres relative to `radius` (masks applied). */
  height(dir: ReadonlyV3): number {
    let h = this.rawHeight(dir);
    const masks = this.resolved;
    for (let i = 0; i < masks.length; i++) {
      const m = masks[i] as ResolvedMask;
      const c = dir.x * m.dir.x + dir.y * m.dir.y + dir.z * m.dir.z;
      if (c <= m.cosOuter) continue;
      const ang = Math.acos(clamp(c, -1, 1));
      const w = 1 - smoothstep(m.coreAngle, m.outerAngle, ang);
      h = h + (m.height - h) * w;
    }
    return h;
  }

  /** Distance from the planet centre to the surface along unit `dir` (metres). */
  surfaceRadius(dir: ReadonlyV3): number {
    return this.radius + this.height(dir);
  }

  /** Surface point (planet-local) along unit `dir`. */
  surfacePoint(dir: ReadonlyV3, out: V3): V3 {
    const r = this.surfaceRadius(dir);
    return set(out, dir.x * r, dir.y * r, dir.z * r);
  }

  /**
   * Outward unit surface normal at unit `dir`, by central finite differences in a local tangent
   * basis (spec §5.2 step 4). The result is basis-independent up to O(eps²), so it does not
   * diverge at poles or seams.
   */
  surfaceNormal(dir: ReadonlyV3, out: V3): V3 {
    const t1 = this.t1;
    const t2 = this.t2;
    tangentBasis(dir, t1, t2);
    const a = NORMAL_EPS_M / this.radius;
    const d = this.d;
    this.sampleOffset(dir, t1, a, d, this.pa);
    this.sampleOffset(dir, t1, -a, d, this.pb);
    this.sampleOffset(dir, t2, a, d, this.pc);
    this.sampleOffset(dir, t2, -a, d, this.pd);
    set(this.e1, this.pa.x - this.pb.x, this.pa.y - this.pb.y, this.pa.z - this.pb.z);
    set(this.e2, this.pc.x - this.pd.x, this.pc.y - this.pd.y, this.pc.z - this.pd.z);
    cross(out, this.e1, this.e2);
    normalize(out, out, dir);
    if (out.x * dir.x + out.y * dir.y + out.z * dir.z < 0) set(out, -out.x, -out.y, -out.z);
    return out;
  }

  /**
   * Surface normal smoothed over a footprint: central height differences at ±`scale` metres in a
   * pole-safe tangent basis. This is the slope a character-sized body (or a nav edge) experiences;
   * the raw `surfaceNormal` (5 cm) also sees narrow terrace faces a capsule simply rides over.
   * Shared by the player controller's walkability test and the navigation edge check so they agree.
   */
  footprintNormal(dir: ReadonlyV3, scale: number, out: V3): V3 {
    tangentBasis(dir, this.fpT1, this.fpT2);
    const k = scale / this.radius;
    const h = (a: number, b: number): number => {
      set(this.fpQ, dir.x + (this.fpT1.x * a + this.fpT2.x * b) * k, dir.y + (this.fpT1.y * a + this.fpT2.y * b) * k, dir.z + (this.fpT1.z * a + this.fpT2.z * b) * k);
      normalize(this.fpQ, this.fpQ);
      return this.surfaceRadius(this.fpQ);
    };
    const g1 = (h(1, 0) - h(-1, 0)) / (2 * scale);
    const g2 = (h(0, 1) - h(0, -1)) / (2 * scale);
    set(out, dir.x - this.fpT1.x * g1 - this.fpT2.x * g2, dir.y - this.fpT1.y * g1 - this.fpT2.y * g2, dir.z - this.fpT1.z * g1 - this.fpT2.z * g2);
    return normalize(out, out, dir);
  }

  /** Footprint slope in degrees (see `footprintNormal`). */
  footprintSlopeDeg(dir: ReadonlyV3, scale: number, scratch: V3 = v3()): number {
    this.footprintNormal(dir, scale, scratch);
    const c = clamp(scratch.x * dir.x + scratch.y * dir.y + scratch.z * dir.z, -1, 1);
    return (Math.acos(c) * 180) / Math.PI;
  }

  /**
   * Slope in degrees at `dir` (0 = flat relative to radial up).
   */
  slopeDeg(dir: ReadonlyV3, scratch: V3 = v3()): number {
    this.surfaceNormal(dir, scratch);
    const c = clamp(scratch.x * dir.x + scratch.y * dir.y + scratch.z * dir.z, -1, 1);
    return (Math.acos(c) * 180) / Math.PI;
  }

  /**
   * Signed radial height of planet-local point `p` above the surface (negative = below).
   * `dirOut` receives the unit direction of p.
   */
  heightAbove(p: ReadonlyV3, dirOut: V3): number {
    const l = Math.sqrt(p.x * p.x + p.y * p.y + p.z * p.z);
    if (l < 1e-9) {
      set(dirOut, 0, 1, 0);
      return -this.surfaceRadius(dirOut);
    }
    set(dirOut, p.x / l, p.y / l, p.z / l);
    return l - this.surfaceRadius(dirOut);
  }

  private sampleOffset(dir: ReadonlyV3, t: ReadonlyV3, ang: number, scratch: V3, out: V3): void {
    set(scratch, dir.x + t.x * ang, dir.y + t.y * ang, dir.z + t.z * ang);
    normalize(scratch, scratch);
    this.surfacePoint(scratch, out);
  }
}
