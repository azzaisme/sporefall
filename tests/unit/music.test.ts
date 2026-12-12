/**
 * Music (spec §13): the procedural score is measured (levels, loop seams, layer balance, headroom,
 * distinct stems, stings, ornaments) and the MusicDirector's state machine is exercised
 * (alarm / encounter / tier / extraction / countdown → layers, 1–2 s cross-fades, hysteresis, no
 * restarts).
 */
import { describe, expect, it } from 'vitest';
import { dB, levels, loopSeam, spectral } from '../../src/audio/AudioAnalysis';
import { BAR, LOOP_BARS, LOOP_SECONDS, MUSIC_SR, ORNAMENTS, PROGRESSION, renderOrnament, renderSting, STEM_IDS, STEM_RMS_DB } from '../../src/audio/Music';
import {
  classify, CROSSFADE_SECONDS, FALL_HOLD_SECONDS, LAYER_IDS, MusicDirector, STATE_TARGETS, targetsFor, type MusicInputs, type MusicState,
} from '../../src/audio/MusicDirector';
import { rmsStereo } from '../../src/audio/MusicDsp';
import { allStems, stateMix } from './audioHarness';

const base: MusicInputs = { phase: 'playing', band: 0, tier: 0, encounter: 'none', extraction: 'dormant', countdown: 0, flying: false, engaged: 0, dead: false };
const inp = (p: Partial<MusicInputs>): MusicInputs => ({ ...base, ...p });

/** Run the director for `seconds` at 60 Hz. */
function run(d: MusicDirector, i: MusicInputs, seconds: number): void {
  for (let t = 0; t < seconds; t += 1 / 60) d.update(1 / 60, i);
}

describe('score stems (offline render)', () => {
  const stems = allStems();

  it('every stem is a stereo 8-bar loop at the score tempo, finite, unclipped, on its loudness target', () => {
    expect(LOOP_SECONDS).toBeCloseTo(BAR * LOOP_BARS, 9);
    expect(PROGRESSION.length).toBe(LOOP_BARS);
    for (const id of STEM_IDS) {
      const s = stems[id];
      expect(s.l.length, id).toBe(Math.round(LOOP_SECONDS * MUSIC_SR));
      expect(s.r.length, id).toBe(s.l.length);
      for (const ch of [s.l, s.r]) {
        const l = levels(ch, MUSIC_SR);
        expect(l.nonFinite, id).toBe(0);
        expect(l.peak, id).toBeLessThan(0.9);
        expect(Math.abs(l.dc), id).toBeLessThan(1e-4);
      }
      expect(Math.abs(dB(rmsStereo(s)) - STEM_RMS_DB[id]), id).toBeLessThan(0.6);
      // Real stereo image (not dual mono).
      let diff = 0;
      for (let i = 0; i < s.l.length; i += 7) diff += Math.abs(s.l[i]! - s.r[i]!);
      expect(diff, id).toBeGreaterThan(1);
    }
  }, 60_000);

  it('stems loop without a click, and the loop point is no bigger a change than an ordinary bar line', () => {
    const w = Math.round(0.1 * MUSIC_SR);
    const bar = Math.round(BAR * MUSIC_SR);
    for (const id of STEM_IDS) {
      for (const ch of [stems[id].l, stems[id].r]) {
        const seam = loopSeam(ch, MUSIC_SR);
        expect(seam.stepRatio, id).toBeLessThanOrEqual(1);
        // Level change across each internal bar line, for comparison.
        let worst = 0;
        for (let b = 1; b < LOOP_BARS; b++) {
          const before = levels(ch.subarray(b * bar - w, b * bar), MUSIC_SR).rmsDb;
          const after = levels(ch.subarray(b * bar, b * bar + w), MUSIC_SR).rmsDb;
          worst = Math.max(worst, Math.abs(after - before));
        }
        // The motif is a melody whose phrase ends in a decayed held note and restarts with an attack
        // — a musical rest, not a seam; for the beds/percussion the seam must look like a bar line.
        if (id !== 'motif') expect(seam.levelJumpDb, id).toBeLessThanOrEqual(worst + 3);
        else expect(levels(ch.subarray(ch.length - w), MUSIC_SR).rmsDb, id).toBeGreaterThan(-45); // reverb/echo tail carries across
      }
    }
  });

  it('stems are distinct layers (spectral balance), from pad bed to percussion', () => {
    const sp = Object.fromEntries(STEM_IDS.map((id) => [id, spectral(stems[id].l, MUSIC_SR)]));
    // Exploration bed is warm and low; the motif is a bell line (mid/high); battle carries the low pulse.
    expect(sp.explore!.centroid).toBeLessThan(sp.motif!.centroid);
    expect(sp.battle!.low).toBeGreaterThan(0.5);
    expect(sp.motif!.low).toBeLessThan(0.2);
    // Pairwise: centroid (octaves) + low/high band balance differ clearly between every two layers.
    for (let i = 0; i < STEM_IDS.length; i++)
      for (let j = i + 1; j < STEM_IDS.length; j++) {
        const a = sp[STEM_IDS[i]!]!;
        const b = sp[STEM_IDS[j]!]!;
        const dist = Math.abs(Math.log2(a.centroid / b.centroid)) + Math.abs(a.low - b.low) + Math.abs(a.high - b.high);
        expect(dist, `${STEM_IDS[i]} vs ${STEM_IDS[j]}`).toBeGreaterThan(0.2);
      }
  });

  it('every music state mix stays below clipping at full sliders, and gets louder with intensity', () => {
    const rms: Partial<Record<MusicState, number>> = {};
    for (const st of Object.keys(STATE_TARGETS) as MusicState[]) {
      for (const tier of [0, 3]) {
        const m = stateMix(st, tier);
        const pk = Math.max(levels(m.l, MUSIC_SR).peak, levels(m.r, MUSIC_SR).peak);
        expect(pk, `${st} t${tier}`).toBeLessThan(0.95);
        if (tier === 0) rms[st] = dB(rmsStereo(m));
      }
    }
    expect(rms.alert!).toBeGreaterThan(rms.explore!);
    expect(rms.agitated!).toBeGreaterThan(rms.alert!);
    expect(rms.hostile!).toBeGreaterThan(rms.agitated!);
    expect(rms.holdout!).toBeGreaterThan(rms.explore! + 3);
    // Calm states sit well below the action (the bed must not be tiring over 15 minutes).
    expect(rms.explore!).toBeLessThan(-19);
  }, 60_000);

  it('ornaments and stings are clean, bounded one-shots', () => {
    expect(ORNAMENTS.length).toBe(8);
    for (let i = 0; i < ORNAMENTS.length; i++) {
      const o = renderOrnament(i);
      const l = levels(o, MUSIC_SR);
      expect(l.nonFinite).toBe(0);
      expect(l.peak).toBeLessThan(0.7);
      expect(Math.abs(o[o.length - 1]!)).toBeLessThan(0.01);
    }
    for (const id of ['success', 'failure'] as const) {
      const s = renderSting(id);
      const l = levels(s.l, MUSIC_SR);
      expect(l.nonFinite, id).toBe(0);
      expect(l.peak, id).toBeLessThan(0.9);
      expect(l.seconds, id).toBeGreaterThan(4);
      expect(Math.abs(s.l[s.l.length - 1]!), id).toBeLessThan(0.01);
    }
    // Success is brighter / more major-sounding than failure's dark power-down: compare centroids.
    expect(spectral(renderSting('success').l, MUSIC_SR).centroid).toBeGreaterThan(spectral(renderSting('failure').l, MUSIC_SR).centroid);
  }, 60_000);
});

describe('MusicDirector (adaptive layers)', () => {
  it('classifies phases, alarm bands, encounters, extraction and countdown', () => {
    expect(classify(inp({ phase: 'none' }))).toBe('silent');
    expect(classify(inp({ phase: 'title' }))).toBe('title');
    expect(classify(inp({}))).toBe('explore');
    expect(classify(inp({ band: 1 }))).toBe('alert');
    expect(classify(inp({ band: 2 }))).toBe('agitated');
    expect(classify(inp({ band: 3 }))).toBe('hostile');
    expect(classify(inp({ engaged: 1 }))).toBe('alert');
    expect(classify(inp({ engaged: 4 }))).toBe('agitated');
    expect(classify(inp({ flying: true }))).toBe('transit');
    expect(classify(inp({ encounter: 'telegraph' }))).toBe('heart');
    expect(classify(inp({ encounter: 'fighting', band: 3 }))).toBe('heart');
    expect(classify(inp({ encounter: 'channel' }))).toBe('channel');
    expect(classify(inp({ phase: 'extraction', extraction: 'holdout', countdown: 30 }))).toBe('holdout');
    expect(classify(inp({ phase: 'extraction', extraction: 'holdout', countdown: 12 }))).toBe('countdown');
    expect(classify(inp({ phase: 'extraction', extraction: 'open' }))).toBe('shuttle');
    expect(classify(inp({ phase: 'escape' }))).toBe('escape');
    expect(classify(inp({ phase: 'victory' }))).toBe('results');
    expect(classify(inp({ phase: 'defeat' }))).toBe('results');
    expect(classify(inp({ dead: true, band: 3 }))).toBe('death');
  });

  it('global tier colours calm states: a tension undercurrent, and the extraction build at critical', () => {
    expect(targetsFor('explore', 0).tension).toBe(0);
    expect(targetsFor('explore', 1).tension).toBeGreaterThan(0);
    expect(targetsFor('explore', 3).critical).toBeGreaterThan(0);
    expect(targetsFor('heart', 3)).toEqual(STATE_TARGETS.heart);
  });

  it('cross-fades over the 1–2 s window, never jumps', () => {
    expect(CROSSFADE_SECONDS).toBeGreaterThanOrEqual(1);
    expect(CROSSFADE_SECONDS).toBeLessThanOrEqual(2);
    const d = new MusicDirector();
    run(d, inp({}), 3);
    expect(d.state).toBe('explore');
    expect(d.gains.explore).toBe(1);
    const steps: number[] = [];
    let prev = { ...d.gains };
    const hostile = inp({ band: 3 });
    let t = 0;
    while (d.gains.battle < STATE_TARGETS.hostile.battle - 1e-9) {
      d.update(1 / 60, hostile);
      t += 1 / 60;
      for (const id of LAYER_IDS) steps.push(Math.abs(d.gains[id] - prev[id]));
      prev = { ...d.gains };
      expect(t).toBeLessThan(2.5);
    }
    expect(d.state).toBe('hostile');
    // Per-frame change bounded by the slew rate (full swing ≥ CROSSFADE_SECONDS).
    expect(Math.max(...steps)).toBeLessThanOrEqual(1 / 60 / CROSSFADE_SECONDS + 1e-9);
    expect(t).toBeGreaterThan(0.5);
  });

  it('intensity rises at once but falls only after the lower band holds (no flapping on a band edge)', () => {
    const d = new MusicDirector();
    run(d, inp({ band: 2 }), 3);
    expect(d.state).toBe('agitated');
    const before = d.transitions;
    // Alarm oscillating across the 50 boundary every 2 s for 20 s: stays agitated.
    for (let k = 0; k < 10; k++) run(d, inp({ band: k % 2 ? 2 : 1 }), 2);
    expect(d.state).toBe('agitated');
    expect(d.transitions).toBe(before);
    run(d, inp({ band: 1 }), FALL_HOLD_SECONDS + 0.5);
    expect(d.state).toBe('alert');
    run(d, inp({ band: 3 }), 0.1);
    expect(d.state).toBe('hostile');
  });

  it('follows a whole contract: title → explore → heart → channel → holdout → countdown → shuttle → escape → results → afterglow', () => {
    const d = new MusicDirector();
    const seq: [MusicInputs, MusicState][] = [
      [inp({ phase: 'title' }), 'title'],
      [inp({ phase: 'briefing' }), 'briefing'],
      [inp({}), 'explore'],
      [inp({ encounter: 'telegraph', band: 2 }), 'heart'],
      [inp({ encounter: 'channel', band: 2 }), 'channel'],
      [inp({ band: 1, tier: 1 }), 'alert'],
      [inp({ phase: 'extraction', extraction: 'holdout', countdown: 40, tier: 3 }), 'holdout'],
      [inp({ phase: 'extraction', extraction: 'holdout', countdown: 9, tier: 3 }), 'countdown'],
      [inp({ phase: 'extraction', extraction: 'open', tier: 3 }), 'shuttle'],
      [inp({ phase: 'escape', tier: 3 }), 'escape'],
      [inp({ phase: 'victory', tier: 3 }), 'results'],
    ];
    for (const [i, st] of seq) {
      run(d, i, 2);
      expect(d.state, st).toBe(st);
      // After 2 s every layer has reached its target (cross-fade ≤ 2 s).
      for (const id of LAYER_IDS) expect(d.gains[id], `${st}.${id}`).toBeCloseTo(d.targets[id], 6);
    }
    run(d, inp({ phase: 'victory' }), 6);
    expect(d.state).toBe('afterglow');
    expect(d.gains.explore).toBeGreaterThan(0);
  });

  it('death and the end-of-run sting cut the score quickly (fast fade), escape swells the motif', () => {
    const d = new MusicDirector();
    run(d, inp({ band: 3 }), 3);
    run(d, inp({ band: 3, dead: true }), 1);
    for (const id of LAYER_IDS) expect(d.gains[id]).toBe(0);
    run(d, inp({ phase: 'escape' }), 1.5);
    expect(d.gains.motif).toBeGreaterThan(0.8);
  });
});
