/**
 * Headless wildlife simulation (M2 gate, spec §8.2 / §14.5):
 *  - Skitters (and a Sporeling) chase a player moving across the planet: never under the terrain,
 *    never inside props/deposits, never stacked, never stuck > 8 s, always finite, and they reach
 *    the player.
 *  - 5-minute soak of the full Gameplay loop with ambient spawning, shooting and kill rewards:
 *    every population/pool stays bounded and nothing leaks (registry, collision shapes, events).
 */
import { describe, expect, it } from 'vitest';
import { InputState } from '../../src/app/InputState';
import { Gameplay } from '../../src/app/Gameplay';
import { populationCap } from '../../src/combat/SpawnDirector';
import { DIFFICULTIES } from '../../src/config/difficulty';
import { offsetDirection } from '../../src/math/sphere';
import { addScaled, cross, normalize, sub, v3 } from '../../src/math/vec3';
import { emptyIntent, PlayerController } from '../../src/player/PlayerController';
import { PlayerVitals } from '../../src/player/PlayerVitals';
import { CollisionLayer } from '../../src/world/CollisionWorld';
import { DT, enemyWorld, freshPlanet, spawnFootOf, surfaceFrom } from './enemyHarness';

const MOVE = CollisionLayer.PROP | CollisionLayer.DEPOSIT;

describe('wildlife chase simulation (headless)', () => {
  for (const seed of [12345, 2027, 424242]) {
    it(`seed ${seed}: chase a moving player across the planet — no tunnelling, stacking or stalls > 8 s`, () => {
      const w = enemyWorld(seed);
      const C = w.pl.collision;
      const c = w.pl.spec.center;
      const P = w.sys.player;
      for (let i = 0; i < 4; i++) w.sys.spawn('skitter', surfaceFrom(w.pl, P.foot, 9 + i, (i / 4) * Math.PI * 2 + 0.3), { aggro: true, emerge: i % 2 === 0 });
      w.sys.spawn('sporeling', surfaceFrom(w.pl, P.foot, 11, 2.2), { aggro: true, emerge: true });
      // The player walks a slowly turning great circle at 4 m/s (laps the 18 m planet in ~28 s).
      let dir = normalize(v3(), sub(v3(), P.foot, c));
      const heading = normalize(v3(), v3(P.forward.x, P.forward.y, P.forward.z));
      const reachedNear = new Map<string, boolean>();
      let worstGap = 0;
      let overlapTicks = 0;
      let stackTicks = 0;
      const ticks = 60 * 90;
      for (let t = 0; t < ticks; t++) {
        // Move the player along the surface.
        const next = offsetDirection(dir, heading, 4 * DT, w.pl.spec.radius, v3());
        // Parallel-transport the heading, turn slowly.
        const k = heading.x * next.x + heading.y * next.y + heading.z * next.z;
        addScaled(heading, heading, next, -k);
        const side = cross(v3(), next, heading);
        addScaled(heading, heading, side, 0.004);
        normalize(heading, heading);
        dir = next;
        w.placePlayer(addScaled(v3(), c, dir, w.pl.sampler.surfaceRadius(dir)));
        w.step();
        const es = w.sys.enemies.filter((e) => e.state !== 'death');
        for (const e of es) {
          expect(Number.isFinite(e.foot.x + e.foot.y + e.foot.z + e.forward.x + e.vel.x)).toBe(true);
          worstGap = Math.max(worstGap, Math.abs(C.terrainHeightAbove(e.foot)));
          const centre = w.sys.centre(e, v3());
          if (C.overlapSphere(centre, e.ai.radius * 0.6, MOVE, []) > 0) overlapTicks++;
          if (e.geoDistance < 4) reachedNear.set(e.id, true);
        }
        for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
          const a = es[i]!, b = es[j]!;
          const d = Math.hypot(a.foot.x - b.foot.x, a.foot.y - b.foot.y, a.foot.z - b.foot.z);
          if (d < 0.5 * (a.ai.radius + b.ai.radius)) stackTicks++;
        }
      }
      // Radial ground constraint on the same sampler as the player.
      expect(worstGap).toBeLessThan(0.05);
      // Never tunnelling into solids (allowing the sweep skin), never stacked.
      expect(overlapTicks).toBe(0);
      expect(stackTicks).toBe(0);
      expect(w.sys.stats.maxStuck).toBeLessThan(8);
      expect(w.sys.stats.recoveries).toBe(0);
      // Every Skitter caught up with the walking player (Sporelings keep their 7–12.5 m band).
      for (const e of w.sys.enemies) if (e.species === 'skitter') expect(reachedNear.get(e.id), e.id).toBe(true);
      expect(w.sys.stats.meleeHits + w.sys.stats.meleeMisses).toBeGreaterThan(5);
      expect(w.sys.projectiles.fired).toBeGreaterThan(0);
    }, 60_000);
  }
});

describe('5-minute soak with spawns (headless Gameplay)', () => {
  it('populations, pools, events and collision shapes stay bounded; rewards match kills', () => {
    const seed = 777;
    const pl = freshPlanet(seed);
    const player = new PlayerController({ id: pl.spec.id, collision: pl.collision });
    player.spawn(spawnFootOf(pl), pl.layout.spawn.forward);
    const vitals = PlayerVitals.forDifficulty(DIFFICULTIES.normal);
    // Keep the soak player alive (the soak measures boundedness, not lethality).
    vitals.maxHealth = 1e7;
    vitals.health = 1e7;
    const g = new Gameplay(pl, player, vitals, seed, DIFFICULTIES.hard);
    const input = new InputState();
    input.setCaptured(true);
    const intent = emptyIntent();
    const baseShapes = pl.collision.shapeCount;
    // Deplete three deposits through the real damage path (mining requests) → alarm rises.
    for (const d of g.deposits.deposits.slice(0, 3)) g.damage.request({ source: 'soak', sourceKind: 'mining', targetId: d.id, amount: 999, position: d.centre });
    let peakAlive = 0;
    let peakProj = 0;
    let peakPickups = 0;
    let peakFeedback = 0;
    let shotTimer = 0;
    const ticks = 60 * 300;
    for (let t = 0; t < ticks; t++) {
      intent.moveY = t % 1200 < 900 ? 0.6 : 0;
      intent.yawDelta = 0.004;
      player.tick(intent, DT);
      // "Shoot" the nearest live enemy within 15 m four times a second through the damage system.
      shotTimer -= DT;
      if (shotTimer <= 0) {
        shotTimer = 0.25;
        let best: (typeof g.enemies.enemies)[number] | null = null;
        let bd = 15;
        for (const e of g.enemies.enemies) {
          if (e.state === 'death' || e.state === 'spawn') continue;
          const d = Math.hypot(e.foot.x - player.position.x, e.foot.y - player.position.y, e.foot.z - player.position.z);
          if (d < bd) {
            bd = d;
            best = e;
          }
        }
        if (best) g.damage.request({ source: 'rivetCarbine', sourceKind: 'weapon', targetId: best.id, amount: 14, position: best.foot });
      }
      g.tick(DT, input.consumeTick(), true);
      vitals.tick(DT);
      peakAlive = Math.max(peakAlive, g.enemies.aliveCount);
      peakProj = Math.max(peakProj, g.enemies.projectiles.activeCount);
      peakPickups = Math.max(peakPickups, g.pickups.activeCount);
      peakFeedback = Math.max(peakFeedback, g.feedback.length);
      // Presentation would drain feedback every frame; emulate that every ~10 ticks.
      if (t % 10 === 0) g.feedback.length = 0;
      expect(g.enemies.enemies.length).toBeLessThanOrEqual(24);
    }
    const st = g.state;
    expect(peakAlive).toBeLessThanOrEqual(populationCap(100, 0, DIFFICULTIES.hard.populationScale));
    expect(peakProj).toBeLessThanOrEqual(64);
    expect(peakPickups).toBeLessThanOrEqual(120);
    expect(peakFeedback).toBeLessThanOrEqual(512);
    expect(g.enemies.events.length).toBeLessThanOrEqual(512);
    expect(st.combat.killed).toBeGreaterThan(10);
    expect(g.killRewards).toBe(st.combat.killed);
    // No leaked hit targets / collision shapes: registry = all deposits (depleted ones stay as dead
    // targets for persistence) + live enemies; dead enemies are unregistered.
    const liveEnemies = g.enemies.enemies.filter((e) => e.state !== 'death').length;
    const envLive = g.environment.pods.filter((p) => !p.destroyed).length + g.environment.veins.filter((v) => !v.destroyed).length;
    expect(g.registry.size).toBe(g.deposits.deposits.length + liveEnemies + envLive);
    let hitboxes = 0; // pod / vein shapes are part of baseShapes (none destroyed here)
    for (const e of g.enemies.enemies) if (e.state !== 'death') hitboxes += e.ai.hitboxes.length;
    const depShapesRemoved = g.deposits.deposits.filter((d) => d.depleted).reduce((s, d) => s + (pl.propShapes.get(d.id)?.length ?? 0), 0);
    expect(pl.collision.shapeCount).toBe(baseShapes - depShapesRemoved + hitboxes);
    expect(st.combat.spawner).toBe('active');
    expect(st.combat.spawned).toBeGreaterThan(12);
  }, 120_000);
});
