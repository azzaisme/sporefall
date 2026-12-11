/**
 * MaterialLibrary — the shared StandardMaterial set for one world (spec §12.2): PBR-ish lit
 * materials driven by sRGB vertex colours, so procedural geometry carries its own palette.
 *  - terrain: rough faceted basalt (strata palette baked into vertex colours),
 *  - matte:   rock and stems,
 *  - waxy:    fungus caps (slight sheen),
 *  - glow:    crystals, gills, sprout tips, springcap rings (vertex colour also emits).
 */
import { Color, StandardMaterial } from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import type { Biome } from '../config/biomes';
import type { MaterialClass } from './ProceduralModels';

export interface WorldMaterials {
  readonly terrain: StandardMaterial;
  readonly byClass: Readonly<Record<MaterialClass, StandardMaterial>>;
}

function vcMaterial(name: string, gloss: number, scope: ResourceScope): StandardMaterial {
  const m = new StandardMaterial();
  m.name = name;
  m.diffuse = new Color(1, 1, 1);
  m.diffuseVertexColor = true;
  m.vertexColorGamma = true;
  m.useMetalness = true;
  m.metalness = 0;
  m.gloss = gloss;
  scope.own(m);
  return m;
}

export function createWorldMaterials(biome: Biome, scope: ResourceScope): WorldMaterials {
  const terrain = vcMaterial('terrain', 0.16, scope);
  terrain.update();
  void biome;

  const matte = vcMaterial('prop-matte', 0.22, scope);
  matte.update();
  const waxy = vcMaterial('prop-waxy', 0.5, scope);
  waxy.update();
  const glow = vcMaterial('prop-glow', 0.7, scope);
  glow.emissive = new Color(1, 1, 1);
  glow.emissiveVertexColor = true;
  glow.emissiveVertexColorChannel = 'rgb';
  glow.emissiveIntensity = 0.55;
  glow.update();
  return { terrain, byClass: { matte, waxy, glow } };
}
