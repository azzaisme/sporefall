/** U08 — weapons: auto rate, frame-rate independence, reload, switching, capacity, falloff, spread. */
import { describe, expect, it } from 'vitest';
import { GameLoop } from '../../src/app/GameLoop';
import { WEAPON_STATE, WEAPONS } from '../../src/config/weapons';
import { falloffMultiplier, shotSpreadUV, spreadDirection } from '../../src/combat/Hitscan';
import { angleBetween } from '../../src/math/sphere';
import { normalize, v3 } from '../../src/math/vec3';
import { computeWeaponStats, emptyWeaponInput, WeaponController, type WeaponEvent, type WeaponInput } from '../../src/player/WeaponController';

const DT = 1 / 60;
const CTX = { canAct: true, moving: false, mining: false };

function controller(owned: Parameters<typeof WeaponController['prototype']['own']>[0][] = ['rivetCarbine']) {
  const shots: number[] = [];
  let t = 0;
  const wc = new WeaponController(() => shots.push(t), owned);
  return {
    wc,
    shots,
    step(input: Partial<WeaponInput>, ctx = CTX) {
      wc.tick(DT, { ...emptyWeaponInput(), ...input }, ctx);
      t += DT;
    },
    get time() {
      return t;
    },
  };
}

function drain(wc: WeaponController): WeaponEvent[] {
  return wc.drainEvents([]);
}

describe('Rivet Carbine automatic fire (U08)', () => {
  it('fires 8 shots/s while held: 24 rounds take exactly 23 intervals', () => {
    const c = controller();
    for (let i = 0; i < 60 * 4; i++) c.step({ fireHeld: true, firePressed: i === 0 });
    // 24-round magazine empties (then auto reload 1.15 s, then firing resumes).
    const first24 = c.shots.slice(0, 24);
    expect(first24.length).toBe(24);
    const span = first24[23]! - first24[0]!;
    expect(span).toBeCloseTo(23 / 8, 1);
    // Every interval is 7 or 8 ticks (0.125 s average), never 2 shots in one tick at 60 Hz.
    for (let i = 1; i < 24; i++) {
      const gap = Math.round((first24[i]! - first24[i - 1]!) / DT);
      expect([7, 8]).toContain(gap);
    }
  });

  it('is frame-rate independent through the fixed-step loop (24/30/60/144/240 Hz)', () => {
    const results: number[][] = [];
    for (const hz of [24, 30, 60, 144, 240]) {
      const shotsTicks: number[] = [];
      let tick = 0;
      const wc = new WeaponController(() => shotsTicks.push(tick));
      const loop = new GameLoop((dt) => {
        wc.tick(dt, { ...emptyWeaponInput(), fireHeld: true }, CTX);
        tick++;
      });
      const frames = Math.round(2 * hz);
      for (let f = 0; f < frames; f++) loop.frame(1 / hz, true);
      results.push(shotsTicks.slice(0, 16));
    }
    for (const r of results) expect(r).toEqual(results[2]);
    expect(results[2]!.length).toBe(16);
  });

  it('bounded catch-up: a long tick never fires more than maxShotsPerTick, no banked burst after release', () => {
    let shots = 0;
    const wc = new WeaponController(() => shots++);
    wc.tick(1.0, { ...emptyWeaponInput(), fireHeld: true }, CTX);
    expect(shots).toBeLessThanOrEqual(WEAPON_STATE.maxShotsPerTick);
    // Release for 2 s, then a single tick pressed: exactly one shot (cooldown does not accumulate).
    for (let i = 0; i < 120; i++) wc.tick(DT, emptyWeaponInput(), CTX);
    shots = 0;
    wc.tick(DT, { ...emptyWeaponInput(), fireHeld: true, firePressed: true }, CTX);
    expect(shots).toBe(1);
  });

  it('magazine capacity 24; auto reload on empty with a dry click; 1.15 s reload refills', () => {
    const c = controller();
    let i = 0;
    while (c.wc.ammo() > 0 && i++ < 1000) c.step({ fireHeld: true });
    expect(c.shots.length).toBe(24);
    const ev = drain(c.wc);
    expect(ev.filter((e) => e.type === 'shot').length).toBe(24);
    expect(ev.some((e) => e.type === 'reloadStart' && e.auto)).toBe(true);
    // Held trigger on an empty weapon: exactly one dry click, no shots while reloading.
    for (let k = 0; k < 30; k++) c.step({ fireHeld: true });
    const ev2 = drain(c.wc);
    expect(ev2.filter((e) => e.type === 'dryFire').length).toBe(1);
    expect(c.shots.length).toBe(24);
    expect(c.wc.reloading).toBe(true);
    // Completes after 1.15 s total.
    const reloadTicks = Math.ceil(WEAPONS.rivetCarbine.reloadSeconds / DT);
    for (let k = 30; k < reloadTicks + 1; k++) c.step({});
    expect(c.wc.reloading).toBe(false);
    expect(c.wc.ammo()).toBe(24);
    expect(drain(c.wc).some((e) => e.type === 'reloadComplete')).toBe(true);
  });

  it('manual reload (R) only when not full; no firing until the reload completes', () => {
    const c = controller();
    c.step({ reloadPressed: true });
    expect(c.wc.reloading).toBe(false); // full magazine: ignored
    for (let k = 0; k < 20; k++) c.step({ fireHeld: true });
    const before = c.wc.ammo();
    expect(before).toBeLessThan(24);
    c.step({ reloadPressed: true });
    expect(c.wc.reloading).toBe(true);
    const shotsAtStart = c.shots.length;
    for (let k = 0; k < 30; k++) c.step({ fireHeld: true, firePressed: k === 0 });
    expect(c.shots.length).toBe(shotsAtStart);
    expect(c.wc.reloadProgress).toBeGreaterThan(0.3);
    for (let k = 0; k < 60; k++) c.step({});
    expect(c.wc.ammo()).toBe(24);
  });

  it('weapon switch cancels the reload, keeps the magazine; swap < 0.25 s blocks firing', () => {
    const c = controller(['rivetCarbine', 'scatterDrill']);
    for (let k = 0; k < 40; k++) c.step({ fireHeld: true });
    const carbineAmmo = c.wc.ammo('rivetCarbine');
    c.step({ reloadPressed: true });
    expect(c.wc.reloading).toBe(true);
    c.step({ select: 'scatterDrill' });
    const ev = drain(c.wc);
    expect(ev.some((e) => e.type === 'reloadCancelled')).toBe(true);
    expect(ev.some((e) => e.type === 'swapStart' && e.to === 'scatterDrill')).toBe(true);
    expect(c.wc.reloading).toBe(false);
    expect(c.wc.equipped).toBe('scatterDrill');
    expect(c.wc.ammo('rivetCarbine')).toBe(carbineAmmo);
    expect(WEAPON_STATE.swapSeconds).toBeLessThan(0.25);
    // Semi-auto press during the swap is buffered only for 0.15 s; swap blocks firing.
    const n0 = c.shots.length;
    c.step({ firePressed: true });
    expect(c.shots.length).toBe(n0);
    let ticks = 0;
    while (c.wc.swapping && ticks++ < 60) c.step({});
    expect(ticks * DT).toBeLessThan(0.25);
    // Back to the carbine via wheel: magazine still the same.
    c.step({ cycle: -1 });
    while (c.wc.swapping) c.step({});
    expect(c.wc.equipped).toBe('rivetCarbine');
    expect(c.wc.ammo()).toBe(carbineAmmo);
  });

  it('semi-auto: edge-triggered with a short buffer, holding does not auto-fire', () => {
    const c = controller(['scatterDrill']);
    c.step({ fireHeld: true, firePressed: true });
    expect(c.shots.length).toBe(1);
    for (let k = 0; k < 120; k++) c.step({ fireHeld: true });
    expect(c.shots.length).toBe(1);
    // Press 0.1 s before the cooldown ends → buffered shot fires exactly at readiness.
    const interval = 1 / WEAPONS.scatterDrill.fireRate;
    const c2 = controller(['scatterDrill']);
    c2.step({ firePressed: true, fireHeld: true });
    const pressTick = Math.round((interval - 0.1) / DT);
    for (let k = 1; k < pressTick; k++) c2.step({});
    c2.step({ firePressed: true, fireHeld: true });
    for (let k = 0; k < 12; k++) c2.step({ fireHeld: true });
    expect(c2.shots.length).toBe(2);
    expect(c2.shots[1]! - c2.shots[0]!).toBeCloseTo(interval, 1);
  });

  it('no firing while mining, interaction-locked or unable to act', () => {
    const c = controller();
    for (let k = 0; k < 30; k++) c.step({ fireHeld: true }, { canAct: true, moving: false, mining: true });
    for (let k = 0; k < 30; k++) c.step({ fireHeld: true }, { canAct: false, moving: false, mining: false });
    c.wc.interactionLock = true;
    for (let k = 0; k < 30; k++) c.step({ fireHeld: true });
    expect(c.shots.length).toBe(0);
  });

  it('stats come from base + modifiers (upgrade hooks)', () => {
    const s = computeWeaponStats('rivetCarbine', { damage: 1.4, fireRate: 1.3, magazine: 1.5, reload: 0.64 });
    expect(s.damage).toBeCloseTo(19.6, 6);
    expect(s.fireRate).toBeCloseTo(10.4, 6);
    expect(s.magazine).toBe(36);
    expect(computeWeaponStats('rivetCarbine', { damage: 1, fireRate: 1, magazine: 1.25, reload: 1 }).magazine).toBe(30);
    expect(s.reloadSeconds).toBeCloseTo(1.15 * 0.64, 6);
    const base = computeWeaponStats('rivetCarbine');
    expect([base.damage, base.fireRate, base.magazine, base.reloadSeconds, base.range]).toEqual([14, 8, 24, 1.15, 45]);
    // Live modifiers: a fire-rate upgrade changes the actual cadence.
    let shots = 0;
    const wc = new WeaponController(() => shots++);
    wc.modifiers = () => ({ damage: 1, fireRate: 1.5, magazine: 2, reload: 1 });
    wc.refillAll();
    for (let k = 0; k < 120; k++) wc.tick(DT, { ...emptyWeaponInput(), fireHeld: true }, CTX);
    expect(shots).toBe(24 + 1); // 12/s for 2 s (+ the shot at t=0)
  });
});

describe('carbine falloff and spread (U08)', () => {
  it('full damage to 30 m, 75 % at 45 m, linear between', () => {
    const s = computeWeaponStats('rivetCarbine');
    expect(falloffMultiplier(10, s.falloffStart, s.range, s.falloffMin)).toBe(1);
    expect(falloffMultiplier(30, s.falloffStart, s.range, s.falloffMin)).toBe(1);
    expect(falloffMultiplier(37.5, s.falloffStart, s.range, s.falloffMin)).toBeCloseTo(0.875, 9);
    expect(falloffMultiplier(45, s.falloffStart, s.range, s.falloffMin)).toBeCloseTo(0.75, 9);
    expect(falloffMultiplier(60, s.falloffStart, s.range, s.falloffMin)).toBeCloseTo(0.75, 9);
  });

  it('spread is deterministic per shot, inside the cone, and uses the moving cone when moving', () => {
    const base = normalize(v3(), v3(0.3, -0.2, -1));
    const out = v3();
    const out2 = v3();
    let maxStill = 0;
    let maxMoving = 0;
    for (let i = 0; i < 2000; i++) {
      const [u, w] = shotSpreadUV(12345, i, 0);
      const [u2, w2] = shotSpreadUV(12345, i, 0);
      expect([u, w]).toEqual([u2, w2]);
      spreadDirection(out, base, (1.2 * Math.PI) / 180, u, w);
      maxStill = Math.max(maxStill, angleBetween(out, base));
      spreadDirection(out2, base, (2.4 * Math.PI) / 180, u, w);
      maxMoving = Math.max(maxMoving, angleBetween(out2, base));
    }
    expect(maxStill).toBeLessThanOrEqual((1.2 * Math.PI) / 180 + 1e-6);
    expect(maxStill).toBeGreaterThan((1.0 * Math.PI) / 180);
    expect(maxMoving).toBeGreaterThan((2.0 * Math.PI) / 180);
    expect(maxMoving).toBeLessThanOrEqual((2.4 * Math.PI) / 180 + 1e-6);
    // Different seeds / shots differ.
    expect(shotSpreadUV(12345, 1, 0)).not.toEqual(shotSpreadUV(12345, 2, 0));
    expect(shotSpreadUV(1, 1, 0)).not.toEqual(shotSpreadUV(2, 1, 0));
    // Moving spread switch.
    const wc = new WeaponController(() => undefined);
    wc.tick(DT, emptyWeaponInput(), { canAct: true, moving: true, mining: false });
    expect(wc.spreadDeg).toBe(2.4);
    wc.tick(DT, emptyWeaponInput(), CTX);
    expect(wc.spreadDeg).toBe(1.2);
  });
});
