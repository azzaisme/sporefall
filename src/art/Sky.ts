/**
 * Sky (spec §12.1–12.3 "Sky"; chunk 16a look): a far, camera-centred dome with a procedural
 * purple-black → violet / magenta nebula gradient and thin nebula wisps, ~1.9k soft round stars (power-law
 * magnitudes, temperature tints, glints on the brightest), dim distant dust along the galactic
 * band, and a large orange-gold mottled sun disc with a wide corona and faint rays aligned with the key light.
 * All geometry is generated once per run (no textures, no per-frame work). Unlit, never
 * collides, never casts shadows, drawn without depth writes so world geometry always wins.
 * Built once per run from a seed; follows the camera position every frame (infinitely far).
 */
import { BLEND_ADDITIVE, Color, CULLFACE_NONE, Entity, MeshInstance, StandardMaterial, type AppBase, type Vec3 } from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import { createMesh } from './MeshFactory';
import { GeoBuilder, mixColor, rgb, type P3, type RGBA } from './GeoBuilder';
import { SimplexNoise3, smoothstep } from '../math/noise';
import { Rng } from '../math/seededRandom';
import { geodesicSphere, type MeshData } from '../world/PlanetGeometry';
import type { V3 } from '../math/vec3';

const DOME_R = 950;

function unlitMaterial(name: string, scope: ResourceScope, additive = false, depthWrite = false, intensity = 1): StandardMaterial {
  const m = new StandardMaterial();
  m.name = name;
  m.useLighting = false;
  m.useFog = false;
  m.useSkybox = false;
  m.diffuse = new Color(0, 0, 0);
  m.emissive = new Color(1, 1, 1);
  m.emissiveVertexColor = true;
  m.emissiveVertexColorChannel = 'rgb';
  m.emissiveIntensity = intensity;
  m.vertexColorGamma = true;
  m.depthWrite = depthWrite;
  m.cull = CULLFACE_NONE;
  if (additive) m.blendType = BLEND_ADDITIVE;
  m.update();
  scope.own(m);
  return m;
}

export interface SkyOptions {
  readonly seed: number;
  /** Unit direction TOWARD the sun. */
  readonly sunDir: V3;
  readonly zenith: string;
  readonly haze: string;
}

export class Sky {
  readonly root: Entity;
  /** Chunk 19 (High / Ultra): extra nebula layers, faint stars and a second dust band (one draw). */
  private readonly rich: Entity;

  setRich(on: boolean): void {
    this.rich.enabled = on;
  }

  constructor(app: AppBase, scope: ResourceScope, o: SkyOptions) {
    const device = app.graphicsDevice;
    this.root = scope.own(new Entity('sky'));
    const noise = new SimplexNoise3(o.seed ^ 0x5eed);
    // Chunk 16a palette: purple-black space with magenta / violet nebula and a little teal.
    const deep = rgb('#06030d');
    const navy = rgb(o.zenith);
    const haze = rgb(o.haze);
    const violet = rgb('#3c1a58');
    const teal = rgb('#0f3442');
    const warm = rgb('#4a2a36');
    const pink = rgb('#7a2266');
    const teal2 = rgb('#1a4c5e');
    const magenta = rgb('#5e1a5a');

    // Dome: geodesic sphere (no lat/long pole pinch) coloured per vertex.
    const geo = geodesicSphere(30);
    const count = geo.dirs.length / 3;
    const g: MeshData = { positions: new Float32Array(count * 3), normals: new Float32Array(count * 3), colors: new Uint8Array(count * 4), indices: geo.indices.slice() };
    for (let i = 0; i < count * 3; i++) {
      g.positions[i] = geo.dirs[i] as number;
      g.normals[i] = -(geo.dirs[i] as number);
    }
    const pos = g.positions;
    for (let i = 0; i < pos.length / 3; i++) {
      const x = pos[i * 3] as number, y = pos[i * 3 + 1] as number, z = pos[i * 3 + 2] as number;
      const l = Math.hypot(x, y, z);
      const dx = x / l, dy = y / l, dz = z / l;
      // Nebula: a few broad bands of colour on a deep base.
      const n1 = noise.fbm(dx * 1.1, dy * 1.1, dz * 1.1, 3) * 0.5 + 0.5;
      const n2 = noise.fbm(dx * 2.2 + 7, dy * 2.2 - 2, dz * 2.2 + 4, 3) * 0.5 + 0.5;
      const band = Math.exp(-((dy * 0.9 + dx * 0.3 - 0.1) ** 2) / 0.12); // a soft galactic band
      let c: RGBA = mixColor(deep, navy, 0.35 + smoothstep(0.2, 0.8, n1) * 0.5);
      c = mixColor(c, violet, smoothstep(0.5, 0.95, n2) * 0.6 * band + smoothstep(0.7, 1, n1) * 0.3);
      c = mixColor(c, magenta, smoothstep(0.6, 0.95, n2) * smoothstep(0.45, 0.85, n1) * 0.55);
      c = mixColor(c, teal, smoothstep(0.62, 0.95, n1 * n2 * 1.6) * 0.3 * (1 - band));
      c = mixColor(c, haze, band * 0.3);
      // Nebula wisps: thin ridged filaments, violet-pink near the band, teal away from it.
      const w = 1 - Math.abs(noise.fbm(dx * 3.4 + 11, dy * 3.4 + 3, dz * 3.4 - 6, 4));
      const wisp = smoothstep(0.76, 0.97, w) * smoothstep(0.3, 0.75, n1);
      c = mixColor(c, band > 0.3 ? pink : teal2, wisp * 0.38);
      const sunDot = dx * o.sunDir.x + dy * o.sunDir.y + dz * o.sunDir.z;
      c = mixColor(c, warm, smoothstep(0.55, 1.0, sunDot) * 0.6);
      g.colors[i * 4] = c[0];
      g.colors[i * 4 + 1] = c[1];
      g.colors[i * 4 + 2] = c[2];
      g.colors[i * 4 + 3] = 255;
      pos[i * 3] = dx * DOME_R;
      pos[i * 3 + 1] = dy * DOME_R;
      pos[i * 3 + 2] = dz * DOME_R;
    }
    const domeEntity = new Entity('sky-dome');
    domeEntity.addComponent('render', { meshInstances: [new MeshInstance(createMesh(device, g, scope), unlitMaterial('sky-dome', scope))], castShadows: false, receiveShadows: false });
    this.root.addChild(domeEntity);

    // Stars: soft round points (additive radial fans: bright centre fading to black at the rim,
    // so they read as round glows rather than square sprites), power-law magnitudes, tinted by
    // temperature, denser in the galactic band. The brightest few get faint four-point glints.
    const rng = new Rng(o.seed ^ 0x57a5);
    const stars = new GeoBuilder();
    const R = DOME_R * 0.94;
    const tints: RGBA[] = [rgb('#ffffff'), rgb('#cfe0ff'), rgb('#ffe9cc'), rgb('#bfefff'), rgb('#ffd2c4')];
    const black: RGBA = [0, 0, 0, 255];
    const basis = (d: P3): [P3, P3] => {
      const ref: P3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const u: P3 = norm([ref[1] * d[2] - ref[2] * d[1], ref[2] * d[0] - ref[0] * d[2], ref[0] * d[1] - ref[1] * d[0]]);
      const v: P3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
      return [u, v];
    };
    const glow = (g: GeoBuilder, d: P3, dist: number, rad: number, col: RGBA, seg: number, rot = 0, sx = 1, sy = 1): void => {
      const [u, v] = basis(d);
      const c: P3 = [d[0] * dist, d[1] * dist, d[2] * dist];
      const nrm: P3 = [-d[0], -d[1], -d[2]];
      const base = g.vertexCount;
      g.vertex(c, nrm, col);
      for (let i = 0; i < seg; i++) {
        const a = rot + (i / seg) * Math.PI * 2;
        const ca = Math.cos(a) * rad * sx, sa = Math.sin(a) * rad * sy;
        const cr = Math.cos(rot), sr = Math.sin(rot);
        const x = ca * cr - sa * sr, y = ca * sr + sa * cr;
        g.vertex([c[0] + u[0] * x + v[0] * y, c[1] + u[1] * x + v[1] * y, c[2] + u[2] * x + v[2] * y], nrm, black);
      }
      for (let i = 0; i < seg; i++) g.tri(base, base + 1 + i, base + 1 + ((i + 1) % seg));
    };
    for (let i = 0; i < 2600; i++) {
      const z = rng.range(-1, 1);
      const phi = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(1 - z * z);
      const d: P3 = [r * Math.cos(phi), z, r * Math.sin(phi)];
      const band = Math.exp(-((d[1] * 0.9 + d[0] * 0.3 - 0.1) ** 2) / 0.12);
      if (rng.next() > 0.35 + band * 0.65) continue;
      const mag = Math.pow(rng.next(), 4.2);
      const bright = 0.32 + mag * 0.95;
      const tint = tints[rng.int(0, tints.length - 1)] as RGBA;
      const col: RGBA = [Math.min(255, tint[0] * bright), Math.min(255, tint[1] * bright), Math.min(255, tint[2] * bright), 255];
      const size = 1.4 + mag * 3.4;
      glow(stars, d, R, size, col, 6, rng.range(0, 1));
      if (mag > 0.5) {
        // Wide faint halo + thin cross glint on the brightest stars.
        const hc: RGBA = [col[0] * 0.2, col[1] * 0.2, col[2] * 0.22, 255];
        glow(stars, d, R * 0.999, size * 3, hc, 8);
      }
      if (mag > 0.85) {
        const gc: RGBA = [col[0] * 0.3, col[1] * 0.3, col[2] * 0.34, 255];
        glow(stars, d, R * 0.998, size * 3.6, gc, 4, 0, 1, 0.07);
        glow(stars, d, R * 0.998, size * 3.6, gc, 4, Math.PI / 2, 1, 0.07);
      }
    }
    // Distant dust: large, very dim warm/violet glows along the galactic band (depth behind stars).
    const dust = new GeoBuilder();
    const dustCols: RGBA[] = [rgb('#3a1a44'), rgb('#22183c'), rgb('#40202e'), rgb('#18303a')];
    for (let i = 0; i < 90; i++) {
      const z = rng.range(-1, 1);
      const phi = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(1 - z * z);
      const d: P3 = [r * Math.cos(phi), z, r * Math.sin(phi)];
      const band = Math.exp(-((d[1] * 0.9 + d[0] * 0.3 - 0.1) ** 2) / 0.08);
      if (rng.next() > band * 0.9 + 0.05) continue;
      const c = dustCols[rng.int(0, dustCols.length - 1)] as RGBA;
      const k = 0.5 + rng.next() * 0.6;
      glow(dust, d, DOME_R * 0.96, rng.range(40, 120), [c[0] * k, c[1] * k, c[2] * k, 255], 12, rng.range(0, 3), 1, rng.range(0.35, 0.8));
    }
    const dustEntity = new Entity('sky-dust');
    dustEntity.addComponent('render', { meshInstances: [new MeshInstance(createMesh(device, dust.build(), scope), unlitMaterial('sky-dust', scope, true))], castShadows: false, receiveShadows: false });
    this.root.addChild(dustEntity);
    const starEntity = new Entity('sky-stars');
    starEntity.addComponent('render', { meshInstances: [new MeshInstance(createMesh(device, stars.build(), scope), unlitMaterial('sky-stars', scope, true))], castShadows: false, receiveShadows: false });
    this.root.addChild(starEntity);

    // Sun (chunk 16a): a large orange-gold disc (~3° radius) with a mottled, limb-darkened
    // surface and a wide warm corona — HDR emissive so Medium/High bloom it into a glow.
    const sun = new GeoBuilder();
    const sd = o.sunDir;
    const sp: P3 = [sd.x, sd.y, sd.z];
    // Chunk 18: a very wide, faint violet-rose halo (atmospheric scatter around the disc), drawn
    // first and furthest so the existing corona layers sit on top of it.
    glow(sun, sp, DOME_R * 0.903, 430, rgb('#2c1030'), 40);
    glow(sun, sp, DOME_R * 0.9, 230, rgb('#2a120a'), 40);
    glow(sun, sp, DOME_R * 0.897, 130, rgb('#5a2a10'), 40);
    glow(sun, sp, DOME_R * 0.894, 80, rgb('#a85a1c'), 40);
    glow(sun, sp, DOME_R * 0.891, 58, rgb('#e0882c'), 36);
    for (let i = 0; i < 8; i++) glow(sun, sp, DOME_R * 0.888, 120 + (i % 2) * 60, rgb('#4a2a14'), 4, (i / 8) * Math.PI + 0.3, 1, 0.025);
    {
      const [u, v] = basis(sp);
      const dist = DOME_R * 0.885;
      const c: P3 = [sp[0] * dist, sp[1] * dist, sp[2] * dist];
      const nrm: P3 = [-sp[0], -sp[1], -sp[2]];
      const core = rgb('#fff2c0'), mid = rgb('#ffc451'), limb = rgb('#ff8a22'), spot = rgb('#e8661a');
      const R = 44;
      const rings = 7, seg = 40;
      const base = sun.vertexCount;
      sun.vertex(c, nrm, core);
      for (let r = 1; r <= rings; r++) {
        const t = r / rings;
        for (let i = 0; i < seg; i++) {
          const a = (i / seg) * Math.PI * 2;
          const x = Math.cos(a) * t * R, y = Math.sin(a) * t * R;
          const p: P3 = [c[0] + u[0] * x + v[0] * y, c[1] + u[1] * x + v[1] * y, c[2] + u[2] * x + v[2] * y];
          // Granulation: noise mottling stronger toward the limb.
          const m = noise.fbm(p[0] * 0.08, p[1] * 0.08, p[2] * 0.08, 3) * 0.5 + 0.5;
          let col = t < 0.55 ? mixColor(core, mid, t / 0.55) : mixColor(mid, limb, (t - 0.55) / 0.45);
          col = mixColor(col, spot, smoothstep(0.55, 0.85, m) * (0.25 + t * 0.4));
          sun.vertex(p, nrm, col);
        }
      }
      for (let i = 0; i < seg; i++) sun.tri(base, base + 1 + i, base + 1 + ((i + 1) % seg));
      for (let r = 1; r < rings; r++) {
        const r0 = base + 1 + (r - 1) * seg, r1 = base + 1 + r * seg;
        for (let i = 0; i < seg; i++) {
          const j = (i + 1) % seg;
          sun.tri(r0 + i, r1 + i, r1 + j);
          sun.tri(r0 + i, r1 + j, r0 + j);
        }
      }
    }
    // Chunk 19 rich layer: layered nebula clouds (overlapping elongated soft glows in magenta,
    // violet and teal at three depths), ~2.5k faint background stars and a few bright distant
    // clusters — the reference's busy, painterly sky. Additive, one draw, High / Ultra only.
    {
      const rrng = new Rng(o.seed ^ 0x2b7e);
      const rich = new GeoBuilder();
      const cloudCols: RGBA[] = [rgb('#4a1450'), rgb('#2c1a5c'), rgb('#123848'), rgb('#561c3e'), rgb('#3a1060')];
      for (let i = 0; i < 70; i++) {
        const z = rrng.range(-1, 1);
        const phi = rrng.range(0, Math.PI * 2);
        const r = Math.sqrt(1 - z * z);
        const d: P3 = [r * Math.cos(phi), z, r * Math.sin(phi)];
        const band = Math.exp(-((d[1] * 0.9 + d[0] * 0.3 - 0.1) ** 2) / 0.14);
        if (rrng.next() > band * 0.85 + 0.08) continue;
        const c = cloudCols[rrng.int(0, cloudCols.length - 1)] as RGBA;
        const k = rrng.range(0.35, 0.75);
        const layer = rrng.int(0, 2);
        glow(rich, d, DOME_R * (0.95 - layer * 0.004), rrng.range(90, 260), [c[0] * k, c[1] * k, c[2] * k, 255], 14, rrng.range(0, 3), 1, rrng.range(0.25, 0.6));
      }
      for (let i = 0; i < 2600; i++) {
        const z = rrng.range(-1, 1);
        const phi = rrng.range(0, Math.PI * 2);
        const r = Math.sqrt(1 - z * z);
        const d: P3 = [r * Math.cos(phi), z, r * Math.sin(phi)];
        const tint = tints[rrng.int(0, tints.length - 1)] as RGBA;
        const b = 0.16 + Math.pow(rrng.next(), 3) * 0.4;
        glow(rich, d, R * 1.001, 0.9 + rrng.next() * 1.2, [tint[0] * b, tint[1] * b, tint[2] * b, 255], 5, rrng.range(0, 1));
      }
      for (let i = 0; i < 6; i++) {
        const z = rrng.range(-0.6, 0.6);
        const phi = rrng.range(0, Math.PI * 2);
        const r = Math.sqrt(1 - z * z);
        const d: P3 = [r * Math.cos(phi), z, r * Math.sin(phi)];
        glow(rich, d, R * 0.999, rrng.range(10, 22), rgb('#2a2440'), 10, rrng.range(0, 3), 1, rrng.range(0.3, 0.6));
        for (let k = 0; k < 18; k++) {
          const j: P3 = norm([d[0] + rrng.range(-0.012, 0.012), d[1] + rrng.range(-0.012, 0.012), d[2] + rrng.range(-0.012, 0.012)]);
          glow(rich, j, R * 0.998, rrng.range(0.8, 1.6), rgb('#d8d0ff'), 5);
        }
      }
      this.rich = new Entity('sky-rich');
      this.rich.addComponent('render', { meshInstances: [new MeshInstance(createMesh(device, rich.build(), scope), unlitMaterial('sky-rich', scope, true))], castShadows: false, receiveShadows: false });
      this.rich.enabled = false;
      this.root.addChild(this.rich);
    }
    const sunEntity = new Entity('sky-sun');
    sunEntity.addComponent('render', { meshInstances: [new MeshInstance(createMesh(device, sun.build(), scope), unlitMaterial('sky-sun', scope, true, false, 2.6))], castShadows: false, receiveShadows: false });
    this.root.addChild(sunEntity);
  }

  /** Keep the sky centred on the camera so it behaves as infinitely distant. */
  follow(cameraPos: Vec3): void {
    this.root.setPosition(cameraPos);
  }
}

function norm(p: P3): P3 {
  const l = Math.hypot(p[0], p[1], p[2]) || 1;
  return [p[0] / l, p[1] / l, p[2] / l];
}
