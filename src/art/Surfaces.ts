/**
 * Shared surface definitions (chunk 17 render audit): ONE table of PBR response per surface
 * class, applied to every StandardMaterial the game creates (world props, terrain, creatures,
 * heart, title scene, debris, network strands, FX orbs, viewmodel). Before chunk 17 each module
 * set its own gloss (0.16 … 0.8) at full dielectric specularity, lit by FOUR directional lights
 * of which two (sun key, sun rim) produced highlights: wide hot speculars on stalks, caps and
 * creature bodies read as "shiny plastic primitives", and every class shared the same F0, so
 * rock, wax, chitin and crystal were told apart by colour only.
 *
 * Model (metalness workflow, no environment map — the game has no reflections, so specular comes
 * from the key light only; the rim light no longer adds specular, see `Lighting`):
 *  - `gloss` sets the highlight size, `specularity` scales the dielectric F0 (0.04 × factor), so
 *    rough mineral surfaces stay matte, waxy caps get a soft sheen, chitin a tighter one, and
 *    crystals / lenses keep the only crisp highlights;
 *  - metalness stays ~0 everywhere except the viewmodel's bare metal (no env map: metals would
 *    render black), which is why that value is low and capped.
 */
import { Color, type StandardMaterial } from 'playcanvas';
import { installDetail, type SurfaceDetail } from './ShaderDetail';

export interface SurfaceDef {
  readonly gloss: number;
  /** Dielectric specularity multiplier (F0 = 0.04 × this). */
  readonly specularity: number;
  readonly metalness: number;
}

export const SURFACES = {
  /** Basalt ground: matte, faint grazing sheen only. */
  terrain: { gloss: 0.12, specularity: 0.22, metalness: 0 },
  /** Rock, stems, roots, bone: rough mineral / dry organic. */
  rock: { gloss: 0.2, specularity: 0.35, metalness: 0 },
  /** Fungus caps, flesh: soft waxy sheen. */
  waxy: { gloss: 0.42, specularity: 0.5, metalness: 0 },
  /** Crystals, gills, glowing tips: the only crisp highlights in the world. */
  crystal: { gloss: 0.68, specularity: 0.9, metalness: 0 },
  /** Creature chitin / flesh (one material per species): satin. */
  creature: { gloss: 0.4, specularity: 0.55, metalness: 0 },
  /** Heart membrane / organic glow shells. */
  membrane: { gloss: 0.5, specularity: 0.6, metalness: 0 },
  /** Asteroid debris and distant rock. */
  debris: { gloss: 0.18, specularity: 0.3, metalness: 0 },
  /** Mycelium strands / veins. */
  strand: { gloss: 0.32, specularity: 0.4, metalness: 0 },
  /** FX orbs / pods (small, emissive). */
  orb: { gloss: 0.55, specularity: 0.6, metalness: 0 },
  /** Viewmodel painted panels, rubber grips, sleeves. */
  paint: { gloss: 0.42, specularity: 0.55, metalness: 0 },
  fabric: { gloss: 0.18, specularity: 0.3, metalness: 0 },
  /** Viewmodel bare metal (no env map → low metalness, satin). */
  metal: { gloss: 0.5, specularity: 0.8, metalness: 0.22 },
  /** Lenses, screens, glowing strips. */
  glass: { gloss: 0.72, specularity: 0.9, metalness: 0 },
  /** Industrial props (terminal, shuttle, beacon, device): painted metal. */
  industrial: { gloss: 0.38, specularity: 0.6, metalness: 0.1 },
} as const satisfies Record<string, SurfaceDef>;

export type SurfaceName = keyof typeof SURFACES;

const WHITE = new Color(1, 1, 1);

/**
 * Chunk 18: the shader-generated detail class of each surface (art/ShaderDetail.ts). Custom
 * `SurfaceDef` objects (one-off materials) get the haze only.
 */
const DETAIL_CLASS: Readonly<Record<SurfaceName, SurfaceDetail>> = {
  terrain: 'terrain', rock: 'rock', debris: 'rock', waxy: 'waxy', crystal: 'crystal', creature: 'creature',
  membrane: 'base', strand: 'base', orb: 'base', paint: 'base', fabric: 'base', metal: 'base', glass: 'base', industrial: 'base',
};

/**
 * Apply a surface class to a material (metalness workflow + specularity factor) and, since chunk
 * 18, that class's shader-generated detail (`ShaderDetail.installDetail`).
 */
export function applySurface(m: StandardMaterial, surface: SurfaceName | SurfaceDef): void {
  const s: SurfaceDef = typeof surface === 'string' ? SURFACES[surface] : surface;
  installDetail(m, typeof surface === 'string' ? DETAIL_CLASS[surface] : 'base');
  m.useMetalness = true;
  m.metalness = s.metalness;
  m.gloss = s.gloss;
  m.useMetalnessSpecularColor = true;
  m.specular = WHITE;
  m.specularityFactor = s.specularity;
}
