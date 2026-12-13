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
import { copy, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { GroundDecals } from './GroundDecals';
import type { CollisionWorld } from '../world/CollisionWorld';
import type { RadialCamera } from '../player/RadialCamera';
import { FxBatch } from './FxBatch';

type RGB = readonly [number, number, number];

const ICHOR: Readonly<Record<string, RGB>> = { skitter: [1, 0.55, 0.18], sporeling: [0.75, 1, 0.3], leaper: [1, 0.3, 0.75], bulwark: [0.35, 1, 0.82], nodekeeper: [0.62, 0.8, 1] };
const SPORE: Readonly<Record<string, RGB>> = { skitter: [1, 0.62, 0.32], sporeling: [0.8, 1, 0.38], leaper: [1, 0.42, 0.8], bulwark: [0.45, 1, 0.85], nodekeeper: [0.7, 0.85, 1] };
/** Threat warning colour (spec §12.2 #FF6A40) for painted telegraphs. */
const WARN: RGB = [1, 0.42, 0.25];
const IVORY: RGB = [1, 0.93, 0.78];
const POD: RGB = [1, 0.55, 0.15];
const POOL: RGB = [0.62, 1, 0.3];
/** Telegraph glint (height, forward) per species. */
const GLINT: Readonly<Record<string, readonly [number, number, number]>> = { skitter: [0.42, 0.62, 0.55], sporeling: [1.42, 0.7, 0.75], leaper: [0.86, 0.72, 0.6], bulwark: [0.6, 1.2, 0.7], nodekeeper: [1.85, 0.6, 1.1] };

interface TransientRing {
  readonly centre: V3;
  readonly up: V3;
  readonly radius: number;
  age: number;
  readonly life: number;
  readonly col: RGB;
  readonly grow: boolean;
}
const CHIP: RGB = [0.32, 0.28, 0.36];
const PROJ: RGB = [0.78, 1, 0.3];
const NODE_PROJ: RGB = [0.6, 0.78, 1];
const projCol = (species: string): RGB => (species === 'nodekeeper' ? NODE_PROJ : PROJ);

export class CombatFx {
  readonly batch: FxBatch;
  readonly decals: GroundDecals;
  private readonly rings: TransientRing[] = [];
  private time = 0;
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

  constructor(app: AppBase, scope: ResourceScope, parent: Entity, center: ReadonlyV3, private readonly camera: RadialCamera, collision: CollisionWorld) {
    this.batch = new FxBatch(app, scope, parent, 'combat', 420, 2.4);
    this.batch.gravityCenter.set(center.x, center.y, center.z);
    this.decals = new GroundDecals(app, scope, parent, collision);
  }

  /** Active world switched: debris falls toward the new world's centre, decals follow its terrain. */
  setCenter(center: ReadonlyV3, collision?: CollisionWorld): void {
    this.batch.gravityCenter.set(center.x, center.y, center.z);
    if (collision) this.decals.setCollision(collision);
    this.rings.length = 0;
  }

  update(dt: number, events: readonly FeedbackEvent[], gameplay: Gameplay): void {
    this.time += dt;
    for (const e of events) {
      if (e.type === 'enemy') this.onEnemy(e.ev, gameplay);
      else if (e.type === 'projectile') this.onProjectile(e.ev);
      else if (e.type === 'environment') this.onEnvironment(e.ev);
    }
    this.paintTelegraphs(dt, gameplay);
    // Live projectiles: glowing head (this frame) + trail particles.
    {
      for (const p of gameplay.enemies.projectiles.projectiles) {
        if (!p.active) continue;
        const sp = Math.hypot(p.vel.x, p.vel.y, p.vel.z) || 1;
        const k = 0.22 / sp;
        this.a.x = p.pos.x - p.vel.x * k; this.a.y = p.pos.y - p.vel.y * k; this.a.z = p.pos.z - p.vel.z * k;
        const PC = projCol(p.sourceSpecies);
        this.batch.segment(this.a, p.pos, 0.5, 0.36, PC[0], PC[1], PC[2]);
        this.batch.segment(this.a, p.pos, 0.2, 0.16, 1, 1, 0.85);
        if (dt > 0 && this.rng.next() < Math.min(1, dt * 40)) {
          const r = this.rng;
          this.batch.spawn({ x: p.pos.x + r.range(-0.05, 0.05), y: p.pos.y + r.range(-0.05, 0.05), z: p.pos.z + r.range(-0.05, 0.05), vx: r.range(-0.3, 0.3), vy: r.range(-0.3, 0.3), vz: r.range(-0.3, 0.3), life: r.range(0.25, 0.45), size: r.range(0.08, 0.14), grow: 1.8, r: PC[0] * 0.7, g: PC[1] * 0.8, b: PC[2] * 0.6, drag: 2, hold: 0.2 });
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
    this.rings.length = 0;
  }

  /**
   * Painted ground telegraphs, rebuilt every frame from the simulation: Leaper landing warning
   * (ring + pulsing fill at the committed point, through the whole crouch and flight), Bulwark
   * charge lane (windup) and stun ring, Nodekeeper wave ring (+ its 9 m reach during the windup) and
   * root ring, hazard pool edges + fills, pod rupture rings.
   */
  private paintTelegraphs(dt: number, g: Gameplay): void {
    const D = this.decals;
    const t = this.time;
    const flick = this.reducedMotion ? 0.85 : 0.75 + 0.25 * Math.sin(t * 18);
    for (const e of g.enemies.enemies) {
      if (e.state === 'death') continue;
      if (e.species === 'leaper' && ((e.state === 'telegraph') || e.airborne)) {
        const r = 2;
        const k = e.state === 'telegraph' ? 0.55 + 0.45 * e.telegraph : 1;
        D.ring(e.land, e.up, r, 0.32, WARN[0] * k * flick, WARN[1] * k * flick, WARN[2] * k * flick, 28);
        D.ring(e.land, e.up, r * 0.55, 0.14, WARN[0] * k * 0.6, WARN[1] * k * 0.6, WARN[2] * k * 0.6, 20, 0.5, t * 2);
        D.blob(e.land, e.up, r * (0.6 + 0.4 * k), WARN[0] * 0.35 * k, WARN[1] * 0.25 * k, WARN[2] * 0.2 * k);
      } else if (e.species === 'bulwark') {
        if (e.state === 'telegraph') {
          const k = 0.4 + 0.6 * e.telegraph;
          D.lane(e.foot, e.attackDir, e.up, 9, 1.7, WARN[0] * k, WARN[1] * k, WARN[2] * k, t * 1.5);
        } else if (e.exposed > 0) {
          const c = ICHOR.bulwark!;
          D.ring(e.foot, e.up, 1.5, 0.18, c[0] * flick, c[1] * flick, c[2] * flick, 24, 0.5, t * 3);
        }
      } else if (e.species === 'nodekeeper' && e.state === 'telegraph') {
        const k = 0.35 + 0.65 * e.telegraph;
        if (e.attackKind === 0) {
          // Wave: its full reach (9 m) — get beyond it or be ready to jump.
          D.ring(e.foot, e.up, 9, 0.3, WARN[0] * k, WARN[1] * k, WARN[2] * k, 48, 0.55, t);
          D.ring(e.foot, e.up, 1.6 + e.telegraph * 0.6, 0.4, WARN[0] * k, WARN[1] * k * 0.8, WARN[2] * k * 0.6, 24);
        } else if (e.attackKind === 2) {
          const c = ICHOR.nodekeeper!;
          D.ring(e.foot, e.up, 2.2, 0.25, c[0] * k, c[1] * k, c[2] * k, 24, 0.4, -t * 2);
          D.blob(e.foot, e.up, 2.4, c[0] * 0.25 * k, c[1] * 0.25 * k, c[2] * 0.3 * k);
        }
      }
    }
    // Surface wave rings expanding from Nodekeepers (bright band = the jumpable front).
    for (const w of g.enemies.waves) {
      const k = 1 - Math.max(0, (w.radius - w.maxRadius * 0.75) / (w.maxRadius * 0.25)) * 0.6;
      D.ring(w.centre, w.up, w.radius, 0.55, WARN[0] * k, WARN[1] * k, WARN[2] * k, 48);
      D.ring(w.centre, w.up, Math.max(0.1, w.radius - 0.5), 0.3, 0.7 * k, 0.8 * k, 1 * k, 48);
    }
    // Hazard pools: visible edge + low fill, fading out over the last second.
    for (const p of g.hazards.pools) {
      const fade = Math.min(1, (p.life - p.age) / 1, p.age / 0.25);
      const armed = p.age >= 0.35 ? 1 : 0.5;
      D.ring(p.pos, p.up, p.radius, 0.22, POOL[0] * fade * armed, POOL[1] * fade * armed, POOL[2] * fade * armed, 24);
      D.blob(p.pos, p.up, p.radius * 1.05, POOL[0] * 0.3 * fade, POOL[1] * 0.3 * fade, POOL[2] * 0.25 * fade);
      if (dt > 0 && this.rng.next() < dt * 10 * fade) {
        const r = this.rng;
        const a = r.range(0, Math.PI * 2), rad = r.range(0, p.radius * 0.9);
        tangentBasis(p.up, this.t1, this.t2);
        const x = p.pos.x + (this.t1.x * Math.cos(a) + this.t2.x * Math.sin(a)) * rad, y = p.pos.y + (this.t1.y * Math.cos(a) + this.t2.y * Math.sin(a)) * rad, z = p.pos.z + (this.t1.z * Math.cos(a) + this.t2.z * Math.sin(a)) * rad;
        this.batch.spawn({ x, y, z, vx: p.up.x * 0.6, vy: p.up.y * 0.6, vz: p.up.z * 0.6, life: r.range(0.4, 0.8), size: r.range(0.08, 0.16), grow: 1.8, r: POOL[0] * 0.6, g: POOL[1] * 0.7, b: POOL[2] * 0.5, drag: 1.5, hold: 0.3 });
      }
    }
    // Transient rings (pod rupture warning / blast, landing shock, summon burrows).
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]!;
      r.age += dt;
      if (r.age >= r.life) {
        this.rings.splice(i, 1);
        continue;
      }
      const u = r.age / r.life;
      const rad = r.grow ? r.radius * (0.35 + 0.65 * Math.sqrt(u)) : r.radius;
      const k = 1 - u;
      D.ring(r.centre, r.up, rad, 0.28, r.col[0] * k, r.col[1] * k, r.col[2] * k, 32);
    }
    D.flush();
  }

  private pushRing(centre: ReadonlyV3, up: ReadonlyV3, radius: number, life: number, col: RGB, grow: boolean): void {
    if (this.rings.length >= 24) this.rings.shift();
    this.rings.push({ centre: copy(v3(), centre), up: copy(v3(), up), radius, age: 0, life, col, grow });
  }

  private burst(c: ReadonlyV3, up: ReadonlyV3, n: number, col: RGB, speed: number, size: number, life: number): void {
    const r = this.rng;
    for (let i = 0; i < n; i++) {
      const vx = r.range(-1, 1) + up.x * 0.9, vy = r.range(-1, 1) + up.y * 0.9, vz = r.range(-1, 1) + up.z * 0.9;
      const l = Math.hypot(vx, vy, vz) || 1;
      const s = r.range(speed * 0.4, speed);
      this.batch.spawn({ x: c.x, y: c.y, z: c.z, vx: (vx / l) * s, vy: (vy / l) * s, vz: (vz / l) * s, life: r.range(life * 0.6, life), size: r.range(size * 0.6, size), grow: 2, r: col[0], g: col[1], b: col[2], gravity: 2, drag: 1.8, hold: 0.25 });
    }
  }

  private onEnvironment(ev: Extract<FeedbackEvent, { type: 'environment' }>['ev']): void {
    switch (ev.type) {
      case 'podHit':
        this.burst(ev.position, this.upOf(ev.position), 5, POD, 2, 0.1, 0.4);
        break;
      case 'podRupture':
        // Warning ring of the blast radius (shape + colour), then the blast itself.
        this.pushRing(ev.position, ev.up, ev.radius, 0.45, WARN, false);
        break;
      case 'podBlast': {
        this.pushRing(ev.position, ev.up, 4, 0.5, POD, true);
        this.burst(ev.position, ev.up, 34, POD, 6, 0.22, 0.8);
        this.burst(ev.position, ev.up, 14, [1, 0.9, 0.55], 3, 0.35, 0.35);
        this.batch.spawn({ x: ev.position.x, y: ev.position.y, z: ev.position.z, life: 0.22, size: 3.2, grow: 1.4, r: 1, g: 0.7, b: 0.35 });
        break;
      }
      case 'veinHit':
        this.burst(ev.position, this.upOf(ev.position), 6, [1, 0.5, 0.35], 2, 0.1, 0.45);
        break;
      case 'veinSevered':
        this.pushRing(ev.position, ev.up, 2.5, 0.8, [1, 0.45, 0.3], true);
        this.burst(ev.position, ev.up, 30, [1, 0.5, 0.32], 4, 0.18, 1);
        this.burst(ev.position, ev.up, 12, [0.9, 0.88, 0.8], 2.5, 0.12, 1.2);
        break;
    }
  }

  private upOf(p: ReadonlyV3): V3 {
    const g = this.batch.gravityCenter;
    const d = v3(p.x - g.x, p.y - g.y, p.z - g.z);
    const l = Math.hypot(d.x, d.y, d.z) || 1;
    d.x /= l; d.y /= l; d.z /= l;
    return d;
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
        if (!ev.armoured) {
          // Chunk 16a: hot orange impact star + sparks on flesh hits (ichor above keeps the species tint).
          this.batch.spawn({ x: ev.position.x, y: ev.position.y, z: ev.position.z, life: 0.07, size: ev.crit ? 0.8 : 0.55, grow: 1.9, r: 1, g: 0.62, b: 0.2 });
          for (let i = 0; i < (ev.crit ? 8 : 5); i++) {
            const vx = r.range(-1, 1) + up.x, vy = r.range(-1, 1) + up.y, vz = r.range(-1, 1) + up.z;
            const l = Math.hypot(vx, vy, vz) || 1;
            const s = r.range(3, 6.5);
            this.batch.spawn({ x: ev.position.x, y: ev.position.y, z: ev.position.z, vx: (vx / l) * s, vy: (vy / l) * s, vz: (vz / l) * s, life: r.range(0.12, 0.22), size: r.range(0.03, 0.05), grow: 0.3, r: 1, g: 0.58, b: 0.16, gravity: 8, drag: 1.2 });
          }
        }
        if (ev.armoured) {
          // Deflect: hard ivory sparks glancing off the shell (distinct from the ichor splash).
          for (let i = 0; i < 7; i++) this.batch.spawn({ x: ev.position.x, y: ev.position.y, z: ev.position.z, vx: r.range(-3, 3) + up.x * 2, vy: r.range(-3, 3) + up.y * 2, vz: r.range(-3, 3) + up.z * 2, life: r.range(0.12, 0.25), size: r.range(0.03, 0.06), grow: 0.4, r: IVORY[0], g: IVORY[1], b: IVORY[2], gravity: 8, drag: 0.8 });
        }
        break;
      }
      case 'telegraph': {
        const e = gameplay.enemies.get(ev.id);
        if (!e) break;
        const [h, fwd, size] = GLINT[e.species] ?? GLINT.skitter!;
        const c = ICHOR[e.species] ?? ICHOR.skitter!;
        const hh = e.species === 'nodekeeper' && e.attackKind === 1 ? 3.1 : h;
        const x = e.foot.x + e.up.x * hh + e.forward.x * fwd, y = e.foot.y + e.up.y * hh + e.forward.y * fwd, z = e.foot.z + e.up.z * hh + e.forward.z * fwd;
        this.batch.spawn({ x, y, z, life: e.telegraphDuration * 0.9, size, grow: 1.6, r: c[0], g: c[1] * 0.9, b: c[2] * 0.8, hold: 0.6 });
        if (e.species === 'bulwark' || (e.species === 'nodekeeper' && e.attackKind !== 1)) this.burst(e.foot, e.up, 10, [0.35, 0.3, 0.28], 1.5, 0.22, 0.8);
        break;
      }
      case 'spawn': {
        if (!ev.emerge) break;
        const c = ICHOR[ev.species] ?? ICHOR.skitter!;
        const rad = ev.species === 'nodekeeper' ? 2.4 : ev.species === 'bulwark' ? 1.8 : ev.species === 'skitter' ? 1.1 : 1.4;
        this.ring(ev.position, ev.up, rad, [c[0] * 0.9, c[1] * 0.75, c[2] * 0.6], 1.2);
        if (ev.species === 'nodekeeper') this.pushRing(ev.position, ev.up, 3, 1.6, c, true);
        break;
      }
      case 'landing': {
        const c = ICHOR.leaper!;
        this.pushRing(ev.position, ev.up, 2, 0.4, ev.hit ? WARN : c, true);
        this.burst(ev.position, ev.up, 16, [0.4, 0.34, 0.32], 3, 0.2, 0.6);
        break;
      }
      case 'impact': {
        const e = gameplay.enemies.get(ev.id);
        const up = e ? e.up : this.upOf(ev.position);
        const p = e ? { x: e.foot.x + e.forward.x * 1.2 + up.x * 0.7, y: e.foot.y + e.forward.y * 1.2 + up.y * 0.7, z: e.foot.z + e.forward.z * 1.2 + up.z * 0.7 } : ev.position;
        this.burst(p, up, 18, IVORY, 5, 0.08, 0.35);
        this.burst(p, up, 12, [0.36, 0.32, 0.3], 2.5, 0.25, 0.9);
        break;
      }
      case 'wave': {
        this.burst(ev.position, ev.up, 24, [0.45, 0.4, 0.42], 4, 0.3, 0.8);
        this.batch.spawn({ x: ev.position.x + ev.up.x * 0.4, y: ev.position.y + ev.up.y * 0.4, z: ev.position.z + ev.up.z * 0.4, life: 0.25, size: 3.5, grow: 1.5, r: WARN[0], g: WARN[1], b: WARN[2] });
        break;
      }
      case 'summon': {
        const e = gameplay.enemies.get(ev.id);
        if (e) this.pushRing(e.foot, e.up, 2.6, 0.9, ICHOR.nodekeeper!, true);
        break;
      }
      case 'enrage': {
        const e = gameplay.enemies.get(ev.id);
        if (!e) break;
        const c = ICHOR.nodekeeper!;
        const core = { x: e.foot.x + e.up.x * 1.85 + e.forward.x * 0.6, y: e.foot.y + e.up.y * 1.85 + e.forward.y * 0.6, z: e.foot.z + e.up.z * 1.85 + e.forward.z * 0.6 };
        this.burst(core, e.up, 30, c, 5, 0.18, 0.9);
        this.pushRing(e.foot, e.up, 4, 1.2, c, true);
        break;
      }
      case 'death': {
        this.deaths++;
        const c = SPORE[ev.species] ?? SPORE.skitter!;
        const up = ev.up;
        const h = ev.species === 'nodekeeper' ? 1.8 : ev.species === 'sporeling' ? 1.1 : ev.species === 'bulwark' ? 0.8 : 0.5;
        const cx = ev.position.x + up.x * h, cy = ev.position.y + up.y * h, cz = ev.position.z + up.z * h;
        for (let i = 0; i < 26; i++) {
          const vx = r.range(-1, 1) + up.x * 1.2, vy = r.range(-1, 1) + up.y * 1.2, vz = r.range(-1, 1) + up.z * 1.2;
          const l = Math.hypot(vx, vy, vz) || 1;
          const s = r.range(1, 3.2);
          this.batch.spawn({ x: cx, y: cy, z: cz, vx: (vx / l) * s, vy: (vy / l) * s, vz: (vz / l) * s, life: r.range(0.6, 1.1), size: r.range(0.08, 0.16), grow: 2.4, r: c[0] * 0.8, g: c[1] * 0.8, b: c[2] * 0.8, gravity: -0.5, drag: 1.8, hold: 0.3 });
        }
        this.batch.spawn({ x: cx, y: cy, z: cz, life: 0.2, size: 1.3, grow: 1.6, r: c[0], g: c[1], b: c[2] });
        this.ring(ev.position, up, ev.species === 'nodekeeper' ? 2.8 : ev.species === 'sporeling' || ev.species === 'bulwark' ? 1.6 : 1.2, [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7], 0.6);
        if (ev.species === 'nodekeeper') this.burst({ x: cx, y: cy, z: cz }, up, 40, c, 6, 0.25, 1.4);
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
        if (ev.species === 'nodekeeper' && ev.attack === 1) {
          const e = gameplay.enemies.get(ev.id);
          if (!e) break;
          const m = gameplay.enemies.muzzle(e, this.b);
          this.burst(m, e.up, 18, ICHOR.nodekeeper!, 3, 0.16, 0.5);
          break;
        }
        if (ev.species === 'leaper') {
          this.burst(ev.position, gameplay.planet.collision.upAt(ev.position, this.t1), 12, [0.38, 0.32, 0.3], 3, 0.2, 0.5);
          break;
        }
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
      const PROJ = projCol(ev.species);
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
