/**
 * Sky (spec §12.1–12.3 "Sky"): a far, camera-centred dome with a procedural deep-navy →
 * blue-violet nebula gradient and thin nebula wisps, ~1.9k soft round stars (power-law
 * magnitudes, temperature tints, glints on the brightest), dim distant dust along the galactic
 * band, and a warm sun disc with a layered corona and faint rays aligned with the key light.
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

  constructor(app: AppBase, scope: ResourceScope, o: SkyOptions) {
    const device = app.graphicsDevice;
    this.root = scope.own(new Entity('sky'));
    const noise = new SimplexNoise3(o.seed ^ 0x5eed);
    const deep = rgb('#080d1d');
    const navy = rgb(o.zenith === '#080d1d' ? '#171d36' : o.zenith);
    const haze = rgb(o.haze);
    const violet = rgb('#3a2b5c');
    const teal = rgb('#123c4a');
    const warm = rgb('#3d3552');
    const pink = rgb('#5a2e5e');
    const teal2 = rgb('#1f4a5c');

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
      let c: RGBA = mixColor(deep, navy, 0.55 + smoothstep(0.2, 0.8, n1) * 0.45);
      c = mixColor(c, violet, smoothstep(0.55, 0.95, n2) * 0.55 * band + smoothstep(0.7, 1, n1) * 0.25);
      c = mixColor(c, teal, smoothstep(0.62, 0.95, n1 * n2 * 1.6) * 0.35);
      c = mixColor(c, haze, band * 0.35);
      // Nebula wisps: thin ridged filaments, violet-pink near the band, teal away from it.
      const w = 1 - Math.abs(noise.fbm(dx * 3.4 + 11, dy * 3.4 + 3, dz * 3.4 - 6, 4));
      const wisp = smoothstep(0.78, 0.97, w) * smoothstep(0.35, 0.75, n1);
      c = mixColor(c, band > 0.4 ? pink : teal2, wisp * 0.32);
      const sunDot = dx * o.sunDir.x + dy * o.sunDir.y + dz * o.sunDir.z;
      c = mixColor(c, warm, smoothstep(0.6, 1.0, sunDot) * 0.5);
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
    const dustCols: RGBA[] = [rgb('#2a1d3a'), rgb('#1d2a40'), rgb('#33242c'), rgb('#18303a')];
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

    // Sun: hot disc, layered corona and a few long faint rays (additive).
    const sun = new GeoBuilder();
    const sd = o.sunDir;
    const sp: P3 = [sd.x, sd.y, sd.z];
    glow(sun, sp, DOME_R * 0.9, 150, rgb('#2a1a10'), 40);
    glow(sun, sp, DOME_R * 0.895, 70, rgb('#5a3a1c'), 40);
    glow(sun, sp, DOME_R * 0.89, 30, rgb('#c08a52'), 32);
    for (let i = 0; i < 6; i++) glow(sun, sp, DOME_R * 0.888, 80 + (i % 2) * 35, rgb('#3a2818'), 4, (i / 6) * Math.PI + 0.3, 1, 0.03);
    // Disc: flat bright core with a thin soft limb.
    {
      const [u, v] = basis(sp);
      const dist = DOME_R * 0.885;
      const c: P3 = [sp[0] * dist, sp[1] * dist, sp[2] * dist];
      const nrm: P3 = [-sp[0], -sp[1], -sp[2]];
      const core = rgb('#fff8ea'), limb = rgb('#ffd8a0');
      const base = sun.vertexCount;
      sun.vertex(c, nrm, core);
      const seg = 32;
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const x = Math.cos(a), y = Math.sin(a);
        sun.vertex([c[0] + (u[0] * x + v[0] * y) * 11, c[1] + (u[1] * x + v[1] * y) * 11, c[2] + (u[2] * x + v[2] * y) * 11], nrm, core);
        sun.vertex([c[0] + (u[0] * x + v[0] * y) * 14, c[1] + (u[1] * x + v[1] * y) * 14, c[2] + (u[2] * x + v[2] * y) * 14], nrm, limb);
      }
      for (let i = 0; i < seg; i++) {
        const a0 = base + 1 + i * 2, a1 = base + 1 + ((i + 1) % seg) * 2;
        sun.tri(base, a0, a1);
        sun.tri(a0, a0 + 1, a1 + 1);
        sun.tri(a0, a1 + 1, a1);
      }
    }
    const sunEntity = new Entity('sky-sun');
    sunEntity.addComponent('render', { meshInstances: [new MeshInstance(createMesh(device, sun.build(), scope), unlitMaterial('sky-sun', scope, true, false, 2.2))], castShadows: false, receiveShadows: false });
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
