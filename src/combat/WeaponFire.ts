/**
 * WeaponFire — turns one weapon shot into hitscan rays and damage requests (spec §7.1, §7.2).
 *
 *  - Rivet Carbine: one centre ray deflected by a deterministic per-shot spread sample.
 *  - Scatter Drill: eight pellets laid out in a fixed pattern (`SCATTER_PATTERN`) inside the ~10°
 *    cone, rotated/jittered by a seeded per-shot sample — identical for the same (seed, shot). Each
 *    pellet is ONE ray that stops at the nearest hit, so a pellet can never damage the same enemy
 *    twice; damage falls from 100 % within 8 m to 45 % at 20 m.
 *  - Arc Driver: the centre ray; if it strikes a living enemy the arc then jumps to up to two MORE
 *    enemies, each hop ≤ 5 m from the previous link, alive, with a clear line of sight (terrain,
 *    props and crystals block it) and never to a target already in the chain. Deposits / terrain
 *    never chain (no mining chain). Every target receives exactly one damage request per shot.
 *
 * Nearest-hit selection, terrain occlusion and "never through the planet" come from `Hitscan`.
 * Results are recorded for presentation (tracers, pellets, arcs, impacts, markers) and stats.
 */
import { SCATTER_PATTERN, WEAPON_KNOCKBACK } from '../config/weapons';
import { fmix32, mulberry32 } from '../math/seededRandom';
import { copy, cross, normalize, set, v3, type ReadonlyV3, type V3 } from '../math/vec3';
import type { WeaponStats } from '../player/WeaponController';
import { SOLID_MASK } from '../world/CollisionWorld';
import type { DamageSystem } from './DamageSystem';
import { createShotHit, falloffMultiplier, shotSpreadUV, spreadDirection, type Hitscan, type ShotHit } from './Hitscan';

export interface PelletRecord {
  readonly hit: boolean;
  readonly point: V3;
  readonly normal: V3;
  readonly distance: number;
  readonly layer: number;
  readonly targetId: string | null;
  readonly targetKind: string | null;
  readonly weakspot: boolean;
  /** Base damage requested (before the DamageSystem's target-kind multipliers). */
  readonly amount: number;
}

/** One arc link (Arc Driver chain): from the previous target's body to the next one. */
export interface ChainLink {
  readonly from: V3;
  readonly to: V3;
  readonly targetId: string;
  readonly amount: number;
}

export interface ShotRecord {
  readonly weapon: string;
  readonly shotIndex: number;
  readonly origin: V3;
  readonly pellets: PelletRecord[];
  /** Arc Driver chain links (empty for other weapons / no chain). */
  readonly chain: ChainLink[];
  /** True if at least one pellet / the arc struck an enemy (accuracy, §10.3). */
  readonly hitEnemy: boolean;
}

/** A living enemy the arc may jump to. */
export interface ChainCandidate {
  readonly id: string;
  readonly centre: ReadonlyV3;
}

/** Supplies chain candidates (the active planet's living enemies) at fire time. */
export type ChainCandidateSource = () => readonly ChainCandidate[];

/**
 * Scatter pellet `k` direction for shot `shotIndex`: the fixed pattern rotated by a seeded angle
 * with a small seeded nudge, inside the cone of half-angle `halfAngleRad` around `dir`.
 */
export function scatterPelletDirection(out: V3, dir: ReadonlyV3, halfAngleRad: number, seed: number, shotIndex: number, k: number): V3 {
  const pts = SCATTER_PATTERN.points;
  const p = pts[k % pts.length]!;
  const rot = mulberry32(fmix32((seed ^ Math.imul(shotIndex + 1, 0x27d4eb2f)) >>> 0))() * Math.PI * 2;
  const [u, w] = shotSpreadUV(seed, shotIndex, k);
  const j = SCATTER_PATTERN.jitter;
  let x = p[0] * Math.cos(rot) - p[1] * Math.sin(rot) + (u * 2 - 1) * j;
  let y = p[0] * Math.sin(rot) + p[1] * Math.cos(rot) + (w * 2 - 1) * j;
  const r = Math.hypot(x, y);
  if (r > 1) {
    x /= r;
    y /= r;
  }
  const ref = Math.abs(dir.y) < 0.9 ? set(tmpRef, 0, 1, 0) : set(tmpRef, 1, 0, 0);
  const right = normalize(tmpRight, cross(tmpRight, dir, ref));
  const up = cross(tmpUp, right, dir);
  const t = Math.tan(halfAngleRad);
  set(out, dir.x + (right.x * x + up.x * y) * t, dir.y + (right.y * x + up.y * y) * t, dir.z + (right.z * x + up.z * y) * t);
  return normalize(out, out);
}

const tmpRef = v3();
const tmpRight = v3();
const tmpUp = v3();

export class WeaponFire {
  private readonly hit: ShotHit = createShotHit();
  private readonly dir = v3();
  private readonly chainUsed = new Set<string>();

  constructor(
    private readonly hitscan: Hitscan,
    private readonly damage: DamageSystem,
    readonly seed: number,
    private readonly candidates: ChainCandidateSource = () => [],
  ) {}

  fire(stats: WeaponStats, shotIndex: number, spreadDeg: number, eye: ReadonlyV3, viewDir: ReadonlyV3): ShotRecord {
    const rec: ShotRecord = { weapon: stats.id, shotIndex, origin: v3(eye.x, eye.y, eye.z), pellets: [], chain: [], hitEnemy: false };
    const half = (spreadDeg * Math.PI) / 180;
    let hitEnemy = false;
    for (let k = 0; k < stats.pellets; k++) {
      if (stats.pellets > 1) scatterPelletDirection(this.dir, viewDir, half, this.seed, shotIndex, k);
      else {
        const [u, w] = shotSpreadUV(this.seed, shotIndex, k);
        spreadDirection(this.dir, viewDir, half, u, w);
      }
      const h = this.hitscan.cast(eye, this.dir, stats.range, this.hit);
      const target = h.hit ? h.target : null;
      const amount = target ? stats.damage * falloffMultiplier(h.distance, stats.falloffStart, stats.range, stats.falloffMin) : 0;
      if (target) {
        if (target.kind === 'enemy') hitEnemy = true;
        this.damage.request({
          source: stats.id,
          sourceKind: 'weapon',
          targetId: target.id,
          amount,
          weakspot: h.weakspot,
          position: h.point,
          direction: h.dir,
          knockback: WEAPON_KNOCKBACK[stats.id],
        });
      }
      rec.pellets.push({
        hit: h.hit,
        point: copy(v3(), h.point),
        normal: copy(v3(), h.normal),
        distance: h.distance,
        layer: h.layer,
        targetId: target ? target.id : null,
        targetKind: target ? target.kind : null,
        weakspot: h.weakspot,
        amount,
      });
      // Arc Driver: chain from a struck enemy (never from deposits / terrain).
      if (stats.chainTargets > 0 && target && target.kind === 'enemy') this.chain(stats, target.id, h.point, rec);
    }
    (rec as { hitEnemy: boolean }).hitEnemy = hitEnemy;
    return rec;
  }

  /** Arc chain: up to `chainTargets` further living enemies, each hop ≤ radius with line of sight. */
  private chain(stats: WeaponStats, firstId: string, firstPoint: ReadonlyV3, rec: ShotRecord): void {
    const all = this.candidates();
    const used = this.chainUsed;
    used.clear();
    used.add(firstId);
    const first = all.find((c) => c.id === firstId);
    let from = first ? first.centre : firstPoint;
    const r2 = stats.chainRadius * stats.chainRadius;
    for (let n = 0; n < stats.chainTargets; n++) {
      let best: ChainCandidate | null = null;
      let bestD = Infinity;
      for (const c of all) {
        if (used.has(c.id)) continue;
        const dx = c.centre.x - from.x, dy = c.centre.y - from.y, dz = c.centre.z - from.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > r2 || d2 >= bestD) continue;
        // Line of sight between the two bodies: any terrain / prop / crystal in between blocks.
        if (this.hitscan.blockedFraction(from, c.centre, SOLID_MASK) < 0.999) continue;
        best = c;
        bestD = d2;
      }
      if (!best) break;
      used.add(best.id);
      const to = v3(best.centre.x, best.centre.y, best.centre.z);
      const dir = v3(to.x - from.x, to.y - from.y, to.z - from.z);
      normalize(dir, dir);
      this.damage.request({
        source: stats.id,
        sourceKind: 'weapon',
        targetId: best.id,
        amount: stats.chainDamage,
        weakspot: false,
        position: to,
        direction: dir,
        knockback: WEAPON_KNOCKBACK[stats.id] * 0.5,
      });
      rec.chain.push({ from: v3(from.x, from.y, from.z), to, targetId: best.id, amount: stats.chainDamage });
      from = to;
    }
  }
}
