/**
 * Lighting rig for the active world (spec §12.2): one warm shadow-casting directional sun with
 * tight shadow distance around the camera, a cool non-shadowing fill from the opposite side so
 * the night hemisphere of a tiny planet stays readable, and a cool ambient term. Scene ambient is
 * global engine state, so it is applied while the run camera is active and restored after.
 */
import { Color, Entity, Mat4, Quat, SHADOW_PCF3_32F, type AppBase } from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import { cross, normalize, set, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { hexColor } from '../scene/materials';

export interface LightingOptions {
  /** Unit direction TOWARD the sun (world). */
  readonly sunDir: ReadonlyV3;
  readonly sunColor?: string;
  readonly fillColor?: string;
  readonly ambient?: string;
}

/** Rotation whose +Y axis points along unit `dir` (directional lights shine down -Y). */
function rotationWithUp(dir: ReadonlyV3): Quat {
  const y = normalize(v3(), dir);
  const ref: V3 = Math.abs(y.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0);
  const x = normalize(v3(), cross(v3(), ref, y));
  const z = cross(v3(), x, y);
  const m = new Mat4();
  m.set([x.x, x.y, x.z, 0, y.x, y.y, y.z, 0, z.x, z.y, z.z, 0, 0, 0, 0, 1]);
  return new Quat().setFromMat4(m);
}

/**
 * Sun direction for a world: ~26° above the spawn horizon, 38° off the spawn facing, so the first
 * view shows the sun low in the sky with raking key light, long shadows and rim highlights.
 */
export function sunDirectionForSpawn(up: ReadonlyV3, forward: ReadonlyV3, out: V3 = v3(), azimuthDeg = 38, elevationDeg = 26): V3 {
  const side = normalize(v3(), cross(v3(), forward, up));
  const el = (elevationDeg * Math.PI) / 180;
  const az = (azimuthDeg * Math.PI) / 180;
  const ce = Math.cos(el);
  set(
    out,
    up.x * Math.sin(el) + (forward.x * Math.cos(az) + side.x * Math.sin(az)) * ce,
    up.y * Math.sin(el) + (forward.y * Math.cos(az) + side.y * Math.sin(az)) * ce,
    up.z * Math.sin(el) + (forward.z * Math.cos(az) + side.z * Math.sin(az)) * ce,
  );
  return normalize(out, out);
}

export class Lighting {
  readonly root: Entity;
  readonly sun: Entity;
  readonly fill: Entity;
  private readonly ambient: Color;
  private savedAmbient: Color | null = null;

  constructor(private readonly app: AppBase, scope: ResourceScope, o: LightingOptions) {
    this.root = scope.own(new Entity('lighting'));
    this.sun = new Entity('sun');
    this.sun.addComponent('light', {
      type: 'directional',
      color: hexColor(o.sunColor ?? '#ffe6c4'),
      intensity: 2.3,
      castShadows: true,
      shadowDistance: 42,
      shadowResolution: 2048,
      numCascades: 2,
      cascadeDistribution: 0.55,
      shadowBias: 0.25,
      normalOffsetBias: 0.06,
      shadowType: SHADOW_PCF3_32F,
      shadowIntensity: 0.85,
    });
    this.sun.setRotation(rotationWithUp(o.sunDir));
    this.root.addChild(this.sun);

    this.fill = new Entity('fill');
    this.fill.addComponent('light', { type: 'directional', color: hexColor(o.fillColor ?? '#7088cc'), intensity: 0.6, castShadows: false, affectSpecularity: false });
    this.fill.setRotation(rotationWithUp(v3(-o.sunDir.x, -o.sunDir.y, -o.sunDir.z)));
    this.root.addChild(this.fill);
    this.ambient = hexColor(o.ambient ?? '#3a4566');
  }

  setActive(active: boolean): void {
    this.root.enabled = active;
    const scene = this.app.scene;
    if (active) {
      if (!this.savedAmbient) this.savedAmbient = scene.ambientLight.clone();
      scene.ambientLight = this.ambient;
    } else if (this.savedAmbient) {
      scene.ambientLight = this.savedAmbient;
      this.savedAmbient = null;
    }
  }
}
