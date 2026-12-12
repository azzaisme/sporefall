/** Deposit fissures lie on the crystal surface; hints use the actual bindings. */
import { describe, expect, it } from 'vitest';
import { buildFissures } from '../../src/art/Fissures';
import { buildModel, MODEL_KEYS } from '../../src/art/ProceduralModels';
import { BIOMES } from '../../src/config/biomes';
import { DEFAULT_BINDINGS } from '../../src/app/InputState';
import { Rng } from '../../src/math/seededRandom';
import { computeHint } from '../../src/ui/hints';
import type { GameplayState } from '../../src/app/Gameplay';

describe('buildFissures', () => {
  it('produces strips whose centre lines lie on the crystal facets, more at stage 2', () => {
    const pal = Object.values(BIOMES)[0]!.props;
    const glow = buildModel(MODEL_KEYS.crystal('rich', 0), pal).parts.glow!.build();
    const s1 = buildFissures(glow, new Rng(1), { cracks: 3, radius: 0.5, width: 0.02, color: [1, 1, 1] });
    const s2 = buildFissures(glow, new Rng(1), { cracks: 9, radius: 0.9, width: 0.03, color: [1, 1, 1] });
    expect(s1.segments).toBeGreaterThan(3);
    expect(s2.segments).toBeGreaterThan(s1.segments);
    // Each strip's midpoint (minus the normal offset) is within the crystal's bounding box.
    const P = glow.positions;
    let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, P[i + k]!);
      max[k] = Math.max(max[k]!, P[i + k]!);
    }
    for (let q = 0; q < s1.segments; q++) {
      for (let k = 0; k < 3; k++) {
        const c = (s1.positions[q * 12 + k]! + s1.positions[q * 12 + 6 + k]!) / 2;
        expect(c).toBeGreaterThan(min[k]! - 0.05);
        expect(c).toBeLessThan(max[k]! + 0.05);
      }
    }
    expect(s1.indices.length).toBe(s1.segments * 6);
  });
});

describe('contextual hints (§11.1)', () => {
  const base = (): GameplayState => ({
    weapon: { id: 'rivetCarbine', displayed: 'rivetCarbine', name: 'Rivet Carbine', ammo: 24, magazine: 24, reloading: false, reloadProgress: null, swapping: false, spreadDeg: 1.2, shotsFired: 0, owned: ['rivetCarbine'], ammoByWeapon: { rivetCarbine: 24 }, damage: 14, fireRate: 8, reloadSeconds: 1.15 },
    accuracy: { eligibleShots: 0, enemyHitShots: 0, ratio: null, byWeapon: {} },
    upgrades: { purchases: 0, spent: 0, rejected: 0, ranks: {} },
    mining: { active: false, targetId: null, beamHit: false, beamDistance: 0, ticks: 0 },
    currency: 0, earned: 0, pickups: { active: 0, pending: 0, credited: 0, positions: [] }, deposits: [], depletions: 0,
    damage: { applied: 0, ignored: 0, kills: 0 },
    aim: { hit: true, distance: 4, targetId: 'd', targetKind: 'deposit', depositTier: 'standard', enemySpecies: null, hp: 40, maxHp: 40, inMiningRange: true, exposed: false },
    enemies: [],
    combat: { alive: 0, spawned: 0, killed: 0, killRewards: 0, healthPacks: 0, projectiles: 0, projectilesFired: 0, windups: 0, maxWindups: 0, spawner: 'dormant', alarm: 0, playerHits: 0, damageTaken: 0 },
    hostility: {} as GameplayState['hostility'],
  });
  const counters = { depositsDepleted: 0, shotsFired: 0, manualReloads: 0, beamSeconds: 0, enemyHits: 0 };

  it('extract / fire / reload from real state and current bindings', () => {
    expect(computeHint(base(), counters, DEFAULT_BINDINGS)?.text).toBe('HOLD RMB — EXTRACT');
    const far = base();
    far.aim.inMiningRange = false;
    expect(computeHint(far, counters, DEFAULT_BINDINGS)?.text).toBe('LMB — FIRE');
    const low = base();
    low.weapon.ammo = 4;
    expect(computeHint(low, counters, DEFAULT_BINDINGS)?.text).toBe('R — RELOAD');
    const rebound = { ...DEFAULT_BINDINGS, mine: ['KeyF'] };
    expect(computeHint(base(), counters, rebound)?.text).toBe('HOLD F — EXTRACT');
    const mining = base();
    mining.mining.active = true;
    expect(computeHint(mining, counters, DEFAULT_BINDINGS)).toBeNull();
    expect(computeHint(base(), { ...counters, depositsDepleted: 2 }, DEFAULT_BINDINGS)).toBeNull();
  });

  it('first Skitter: LMB — FIRE once it has emerged and is hunting, until it has been hit a few times', () => {
    const s = base();
    s.aim.targetKind = null;
    s.aim.hit = false;
    const sk = { id: 'enemy-1', species: 'skitter' as const, state: 'spawn' as const, hp: 42, maxHp: 42, aggro: true, intro: true, los: true, distance: 12, foot: [0, 0, 0] as [number, number, number], centre: [0, 0, 0] as [number, number, number] };
    s.enemies = [sk];
    expect(computeHint(s, counters, DEFAULT_BINDINGS)).toBeNull(); // still emerging
    s.enemies = [{ ...sk, state: 'chase' }];
    expect(computeHint(s, counters, DEFAULT_BINDINGS)?.id).toBe('fire');
    expect(computeHint(s, { ...counters, enemyHits: 3 }, DEFAULT_BINDINGS)).toBeNull();
    // Reload still has priority when the magazine runs low mid-fight.
    s.weapon.ammo = 3;
    expect(computeHint(s, counters, DEFAULT_BINDINGS)?.id).toBe('reload');
  });
});
