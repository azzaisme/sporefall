/**
 * Debris (chunk 16a): drifting asteroid rubble in a thick shell around the belt — dark faceted
 * plum-charcoal rocks with lighter sunlit facets, a few carrying faint magenta fungal veins, and a
 * loose clump toward the sun so some rocks silhouette against its corona. World space (real
 * parallax during flights), lit by the sun / fills, fogged with the belt haze; one merged mesh =
 * one draw call, no shadows, no collision. The shell starts beyond the belt vantage (escape /
 * overview cameras stay inside it). Drifts slowly about the belt centroid (static under reduced
 * motion). Low quality keeps every other rock.
 */
import { Color, Entity, MeshInstance, StandardMaterial, type AppBase } from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import { Rng } from '../math/seededRandom';
import { createMesh } from './MeshFactory';
import { GeoBuilder, rgb, type P3 } from './GeoBuilder';
import { boulder, fungalVeins } from './ProceduralModels';
import { maskedEmissive } from './MaterialLibrary';
import { applySurface } from './Surfaces';

export interface DebrisOptions {
  readonly seed: number;
  readonly center: { readonly x: number; readonly y: number; readonly z: number };
  /** Belt span: max distance of any world surface from the centroid (m). */
  readonly span: number;
  /** Unit direction toward the sun. */
  readonly sunDir: { readonly x: number; readonly y: number; readonly z: number };
}

export class Debris {
  readonly root: Entity;
  readonly count: number;
  private readonly lowEntity: Entity;
  private readonly fullEntity: Entity;
  /** Chunk 19 (High / Ultra): a second, nearer and denser belt of small rocks (one more draw). */
  private readonly richEntity: Entity;
  readonly richCount: number;
  private angle = 0;
  reducedMotion = false;

  constructor(app: AppBase, scope: ResourceScope, o: DebrisOptions) {
    const rng = new Rng(o.seed);
    const full = new GeoBuilder();
    const low = new GeoBuilder();
    const base = rgb('#3a3048'), top = rgb('#94849e'), band = rgb('#463a56');
    const accent = rgb('#ff4fc4');
    const inner = o.span * 1.8 + 40;
    const outer = o.span * 2.7 + 120;
    let n = 0;
    const place = (d: P3, dist: number, size: number): void => {
      const at: P3 = [d[0] * dist, d[1] * dist, d[2] * dist];
      for (const b of n % 2 === 0 ? [full, low] : [full]) {
        const r2 = new Rng(o.seed + n * 7919);
        boulder(b, r2, { r: size, flat: r2.range(0.55, 0.95), base, top, band, jitter: 0.32, at, yaw: r2.range(0, 6.28), coarse: size < 5 });
        if (size > 6 && n % 3 === 0) fungalVeins(b, r2, { c: [at[0], at[1] + size * 0.3, at[2]], r: size * 0.9, ry: size * 0.6, count: 2, accent, thick: 1.6 });
      }
      n++;
    };
    // Shell: denser toward a tilted band plane so it reads as a debris ring, not a sphere of dots.
    const bandN: P3 = norm([0.25, 1, -0.15]);
    for (let i = 0; i < 260; i++) {
      const z = rng.range(-1, 1);
      const phi = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(1 - z * z);
      let d: P3 = [r * Math.cos(phi), z, r * Math.sin(phi)];
      const off = d[0] * bandN[0] + d[1] * bandN[1] + d[2] * bandN[2];
      if (Math.abs(off) > 0.35 && rng.chance(0.7)) {
        const k = off * rng.range(0.6, 0.95);
        d = norm([d[0] - bandN[0] * k, d[1] - bandN[1] * k, d[2] - bandN[2] * k]);
      }
      const size = 1.2 + Math.pow(rng.next(), 3) * 11;
      place(d, rng.range(inner, outer), size);
    }
    // Sun clump: rocks scattered in a ~14° cone toward the sun.
    const s: P3 = [o.sunDir.x, o.sunDir.y, o.sunDir.z];
    for (let i = 0; i < 18; i++) {
      const j: P3 = [rng.range(-0.25, 0.25), rng.range(-0.25, 0.25), rng.range(-0.25, 0.25)];
      place(norm([s[0] + j[0], s[1] + j[1], s[2] + j[2]]), rng.range(inner * 1.2, outer), 1.5 + Math.pow(rng.next(), 2.5) * 7);
    }
    this.count = n;
    // Chunk 19 rich layer: ~300 smaller rocks closer in (between the worlds and the outer shell)
    // and a second clump toward the sun, so the sky reads busier like the reference's debris field.
    const rich = new GeoBuilder();
    const rrng = new Rng(o.seed ^ 0x51c4);
    let m = 0;
    const near0 = o.span * 1.15 + 20, near1 = o.span * 1.9 + 60;
    for (let i = 0; i < 300; i++) {
      const z = rrng.range(-1, 1);
      const phi = rrng.range(0, Math.PI * 2);
      const r = Math.sqrt(1 - z * z);
      let d: P3 = [r * Math.cos(phi), z, r * Math.sin(phi)];
      const off = d[0] * bandN[0] + d[1] * bandN[1] + d[2] * bandN[2];
      if (Math.abs(off) > 0.25 && rrng.chance(0.8)) {
        const k = off * rrng.range(0.7, 0.98);
        d = norm([d[0] - bandN[0] * k, d[1] - bandN[1] * k, d[2] - bandN[2] * k]);
      }
      const dist = rrng.range(near0, near1);
      const size = 0.6 + Math.pow(rrng.next(), 3) * 4.5;
      const r2 = new Rng(o.seed + 104729 + m * 7919);
      boulder(rich, r2, { r: size, flat: r2.range(0.55, 0.95), base, top, band, jitter: 0.32, at: [d[0] * dist, d[1] * dist, d[2] * dist], yaw: r2.range(0, 6.28), coarse: true });
      m++;
    }
    for (let i = 0; i < 40; i++) {
      const j: P3 = [rrng.range(-0.3, 0.3), rrng.range(-0.3, 0.3), rrng.range(-0.3, 0.3)];
      const d = norm([s[0] + j[0], s[1] + j[1], s[2] + j[2]]);
      const dist = rrng.range(near0, outer);
      const r2 = new Rng(o.seed + 204729 + m * 7919);
      boulder(rich, r2, { r: 0.8 + Math.pow(rrng.next(), 2.5) * 4, flat: r2.range(0.55, 0.95), base, top, band, jitter: 0.32, at: [d[0] * dist, d[1] * dist, d[2] * dist], yaw: r2.range(0, 6.28), coarse: true });
      m++;
    }
    this.richCount = m;
    const mat = new StandardMaterial();
    mat.name = 'debris';
    mat.diffuse = new Color(1, 1, 1);
    mat.diffuseVertexColor = true;
    mat.vertexColorGamma = true;
    applySurface(mat, 'debris');
    maskedEmissive(mat, 1.4);
    mat.update();
    scope.own(mat);
    this.root = scope.own(new Entity('debris'));
    this.fullEntity = new Entity('debris-full');
    this.fullEntity.addComponent('render', { meshInstances: [new MeshInstance(createMesh(app.graphicsDevice, full.build(), scope), mat)], castShadows: false, receiveShadows: false });
    this.lowEntity = new Entity('debris-low');
    this.lowEntity.addComponent('render', { meshInstances: [new MeshInstance(createMesh(app.graphicsDevice, low.build(), scope), mat)], castShadows: false, receiveShadows: false });
    this.lowEntity.enabled = false;
    this.richEntity = new Entity('debris-rich');
    this.richEntity.addComponent('render', { meshInstances: [new MeshInstance(createMesh(app.graphicsDevice, rich.build(), scope), mat)], castShadows: false, receiveShadows: false });
    this.richEntity.enabled = false;
    this.root.addChild(this.richEntity);
    this.root.addChild(this.fullEntity);
    this.root.addChild(this.lowEntity);
    this.root.setPosition(o.center.x, o.center.y, o.center.z);
    this.axis = norm([bandN[0], bandN[1], bandN[2]]);
  }

  private readonly axis: P3;

  /** Low quality: every other rock. */
  setLow(low: boolean): void {
    this.lowEntity.enabled = low;
    this.fullEntity.enabled = !low;
  }

  /** Chunk 19 (High / Ultra): the extra near debris layer. */
  setRich(on: boolean): void {
    this.richEntity.enabled = on;
  }

  update(dt: number): void {
    if (this.reducedMotion || dt <= 0) return;
    this.angle += dt * 0.0035;
    const h = this.angle * 0.5;
    const sn = Math.sin(h);
    this.root.setRotation(this.axis[0] * sn, this.axis[1] * sn, this.axis[2] * sn, Math.cos(h));
  }
}

function norm(p: P3): P3 {
  const l = Math.hypot(p[0], p[1], p[2]) || 1;
  return [p[0] / l, p[1] / l, p[2] / l];
}
