/** Small helpers for creating owned PlayCanvas materials. */
import { Color, StandardMaterial } from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import { applySurface } from '../art/Surfaces';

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
  applySurface(m, { gloss: o.gloss ?? 0.25, specularity: 0.5, metalness: o.metalness ?? 0 });
  m.update();
  scope.own(m);
  return m;
}
