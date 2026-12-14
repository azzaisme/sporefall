/**
 * Pure planet surface geometry (spec §5.2 step 3): a spherified cube whose vertices are displaced
 * by the exact `TerrainSampler.surfaceRadius` function. GPU-free so it is unit-testable; the
 * PlayCanvas adapter lives in `PlanetMesh.ts`.
 *
 * - Each of the 6 faces is an (n+1)² vertex grid mapped through the equal-area-ish "tan warp"
 *   so cells are close to uniform size across a face.
 * - Vertices on shared cube edges are computed from the same direction on both faces, so their
 *   positions and normals are bit-identical → no cracks and no visible seams. Normals come from
 *   `surfaceNormal`, not from per-face triangle averaging, for the same reason.
 * - No UV coordinates are used (vertex colours carry the strata), so there is no UV seam.
 * - The production mesh is a geodesic sphere (`buildPlanetGeometry`); the cube-sphere builder is
 *   kept for comparison tests. High LOD (frequency 32 at 18 m → 20,480 tris, scaled with radius
 *   so the edge length — and therefore the ground error — stays constant) and low LOD
 *   (frequency 11 → 2,420 tris) sample the same function, so their silhouettes match.
 */
import { DETAIL, GEO_AUDIT } from '../art/Detail';
import type { StrataPalette } from '../config/biomes';
import { SimplexNoise3, smoothstep, clamp } from '../math/noise';
import { deriveSeed } from '../math/seededRandom';
import { normalize, set, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { TerrainSampler } from './TerrainSampler';

export interface MeshData {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  /** RGBA 0..255 (alpha = emissive mask for materials that use it). */
  readonly colors: Uint8Array;
  readonly indices: Uint16Array | Uint32Array;
}

/** Visual-only fine relief (≤ ±`DETAIL.microRelief` m; 0 at the base detail level). */
function microRelief(n: SimplexNoise3, d: ReadonlyV3, radius: number): number {
  const amp = DETAIL.microRelief;
  if (amp <= 0) return 0;
  const f = radius * 0.55;
  const a = n.noise(d.x * f, d.y * f, d.z * f);
  const b = n.noise(d.x * f * 2.3 + 7.1, d.y * f * 2.3 - 3.3, d.z * f * 2.3 + 1.9);
  return amp * (a * 0.65 + b * 0.35);
}

/** Geodesic frequency of the active (high) LOD for an 18 m planet. */
export const PLANET_LOD_HIGH = 32;
/** Geodesic frequency of the distant (low) LOD. */
export const PLANET_LOD_LOW = 11;

/** High-LOD frequency for a planet radius at the current detail level (base: ~0.7 m edges, high: ~0.35 m). */
export function highLodFrequency(radius: number): number {
  const f = DETAIL.terrainHigh;
  return Math.max(f, Math.ceil((f * radius) / 18));
}

/** Distant (low) LOD frequency at the current detail level (base = `PLANET_LOD_LOW`). */
export function planetLodLow(): number {
  return DETAIL.terrainLow;
}

export function geodesicTriangleCount(f: number): number {
  return 20 * f * f;
}

/** Cube face (0..5) + face coordinates (a, b in [-1, 1]) → unit direction (tan-warped). */
export function cubeFaceDirection(face: number, a: number, b: number, out: V3): V3 {
  const q = Math.PI / 4;
  const u = Math.tan(a * q);
  const w = Math.tan(b * q);
  switch (face) {
    case 0: set(out, 1, w, -u); break; // +X
    case 1: set(out, -1, w, u); break; // -X
    case 2: set(out, u, 1, -w); break; // +Y
    case 3: set(out, u, -1, w); break; // -Y
    case 4: set(out, u, w, 1); break; // +Z
    default: set(out, -u, w, -1); break; // -Z
  }
  return normalize(out, out);
}

export function triangleCount(n: number): number {
  return 6 * n * n * 2;
}

function hexRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/**
 * Basalt strata colouring: height bands with alternating layer tint, darker cliffs on steep
 * slopes, sparse mineral flecks and moss/spore patches on flat low ground. Deterministic per seed.
 */
export class StrataColorizer {
  private readonly low: [number, number, number];
  private readonly high: [number, number, number];
  private readonly band: [number, number, number];
  private readonly cliff: [number, number, number];
  private readonly fleck: [number, number, number];
  private readonly moss: [number, number, number];
  private readonly noise: SimplexNoise3;

  constructor(palette: StrataPalette, seed: number, private readonly sampler: TerrainSampler) {
    this.low = hexRgb(palette.low);
    this.high = hexRgb(palette.high);
    this.band = hexRgb(palette.band);
    this.cliff = hexRgb(palette.cliff);
    this.fleck = hexRgb(palette.fleck);
    this.moss = hexRgb(palette.moss);
    this.noise = new SimplexNoise3(deriveSeed(seed, 'strata'));
  }

  /** Write RGBA for a surface sample into `out` at `offset`. */
  color(dir: ReadonlyV3, height: number, normal: ReadonlyV3, out: Uint8Array, offset: number): void {
    const s = this.sampler.shape;
    const slope = 1 - clamp(normal.x * dir.x + normal.y * dir.y + normal.z * dir.z, 0, 1); // 0 flat
    const n1 = this.noise.noise(dir.x * 5, dir.y * 5, dir.z * 5);
    const n2 = this.noise.noise(dir.x * 31 + 5, dir.y * 31 - 2, dir.z * 31 + 9);
    // Height gradient low → high.
    const t = smoothstep(-s.amplitude, s.ridgeMax * 0.9, height + n1 * 0.25);
    // Broad light/dark slate patches independent of height (reads on flat ground too).
    const patch = 0.82 + smoothstep(-0.45, 0.45, this.noise.noise(dir.x * 2.6 + 3, dir.y * 2.6 - 7, dir.z * 2.6 + 1)) * 0.3;
    let r = (this.low[0] + (this.high[0] - this.low[0]) * t) * patch;
    let g = (this.low[1] + (this.high[1] - this.low[1]) * t) * patch;
    let b = (this.low[2] + (this.high[2] - this.low[2]) * t) * patch;
    // Strata bands: alternating layers following height, warped slightly by noise.
    const layer = Math.sin(((height + n1 * 0.18) / Math.max(0.2, s.terraceStep)) * Math.PI);
    const bandW = smoothstep(0.2, 0.6, layer) * 0.75;
    r += (this.band[0] - r) * bandW;
    g += (this.band[1] - g) * bandW;
    b += (this.band[2] - b) * bandW;
    // Cliffs / steep faces darken.
    const cliffW = smoothstep(0.08, 0.3, slope);
    r += (this.cliff[0] - r) * cliffW;
    g += (this.cliff[1] - g) * cliffW;
    b += (this.cliff[2] - b) * cliffW;
    // Moss / spore patches on flat, low ground.
    const mossW = smoothstep(0.3, 0.7, n1) * (1 - cliffW) * smoothstep(0.6, -0.2, height) * 0.3;
    r += (this.moss[0] - r) * mossW;
    g += (this.moss[1] - g) * mossW;
    b += (this.moss[2] - b) * mossW;
    // Mineral flecks: rare bright specks.
    const fleckW = smoothstep(0.85, 0.97, n2) * 0.08;
    r += (this.fleck[0] - r) * fleckW;
    g += (this.fleck[1] - g) * fleckW;
    b += (this.fleck[2] - b) * fleckW;
    // Subtle per-vertex value jitter avoids banding.
    const j = 1 + n2 * 0.05;
    out[offset] = clamp(Math.round(r * j), 0, 255);
    out[offset + 1] = clamp(Math.round(g * j), 0, 255);
    out[offset + 2] = clamp(Math.round(b * j), 0, 255);
    out[offset + 3] = 255;
  }
}

/** Build the displaced cube-sphere for `n` subdivisions per face edge. */
export function buildCubeSphereGeometry(sampler: TerrainSampler, palette: StrataPalette, n: number): MeshData {
  const verts = 6 * (n + 1) * (n + 1);
  const dirs = new Float32Array(verts * 3);
  const indices = verts > 65535 ? new Uint32Array(triangleCount(n) * 3) : new Uint16Array(triangleCount(n) * 3);
  const dir = v3();
  let vi = 0;
  let ii = 0;
  for (let face = 0; face < 6; face++) {
    const base = vi;
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        cubeFaceDirection(face, (i / n) * 2 - 1, (j / n) * 2 - 1, dir);
        dirs[vi * 3] = dir.x;
        dirs[vi * 3 + 1] = dir.y;
        dirs[vi * 3 + 2] = dir.z;
        vi++;
      }
    }
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = base + j * (n + 1) + i;
        const b = a + 1;
        const c = a + (n + 1);
        const d = c + 1;
        indices[ii++] = a; indices[ii++] = b; indices[ii++] = d;
        indices[ii++] = a; indices[ii++] = d; indices[ii++] = c;
      }
    }
  }
  return displace(sampler, palette, dirs, indices);
}

/**
 * Build the displaced geodesic sphere (subdivided icosahedron, frequency `f`: 20·f² triangles).
 * Near-equilateral triangles keep the piecewise-linear render surface within the 0.12 m ground
 * error budget with fewer triangles than a cube-sphere (no long cell diagonals). Vertices on
 * shared icosahedron edges are de-duplicated, so the mesh is watertight with no seams.
 */
export function buildPlanetGeometry(sampler: TerrainSampler, palette: StrataPalette, f: number): MeshData {
  return drainGeometry(buildPlanetGeometrySteps(sampler, palette, f));
}

/**
 * `buildPlanetGeometry` as a resumable job (spec §14.6: no long frame hitches): yields after about
 * `chunk` vertices / facets of work, so callers can spread a large terrain mesh over several
 * frames. The output is identical to the one-shot build.
 */
export function* buildPlanetGeometrySteps(sampler: TerrainSampler, palette: StrataPalette, f: number, chunk = GEOMETRY_CHUNK): Generator<void, MeshData> {
  const { dirs, indices } = yield* geodesicSphereSteps(f);
  yield;
  return yield* displaceSteps(sampler, palette, dirs, indices.slice(), chunk);
}

/** Vertices / facets per `buildPlanetGeometrySteps` step (≈ 4–8 ms of work in a browser). */
export const GEOMETRY_CHUNK = 1500;

function drainGeometry(gen: Generator<void, MeshData>): MeshData {
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
  }
}

/** Topology is the same for every world of a frequency: built once per `f` and shared (read-only). */
const geodesicCache = new Map<number, { dirs: Float32Array; indices: Uint16Array | Uint32Array }>();

/**
 * Unit-sphere geodesic directions + triangle indices (outward wound). Cached per frequency: the
 * returned arrays are shared — callers must copy `indices` before mutating them.
 */
export function geodesicSphere(f: number): { readonly dirs: Float32Array; readonly indices: Uint16Array | Uint32Array } {
  const gen = geodesicSphereSteps(f);
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
  }
}

/** `geodesicSphere` as a resumable job (one step per icosahedron face when not cached yet). */
export function* geodesicSphereSteps(f: number): Generator<void, { readonly dirs: Float32Array; readonly indices: Uint16Array | Uint32Array }> {
  let g = geodesicCache.get(f);
  if (!g) {
    g = yield* buildGeodesicSphere(f);
    geodesicCache.set(f, g);
  }
  return g;
}

function* buildGeodesicSphere(f: number): Generator<void, { dirs: Float32Array; indices: Uint16Array | Uint32Array }> {
  const t = (1 + Math.sqrt(5)) / 2;
  const ico: [number, number, number][] = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ];
  const faces: [number, number, number][] = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  const keyToIndex = new Map<number, number>();
  const dirList: number[] = [];
  const idx: number[] = [];
  const tmp = v3();
  const corner = (k: number): [number, number, number] => ico[k] as [number, number, number];
  const vertex = (fa: number, fb: number, fc: number, i: number, j: number): number => {
    // Canonical key: integer lattice coordinates over sorted corner ids, so a point on a shared
    // edge/corner maps to the same key from every face.
    const w: [number, number][] = [[fa, f - i - j], [fb, i], [fc, j]];
    const nz = w.filter(([, c]) => c > 0).sort((p, q) => p[0] - q[0]);
    // Numeric form of the sorted (corner, weight) list: each pair is a digit in base 12·(f+1)+1.
    const base = 12 * (f + 1) + 1;
    let key = 0;
    for (const [id, c] of nz) key = key * base + id * (f + 1) + c + 1;
    const found = keyToIndex.get(key);
    if (found !== undefined) return found;
    let x = 0, y = 0, z = 0;
    for (const [id, c] of nz) {
      const p = corner(id);
      x += p[0] * c;
      y += p[1] * c;
      z += p[2] * c;
    }
    normalize(tmp, set(tmp, x, y, z));
    const index = dirList.length / 3;
    dirList.push(tmp.x, tmp.y, tmp.z);
    keyToIndex.set(key, index);
    return index;
  };
  for (const [a, b, c] of faces) {
    if (idx.length > 0) yield;
    for (let j = 0; j < f; j++) {
      for (let i = 0; i < f - j; i++) {
        const v0 = vertex(a, b, c, i, j);
        const v1 = vertex(a, b, c, i + 1, j);
        const v2 = vertex(a, b, c, i, j + 1);
        idx.push(v0, v1, v2);
        if (i + j < f - 1) {
          const v3i = vertex(a, b, c, i + 1, j + 1);
          idx.push(v1, v3i, v2);
        }
      }
    }
  }
  const dirs = new Float32Array(dirList);
  const vertCount = dirs.length / 3;
  const indices = vertCount > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
  orientOutward(dirs, indices);
  return { dirs, indices };
}

/**
 * Displace unit directions by the sampler and colour them. The output is FACETED: every triangle
 * gets its own three vertices with a flat strata colour sampled at the facet centroid and a
 * normal blended between the facet normal and the smooth analytic normal. This gives the
 * stylised low-poly basalt look while vertex POSITIONS stay exactly on the height function.
 */
function displace(sampler: TerrainSampler, palette: StrataPalette, dirs: Float32Array, indices: Uint16Array | Uint32Array): MeshData {
  return drainGeometry(displaceSteps(sampler, palette, dirs, indices, Infinity));
}

function* displaceSteps(sampler: TerrainSampler, palette: StrataPalette, dirs: Float32Array, indices: Uint16Array | Uint32Array, chunk: number): Generator<void, MeshData> {
  const count = dirs.length / 3;
  const vPos = new Float32Array(count * 3);
  const vNrm = new Float32Array(count * 3);
  const colorizer = new StrataColorizer(palette, sampler.seed, sampler);
  const micro = new SimplexNoise3(deriveSeed(sampler.seed, 'micro-relief'));
  const dir = v3();
  const nrm = v3();
  for (let i = 0; i < count; i++) {
    if (i > 0 && i % chunk === 0) yield;
    set(dir, dirs[i * 3] as number, dirs[i * 3 + 1] as number, dirs[i * 3 + 2] as number);
    normalize(dir, dir);
    // Detail pass: fine visual-only relief (≤ ±MICRO_RELIEF m) so the denser mesh shows grain and
    // pebbly bumps; collision / placement still use the analytic height (high detail only; feet sink ≤ 7 cm).
    const r = sampler.surfaceRadius(dir) + microRelief(micro, dir, sampler.radius);
    vPos[i * 3] = dir.x * r;
    vPos[i * 3 + 1] = dir.y * r;
    vPos[i * 3 + 2] = dir.z * r;
    sampler.surfaceNormal(dir, nrm);
    vNrm[i * 3] = nrm.x;
    vNrm[i * 3 + 1] = nrm.y;
    vNrm[i * 3 + 2] = nrm.z;
  }
  // Cavity occlusion (contact AO approximation, spec §12.2): compare each vertex's height with
  // the mean of four neighbours ~1.6 m away along the surface. Hollows and the feet of slopes
  // darken, crests catch a touch more light. Baked once into the vertex colours.
  const cav = new Float32Array(count);
  const R0 = sampler.radius;
  const step = 1.6 / Math.max(4, R0);
  const tA = v3(), tB = v3(), q = v3();
  yield;
  for (let i = 0; i < count; i++) {
    if (i > 0 && i % chunk === 0) yield;
    set(dir, vPos[i * 3] as number, vPos[i * 3 + 1] as number, vPos[i * 3 + 2] as number);
    normalize(dir, dir);
    const h0 = sampler.height(dir);
    set(tA, -dir.z, 0, dir.x);
    if (tA.x * tA.x + tA.z * tA.z < 1e-4) set(tA, 1, 0, 0);
    normalize(tA, tA);
    set(tB, dir.y * tA.z - dir.z * tA.y, dir.z * tA.x - dir.x * tA.z, dir.x * tA.y - dir.y * tA.x);
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      const a = k < 2 ? tA : tB;
      const sg = k % 2 === 0 ? step : -step;
      set(q, dir.x + a.x * sg, dir.y + a.y * sg, dir.z + a.z * sg);
      normalize(q, q);
      sum += sampler.height(q);
    }
    const d = h0 - sum / 4;
    cav[i] = Math.max(0.7, Math.min(1.08, 1 + d * 0.55));
  }
  orientOutward(vPos, indices);
  // Chunk 17: with visual micro-relief (High), the analytic normal ignores the displacement, so
  // the bumps only showed through the facet term. Recompute smooth vertex normals from the
  // displaced mesh (area-weighted face normals over the shared vertices).
  const legacy = __SPOREFALL_TEST_HOOKS__ && !GEO_AUDIT.normals; // QA A/B: pre-chunk-17 terrain
  if (DETAIL.microRelief > 0 && !legacy) {
    vNrm.fill(0);
    for (let t = 0; t < indices.length; t += 3) {
      if (t > 0 && (t / 3) % chunk === 0) yield;
      const ia = indices[t] as number, ib = indices[t + 1] as number, ic = indices[t + 2] as number;
      const e1x = (vPos[ib * 3] as number) - (vPos[ia * 3] as number), e1y = (vPos[ib * 3 + 1] as number) - (vPos[ia * 3 + 1] as number), e1z = (vPos[ib * 3 + 2] as number) - (vPos[ia * 3 + 2] as number);
      const e2x = (vPos[ic * 3] as number) - (vPos[ia * 3] as number), e2y = (vPos[ic * 3 + 1] as number) - (vPos[ia * 3 + 1] as number), e2z = (vPos[ic * 3 + 2] as number) - (vPos[ia * 3 + 2] as number);
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      for (const v of [ia, ib, ic]) {
        vNrm[v * 3] = (vNrm[v * 3] as number) + nx;
        vNrm[v * 3 + 1] = (vNrm[v * 3 + 1] as number) + ny;
        vNrm[v * 3 + 2] = (vNrm[v * 3 + 2] as number) + nz;
      }
    }
    for (let i = 0; i < count; i++) {
      const l = Math.hypot(vNrm[i * 3] as number, vNrm[i * 3 + 1] as number, vNrm[i * 3 + 2] as number) || 1;
      vNrm[i * 3] = (vNrm[i * 3] as number) / l;
      vNrm[i * 3 + 1] = (vNrm[i * 3 + 1] as number) / l;
      vNrm[i * 3 + 2] = (vNrm[i * 3 + 2] as number) / l;
    }
  }
  const grainNoise = new SimplexNoise3(deriveSeed(sampler.seed, 'ground-grain'));
  const triCount = indices.length / 3;
  // Chunk 19 (owner: "the tessellation pattern should be fixed, shade smooth"): every preset now
  // shades the ground SMOOTH — per-VERTEX strata colour, coherent grain and cavity AO shared by
  // the neighbouring triangles, smooth normals (no facet blend, no per-triangle hash) — so no
  // triangle pattern shows. Positions are unchanged (still exactly on the height function).
  const smooth = !legacy;
  const vCol = smooth ? new Float32Array(count * 3) : null;
  if (vCol) {
    const gf0 = sampler.radius * 0.9;
    const vc = new Uint8Array(4);
    for (let i = 0; i < count; i++) {
      if (i > 0 && i % chunk === 0) yield;
      set(dir, vPos[i * 3] as number, vPos[i * 3 + 1] as number, vPos[i * 3 + 2] as number);
      normalize(dir, dir);
      set(nrm, vNrm[i * 3] as number, vNrm[i * 3 + 1] as number, vNrm[i * 3 + 2] as number);
      colorizer.color(dir, sampler.height(dir), nrm, vc, 0);
      const coherent = grainNoise.noise(dir.x * gf0, dir.y * gf0, dir.z * gf0) * 0.7 + grainNoise.noise(dir.x * gf0 * 2.7 + 3.1, dir.y * gf0 * 2.7, dir.z * gf0 * 2.7 - 1.7) * 0.3;
      const k = (1 + DETAIL.groundGrain * coherent) * (cav[i] as number) * DETAIL.groundShade;
      vCol[i * 3] = (vc[0] as number) * k;
      vCol[i * 3 + 1] = (vc[1] as number) * k;
      vCol[i * 3 + 2] = (vc[2] as number) * k;
    }
  }
  const outCount = triCount * 3;
  const positions = new Float32Array(outCount * 3);
  const normals = new Float32Array(outCount * 3);
  const colors = new Uint8Array(outCount * 4);
  const outIdx = outCount > 65535 ? new Uint32Array(outCount) : new Uint16Array(outCount);
  const fc = new Uint8Array(4);
  const high = DETAIL.microRelief > 0;
  const FACET = legacy ? (high ? 0.55 : DETAIL.facet) : 0;
  for (let t = 0; t < triCount; t++) {
    if (t > 0 && t % chunk === 0) yield;
    const ia = indices[t * 3] as number;
    const ib = indices[t * 3 + 1] as number;
    const ic = indices[t * 3 + 2] as number;
    const ax = vPos[ia * 3] as number, ay = vPos[ia * 3 + 1] as number, az = vPos[ia * 3 + 2] as number;
    const bx = vPos[ib * 3] as number, by = vPos[ib * 3 + 1] as number, bz = vPos[ib * 3 + 2] as number;
    const cx = vPos[ic * 3] as number, cy = vPos[ic * 3 + 1] as number, cz = vPos[ic * 3 + 2] as number;
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let fx = e1y * e2z - e1z * e2y, fy = e1z * e2x - e1x * e2z, fz = e1x * e2y - e1y * e2x;
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;
    // Facet colour from the centroid.
    set(dir, (ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3);
    normalize(dir, dir);
    set(nrm, fx, fy, fz);
    if (!vCol) colorizer.color(dir, sampler.height(dir), nrm, fc, 0);
    // Value grain (chunk 17): spatially COHERENT noise at the facet centroid (≈ 1.1 m patches plus
    // a finer octave) plus a small per-facet hash, instead of a pure per-triangle hash that turned
    // the dense High mesh into salt-and-pepper noise. Low-poly facets still differ slightly.
    const hsh = Math.sin(t * 12.9898 + sampler.seed * 0.000013) * 43758.5453;
    const ao = ((cav[ia] as number) + (cav[ib] as number) + (cav[ic] as number)) / 3;
    const grain = DETAIL.groundGrain;
    const gf = sampler.radius * 0.9;
    const coherent = grainNoise.noise(dir.x * gf, dir.y * gf, dir.z * gf) * 0.7 + grainNoise.noise(dir.x * gf * 2.7 + 3.1, dir.y * gf * 2.7, dir.z * gf * 2.7 - 1.7) * 0.3;
    const jit = legacy
      ? (1 - (high ? 0.26 : grain) / 2 + (hsh - Math.floor(hsh)) * (high ? 0.26 : grain)) * ao * (high ? 0.74 : DETAIL.groundShade)
      : (1 + grain * (coherent * 0.8 + (hsh - Math.floor(hsh) - 0.5) * 0.4)) * ao * DETAIL.groundShade;
    const corners = [ia, ib, ic];
    for (let k = 0; k < 3; k++) {
      const src = corners[k] as number;
      const o = t * 3 + k;
      positions[o * 3] = vPos[src * 3] as number;
      positions[o * 3 + 1] = vPos[src * 3 + 1] as number;
      positions[o * 3 + 2] = vPos[src * 3 + 2] as number;
      let nx = (vNrm[src * 3] as number) * (1 - FACET) + fx * FACET;
      let ny = (vNrm[src * 3 + 1] as number) * (1 - FACET) + fy * FACET;
      let nz = (vNrm[src * 3 + 2] as number) * (1 - FACET) + fz * FACET;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      normals[o * 3] = nx;
      normals[o * 3 + 1] = ny;
      normals[o * 3 + 2] = nz;
      if (vCol) {
        colors[o * 4] = Math.min(255, Math.round(vCol[src * 3] as number));
        colors[o * 4 + 1] = Math.min(255, Math.round(vCol[src * 3 + 1] as number));
        colors[o * 4 + 2] = Math.min(255, Math.round(vCol[src * 3 + 2] as number));
      } else {
        colors[o * 4] = Math.min(255, Math.round((fc[0] as number) * jit));
        colors[o * 4 + 1] = Math.min(255, Math.round((fc[1] as number) * jit));
        colors[o * 4 + 2] = Math.min(255, Math.round((fc[2] as number) * jit));
      }
      colors[o * 4 + 3] = 255;
      outIdx[o] = o;
    }
  }
  return { positions, normals, colors, indices: outIdx };
}

export function orientOutward(p: Float32Array, idx: Uint16Array | Uint32Array): void {
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] as number;
    const b = idx[t + 1] as number;
    const c = idx[t + 2] as number;
    const ax = p[a * 3] as number, ay = p[a * 3 + 1] as number, az = p[a * 3 + 2] as number;
    const e1x = (p[b * 3] as number) - ax, e1y = (p[b * 3 + 1] as number) - ay, e1z = (p[b * 3 + 2] as number) - az;
    const e2x = (p[c * 3] as number) - ax, e2y = (p[c * 3 + 1] as number) - ay, e2z = (p[c * 3 + 2] as number) - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    if (nx * ax + ny * ay + nz * az < 0) {
      idx[t + 1] = c;
      idx[t + 2] = b;
    }
  }
}
