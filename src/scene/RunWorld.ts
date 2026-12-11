/**
 * RunWorld — the in-run 3D scene for M1: one real generated planet (Safehaven), its sky and
 * lighting, plus the TEMPORARY survey camera (chunk 03 replaces the camera with the radial
 * player controller). Owns no state outside its ResourceScope.
 */
import { Color, Entity, type AppBase } from 'playcanvas';
import type { InputSnapshot } from '../app/InputState';
import type { ResourceScope } from '../app/ResourceScope';
import { Lighting, sunDirectionForSpawn } from '../art/Lighting';
import { Sky } from '../art/Sky';
import { deriveSeed } from '../math/seededRandom';
import { addScaled, cross, v3, type ReadonlyV3 } from '../math/vec3';
import { generatePlanet, safehavenSpec, type PlanetData } from '../world/Planet';
import { PlanetView } from '../world/PlanetView';
import { PLAYER } from '../config/player';
import { SurveyCamera, type SurveyLook } from './SurveyCamera';

export class RunWorld {
  readonly root: Entity;
  readonly planet: PlanetData;
  readonly view: PlanetView;
  readonly sky: Sky;
  readonly lighting: Lighting;
  readonly survey: SurveyCamera;

  constructor(app: AppBase, scope: ResourceScope, runSeed: number) {
    this.root = scope.own(new Entity('run-root'));
    app.root.addChild(this.root);
    this.planet = generatePlanet(safehavenSpec(runSeed));
    const { layout, spec, biome } = this.planet;
    const c = spec.center;
    const spawnUp = layout.spawn.dir;
    const sunDir = sunDirectionForSpawn(spawnUp, layout.spawn.forward);

    this.view = new PlanetView(app, scope, this.planet);
    this.root.addChild(this.view.root);
    this.lighting = new Lighting(app, scope, { sunDir });
    this.root.addChild(this.lighting.root);
    this.sky = new Sky(app, scope, { seed: deriveSeed(runSeed, 'sky'), sunDir, zenith: biome.sky[0], haze: biome.sky[1] });
    this.root.addChild(this.sky.root);

    this.survey = new SurveyCamera(this.root, this.planet.collision, new Color(0.031, 0.051, 0.114));
    const eye = v3(c.x + layout.spawn.position.x, c.y + layout.spawn.position.y, c.z + layout.spawn.position.z);
    addScaled(eye, eye, spawnUp, PLAYER.cameraHeight);
    this.survey.place(eye, layout.spawn.forward, -0.12);
    this.render(1);
  }

  get camera(): Entity {
    return this.survey.camera;
  }

  setActive(active: boolean): void {
    this.root.enabled = active;
    this.lighting.setActive(active);
  }

  setFov(fov: number): void {
    this.survey.setFov(fov);
  }

  tick(dt: number, input: InputSnapshot, look: SurveyLook): void {
    this.survey.tick(dt, input, look);
  }

  render(alpha: number): void {
    this.survey.render(alpha);
    const p = this.survey.worldPosition;
    this.sky.follow(p);
    this.view.updateLod(p);
  }

  /**
   * QA framing presets (test hooks only): 'spawn-wide' pulls back and up behind the spawn to show
   * the landmark cluster and curvature; 'ridge' is a low grazing view across the surface; 'orbit'
   * frames the whole planet from space.
   */
  framePreset(preset: 'spawn-wide' | 'orbit' | 'ridge'): boolean {
    const { layout, spec } = this.planet;
    const c = spec.center;
    const up = layout.spawn.dir;
    const f = layout.spawn.forward;
    const base = v3(c.x + layout.spawn.position.x, c.y + layout.spawn.position.y, c.z + layout.spawn.position.z);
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
    this.frameView(pos, target);
    return true;
  }

  /** Test/QA framing: put the survey camera at `pos` looking at `target` (world space). */
  frameView(pos: ReadonlyV3, target: ReadonlyV3): void {
    this.survey.place(pos, this.survey.heading, 0);
    this.survey.lookAt(target);
    this.render(1);
  }
}
