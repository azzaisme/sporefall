/**
 * Pure (GPU-free) helpers for distant world views: low-LOD frequency per radius and the CPU
 * merge of a world's landmark props (solid clusters incl. heart rings, pad springcaps) into one
 * planet-local mesh per material class, so a distant world costs 2–4 draw calls.
 */
import type { MaterialClass } from '../art/ProceduralModels';
import { planetLodLow, type MeshData } from './PlanetGeometry';
import type { PlanetSurvey } from './Planet';
import type { PropInstance } from './Placement';

/** Low-LOD geodesic frequency for a radius (11 → 2,420 tris; 12 → 2,880 for the big worlds). */
export function distantLodFrequency(radius: number): number {
  const f = planetLodLow();
  return radius >= 21.5 ? f + 1 : f;
}

/**
 * Mid-LOD frequency used while a distant world is close to the camera (a neighbour seen from the
 * active world, < `MID_LOD_DISTANCE`): ~7–9k triangles so a 20° disc does not read as coarse facets.
 */
export function midLodFrequency(radius: number): number {
  // Chunk 17: never coarser than the far LOD. On High the far LOD is f = 20 while this was a fixed
  // 19, so a neighbour world got COARSER as the camera approached it; the mid LOD now keeps the
  // base ratio (19 : 11) to the detail level's far frequency (base 19, High 35).
  const f = Math.max(19, Math.round(planetLodLow() * (19 / 11)));
  return Math.round(f * Math.max(1, radius / 20));
}

/** Camera–centre distance below which a distant world uses its mid LOD (metres). */
export const MID_LOD_DISTANCE = 175;

/** Props that read from orbit: solid landmark clusters (incl. heart rings) and pad springcaps. */
export function isLandmark(p: PropInstance): boolean {
  return p.category === 'cluster' || p.category === 'springcap';
}

/**
 * Merge every landmark prop's geometry of one material class into a single planet-local mesh.
 * Returns null when the class has no geometry on this world.
 */
export function mergeLandmarks(planet: PlanetSurvey, cls: MaterialClass): MeshData | null {
  const props = planet.layout.props.filter(isLandmark);
  const parts: { data: MeshData; prop: PropInstance }[] = [];
  let vCount = 0;
  let iCount = 0;
  const cache = new Map<string, MeshData | null>();
  for (const prop of props) {
    let data = cache.get(prop.model);
    if (data === undefined) {
      const b = planet.catalog.get(prop.model)?.parts[cls];
      data = b && b.triangleCount > 0 ? b.build() : null;
      cache.set(prop.model, data);
    }
    if (!data) continue;
    parts.push({ data, prop });
    vCount += data.positions.length / 3;
    iCount += data.indices.length;
  }
  if (parts.length === 0) return null;
  const positions = new Float32Array(vCount * 3);
  const normals = new Float32Array(vCount * 3);
  const colors = new Uint8Array(vCount * 4);
  const indices = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
  let vo = 0;
  let io = 0;
  for (const { data, prop } of parts) {
    const f = prop.frame;
    const s = prop.scale;
    const P = data.positions;
    const N = data.normals;
    const n = P.length / 3;
    for (let i = 0; i < n; i++) {
      const x = P[i * 3] as number, y = P[i * 3 + 1] as number, z = P[i * 3 + 2] as number;
      const k = (vo + i) * 3;
      positions[k] = prop.position.x + (f.right.x * x + f.up.x * y + f.forward.x * z) * s;
      positions[k + 1] = prop.position.y + (f.right.y * x + f.up.y * y + f.forward.y * z) * s;
      positions[k + 2] = prop.position.z + (f.right.z * x + f.up.z * y + f.forward.z * z) * s;
      const nx = N[i * 3] as number, ny = N[i * 3 + 1] as number, nz = N[i * 3 + 2] as number;
      normals[k] = f.right.x * nx + f.up.x * ny + f.forward.x * nz;
      normals[k + 1] = f.right.y * nx + f.up.y * ny + f.forward.y * nz;
      normals[k + 2] = f.right.z * nx + f.up.z * ny + f.forward.z * nz;
    }
    colors.set(data.colors, vo * 4);
    for (let i = 0; i < data.indices.length; i++) indices[io + i] = (data.indices[i] as number) + vo;
    vo += n;
    io += data.indices.length;
  }
  return { positions, normals, colors, indices };
}

