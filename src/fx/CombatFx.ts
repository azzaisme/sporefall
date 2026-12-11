/**
 * CombatFx — wildlife and enemy-projectile VFX (spec §7.2, §8.1, §12.4), render-only, pooled in its
 * own additive `FxBatch` (320 quads) so combat feedback never starves the mining effects:
 *  - hit: species-tinted ichor/spore splash, brighter crisp burst on crits, chips of chitin;
 *  - telegraph: glint at the eyes / spitter (paired with the material glow flare and audio);
 *  - spawn: burrow crack ring (Skitter) or spore bloom ring (Sporeling) + puff;
 *  - death: spore burst + ground ring (the view adds the dissolve stream while it collapses);
 *  - bite: snap sparks on a hit, a dust scuff on a miss;
 *  - projectile: glowing head redrawn each frame + short trail sprites; splash on impact, fizzle on
 *    expiry; a sporeling's launch puff at the mouth.
 */
import type { Entity, AppBase } from 'playcanvas';
import { Vec3 } from 'playcanvas';
import type { FeedbackEvent, Gameplay } from '../app/Gameplay';
import type { ResourceScope } from '../app/ResourceScope';
import type { EnemyId } from '../config/enemies';
import { tangentBasis } from '../math/sphere';
import { Rng } from '../math/seededRandom';
import { v3, type ReadonlyV3 } from '../math/vec3';
import type { RadialCamera } from '../player/RadialCamera';
import { FxBatch } from './FxBatch';

type RGB = readonly [number, number, number];

const ICHOR: Readonly<Record<string, RGB>> = { skitter: [1, 0.55, 0.18], sporeling: [0.75, 1, 0.3] };
const SPORE: Readonly<Record<string, RGB>> = { skitter: [1, 0.62, 0.32], sporeling: [0.8, 1, 0.38] };
const CHIP: RGB = [0.32, 0.28, 0.36];
const PROJ: RGB = [0.78, 1, 0.3];

export class CombatFx {
  readonly batch: FxBatch;
  private readonly rng = new Rng(0xc0ba7);
  private readonly camPos = new Vec3();
  private readonly camRight = new Vec3();
  private readonly camUp = new Vec3();
  private readonly t1 = v3();
  private readonly t2 = v3();
  private readonly a = v3();
  private readonly b = v3();
  reducedMotion = false;
  /** Diagnostics. */
  hits = 0;
  deaths = 0;

  constructor(app: AppBase, scope: ResourceScope, parent: Entity, center: ReadonlyV3, private readonly camera: RadialCamera) {
    this.batch = new FxBatch(app, scope, parent, 'combat', 320, 2.4);
    this.batch.gravityCenter.set(center.x, center.y, center.z);
  }

  /** Active world switched: debris falls toward the new world's centre. */
  setCenter(center: ReadonlyV3): void {
    this.batch.gravityCenter.set(center.x, center.y, center.z);
  }

  update(dt: number, events: readonly FeedbackEvent[], gameplay: Gameplay): void {
    for (const e of events) {
      if (e.type === 'enemy') this.onEnemy(e.ev, gameplay);
      else if (e.type === 'projectile') this.onProjectile(e.ev);
    }
    // Live projectiles: glowing head (this frame) + trail particles.
    {
      for (const p of gameplay.enemies.projectiles.projectiles) {
        if (!p.active) continue;
        const sp = Math.hypot(p.vel.x, p.vel.y, p.vel.z) || 1;
        const k = 0.22 / sp;
        this.a.x = p.pos.x - p.vel.x * k; this.a.y = p.pos.y - p.vel.y * k; this.a.z = p.pos.z - p.vel.z * k;
        this.batch.segment(this.a, p.pos, 0.5, 0.36, PROJ[0], PROJ[1], PROJ[2]);
        this.batch.segment(this.a, p.pos, 0.2, 0.16, 1, 1, 0.85);
        if (dt > 0 && this.rng.next() < Math.min(1, dt * 40)) {
          const r = this.rng;
          this.batch.spawn({ x: p.pos.x + r.range(-0.05, 0.05), y: p.pos.y + r.range(-0.05, 0.05), z: p.pos.z + r.range(-0.05, 0.05), vx: r.range(-0.3, 0.3), vy: r.range(-0.3, 0.3), vz: r.range(-0.3, 0.3), life: r.range(0.25, 0.45), size: r.range(0.08, 0.14), grow: 1.8, r: PROJ[0] * 0.7, g: PROJ[1] * 0.8, b: PROJ[2] * 0.6, drag: 2, hold: 0.2 });
        }
      }
    }
    const cam = this.camera.entity;
    this.camPos.copy(cam.getPosition());
    const wt = cam.getWorldTransform();
    wt.getX(this.camRight).normalize();
    wt.getY(this.camUp).normalize();
    this.batch.update(dt, this.camPos, this.camRight, this.camUp);
  }

  clear(): void {
    this.batch.clear();
  }

  private onEnemy(ev: Extract<FeedbackEvent, { type: 'enemy' }>['ev'], gameplay: Gameplay): void {
    const r = this.rng;
    switch (ev.type) {
      case 'hit': {
        this.hits++;
        const c = ICHOR[ev.species] ?? ICHOR.skitter!;
        const up = gameplay.planet.collision.upAt(ev.position, this.t1);
        const n = ev.crit ? 14 : 8;
        for (let i = 0; i < n; i++) {
          const vx = r.range(-1, 1) + up.x * 0.8, vy = r.range(-1, 1) + up.y * 0.8, vz = r.range(-1, 1) + up.z * 0.8;
          const l = Math.hypot(vx, vy, vz) || 1;
          const s = r.range(1.5, ev.crit ? 4.5 : 3.2);
          this.batch.spawn({ x: ev.position.x, y: ev.position.y, z: ev.position.z, vx: (vx / l) * s, vy: (vy / l) * s, vz: (vz / l) * s, life: r.range(0.25, 0.45), size: r.range(0.05, 0.09), grow: 0.6, r: c[0], g: c[1], b: c[2], gravity: 9, drag: 1.4 });
        }
        for (let i = 0; i < 3; i++) {
          this.batch.spawn({ x: ev.position.x, y: ev.position.y, z: ev.position.z, vx: r.range(-1.5, 1.5) + up.x * 2, vy: r.range(-1.5, 1.5) + up.y * 2, vz: r.range(-1.5, 1.5) + up.z * 2, life: r.range(0.3, 0.5), size: r.range(0.04, 0.06), grow: 1, r: CHIP[0], g: CHIP[1], b: CHIP[2], gravity: 12, drag: 0.5 });
        }
        this.batch.spawn({ x: ev.position.x, y: ev.position.y, z: ev.position.z, life: ev.crit ? 0.14 : 0.09, size: ev.crit ? 0.7 : 0.42, grow: 1.5, r: ev.crit ? 1 : c[0], g: ev.crit ? 0.9 : c[1], b: ev.crit ? 0.5 : c[2] });
        break;
      }
      case 'telegraph': {
        const e = gameplay.enemies.get(ev.id);
        if (!e) break;
        const h = e.species === 'skitter' ? 0.42 : 1.42;
        const fwd = e.species === 'skitter' ? 0.62 : 0.7;
        const c = ICHOR[e.species] ?? ICHOR.skitter!;
        const x = e.foot.x + e.up.x * h + e.forward.x * fwd, y = e.foot.y + e.up.y * h + e.forward.y * fwd, z = e.foot.z + e.up.z * h + e.forward.z * fwd;
        this.batch.spawn({ x, y, z, life: e.tuning.attack.telegraphSeconds * 0.9, size: e.species === 'skitter' ? 0.55 : 0.75, grow: 1.6, r: c[0], g: c[1] * 0.9, b: c[2] * 0.8, hold: 0.6 });
        break;
      }
      case 'spawn': {
        if (!ev.emerge) break;
        this.ring(ev.position, ev.up, ev.species === 'skitter' ? 1.1 : 1.4, ev.species === 'skitter' ? [0.9, 0.42, 0.15] : [0.6, 0.9, 0.28], 1.2);
        break;
      }
      case 'death': {
        this.deaths++;
        const c = SPORE[ev.species] ?? SPORE.skitter!;
        const up = ev.up;
        const h = ev.species === 'sporeling' ? 1.1 : 0.45;
        const cx = ev.position.x + up.x * h, cy = ev.position.y + up.y * h, cz = ev.position.z + up.z * h;
        for (let i = 0; i < 26; i++) {
          const vx = r.range(-1, 1) + up.x * 1.2, vy = r.range(-1, 1) + up.y * 1.2, vz = r.range(-1, 1) + up.z * 1.2;
          const l = Math.hypot(vx, vy, vz) || 1;
          const s = r.range(1, 3.2);
          this.batch.spawn({ x: cx, y: cy, z: cz, vx: (vx / l) * s, vy: (vy / l) * s, vz: (vz / l) * s, life: r.range(0.6, 1.1), size: r.range(0.08, 0.16), grow: 2.4, r: c[0] * 0.8, g: c[1] * 0.8, b: c[2] * 0.8, gravity: -0.5, drag: 1.8, hold: 0.3 });
        }
        this.batch.spawn({ x: cx, y: cy, z: cz, life: 0.2, size: 1.3, grow: 1.6, r: c[0], g: c[1], b: c[2] });
        this.ring(ev.position, up, ev.species === 'sporeling' ? 1.6 : 1.2, [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7], 0.6);
        break;
      }
      case 'bite': {
        const p = ev.position;
        if (ev.hit) {
          for (let i = 0; i < 6; i++) this.batch.spawn({ x: p.x, y: p.y, z: p.z, vx: r.range(-2, 2), vy: r.range(-2, 2), vz: r.range(-2, 2), life: r.range(0.12, 0.22), size: r.range(0.05, 0.08), grow: 0.5, r: 1, g: 0.75, b: 0.5, drag: 3 });
        } else {
          for (let i = 0; i < 4; i++) this.batch.spawn({ x: p.x, y: p.y, z: p.z, vx: r.range(-0.6, 0.6), vy: r.range(-0.6, 0.6), vz: r.range(-0.6, 0.6), life: r.range(0.3, 0.5), size: r.range(0.12, 0.2), grow: 2, r: 0.16, g: 0.14, b: 0.15, drag: 3 });
        }
        break;
      }
      case 'strike': {
        if (ev.species !== 'sporeling') break;
        const e = gameplay.enemies.get(ev.id);
        if (!e) break;
        const m = gameplay.enemies.muzzle(e, this.b);
        for (let i = 0; i < 10; i++) {
          this.batch.spawn({ x: m.x, y: m.y, z: m.z, vx: e.forward.x * r.range(1, 3) + r.range(-0.6, 0.6), vy: e.forward.y * r.range(1, 3) + r.range(-0.6, 0.6), vz: e.forward.z * r.range(1, 3) + r.range(-0.6, 0.6), life: r.range(0.3, 0.55), size: r.range(0.08, 0.15), grow: 2.2, r: 0.6, g: 0.85, b: 0.25, drag: 3, hold: 0.2 });
        }
        break;
      }
      default:
        break;
    }
  }

  private onProjectile(ev: Extract<FeedbackEvent, { type: 'projectile' }>['ev']): void {
    const r = this.rng;
    if (ev.type === 'impact') {
      const p = ev.position;
      const n = ev.normal;
      for (let i = 0; i < 14; i++) {
        const vx = n.x + r.range(-1, 1), vy = n.y + r.range(-1, 1), vz = n.z + r.range(-1, 1);
        const l = Math.hypot(vx, vy, vz) || 1;
        const s = r.range(1, 3);
        this.batch.spawn({ x: p.x, y: p.y, z: p.z, vx: (vx / l) * s, vy: (vy / l) * s, vz: (vz / l) * s, life: r.range(0.3, 0.6), size: r.range(0.08, 0.16), grow: 1.8, r: PROJ[0], g: PROJ[1], b: PROJ[2], gravity: 5, drag: 2, hold: 0.2 });
      }
      this.batch.spawn({ x: p.x, y: p.y, z: p.z, life: 0.16, size: 0.9, grow: 1.6, r: PROJ[0], g: PROJ[1], b: PROJ[2] });
    } else if (ev.type === 'expired') {
      const p = ev.position;
      for (let i = 0; i < 6; i++) this.batch.spawn({ x: p.x, y: p.y, z: p.z, vx: r.range(-0.6, 0.6), vy: r.range(-0.6, 0.6), vz: r.range(-0.6, 0.6), life: r.range(0.3, 0.5), size: r.range(0.1, 0.16), grow: 2, r: PROJ[0] * 0.5, g: PROJ[1] * 0.5, b: PROJ[2] * 0.4, drag: 2 });
    }
  }

  /** Ground-hugging ring of short ribbons (emergence cracks / death bloom). */
  private ring(c: ReadonlyV3, up: ReadonlyV3, radius: number, col: RGB, life: number): void {
    tangentBasis(up, this.t1, this.t2);
    const N = 14;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 0.7) / N) * Math.PI * 2;
      const r0 = radius * (0.85 + this.rng.next() * 0.3);
      this.a.x = c.x + (this.t1.x * Math.cos(a0) + this.t2.x * Math.sin(a0)) * r0 + up.x * 0.05;
      this.a.y = c.y + (this.t1.y * Math.cos(a0) + this.t2.y * Math.sin(a0)) * r0 + up.y * 0.05;
      this.a.z = c.z + (this.t1.z * Math.cos(a0) + this.t2.z * Math.sin(a0)) * r0 + up.z * 0.05;
      this.b.x = c.x + (this.t1.x * Math.cos(a1) + this.t2.x * Math.sin(a1)) * r0 + up.x * 0.05;
      this.b.y = c.y + (this.t1.y * Math.cos(a1) + this.t2.y * Math.sin(a1)) * r0 + up.y * 0.05;
      this.b.z = c.z + (this.t1.z * Math.cos(a1) + this.t2.z * Math.sin(a1)) * r0 + up.z * 0.05;
      this.batch.ribbon(this.a, this.b, 0.09, 0.05, col[0], col[1], col[2], life);
    }
  }

  /** Visible-species glow colour (HUD markers reuse it). */
  static ichor(species: EnemyId): RGB {
    return ICHOR[species] ?? ICHOR.skitter!;
  }
}
