/**
 * Sky (spec §12.1–12.3 "Sky"): a far, camera-centred dome with a procedural deep-navy →
 * blue-violet nebula gradient, a field of small star sprites with depth-like brightness
 * variation, and a warm sun disc + additive corona aligned with the key light. Unlit, never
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

function unlitMaterial(name: string, scope: ResourceScope, additive = false, depthWrite = false): StandardMaterial {
  const m = new StandardMaterial();
  m.name = name;
  m.useLighting = false;
  m.useFog = false;
  m.useSkybox = false;
  m.diffuse = new Color(0, 0, 0);
  m.emissive = new Color(1, 1, 1);
  m.emissiveVertexColor = true;
  m.emissiveVertexColorChannel = 'rgb';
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

    // Dome: geodesic sphere (no lat/long pole pinch) coloured per vertex.
    const geo = geodesicSphere(14);
    const count = geo.dirs.length / 3;
    const g: MeshData = { positions: new Float32Array(count * 3), normals: new Float32Array(count * 3), colors: new Uint8Array(count * 4), indices: geo.indices };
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

    // Stars: small camera-facing-ish quads on an inner shell (static orientation toward centre).
    const rng = new Rng(o.seed ^ 0x57a5);
    const stars = new GeoBuilder();
    const R = DOME_R * 0.94;
    const tints: RGBA[] = [rgb('#ffffff'), rgb('#cfe0ff'), rgb('#ffe9cc'), rgb('#bfefff')];
    for (let i = 0; i < 1100; i++) {
      const z = rng.range(-1, 1);
      const phi = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(1 - z * z);
      const d: P3 = [r * Math.cos(phi), z, r * Math.sin(phi)];
      // Denser and brighter inside the galactic band.
      const band = Math.exp(-((d[1] * 0.9 + d[0] * 0.3 - 0.1) ** 2) / 0.12);
      if (rng.next() > 0.45 + band * 0.55) continue;
      const mag = Math.pow(rng.next(), 3.2);
      const size = 1.1 + mag * 2.3;
      const bright = 0.3 + mag * 0.7;
      const tint = tints[rng.int(0, tints.length - 1)] as RGBA;
      const col: RGBA = [tint[0] * bright, tint[1] * bright, tint[2] * bright, 255];
      const ref: P3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const u: P3 = norm([ref[1] * d[2] - ref[2] * d[1], ref[2] * d[0] - ref[0] * d[2], ref[0] * d[1] - ref[1] * d[0]]);
      const v: P3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
      const c: P3 = [d[0] * R, d[1] * R, d[2] * R];
      const corner = (a: number, b: number): P3 => [c[0] + (u[0] * a + v[0] * b) * size, c[1] + (u[1] * a + v[1] * b) * size, c[2] + (u[2] * a + v[2] * b) * size];
      // A 4-point "diamond" reads as a soft point at distance.
      stars.flatTri(corner(-1, 0), corner(0, -1), corner(1, 0), col);
      stars.flatTri(corner(-1, 0), corner(1, 0), corner(0, 1), col);
    }
    const starEntity = new Entity('sky-stars');
    starEntity.addComponent('render', { meshInstances: [new MeshInstance(createMesh(device, stars.build(), scope), unlitMaterial('sky-stars', scope, false, true))], castShadows: false, receiveShadows: false });
    this.root.addChild(starEntity);

    // Sun: bright disc + additive corona fans.
    const sun = new GeoBuilder();
    const sd = o.sunDir;
    const ref: P3 = Math.abs(sd.y) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = norm([ref[1] * sd.z - ref[2] * sd.y, ref[2] * sd.x - ref[0] * sd.z, ref[0] * sd.y - ref[1] * sd.x]);
    const v: P3 = [sd.y * u[2] - sd.z * u[1], sd.z * u[0] - sd.x * u[2], sd.x * u[1] - sd.y * u[0]];
    const fan = (dist: number, radius: number, inner: RGBA, outer: RGBA, seg: number): void => {
      const c: P3 = [sd.x * dist, sd.y * dist, sd.z * dist];
      const base = sun.vertexCount;
      sun.vertex(c, [-sd.x, -sd.y, -sd.z], inner);
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        sun.vertex([c[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * radius, c[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * radius, c[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * radius], [-sd.x, -sd.y, -sd.z], outer);
      }
      for (let i = 0; i < seg; i++) sun.tri(base, base + 1 + i, base + 1 + ((i + 1) % seg));
    };
    fan(DOME_R * 0.9, 95, rgb('#4a3018'), rgb('#000000'), 32);
    fan(DOME_R * 0.89, 40, rgb('#a87a48'), rgb('#000000'), 32);
    fan(DOME_R * 0.88, 13, rgb('#fff4dc'), rgb('#ffd59a'), 24);
    const sunEntity = new Entity('sky-sun');
    sunEntity.addComponent('render', { meshInstances: [new MeshInstance(createMesh(device, sun.build(), scope), unlitMaterial('sky-sun', scope, true))], castShadows: false, receiveShadows: false });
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
