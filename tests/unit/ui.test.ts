/**
 * Chunk 13 (spec §11): the HUD notification queue (priority, max two visible, settings gates),
 * the onboarding director (§11.1 beats, learned beats persisted in `sporefall.tutorial.v1`),
 * remappable bindings (§4.1: validation, conflict swap, reserved keys, live runtime map) and their
 * persistence in `sporefall.settings.v1`, and the credits ↔ THIRD_PARTY_NOTICES sync (§14.7).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BINDINGS, DEFAULT_BINDING_MAP, InputState, assignBinding, bindingConflicts, buildBindings, codeLabel, isBindableCode, sanitizeBindingMap,
} from '../../src/app/InputState';
import { DEFAULT_SETTINGS, SETTINGS_KEY, SettingsStore } from '../../src/app/SettingsStore';
import { TUTORIAL_KEY, TutorialStore } from '../../src/app/TutorialStore';
import { createSafeStorage, memoryStorage } from '../../src/app/storage';
import type { GameplayState, HintCounters } from '../../src/app/Gameplay';
import { MAX_VISIBLE_NOTICES, NoticeQueue } from '../../src/ui/Notifications';
import { MOVE_HINT_SECONDS, TutorialDirector, type TutorialInputs } from '../../src/ui/Tutorial';
import { CREDITED_SOFTWARE } from '../../src/config/credits';

describe('NoticeQueue (§11.3: by priority, max two visible)', () => {
  it('shows at most two, highest priority first; the rest wait and show when a slot frees', () => {
    const q = new NoticeQueue();
    q.push({ kind: 'info', text: 'ARRIVED', life: 3 });
    q.push({ kind: 'guide', text: 'NEAREST HEART', life: 8 });
    q.push({ kind: 'story', text: 'BIOLOGICAL SIGNAL', life: 6 });
    q.push({ kind: 'tier', text: 'AWARE', life: 6 });
    const v = q.update(0.1);
    expect(v).toHaveLength(MAX_VISIBLE_NOTICES);
    expect(v.map((n) => n.kind)).toEqual(['story', 'tier']);
    // The story and tier banner never share a slot with lower kinds; once they expire the queued
    // ones (still inside their wait window) take over.
    q.update(2.5);
    q.update(3.6);
    expect(q.visible().map((n) => n.kind)).toEqual(['guide']);
  });

  it('an objective/extraction notice pre-empts tutorial notes; same key refreshes instead of stacking', () => {
    const q = new NoticeQueue();
    q.push({ kind: 'tutorial', text: 'ORBS FLY TO YOU', life: 4, maxWait: 1 });
    q.push({ kind: 'tutorial', text: 'UPGRADE AVAILABLE', life: 4, maxWait: 1 });
    q.update(0.1);
    q.push({ kind: 'objective', text: 'EXTRACTION IN 30s', key: 'ex' });
    q.push({ kind: 'warn', text: 'LAUNCH CANCELLED' });
    expect(q.update(0.1).map((n) => n.kind)).toEqual(['objective', 'warn']);
    q.push({ kind: 'objective', text: 'EXTRACTION IN 29s', key: 'ex' });
    expect(q.visible().filter((n) => n.kind === 'objective')).toHaveLength(1);
    expect(q.visible()[0]!.text).toBe('EXTRACTION IN 29s');
  });

  it('"Subtitles / system messages" off hides story, tier and arrival lines but never warnings or objectives', () => {
    const q = new NoticeQueue();
    q.systemMessages = false;
    expect(q.push({ kind: 'story', text: 'CLASSIFICATION ERROR' })).toBe(false);
    expect(q.push({ kind: 'tier', text: 'HOSTILE' })).toBe(false);
    expect(q.push({ kind: 'info', text: 'ARRIVED' })).toBe(false);
    expect(q.push({ kind: 'warn', text: 'ROUTE UNSTABLE' })).toBe(true);
    expect(q.push({ kind: 'objective', text: 'BEACON ACTIVE' })).toBe(true);
    expect(q.filtered).toBe(3);
    // Turning it off later also drops queued system lines.
    const r = new NoticeQueue();
    r.push({ kind: 'story', text: 'X' });
    r.systemMessages = false;
    expect(r.update(0.1)).toHaveLength(0);
  });

  it('the Hints toggle hides guidance and tutorial notes only', () => {
    const q = new NoticeQueue();
    q.hints = false;
    expect(q.push({ kind: 'guide', text: 'NEAREST HEART' })).toBe(false);
    expect(q.push({ kind: 'tutorial', text: 'ORBS' })).toBe(false);
    expect(q.push({ kind: 'story', text: 'STORY' })).toBe(true);
  });

  it('a pre-empted arrival note does not resurface long after (stale)', () => {
    const q = new NoticeQueue();
    q.push({ kind: 'info', text: 'ARRIVED · GLASS REEF', life: 3 });
    q.update(0.5);
    q.push({ kind: 'story', text: 'A', life: 6 });
    q.push({ kind: 'tier', text: 'B', life: 6 });
    q.update(6.5);
    expect(q.visible().map((n) => n.text)).not.toContain('ARRIVED · GLASS REEF');
  });

  it('stale guidance is dropped after its wait window instead of appearing late', () => {
    const q = new NoticeQueue();
    q.push({ kind: 'story', text: 'A', life: 10 });
    q.push({ kind: 'story', text: 'B', life: 10 });
    q.push({ kind: 'guide', text: 'G', maxWait: 2 });
    q.update(2.5);
    expect(q.size).toBe(2);
  });
});

function gameplay(over: Partial<GameplayState> = {}): GameplayState {
  return {
    weapon: { id: 'rivetCarbine', displayed: 'rivetCarbine', name: 'Rivet Carbine', ammo: 24, magazine: 24, reloading: false, reloadProgress: null, swapping: false, spreadDeg: 1.2, shotsFired: 0, owned: ['rivetCarbine'], ammoByWeapon: { rivetCarbine: 24 }, damage: 14, fireRate: 8, reloadSeconds: 1.15 },
    accuracy: { eligibleShots: 0, enemyHitShots: 0, ratio: null, byWeapon: {} },
    upgrades: { purchases: 0, spent: 0, rejected: 0, ranks: {} },
    mining: { active: false, targetId: null, beamHit: false, beamDistance: 0, ticks: 0 },
    currency: 0, earned: 0, pickups: { active: 0, pending: 0, credited: 0, positions: [] }, deposits: [], depletions: 0,
    damage: { applied: 0, ignored: 0, kills: 0 },
    aim: { hit: false, distance: 0, targetId: null, targetKind: null, depositTier: null, enemySpecies: null, hp: 0, maxHp: 0, inMiningRange: false, exposed: false },
    enemies: [],
    combat: { alive: 0, spawned: 0, killed: 0, killRewards: 0, healthPacks: 0, projectiles: 0, projectilesFired: 0, windups: 0, maxWindups: 0, spawner: 'dormant', alarm: 0, playerHits: 0, damageTaken: 0 },
    hostility: {} as GameplayState['hostility'],
    ...over,
  };
}

const counters = (c: Partial<HintCounters> = {}): HintCounters => ({ depositsDepleted: 0, shotsFired: 0, manualReloads: 0, beamSeconds: 0, enemyHits: 0, ...c });

function inputs(over: Partial<TutorialInputs> = {}): TutorialInputs {
  return { state: gameplay(), counters: counters(), bindings: DEFAULT_BINDINGS, moved: 0, looked: 0, canAffordUpgrade: false, terminalVisited: false, objectiveActive: false, inControl: true, ...over };
}

describe('TutorialDirector (§11.1 first minute)', () => {
  const fresh = () => {
    const mem = memoryStorage();
    const store = new TutorialStore(createSafeStorage(() => mem));
    const d = new TutorialDirector(store);
    d.reset();
    return { mem, store, d };
  };

  it('move/look hint until both are detected, or 8 s → small reminder; then learned for later contracts', () => {
    const { store, d } = fresh();
    expect(d.update(0.1, inputs()).hint?.text).toBe('WASD — MOVE · MOUSE — LOOK · SPACE — JUMP');
    let out = d.update(MOVE_HINT_SECONDS, inputs({ moved: 3 }));
    expect(out.hint).toBeNull();
    expect(out.reminder).toContain('MOVE');
    out = d.update(0.1, inputs({ moved: 3, looked: 0.5 }));
    expect(out.reminder).toBeNull();
    expect(store.hasSeen('move')).toBe(true);
    const next = new TutorialDirector(store);
    next.reset();
    expect(next.update(0.1, inputs()).hint).toBeNull();
  });

  it('uses the live bindings (remapped keys appear in hints)', () => {
    const { d } = fresh();
    const b = buildBindings(assignBinding(assignBinding(DEFAULT_BINDING_MAP, 'moveForward', 'KeyI').map, 'mine', 'KeyF').map);
    expect(d.update(0.1, inputs({ bindings: b })).hint?.text).toBe('IASD — MOVE · MOUSE — LOOK · SPACE — JUMP');
    const aim = gameplay({ aim: { hit: true, distance: 5, targetId: 'd', targetKind: 'deposit', depositTier: 'standard', enemySpecies: null, hp: 40, maxHp: 40, inMiningRange: true, exposed: false } });
    expect(d.update(0.1, inputs({ bindings: b, state: aim })).hint?.text).toBe('HOLD F — EXTRACT');
  });

  it('contextual beats win over the movement hint; objective prompts override all hints', () => {
    const { d } = fresh();
    const aim = gameplay({ aim: { hit: true, distance: 5, targetId: 'd', targetKind: 'deposit', depositTier: 'standard', enemySpecies: null, hp: 40, maxHp: 40, inMiningRange: true, exposed: false } });
    expect(d.update(0.1, inputs({ state: aim })).hint?.id).toBe('extract');
    expect(d.update(0.1, inputs({ state: aim, objectiveActive: true })).hint).toBeNull();
    expect(d.update(0.1, inputs({ state: aim, inControl: false })).hint).toBeNull();
  });

  it('loot-magnet note once after the first depletion; upgrade note once something is affordable', () => {
    const { d, store } = fresh();
    d.update(0.1, inputs());
    let out = d.update(0.1, inputs({ counters: counters({ depositsDepleted: 1 }) }));
    expect(out.notices.map((n) => n.key)).toContain('tut-magnet');
    out = d.update(0.1, inputs({ counters: counters({ depositsDepleted: 1 }) }));
    expect(out.notices).toHaveLength(0);
    out = d.update(0.1, inputs({ canAffordUpgrade: true }));
    expect(out.notices.map((n) => n.key)).toEqual(['tut-terminal']);
    expect(d.update(0.1, inputs({ canAffordUpgrade: true })).notices).toHaveLength(0);
    d.update(0.1, inputs({ terminalVisited: true }));
    expect(store.hasSeen('terminal')).toBe(true);
  });

  it('R — RELOAD only when needed: learned after two manual reloads, but always on an empty magazine', () => {
    const { d } = fresh();
    const low = gameplay();
    low.weapon.ammo = 5;
    expect(d.update(0.1, inputs({ state: low, moved: 5, looked: 1 })).hint?.text).toBe('R — RELOAD');
    d.update(0.1, inputs({ state: gameplay(), counters: counters({ manualReloads: 2 }), moved: 5, looked: 1 }));
    expect(d.update(0.1, inputs({ state: low, moved: 5, looked: 1 })).hint).toBeNull();
    const empty = gameplay();
    empty.weapon.ammo = 0;
    expect(d.update(0.1, inputs({ state: empty, moved: 5, looked: 1 })).hint?.text).toBe('R — RELOAD');
  });

  it('Hints off: nothing shown, but beats are still learned; Reset tutorial replays them', () => {
    const { d, store, mem } = fresh();
    d.enabled = false;
    const out = d.update(0.1, inputs({ moved: 3, looked: 1, counters: counters({ depositsDepleted: 2 }) }));
    expect(out.hint).toBeNull();
    expect(out.notices).toHaveLength(0);
    expect(store.hasSeen('move')).toBe(true);
    expect(store.hasSeen('extract')).toBe(true);
    expect(JSON.parse(mem.data.get(TUTORIAL_KEY)!).seenHints).toContain('extract');
    store.reset();
    const again = new TutorialDirector(store);
    again.reset();
    expect(again.update(0.1, inputs()).hint?.id).toBe('move');
  });
});

describe('remappable bindings (§4.1, §11.5)', () => {
  it('codes are validated; reserved keys (Esc, Tab, Enter, 1–3, wheel) are never bindable', () => {
    for (const c of ['KeyF', 'Space', 'ShiftLeft', 'Mouse0', 'Mouse4', 'ArrowUp', 'Numpad5', 'Semicolon', 'Digit7']) expect(isBindableCode(c), c).toBe(true);
    for (const c of ['Escape', 'Tab', 'Enter', 'Digit1', 'Digit3', 'WheelUp', 'F3', 'F11', 'MetaLeft', '', 'KeyWW', 42, null]) expect(isBindableCode(c), String(c)).toBe(false);
    expect(assignBinding(DEFAULT_BINDING_MAP, 'jump', 'Escape').rejected).toBe('reserved');
  });

  it('taking a key from another action swaps them — nothing is ever left unbound or doubled', () => {
    const r = assignBinding(DEFAULT_BINDING_MAP, 'jump', 'KeyE');
    expect(r.swapped).toBe('interact');
    expect(r.map.jump).toBe('KeyE');
    expect(r.map.interact).toBe('Space');
    expect(bindingConflicts(r.map)).toEqual([]);
    // Left/right modifiers count as one key.
    const s = assignBinding(DEFAULT_BINDING_MAP, 'dash', 'ShiftRight');
    expect(s.swapped).toBe('sprint');
    expect(s.map.sprint).toBe('KeyQ');
  });

  it('runtime bindings: remapped actions replace the defaults; Shift keeps both sides; others untouched', () => {
    const b = buildBindings(assignBinding(DEFAULT_BINDING_MAP, 'reload', 'KeyT').map);
    expect(b.reload).toEqual(['KeyT']);
    expect(b.sprint).toEqual(['ShiftLeft', 'ShiftRight']);
    expect(b.map).toEqual(['Tab']);
    expect(b.weapon1).toEqual(['Digit1']);
    const input = new InputState(DEFAULT_BINDINGS);
    input.setBindings(b);
    input.setCaptured(true);
    input.keyDown('KeyT');
    expect(input.consumeTick().pressed.has('reload')).toBe(true);
    input.keyDown('KeyR');
    expect(input.consumeTick().pressed.has('reload')).toBe(false);
  });

  it('stored maps are sanitised: bad codes fall back per action; duplicates reset the whole map', () => {
    expect(sanitizeBindingMap({ jump: 'KeyJ', fire: 'Escape', dash: 7 })).toMatchObject({ jump: 'KeyJ', fire: 'Mouse0', dash: 'KeyQ' });
    expect(sanitizeBindingMap({ jump: 'KeyW' })).toEqual(DEFAULT_BINDING_MAP);
    expect(sanitizeBindingMap('nope')).toEqual(DEFAULT_BINDING_MAP);
  });

  it('labels cover every bindable family', () => {
    expect(codeLabel('Mouse3')).toBe('Mouse 4');
    expect(codeLabel('ControlLeft')).toBe('Ctrl');
    expect(codeLabel('Numpad5')).toBe('Num 5');
    expect(codeLabel('ArrowUp')).toBe('Up');
    expect(codeLabel('Semicolon')).toBe(';');
  });
});

describe('SettingsStore — bindings and mute persist and validate (§14.7)', () => {
  it('round-trips remapped keys and mute through sporefall.settings.v1; reset keys / defaults', () => {
    const mem = memoryStorage();
    const a = new SettingsStore(createSafeStorage(() => mem));
    const changed = a.update({ bindings: assignBinding(a.values.bindings, 'jump', 'KeyF').map, muted: true });
    expect(changed.sort()).toEqual(['bindings', 'muted']);
    // An equal map is not a change (no spurious re-apply).
    expect(a.update({ bindings: { ...a.values.bindings } })).toEqual([]);
    const b = new SettingsStore(createSafeStorage(() => mem));
    expect(b.values.bindings.jump).toBe('KeyF');
    expect(b.values.muted).toBe(true);
    expect(JSON.parse(mem.data.get(SETTINGS_KEY)!).values.bindings.jump).toBe('KeyF');
    b.resetBindings();
    expect(b.values.bindings).toEqual(DEFAULT_BINDING_MAP);
    expect(b.values.muted).toBe(true);
    b.update({ lastDifficulty: 'hard', fov: 80 });
    b.resetDefaults();
    expect(b.values).toEqual({ ...DEFAULT_SETTINGS, lastDifficulty: 'hard' });
  });

  it('a corrupted binding block in storage falls back to defaults without touching other settings', () => {
    const mem = memoryStorage({ [SETTINGS_KEY]: JSON.stringify({ version: 1, values: { fov: 72, bindings: { jump: 'KeyW', fire: '<script>' } } }) });
    const s = new SettingsStore(createSafeStorage(() => mem));
    expect(s.values.fov).toBe(72);
    expect(s.values.bindings).toEqual(DEFAULT_BINDING_MAP);
  });
});

describe('credits stay in sync with THIRD_PARTY_NOTICES and package.json (§14.7)', () => {
  it('every credited runtime package is listed with its pinned version and licence', () => {
    const notices = readFileSync('public/THIRD_PARTY_NOTICES.txt', 'utf8');
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string> };
    for (const c of CREDITED_SOFTWARE) {
      expect(notices).toContain(`${c.name} ${c.version}`);
      if (c.runtime) expect(pkg.dependencies[c.pkg]).toBe(c.version);
    }
    // Every runtime dependency is credited.
    for (const dep of Object.keys(pkg.dependencies)) expect(CREDITED_SOFTWARE.map((c) => c.pkg)).toContain(dep);
    expect(notices).toMatch(/procedurally/i);
  });

  it('the repository notices file and the shipped one agree with the installed licence', () => {
    const shipped = readFileSync('public/THIRD_PARTY_NOTICES.txt', 'utf8');
    const repo = readFileSync('THIRD_PARTY_NOTICES.md', 'utf8');
    const licence = readFileSync('node_modules/playcanvas/LICENSE', 'utf8');
    const copyright = licence.split('\n').find((l) => l.startsWith('Copyright'))!;
    expect(copyright).toBeTruthy();
    for (const text of [shipped, repo]) {
      expect(text).toContain(copyright);
      expect(text).toContain('Permission is hereby granted, free of charge');
      for (const c of CREDITED_SOFTWARE.filter((x) => x.runtime)) expect(text).toContain(c.version);
    }
  });
});
