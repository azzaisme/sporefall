/**
 * SpawnAnchors — validated enemy spawn positions on the active planet (spec §8.2, §8.5).
 *
 * Candidates: the generator's `ambientSpawn` anchors first, then every main-component navigation
 * node (so spawns are always reachable). A candidate is valid when it is
 *  - 8–20 m (geodesic) from the player,
 *  - outside the landing zone (arrival circle + margin) and other reserved circles,
 *  - on walkable ground (≤ 35°) and clear of solids and of other enemies,
 *  - outside the player's near-field view (> 50° off the view direction) or hidden by terrain —
 *    relaxed only when nothing else qualifies (`viewRelaxed` in the result).
 * Pure and deterministic for a given Rng; chunk 09's director and chunk 10's encounters reuse it.
 */
import { SPAWN_RULES } from '../config/enemies';
import { angleBetween } from '../math/sphere';
import type { Rng } from '../math/seededRandom';
import { addScaled, copy, dot, normalize, set, sub, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import { CollisionLayer, createRayHit, SOLID_MASK } from '../world/CollisionWorld';
import type { PlanetData } from '../world/Planet';

export interface SpawnQuery {
  /** Player foot (world). */
  readonly player: ReadonlyV3;
  /** Player eye (world) for the view/occlusion test. */
  readonly eye: ReadonlyV3;
  /** Player view direction (unit, world). */
  readonly view: ReadonlyV3;
  /** Positions (world feet) to keep clear of (live enemies, pending spawns). */
  readonly occupied: readonly ReadonlyV3[];
  readonly minDistance?: number;
  readonly maxDistance?: number;
  /** Prefer spawns outside the near-field view (default true). */
  readonly avoidView?: boolean;
}

export type SpawnRejection = 'distance' | 'landing' | 'reserved' | 'slope' | 'blocked' | 'crowded' | 'inView' | 'offGraph';

export interface SpawnChoice {
  readonly position: V3;
  readonly up: V3;
  readonly source: 'anchor' | 'nav';
  readonly viewRelaxed: boolean;
  readonly distance: number;
}

export class SpawnAnchors {
  /** Candidate unit directions (planet-local) and their source. */
  private readonly dirs: V3[] = [];
  private readonly sources: ('anchor' | 'nav')[] = [];
  private readonly ray = createRayHit();
  private readonly tmp = v3();
  private readonly tmp2 = v3();
  private readonly overlap: number[] = [];

  constructor(readonly planet: PlanetData) {
    for (const a of planet.layout.anchors) {
      if (a.kind !== 'ambientSpawn') continue;
      this.dirs.push(v3(a.dir.x, a.dir.y, a.dir.z));
      this.sources.push('anchor');
    }
    const nav = planet.nav;
    const p = v3();
    const c = planet.spec.center;
    for (let i = 0; i < nav.nodeCount; i++) {
      if (!nav.inMain(i)) continue;
      nav.nodePosition(i, p);
      this.dirs.push(normalize(v3(), set(p, p.x - c.x, p.y - c.y, p.z - c.z)));
      this.sources.push('nav');
    }
  }

  get candidateCount(): number {
    return this.dirs.length;
  }

  /** World surface point for a unit planet-local direction. */
  surfacePoint(dir: ReadonlyV3, out: V3): V3 {
    const r = this.planet.sampler.surfaceRadius(dir);
    const c = this.planet.spec.center;
    return set(out, c.x + dir.x * r, c.y + dir.y * r, c.z + dir.z * r);
  }

  /** Validate one world position; returns null when valid, else the first failed rule. */
  validate(pos: ReadonlyV3, q: SpawnQuery, checkView = q.avoidView ?? true): SpawnRejection | null {
    const pl = this.planet;
    const c = pl.spec.center;
    const R = pl.spec.radius;
    const dir = normalize(this.tmp, set(this.tmp, pos.x - c.x, pos.y - c.y, pos.z - c.z));
    const pdir = normalize(this.tmp2, set(this.tmp2, q.player.x - c.x, q.player.y - c.y, q.player.z - c.z));
    const geo = angleBetween(dir, pdir) * R;
    if (geo < (q.minDistance ?? SPAWN_RULES.minDistance) || geo > (q.maxDistance ?? SPAWN_RULES.maxDistance)) return 'distance';
    for (const rc of pl.layout.reserved) {
      const d = angleBetween(dir, rc.dir) * R;
      const landingZone = rc.kind === 'arrival' || rc.kind === 'landing';
      if (landingZone && d < rc.radius + SPAWN_RULES.landingMargin) return 'landing';
      if (!landingZone && d < rc.radius + SPAWN_RULES.reservedMargin) return 'reserved';
    }
    if (pl.sampler.slopeDeg(dir) > SPAWN_RULES.maxSlopeDeg) return 'slope';
    if (pl.nav.distanceToGraph(pos) > 2.5) return 'offGraph';
    const centre = addScaled(v3(), pos, dir, SPAWN_RULES.clearRadius + 0.05);
    if (pl.collision.overlapSphere(centre, SPAWN_RULES.clearRadius, SOLID_MASK & ~CollisionLayer.TERRAIN, this.overlap) > 0) return 'blocked';
    const sep2 = SPAWN_RULES.enemySeparation * SPAWN_RULES.enemySeparation;
    for (const o of q.occupied) {
      const dx = o.x - pos.x, dy = o.y - pos.y, dz = o.z - pos.z;
      if (dx * dx + dy * dy + dz * dz < sep2) return 'crowded';
    }
    if (checkView && this.inNearFieldView(pos, dir, q)) return 'inView';
    return null;
  }

  /**
   * True when the spawn point is inside the view cone AND visible (not hidden by terrain/solids).
   */
  private inNearFieldView(pos: ReadonlyV3, up: ReadonlyV3, q: SpawnQuery): boolean {
    const target = addScaled(v3(), pos, up, 0.6);
    const d = sub(v3(), target, q.eye);
    const len = Math.hypot(d.x, d.y, d.z);
    if (len < 1e-6) return true;
    normalize(d, d);
    const ang = (Math.acos(Math.max(-1, Math.min(1, dot(d, q.view)))) * 180) / Math.PI;
    if (ang > SPAWN_RULES.viewHalfAngleDeg) return false;
    // In the cone: visible unless terrain/props occlude the emergence point.
    return !this.planet.collision.raycast(q.eye, d, len - 0.05, SOLID_MASK, this.ray);
  }

  /**
   * Pick a valid spawn: random order over candidates (anchors weighted first), preferring the
   * middle of the distance band. Falls back to view-relaxed placement; null when impossible.
   */
  find(q: SpawnQuery, rng: Rng): SpawnChoice | null {
    const strict = this.search(q, rng, q.avoidView ?? true);
    if (strict) return strict;
    if (q.avoidView ?? true) {
      const relaxed = this.search(q, rng, false);
      if (relaxed) return { ...relaxed, viewRelaxed: true };
    }
    return null;
  }

  private search(q: SpawnQuery, rng: Rng, checkView: boolean): SpawnChoice | null {
    const n = this.dirs.length;
    if (n === 0) return null;
    const pl = this.planet;
    const c = pl.spec.center;
    const pdir = normalize(v3(), set(v3(), q.player.x - c.x, q.player.y - c.y, q.player.z - c.z));
    const minD = q.minDistance ?? SPAWN_RULES.minDistance;
    const maxD = q.maxDistance ?? SPAWN_RULES.maxDistance;
    const mid = (minD + maxD) * 0.5;
    // Shortlist by distance band (cheap), then score with a random jitter and validate in order.
    const list: { i: number; score: number }[] = [];
    for (let i = 0; i < n; i++) {
      const geo = angleBetween(this.dirs[i]!, pdir) * pl.spec.radius;
      if (geo < minD || geo > maxD) continue;
      const bias = this.sources[i] === 'anchor' ? -2.5 : 0;
      list.push({ i, score: Math.abs(geo - mid) * 0.35 + rng.range(0, 3) + bias });
    }
    list.sort((a, b) => a.score - b.score);
    const pos = v3();
    let checks = 0;
    for (const { i } of list) {
      if (checks++ > 160) break;
      this.surfacePoint(this.dirs[i]!, pos);
      if (this.validate(pos, q, checkView) !== null) continue;
      const up = copy(v3(), this.dirs[i]!);
      return { position: v3(pos.x, pos.y, pos.z), up, source: this.sources[i]!, viewRelaxed: false, distance: angleBetween(up, pdir) * pl.spec.radius };
    }
    return null;
  }
}
