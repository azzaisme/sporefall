/**
 * U10 — economy / upgrades (spec §10.1) and difficulty (§10.2): every rank / cost / stat effect,
 * affordability, caps, Emergency Repair rules, atomic repeated purchases, no negative balances,
 * stats recomputed from base (never compounding), unlocks equip, movement upgrades change the real
 * controller, difficulty multipliers + rounding + run rules.
 */
import { describe, expect, it } from 'vitest';
import { InputState } from '../../src/app/InputState';
import { Gameplay } from '../../src/app/Gameplay';
import { combinedEnemyScales, DIFFICULTIES, DIFFICULTY_ORDER, enemyMaxHp, waveBasicCount } from '../../src/config/difficulty';
import { ENEMIES } from '../../src/config/enemies';
import { GLOBAL_TIERS } from '../../src/config/hostility';
import { ECONOMY, MINING, PLAYER } from '../../src/config/player';
import { UPGRADES, type UpgradeId } from '../../src/config/upgrades';
import { CurrencyLedger } from '../../src/economy/CurrencyLedger';
import { depositPayout } from '../../src/economy/rewards';
import { v3 } from '../../src/math/vec3';
import { emptyIntent, PlayerController } from '../../src/player/PlayerController';
import { PlayerVitals } from '../../src/player/PlayerVitals';
import { UpgradeService } from '../../src/player/UpgradeService';
import { WeaponController } from '../../src/player/WeaponController';
import { generatePlanet, safehavenSpec } from '../../src/world/Planet';
import { planet as harnessPlanet, spawnPlayer } from './playerHarness';

function service(balance = 10_000, difficulty = DIFFICULTIES.normal) {
  const ledger = new CurrencyLedger();
  if (balance > 0) ledger.credit(balance, 'test');
  const weapons = new WeaponController(() => undefined);
  const vitals = PlayerVitals.forDifficulty(difficulty);
  const movement = { speedMultiplier: 1, dashCooldownMultiplier: 1 };
  const economy = { extractionCoilRank: 0, magnetRank: 0, refineryRank: 0 };
  const svc = new UpgradeService({ ledger, weapons, vitals, movement, economy, baseMaxHealth: vitals.maxHealth, baseMaxShield: vitals.maxShield });
  return { ledger, weapons, vitals, movement, economy, svc };
}

const RANKED: UpgradeId[] = ['weaponPower', 'cycleAccelerator', 'expandedMagazine', 'quickLoader', 'armourPlating', 'shieldCapacitor', 'sprintActuator', 'dashCapacitor', 'extractionCoil', 'magnetArray', 'highYieldRefining'];

describe('upgrade catalogue (U10)', () => {
  it('matches the §10.1 table: ranks and costs by rank', () => {
    const table: Record<string, number[]> = {
      weaponPower: [45, 80, 125], cycleAccelerator: [50, 90], expandedMagazine: [45, 85], quickLoader: [40, 75],
      armourPlating: [50, 95], shieldCapacitor: [50, 95], sprintActuator: [45, 80], dashCapacitor: [40, 80],
      extractionCoil: [35, 65], magnetArray: [30, 55], highYieldRefining: [55, 100], emergencyRepair: [35],
      unlockScatterDrill: [70], unlockArcDriver: [70],
    };
    for (const [id, costs] of Object.entries(table)) expect(UPGRADES[id as UpgradeId].costs).toEqual(costs);
    expect(Object.keys(UPGRADES).length).toBe(14);
  });

  it('every ranked upgrade: price rises per rank, ranks cap, the balance drops by exactly the price', () => {
    for (const id of RANKED) {
      const { ledger, svc } = service();
      const costs = UPGRADES[id].costs;
      for (let r = 0; r < costs.length; r++) {
        expect(svc.nextCost(id)).toBe(costs[r]);
        const before = ledger.balance;
        const res = svc.purchase(id);
        expect(res.ok, id).toBe(true);
        expect(ledger.balance).toBe(before - costs[r]!);
        expect(svc.rank(id)).toBe(r + 1);
      }
      expect(svc.nextCost(id)).toBeNull();
      const before = ledger.balance;
      const res = svc.purchase(id);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.reason).toBe('maxed');
      expect(ledger.balance).toBe(before);
      expect(svc.status(id).reasonText).toBe('MAX RANK');
    }
  });
});

describe('upgrade effects — recomputed from base, never compounding (U10)', () => {
  it('Weapon Power +20 % / Cycle Accelerator +15 % / Quick Loader −18 % base, additive per rank', () => {
    const { svc, weapons } = service();
    for (let i = 0; i < 3; i++) svc.purchase('weaponPower');
    for (let i = 0; i < 2; i++) svc.purchase('cycleAccelerator');
    for (let i = 0; i < 2; i++) svc.purchase('quickLoader');
    const st = weapons.stats('rivetCarbine');
    expect(st.damage).toBeCloseTo(14 * 1.6, 9); // not 14 × 1.2³
    expect(st.fireRate).toBeCloseTo(8 * 1.3, 9);
    expect(st.reloadSeconds).toBeCloseTo(1.15 * (1 - 0.36), 9);
    const arc = weapons.stats('arcDriver');
    expect(arc.damage).toBeCloseTo(35 * 1.6, 9);
    expect(arc.chainDamage).toBeCloseTo(16 * 1.6, 9);
    // Re-applying is idempotent.
    svc.apply(); svc.apply();
    expect(weapons.stats('rivetCarbine').damage).toBeCloseTo(22.4, 9);
  });

  it('Expanded Magazine +25 % base capacity (round up); current rounds unchanged until the next reload', () => {
    const { svc, weapons } = service();
    expect(weapons.ammo()).toBe(24);
    svc.purchase('expandedMagazine');
    expect(weapons.stats().magazine).toBe(30);
    expect(weapons.ammo()).toBe(24);
    svc.purchase('expandedMagazine');
    expect(weapons.stats().magazine).toBe(36);
    expect(weapons.stats('scatterDrill').magazine).toBe(9);
    weapons.tick(1 / 60, { fireHeld: false, firePressed: false, reloadPressed: true, select: null, cycle: 0 }, { canAct: true, moving: false, mining: false });
    for (let i = 0; i < 200 && weapons.reloading; i++) weapons.tick(1 / 60, { fireHeld: false, firePressed: false, reloadPressed: false, select: null, cycle: 0 }, { canAct: true, moving: false, mining: false });
    expect(weapons.ammo()).toBe(36);
  });

  it('Armour Plating +25 max HP and grants it; Shield Capacitor +20 and grants it; caps hold; from base', () => {
    const { svc, vitals } = service();
    vitals.damage(70); // shield 40 → 0, HP 100 → 70
    expect(vitals.health).toBe(70);
    svc.purchase('armourPlating');
    expect(vitals.maxHealth).toBe(125);
    expect(vitals.health).toBe(95);
    svc.purchase('armourPlating');
    expect(vitals.maxHealth).toBe(150);
    expect(vitals.health).toBe(120);
    svc.purchase('shieldCapacitor');
    expect(vitals.maxShield).toBe(60);
    expect(vitals.shield).toBe(20);
    svc.apply();
    expect(vitals.maxHealth).toBe(150);
    expect(vitals.maxShield).toBe(60);
  });

  it('Sprint Actuator / Dash Capacitor change the real controller (speed and cooldown)', () => {
    const { svc, movement } = service();
    svc.purchase('sprintActuator'); svc.purchase('sprintActuator');
    svc.purchase('dashCapacitor'); svc.purchase('dashCapacitor');
    expect(movement.speedMultiplier).toBeCloseTo(1.2, 9);
    expect(movement.dashCooldownMultiplier).toBeCloseTo(0.6, 9);
    // Drive a real PlayerController with these multipliers.
    const pl = harnessPlanet(12345);
    const pc = spawnPlayer(pl);
    pc.speedMultiplier = movement.speedMultiplier;
    pc.dashCooldownMultiplier = movement.dashCooldownMultiplier;
    const it = emptyIntent();
    it.moveY = 1;
    let maxSpeed = 0;
    for (let i = 0; i < 90; i++) {
      pc.tick(it, 1 / 60);
      maxSpeed = Math.max(maxSpeed, pc.tangentSpeed);
    }
    expect(maxSpeed).toBeGreaterThan(PLAYER.walkSpeed * 1.15);
    expect(maxSpeed).toBeLessThanOrEqual(PLAYER.walkSpeed * 1.2 + 1e-6);
    it.dashPressed = true;
    pc.tick(it, 1 / 60);
    expect(pc.dashCooldownLeft).toBeCloseTo(PLAYER.dashCooldown * 0.6, 6);
  });

  it('Extraction Coil / Magnet Array / High-Yield Refining set the live ranks (mining DPS, radius, future payouts)', () => {
    const { svc, economy } = service();
    svc.purchase('extractionCoil');
    svc.purchase('magnetArray'); svc.purchase('magnetArray');
    svc.purchase('highYieldRefining');
    expect(economy).toEqual({ extractionCoilRank: 1, magnetRank: 2, refineryRank: 1 });
    const lines = svc.effectLines('extractionCoil');
    expect(lines[0]!.before).toBe(`${Math.round(MINING.damagePerSecond * 1.35)} DPS`);
    expect(lines[0]!.after).toBe(`${Math.round(MINING.damagePerSecond * 1.7)} DPS`);
    expect(svc.effectLines('magnetArray')[0]!.before).toBe(`${ECONOMY.pickupMagnetRadius + 4} m`);
    // Payout is computed at depletion time from the CURRENT rank (future only).
    expect(depositPayout('standard', 0)).toBe(12);
    expect(depositPayout('standard', economy.refineryRank)).toBe(Math.round(12 * 1.15));
  });

  it('Gameplay wiring: coil multiplies the real mining beam, magnet the real pickup radius', () => {
    const pl = generatePlanet(safehavenSpec(777));
    const player = new PlayerController({ id: pl.spec.id, collision: pl.collision });
    const s = pl.layout.spawn;
    player.spawn(v3(s.position.x, s.position.y, s.position.z), s.forward);
    const vitals = PlayerVitals.forDifficulty(DIFFICULTIES.normal);
    const g = new Gameplay(pl, player, vitals, 777);
    g.ledger.credit(1000, 'test');
    expect(g.mining.modifiers().dps).toBe(1);
    g.upgrades.purchase('extractionCoil');
    g.upgrades.purchase('extractionCoil');
    expect(g.mining.modifiers().dps).toBeCloseTo(1.7, 9);
    g.upgrades.purchase('sprintActuator');
    expect(player.speedMultiplier).toBeCloseTo(1.1, 9);
    g.upgrades.purchase('unlockArcDriver');
    expect(g.weapons.equipped).toBe('arcDriver');
    expect(g.state.upgrades.purchases).toBe(4);
    expect(g.state.upgrades.spent).toBe(35 + 65 + 45 + 70);
  });
});

describe('purchase rules (U10)', () => {
  it('unaffordable → rejected, nothing changes; balance never negative', () => {
    const { ledger, svc, weapons } = service(44);
    const res = svc.purchase('weaponPower');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('unaffordable');
    expect(ledger.balance).toBe(44);
    expect(svc.rank('weaponPower')).toBe(0);
    expect(weapons.stats().damage).toBe(14);
    expect(svc.status('weaponPower')).toMatchObject({ available: false, affordable: false, reasonText: 'NEED MORE MYCELITE', cost: 45 });
  });

  it('rapid repeated purchases are atomic: 20 clicks with 130 M buy exactly ranks 1+2 of Weapon Power', () => {
    const { ledger, svc } = service(130);
    const results = Array.from({ length: 20 }, () => svc.purchase('weaponPower'));
    expect(results.filter((r) => r.ok).length).toBe(2);
    expect(svc.rank('weaponPower')).toBe(2);
    expect(ledger.balance).toBe(130 - 45 - 80);
    expect(ledger.balance).toBeGreaterThanOrEqual(0);
    expect(svc.rejected).toBe(18);
    expect(svc.history.length).toBe(2);
  });

  it('spamming every upgrade never drives the balance negative and never exceeds caps', () => {
    const { ledger, svc } = service(1500);
    for (let round = 0; round < 10; round++) for (const id of Object.keys(UPGRADES) as UpgradeId[]) svc.purchase(id);
    expect(ledger.balance).toBeGreaterThanOrEqual(0);
    for (const id of RANKED) expect(svc.rank(id)).toBeLessThanOrEqual(UPGRADES[id].costs.length);
    expect(ledger.spent).toBe(svc.spent);
  });

  it('Emergency Repair: disabled at full HP + shield; restores 40 HP and the full shield; repeatable at 35', () => {
    const { ledger, svc, vitals } = service(200);
    expect(svc.check('emergencyRepair')).toBe('full');
    expect(svc.purchase('emergencyRepair').ok).toBe(false);
    expect(ledger.balance).toBe(200);
    vitals.damage(40 + 55); // shield 0, HP 45
    expect(svc.purchase('emergencyRepair').ok).toBe(true);
    expect(vitals.health).toBe(85);
    expect(vitals.shield).toBe(40);
    expect(ledger.balance).toBe(165);
    vitals.damage(10); // shield 30, HP 85 → still not full
    expect(svc.purchase('emergencyRepair').ok).toBe(true);
    expect(vitals.health).toBe(100);
    expect(vitals.shield).toBe(40);
    expect(svc.rank('emergencyRepair')).toBe(2);
    expect(svc.check('emergencyRepair')).toBe('full');
  });

  it('weapon unlocks equip immediately, once; a dead player cannot buy', () => {
    const { svc, weapons, vitals } = service();
    expect(svc.purchase('unlockScatterDrill').ok).toBe(true);
    expect(weapons.equipped).toBe('scatterDrill');
    expect(weapons.owns('scatterDrill')).toBe(true);
    const again = svc.purchase('unlockScatterDrill');
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.reason).toBe('owned');
    vitals.damage(1000);
    const dead = svc.purchase('weaponPower');
    expect(dead.ok).toBe(false);
    if (!dead.ok) expect(dead.reason).toBe('dead');
  });

  it('effect lines show before → after for the next rank, and no "after" when maxed', () => {
    const { svc } = service();
    expect(svc.effectLines('armourPlating')[0]).toEqual({ label: 'MAX HP', before: '100', after: '125' });
    svc.purchase('armourPlating'); svc.purchase('armourPlating');
    expect(svc.effectLines('armourPlating')[0]).toEqual({ label: 'MAX HP', before: '150', after: null });
    expect(svc.effectLines('expandedMagazine')[0]).toEqual({ label: 'RIVET CARBINE MAGAZINE', before: '24', after: '30' });
  });
});

describe('difficulty (§10.2)', () => {
  it('config table: HP / damage / spawn multipliers, assists, escape durations', () => {
    expect([DIFFICULTIES.easy.enemyHp, DIFFICULTIES.normal.enemyHp, DIFFICULTIES.hard.enemyHp]).toEqual([0.8, 1, 1.2]);
    expect([DIFFICULTIES.easy.enemyDamage, DIFFICULTIES.normal.enemyDamage, DIFFICULTIES.hard.enemyDamage]).toEqual([0.65, 1, 1.25]);
    expect([DIFFICULTIES.easy.spawnRate, DIFFICULTIES.normal.spawnRate, DIFFICULTIES.hard.spawnRate]).toEqual([0.75, 1, 1.25]);
    expect([DIFFICULTIES.easy.escapeSeconds, DIFFICULTIES.normal.escapeSeconds, DIFFICULTIES.hard.escapeSeconds]).toEqual([35, 45, 55]);
    const easy = PlayerVitals.forDifficulty(DIFFICULTIES.easy);
    const normal = PlayerVitals.forDifficulty(DIFFICULTIES.normal);
    const hard = PlayerVitals.forDifficulty(DIFFICULTIES.hard);
    expect([easy.maxHealth, normal.maxHealth, hard.maxHealth]).toEqual([120, 100, 100]);
    expect(easy.health).toBe(120);
    expect([easy.regenDelay, normal.regenDelay, hard.regenDelay]).toEqual([3, PLAYER.shieldRegenDelay, 6]);
    expect(waveBasicCount(DIFFICULTIES.easy, 3)).toBe(2);
    expect(waveBasicCount(DIFFICULTIES.easy, 1)).toBe(1);
    expect(waveBasicCount(DIFFICULTIES.normal, 3)).toBe(3);
    expect(waveBasicCount(DIFFICULTIES.hard, 4)).toBe(4);
  });

  it('multiplies with global tier scaling; enemy HP rounded once from base', () => {
    for (const d of DIFFICULTY_ORDER) for (const t of GLOBAL_TIERS) {
      const sc = combinedEnemyScales(DIFFICULTIES[d], t);
      expect(sc.hp).toBeCloseTo(DIFFICULTIES[d].enemyHp * t.enemyHp, 12);
      expect(sc.damage).toBeCloseTo(DIFFICULTIES[d].enemyDamage * t.enemyDamage, 12);
      for (const s of Object.values(ENEMIES)) expect(enemyMaxHp(s.hp, sc.hp)).toBe(Math.max(1, Math.round(s.hp * DIFFICULTIES[d].enemyHp * t.enemyHp)));
    }
    // Rounded ONCE: 11 × (0.8 × 1.3) = 11.44 → 11, whereas rounding the difficulty step first
    // would give round(8.8) = 9 → 9 × 1.3 = 11.7 → 12.
    expect(enemyMaxHp(11, 0.8 * 1.3)).toBe(11);
  });

  it('spawned creatures take the run difficulty × tier (Gameplay → EnemySystem)', () => {
    for (const d of DIFFICULTY_ORDER) {
      const pl = generatePlanet(safehavenSpec(9001));
      const player = new PlayerController({ id: pl.spec.id, collision: pl.collision });
      const s = pl.layout.spawn;
      player.spawn(v3(s.position.x, s.position.y, s.position.z), s.forward);
      const g = new Gameplay(pl, player, PlayerVitals.forDifficulty(DIFFICULTIES[d]), 9001, DIFFICULTIES[d]);
      g.ambientSpawning = false;
      g.globalTier = 2;
      const foot = v3(s.position.x + s.forward.x * 6, s.position.y + s.forward.y * 6, s.position.z + s.forward.z * 6);
      const e = g.enemies.spawn('skitter', foot, { emerge: false })!;
      expect(e.target.maxHp).toBe(Math.round(ENEMIES.skitter.hp * DIFFICULTIES[d].enemyHp * GLOBAL_TIERS[2]!.enemyHp));
      expect(e.damageScale).toBeCloseTo(DIFFICULTIES[d].enemyDamage * GLOBAL_TIERS[2]!.enemyDamage, 9);
      void new InputState();
    }
  });
});
