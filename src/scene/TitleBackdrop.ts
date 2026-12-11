/**
 * In-engine orbital backdrop for loading/title/briefing (spec §11.2).
 *
 * TEMPORARY (chunk 01 / M0): simple lit spheres with a slow camera drift. The art pass
 * (chunk 11) replaces this with the full asteroid/crystal/fungal composition. It is owned by the
 * persistent GameApp scope and reused between runs (never recreated on restart).
 */
import { Color, Entity, GAMMA_SRGB, TONEMAP_ACES, type AppBase } from 'playcanvas';
import { PLAYER } from '../config/player';
import type { ResourceScope } from '../app/ResourceScope';
import { createMaterial, hexColor } from './materials';

export class TitleBackdrop {
  readonly root: Entity;
  readonly camera: Entity;
  private readonly planet: Entity;
  private time = 0;
  reducedMotion = false;

  constructor(app: AppBase, scope: ResourceScope) {
    this.root = scope.own(new Entity('title-backdrop'));
    app.root.addChild(this.root);

    const rock = createMaterial(scope, 'title-rock', { diffuse: '#3b4554', gloss: 0.2 });
    const crystal = createMaterial(scope, 'title-crystal', { diffuse: '#2ad9e7', emissive: '#2ad9e7', emissiveIntensity: 1.6, gloss: 0.6 });
    const fungal = createMaterial(scope, 'title-fungal', { diffuse: '#833f91', emissive: '#d45ba8', emissiveIntensity: 0.6 });
    const sun = createMaterial(scope, 'title-sun', { diffuse: '#000000', emissive: '#ffd9a0', emissiveIntensity: 3 });

    this.planet = new Entity('title-planet');
    this.planet.addComponent('render', { type: 'sphere', material: rock });
    this.planet.setLocalScale(16, 16, 16);
    this.planet.setLocalPosition(6, -9, -14);
    this.root.addChild(this.planet);

    // Crystal and fungal "seams" studding the near asteroid.
    const seamDirs: [number, number, number, boolean][] = [
      [0.3, 0.9, 0.3, true], [-0.4, 0.8, 0.45, true], [0.1, 0.7, 0.7, false], [-0.6, 0.6, 0.5, false], [0.55, 0.75, -0.35, true],
    ];
    for (const [x, y, z, isCrystal] of seamDirs) {
      const len = Math.hypot(x, y, z);
      const e = new Entity('title-seam');
      e.addComponent('render', { type: isCrystal ? 'cone' : 'sphere', material: isCrystal ? crystal : fungal });
      const s = isCrystal ? 0.09 : 0.06;
      e.setLocalScale(s, isCrystal ? s * 2.2 : s, s);
      e.setLocalPosition((x / len) * 0.5, (y / len) * 0.5, (z / len) * 0.5);
      e.lookAt(0, 0, 0);
      e.rotateLocal(-90, 0, 0);
      this.planet.addChild(e);
    }

    const moons: [number, number, number, number, string][] = [
      [-38, 14, -90, 7, '#5f6b7c'], [42, 22, -140, 9, '#6d4a7a'], [-10, 30, -170, 5, '#7a5340'],
    ];
    for (const [x, y, z, r, col] of moons) {
      const m = createMaterial(scope, 'title-moon', { diffuse: col, gloss: 0.15 });
      const e = new Entity('title-moon');
      e.addComponent('render', { type: 'sphere', material: m });
      e.setLocalScale(r, r, r);
      e.setLocalPosition(x, y, z);
      this.root.addChild(e);
    }

    const sunDisc = new Entity('title-sun');
    sunDisc.addComponent('render', { type: 'sphere', material: sun, castShadows: false });
    sunDisc.setLocalScale(14, 14, 14);
    sunDisc.setLocalPosition(160, 60, -400);
    this.root.addChild(sunDisc);

    const light = new Entity('title-light');
    light.addComponent('light', { type: 'directional', color: hexColor('#ffe2b8'), intensity: 1.5, castShadows: false });
    light.setEulerAngles(35, 60, 0);
    this.root.addChild(light);

    this.camera = new Entity('title-camera');
    this.camera.addComponent('camera', {
      clearColor: new Color(0.031, 0.051, 0.114),
      fov: 55,
      nearClip: 0.1,
      farClip: PLAYER.farClip,
      toneMapping: TONEMAP_ACES,
      gammaCorrection: GAMMA_SRGB,
    });
    this.camera.setLocalPosition(0, 2, 12);
    this.root.addChild(this.camera);
  }

  setActive(active: boolean): void {
    this.root.enabled = active;
  }

  /** Cosmetic animation in real time (independent of the run simulation). */
  update(realDt: number): void {
    if (!this.root.enabled) return;
    const speed = this.reducedMotion ? 0.15 : 1;
    this.time += realDt * speed;
    const t = this.time;
    this.planet.setLocalEulerAngles(8, t * 2.5, 0);
    this.camera.setLocalPosition(Math.sin(t * 0.05) * 1.5, 2 + Math.sin(t * 0.07) * 0.4, 12);
    this.camera.lookAt(-2, 0, -20);
  }
}
