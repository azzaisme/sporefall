/**
 * MaterialLibrary — the shared StandardMaterial set for one world (spec §12.2): PBR-ish lit
 * materials driven by sRGB vertex colours, so procedural geometry carries its own palette.
 *  - terrain: rough faceted basalt (strata palette baked into vertex colours),
 *  - matte:   rock and stems,
 *  - waxy:    fungus caps (slight sheen),
 *  - glow:    crystals, gills, sprout tips, springcap rings (vertex colour also emits).
 *
 * Chunk 16a: matte and waxy are lit surfaces with a per-vertex EMISSIVE MASK — vertex alpha
 * (0..1) scales an emission of the vertex colour itself (`maskedEmissive`). Fungal veins over
 * rock, glowing cap rims/spots and translucent-looking stalks therefore live in the same
 * instanced draw as the surface they grow on (no extra draw calls); alpha 0 is plain lit.
 */
import { Color, SHADERLANGUAGE_GLSL, SHADERLANGUAGE_WGSL, StandardMaterial } from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import type { Biome } from '../config/biomes';
import type { MaterialClass } from './ProceduralModels';
import { applySurface, type SurfaceName } from './Surfaces';
import { setPlanetUniform } from './ShaderDetail';

export interface WorldMaterials {
  readonly terrain: StandardMaterial;
  readonly byClass: Readonly<Record<MaterialClass, StandardMaterial>>;
}

const MASKED_EMISSIVE_GLSL = `
uniform float material_emissiveIntensity;
void getEmission() {
    dEmission = vVertexColor.rgb * saturate(vVertexColor.a) * material_emissiveIntensity;
#ifdef SF_EXTRA_EMISSION
    dEmission += sfExtraEmission();
#endif
}
`;
const MASKED_EMISSIVE_WGSL = `
uniform material_emissiveIntensity: f32;
fn getEmission() {
    dEmission = vVertexColor.rgb * saturate(vVertexColor.a) * uniform.material_emissiveIntensity;
}
`;

/**
 * Lit vertex-colour material whose emission is `vertexColour.rgb × vertexColour.a × intensity`
 * (vertex alpha = emissive mask). Requires `diffuseVertexColor` (provides the varying).
 */
export function maskedEmissive(m: StandardMaterial, intensity: number): void {
  m.emissive = new Color(1, 1, 1);
  m.emissiveIntensity = intensity;
  m.getShaderChunks(SHADERLANGUAGE_GLSL).set('emissivePS', MASKED_EMISSIVE_GLSL);
  m.getShaderChunks(SHADERLANGUAGE_WGSL).set('emissivePS', MASKED_EMISSIVE_WGSL);
}

function vcMaterial(name: string, surface: SurfaceName, scope: ResourceScope): StandardMaterial {
  const m = new StandardMaterial();
  m.name = name;
  m.diffuse = new Color(1, 1, 1);
  m.diffuseVertexColor = true;
  m.vertexColorGamma = true;
  applySurface(m, surface);
  scope.own(m);
  return m;
}

/** Emission strength of the glow class (crystals, gills, sprout tips). */
export const GLOW_INTENSITY = 0.85;
/** Emission strength of masked veins / rims / stalks on matte and waxy surfaces. */
export const MASK_INTENSITY = 1.6;

/**
 * `planet` (chunk 18): the world's centre and radius for the shader detail (planet-up dust, rock
 * strata). Shared materials (distant views) set it per mesh instance instead.
 */
export function createWorldMaterials(biome: Biome, scope: ResourceScope, planet?: { center: { x: number; y: number; z: number }; radius: number }): WorldMaterials {
  const terrain = vcMaterial('terrain', 'terrain', scope);
  terrain.update();
  void biome;

  const matte = vcMaterial('prop-matte', 'rock', scope);
  maskedEmissive(matte, MASK_INTENSITY);
  matte.update();
  const waxy = vcMaterial('prop-waxy', 'waxy', scope);
  maskedEmissive(waxy, MASK_INTENSITY);
  waxy.update();
  const glow = vcMaterial('prop-glow', 'crystal', scope);
  glow.emissive = new Color(1, 1, 1);
  glow.emissiveVertexColor = true;
  glow.emissiveVertexColorChannel = 'rgb';
  glow.emissiveIntensity = GLOW_INTENSITY;
  glow.update();
  if (planet) for (const m of [terrain, matte, waxy, glow]) setPlanetUniform(m, planet.center, planet.radius);
  return { terrain, byClass: { matte, waxy, glow } };
}
