/**
 * Seeded 3D simplex noise (after Stefan Gustavson's public-domain reference implementation),
 * evaluated on unit-sphere directions so terrain has no UV seams, cube-face seams or pole
 * singularities: the field is a smooth function of 3D position, not of latitude/longitude.
 */
import { Rng } from './seededRandom';

const GRAD3: readonly number[] = [
  1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0,
  1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1,
  0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1,
];

const F3 = 1 / 3;
const G3 = 1 / 6;

export class SimplexNoise3 {
  private readonly perm = new Uint8Array(512);
  private readonly permMod12 = new Uint8Array(512);

  constructor(seed: number) {
    const rng = new Rng(seed);
    const p: number[] = [];
    for (let i = 0; i < 256; i++) p.push(i);
    rng.shuffle(p);
    for (let i = 0; i < 512; i++) {
      const v = p[i & 255] as number;
      this.perm[i] = v;
      this.permMod12[i] = v % 12;
    }
  }

  /** Noise in approximately [-1, 1]. */
  noise(xin: number, yin: number, zin: number): number {
    const perm = this.perm;
    const pm = this.permMod12;
    const s = (xin + yin + zin) * F3;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const k = Math.floor(zin + s);
    const t = (i + j + k) * G3;
    const x0 = xin - (i - t);
    const y0 = yin - (j - t);
    const z0 = zin - (k - t);
    let i1: number, j1: number, k1: number, i2: number, j2: number, k2: number;
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
      else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
      else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
    } else {
      if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
      else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
      else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
    }
    const x1 = x0 - i1 + G3;
    const y1 = y0 - j1 + G3;
    const z1 = z0 - k1 + G3;
    const x2 = x0 - i2 + 2 * G3;
    const y2 = y0 - j2 + 2 * G3;
    const z2 = z0 - k2 + 2 * G3;
    const x3 = x0 - 1 + 3 * G3;
    const y3 = y0 - 1 + 3 * G3;
    const z3 = z0 - 1 + 3 * G3;
    const ii = i & 255;
    const jj = j & 255;
    const kk = k & 255;
    let n = 0;
    let t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
    if (t0 > 0) {
      const g = (pm[ii + (perm[jj + (perm[kk] as number)] as number)] as number) * 3;
      t0 *= t0;
      n += t0 * t0 * ((GRAD3[g] as number) * x0 + (GRAD3[g + 1] as number) * y0 + (GRAD3[g + 2] as number) * z0);
    }
    let t1 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
    if (t1 > 0) {
      const g = (pm[ii + i1 + (perm[jj + j1 + (perm[kk + k1] as number)] as number)] as number) * 3;
      t1 *= t1;
      n += t1 * t1 * ((GRAD3[g] as number) * x1 + (GRAD3[g + 1] as number) * y1 + (GRAD3[g + 2] as number) * z1);
    }
    let t2 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
    if (t2 > 0) {
      const g = (pm[ii + i2 + (perm[jj + j2 + (perm[kk + k2] as number)] as number)] as number) * 3;
      t2 *= t2;
      n += t2 * t2 * ((GRAD3[g] as number) * x2 + (GRAD3[g + 1] as number) * y2 + (GRAD3[g + 2] as number) * z2);
    }
    let t3 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
    if (t3 > 0) {
      const g = (pm[ii + 1 + (perm[jj + 1 + (perm[kk + 1] as number)] as number)] as number) * 3;
      t3 *= t3;
      n += t3 * t3 * ((GRAD3[g] as number) * x3 + (GRAD3[g + 1] as number) * y3 + (GRAD3[g + 2] as number) * z3);
    }
    return 32 * n;
  }

  /** Fractal sum, normalised back to roughly [-1, 1]. */
  fbm(x: number, y: number, z: number, octaves: number, lacunarity = 2.03, gain = 0.5): number {
    let sum = 0;
    let amp = 1;
    let norm = 0;
    let f = 1;
    for (let o = 0; o < octaves; o++) {
      sum += amp * this.noise(x * f + o * 17.31, y * f - o * 9.17, z * f + o * 3.77);
      norm += amp;
      amp *= gain;
      f *= lacunarity;
    }
    return sum / norm;
  }
}

/** Hermite smoothstep clamped to [0, 1]. */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}
