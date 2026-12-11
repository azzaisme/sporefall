/**
 * RunWorld — the in-run 3D scene: one real generated planet (Safehaven until chunk 06), its sky
 * and lighting, the first-person RadialCamera and the Viewmodel (on their own layer/camera).
 * Rendering only: the authoritative player state lives in the RunSession's PlayerController.
 * Owns nothing outside its ResourceScope.
 */
import { Color, Entity, Vec3, type AppBase } from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import { Lighting, sunDirectionForSpawn } from '../art/Lighting';
import { Sky } from '../art/Sky';
import { PLAYER } from '../config/player';
import { deriveSeed } from '../math/seededRandom';
import { addScaled, cross, v3, type V3 } from '../math/vec3';
import type { PlayerController } from '../player/PlayerController';
import { RadialCamera, type CameraFxSettings } from '../player/RadialCamera';
import { Viewmodel } from '../player/Viewmodel';
import { generatePlanet, safehavenSpec, type PlanetData } from '../world/Planet';
import { PlanetView } from '../world/PlanetView';
import type { FeedbackEvent, Gameplay } from '../app/Gameplay';
import { DepositView } from '../fx/DepositView';
import { FxSystem } from '../fx/FxSystem';
import { EnemyView } from '../fx/EnemyView';
import { CombatFx } from '../fx/CombatFx';

export type FramePreset = 'spawn-wide' | 'orbit' | 'ridge';

export class RunWorld {
  readonly root: Entity;
  readonly planet: PlanetData;
  readonly view: PlanetView;
  readonly sky: Sky;
  readonly lighting: Lighting;
  readonly camera: RadialCamera;
  readonly viewmodel: Viewmodel;
  readonly sunDir: V3;
  deposits: DepositView | null = null;
  fx: FxSystem | null = null;
  enemyView: EnemyView | null = null;
  combatFx: CombatFx | null = null;
  private reducedMotion = false;

  constructor(private readonly app: AppBase, private readonly scope: ResourceScope, runSeed: number) {
    this.root = scope.own(new Entity('run-root'));
    app.root.addChild(this.root);
    this.planet = generatePlanet(safehavenSpec(runSeed));
    const { layout, biome } = this.planet;
    this.sunDir = sunDirectionForSpawn(layout.spawn.dir, layout.spawn.forward);

    this.view = new PlanetView(app, scope, this.planet, true);
    this.root.addChild(this.view.root);
    this.lighting = new Lighting(app, scope, { sunDir: this.sunDir });
    this.root.addChild(this.lighting.root);
    this.sky = new Sky(app, scope, { seed: deriveSeed(runSeed, 'sky'), sunDir: this.sunDir, zenith: biome.sky[0], haze: biome.sky[1] });
    this.root.addChild(this.sky.root);

    this.camera = new RadialCamera(app, scope, this.root, new Color(0.031, 0.051, 0.114), this.sunDir);
    this.viewmodel = new Viewmodel(scope, app, this.camera.viewmodelCamera, this.camera.viewmodelLayer.id);
  }

  /** Create the per-deposit views and the VFX system once the gameplay systems exist. */
  attachGameplay(gameplay: Gameplay): void {
    this.deposits = new DepositView(this.app, this.scope, this.planet, this.view, gameplay.deposits);
    this.fx = new FxSystem(this.app, this.scope, this.root, this.planet, this.view, this.camera, this.viewmodel, this.deposits);
    this.enemyView = new EnemyView(this.app, this.scope, this.root, this.planet.collision);
    this.enemyView.reducedMotion = this.reducedMotion;
    this.combatFx = new CombatFx(this.app, this.scope, this.root, this.planet.spec.center, this.camera);
    this.deposits.reducedMotion = this.reducedMotion;
    this.fx.reducedMotion = this.reducedMotion;
  }

  /** Per-frame VFX + deposit reactions (after `render`, so mounts use this frame's camera). */
  renderFx(dt: number, events: readonly FeedbackEvent[], gameplay: Gameplay, alpha = 1): void {
    this.deposits?.update(dt);
    this.enemyView?.update(gameplay.enemies.enemies, alpha, dt, gameplay.enemies.time, this.camera.worldPosition, this.combatFx?.batch ?? null);
    this.combatFx?.update(dt, events, gameplay);
    this.fx?.update(dt, events, gameplay);
  }

  /** World-space spawn foot position. */
  spawnFoot(out: V3 = v3()): V3 {
    const c = this.planet.spec.center;
    const p = this.planet.layout.spawn.position;
    out.x = c.x + p.x;
    out.y = c.y + p.y;
    out.z = c.z + p.z;
    return out;
  }

  setActive(active: boolean): void {
    this.root.enabled = active;
    this.lighting.setActive(active);
  }

  setFov(fov: number): void {
    this.camera.setFov(fov);
  }

  setFx(fx: CameraFxSettings): void {
    this.camera.setFx(fx);
    this.viewmodel.reducedMotion = fx.reducedMotion;
    this.reducedMotion = fx.reducedMotion;
    if (this.deposits) this.deposits.reducedMotion = fx.reducedMotion;
    if (this.fx) this.fx.reducedMotion = fx.reducedMotion;
    if (this.enemyView) this.enemyView.reducedMotion = fx.reducedMotion;
  }

  /** Per-frame: camera from interpolated player state, viewmodel animation, sky + LOD follow. */
  render(player: PlayerController, alpha: number, dt: number, look: { yawRate: number; pitchRate: number }): void {
    this.camera.render(player, alpha, dt);
    this.viewmodel.update({
      dt,
      speed: player.grounded ? player.tangentSpeed : 0,
      grounded: player.grounded,
      yawRate: look.yawRate,
      pitchRate: look.pitchRate,
      radialSpeed: player.radialSpeed,
    }, PLAYER.walkSpeed);
    const p = this.camera.worldPosition;
    this.sky.follow(p);
    this.view.updateLod(p);
  }

  /** QA framing: camera at `pos` looking at `target` (viewmodel hidden), or back to first person. */
  frameLook(pos: V3 | null, target?: V3, up?: V3): void {
    if (!pos || !target || !up) {
      this.camera.setOverride(null);
      this.viewmodel.setVisible(true);
      return;
    }
    this.camera.setOverride(new Vec3(pos.x, pos.y, pos.z), new Vec3(target.x, target.y, target.z), new Vec3(up.x, up.y, up.z));
    this.viewmodel.setVisible(false);
  }

  /**
   * QA framing presets (test hooks only): detach the camera to a world pose for screenshots.
   * 'spawn-wide' pulls back and up behind the spawn; 'ridge' is a low grazing view; 'orbit'
   * frames the whole planet. `null` returns to the first-person view.
   */
  framePreset(preset: FramePreset | null): boolean {
    if (preset === null) {
      this.camera.setOverride(null);
      this.viewmodel.setVisible(true);
      return true;
    }
    const { layout, spec } = this.planet;
    const c = spec.center;
    const up = layout.spawn.dir;
    const f = layout.spawn.forward;
    const base = this.spawnFoot();
    const pos = v3();
    const target = v3();
    if (preset === 'spawn-wide') {
      addScaled(pos, base, f, -6);
      addScaled(pos, pos, up, 5.5);
      addScaled(target, base, f, 10);
      addScaled(target, target, up, -1.5);
    } else if (preset === 'ridge') {
      addScaled(pos, base, up, 1.0);
      addScaled(target, base, f, 14);
      addScaled(target, target, up, -1.5);
    } else {
      const R = spec.radius;
      const side = cross(v3(), f, up);
      addScaled(pos, c, up, R * 2.2);
      addScaled(pos, pos, side, R * 1.3);
      addScaled(pos, pos, f, -R * 0.8);
      addScaled(target, c, up, R * 0.15);
    }
    this.camera.setOverride(new Vec3(pos.x, pos.y, pos.z), new Vec3(target.x, target.y, target.z), new Vec3(up.x, up.y, up.z));
    this.viewmodel.setVisible(false);
    return true;
  }
}
