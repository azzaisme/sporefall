/**
 * FxBatch — pooled, capped camera-facing quads in ONE dynamic mesh (one draw call per batch),
 * additive and unlit (spec §12.4, §14.6: no per-particle entities, no unbounded trails).
 *
 * Two primitive kinds share the same vertex layout:
 *  - sprites: soft round particles (sparks, dust, flashes, pickup halos) with velocity, radial
 *    gravity, drag, growth and fade;
 *  - ribbons: segments A→B with a soft cross-section (tracers, beam core/glow, rings, streaks),
 *    either transient (with a lifetime) or immediate (redrawn every frame, e.g. the mining beam).
 * The texture is a generated radial gradient (no external assets). Capacity is fixed; when full,
 * the oldest transient element is recycled (combat feedback always shows).
 */
import {
  BLEND_ADDITIVE, BoundingBox, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, Mesh, MeshInstance,
  PIXELFORMAT_RGBA8, PRIMITIVE_TRIANGLES, StandardMaterial, Texture, Vec3, type AppBase, type GraphicsDevice,
} from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import type { ReadonlyV3 } from '../math/vec3';

export interface SpriteSpec {
  x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  life: number;
  size: number;
  /** Final size multiplier over the lifetime. */
  grow?: number;
  r: number; g: number; b: number;
  /** Gravity acceleration toward `gravityCenter` (m/s²). */
  gravity?: number;
  drag?: number;
  /** Fade curve: 0 linear, 1 = hold then fast fade. */
  hold?: number;
}

interface Sprite {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  age: number; life: number; size: number; grow: number; r: number; g: number; b: number; gravity: number; drag: number; hold: number;
  alive: boolean;
  /** Drawn at least once (short effects stay visible on very low frame rates). */
  drawn: boolean;
}

interface Ribbon {
  ax: number; ay: number; az: number; bx: number; by: number; bz: number;
  w0: number; w1: number; r: number; g: number; b: number;
  age: number; life: number; alive: boolean; drawn: boolean;
  /** Frames drawn so far (tracers stay ≥ 2 frames even at very low frame rates). */
  frames: number;
  /** 0 = fade both ends; 1 = tracer: tail fades first (moves toward head). */
  travel: number;
}

/** Sprites sample the whole radial gradient; ribbons only its centre line (soft across, even along). */
const SPRITE_UV = [0, 0, 1, 0, 1, 1, 0, 1];
const RIBBON_UV = [0.5, 0, 0.5, 0, 0.5, 1, 0.5, 1];

let sharedTexture: { device: GraphicsDevice; tex: Texture } | null = null;

/** Radial soft-glow texture (generated once per device; owned by the first scope that makes it). */
export function glowTexture(device: GraphicsDevice, scope: ResourceScope): Texture {
  if (sharedTexture && sharedTexture.device === device) return sharedTexture.tex;
  const N = 64;
  const tex = new Texture(device, { name: 'fx-glow', width: N, height: N, format: PIXELFORMAT_RGBA8, mipmaps: true, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR });
  const px = tex.lock() as Uint8Array;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = (x + 0.5) / N * 2 - 1;
      const dy = (y + 0.5) / N * 2 - 1;
      const d = Math.min(1, Math.hypot(dx, dy));
      // Bright core + soft halo.
      const v = Math.pow(1 - d, 2.2) * 0.75 + Math.pow(Math.max(0, 1 - d * 2.4), 2) * 0.25;
      const i = (y * N + x) * 4;
      const c = Math.round(Math.min(1, v) * 255);
      px[i] = c;
      px[i + 1] = c;
      px[i + 2] = c;
      px[i + 3] = 255;
    }
  }
  tex.unlock();
  sharedTexture = { device, tex };
  scope.add(() => {
    tex.destroy();
    if (sharedTexture?.tex === tex) sharedTexture = null;
  });
  return tex;
}

export function additiveMaterial(name: string, tex: Texture, intensity: number, scope: ResourceScope): StandardMaterial {
  const m = new StandardMaterial();
  m.name = name;
  m.useLighting = false;
  m.useSkybox = false;
  m.useFog = false;
  m.diffuse = new Color(0, 0, 0);
  m.emissive = new Color(1, 1, 1);
  m.emissiveMap = tex;
  m.emissiveVertexColor = true;
  m.emissiveVertexColorChannel = 'rgb';
  m.emissiveIntensity = intensity;
  m.blendType = BLEND_ADDITIVE;
  m.depthWrite = false;
  m.cull = CULLFACE_NONE;
  m.update();
  scope.own(m);
  return m;
}

export class FxBatch {
  /** Fraction of every batch's sprite pool in use (render quality preset; 1 = full pool). */
  static budgetScale = 1;
  readonly entity: Entity;
  private readonly mesh: Mesh;
  private readonly positions: Float32Array;
  private readonly colors: Uint8Array;
  private readonly uvs: Float32Array;
  private readonly sprites: Sprite[] = [];
  private readonly ribbons: Ribbon[] = [];
  private readonly immediate: Ribbon[] = [];
  private immediateCount = 0;
  /** Sprites drawn this frame only (steady glows: heart halo, beacon lamp). */
  private readonly points: { x: number; y: number; z: number; size: number; r: number; g: number; b: number }[] = [];
  private pointCount = 0;
  private spriteCursor = 0;
  private ribbonCursor = 0;
  private quads = 0;
  /** Planet centre used for sprite gravity. */
  readonly gravityCenter = new Vec3();
  /** Diagnostics. */
  lastQuadCount = 0;

  constructor(app: AppBase, scope: ResourceScope, parent: Entity, name: string, readonly capacity: number, intensity: number, layers?: number[]) {
    const device = app.graphicsDevice;
    const tex = glowTexture(device, scope);
    const material = additiveMaterial(`fx-${name}`, tex, intensity, scope);
    const v = capacity * 4;
    this.positions = new Float32Array(v * 3);
    this.colors = new Uint8Array(v * 4);
    const uvs = new Float32Array(v * 2);
    this.uvs = uvs;
    const idx = new Uint16Array(capacity * 6);
    for (let q = 0; q < capacity; q++) {
      uvs.set(SPRITE_UV, q * 8);
      idx.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6);
    }
    this.mesh = new Mesh(device);
    this.mesh.setPositions(this.positions);
    this.mesh.setColors32(this.colors);
    this.mesh.setUvs(0, uvs);
    this.mesh.setIndices(idx);
    this.mesh.update(PRIMITIVE_TRIANGLES, false);
    this.mesh.aabb = new BoundingBox(new Vec3(0, 0, 0), new Vec3(1e4, 1e4, 1e4));
    scope.own(this.mesh);
    const mi = new MeshInstance(this.mesh, material);
    mi.cull = false;
    this.entity = new Entity(`fx-${name}`);
    this.entity.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false, ...(layers ? { layers } : {}) });
    parent.addChild(this.entity);
    // Pools (half sprites / half ribbons by default; both bounded by the quad capacity at draw).
    const spriteCap = Math.floor(capacity * 0.6);
    for (let i = 0; i < spriteCap; i++) this.sprites.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, size: 0, grow: 1, r: 0, g: 0, b: 0, gravity: 0, drag: 0, hold: 0, alive: false, drawn: false });
    for (let i = 0; i < capacity - spriteCap; i++) this.ribbons.push(newRibbon());
    for (let i = 0; i < 64; i++) this.immediate.push(newRibbon());
  }

  get activeSprites(): number {
    let n = 0;
    for (const s of this.sprites) if (s.alive) n++;
    return n;
  }

  get activeRibbons(): number {
    let n = 0;
    for (const r of this.ribbons) if (r.alive) n++;
    return n;
  }

  spawn(s: SpriteSpec): void {
    const p = this.nextSprite();
    p.x = s.x; p.y = s.y; p.z = s.z;
    p.vx = s.vx ?? 0; p.vy = s.vy ?? 0; p.vz = s.vz ?? 0;
    p.age = 0; p.life = Math.max(0.01, s.life); p.size = s.size; p.grow = s.grow ?? 1;
    p.r = s.r; p.g = s.g; p.b = s.b; p.gravity = s.gravity ?? 0; p.drag = s.drag ?? 0; p.hold = s.hold ?? 0;
    p.alive = true;
    p.drawn = false;
  }

  /** Transient ribbon A→B. `travel` 1 = tracer (tail chases head). */
  ribbon(a: ReadonlyV3, b: ReadonlyV3, w0: number, w1: number, r: number, g: number, bl: number, life: number, travel = 0): void {
    const q = this.nextRibbon();
    setRibbon(q, a, b, w0, w1, r, g, bl);
    q.age = 0;
    q.life = Math.max(0.01, life);
    q.travel = travel;
    q.alive = true;
    q.drawn = false;
    q.frames = 0;
  }

  /** Ribbon drawn this frame only (beam). */
  segment(a: ReadonlyV3, b: ReadonlyV3, w0: number, w1: number, r: number, g: number, bl: number): void {
    if (this.immediateCount >= this.immediate.length) return;
    const q = this.immediate[this.immediateCount++]!;
    setRibbon(q, a, b, w0, w1, r, g, bl);
    q.age = 0;
    q.life = 1;
    q.travel = 0;
  }

  /** Glow sprite drawn this frame only (no lifetime / no motion). */
  point(p: ReadonlyV3, size: number, r: number, g: number, b: number): void {
    if (this.pointCount >= 64) return;
    let q = this.points[this.pointCount];
    if (!q) this.points.push((q = { x: 0, y: 0, z: 0, size: 0, r: 0, g: 0, b: 0 }));
    q.x = p.x; q.y = p.y; q.z = p.z; q.size = size; q.r = r; q.g = g; q.b = b;
    this.pointCount++;
  }

  clear(): void {
    this.pointCount = 0;
    for (const s of this.sprites) s.alive = false;
    for (const r of this.ribbons) r.alive = false;
    this.immediateCount = 0;
  }

  /** Advance (dt real seconds; 0 when paused) and rebuild the mesh facing the camera. */
  update(dt: number, cam: Vec3, camRight: Vec3, camUp: Vec3): void {
    this.quads = 0;
    const gc = this.gravityCenter;
    for (const s of this.sprites) {
      if (!s.alive) continue;
      s.age += dt;
      if (s.age >= s.life) {
        if (s.drawn) {
          s.alive = false;
          continue;
        }
        s.age = s.life * 0.5;
      }
      s.drawn = true;
      if (dt > 0) {
        if (s.gravity !== 0) {
          let gx = gc.x - s.x, gy = gc.y - s.y, gz = gc.z - s.z;
          const l = Math.hypot(gx, gy, gz) || 1;
          gx /= l; gy /= l; gz /= l;
          s.vx += gx * s.gravity * dt; s.vy += gy * s.gravity * dt; s.vz += gz * s.gravity * dt;
        }
        if (s.drag > 0) {
          const k = Math.max(0, 1 - s.drag * dt);
          s.vx *= k; s.vy *= k; s.vz *= k;
        }
        s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      }
      const t = s.age / s.life;
      const fade = s.hold > 0 ? (t < s.hold ? 1 : 1 - (t - s.hold) / (1 - s.hold)) : 1 - t;
      const size = s.size * (1 + (s.grow - 1) * t);
      this.writeSprite(s.x, s.y, s.z, size, s.r * fade, s.g * fade, s.b * fade, camRight, camUp);
    }
    for (const r of this.ribbons) {
      if (!r.alive) continue;
      r.age += dt;
      if (r.age >= r.life) {
        if (r.frames >= 2) {
          r.alive = false;
          continue;
        }
        r.age = r.life * (r.frames === 0 ? 0.25 : 0.6);
      }
      r.drawn = true;
      r.frames++;
      const t = r.age / r.life;
      if (r.travel > 0) {
        // Tracer: the visible segment shrinks from the tail toward the head.
        const tail = Math.min(1, t * 0.85);
        const ax = r.ax + (r.bx - r.ax) * tail, ay = r.ay + (r.by - r.ay) * tail, az = r.az + (r.bz - r.az) * tail;
        const f = 1 - t * 0.6;
        this.writeRibbon(ax, ay, az, r.bx, r.by, r.bz, r.w0, r.w1, r.r * f, r.g * f, r.b * f, cam);
      } else {
        const f = 1 - t;
        this.writeRibbon(r.ax, r.ay, r.az, r.bx, r.by, r.bz, r.w0, r.w1, r.r * f, r.g * f, r.b * f, cam);
      }
    }
    for (let i = 0; i < this.immediateCount; i++) {
      const r = this.immediate[i]!;
      this.writeRibbon(r.ax, r.ay, r.az, r.bx, r.by, r.bz, r.w0, r.w1, r.r, r.g, r.b, cam);
    }
    this.immediateCount = 0;
    for (let i = 0; i < this.pointCount; i++) {
      const q = this.points[i]!;
      this.writeSprite(q.x, q.y, q.z, q.size, q.r, q.g, q.b, camRight, camUp);
    }
    this.pointCount = 0;
    this.lastQuadCount = this.quads;
    // Zero the rest of the previously used range (degenerate quads) and upload.
    this.positions.fill(0, this.quads * 12);
    this.mesh.setPositions(this.positions);
    this.mesh.setColors32(this.colors);
    this.mesh.setUvs(0, this.uvs);
    this.mesh.update(PRIMITIVE_TRIANGLES, false);
    const prim = this.mesh.primitive[0];
    if (prim) prim.count = this.quads * 6;
    this.entity.enabled = this.quads > 0;
  }

  private writeSprite(x: number, y: number, z: number, size: number, r: number, g: number, b: number, R: Vec3, U: Vec3): void {
    if (this.quads >= this.capacity) return;
    const h = size * 0.5;
    const rx = R.x * h, ry = R.y * h, rz = R.z * h;
    const ux = U.x * h, uy = U.y * h, uz = U.z * h;
    const p = this.positions;
    const o = this.quads * 12;
    p[o] = x - rx - ux; p[o + 1] = y - ry - uy; p[o + 2] = z - rz - uz;
    p[o + 3] = x + rx - ux; p[o + 4] = y + ry - uy; p[o + 5] = z + rz - uz;
    p[o + 6] = x + rx + ux; p[o + 7] = y + ry + uy; p[o + 8] = z + rz + uz;
    p[o + 9] = x - rx + ux; p[o + 10] = y - ry + uy; p[o + 11] = z - rz + uz;
    this.uvs.set(SPRITE_UV, this.quads * 8);
    this.writeColor(r, g, b);
    this.quads++;
  }

  private writeRibbon(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w0: number, w1: number, r: number, g: number, b: number, cam: Vec3): void {
    if (this.quads >= this.capacity) return;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const mx = (ax + bx) * 0.5 - cam.x, my = (ay + by) * 0.5 - cam.y, mz = (az + bz) * 0.5 - cam.z;
    // side = normalize(d × toCamera)
    let sx = dy * mz - dz * my, sy = dz * mx - dx * mz, sz = dx * my - dy * mx;
    const l = Math.hypot(sx, sy, sz);
    if (!(l > 1e-9)) return;
    sx /= l; sy /= l; sz /= l;
    const h0 = w0 * 0.5, h1 = w1 * 0.5;
    const p = this.positions;
    const o = this.quads * 12;
    p[o] = ax - sx * h0; p[o + 1] = ay - sy * h0; p[o + 2] = az - sz * h0;
    p[o + 3] = bx - sx * h1; p[o + 4] = by - sy * h1; p[o + 5] = bz - sz * h1;
    p[o + 6] = bx + sx * h1; p[o + 7] = by + sy * h1; p[o + 8] = bz + sz * h1;
    p[o + 9] = ax + sx * h0; p[o + 10] = ay + sy * h0; p[o + 11] = az + sz * h0;
    this.uvs.set(RIBBON_UV, this.quads * 8);
    this.writeColor(r, g, b);
    this.quads++;
  }

  private writeColor(r: number, g: number, b: number): void {
    const c = this.colors;
    const o = this.quads * 16;
    const R = byte(r), G = byte(g), B = byte(b);
    for (let k = 0; k < 4; k++) {
      c[o + k * 4] = R;
      c[o + k * 4 + 1] = G;
      c[o + k * 4 + 2] = B;
      c[o + k * 4 + 3] = 255;
    }
  }

  private nextSprite(): Sprite {
    // Quality preset budget (§14.6): Low uses a smaller slice of the pool; sprites outside the slice
    // simply age out after a preset change.
    const n = Math.max(8, Math.min(this.sprites.length, Math.ceil(this.sprites.length * FxBatch.budgetScale)));
    if (this.spriteCursor >= n) this.spriteCursor = 0;
    for (let i = 0; i < n; i++) {
      const k = (this.spriteCursor + i) % n;
      if (!this.sprites[k]!.alive) {
        this.spriteCursor = (k + 1) % n;
        return this.sprites[k]!;
      }
    }
    // Full: recycle the next one in rotation (oldest-ish).
    const s = this.sprites[this.spriteCursor]!;
    this.spriteCursor = (this.spriteCursor + 1) % n;
    return s;
  }

  private nextRibbon(): Ribbon {
    for (let i = 0; i < this.ribbons.length; i++) {
      const k = (this.ribbonCursor + i) % this.ribbons.length;
      if (!this.ribbons[k]!.alive) {
        this.ribbonCursor = (k + 1) % this.ribbons.length;
        return this.ribbons[k]!;
      }
    }
    const r = this.ribbons[this.ribbonCursor]!;
    this.ribbonCursor = (this.ribbonCursor + 1) % this.ribbons.length;
    return r;
  }
}

function newRibbon(): Ribbon {
  return { ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, w0: 0, w1: 0, r: 0, g: 0, b: 0, age: 0, life: 1, alive: false, drawn: false, frames: 0, travel: 0 };
}

function setRibbon(q: Ribbon, a: ReadonlyV3, b: ReadonlyV3, w0: number, w1: number, r: number, g: number, bl: number): void {
  q.ax = a.x; q.ay = a.y; q.az = a.z; q.bx = b.x; q.by = b.y; q.bz = b.z;
  q.w0 = w0; q.w1 = w1; q.r = r; q.g = g; q.b = bl;
}

function byte(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
}
