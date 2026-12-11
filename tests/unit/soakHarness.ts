/**
 * Chunk 09 M4 gate — headless soak: 10 simulated minutes at each global tier on Normal with the
 * full Gameplay loop (spawn director, alarm, all five species, pods, hazards). A moving, shooting
 * (invulnerable) player. Must stay within the population cap / hard cap, no creature stuck > 8 s,
 * no unbounded growth of enemies, projectiles, pools, waves, feedback or collision shapes.
 */
import { InputState } from '../../src/app/InputState';
import { Gameplay } from '../../src/app/Gameplay';
import { populationCap } from '../../src/combat/SpawnDirector';
import { DIFFICULTIES } from '../../src/config/difficulty';
import { v3 } from '../../src/math/vec3';
import { emptyIntent, PlayerController } from '../../src/player/PlayerController';
import { PlayerVitals } from '../../src/player/PlayerVitals';
import { generatePlanet, type PlanetSpec } from '../../src/world/Planet';
import { DT, spawnFootOf } from './enemyHarness';

export function soak(tier: number, minutes: number) {
  const spec: PlanetSpec = { id: 'B', templateKey: 'B', role: 'heart', name: 'Soak', radius: 26, seed: 9000 + tier, center: v3(0, 0, 0), padCount: 2 };
  const pl = generatePlanet(spec);
  const player = new PlayerController({ id: pl.spec.id, collision: pl.collision });
  player.spawn(spawnFootOf(pl), pl.layout.spawn.forward);
  const vitals = PlayerVitals.forDifficulty(DIFFICULTIES.normal);
  vitals.maxHealth = 1e9;
  vitals.health = 1e9;
  const g = new Gameplay(pl, player, vitals, 31 + tier, DIFFICULTIES.normal);
  g.worldStates.initBelt([{ id: 'B', role: 'heart' }]);
  g.globalTier = tier;
  const input = new InputState();
  input.setCaptured(true);
  const intent = emptyIntent();
  const st = g.worldStates.get('B');
  const shapes0 = pl.collision.shapeCount;
  let peakAlive = 0;
  let peakProj = 0;
  let peakPools = 0;
  let peakWaves = 0;
  let peakFeedback = 0;
  let peakCapViolation = 0;
  let maxStuck = 0;
  let shotTimer = 0;
  const species = new Set<string>();
  const ticks = 60 * 60 * minutes;
  for (let t = 0; t < ticks; t++) {
    intent.moveY = t % 1500 < 1100 ? 0.7 : 0;
    intent.yawDelta = t % 900 < 450 ? 0.005 : -0.003;
    intent.jumpPressed = t % 240 === 0;
    player.tick(intent, DT);
    // Keep the alarm in the upper bands for pressure (the soak measures boundedness).
    if (t % 600 === 0) st.alarm = Math.max(st.alarm, 55 + (t / 600) % 40);
    shotTimer -= DT;
    if (shotTimer <= 0) {
      shotTimer = 0.25;
      let best: (typeof g.enemies.enemies)[number] | null = null;
      let bd = 18;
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
    const alive = g.enemies.aliveCount;
    peakAlive = Math.max(peakAlive, alive);
    // Ambient population stays under the cap for the current alarm (summons/initial included).
    peakCapViolation = Math.max(peakCapViolation, alive - populationCap(100, tier));
    peakProj = Math.max(peakProj, g.enemies.projectiles.activeCount);
    peakPools = Math.max(peakPools, g.hazards.pools.length);
    peakWaves = Math.max(peakWaves, g.enemies.waves.length);
    peakFeedback = Math.max(peakFeedback, g.feedback.length);
    for (const e of g.enemies.enemies) {
      species.add(e.species);
      maxStuck = Math.max(maxStuck, e.stuckTime);
    }
    if (t % 10 === 0) g.feedback.length = 0;
  }
  const live = g.enemies.enemies.filter((e) => e.state !== 'death');
  let hb = 0;
  for (const e of live) hb += e.ai.hitboxes.length;
  const envGone = g.environment.pods.filter((p) => p.destroyed).length + g.environment.veins.filter((v) => v.destroyed).length;
  const depShapes = g.deposits.deposits.filter((d) => d.depleted).reduce((s, d) => s + (pl.propShapes.get(d.id)?.length ?? 0), 0);
  return { g, peakAlive, peakProj, peakPools, peakWaves, peakFeedback, peakCapViolation, maxStuck, species, shapesOk: pl.collision.shapeCount === shapes0 - depShapes - envGone + hb };
}

