/**
 * Lighting rig for the active world (spec §12.2): one warm shadow-casting directional sun with
 * tight shadow distance around the camera (quality preset: resolution / cascades / distance), a
 * cool non-shadowing "sky fill" and a cool ambient term. The sky fill follows the player: it
 * shines down the local up (tilted away from the sun) and strengthens on the night hemisphere of a
 * tiny planet, so night-side landing circles and heart arenas stay legible on dark monitors while
 * the day side keeps its warm key / cool shadow contrast. Scene ambient is global engine state, so
 * it is applied while the run camera is active and restored after.
 */
import { Color, Entity, Mat4, Quat, SHADOW_PCF3_32F, type AppBase } from 'playcanvas';
import type { QualityProfile } from '../scene/RenderQuality';
import type { ResourceScope } from '../app/ResourceScope';
import { cross, dot, normalize, set, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { smoothstep } from '../math/noise';
import { hexColor } from '../scene/materials';

export interface LightingOptions {
  /** Unit direction TOWARD the sun (world). */
  readonly sunDir: ReadonlyV3;
  readonly sunColor?: string;
  readonly fillColor?: string;
  readonly ambient?: string;
}

/** Rotation whose +Y axis points along unit `dir` (directional lights shine down -Y). */
export function rotationWithUp(dir: ReadonlyV3): Quat {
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
  readonly head: Entity;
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
    this.fill.addComponent('light', { type: 'directional', color: hexColor(o.fillColor ?? '#8c9bd0'), intensity: 0.6, castShadows: false, affectSpecularity: false });
    this.fill.setRotation(rotationWithUp(v3(-o.sunDir.x, -o.sunDir.y, -o.sunDir.z)));
    this.root.addChild(this.fill);
    // Faint camera-aligned fill (no specular): faces turned toward the viewer never drop to pure
    // black — neighbouring worlds seen from their night side, threats in shadow (§12.1).
    this.head = new Entity('view-fill');
    this.head.addComponent('light', { type: 'directional', color: hexColor('#9aa6cc'), intensity: 0.28, castShadows: false, affectSpecularity: false });
    this.root.addChild(this.head);
    this.ambient = hexColor(o.ambient ?? '#46527c');
    this.sunDir = v3(o.sunDir.x, o.sunDir.y, o.sunDir.z);
  }

  private readonly sunDir: V3;
  private readonly fillDir = v3();
  private readonly viewDir = v3();
  /** Current night factor at the player (0 = day side, 1 = deep night side); diagnostics/tests. */
  night = 0;

  /** Per frame: aim the sky fill down the local up at the camera (`up` = unit planet normal). */
  update(up: ReadonlyV3, view?: ReadonlyV3): void {
    if (view) {
      set(this.viewDir, -view.x, -view.y, -view.z);
      this.head.setRotation(rotationWithUp(this.viewDir));
    }
    const k = dot(up, this.sunDir);
    this.night = smoothstep(0.15, -0.55, k);
    // Mostly from overhead, tilted away from the sun so it also rims the sun-facing silhouettes.
    set(this.fillDir, up.x * 0.85 - this.sunDir.x * 0.35, up.y * 0.85 - this.sunDir.y * 0.35, up.z * 0.85 - this.sunDir.z * 0.35);
    normalize(this.fillDir, this.fillDir);
    this.fill.setRotation(rotationWithUp(this.fillDir));
    const l = this.fill.light;
    if (l) l.intensity = 0.42 + this.night * 0.95;
    const h = this.head.light;
    if (h) h.intensity = 0.1 + this.night * 0.22;
  }

  applyQuality(p: QualityProfile): void {
    const l = this.sun.light;
    if (!l) return;
    l.shadowResolution = p.shadows.resolution;
    l.numCascades = p.shadows.cascades;
    l.shadowDistance = p.shadows.distance;
    l.shadowType = p.shadows.type;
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
