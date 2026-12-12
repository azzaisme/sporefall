/**
 * Spatial — positional audio conventions shared by the mixer, the tests and the probe hook
 * (spec §13 "positional sounds must reflect distance and pan in 3D").
 *  - The listener is the CAMERA: position, forward and up come from the camera entity, whose up is
 *    the radial up of the planet the player stands on (never global Y), so left/right follow the
 *    player's view on every part of a curved world.
 *  - Distance: Web Audio's inverse model per reach class (`near` impacts/steps fall off fast,
 *    `far` telegraphs/attacks stay readable across a small planet, `ambient` chirps).
 *  - `pannerGains` mirrors the Web Audio equal-power algorithm (azimuth in the listener frame) so
 *    unit tests can check panning without a browser; the e2e probe checks the real PannerNode.
 */
import type { ReadonlyV3 } from '../math/vec3';
import type { SoundReach } from './SoundBank';

export interface ReachModel {
  readonly refDistance: number;
  readonly rolloff: number;
  readonly maxDistance: number;
}

export const REACH: Readonly<Record<SoundReach, ReachModel>> = {
  near: { refDistance: 2.5, rolloff: 1.1, maxDistance: 80 },
  far: { refDistance: 5, rolloff: 0.65, maxDistance: 120 },
  ambient: { refDistance: 6, rolloff: 0.9, maxDistance: 120 },
};

/** Web Audio "inverse" distance gain. */
export function distanceGain(reach: SoundReach, d: number): number {
  const m = REACH[reach];
  const dd = Math.max(d, m.refDistance);
  return m.refDistance / (m.refDistance + m.rolloff * (dd - m.refDistance));
}

export function configurePanner(p: PannerNode, reach: SoundReach): void {
  const m = REACH[reach];
  p.panningModel = 'equalpower';
  p.distanceModel = 'inverse';
  p.refDistance = m.refDistance;
  p.rolloffFactor = m.rolloff;
  p.maxDistance = m.maxDistance;
}

export function setPannerPosition(ctx: BaseAudioContext, p: PannerNode, pos: ReadonlyV3): void {
  const t = ctx.currentTime;
  if (p.positionX) {
    p.positionX.setValueAtTime(pos.x, t);
    p.positionY.setValueAtTime(pos.y, t);
    p.positionZ.setValueAtTime(pos.z, t);
  } else p.setPosition(pos.x, pos.y, pos.z);
}

export function applyListener(ctx: BaseAudioContext, pos: ReadonlyV3, forward: ReadonlyV3, up: ReadonlyV3): void {
  const l = ctx.listener;
  if (l.positionX) {
    const t = ctx.currentTime;
    l.positionX.setValueAtTime(pos.x, t);
    l.positionY.setValueAtTime(pos.y, t);
    l.positionZ.setValueAtTime(pos.z, t);
    l.forwardX.setValueAtTime(forward.x, t);
    l.forwardY.setValueAtTime(forward.y, t);
    l.forwardZ.setValueAtTime(forward.z, t);
    l.upX.setValueAtTime(up.x, t);
    l.upY.setValueAtTime(up.y, t);
    l.upZ.setValueAtTime(up.z, t);
  } else {
    l.setPosition(pos.x, pos.y, pos.z);
    l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
  }
}

type V = { x: number; y: number; z: number };
const sub = (a: ReadonlyV3, b: ReadonlyV3): V => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: ReadonlyV3, b: ReadonlyV3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: ReadonlyV3, b: ReadonlyV3): V => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: ReadonlyV3): V => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};

/** Azimuth (degrees, −180..180, + = right) of `src` in the listener frame — Web Audio §6.1. */
export function azimuth(listener: ReadonlyV3, forward: ReadonlyV3, up: ReadonlyV3, src: ReadonlyV3): number {
  const right = norm(cross(forward, up));
  const f = norm(forward);
  const u = norm(cross(right, f));
  const s = norm(sub(src, listener));
  const proj = norm(sub(s, { x: u.x * dot(s, u), y: u.y * dot(s, u), z: u.z * dot(s, u) }));
  let az = (Math.acos(Math.max(-1, Math.min(1, dot(proj, right)))) * 180) / Math.PI;
  if (dot(proj, f) < 0) az = 360 - az;
  az = az >= 0 && az <= 270 ? 90 - az : 450 - az;
  return az > 180 ? az - 360 : az;
}

/** Equal-power panner gains for a mono source (Web Audio algorithm), before distance. */
export function pannerGains(listener: ReadonlyV3, forward: ReadonlyV3, up: ReadonlyV3, src: ReadonlyV3): { l: number; r: number; azimuth: number } {
  const az = azimuth(listener, forward, up, src);
  let a = az;
  if (a < -90) a = -180 - a;
  else if (a > 90) a = 180 - a;
  const x = (a + 90) / 180;
  return { l: Math.cos((x * Math.PI) / 2), r: Math.sin((x * Math.PI) / 2), azimuth: az };
}

/**
 * Real-browser panning probe (test hook): renders a tone through an actual PannerNode configured
 * exactly like the game's, with the listener set from the given camera frame, and returns the
 * left/right RMS. Verifies the browser's panning on a curved world, not only the model above.
 */
export async function renderPanProbe(listener: ReadonlyV3, forward: ReadonlyV3, up: ReadonlyV3, src: ReadonlyV3, reach: SoundReach = 'near'): Promise<{ l: number; r: number }> {
  const sr = 24000;
  const ctx = new OfflineAudioContext(2, sr / 4, sr);
  applyListener(ctx, listener, forward, up);
  const p = ctx.createPanner();
  configurePanner(p, reach);
  setPannerPosition(ctx, p, src);
  const osc = ctx.createOscillator();
  osc.frequency.value = 330;
  osc.connect(p);
  p.connect(ctx.destination);
  osc.start();
  const out = await ctx.startRendering();
  const rms = (c: Float32Array) => Math.sqrt(c.reduce((s, v) => s + v * v, 0) / c.length);
  return { l: rms(out.getChannelData(0)), r: rms(out.getChannelData(1)) };
}
