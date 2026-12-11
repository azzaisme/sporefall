/** U09 — mining/reward + currency atomicity (spec §3.4, §6). */
import { describe, expect, it } from 'vitest';
import { DamageSystem, HitTargetRegistry } from '../../src/combat/DamageSystem';
import { Hitscan } from '../../src/combat/Hitscan';
import { ECONOMY, MINING } from '../../src/config/player';
import { CurrencyLedger } from '../../src/economy/CurrencyLedger';
import { DepositSystem, type DepositDepletion } from '../../src/economy/DepositSystem';
import { PickupSystem, type PickupHost } from '../../src/economy/PickupSystem';
import { depositPayout, splitReward } from '../../src/economy/rewards';
import { Rng } from '../../src/math/seededRandom';
import { addScaled, distance, normalize, sub, v3, type V3 } from '../../src/math/vec3';
import { MiningController } from '../../src/player/MiningController';
import { CollisionLayer } from '../../src/world/CollisionWorld';
import { generatePlanet, safehavenSpec, type PlanetData } from '../../src/world/Planet';
import { createPlanetRunState, type PlanetRunState } from '../../src/world/WorldRunState';

const DT = 1 / 60;

function host(over: Partial<PickupHost> = {}): PickupHost {
  return { magnetRadius: () => ECONOMY.pickupMagnetRadius, needsHealth: () => false, heal: () => 0, ...over };
}

interface World {
  pl: PlanetData;
  reg: HitTargetRegistry;
  ds: DamageSystem;
  ledger: CurrencyLedger;
  pickups: PickupSystem;
  deposits: DepositSystem;
  state: PlanetRunState;
  depletions: DepositDepletion[];
}

function world(seed: number, state = createPlanetRunState('S')): World {
  const pl = generatePlanet(safehavenSpec(seed)); // fresh: depletion mutates collision
  const reg = new HitTargetRegistry(pl.collision);
  const ds = new DamageSystem(reg);
  const ledger = new CurrencyLedger();
  const pickups = new PickupSystem(pl.collision, ledger, new Rng(seed ^ 0xabc), host());
  const deposits = new DepositSystem(pl, reg, state, pickups, new Rng(seed ^ 0x123));
  const depletions: DepositDepletion[] = [];
  deposits.onDepleted((d) => depletions.push(d));
  return { pl, reg, ds, ledger, pickups, deposits, state, depletions };
}

/** Eye point 3 m from the deposit's side, looking at its centre. */
function aimAt(w: World, id: string): { eye: V3; dir: V3 } {
  const rec = w.deposits.get(id)!;
  const side = normalize(v3(), v3(rec.up.y + 0.3, -rec.up.x, rec.up.z * 0.2 + 0.4));
  const t = sub(v3(), side, v3(rec.up.x * (side.x * rec.up.x + side.y * rec.up.y + side.z * rec.up.z), rec.up.y * (side.x * rec.up.x + side.y * rec.up.y + side.z * rec.up.z), rec.up.z * (side.x * rec.up.x + side.y * rec.up.y + side.z * rec.up.z)));
  normalize(t, t);
  const target = addScaled(v3(), rec.base, rec.up, Math.min(0.5, rec.height * 0.35));
  const eye = addScaled(v3(), target, t, 3);
  addScaled(eye, eye, rec.up, 0.4);
  return { eye, dir: normalize(v3(), sub(v3(), target, eye)) };
}

describe('reward maths (U09)', () => {
  it('denominations always sum exactly to the reward with 2–5 positive orbs', () => {
    const rng = new Rng(7);
    for (let i = 0; i < 5000; i++) {
      const total = rng.int(1, 400);
      const n = rng.int(1, 6);
      const parts = splitReward(total, n, rng);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
      expect(parts.length).toBe(Math.min(n, total));
      for (const p of parts) expect(p).toBeGreaterThanOrEqual(1);
    }
    expect(splitReward(0, 3, rng)).toEqual([]);
    expect(splitReward(12, 3, new Rng(1))).toEqual(splitReward(12, 3, new Rng(1)));
  });

  it('payouts 12/24/42; refinery +15 % per rank, rounded', () => {
    expect([depositPayout('standard', 0), depositPayout('rich', 0), depositPayout('rare', 0)]).toEqual([12, 24, 42]);
    expect([depositPayout('standard', 1), depositPayout('rich', 1), depositPayout('rare', 2)]).toEqual([14, 28, 55]);
  });
});

describe('CurrencyLedger atomicity (U09/U10)', () => {
  it('never negative, atomic spend, integer credits', () => {
    const l = new CurrencyLedger();
    const changes: number[] = [];
    l.onChange((c) => changes.push(c.delta));
    expect(l.trySpend(1)).toBe(false);
    expect(l.balance).toBe(0);
    l.credit(12, 'deposit');
    l.credit(Number.NaN, 'deposit');
    l.credit(-5, 'deposit');
    expect(l.balance).toBe(12);
    expect(l.trySpend(13)).toBe(false);
    expect(l.balance).toBe(12);
    expect(l.trySpend(-1)).toBe(false);
    expect(l.trySpend(Number.POSITIVE_INFINITY)).toBe(false);
    expect(l.trySpend(12)).toBe(true);
    expect(l.balance).toBe(0);
    expect(l.trySpend(1)).toBe(false);
    // Repeated purchases: only as many as affordable succeed.
    l.credit(100, 'test');
    let ok = 0;
    for (let i = 0; i < 10; i++) if (l.trySpend(35)) ok++;
    expect(ok).toBe(2);
    expect(l.balance).toBe(30);
    expect(changes).toEqual([12, -12, 100, -35, -35]);
  });
});

describe('mining + deposits (U09)', () => {
  it('beam: 40 dps in 10 Hz ticks depletes a standard deposit in 1 s, one depletion event, exact reward', () => {
    const w = world(12345);
    const std = w.deposits.deposits.find((d) => d.tier === 'standard')!;
    const { eye, dir } = aimAt(w, std.id);
    const mc = new MiningController(new Hitscan(w.pl.collision, w.reg), w.ds);
    let t = 0;
    let ticksToDeplete = 0;
    for (let i = 0; i < 120; i++) {
      mc.tick(DT, true, true, eye, dir);
      w.ds.resolve();
      t += DT;
      if (std.depleted && !ticksToDeplete) ticksToDeplete = i + 1;
    }
    expect(mc.beam.hit || std.depleted).toBe(true);
    expect(std.depleted).toBe(true);
    expect(ticksToDeplete * DT).toBeCloseTo(MINING.depositHp.standard / MINING.damagePerSecond, 1);
    expect(w.depletions.length).toBe(1);
    expect(w.depletions[0]!.reward).toBe(12);
    expect(w.depletions[0]!.alarmGain).toBe(6);
    expect(w.pickups.pendingCurrency).toBe(12);
    expect(w.pickups.activeCount).toBeGreaterThanOrEqual(2);
    expect(w.pickups.activeCount).toBeLessThanOrEqual(3);
    // Further beam time and shots on the empty spot never deplete it again.
    for (let i = 0; i < 60; i++) {
      mc.tick(DT, true, true, eye, dir);
      w.ds.request({ source: 'rivetCarbine', sourceKind: 'weapon', targetId: std.id, amount: 14, position: eye });
      w.ds.resolve();
    }
    expect(w.depletions.length).toBe(1);
    expect(w.state.deposits[std.id]).toEqual({ hp: 0, depleted: true });
    // Its collision shapes are gone: a ray through the old spot no longer hits a deposit.
    const ray = { hit: false, distance: 0, point: v3(), normal: v3(), layer: 0, handle: -1, owner: null as string | null };
    w.pl.collision.raycast(eye, dir, 9, CollisionLayer.DEPOSIT, ray);
    expect(ray.owner === std.id).toBe(false);
  });

  it('beam stops at the first solid: no damage through terrain and beyond 9 m', () => {
    const w = world(2027);
    const std = w.deposits.deposits.find((d) => d.tier === 'standard')!;
    const { eye, dir } = aimAt(w, std.id);
    // 12 m away along the same line: out of range.
    const far = addScaled(v3(), eye, dir, -9.5);
    const mc = new MiningController(new Hitscan(w.pl.collision, w.reg), w.ds);
    for (let i = 0; i < 120; i++) {
      mc.tick(DT, true, true, far, dir);
      w.ds.resolve();
    }
    expect(std.target.hp).toBe(std.target.maxHp);
    // From below ground looking up through terrain: blocked by terrain first.
    const c = w.pl.spec.center;
    const under = addScaled(v3(), std.base, std.up, -3);
    const upDir = normalize(v3(), sub(v3(), std.centre, under));
    for (let i = 0; i < 120; i++) {
      mc.tick(DT, true, true, under, upDir);
      w.ds.resolve();
    }
    expect(std.target.hp).toBe(std.target.maxHp);
    expect(distance(under, c)).toBeLessThan(w.pl.sampler.maxRadius);
    // canMine false (menus/transfer) → no beam at all.
    mc.tick(DT, true, false, eye, dir);
    expect(mc.active).toBe(false);
  });

  it('weapons deal 25 % to deposits, reward identical; stages: fissures on first hit, cracks at 50 %', () => {
    const w = world(4242);
    const rich = w.deposits.deposits.find((d) => d.tier === 'rich')!;
    const stages: number[] = [];
    let shots = 0;
    while (!rich.depleted && shots < 200) {
      w.ds.request({ source: 'rivetCarbine', sourceKind: 'weapon', targetId: rich.id, amount: 14, position: rich.centre });
      w.ds.resolve();
      shots++;
      for (const e of w.deposits.drainEvents([])) if (e.type === 'stage') stages.push(e.stage);
    }
    expect(shots).toBe(Math.ceil(72 / 3.5));
    expect(stages).toEqual([1, 2, 3]);
    expect(w.depletions.length).toBe(1);
    expect(w.depletions[0]!.reward).toBe(24);
    expect(w.depletions[0]!.sourceKind).toBe('weapon');
  });

  it('refinery rank affects only deposits depleted after the upgrade', () => {
    const w = world(99);
    let rank = 0;
    w.deposits.refineryRank = () => rank;
    const [a, b] = w.deposits.deposits.filter((d) => d.tier === 'standard');
    // Damage `a` to 1 HP before the upgrade; finish it after → uses the new rank (payout at depletion).
    w.ds.request({ source: 'miningBeam', sourceKind: 'mining', targetId: b!.id, amount: 40, position: b!.centre });
    w.ds.resolve();
    rank = 1;
    w.ds.request({ source: 'miningBeam', sourceKind: 'mining', targetId: a!.id, amount: 40, position: a!.centre });
    w.ds.resolve();
    expect(w.depletions.map((d) => d.reward)).toEqual([12, 14]);
    // Already-spawned orbs keep their value: 12 + 14 pending.
    expect(w.pickups.pendingCurrency).toBe(26);
  });

  it('persistence: rebuilding the planet from its run state keeps depleted deposits and HP', () => {
    const state = createPlanetRunState('S');
    const w = world(555, state);
    const [a, b] = w.deposits.deposits;
    w.ds.request({ source: 'miningBeam', sourceKind: 'mining', targetId: a!.id, amount: 1000, position: a!.centre });
    w.ds.request({ source: 'miningBeam', sourceKind: 'mining', targetId: b!.id, amount: 10, position: b!.centre });
    w.ds.resolve();
    const w2 = world(555, state);
    expect(w2.deposits.get(a!.id)!.depleted).toBe(true);
    expect(w2.deposits.get(a!.id)!.target.alive).toBe(false);
    expect(w2.deposits.get(b!.id)!.target.hp).toBe(b!.target.maxHp - 10);
    expect(w2.deposits.get(b!.id)!.stage).toBe(1);
    w2.ds.request({ source: 'miningBeam', sourceKind: 'mining', targetId: a!.id, amount: 1000, position: a!.centre });
    w2.ds.resolve();
    expect(w2.depletions.length).toBe(0);
  });
});

describe('pickups (U09)', () => {
  function settle(w: World, foot: V3, up: V3, seconds: number, canCollect = true): void {
    for (let i = 0; i < seconds * 60; i++) w.pickups.tick(DT, foot, up, canCollect);
  }

  it('orbs burst out, settle and float on the surface; magnet credits each exactly once', () => {
    const w = world(12345);
    const rec = w.deposits.deposits[0]!;
    w.ds.request({ source: 'miningBeam', sourceKind: 'mining', targetId: rec.id, amount: 1000, position: rec.centre });
    w.ds.resolve();
    // Player far away: orbs settle and stay put.
    const farFoot = addScaled(v3(), w.pl.spec.center, normalize(v3(), v3(-rec.up.x, -rec.up.y, -rec.up.z)), w.pl.spec.radius);
    settle(w, farFoot, normalize(v3(), v3(-rec.up.x, -rec.up.y, -rec.up.z)), 3);
    for (const p of w.pickups.pool) {
      if (p.state === 'inactive') continue;
      expect(p.grounded).toBe(true);
      const h = w.pl.collision.terrainHeightAbove(p.pos);
      expect(h).toBeGreaterThan(ECONOMY.pickupFloatHeight - 0.05);
      expect(h).toBeLessThan(ECONOMY.pickupFloatHeight + 0.3);
      expect(distance(p.pos, rec.base)).toBeLessThan(6);
    }
    expect(w.ledger.balance).toBe(0);
    // Player walks up: within 4.5 m → magnet → credited once on arrival within 0.4 s.
    const nearFoot = addScaled(v3(), rec.base, rec.up, 0);
    const collected: number[] = [];
    let elapsed = 0;
    while (w.pickups.activeCount > 0 && elapsed < 2) {
      w.pickups.tick(DT, nearFoot, rec.up, true);
      for (const e of w.pickups.drainEvents([])) if (e.type === 'collected') collected.push(e.amount);
      elapsed += DT;
    }
    expect(collected.reduce((a, b) => a + b, 0)).toBe(rec.tier === 'standard' ? 12 : rec.tier === 'rich' ? 24 : 42);
    expect(w.ledger.balance).toBe(collected.reduce((a, b) => a + b, 0));
    expect(elapsed).toBeLessThan(0.4 + 0.1);
    settle(w, nearFoot, rec.up, 2);
    expect(w.ledger.balance).toBe(collected.reduce((a, b) => a + b, 0));
  });

  it('cap 120: overflow merges or credits immediately — never loses currency', () => {
    const w = world(808);
    const rec = w.deposits.deposits[0]!;
    const far = addScaled(v3(), w.pl.spec.center, normalize(v3(), v3(-rec.up.x, -rec.up.y, -rec.up.z)), w.pl.spec.radius);
    const farUp = normalize(v3(), v3(-rec.up.x, -rec.up.y, -rec.up.z));
    let rewarded = 0;
    const rng = new Rng(3);
    for (let i = 0; i < 90; i++) {
      const amt = rng.int(3, 60);
      rewarded += amt;
      w.pickups.spawnReward(addScaled(v3(), rec.base, rec.up, 0.6), rec.up, amt, rng.int(2, 5));
      w.pickups.tick(DT, far, farUp, true);
      expect(w.pickups.activeCount).toBeLessThanOrEqual(120);
    }
    expect(w.pickups.activeCount).toBe(120);
    expect(w.pickups.mergedCount).toBeGreaterThan(0);
    expect(w.ledger.balance + w.pickups.pendingCurrency).toBe(rewarded);
    // Collect everything: exactly the rewarded total.
    for (let i = 0; i < 600 && w.pickups.activeCount > 0; i++) w.pickups.tick(DT, rec.base, rec.up, true);
    expect(w.pickups.activeCount).toBe(0);
    expect(w.ledger.balance).toBe(rewarded);
    // Pool full with no orb nearby → immediate credit.
    const w2 = world(809);
    const r2 = w2.deposits.deposits[0]!;
    for (let i = 0; i < 60; i++) w2.pickups.spawnReward(r2.base, r2.up, 2, 2);
    expect(w2.pickups.activeCount).toBe(120);
    const farUp2 = normalize(v3(), v3(-r2.up.x, -r2.up.y, -r2.up.z));
    const far2 = addScaled(v3(), w2.pl.spec.center, farUp2, w2.pl.spec.radius + 0.5);
    w2.pickups.spawnReward(far2, farUp2, 50, 3);
    expect(w2.pickups.immediateCredits).toBe(1);
    expect(w2.ledger.balance).toBe(50);
  });

  it('health packs magnetise only while health is missing, restore HP only, snapshot/restore without duplicates', () => {
    const w0 = world(31337);
    let missing = false;
    let healed = 0;
    const pickups = new PickupSystem(w0.pl.collision, w0.ledger, new Rng(1), host({ needsHealth: () => missing, heal: (n) => (healed += n) }));
    const rec = w0.deposits.deposits[0]!;
    pickups.spawnHealth(addScaled(v3(), rec.base, rec.up, 0.5), rec.up, 20);
    for (let i = 0; i < 180; i++) pickups.tick(DT, rec.base, rec.up, true);
    expect(pickups.activeCount).toBe(1);
    expect(healed).toBe(0);
    // Snapshot + restore (revisit) → still exactly one pack.
    const snap = pickups.snapshot(w0.pl.spec.center);
    pickups.restore(w0.pl.spec.center, snap);
    pickups.restore(w0.pl.spec.center, snap);
    expect(pickups.activeCount).toBe(1);
    missing = true;
    for (let i = 0; i < 60; i++) pickups.tick(DT, rec.base, rec.up, true);
    expect(healed).toBe(20);
    expect(w0.ledger.balance).toBe(0);
    expect(pickups.activeCount).toBe(0);
  });

  it('creditMagnetised credits in-flight orbs once (transfer hook)', () => {
    const w = world(4040);
    const rec = w.deposits.deposits[0]!;
    w.pickups.spawnReward(addScaled(v3(), rec.base, rec.up, 0.6), rec.up, 30, 3);
    // Age past the magnet delay while the player is near, then transfer mid-flight.
    let flying = 0;
    for (let i = 0; i < 60 && flying === 0; i++) {
      w.pickups.tick(DT, rec.base, rec.up, true);
      flying = w.pickups.pool.filter((p) => p.state === 'magnet').length;
    }
    expect(flying).toBeGreaterThan(0);
    const before = w.ledger.balance;
    const n = w.pickups.creditMagnetised();
    expect(n).toBe(flying);
    expect(w.ledger.balance).toBeGreaterThan(before);
    expect(w.pickups.creditMagnetised()).toBe(0);
    for (let i = 0; i < 120; i++) w.pickups.tick(DT, rec.base, rec.up, true);
    expect(w.ledger.balance).toBe(30);
  });
});
