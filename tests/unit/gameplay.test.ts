/** Headless integration of the mine → reward → currency loop and the carbine through real InputState. */
import { describe, expect, it } from 'vitest';
import { InputState } from '../../src/app/InputState';
import { Gameplay } from '../../src/app/Gameplay';
import { DIFFICULTIES } from '../../src/config/difficulty';
import { PlayerVitals } from '../../src/player/PlayerVitals';
import { emptyIntent, PlayerController } from '../../src/player/PlayerController';
import { generatePlanet, safehavenSpec } from '../../src/world/Planet';
import { addScaled, sub, normalize, v3 } from '../../src/math/vec3';

const DT = 1 / 60;

function setup(seed: number) {
  const pl = generatePlanet(safehavenSpec(seed));
  const player = new PlayerController({ id: pl.spec.id, collision: pl.collision });
  const c = pl.spec.center;
  const s = pl.layout.spawn;
  player.spawn(v3(c.x + s.position.x, c.y + s.position.y, c.z + s.position.z), s.forward);
  const vitals = PlayerVitals.forDifficulty(DIFFICULTIES.normal);
  const g = new Gameplay(pl, player, vitals, seed);
  const input = new InputState();
  input.setCaptured(true);
  const intent = emptyIntent();
  const step = (canAct = true) => {
    const snap = input.consumeTick();
    player.tick(intent, DT);
    g.tick(DT, snap, canAct);
  };
  return { pl, player, vitals, g, input, step };
}

describe('Gameplay loop (E03 headless)', () => {
  it('approach + hold RMB: deposit depletes once, orbs fly in, currency = reward, feedback emitted', () => {
    const { pl, player, g, input, step } = setup(12345);
    const dep = g.deposits.deposits.find((d) => d.tier === 'standard')!;
    // Stand 3.5 m from the deposit, aim at it.
    const away = normalize(v3(), sub(v3(), player.position, dep.base));
    const k = away.x * dep.up.x + away.y * dep.up.y + away.z * dep.up.z;
    const t = normalize(v3(), v3(away.x - dep.up.x * k, away.y - dep.up.y * k, away.z - dep.up.z * k));
    const foot = addScaled(v3(), dep.base, t, 3.5);
    addScaled(foot, foot, dep.up, 1);
    pl.collision.surfacePointBelow(foot, foot);
    player.spawn(foot, v3(-t.x, -t.y, -t.z));
    player.lookAt(addScaled(v3(), dep.base, dep.up, Math.min(0.45, dep.height * 0.35)));
    step();
    expect(g.aim.targetKind).toBe('deposit');
    expect(g.aim.inMiningRange).toBe(true);
    input.mouseDown(2);
    let ticks = 0;
    while (!dep.depleted && ticks++ < 240) step();
    expect(dep.depleted).toBe(true);
    expect(player.mining).toBe(true);
    input.mouseUp(2);
    for (let i = 0; i < 180; i++) step();
    expect(player.mining).toBe(false);
    expect(g.ledger.balance).toBe(12);
    expect(g.deposits.depletions).toBe(1);
    const types = new Set(g.feedback.map((e) => e.type));
    for (const tpe of ['beamStart', 'beamStop', 'miningTick', 'depositHit', 'depositStage', 'depositShatter', 'pickupCollected']) expect(types.has(tpe as never)).toBe(true);
    expect(g.counters.depositsDepleted).toBe(1);
  });

  it('LMB fires through InputState: ammo decrements, R reloads, no shots while dead or mining', () => {
    const { g, input, step, vitals } = setup(777);
    input.mouseDown(0);
    for (let i = 0; i < 30; i++) step();
    input.mouseUp(0);
    step();
    const ammo = g.weapons.ammo();
    expect(ammo).toBeLessThan(24);
    expect(ammo).toBeGreaterThanOrEqual(24 - 5);
    input.keyDown('KeyR');
    step();
    input.keyUp('KeyR');
    expect(g.weapons.reloading).toBe(true);
    for (let i = 0; i < 80; i++) step();
    expect(g.weapons.ammo()).toBe(24);
    // Mining owns the hands.
    input.mouseDown(2);
    input.mouseDown(0);
    for (let i = 0; i < 30; i++) step();
    expect(g.weapons.ammo()).toBe(24);
    input.mouseUp(2);
    input.mouseUp(0);
    step();
    // Dead: no actions.
    vitals.damage(1000, 'test');
    input.mouseDown(0);
    for (let i = 0; i < 30; i++) step(!vitals.dead);
    expect(g.weapons.ammo()).toBe(24);
  });

  it('suspend() (pause) stops the beam immediately', () => {
    const { g, input, step, player } = setup(99);
    input.mouseDown(2);
    step();
    expect(g.mining.active).toBe(true);
    g.suspend();
    expect(g.mining.active).toBe(false);
    expect(player.mining).toBe(false);
    expect(g.feedback.some((e) => e.type === 'beamStop')).toBe(true);
  });
});
