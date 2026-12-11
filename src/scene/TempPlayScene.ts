/**
 * TEMPORARY M0 GAMEPLAY SCENE — replaced by chunks 02/03 (planet terrain + radial player controller).
 *
 * A lit sphere "planet" with a free-look, free-fly camera so the fixed-step loop, input capture,
 * pause and restart lifecycle are observable. Mouse looks, WASD flies along the camera plane,
 * Space/Shift rise/fall... nothing here is the final controller. Every entity and material is
 * owned by the RunSession scope and destroyed on restart.
 */
import { Color, Entity, GAMMA_SRGB, TONEMAP_ACES, Vec3, type AppBase } from 'playcanvas';
import { PLAYER } from '../config/player';
import type { InputSnapshot } from '../app/InputState';
import type { ResourceScope } from '../app/ResourceScope';
import { createMaterial, hexColor } from './materials';

/** Radians per pixel of mouse movement at sensitivity 1. */
export const LOOK_RADIANS_PER_PIXEL = 0.0022;
const FLY_SPEED = 8.5;
const PITCH_LIMIT = (PLAYER.pitchClampDeg * Math.PI) / 180;
const DEG = 180 / Math.PI;

export interface TempSceneLook {
  sensitivity: number;
  invertY: boolean;
}

export class TempPlayScene {
  readonly root: Entity;
  readonly camera: Entity;
  private readonly planet: Entity;

  // Simulation state (authoritative for this temporary scene).
  readonly position = new Vec3(0, 18 + PLAYER.cameraHeight + 4, 26);
  private prevPosition = new Vec3();
  yaw = 0;
  pitch = -0.25;
  private prevYaw = 0;
  private prevPitch = 0;
  private readonly tmpForward = new Vec3();
  private readonly tmpRight = new Vec3();
  private readonly tmpMove = new Vec3();
  private readonly renderPos = new Vec3();
  private spin = 0;

  constructor(app: AppBase, scope: ResourceScope) {
    this.root = scope.own(new Entity('run-root'));
    app.root.addChild(this.root);

    const rock = createMaterial(scope, 'temp-rock', { diffuse: '#50596b', gloss: 0.2 });
    const crystal = createMaterial(scope, 'temp-crystal', { diffuse: '#2ad9e7', emissive: '#2ad9e7', emissiveIntensity: 1.4, gloss: 0.6 });
    const marker = createMaterial(scope, 'temp-marker', { diffuse: '#d3a45f', emissive: '#d3a45f', emissiveIntensity: 0.3 });

    this.planet = new Entity('temp-planet');
    this.planet.addComponent('render', { type: 'sphere', material: rock });
    this.planet.setLocalScale(36, 36, 36);
    this.root.addChild(this.planet);

    // Orientation markers so camera motion is visually obvious.
    const dirs: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    dirs.forEach(([x, y, z], i) => {
      const e = new Entity('temp-crystal');
      e.addComponent('render', { type: i % 2 === 0 ? 'box' : 'cone', material: i === 2 ? marker : crystal });
      e.setLocalScale(0.05, 0.05, 0.05);
      e.setLocalPosition(x * 0.5, y * 0.5, z * 0.5);
      this.planet.addChild(e);
    });

    const moon = new Entity('temp-moon');
    moon.addComponent('render', { type: 'sphere', material: createMaterial(scope, 'temp-moon', { diffuse: '#6d4a7a' }) });
    moon.setLocalScale(14, 14, 14);
    moon.setLocalPosition(-80, 40, -110);
    this.root.addChild(moon);

    const light = new Entity('temp-sun');
    light.addComponent('light', { type: 'directional', color: hexColor('#ffe2b8'), intensity: 1.6, castShadows: false });
    light.setEulerAngles(40, 30, 0);
    this.root.addChild(light);

    this.camera = new Entity('temp-camera');
    this.camera.addComponent('camera', {
      clearColor: new Color(0.031, 0.051, 0.114),
      fov: PLAYER.defaultFovDeg,
      nearClip: PLAYER.nearClip,
      farClip: PLAYER.farClip,
      toneMapping: TONEMAP_ACES,
      gammaCorrection: GAMMA_SRGB,
    });
    this.root.addChild(this.camera);

    this.prevPosition.copy(this.position);
    this.prevYaw = this.yaw;
    this.prevPitch = this.pitch;
    this.render(1);
  }

  setFov(fovDeg: number): void {
    if (this.camera.camera) this.camera.camera.fov = fovDeg;
  }

  setActive(active: boolean): void {
    this.root.enabled = active;
  }

  /** One fixed simulation step. */
  tick(dt: number, input: InputSnapshot, look: TempSceneLook): void {
    this.prevPosition.copy(this.position);
    this.prevYaw = this.yaw;
    this.prevPitch = this.pitch;

    const k = LOOK_RADIANS_PER_PIXEL * look.sensitivity;
    this.yaw -= input.lookX * k;
    this.pitch -= input.lookY * k * (look.invertY ? -1 : 1);
    this.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, this.pitch));

    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch);
    this.tmpForward.set(-sy * cp, Math.sin(this.pitch), -cy * cp);
    this.tmpRight.set(cy, 0, -sy);

    const fwd = (input.down('moveForward') ? 1 : 0) - (input.down('moveBack') ? 1 : 0);
    const strafe = (input.down('moveRight') ? 1 : 0) - (input.down('moveLeft') ? 1 : 0);
    const rise = (input.down('jump') ? 1 : 0) - (input.down('sprint') ? 1 : 0);
    this.tmpMove.set(0, 0, 0);
    this.tmpMove.add(this.tmpForward.mulScalar(fwd));
    this.tmpMove.add(this.tmpRight.mulScalar(strafe));
    this.tmpMove.y += rise;
    const len = this.tmpMove.length();
    if (len > 1) this.tmpMove.mulScalar(1 / len);
    this.position.add(this.tmpMove.mulScalar(FLY_SPEED * dt));

    // Keep the camera outside the temporary sphere.
    const minR = 18 + 1.0;
    const r = this.position.length();
    if (r < minR) this.position.mulScalar(minR / Math.max(r, 1e-6));

    this.spin += dt;
  }

  /** Interpolate visual transforms between the last two simulation states. */
  render(alpha: number): void {
    this.renderPos.lerp(this.prevPosition, this.position, alpha);
    this.camera.setPosition(this.renderPos);
    const yaw = this.prevYaw + (this.yaw - this.prevYaw) * alpha;
    const pitch = this.prevPitch + (this.pitch - this.prevPitch) * alpha;
    this.camera.setEulerAngles(pitch * DEG, yaw * DEG, 0);
    this.planet.setLocalEulerAngles(0, this.spin * 3, 0);
  }
}
