/** Small helpers for creating owned PlayCanvas materials. */
import { Color, StandardMaterial } from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';

export interface SimpleMaterialOptions {
  diffuse: string;
  emissive?: string;
  emissiveIntensity?: number;
  gloss?: number;
  metalness?: number;
}

export function hexColor(hex: string): Color {
  const c = new Color();
  c.fromString(hex);
  return c;
}

/** Create a StandardMaterial registered for destruction on the scope. */
export function createMaterial(scope: ResourceScope, name: string, o: SimpleMaterialOptions): StandardMaterial {
  const m = new StandardMaterial();
  m.name = name;
  m.diffuse = hexColor(o.diffuse);
  if (o.emissive) {
    m.emissive = hexColor(o.emissive);
    m.emissiveIntensity = o.emissiveIntensity ?? 1;
  }
  m.useMetalness = true;
  m.metalness = o.metalness ?? 0;
  m.gloss = o.gloss ?? 0.25;
  m.update();
  scope.own(m);
  return m;
}
