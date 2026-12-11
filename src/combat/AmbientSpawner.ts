/**
 * AmbientSpawner — the basic spawning used until chunk 09's spawn director (spec §8.5 "initial
 * ambient group", §11.1 first-contact beats):
 *
 *  dormant  — nothing spawns until the first deposit on this planet is depleted;
 *  intro    — after a short delay ONE Skitter emerges (flagged `intro`: distant audio cue + world
 *             marker), on a validated anchor 8–20 m away, outside the near-field view if possible;
 *  second   — the second Skitter follows the first encounter (first one killed / engaged) or a
 *             timeout;
 *  trickle  — a simple capped trickle so the M2 loop stays playable: one creature every 13–20 s
 *             (÷ difficulty spawn rate) while the active population is under a cap that grows with
 *             the planet's accumulated depletion alarm; Sporelings join at alarm ≥ 25 (≤ 2 alive).
 *             Reinforcements pause 6 s once per 45 s while the player's HP < 25 (§8.5).
 * Everything spawns with burrow/spore emergence (≥ 1 s, no attack) and hunts the player.
 */
import { AMBIENT_SPAWN, DIRECTOR_LOW_HP, type EnemyId } from '../config/enemies';
import type { Rng } from '../math/seededRandom';
import type { ReadonlyV3, V3 } from '../math/vec3';
import type { EnemySystem } from './EnemySystem';
import type { SpawnAnchors } from './SpawnAnchors';

export type AmbientStage = 'dormant' | 'intro' | 'second' | 'trickle';

export interface AmbientInputs {
  /** Deposits depleted on this planet so far. */
  readonly depleted: number;
  /** Accumulated local alarm (depletion gains; chunk 09 adds decay/combat). */
  readonly alarm: number;
  readonly playerHp: number;
  /** Player alive and on the surface (no spawns during death/transfer). */
  readonly canSpawn: boolean;
  readonly playerFoot: ReadonlyV3;
  readonly playerEye: ReadonlyV3;
  readonly viewDir: ReadonlyV3;
}

export interface AmbientState {
  stage: AmbientStage;
  timer: number;
  introId: string | null;
  spawned: number;
}

export class AmbientSpawner {
  stage: AmbientStage = 'dormant';
  timer = 0;
  introId: string | null = null;
  spawned = 0;
  failedAttempts = 0;
  private lowHpCooldown = 0;
  private readonly occupied: V3[] = [];

  constructor(
    private readonly enemies: EnemySystem,
    private readonly anchors: SpawnAnchors,
    private readonly rng: Rng,
    private readonly spawnRate = 1,
  ) {}

  get state(): AmbientState {
    return { stage: this.stage, timer: this.timer, introId: this.introId, spawned: this.spawned };
  }

  /** Restore the beat progression (chunk 07 revisits). */
  setState(s: AmbientState): void {
    this.stage = s.stage;
    this.timer = s.timer;
    this.introId = s.introId;
    this.spawned = s.spawned;
  }

  /** Population cap of the trickle for an alarm value. */
  static cap(alarm: number): number {
    return Math.min(AMBIENT_SPAWN.capMax, AMBIENT_SPAWN.capBase + Math.floor(Math.max(0, alarm) / AMBIENT_SPAWN.capPerThreat));
  }

  tick(dt: number, inp: AmbientInputs): void {
    this.lowHpCooldown = Math.max(0, this.lowHpCooldown - dt);
    switch (this.stage) {
      case 'dormant':
        if (inp.depleted >= 1) {
          this.stage = 'intro';
          this.timer = AMBIENT_SPAWN.firstDelaySeconds;
        }
        return;
      case 'intro': {
        this.timer -= dt;
        if (this.timer > 0 || !inp.canSpawn) return;
        const e = this.spawnOne('skitter', inp, true);
        if (!e) {
          this.timer = 1;
          return;
        }
        this.introId = e;
        this.stage = 'second';
        this.timer = AMBIENT_SPAWN.secondTimeoutSeconds;
        return;
      }
      case 'second': {
        const intro = this.introId ? this.enemies.get(this.introId) : undefined;
        if (!intro || intro.state === 'death') this.timer = Math.min(this.timer, AMBIENT_SPAWN.secondAfterKillSeconds);
        else if (intro.attacks > 0 || Number.isFinite(intro.lastHitAt)) this.timer = Math.min(this.timer, AMBIENT_SPAWN.secondAfterEngageSeconds);
        this.timer -= dt;
        if (this.timer > 0 || !inp.canSpawn) return;
        if (!this.spawnOne('skitter', inp, false)) {
          this.timer = 1;
          return;
        }
        this.stage = 'trickle';
        this.timer = this.nextInterval();
        return;
      }
      case 'trickle': {
        if (inp.playerHp < DIRECTOR_LOW_HP.threshold && this.lowHpCooldown <= 0) {
          this.timer += DIRECTOR_LOW_HP.delaySeconds;
          this.lowHpCooldown = DIRECTOR_LOW_HP.cooldownSeconds;
        }
        this.timer -= dt;
        if (this.timer > 0 || !inp.canSpawn) return;
        if (this.enemies.aliveCount >= AmbientSpawner.cap(inp.alarm)) {
          this.timer = 2;
          return;
        }
        let species: EnemyId = 'skitter';
        if (inp.alarm >= AMBIENT_SPAWN.sporelingThreat) {
          let sporelings = 0;
          for (const e of this.enemies.enemies) if (e.species === 'sporeling' && e.state !== 'death') sporelings++;
          if (sporelings < AMBIENT_SPAWN.maxSporelings && this.rng.next() < AMBIENT_SPAWN.sporelingChance) species = 'sporeling';
        }
        if (!this.spawnOne(species, inp, false)) {
          this.timer = 1.5;
          return;
        }
        this.timer = this.nextInterval();
        return;
      }
    }
  }

  private nextInterval(): number {
    const [a, b] = AMBIENT_SPAWN.trickleInterval;
    return this.rng.range(a, b) / Math.max(0.1, this.spawnRate);
  }

  private spawnOne(species: EnemyId, inp: AmbientInputs, intro: boolean): string | null {
    this.occupied.length = 0;
    for (const e of this.enemies.enemies) if (e.state !== 'death') this.occupied.push(e.foot);
    const choice = this.anchors.find({ player: inp.playerFoot, eye: inp.playerEye, view: inp.viewDir, occupied: this.occupied }, this.rng);
    if (!choice) {
      this.failedAttempts++;
      return null;
    }
    const e = this.enemies.spawn(species, choice.position, { aggro: true, intro, emerge: true });
    if (!e) return null;
    this.spawned++;
    return e.id;
  }
}
