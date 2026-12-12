/**
 * Mixer lifecycle, voice cap and spatial panning (spec §13, §14.3–14.4) against a fake Web Audio
 * graph: the context is created once after a gesture and never recreated; restarts leave no ghost
 * loops; music stems keep running (never restarted); pause stops gameplay sound and attenuates
 * music while UI cues still play; hidden suspends; the voice cap keeps attacks/UI over ambience;
 * panning is computed in the camera's radial frame (correct on every side of a curved world).
 */
import { describe, expect, it } from 'vitest';
import { AudioManager, MAX_VOICES, MENU_MUSIC_LEVEL, softClipCurve } from '../../src/audio/AudioManager';
import { GameAudio, LAND_HEAVY, STEP_DISTANCE, type PlayerAudioInfo } from '../../src/audio/GameAudio';
import { STEM_IDS } from '../../src/audio/Music';
import type { MusicInputs } from '../../src/audio/MusicDirector';
import { distanceGain, pannerGains, REACH } from '../../src/audio/Spatial';
import { FakeAudioContext, InstantRenderer, type FakeSource } from './fakeWebAudio';

const title: MusicInputs = { phase: 'title', band: 0, tier: 0, encounter: 'none', extraction: 'dormant', countdown: 0, flying: false, engaged: 0, dead: false };

function mixer() {
  const renderer = new InstantRenderer();
  const contexts: FakeAudioContext[] = [];
  const am = new AudioManager(
    () => renderer,
    () => {
      const c = new FakeAudioContext();
      contexts.push(c);
      return c as unknown as AudioContext;
    },
  );
  return { am, renderer, contexts, ctx: () => contexts[0]! };
}

const stemSources = (ctx: FakeAudioContext): FakeSource[] => ctx.sources.filter((s) => s.loop && s.buffer && s.buffer.numberOfChannels === 2);

describe('AudioManager lifecycle', () => {
  it('no context before a gesture; one context ever, even across restarts', () => {
    const { am, renderer, contexts } = mixer();
    expect(am.state).toBe('none');
    expect(am.play('uiClick', { ui: true })).toBe(0);
    am.setAmbience({ bed: 'bedCalm', bedLevel: 1, drone: 1, sun: 1 });
    expect(contexts.length).toBe(0);
    am.unlock();
    am.unlock();
    expect(contexts.length).toBe(1);
    expect(am.contextsCreated).toBe(1);
    expect(renderer.starts).toBe(1);
    expect(am.state).toBe('running');
    // Five "restarts" (session dispose → stopAll) never touch the context.
    for (let i = 0; i < 5; i++) {
      am.stopAll();
      am.unlock();
    }
    expect(contexts.length).toBe(1);
    expect(am.renderProgress).toBe(1);
  });

  it('music stems start once, sample-locked, and survive session restarts; no ghost SFX loops or beds', () => {
    const { am, ctx } = mixer();
    am.unlock();
    const c = ctx();
    const stems = stemSources(c);
    expect(stems.length).toBe(STEM_IDS.length);
    // Every stem started on the shared timeline (offsets agree with their start times).
    const [w0] = stems[0]!.startArgs;
    for (const s of stems) expect(s.startArgs[0]).toBeCloseTo(w0!, 6);
    am.updateMusic(0.5, title);
    expect(am.musicState).toBe('title');
    // Gameplay: loops + ambience.
    am.startLoop('mining', 'miningLoop');
    am.startLoop('flight-rush', 'flightRush');
    am.setAmbience({ bed: 'bedOrganic', bedLevel: 1, drone: 0.5, sun: 0.3 });
    expect(am.activeLoops).toBe(2);
    expect(am.activeBeds).toBe(3);
    const before = c.liveLoops().length;
    expect(before).toBe(STEM_IDS.length + 5);
    // Restart / death: everything gameplay stops at once; music stems keep looping.
    am.stopAll();
    expect(am.activeLoops).toBe(0);
    expect(am.activeBeds).toBe(0);
    expect(am.activeVoices).toBe(0);
    expect(c.liveLoops().length).toBe(STEM_IDS.length);
    expect(stemSources(c).length).toBe(STEM_IDS.length); // never re-created
    for (let i = 0; i < 10; i++) am.updateMusic(0.1, { ...title, phase: 'playing' });
    expect(stemSources(c).length).toBe(STEM_IDS.length);
  });

  it('pause stops gameplay sound and attenuates music; UI cues still play; resume restores', () => {
    const { am, ctx } = mixer();
    am.unlock();
    am.startLoop('mining', 'miningLoop');
    am.setAmbience({ bed: 'bedCalm', bedLevel: 1, drone: 1, sun: 1 });
    am.setPaused(true);
    expect(am.isPaused).toBe(true);
    expect(am.activeLoops).toBe(0);
    expect(am.activeBeds).toBe(0);
    expect(am.musicMenuLevel).toBe(MENU_MUSIC_LEVEL);
    expect(ctx().state).toBe('running');
    expect(am.play('carbineShot')).toBe(0);
    am.startLoop('mining', 'miningLoop');
    expect(am.activeLoops).toBe(0);
    am.setAmbience({ bed: 'bedCalm', bedLevel: 1, drone: 1, sun: 1 });
    expect(am.activeBeds).toBe(0);
    expect(am.play('uiClick', { ui: true })).toBeGreaterThan(0);
    am.setPaused(false);
    expect(am.musicMenuLevel).toBe(1);
    expect(am.play('carbineShot')).toBeGreaterThan(0);
  });

  it('hidden tab suspends the context (nothing plays) and resumes it', () => {
    const { am, ctx } = mixer();
    am.unlock();
    am.startLoop('mining', 'miningLoop');
    am.setHidden(true);
    expect(ctx().state).toBe('suspended');
    expect(ctx().suspends).toBe(1);
    expect(am.activeLoops).toBe(0);
    expect(am.play('uiClick', { ui: true })).toBe(0);
    am.setHidden(false);
    expect(ctx().state).toBe('running');
    expect(am.play('uiClick', { ui: true })).toBeGreaterThan(0);
  });

  it('voice cap: ≤ 28 SFX voices; attacks/UI steal from impacts; ambience is dropped first', () => {
    const { am } = mixer();
    am.unlock();
    for (let i = 0; i < 40; i++) am.play('impactRock');
    expect(am.activeVoices).toBe(MAX_VOICES);
    expect(MAX_VOICES).toBeGreaterThanOrEqual(24);
    expect(MAX_VOICES).toBeLessThanOrEqual(32);
    // A telegraph (priority 3) always gets a voice by stealing an impact (priority 1).
    expect(am.play('skitterTelegraph')).toBeGreaterThan(0);
    expect(am.activeVoices).toBe(MAX_VOICES);
    for (let i = 0; i < MAX_VOICES; i++) am.play('hitTick');
    const dropped = am.dropped;
    // Ambience chirps (priority 0) cannot steal attacks / UI / rewards.
    expect(am.play('alienChirp', { position: { x: 5, y: 0, z: 0 } })).toBe(0);
    expect(am.dropped).toBe(dropped + 1);
    // Beds live outside the cap and still play.
    am.setAmbience({ bed: 'bedGlass', bedLevel: 1, drone: 1, sun: 0 });
    expect(am.activeBeds).toBe(2);
  });

  it('settings sliders drive the master / music / SFX buses live (perceptual curve, 0 = silent)', () => {
    const { am } = mixer();
    am.setVolumes(80, 70, 85);
    expect(am.busGains).toBeNull();
    am.unlock();
    const g0 = am.busGains!;
    expect(g0.master).toBeCloseTo(Math.pow(0.8, 1.6), 6);
    am.setVolumes(100, 0, 50);
    const g1 = am.busGains!;
    expect(g1.master).toBe(1);
    expect(g1.music).toBe(0);
    expect(g1.sfx).toBeCloseTo(Math.pow(0.5, 1.6), 6);
    am.setVolumes(0, 100, 100);
    expect(am.busGains!.master).toBe(0);
  });

  it('dispose closes the context and silences everything', () => {
    const { am, ctx } = mixer();
    am.unlock();
    am.startLoop('mining', 'miningLoop');
    am.dispose();
    expect(ctx().state).toBe('closed');
    expect(ctx().liveLoops().length).toBe(0);
  });

  it('master safety curve is transparent below ±0.9 and never exceeds ±1', () => {
    const c = softClipCurve(2049);
    for (let i = 0; i < c.length; i++) {
      const x = (i / (c.length - 1)) * 2 - 1;
      if (Math.abs(x) <= 0.9) expect(c[i]).toBeCloseTo(x, 6);
      expect(Math.abs(c[i]!)).toBeLessThan(1);
    }
  });
});

describe('GameAudio movement and ambience cues', () => {
  const walker = (p: Partial<PlayerAudioInfo> = {}): PlayerAudioInfo => ({
    grounded: true, tangentSpeed: 4, groundLayer: 1, sprinting: false, jumps: 0, dashes: 0, landings: 0, lastLandingSpeed: 0, mode: 'surface', biome: 'C',
    eye: { x: 0, y: 31, z: 0 }, up: { x: 0, y: 1, z: 0 }, forward: { x: 0, y: 0, z: -1 }, ...p,
  });

  it('footsteps follow distance walked and the biome surface; jumps, dashes and landings have cues', () => {
    const { am } = mixer();
    am.unlock();
    const ga = new GameAudio(am);
    for (let t = 0; t < 4; t += 1 / 60) ga.movement(1 / 60, walker());
    // 16 m walked → one step per STEP_DISTANCE (the very first frame only seeds the counters).
    expect(ga.steps).toBeGreaterThanOrEqual(Math.floor((4 * 4) / STEP_DISTANCE) - 1);
    expect(ga.steps).toBeLessThanOrEqual(Math.floor((4 * 4) / STEP_DISTANCE));
    expect(ga.lastSurface).toBe('footCinder');
    ga.movement(1 / 60, walker({ biome: 'A', tangentSpeed: 10 }));
    for (let t = 0; t < 0.5; t += 1 / 60) ga.movement(1 / 60, walker({ biome: 'A' }));
    expect(ga.lastSurface).toBe('footFungal');
    const played = am.played;
    ga.movement(1 / 60, walker({ jumps: 1, grounded: false }));
    ga.movement(1 / 60, walker({ jumps: 1, dashes: 1, grounded: false }));
    ga.movement(1 / 60, walker({ jumps: 1, dashes: 1, landings: 1, lastLandingSpeed: LAND_HEAVY + 2, tangentSpeed: 0 }));
    expect(am.played - played).toBe(3);
    // Standing still: no steps.
    const s = ga.steps;
    for (let t = 0; t < 2; t += 1 / 60) ga.movement(1 / 60, walker({ jumps: 1, dashes: 1, landings: 1, tangentSpeed: 0 }));
    expect(ga.steps).toBe(s);
  });

  it('a dodged spore whooshes past once at its closest approach; one that hits does not', () => {
    const { am } = mixer();
    am.unlock();
    const ga = new GameAudio(am);
    const listener = { x: 0, y: 31.6, z: 0 };
    const fly = (serial: number, xs: number[], hit: boolean) => {
      for (let i = 0; i < xs.length; i++) {
        const active = !(hit && i === xs.length - 1);
        ga.update(1 / 60, [], null, { enemies: [], listener, healthFraction: 1, dead: false, projectiles: [{ active, serial, pos: { x: xs[i]!, y: 31.6 + 1.5, z: -2 } }] });
      }
    };
    fly(1, [12, 8, 5, 3, 1, 0, -1, -3, -6], false);
    expect(ga.passBys).toBe(1);
    fly(2, [12, 8, 5, 3, 1, 0.2, 0.1], true);
    expect(ga.passBys).toBe(1);
    fly(3, [20, 15, 12, 10, 12, 15], false); // never within 4.5 m
    expect(ga.passBys).toBe(1);
  });

  it('ambience: biome bed + drone + sun on the surface, space only in flight, chirps now and then; stop() clears', () => {
    const { am } = mixer();
    am.unlock();
    const ga = new GameAudio(am);
    expect(GameAudio.ambienceFor('G', false, 0).bed).toBe('bedGlass');
    expect(GameAudio.ambienceFor('A', false, 0).bed).toBe('bedOrganic');
    expect(GameAudio.ambienceFor('X', false, 0).bed).toBe('bedOutpost');
    expect(GameAudio.ambienceFor('S', true, 0).bed).toBeNull();
    for (let t = 0; t < 40; t += 1 / 30) ga.ambience(1 / 30, 'S', false, 0, walker({ biome: 'S' }), false);
    expect(am.ambienceIds.sort()).toEqual(['ambDrone', 'ambSun', 'bedCalm']);
    expect(ga.chirps).toBeGreaterThanOrEqual(2);
    expect(ga.chirps).toBeLessThanOrEqual(6);
    ga.ambience(1 / 30, 'S', true, 0, null, false);
    expect(am.ambienceIds.sort()).toEqual(['ambDrone', 'ambSun']);
    ga.stop();
    expect(am.activeBeds).toBe(0);
  });
});

describe('spatial panning in the radial (camera) frame', () => {
  type V = { x: number; y: number; z: number };
  const norm = (a: V): V => {
    const l = Math.hypot(a.x, a.y, a.z);
    return { x: a.x / l, y: a.y / l, z: a.z / l };
  };
  const cross = (a: V, b: V): V => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
  const add = (a: V, b: V, k: number): V => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });

  /** Player standing at direction `dir` on a 30 m planet, looking along a tangent. */
  function frameAt(dir: V, heading: number) {
    const up = norm(dir);
    const ref = Math.abs(up.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    const t1 = norm(cross(ref, up));
    const t2 = cross(up, t1);
    const forward = norm(add(add({ x: 0, y: 0, z: 0 }, t1, Math.cos(heading)), t2, Math.sin(heading)));
    const right = cross(forward, up); // the camera's +X (PlayCanvas: forward −Z, up +Y)
    const eye = add({ x: 0, y: 0, z: 0 }, up, 31.7);
    return { eye, forward, up, right };
  }

  it('a source on the player’s right pans right everywhere on the sphere, incl. the "south pole"', () => {
    const dirs: V[] = [{ x: 0, y: 1, z: 0 }, { x: 0, y: -1, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, { x: 0.3, y: -0.8, z: 0.5 }, { x: -0.7, y: 0.1, z: -0.7 }];
    for (const d of dirs) {
      for (const h of [0, 1.3, 2.9, 4.4]) {
        const f = frameAt(d, h);
        const r = pannerGains(f.eye, f.forward, f.up, add(f.eye, f.right, 6));
        const l = pannerGains(f.eye, f.forward, f.up, add(f.eye, f.right, -6));
        const front = pannerGains(f.eye, f.forward, f.up, add(f.eye, f.forward, 6));
        const behind = pannerGains(f.eye, f.forward, f.up, add(f.eye, f.forward, -6));
        expect(r.azimuth).toBeCloseTo(90, 4);
        expect(r.r).toBeGreaterThan(0.99);
        expect(l.l).toBeGreaterThan(0.99);
        expect(front.azimuth).toBeCloseTo(0, 4);
        expect(front.l).toBeCloseTo(front.r, 6);
        expect(Math.abs(behind.azimuth)).toBeCloseTo(180, 4);
        // A creature up a slope to the right still pans right (up-component is projected out).
        const slope = pannerGains(f.eye, f.forward, f.up, add(add(f.eye, f.right, 5), f.up, 3));
        expect(slope.r).toBeGreaterThan(slope.l);
      }
    }
  });

  it('a global-Y listener would pan the wrong way on the far side (the bug this frame prevents)', () => {
    const f = frameAt({ x: 0, y: -1, z: 0 }, 0.7);
    const src = add(f.eye, f.right, 6);
    const wrong = pannerGains(f.eye, f.forward, { x: 0, y: 1, z: 0 }, src);
    const right = pannerGains(f.eye, f.forward, f.up, src);
    expect(right.r).toBeGreaterThan(right.l);
    expect(wrong.l).toBeGreaterThan(wrong.r);
  });

  it('distance: inverse model per reach, monotonic, telegraph reach carries further than impacts', () => {
    for (const reach of ['near', 'far', 'ambient'] as const) {
      expect(distanceGain(reach, 0.5)).toBe(1);
      let prev = 1;
      for (let d = 1; d < 60; d += 1) {
        const g = distanceGain(reach, d);
        expect(g).toBeLessThanOrEqual(prev);
        prev = g;
      }
      expect(REACH[reach].maxDistance).toBeGreaterThan(60);
    }
    expect(distanceGain('far', 15)).toBeGreaterThan(distanceGain('near', 15) * 1.5);
    expect(distanceGain('near', 20)).toBeLessThan(0.2);
  });
});
