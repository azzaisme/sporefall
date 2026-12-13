/**
 * EnemySystem — all wildlife on the ACTIVE planet (spec §8.2, §14.4 step 4, §14.5).
 *
 * Per fixed tick:
 *  1. spatial grid rebuild (separation / crowding — no all-pairs),
 *  2. perception: distances, line of sight (raycast, ~5 Hz staggered), aggro / de-aggro (> 30 m),
 *  3. melee slot assignment around the player (4 Hz) — windup tokens cap concurrent close melee
 *     windups (3 on Normal),
 *  4. state machine (`EnemyAI`) → steering: tangent steering toward the goal, NavigationGraph
 *     routes for long/occluded paths recomputed at 2–4 Hz staggered per agent (waypoints, so the
 *     far side of the world is never an undefined cross product), obstacle probes, separation,
 *     sweep-and-slide against props/deposits, radial ground constraint on the SAME terrain sampler
 *     the player uses, smoothed facing,
 *  5. hard separation pass (enemies vs enemies and vs the player), stuck detection (nav forcing,
 *     relocation to the graph), last-valid-position recovery,
 *  6. hitboxes follow the pose (model-bound spheres), projectiles swept, removals after death.
 *
 * Player damage goes through `onPlayerHit` (Gameplay → PlayerVitals). Enemy damage arrives through
 * the shared DamageSystem (`HitTarget.onDamaged/onKilled`). `snapshot()/restore()` suspend and
 * revive a planet's live enemies (chunk 07). Pure simulation — no rendering.
 */
import { AI, ENEMIES, ENEMY_SPECIALS, NODEKEEPER, SPECIES_AI, type EnemyId } from '../config/enemies';
import { angleBetween, offsetDirection, tangentBasis } from '../math/sphere';
import { addScaled, copy, cross, dot, isFiniteV3, normalize, set, sub, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { CollisionLayer, createMoveResult, createRayHit, SOLID_MASK } from '../world/CollisionWorld';
import type { PlanetData } from '../world/Planet';
import type { DamageEvent, HitTargetRegistry } from './DamageSystem';
import { ATTACK_STATES, enemyRandom, type Enemy, type EnemySnapshot, type EnemyState } from './Enemy';
import { commitAttack, updateEnemyAI, type AiHost } from './EnemyAI';
import { bodyPoint, createEnemy, type EnemyScales } from './EnemyFactory';
import { pointSegmentDist2, ProjectileSystem } from './ProjectileSystem';
import { SpatialGrid } from './SpatialGrid';

/** The player as the AI sees it (filled by Gameplay every tick). */
export interface EnemyPlayer {
  readonly foot: V3;
  readonly up: V3;
  readonly eye: V3;
  readonly chest: V3;
  readonly vel: V3;
  /** Continuous (parallel-transported) heading frame: slot angles are measured in it. */
  readonly forward: V3;
  readonly right: V3;
  radius: number;
  height: number;
  alive: boolean;
  /** Seconds since the player last fired (noise draws attention). */
  sinceShot: number;
}

export function createEnemyPlayer(): EnemyPlayer {
  return { foot: v3(), up: v3(0, 1, 0), eye: v3(), chest: v3(), vel: v3(), forward: v3(0, 0, 1), right: v3(1, 0, 0), radius: 0.35, height: 1.8, alive: true, sinceShot: Infinity };
}

export type EnemyEvent =
  | { readonly type: 'spawn'; readonly id: string; readonly species: EnemyId; readonly position: V3; readonly up: V3; readonly intro: boolean; readonly emerge: boolean; readonly relocated?: boolean }
  | { readonly type: 'emerged'; readonly id: string; readonly species: EnemyId; readonly position: V3 }
  | { readonly type: 'telegraph'; readonly id: string; readonly species: EnemyId; readonly position: V3; readonly attack?: number }
  | { readonly type: 'strike'; readonly id: string; readonly species: EnemyId; readonly position: V3; readonly attack?: number }
  | { readonly type: 'bite'; readonly id: string; readonly hit: boolean; readonly position: V3; readonly species?: EnemyId }
  | { readonly type: 'landing'; readonly id: string; readonly species: EnemyId; readonly position: V3; readonly up: V3; readonly hit: boolean }
  | { readonly type: 'impact'; readonly id: string; readonly species: EnemyId; readonly position: V3 }
  | { readonly type: 'wave'; readonly id: string; readonly species: EnemyId; readonly position: V3; readonly up: V3 }
  | { readonly type: 'waveHit'; readonly id: string; readonly position: V3 }
  | { readonly type: 'summon'; readonly id: string; readonly species: EnemyId; readonly position: V3; readonly count: number }
  | { readonly type: 'enrage'; readonly id: string; readonly species: EnemyId; readonly position: V3 }
  | { readonly type: 'hit'; readonly id: string; readonly species: EnemyId; readonly position: V3; readonly amount: number; readonly crit: boolean; readonly killed: boolean; readonly armoured: boolean }
  | { readonly type: 'stagger'; readonly id: string; readonly species: EnemyId; readonly position: V3 }
  | { readonly type: 'death'; readonly id: string; readonly species: EnemyId; readonly position: V3; readonly up: V3 }
  | { readonly type: 'aggro'; readonly id: string; readonly species: EnemyId; readonly position: V3 };

export type PlayerHitKind = 'melee' | 'projectile' | 'wave' | 'shock' | 'explosion' | 'hazard';

/** Nodekeeper surface wave ring (expands along the surface from `centre`). */
export interface Shockwave {
  readonly source: string;
  readonly species: EnemyId;
  readonly centre: V3;
  readonly up: V3;
  radius: number;
  prevRadius: number;
  readonly maxRadius: number;
  readonly speed: number;
  readonly damage: number;
  hitPlayer: boolean;
}
export type PlayerHitHandler = (amount: number, source: { id: string; species: EnemyId }, from: ReadonlyV3, kind: PlayerHitKind) => void;
export type DeathHandler = (e: Enemy, ev: DamageEvent) => void;

export interface EnemySystemOptions {
  readonly seed: number;
  /** Max concurrent close melee windups (§8.2: 3 on Normal). */
  readonly maxMeleeWindups?: number;
  /** HP / damage / speed multipliers for NEW spawns (difficulty × global tier). */
  readonly scales?: () => EnemyScales;
  readonly hardCap?: number;
  /** Enemy id prefix (Gameplay: `<world><visit>-`), keeps ids unique across planets and revisits. */
  readonly idPrefix?: string;
}

export interface SpawnOptions {
  readonly forward?: ReadonlyV3;
  /** Burrow/spore emergence (≥ 1 s, no attack, not hittable). Default true. */
  readonly emerge?: boolean;
  /** Start hunting the player (ambient spawns know where the intruder is). */
  readonly aggro?: boolean;
  readonly intro?: boolean;
  readonly hp?: number;
  readonly maxHp?: number;
  readonly scales?: EnemyScales;
  readonly cooldown?: number;
}

const MOVE_MASK = CollisionLayer.PROP | CollisionLayer.DEPOSIT;
const MOVING_STATES: ReadonlySet<EnemyState> = new Set(['patrol', 'investigate', 'chase', 'strafe']);
const MAX_WALK_SLOPE = 50;
const MIN_SLOT_GAP = (Math.PI * 2) / 6;

export class EnemySystem implements AiHost {
  readonly enemies: Enemy[] = [];
  readonly events: EnemyEvent[] = [];
  readonly projectiles: ProjectileSystem;
  readonly waves: Shockwave[] = [];
  readonly player: EnemyPlayer = createEnemyPlayer();
  /** Extra capacity limit for summons (director population cap); default: hard cap only. */
  summonLimit: (() => number) | null = null;
  /** Agitated worlds: Sporeling spores leave hazard pools (set by Gameplay from the local alarm). */
  sporelingPools = false;
  time = 0;
  onPlayerHit: PlayerHitHandler | null = null;
  readonly maxMeleeWindups: number;
  readonly hardCap: number;
  private readonly deathListeners = new Set<DeathHandler>();
  private readonly windups = new Set<string>();
  private lastTokenAt = -10;
  private serial = 0;
  /** Prefix for enemy ids (unique across planets / revisits of one run). */
  private readonly idPrefix: string;
  private slotTimer = 0;
  private readonly grid = new SpatialGrid(3);
  private readonly near: number[] = [];
  private readonly scalesFn: () => EnemyScales;
  private readonly seed: number;
  // scratch
  private readonly ray = createRayHit();
  private readonly mres = createMoveResult();
  private readonly t0 = v3();
  private readonly t1 = v3();
  private readonly t2 = v3();
  private readonly t3 = v3();
  private readonly t4 = v3();
  private readonly c0 = v3();
  private readonly c1 = v3();
  private readonly prevFwd = v3();
  private readonly yawCross = v3();
  private readonly rushFrom = v3();
  /** Counters (tests / diagnostics). */
  readonly stats = { spawned: 0, killed: 0, removed: 0, navQueries: 0, recoveries: 0, relocations: 0, maxWindups: 0, meleeHits: 0, meleeMisses: 0, maxStuck: 0, pounces: 0, pounceMisses: 0, charges: 0, chargeImpacts: 0, waves: 0, waveHits: 0, fans: 0, summons: 0, armouredHits: 0 };

  constructor(readonly planet: PlanetData, readonly registry: HitTargetRegistry, opts: EnemySystemOptions) {
    this.seed = opts.seed >>> 0;
    this.maxMeleeWindups = opts.maxMeleeWindups ?? AI.maxConcurrentMeleeWindupsNormal;
    this.scalesFn = opts.scales ?? (() => ({ hp: 1, damage: 1, speed: 1 }));
    this.hardCap = opts.hardCap ?? 24;
    this.idPrefix = opts.idPrefix ?? '';
    this.projectiles = new ProjectileSystem(planet.collision);
  }

  get collision() {
    return this.planet.collision;
  }

  /** Alive (not dying) enemies, including those still emerging. */
  get aliveCount(): number {
    let n = 0;
    for (const e of this.enemies) if (e.state !== 'death') n++;
    return n;
  }

  get windupCount(): number {
    return this.windups.size;
  }

  get(id: string): Enemy | undefined {
    return this.enemies.find((e) => e.id === id);
  }

  onDeath(listener: DeathHandler): () => void {
    this.deathListeners.add(listener);
    return () => this.deathListeners.delete(listener);
  }

  // ---------------------------------------------------------------- spawning

  /** Create an enemy standing at `foot` (snapped to the surface). Null when the hard cap is hit. */
  spawn(species: EnemyId, foot: ReadonlyV3, o: SpawnOptions = {}): Enemy | null {
    if (this.aliveCount >= this.hardCap) return null;
    if (!SPECIES_AI[species]) throw new Error(`Species ${species} is not implemented yet`);
    const C = this.collision;
    const f = C.surfacePointBelow(foot, v3());
    const up = C.upAt(f, v3());
    const serial = ++this.serial;
    const id = `${this.idPrefix}enemy-${serial}`;
    const fwd = o.forward ? v3(o.forward.x, o.forward.y, o.forward.z) : sub(v3(), this.player.foot, f);
    const e = createEnemy({
      id, serial, species, foot: f, up, forward: fwd, scales: o.scales ?? this.scalesFn(), bornAt: this.time,
      seed: (this.seed ^ Math.imul(serial, 0x9e3779b1)) >>> 0, hp: o.hp, maxHp: o.maxHp,
    }, this.registry);
    e.intro = !!o.intro;
    e.aggro = !!o.aggro;
    if (e.aggro) {
      copy(e.lastKnown, this.player.foot);
      e.hasLastKnown = true;
      e.sinceSeen = 0;
    }
    e.cooldown = o.cooldown ?? 0.6;
    e.navTimer = (serial % 8) * 0.04;
    e.losTimer = (serial % 5) * 0.04;
    e.target.onDamaged = (ev) => this.onDamaged(e, ev);
    e.target.onKilled = (ev) => this.onKilled(e, ev);
    const emerge = o.emerge ?? true;
    if (emerge) {
      e.state = 'spawn';
      this.registry.setHitboxesEnabled(id, false);
    } else {
      e.state = e.aggro ? 'chase' : 'idle';
      e.patrolTimer = 0.5 + enemyRandom(e) * 1.5;
    }
    this.enemies.push(e);
    this.stats.spawned++;
    this.events.push({ type: 'spawn', id, species, position: v3(f.x, f.y, f.z), up: v3(up.x, up.y, up.z), intro: e.intro, emerge });
    return e;
  }

  // ---------------------------------------------------------------- tick

  tick(dt: number): void {
    this.time += dt;
    const P = this.player;
    // 1. grid of current positions.
    this.rebuildGrid();
    // 2. perception.
    for (const e of this.enemies) {
      copy(e.prevFoot, e.foot);
      copy(e.prevForward, e.forward);
      copy(e.prevUp, e.up);
      e.stateTime += dt;
      if (e.state === 'death') {
        e.lift = Math.max(0, e.lift - dt * 6);
        continue;
      }
      e.cooldown = Math.max(0, e.cooldown - dt);
      e.exposed = Math.max(0, e.exposed - dt);
      e.staggerImmune = Math.max(0, e.staggerImmune - dt);
      e.staggerWindow -= dt;
      if (e.staggerWindow <= 0) e.staggerAccum = 0;
      this.perceive(e, dt);
    }
    // 3. melee slots (4 Hz).
    this.slotTimer -= dt;
    if (this.slotTimer <= 0) {
      this.slotTimer = 0.25;
      this.assignSlots();
    }
    // 4. AI + movement.
    for (const e of this.enemies) {
      e.wantSpeed = 0;
      const prevF = copy(this.prevFwd, e.forward);
      updateEnemyAI(e, this, dt);
      if (e.state !== 'death' && e.state !== 'spawn') {
        // Yaw rate about the local up (presentation gait when turning in place).
        const c = cross(this.yawCross, prevF, e.forward);
        e.yawRate = Math.atan2(dot(c, e.up), dot(prevF, e.forward)) / dt;
      } else e.yawRate = 0;
    }
    // 5. hard separation, stuck, recovery.
    this.rebuildGrid();
    for (const e of this.enemies) {
      if (e.state === 'death') continue;
      this.separate(e);
      this.checkStuck(e, dt);
      this.validate(e, dt);
      this.updateHitboxes(e);
    }
    // 6. shockwaves, projectiles, removals.
    this.tickWaves(dt);
    this.projectiles.tick(dt, { foot: P.foot, up: P.up, radius: P.radius, height: P.height, alive: P.alive }, (p, point) => {
      this.onPlayerHit?.(p.damage, { id: p.source, species: p.sourceSpecies as EnemyId }, point, 'projectile');
    });
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]!;
      if (e.state === 'death' && this.time - e.diedAt >= e.ai.deathSeconds) {
        this.enemies.splice(i, 1);
        this.stats.removed++;
      }
    }
    if (this.events.length > 512) this.events.splice(0, this.events.length - 512);
  }

  // ---------------------------------------------------------------- perception

  private perceive(e: Enemy, dt: number): void {
    const P = this.player;
    const C = this.collision;
    const R = this.planet.spec.radius;
    const centre = this.centre(e, this.t0);
    e.distance = Math.hypot(P.chest.x - centre.x, P.chest.y - centre.y, P.chest.z - centre.z);
    e.geoDistance = angleBetween(e.up, P.up) * R;
    if (e.state === 'spawn') return;
    e.losTimer -= dt;
    if (e.losTimer <= 0) {
      e.losTimer = 0.2 + (e.serial % 4) * 0.015;
      if (!P.alive || e.geoDistance > 40) e.los = false;
      else {
        const eye = addScaled(this.t1, e.foot, e.up, e.ai.eyeHeight);
        const d = sub(this.t2, P.chest, eye);
        const len = Math.hypot(d.x, d.y, d.z);
        normalize(d, d);
        e.los = !C.raycast(eye, d, Math.max(0, len - 0.1), SOLID_MASK, this.ray);
      }
    }
    if (e.los && P.alive) {
      e.sinceSeen = 0;
      copy(e.lastKnown, P.foot);
      e.hasLastKnown = true;
    } else e.sinceSeen += dt;

    if (!P.alive) {
      if (e.aggro) this.deaggro(e);
      return;
    }
    if (e.aggro) {
      if (e.geoDistance > AI.deaggroDistance && !ATTACK_STATES.has(e.state)) this.deaggro(e);
      return;
    }
    const heard = P.sinceShot < 0.15 && e.geoDistance < 20;
    if ((e.los && e.geoDistance <= e.ai.aggroRadius) || e.geoDistance <= e.ai.senseRadius || heard) {
      e.aggro = true;
      copy(e.lastKnown, P.foot);
      e.hasLastKnown = true;
      this.events.push({ type: 'aggro', id: e.id, species: e.species, position: v3(e.foot.x, e.foot.y, e.foot.z) });
    }
  }

  private deaggro(e: Enemy): void {
    e.aggro = false;
    this.releaseToken(e);
    e.slotAngle = Number.NaN;
    copy(e.home, e.foot);
    if (!ATTACK_STATES.has(e.state) && e.state !== 'stagger' && e.state !== 'spawn') this.setState(e, 'patrol');
  }

  // ---------------------------------------------------------------- slots / tokens

  private assignSlots(): void {
    const P = this.player;
    const list: Enemy[] = [];
    for (const e of this.enemies) {
      if (e.ai.behaviour !== 'melee' || !e.aggro || e.state === 'death' || e.state === 'spawn') continue;
      if (e.geoDistance > 14) {
        e.slotAngle = Number.NaN;
        continue;
      }
      const d = sub(this.t0, e.foot, P.foot);
      const bearing = Math.atan2(dot(d, P.right), dot(d, P.forward));
      if (!Number.isFinite(e.slotAngle)) e.slotAngle = bearing;
      else e.slotAngle = wrapAngle(e.slotAngle + wrapAngle(bearing - e.slotAngle) * 0.2);
      list.push(e);
    }
    const n = list.length;
    if (n < 2) return;
    const gap = Math.min(MIN_SLOT_GAP, (Math.PI * 2) / n);
    for (let pass = 0; pass < 4; pass++) {
      list.sort((a, b) => a.slotAngle - b.slotAngle);
      for (let i = 0; i < n; i++) {
        const a = list[i]!;
        const b = list[(i + 1) % n]!;
        let diff = b.slotAngle - a.slotAngle;
        if (i === n - 1) diff += Math.PI * 2;
        if (diff < gap) {
          const push = (gap - diff) * 0.5;
          a.slotAngle = wrapAngle(a.slotAngle - push);
          b.slotAngle = wrapAngle(b.slotAngle + push);
        }
      }
    }
  }

  requestToken(e: Enemy): boolean {
    if (e.hasToken) return true;
    if (this.windups.size >= this.maxMeleeWindups) return false;
    if (this.time - this.lastTokenAt < AI.meleeTokenGapSeconds) return false;
    this.windups.add(e.id);
    e.hasToken = true;
    this.lastTokenAt = this.time;
    this.stats.maxWindups = Math.max(this.stats.maxWindups, this.windups.size);
    return true;
  }

  releaseToken(e: Enemy): void {
    if (!e.hasToken) return;
    e.hasToken = false;
    this.windups.delete(e.id);
  }

  freeTokens(): number {
    return this.maxMeleeWindups - this.windups.size;
  }

  slotPoint(e: Enemy, radius: number, out: V3): V3 {
    const P = this.player;
    if (!Number.isFinite(e.slotAngle)) {
      const d = sub(this.t0, e.foot, P.foot);
      e.slotAngle = Math.atan2(dot(d, P.right), dot(d, P.forward));
    }
    const r = radius + P.radius + e.ai.radius;
    const c = Math.cos(e.slotAngle) * r;
    const s = Math.sin(e.slotAngle) * r;
    out.x = P.foot.x + P.forward.x * c + P.right.x * s;
    out.y = P.foot.y + P.forward.y * c + P.right.y * s;
    out.z = P.foot.z + P.forward.z * c + P.right.z * s;
    return out;
  }

  // ---------------------------------------------------------------- AiHost: state / attacks

  setState(e: Enemy, s: EnemyState): void {
    if (e.state === s) return;
    const prev = e.state;
    e.state = s;
    e.stateTime = 0;
    if (prev === 'spawn') this.emerged(e);
    if (prev === 'telegraph' || prev === 'attack') {
      if (s !== 'attack' && s !== 'recover') this.releaseToken(e);
    }
    if (s !== 'telegraph') e.telegraph = 0;
    if (s === 'telegraph') {
      commitAttack(e);
      e.telegraph = 0;
      this.emitTelegraph(e);
    }
    if (s === 'patrol') this.patrolGoal(e, e.goal);
    if (s === 'idle' && !(e.patrolTimer > 0)) e.patrolTimer = 1 + enemyRandom(e) * 2;
    if (s !== 'attack' && s !== 'recover') e.strikeTime = -1;
    if (s !== 'attack') {
      e.airborne = false;
      e.lift = 0;
    }
  }

  emitTelegraph(e: Enemy): void {
    this.events.push({ type: 'telegraph', id: e.id, species: e.species, position: v3(e.foot.x, e.foot.y, e.foot.z), attack: e.attackKind });
  }

  emitStrike(e: Enemy): void {
    this.events.push({ type: 'strike', id: e.id, species: e.species, position: v3(e.foot.x, e.foot.y, e.foot.z), attack: e.attackKind });
    if (e.species === 'leaper') this.stats.pounces++;
    else if (e.species === 'bulwark') this.stats.charges++;
  }

  emit(ev: EnemyEvent): void {
    this.events.push(ev);
    if (ev.type === 'impact') this.stats.chargeImpacts++;
  }

  // ---------------------------------------------------------------- AiHost: special attacks

  predictPlayer(seconds: number, lead: number, out: V3): V3 {
    const P = this.player;
    addScaled(out, P.foot, P.vel, seconds * lead);
    return this.collision.surfacePointBelow(addScaled(out, out, P.up, 1), out);
  }

  commitLanding(e: Enemy, target: ReadonlyV3, maxLeap: number): void {
    const C = this.collision;
    const land = e.land;
    copy(land, target);
    // Clamp the hop length (chord) to the maximum leap.
    const dx = land.x - e.foot.x, dy = land.y - e.foot.y, dz = land.z - e.foot.z;
    const d = Math.hypot(dx, dy, dz);
    if (d > maxLeap) set(land, e.foot.x + (dx / d) * maxLeap, e.foot.y + (dy / d) * maxLeap, e.foot.z + (dz / d) * maxLeap);
    const up = C.upAt(land, this.t0);
    C.surfacePointBelow(addScaled(land, land, up, 1.5), land);
    // Never land inside props/deposits or on an unwalkable slope: pull back toward the launch.
    for (let i = 0; i < 8; i++) {
      const cu = C.upAt(land, this.t1);
      const c = addScaled(this.t2, land, cu, e.ai.radius + 0.1);
      const c0 = this.planet.spec.center;
      const dl = normalize(this.t3, set(this.t3, land.x - c0.x, land.y - c0.y, land.z - c0.z));
      if (C.overlapSphere(c, e.ai.radius, MOVE_MASK, this.near) === 0 && this.planet.sampler.slopeDeg(dl) <= MAX_WALK_SLOPE) return;
      set(land, land.x + (e.foot.x - land.x) * 0.25, land.y + (e.foot.y - land.y) * 0.25, land.z + (e.foot.z - land.z) * 0.25);
      C.surfacePointBelow(addScaled(land, land, cu, 1.5), land);
    }
    copy(land, e.foot);
  }

  placeOnArc(e: Enemy, t: number): void {
    const C = this.collision;
    const c = this.planet.spec.center;
    const a = normalize(this.t0, set(this.t0, e.launch.x - c.x, e.launch.y - c.y, e.launch.z - c.z));
    const b = normalize(this.t1, set(this.t1, e.land.x - c.x, e.land.y - c.y, e.land.z - c.z));
    const ang = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
    const dir = this.t2;
    if (ang < 1e-5) copy(dir, b);
    else {
      const s = Math.sin(ang);
      const ka = Math.sin((1 - t) * ang) / s, kb = Math.sin(t * ang) / s;
      set(dir, a.x * ka + b.x * kb, a.y * ka + b.y * kb, a.z * ka + b.z * kb);
    }
    const r = this.planet.sampler.surfaceRadius(dir);
    const prev = this.t3;
    copy(prev, e.foot);
    set(e.foot, c.x + dir.x * r, c.y + dir.y * r, c.z + dir.z * r);
    e.gait += Math.hypot(e.foot.x - prev.x, e.foot.y - prev.y, e.foot.z - prev.z);
    set(e.vel, (e.foot.x - prev.x) * 60, (e.foot.y - prev.y) * 60, (e.foot.z - prev.z) * 60);
    this.transport(e, C.upAt(e.foot, this.t4));
    copy(e.lastValid, e.foot);
  }

  landingShock(e: Enemy, radius: number, damage: number): boolean {
    const P = this.player;
    let hit = false;
    if (P.alive) {
      // Horizontal (tangent) distance from the landing point to the player's capsule axis.
      const d = sub(this.t0, P.foot, e.foot);
      const vert = dot(d, e.up);
      const horiz = Math.sqrt(Math.max(0, d.x * d.x + d.y * d.y + d.z * d.z - vert * vert));
      if (horiz <= radius + P.radius && vert < 1.6 && vert > -1) {
        const from = addScaled(this.t1, e.foot, e.up, 0.5);
        const to = sub(this.t2, P.chest, from);
        const len = Math.hypot(to.x, to.y, to.z);
        normalize(to, to);
        hit = !this.collision.raycast(from, to, Math.max(0, len - P.radius), SOLID_MASK, this.ray);
      }
    }
    if (!hit) this.stats.pounceMisses++;
    this.events.push({ type: 'landing', id: e.id, species: e.species, position: v3(e.foot.x, e.foot.y, e.foot.z), up: v3(e.up.x, e.up.y, e.up.z), hit });
    if (hit) {
      e.hitsLanded++;
      this.stats.meleeHits++;
      this.onPlayerHit?.(damage, { id: e.id, species: e.species }, v3(e.foot.x, e.foot.y, e.foot.z), 'shock');
    }
    return hit;
  }

  rush(e: Enemy, dt: number, dir: ReadonlyV3, speed: number): boolean {
    const C = this.collision;
    const d = this.projectTangent(e, dir, this.t2);
    copy(e.attackDir, d);
    // Obstacle straight ahead (props, deposits, the station): impact.
    const origin = addScaled(this.t0, e.foot, e.up, Math.min(0.55, e.ai.height * 0.4));
    if (C.raycast(origin, d, e.ai.radius + speed * dt + 0.12, MOVE_MASK, this.ray)) return false;
    e.wantSpeed = speed;
    set(e.vel, d.x * speed, d.y * speed, d.z * speed);
    const before = this.rushFrom;
    copy(before, e.foot);
    this.integrate(e, dt);
    const moved = Math.hypot(e.foot.x - before.x, e.foot.y - before.y, e.foot.z - before.z);
    // Wall / too steep: integrate refused or barely moved.
    return moved >= speed * dt * 0.35;
  }

  turnTowardAt(e: Enemy, dt: number, point: ReadonlyV3, rate: number): number {
    const want = this.tangentToward(e, point, this.t3);
    const c = cross(this.c1, e.forward, want);
    const ang = Math.atan2(dot(c, e.up), dot(e.forward, want));
    const step = Math.max(-rate * dt, Math.min(rate * dt, ang));
    rotateAbout(e.forward, e.up, step);
    return Math.abs(ang - step);
  }

  spawnWave(e: Enemy): void {
    const sp = ENEMY_SPECIALS.nodekeeper;
    this.waves.push({
      source: e.id, species: e.species, centre: v3(e.foot.x, e.foot.y, e.foot.z), up: v3(e.up.x, e.up.y, e.up.z),
      radius: e.ai.radius * 0.6, prevRadius: 0, maxRadius: sp.waveRange, speed: sp.waveSpeed, damage: NODEKEEPER.waveDamage * e.damageScale, hitPlayer: false,
    });
    this.stats.waves++;
    this.events.push({ type: 'wave', id: e.id, species: e.species, position: v3(e.foot.x, e.foot.y, e.foot.z), up: v3(e.up.x, e.up.y, e.up.z) });
  }

  fireFan(e: Enemy): number {
    const P = this.player;
    if (!P.alive) return 0;
    const muzzle = this.muzzle(e, v3());
    const aim = sub(this.t0, P.chest, muzzle);
    normalize(aim, aim);
    const n = ENEMY_SPECIALS.nodekeeper.sporeFanCount;
    let fired = 0;
    for (let i = 0; i < n; i++) {
      const a = n > 1 ? (i / (n - 1) - 0.5) * 2 * NODEKEEPER.fanSpreadRad : 0;
      const d = copy(this.t1, aim);
      rotateAbout(d, e.up, a);
      normalize(d, d);
      this.projectiles.fire(muzzle, d, { damage: NODEKEEPER.fanDamage * e.damageScale, source: e.id, species: e.species, pool: true, radius: 0.2 });
      fired++;
    }
    this.stats.fans++;
    return fired;
  }

  summonCapacity(): number {
    const hard = this.hardCap - this.aliveCount;
    const lim = this.summonLimit ? this.summonLimit() : hard;
    return Math.max(0, Math.min(hard, lim));
  }

  summon(e: Enemy, count: number): number {
    const n = Math.min(count, this.summonCapacity());
    let made = 0;
    const right = cross(this.t0, e.forward, e.up);
    normalize(right, right);
    for (let i = 0; i < n; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const p = v3(e.foot.x + right.x * side * 2 + e.forward.x * 1.6, e.foot.y + right.y * side * 2 + e.forward.y * 1.6, e.foot.z + right.z * side * 2 + e.forward.z * 1.6);
      addScaled(p, p, e.up, 1.5);
      const s = this.spawn('skitter', p, { aggro: true, emerge: true, forward: e.forward });
      if (s) made++;
    }
    this.stats.summons += made;
    this.events.push({ type: 'summon', id: e.id, species: e.species, position: v3(e.foot.x, e.foot.y, e.foot.z), count: made });
    return made;
  }

  private tickWaves(dt: number): void {
    const P = this.player;
    const R = this.planet.spec.radius;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i]!;
      w.prevRadius = w.radius;
      w.radius += w.speed * dt;
      if (!w.hitPlayer && P.alive) {
        const geo = angleBetween(w.up, P.up) * R;
        const band = NODEKEEPER.waveBand;
        if (geo >= w.prevRadius - band && geo <= w.radius + band) {
          // Jumped over it? (foot clearly above the ground when the front passes)
          const airborne = this.collision.terrainHeightAbove(P.foot) > NODEKEEPER.waveJumpClearance;
          if (!airborne) {
            w.hitPlayer = true;
            this.stats.waveHits++;
            this.events.push({ type: 'waveHit', id: w.source, position: v3(P.foot.x, P.foot.y, P.foot.z) });
            this.onPlayerHit?.(w.damage, { id: w.source, species: w.species }, w.centre, 'wave');
          }
        }
      }
      if (w.radius >= w.maxRadius) this.waves.splice(i, 1);
    }
  }

  reachDistance(e: Enemy): number {
    const P = this.player;
    const centre = this.centre(e, this.t0);
    addScaled(this.c0, P.foot, P.up, P.radius);
    addScaled(this.c1, P.foot, P.up, Math.max(P.radius, P.height - P.radius));
    return Math.max(0, Math.sqrt(pointSegmentDist2(centre, this.c0, this.c1)) - P.radius - e.ai.radius);
  }

  meleeImpact(e: Enemy): boolean {
    const P = this.player;
    let hit = false;
    if (P.alive && this.reachDistance(e) + e.ai.radius <= e.tuning.attack.range + 0.05) {
      const centre = this.centre(e, this.t1);
      const d = sub(this.t2, P.chest, centre);
      const len = Math.hypot(d.x, d.y, d.z);
      normalize(d, d);
      hit = !this.collision.raycast(centre, d, Math.max(0, len - P.radius), SOLID_MASK, this.ray);
    }
    const mouth = bodyPoint(v3(), e.foot, e.up, e.forward, 0, e.ai.eyeHeight, e.ai.radius + 0.25);
    this.events.push({ type: 'bite', id: e.id, hit, position: mouth, species: e.species });
    if (hit) {
      e.hitsLanded++;
      this.stats.meleeHits++;
      this.onPlayerHit?.(e.tuning.attack.damage * e.damageScale, { id: e.id, species: e.species }, this.centre(e, v3()), 'melee');
    } else this.stats.meleeMisses++;
    return hit;
  }

  fireProjectile(e: Enemy): boolean {
    const P = this.player;
    if (!P.alive) return false;
    const muzzle = this.muzzle(e, v3());
    const d = sub(v3(), P.chest, muzzle);
    const len = Math.hypot(d.x, d.y, d.z);
    normalize(d, d);
    // Never through the ground: needs a clear line from the mouth to the player.
    if (this.collision.raycast(muzzle, d, Math.max(0, len - 0.3), SOLID_MASK, this.ray)) return false;
    this.projectiles.fire(muzzle, d, { damage: e.tuning.attack.damage * e.damageScale, source: e.id, species: e.species, pool: this.sporelingPools && e.serial % 3 === 0 });
    return true;
  }

  /** Projectile launch point (Sporeling spitter mouth) for presentation and the sim. */
  muzzle(e: Enemy, out: V3): V3 {
    if (e.species === 'nodekeeper') return bodyPoint(out, e.foot, e.up, e.forward, 0, 2.55, 0.75);
    return bodyPoint(out, e.foot, e.up, e.forward, 0, 1.45, 0.62);
  }

  patrolGoal(e: Enemy, out: V3): V3 {
    const C = this.collision;
    const c = this.planet.spec.center;
    const homeDir = normalize(this.t0, set(this.t0, e.home.x - c.x, e.home.y - c.y, e.home.z - c.z));
    tangentBasis(homeDir, this.t1, this.t2);
    const a = enemyRandom(e) * Math.PI * 2;
    const tan = set(this.t3, this.t1.x * Math.cos(a) + this.t2.x * Math.sin(a), this.t1.y * Math.cos(a) + this.t2.y * Math.sin(a), this.t1.z * Math.cos(a) + this.t2.z * Math.sin(a));
    const dir = offsetDirection(homeDir, tan, 2 + enemyRandom(e) * 5, this.planet.spec.radius, v3());
    const r = this.planet.sampler.surfaceRadius(dir);
    set(out, c.x + dir.x * r, c.y + dir.y * r, c.z + dir.z * r);
    // Prefer a reachable spot on the graph.
    const node = this.planet.nav.nearestNode(out);
    if (node >= 0) this.planet.nav.nodePosition(node, out);
    void C;
    return out;
  }

  // ---------------------------------------------------------------- AiHost: movement

  steer(e: Enemy, dt: number, goal: ReadonlyV3, speed: number, faceGoal: boolean): void {
    e.wantSpeed = speed;
    const target = this.routeTarget(e, dt, goal);
    const dir = this.tangentToward(e, target, this.t2);
    this.applyMove(e, dt, dir, speed, faceGoal);
  }

  drive(e: Enemy, dt: number, dir: ReadonlyV3, speed: number, turn: boolean): void {
    e.wantSpeed = speed;
    const d = this.projectTangent(e, dir, this.t2);
    this.applyMove(e, dt, d, speed, turn);
  }

  hold(e: Enemy, dt: number): void {
    e.wantSpeed = 0;
    this.applyMove(e, dt, e.forward, 0, false);
  }

  faceToward(e: Enemy, dt: number, point: ReadonlyV3): number {
    const want = this.tangentToward(e, point, this.t3);
    return this.turnToward(e, want, dt);
  }

  /** Steering target: the goal itself when close and clear, else the next node of a nav route. */
  private routeTarget(e: Enemy, dt: number, goal: ReadonlyV3): ReadonlyV3 {
    const R = this.planet.spec.radius;
    const c = this.planet.spec.center;
    const gdir = normalize(this.t0, set(this.t0, goal.x - c.x, goal.y - c.y, goal.z - c.z));
    const geo = angleBetween(e.up, gdir) * R;
    e.navTimer -= dt;
    const nav = this.planet.nav;
    if (e.navTimer <= 0) {
      // 2–4 Hz, staggered per agent by serial.
      e.navTimer = 0.25 + (e.serial % 6) * 0.04 + (e.stuckTime > 0 ? -0.1 : 0);
      const direct = e.stuckTime < 2 && geo < 7 && this.clearPath(e, goal);
      e.useNav = !direct && nav.nodeCount > 0;
      if (e.useNav) {
        this.stats.navQueries++;
        if (!nav.findPath(e.foot, goal, e.path) || e.path.length === 0) {
          e.useNav = false;
        } else {
          e.pathIndex = e.path.length > 1 ? 1 : 0;
        }
      }
    }
    if (!e.useNav || e.path.length === 0) return goal;
    // Advance along the route; finish directly at the goal.
    while (e.pathIndex < e.path.length) {
      nav.nodePosition(e.path[e.pathIndex]!, e.waypoint);
      const dx = e.waypoint.x - e.foot.x, dy = e.waypoint.y - e.foot.y, dz = e.waypoint.z - e.foot.z;
      if (dx * dx + dy * dy + dz * dz > 1.1 * 1.1) return e.waypoint;
      e.pathIndex++;
    }
    return goal;
  }

  /** Straight-line clearance from the body to the goal (no prop/deposit/terrain in between). */
  private clearPath(e: Enemy, goal: ReadonlyV3): boolean {
    const from = this.centre(e, this.t1);
    const C = this.collision;
    const gup = C.upAt(goal, this.t3);
    const to = addScaled(this.t4, goal, gup, Math.min(0.5, e.ai.height * 0.5));
    const d = sub(this.c0, to, from);
    const len = Math.hypot(d.x, d.y, d.z);
    if (len < 1e-3) return true;
    normalize(d, d);
    return !C.raycast(from, d, len, SOLID_MASK, this.ray);
  }

  /** Unit tangent direction at the enemy toward `point` (falls back to the facing). */
  private tangentToward(e: Enemy, point: ReadonlyV3, out: V3): V3 {
    set(out, point.x - e.foot.x, point.y - e.foot.y, point.z - e.foot.z);
    return this.projectTangent(e, out, out);
  }

  private projectTangent(e: Enemy, dir: ReadonlyV3, out: V3): V3 {
    const k = dot(dir, e.up);
    set(out, dir.x - e.up.x * k, dir.y - e.up.y * k, dir.z - e.up.z * k);
    const l = Math.hypot(out.x, out.y, out.z);
    if (l < 1e-5) return copy(out, e.forward);
    out.x /= l;
    out.y /= l;
    out.z /= l;
    return out;
  }

  private turnToward(e: Enemy, want: ReadonlyV3, dt: number): number {
    const c = cross(this.c1, e.forward, want);
    const ang = Math.atan2(dot(c, e.up), dot(e.forward, want));
    const step = Math.max(-e.ai.turnRate * dt, Math.min(e.ai.turnRate * dt, ang));
    rotateAbout(e.forward, e.up, step);
    return Math.abs(ang - step);
  }

  private applyMove(e: Enemy, dt: number, dir: V3, speed: number, faceMove: boolean): void {
    const C = this.collision;
    const r = e.ai.radius;
    // Obstacle probe ahead: steer around props/deposits (sidestep memory keeps the side stable).
    if (speed > 0.1) {
      const origin = addScaled(this.t0, e.foot, e.up, Math.min(0.5, e.ai.height * 0.4));
      if (C.raycast(origin, dir, r + 0.9, MOVE_MASK, this.ray)) {
        const side = e.sidestep !== 0 ? Math.sign(e.sidestep) : e.serial % 2 === 0 ? 1 : -1;
        const alt = this.t3;
        let found = false;
        for (const sgn of [side, -side]) {
          for (const ang of [0.7, 1.2]) {
            copy(alt, dir);
            rotateAbout(alt, e.up, ang * sgn);
            if (!C.raycast(origin, alt, r + 0.9, MOVE_MASK, this.ray)) {
              copy(dir, alt);
              e.sidestep = sgn * 0.6;
              found = true;
              break;
            }
          }
          if (found) break;
        }
      }
    }
    if (e.sidestep !== 0) e.sidestep = Math.sign(e.sidestep) * Math.max(0, Math.abs(e.sidestep) - dt);
    // Separation from neighbours (soft) — grid query, never all pairs.
    const sep = set(this.t1, 0, 0, 0);
    const near = this.grid.query(e.foot, r + 1.4, this.near);
    for (const j of near) {
      const o = this.enemies[j];
      if (!o || o === e || o.state === 'death') continue;
      const d = sub(this.t4, e.foot, o.foot);
      const k = dot(d, e.up);
      addScaled(d, d, e.up, -k);
      const dist = Math.hypot(d.x, d.y, d.z);
      const want = r + o.ai.radius + 0.5;
      if (dist < want && dist > 1e-4) addScaled(sep, sep, d, ((want - dist) / want) * 1.6 / dist);
    }
    // Desired velocity.
    const des = this.c0;
    set(des, dir.x * speed + sep.x * Math.max(speed, 2), dir.y * speed + sep.y * Math.max(speed, 2), dir.z * speed + sep.z * Math.max(speed, 2));
    const k = dot(des, e.up);
    addScaled(des, des, e.up, -k);
    const max = Math.max(speed, 1.5) * 1.05;
    const dl = Math.hypot(des.x, des.y, des.z);
    if (dl > max) set(des, (des.x / dl) * max, (des.y / dl) * max, (des.z / dl) * max);
    // Accelerate toward it.
    const dv = sub(this.c1, des, e.vel);
    const dvl = Math.hypot(dv.x, dv.y, dv.z);
    const maxDv = e.ai.accel * dt;
    if (dvl > maxDv) addScaled(e.vel, e.vel, dv, maxDv / dvl);
    else copy(e.vel, des);
    this.integrate(e, dt);
    if (faceMove) {
      const vl = Math.hypot(e.vel.x, e.vel.y, e.vel.z);
      if (vl > 0.3) this.turnToward(e, normalize(this.t3, e.vel), dt);
    }
  }

  /** Move the foot by vel·dt: sweep-and-slide vs props, radial ground snap, slope limit. */
  private integrate(e: Enemy, dt: number): void {
    const C = this.collision;
    const r = e.ai.radius;
    const delta = this.t3;
    set(delta, e.vel.x * dt, e.vel.y * dt, e.vel.z * dt);
    const dl = Math.hypot(delta.x, delta.y, delta.z);
    if (dl < 1e-7) return;
    const centre = addScaled(this.t4, e.foot, e.up, r + 0.05);
    C.moveSphere(centre, delta, r, MOVE_MASK, this.mres);
    const cand = addScaled(this.c0, this.mres.position, e.up, -(r + 0.05));
    const foot = C.surfacePointBelow(cand, this.c1);
    const newUp = C.upAt(foot, this.t4);
    const c = this.planet.spec.center;
    const dirLocal = set(this.t0, foot.x - c.x, foot.y - c.y, foot.z - c.z);
    normalize(dirLocal, dirLocal);
    if (this.planet.sampler.slopeDeg(dirLocal) > MAX_WALK_SLOPE) {
      // Too steep: do not climb; kill the velocity component (nav/stuck logic reroutes).
      set(e.vel, e.vel.x * 0.2, e.vel.y * 0.2, e.vel.z * 0.2);
      return;
    }
    const moved = Math.hypot(foot.x - e.foot.x, foot.y - e.foot.y, foot.z - e.foot.z);
    e.gait += moved;
    copy(e.foot, foot);
    this.transport(e, newUp);
  }

  /** Re-tangent facing/velocity/committed direction to a new radial up (parallel transport). */
  private transport(e: Enemy, newUp: ReadonlyV3): void {
    copy(e.up, newUp);
    reproject(e.forward, newUp, true);
    const sp = Math.hypot(e.vel.x, e.vel.y, e.vel.z);
    reproject(e.vel, newUp, false);
    const sp2 = Math.hypot(e.vel.x, e.vel.y, e.vel.z);
    if (sp2 > 1e-6) set(e.vel, (e.vel.x / sp2) * sp, (e.vel.y / sp2) * sp, (e.vel.z / sp2) * sp);
    reproject(e.attackDir, newUp, true);
  }

  // ---------------------------------------------------------------- separation / stuck / recovery

  private separate(e: Enemy): void {
    const P = this.player;
    const C = this.collision;
    const r = e.ai.radius;
    let moved = false;
    const near = this.grid.query(e.foot, r + 1.2, this.near);
    for (const j of near) {
      const o = this.enemies[j];
      if (!o || o === e || o.state === 'death' || o.serial < e.serial) continue;
      const d = sub(this.t0, e.foot, o.foot);
      addScaled(d, d, e.up, -dot(d, e.up));
      const dist = Math.hypot(d.x, d.y, d.z);
      const min = r + o.ai.radius;
      if (dist >= min) continue;
      if (dist < 1e-4) cross(d, e.up, e.forward);
      normalize(d, d);
      const push = (min - dist) * 0.5;
      if (e.state !== 'spawn') addScaled(e.foot, e.foot, d, push);
      if (o.state !== 'spawn') addScaled(o.foot, o.foot, d, -push);
      C.surfacePointBelow(o.foot, o.foot);
      this.settleOutOfSolids(o);
      moved = true;
    }
    // Personal space around the player (no stacking into the player).
    if (P.alive && e.state !== 'spawn') {
      const reach = this.reachDistance(e);
      if (reach < 0.02) {
        const d = sub(this.t0, e.foot, P.foot);
        addScaled(d, d, e.up, -dot(d, e.up));
        const l = Math.hypot(d.x, d.y, d.z);
        if (l > 1e-4) {
          addScaled(e.foot, e.foot, d, (0.02 - reach) / l);
          moved = true;
        }
      }
    }
    if (moved) {
      C.surfacePointBelow(e.foot, e.foot);
      this.settleOutOfSolids(e);
      this.transport(e, C.upAt(e.foot, this.t1));
    }
  }

  /**
   * The separation pushes move feet directly (no sweep). Chunk 19: push the body back out of any
   * prop / deposit it was shoved into (the tall framing's long wall capsules made it reachable:
   * a crowd pressed against a crystal wall shoved one creature 0.2 m into it for a few ticks).
   */
  private settleOutOfSolids(e: Enemy): void {
    const C = this.collision;
    const up = C.upAt(e.foot, this.t2);
    const lift = Math.min(e.ai.height * 0.5, 0.5);
    const c = addScaled(this.t3, e.foot, up, lift);
    if (!C.resolveSphere(c, e.ai.radius, MOVE_MASK)) return;
    addScaled(e.foot, c, up, -lift);
    C.surfacePointBelow(e.foot, e.foot);
  }

  private checkStuck(e: Enemy, dt: number): void {
    if (MOVING_STATES.has(e.state) && e.wantSpeed > 0.5) {
      e.progressTimer += dt;
      if (e.progressTimer >= 1) {
        const moved = Math.hypot(e.foot.x - e.progressRef.x, e.foot.y - e.progressRef.y, e.foot.z - e.progressRef.z);
        if (moved < 0.35) e.stuckTime += e.progressTimer;
        else e.stuckTime = 0;
        copy(e.progressRef, e.foot);
        e.progressTimer = 0;
        if (e.stuckTime >= 2) {
          e.useNav = true;
          e.navTimer = 0;
          e.sidestep = (e.serial % 2 === 0 ? 1 : -1) * 1.2;
        }
        if (e.stuckTime >= 5) this.relocate(e);
      }
    } else {
      e.stuckTime = 0;
      e.progressTimer = 0;
      copy(e.progressRef, e.foot);
    }
    this.stats.maxStuck = Math.max(this.stats.maxStuck, e.stuckTime);
  }

  /**
   * Scripted encounters (spec §9.1 "if stuck > 8 s, relocate at visible burrow"): the SAME creature
   * (same id, HP and reward — never a duplicate) burrows out again at `foot`: it re-enters the
   * emergence state (≥ 1 s, not hittable, no attack) and hunts the player afterwards.
   */
  burrowRelocate(e: Enemy, foot: ReadonlyV3): boolean {
    if (e.state === 'death') return false;
    const C = this.collision;
    const f = C.surfacePointBelow(foot, this.t0);
    if (!isFiniteV3(f)) return false;
    copy(e.foot, f);
    this.transport(e, C.upAt(e.foot, this.t1));
    copy(e.prevFoot, e.foot);
    copy(e.prevUp, e.up);
    copy(e.lastValid, e.foot);
    set(e.vel, 0, 0, 0);
    e.stuckTime = 0;
    e.progressTimer = 0;
    copy(e.progressRef, e.foot);
    e.relocations++;
    this.stats.relocations++;
    this.releaseToken(e);
    e.state = 'spawn';
    e.stateTime = 0;
    e.aggro = true;
    copy(e.lastKnown, this.player.foot);
    e.hasLastKnown = true;
    this.registry.setHitboxesEnabled(e.id, false);
    this.updateHitboxes(e);
    this.events.push({ type: 'spawn', id: e.id, species: e.species, position: v3(e.foot.x, e.foot.y, e.foot.z), up: v3(e.up.x, e.up.y, e.up.z), intro: false, emerge: true, relocated: true });
    return true;
  }

  /** Move a stuck creature to the nearest navigation node (never left stuck > 8 s). */
  private relocate(e: Enemy): void {
    const nav = this.planet.nav;
    const node = nav.nearestNode(e.foot);
    if (node >= 0) {
      nav.nodePosition(node, e.foot);
      this.collision.surfacePointBelow(e.foot, e.foot);
      // Chunk 19: the nearest node can sit inside a neighbour (two creatures deadlocked head-on, the
      // later one relocated onto the other: one stacked tick, found when the tall-framing colliders
      // changed the chase routes). Step clear of every live neighbour, whatever its serial.
      const near = this.grid.query(e.foot, e.ai.radius + 1.2, this.near);
      for (const j of near) {
        const o = this.enemies[j];
        if (!o || o === e || o.state === 'death') continue;
        const d = sub(this.t0, e.foot, o.foot);
        const dist = Math.hypot(d.x, d.y, d.z);
        const min = e.ai.radius + o.ai.radius;
        if (dist >= min) continue;
        if (dist < 1e-4) cross(d, e.up, e.forward);
        normalize(d, d);
        addScaled(e.foot, e.foot, d, min - dist);
      }
      this.collision.surfacePointBelow(e.foot, e.foot);
      this.transport(e, this.collision.upAt(e.foot, this.t1));
    } else copy(e.foot, e.lastValid);
    set(e.vel, 0, 0, 0);
    e.stuckTime = 0;
    e.useNav = true;
    e.navTimer = 0;
    e.relocations++;
    this.stats.relocations++;
  }

  private validTimer = new Map<string, number>();

  private validate(e: Enemy, dt: number): void {
    const C = this.collision;
    const ok = isFiniteV3(e.foot) && isFiniteV3(e.forward) && Math.abs(C.terrainHeightAbove(e.foot)) < 0.6;
    if (!ok) {
      copy(e.foot, e.lastValid);
      C.surfacePointBelow(e.foot, e.foot);
      set(e.vel, 0, 0, 0);
      const up = C.upAt(e.foot, this.t1);
      copy(e.up, up);
      const f = this.projectTangent(e, isFiniteV3(e.forward) ? e.forward : this.player.forward, this.t2);
      copy(e.forward, f);
      this.stats.recoveries++;
      return;
    }
    const t = (this.validTimer.get(e.id) ?? 0) - dt;
    if (t <= 0) {
      const centre = this.centre(e, this.t0);
      if (C.overlapSphere(centre, e.ai.radius * 0.8, MOVE_MASK, this.near) === 0) copy(e.lastValid, e.foot);
      this.validTimer.set(e.id, 0.5);
    } else this.validTimer.set(e.id, t);
  }

  private updateHitboxes(e: Enemy): void {
    const defs = e.ai.hitboxes;
    const C = this.collision;
    const p = this.t0;
    const lunge = e.state === 'attack' && e.ai.behaviour === 'melee' ? Math.sin(Math.min(1, e.stateTime / Math.max(0.01, e.ai.activeSeconds)) * Math.PI) * 0.28 : 0;
    const crouch = e.state === 'telegraph' ? e.telegraph * 0.08 : 0;
    for (let i = 0; i < defs.length; i++) {
      const hb = defs[i]!;
      const h = e.hitboxes[i];
      if (h === undefined) continue;
      bodyPoint(p, e.foot, e.up, e.forward, hb.offset[0], hb.offset[1] - crouch + e.lift, hb.offset[2] + (hb.lungeFollow ?? 0) * lunge);
      C.updateSphere(h, p);
      if (hb.exposedOnly) C.setEnabled(h, e.exposed > 0 && e.state !== 'spawn');
    }
  }

  // ---------------------------------------------------------------- damage reactions

  private onDamaged(e: Enemy, ev: DamageEvent): void {
    e.lastHitAt = this.time;
    copy(e.lastHitDir, ev.direction);
    if (!ev.killed) {
      if (!e.aggro && this.player.alive) {
        e.aggro = true;
        this.events.push({ type: 'aggro', id: e.id, species: e.species, position: v3(e.foot.x, e.foot.y, e.foot.z) });
      }
      copy(e.lastKnown, this.player.foot);
      e.hasLastKnown = true;
      e.sinceSeen = Math.min(e.sinceSeen, 0.5);
      // Poise: stagger on a burst of damage (interrupts a windup), then a short immunity.
      if (e.staggerWindow <= 0) {
        e.staggerWindow = 1.2;
        e.staggerAccum = 0;
      }
      e.staggerAccum += ev.amount;
      const committed = e.airborne || (e.state === 'attack' && e.ai.behaviour === 'charge');
      if (e.species === 'nodekeeper' && !e.enraged && e.target.hp < e.target.maxHp * ENEMY_SPECIALS.nodekeeper.enrageBelowFraction) {
        e.enraged = true;
        this.events.push({ type: 'enrage', id: e.id, species: e.species, position: v3(e.foot.x, e.foot.y, e.foot.z) });
      }
      if (!committed && e.staggerImmune <= 0 && e.state !== 'spawn' && e.staggerAccum >= e.ai.staggerFraction * e.target.maxHp) {
        this.releaseToken(e);
        this.setState(e, 'stagger');
        e.staggerImmune = 1.6;
        e.staggerAccum = 0;
        // Knockback along the hit direction (tangent).
        if (ev.knockback > 0 || ev.amount > 0) {
          const k = this.projectTangent(e, ev.direction, this.t2);
          addScaled(e.vel, e.vel, k, 2.2);
        }
        this.events.push({ type: 'stagger', id: e.id, species: e.species, position: v3(e.foot.x, e.foot.y, e.foot.z) });
      }
    }
    this.events.push({
      type: 'hit', id: e.id, species: e.species, position: v3(ev.position.x, ev.position.y, ev.position.z),
      amount: ev.amount, crit: ev.crit, killed: ev.killed, armoured: ev.armoured,
    });
    if (ev.armoured) this.stats.armouredHits++;
  }

  private onKilled(e: Enemy, ev: DamageEvent): void {
    if (e.state === 'death') return;
    this.releaseToken(e);
    e.airborne = false;
    e.exposed = 0;
    e.state = 'death';
    e.stateTime = 0;
    e.diedAt = this.time;
    e.telegraph = 0;
    e.strikeTime = -1;
    set(e.vel, 0, 0, 0);
    // Hitboxes go away immediately: a dying creature never blocks shots or the path.
    this.registry.unregister(e.id);
    e.hitboxes.length = 0;
    this.validTimer.delete(e.id);
    this.stats.killed++;
    this.events.push({ type: 'death', id: e.id, species: e.species, position: v3(e.foot.x, e.foot.y, e.foot.z), up: v3(e.up.x, e.up.y, e.up.z) });
    for (const l of [...this.deathListeners]) l(e, ev);
  }

  /** Spawn emergence finished: hittable from now on. */
  private emerged(e: Enemy): void {
    this.registry.setHitboxesEnabled(e.id, true);
    this.events.push({ type: 'emerged', id: e.id, species: e.species, position: v3(e.foot.x, e.foot.y, e.foot.z) });
  }

  // ---------------------------------------------------------------- helpers

  /** Body centre (world): foot + up · min(height/2, 0.5). */
  centre(e: Enemy, out: V3): V3 {
    return addScaled(out, e.foot, e.up, Math.min(e.ai.height * 0.5, 0.5));
  }

  private rebuildGrid(): void {
    this.grid.clear();
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]!;
      if (e.state !== 'death') this.grid.insert(i, e.foot);
    }
  }

  // ---------------------------------------------------------------- persistence (chunk 07)

  /** Live enemies as planet-local snapshots (dying creatures are not persisted). */
  snapshot(center: ReadonlyV3): EnemySnapshot[] {
    const out: EnemySnapshot[] = [];
    for (const e of this.enemies) {
      if (e.state === 'death' || !e.target.alive) continue;
      out.push({
        species: e.species,
        local: [e.foot.x - center.x, e.foot.y - center.y, e.foot.z - center.z],
        forward: [e.forward.x, e.forward.y, e.forward.z],
        hp: e.target.hp,
        maxHp: e.target.maxHp,
        damageScale: e.damageScale,
        speedScale: e.speedScale,
        cooldown: e.cooldown,
        enraged: e.enraged,
        rotation: e.rotation,
      });
    }
    return out;
  }

  /** Recreate snapshot enemies (no emergence, HP/scales preserved — no silent healing). */
  restore(center: ReadonlyV3, list: readonly EnemySnapshot[]): number {
    let n = 0;
    for (const s of list) {
      if (!ENEMIES[s.species] || !SPECIES_AI[s.species]) continue;
      const foot = v3(center.x + s.local[0], center.y + s.local[1], center.z + s.local[2]);
      const e = this.spawn(s.species, foot, {
        forward: v3(s.forward[0], s.forward[1], s.forward[2]), emerge: false, aggro: false,
        hp: s.hp, maxHp: s.maxHp, scales: { hp: 1, damage: s.damageScale, speed: s.speedScale }, cooldown: s.cooldown,
      });
      if (e) {
        e.enraged = !!s.enraged;
        e.rotation = s.rotation ?? 0;
        n++;
      }
    }
    return n;
  }

  /** Remove every enemy and projectile (planet deactivated / run disposed). */
  clear(): void {
    for (const e of this.enemies) if (e.state !== 'death') this.registry.unregister(e.id);
    this.enemies.length = 0;
    this.windups.clear();
    this.validTimer.clear();
    this.projectiles.clear();
    this.waves.length = 0;
    this.events.length = 0;
  }
}

function wrapAngle(a: number): number {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

const rotTmp = v3();
const rotTmp2 = v3();

/** Rotate tangent vector `v` (in place) about unit axis `up` by `ang` radians. */
export function rotateAbout(v: V3, up: ReadonlyV3, ang: number): V3 {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  cross(rotTmp, up, v);
  const k = dot(up, v) * (1 - c);
  set(rotTmp2, v.x * c + rotTmp.x * s + up.x * k, v.y * c + rotTmp.y * s + up.y * k, v.z * c + rotTmp.z * s + up.z * k);
  return copy(v, rotTmp2);
}

/** Project `v` onto the plane ⟂ up; optionally renormalise (keeps the old value if degenerate). */
function reproject(v: V3, up: ReadonlyV3, unit: boolean): void {
  const k = dot(v, up);
  const x = v.x - up.x * k, y = v.y - up.y * k, z = v.z - up.z * k;
  const l = Math.hypot(x, y, z);
  if (unit) {
    if (l < 1e-6) return;
    set(v, x / l, y / l, z / l);
  } else set(v, x, y, z);
}
