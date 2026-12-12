/**
 * TransferFx — launch pads, path preview and flight effects (spec §4.4, §12.4 flight bullet,
 * §11.1 springcap beat). Render-only; reads the TravelSystem state each frame.
 *
 *  - VANTA targeting device beside every springcap pad of the active world (procedural mesh in
 *    the world's own materials: dark alloy post, orange VANTA band, tilted emitter ring with a
 *    glowing lens aimed at the destination). Parented to the world's full view (LOD with it).
 *  - Pad ground rings + chevrons toward the destination (additive ribbons): dim idle, bright when
 *    the pad is the onboarding/route "beckon" pad, pulsing when selected, red when locked.
 *  - Bright curved path preview along the REAL planned route while a pad is selected, with
 *    dashes travelling toward the destination; a hold-to-launch charge ring.
 *  - Flight: subtle world-fixed speed streaks around the camera (scaled by speed; fewer under
 *    reduced motion), outgoing spore particles, launch puff, capture rumble, landing dust ring.
 * Budget: one 520-quad batch (one draw call).
 */
import { Entity, MeshInstance, Quat, Vec3, type AppBase } from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import type { TravelFeedback } from '../app/TravelSystem';
import { affine, GeoBuilder, rgb, shade, type P3, type RGBA } from '../art/GeoBuilder';
import { bevelBox } from '../art/ViewmodelModels';
import { tube } from '../art/BiomeModels';
import { createMesh } from '../art/MeshFactory';
import { lathe } from '../art/ProceduralModels';
import { qFromBasis, quat } from '../math/quat';
import { Rng } from '../math/seededRandom';
import { addScaled, cross, dot, length, normalize, set, sub, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { RadialCamera } from '../player/RadialCamera';
import type { LaunchPad } from '../world/LaunchPads';
import type { PlanetView } from '../world/PlanetView';
import { bezier, type TransferRoute } from '../world/TransferRoute';
import { FxBatch } from './FxBatch';

/** What the effects need from the travel state each frame. */
export interface TravelVisualState {
  readonly pads: readonly LaunchPad[];
  readonly selected: LaunchPad | null;
  /** Pad to highlight (onboarding beat / route guidance). */
  readonly beckon: LaunchPad | null;
  readonly locked: boolean;
  /** Hold-to-launch progress 0…1. */
  readonly hold: number;
  /** Planned route of the selected pad (path preview). */
  readonly preview: TransferRoute | null;
  readonly flight: { readonly phase: string; readonly speed: number; readonly progress: number } | null;
  readonly playerPos: ReadonlyV3;
  readonly playerVel: ReadonlyV3;
  readonly playerUp: ReadonlyV3;
}

const CYAN: [number, number, number] = [0.35, 0.95, 1];
const AMBER: [number, number, number] = [1, 0.62, 0.25];
const RED: [number, number, number] = [1, 0.25, 0.2];
const SPORE: [number, number, number] = [1, 0.45, 0.78];

interface Streak {
  readonly p: V3;
  age: number;
  life: number;
  alive: boolean;
}

export class TransferFx {
  readonly batch: FxBatch;
  private readonly rng = new Rng(0x7a5f);
  private readonly builtFor = new WeakSet<PlanetView>();
  private time = 0;
  reducedMotion = false;
  private readonly streaks: Streak[] = [];
  private sporeAcc = 0;
  /** Diagnostics. */
  devices = 0;
  previewSegments = 0;
  streaksDrawn = 0;
  // scratch
  private readonly a = v3();
  private readonly b = v3();
  private readonly t1 = v3();
  private readonly t2 = v3();
  private readonly dir = v3();
  private readonly camPos = new Vec3();
  private readonly camRight = new Vec3();
  private readonly camUp = new Vec3();

  constructor(private readonly app: AppBase, scope: ResourceScope, parent: Entity, private readonly camera: RadialCamera) {
    this.batch = new FxBatch(app, scope, parent, 'transfer', 520, 2.4);
    for (let i = 0; i < 28; i++) this.streaks.push({ p: v3(), age: 0, life: 1, alive: false });
  }

  /** Build the targeting devices for the pads of a world's full view (once per view). */
  buildDevices(view: PlanetView, scope: ResourceScope, pads: readonly LaunchPad[]): void {
    if (this.builtFor.has(view) || pads.length === 0) return;
    this.builtFor.add(view);
    const c = view.planet.spec.center;
    const q = quat();
    for (const pad of pads) {
      // Local frame: up = pad up, forward = tangent toward the destination.
      const up = pad.up;
      sub(this.dir, pad.target, pad.foot);
      const elev = Math.asin(Math.max(-1, Math.min(1, dot(normalize(this.t1, this.dir), up))));
      addScaled(this.t1, this.dir, up, -dot(this.dir, up));
      if (length(this.t1) < 1e-3) cross(this.t1, up, Math.abs(up.x) < 0.6 ? v3(1, 0, 0) : v3(0, 0, 1));
      const fwd = normalize(v3(), this.t1);
      const right = normalize(v3(), cross(v3(), fwd, up));
      const back = v3(-fwd.x, -fwd.y, -fwd.z);
      qFromBasis(q, right, up, back);
      const parts = deviceModel(elev);
      const e = new Entity(`vanta-device-${pad.worldId}-${pad.index}`);
      const mis: MeshInstance[] = [];
      if (parts.matte.vertexCount > 0) mis.push(new MeshInstance(createMesh(this.app.graphicsDevice, parts.matte.build(), scope), view.materials.byClass.matte));
      if (parts.glow.vertexCount > 0) mis.push(new MeshInstance(createMesh(this.app.graphicsDevice, parts.glow.build(), scope), view.materials.byClass.glow));
      e.addComponent('render', { meshInstances: mis, castShadows: true, receiveShadows: true });
      // Beside the cap (outside its 1.3 m rim, inside the 3 m reserved circle), to the right.
      const at = addScaled(v3(), pad.foot, right, 2.05);
      addScaled(at, at, fwd, -0.35);
      e.setLocalPosition(at.x - c.x, at.y - c.y - 0, at.z - c.z);
      e.setLocalRotation(new Quat(q.x, q.y, q.z, q.w));
      view.root.addChild(e);
      this.devices++;
    }
  }

  update(dt: number, s: TravelVisualState, events: readonly TravelFeedback[]): void {
    this.time += dt;
    const cam = this.camera.entity;
    this.camPos.copy(cam.getPosition());
    const wt = cam.getWorldTransform();
    wt.getX(this.camRight).normalize();
    wt.getY(this.camUp).normalize();
    for (const e of events) this.onEvent(e);
    if (!s.flight) this.drawPads(s);
    if (s.preview && s.selected && !s.flight && !s.locked) this.drawPreview(s.preview, s.hold);
    this.updateFlight(dt, s);
    this.batch.update(dt, this.camPos, this.camRight, this.camUp);
  }

  private onEvent(e: TravelFeedback): void {
    const R = this.rng;
    if (e.type === 'launch') {
      // Spore puff + bright ring burst off the springcap.
      for (let i = 0; i < 26; i++) {
        tangentPair(e.up, this.t1, this.t2);
        const ang = R.range(0, Math.PI * 2);
        const sp = R.range(2, 6);
        const vx = (this.t1.x * Math.cos(ang) + this.t2.x * Math.sin(ang)) * sp + e.up.x * R.range(1, 7);
        const vy = (this.t1.y * Math.cos(ang) + this.t2.y * Math.sin(ang)) * sp + e.up.y * R.range(1, 7);
        const vz = (this.t1.z * Math.cos(ang) + this.t2.z * Math.sin(ang)) * sp + e.up.z * R.range(1, 7);
        const col = i % 3 === 0 ? CYAN : SPORE;
        this.batch.spawn({ x: e.position.x + e.up.x * 0.8, y: e.position.y + e.up.y * 0.8, z: e.position.z + e.up.z * 0.8, vx, vy, vz, life: R.range(0.6, 1.3), size: R.range(0.12, 0.3), grow: 1.8, r: col[0], g: col[1], b: col[2], drag: 2.2, hold: 0.4 });
      }
      this.ring(e.position, e.up, 1.4, CYAN, 0.5, 5.5);
    } else if (e.type === 'land') {
      // Landing dust + spores and a short ground shock ring.
      for (let i = 0; i < 30; i++) {
        tangentPair(e.up, this.t1, this.t2);
        const ang = R.range(0, Math.PI * 2);
        const sp = R.range(3, 7.5);
        const vx = (this.t1.x * Math.cos(ang) + this.t2.x * Math.sin(ang)) * sp + e.up.x * R.range(0.4, 2.2);
        const vy = (this.t1.y * Math.cos(ang) + this.t2.y * Math.sin(ang)) * sp + e.up.y * R.range(0.4, 2.2);
        const vz = (this.t1.z * Math.cos(ang) + this.t2.z * Math.sin(ang)) * sp + e.up.z * R.range(0.4, 2.2);
        const dust = i % 4 !== 0;
        this.batch.spawn({
          x: e.position.x + e.up.x * 0.2, y: e.position.y + e.up.y * 0.2, z: e.position.z + e.up.z * 0.2, vx, vy, vz,
          life: R.range(0.5, 1.1), size: dust ? R.range(0.25, 0.5) : R.range(0.1, 0.2), grow: dust ? 2.4 : 1.2,
          r: dust ? 0.5 : SPORE[0], g: dust ? 0.46 : SPORE[1], b: dust ? 0.42 : SPORE[2], drag: 3.2, gravity: 4, hold: 0.2,
        });
      }
      this.ring(e.position, e.up, 0.8, AMBER, 0.45, 7);
    }
  }

  /** Expanding ground ring made of short transient ribbons. */
  private ring(at: ReadonlyV3, up: ReadonlyV3, radius: number, col: readonly [number, number, number], life: number, grow: number): void {
    tangentPair(up, this.t1, this.t2);
    const n = 18;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      const r = radius + grow * 0.15;
      set(this.a, at.x + (this.t1.x * Math.cos(a0) + this.t2.x * Math.sin(a0)) * r + up.x * 0.15, at.y + (this.t1.y * Math.cos(a0) + this.t2.y * Math.sin(a0)) * r + up.y * 0.15, at.z + (this.t1.z * Math.cos(a0) + this.t2.z * Math.sin(a0)) * r + up.z * 0.15);
      set(this.b, at.x + (this.t1.x * Math.cos(a1) + this.t2.x * Math.sin(a1)) * r + up.x * 0.15, at.y + (this.t1.y * Math.cos(a1) + this.t2.y * Math.sin(a1)) * r + up.y * 0.15, at.z + (this.t1.z * Math.cos(a1) + this.t2.z * Math.sin(a1)) * r + up.z * 0.15);
      this.batch.ribbon(this.a, this.b, 0.16, 0.16, col[0], col[1], col[2], life, 0);
    }
  }

  private drawPads(s: TravelVisualState): void {
    const cp = this.camPos;
    for (const pad of s.pads) {
      const d = Math.hypot(pad.foot.x - cp.x, pad.foot.y - cp.y, pad.foot.z - cp.z);
      if (d > 70) continue;
      const sel = s.selected === pad;
      const beckon = s.beckon === pad;
      const col = s.locked ? RED : sel ? CYAN : beckon ? AMBER : CYAN;
      const pulse = 0.5 + 0.5 * Math.sin(this.time * (sel ? 6 : 3));
      const k = s.locked ? 0.45 : sel ? 0.75 + 0.25 * pulse : beckon ? 0.5 + 0.5 * pulse : 0.22;
      tangentPair(pad.up, this.t1, this.t2);
      const n = 24;
      const r = 1.75;
      const lift = 0.12;
      for (let i = 0; i < n; i++) {
        if (i % 2 === 1 && !sel && !beckon) continue; // idle: dashed ring
        const a0 = (i / n) * Math.PI * 2 + this.time * 0.4, a1 = ((i + 0.8) / n) * Math.PI * 2 + this.time * 0.4;
        this.circlePoint(this.a, pad.foot, pad.up, r, a0, lift);
        this.circlePoint(this.b, pad.foot, pad.up, r, a1, lift);
        this.batch.segment(this.a, this.b, 0.09, 0.09, col[0] * k, col[1] * k, col[2] * k);
      }
      // Chevrons on the ground pointing toward the destination's tangent direction.
      sub(this.dir, pad.target, pad.foot);
      addScaled(this.dir, this.dir, pad.up, -dot(this.dir, pad.up));
      if (length(this.dir) > 1e-3) {
        normalize(this.dir, this.dir);
        cross(this.t2, this.dir, pad.up);
        for (let c = 0; c < 3; c++) {
          const off = 2.15 + c * 0.32 + ((this.time * 0.8) % 0.32);
          const tip = addScaled(v3(), pad.foot, this.dir, off + 0.18);
          addScaled(tip, tip, pad.up, lift);
          addScaled(this.a, tip, this.dir, -0.2);
          addScaled(this.a, this.a, this.t2, 0.2);
          addScaled(this.b, tip, this.dir, -0.2);
          addScaled(this.b, this.b, this.t2, -0.2);
          const kk = k * (1 - c * 0.25);
          this.batch.segment(this.a, tip, 0.07, 0.07, col[0] * kk, col[1] * kk, col[2] * kk);
          this.batch.segment(this.b, tip, 0.07, 0.07, col[0] * kk, col[1] * kk, col[2] * kk);
        }
      }
      // Soft beacon column when beckoning (readable from across the world).
      if (beckon && !sel && !s.locked) {
        addScaled(this.a, pad.foot, pad.up, 0.6);
        addScaled(this.b, pad.foot, pad.up, 6 + pulse);
        this.batch.segment(this.a, this.b, 0.35, 0.05, AMBER[0] * 0.35, AMBER[1] * 0.35, AMBER[2] * 0.35);
      }
    }
  }

  private circlePoint(out: V3, c: ReadonlyV3, up: ReadonlyV3, r: number, ang: number, lift: number): V3 {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    return set(out,
      c.x + (this.t1.x * ca + this.t2.x * sa) * r + up.x * lift,
      c.y + (this.t1.y * ca + this.t2.y * sa) * r + up.y * lift,
      c.z + (this.t1.z * ca + this.t2.z * sa) * r + up.z * lift);
  }

  /** Bright curved path preview along the planned route; dashes travel toward the destination. */
  private drawPreview(route: TransferRoute, hold: number): void {
    const N = 56;
    const phase = (this.time * 0.9) % 1;
    this.previewSegments = 0;
    bezier(this.a, route, 0);
    for (let i = 1; i <= N; i++) {
      const t = i / N;
      bezier(this.b, route, t);
      const dash = ((t * 7 - phase * 1) % 1 + 1) % 1;
      const on = dash < 0.55;
      const fade = 1 - t * 0.55;
      const k = (on ? 1 : 0.28) * fade * (0.75 + 0.25 * hold);
      const w = 0.08 + t * 0.55;
      this.batch.segment(this.a, this.b, w, w, CYAN[0] * k, CYAN[1] * k, CYAN[2] * k);
      this.previewSegments++;
      set(this.a, this.b.x, this.b.y, this.b.z);
    }
    // Landing reticle at the destination landing circle.
    tangentPair(route.landing.up, this.t1, this.t2);
    for (let i = 0; i < 16; i++) {
      const a0 = (i / 16) * Math.PI * 2, a1 = ((i + 0.7) / 16) * Math.PI * 2;
      this.circlePoint(this.a, route.landing.foot, route.landing.up, 2.6, a0, 0.3);
      this.circlePoint(this.b, route.landing.foot, route.landing.up, 2.6, a1, 0.3);
      this.batch.segment(this.a, this.b, 0.4, 0.4, AMBER[0] * 0.8, AMBER[1] * 0.8, AMBER[2] * 0.8);
    }
    // Hold-to-launch charge: a ring of the pad filling clockwise.
    if (hold > 0) {
      tangentPair(route.pad.up, this.t1, this.t2);
      const n = Math.max(1, Math.round(hold * 24));
      for (let i = 0; i < n; i++) {
        const a0 = (i / 24) * Math.PI * 2, a1 = ((i + 1) / 24) * Math.PI * 2;
        this.circlePoint(this.a, route.pad.foot, route.pad.up, 1.0, a0, 0.95);
        this.circlePoint(this.b, route.pad.foot, route.pad.up, 1.0, a1, 0.95);
        this.batch.segment(this.a, this.b, 0.12, 0.12, 1, 0.95, 0.7);
      }
    }
  }

  private updateFlight(dt: number, s: TravelVisualState): void {
    const f = s.flight;
    const R = this.rng;
    const v = s.playerVel;
    const speed = length(v);
    this.streaksDrawn = 0;
    if (f && dt > 0) {
      // Outgoing spores trailing behind the suit (world-fixed: they stream past).
      this.sporeAcc += dt * (f.phase === 'capture' ? 10 : 26);
      while (this.sporeAcc >= 1) {
        this.sporeAcc -= 1;
        const p = s.playerPos;
        const o = 1.2;
        this.batch.spawn({
          x: p.x + R.range(-o, o) - v.x * 0.05, y: p.y + R.range(-o, o) - v.y * 0.05, z: p.z + R.range(-o, o) - v.z * 0.05,
          vx: R.range(-0.6, 0.6), vy: R.range(-0.6, 0.6), vz: R.range(-0.6, 0.6),
          life: R.range(0.8, 1.6), size: R.range(0.05, 0.12), grow: 1.4, r: SPORE[0] * 0.8, g: SPORE[1] * 0.8, b: SPORE[2] * 0.8, drag: 0.4, hold: 0.5,
        });
      }
    }
    // Speed streaks: world-fixed points around the flight path, drawn as short motion streaks.
    const want = f && f.phase !== 'capture' && speed > 12 ? Math.round(Math.min(1, (speed - 12) / 25) * (this.reducedMotion ? 8 : 22)) : 0;
    let alive = 0;
    for (const st of this.streaks) {
      if (!st.alive) continue;
      st.age += dt;
      const rel = sub(this.a, st.p, s.playerPos);
      const ahead = speed > 1e-3 ? dot(rel, v) / speed : 0;
      if (st.age >= st.life || ahead < -6 || length(rel) > 14) st.alive = false;
      else alive++;
    }
    if (speed > 1e-3) {
      normalize(this.dir, v);
      tangentPair(this.dir, this.t1, this.t2);
      for (const st of this.streaks) {
        if (alive >= want) break;
        if (st.alive) continue;
        const ang = R.range(0, Math.PI * 2);
        const rad = R.range(3.2, 6.5);
        addScaled(st.p, s.playerPos, this.dir, R.range(8, 14));
        addScaled(st.p, st.p, this.t1, Math.cos(ang) * rad);
        addScaled(st.p, st.p, this.t2, Math.sin(ang) * rad);
        st.age = 0;
        st.life = R.range(0.35, 0.7);
        st.alive = true;
        alive++;
      }
      const len = Math.min(1.3, speed * 0.035);
      for (const st of this.streaks) {
        if (!st.alive || !f) continue;
        const fade = Math.sin(Math.min(1, st.age / st.life) * Math.PI) * 0.32;
        addScaled(this.b, st.p, this.dir, -len);
        this.batch.segment(st.p, this.b, 0.02, 0.008, 0.75 * fade, 0.9 * fade, 1 * fade);
        this.streaksDrawn++;
      }
    }
  }
}

/** Two unit tangents ⟂ unit `up`. */
function tangentPair(up: ReadonlyV3, t1: V3, t2: V3): void {
  if (Math.abs(up.y) < 0.9) set(t1, -up.z, 0, up.x);
  else set(t1, 0, up.z, -up.y);
  normalize(t1, t1);
  cross(t2, up, t1);
  normalize(t2, t2);
}

/**
 * VANTA targeting device (model space +Y up, −Z toward the destination): hex foot plate, slim
 * alloy post with an orange VANTA band, a yoke and an emitter ring + lens tilted up to the
 * destination's elevation `elev` (radians). Matte = alloy, glow = lens / band / status lights.
 */
function deviceModel(elev: number): { matte: GeoBuilder; glow: GeoBuilder } {
  // VANTA launch targeting device: hex foot plate, armoured base housing with hazard band and a
  // status screen facing the pad, a sturdy post, a U-yoke holding the emitter head (barrel + cyan
  // lens + orange VANTA ring) tilted to the launch elevation, and a cable run to the pad.
  const matte = new GeoBuilder();
  const glow = new GeoBuilder();
  const alloy = rgb('#2f3747');
  const alloyLight = rgb('#56627a');
  const dark = rgb('#181c24');
  const hazard = rgb('#d3a45f');
  const vanta = rgb('#ff8a3a', 0.85);
  const lens = rgb('#7ff3ff', 1);
  const lensDim = rgb('#2fa8c0', 0.7);
  const box = (t: GeoBuilder, h: P3, at: P3, c: RGBA, bevel = 0.02, tiltX = 0): void => t.append(bevelBox(h[0], h[1], h[2], Math.min(bevel, h[0] * 0.45, h[1] * 0.45, h[2] * 0.45), c), affine(0, tiltX, 0, 1, at));
  // Foot plate (hexagonal) with bolts.
  lathe(matte, { profile: [[0.4, -0.05], [0.42, 0.04], [0.34, 0.08], [0.12, 0.1]], colors: [shade(alloy, 0.7), alloy, alloyLight, alloy], seg: 6 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    lathe(matte, { profile: [[0.025, 0.07], [0.025, 0.1], [0.001, 0.105]], colors: [alloyLight, alloyLight, alloyLight], seg: 6, at: [Math.cos(a) * 0.33, 0, Math.sin(a) * 0.33] });
  }
  // Base housing + hazard band + screen (toward the pad, −X) + side vents.
  box(matte, [0.17, 0.2, 0.15], [0, 0.29, 0], alloy, 0.03);
  box(matte, [0.175, 0.025, 0.155], [0, 0.42, 0], hazard, 0.008);
  box(matte, [0.012, 0.09, 0.11], [-0.18, 0.27, 0], dark, 0.006);
  box(glow, [0.006, 0.07, 0.09], [-0.19, 0.27, 0], lensDim, 0.003);
  box(glow, [0.006, 0.012, 0.06], [-0.193, 0.31, 0.01], lens, 0.002);
  for (let i = 0; i < 4; i++) box(matte, [0.13, 0.008, 0.008], [0.0, 0.17 + i * 0.05, 0.155], dark, 0.003);
  // Status lights on the plate.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    lathe(glow, { profile: [[0.03, 0.08], [0.02, 0.11], [0.001, 0.115]], colors: [lensDim, lens, lens], seg: 5, at: [Math.cos(a) * 0.26, 0, Math.sin(a) * 0.26] });
  }
  // Post + collar.
  lathe(matte, { profile: [[0.085, 0.44], [0.075, 0.78], [0.1, 0.82], [0.1, 0.9]], colors: [alloy, alloyLight, alloy, alloy], seg: 8 });
  lathe(glow, { profile: [[0.088, 0.6], [0.088, 0.66]], colors: [vanta, vanta], seg: 8 });
  // U-yoke.
  box(matte, [0.34, 0.035, 0.07], [0, 0.9, 0], alloyLight, 0.015);
  for (const x of [-0.33, 0.33]) {
    box(matte, [0.03, 0.17, 0.06], [x, 1.05, 0], alloy, 0.012);
    lathe(matte, { profile: [[0.05, -0.04], [0.05, 0.04]], colors: [alloyLight, alloyLight], seg: 8, at: [x, 1.08, 0] });
  }
  // Emitter head: housing, barrel, lens and VANTA ring, built along +Y then tilted toward −Z
  // (the launch direction) by (90° − elev) about the yoke axis.
  const head = new GeoBuilder();
  const headGlow = new GeoBuilder();
  lathe(head, { profile: [[0.14, -0.16], [0.25, -0.08], [0.27, 0.04], [0.2, 0.1], [0.13, 0.12], [0.12, 0.3], [0.15, 0.33]], colors: [alloy, alloyLight, alloyLight, alloy, dark, alloy, alloyLight], seg: 16 });
  lathe(headGlow, { profile: [[0.13, 0.33], [0.1, 0.355], [0.001, 0.37]], colors: [lens, lens, lens], seg: 16 });
  lathe(headGlow, { profile: [[0.272, -0.02], [0.272, 0.03]], colors: [vanta, vanta], seg: 16 });
  lathe(headGlow, { profile: [[0.123, 0.2], [0.123, 0.23]], colors: [lensDim, lensDim], seg: 12 });
  const tilt = -(Math.PI / 2 - Math.max(0.15, Math.min(Math.PI / 2, elev)));
  const m = affine(0, tilt, 0, 1, [0, 1.08, 0]);
  matte.append(head, m);
  glow.append(headGlow, m);
  // Cable run toward the pad along the ground (−X).
  tube(matte, { pts: [[-0.12, 0.12, 0.08], [-0.3, 0.05, 0.1], [-0.7, 0.03, 0.05], [-1.0, 0.03, -0.05]], radii: [0.025, 0.025, 0.025, 0.02], colors: [dark, dark, dark, dark], seg: 5 });
  return { matte, glow };
}
