/**
 * SFX analysis harness (spec §13, chunk 12): every procedural cue is measured objectively because
 * nobody has listened yet — levels (no clipping, NaN, DC), durations, seamless loops, variations,
 * distinctness between species / surfaces / weapons, and masking margins over the music in the
 * states where each cue matters (telegraphs and hit feedback must read above combat music).
 */
import { describe, expect, it } from 'vitest';
import { features, featureDistance, levels, loopSeam, maskingMargin, envelopeShape } from '../../src/audio/AudioAnalysis';
import { MUSIC_SR } from '../../src/audio/Music';
import { SOUND_DEFS, SOUND_IDS, soundRate, type SoundId } from '../../src/audio/SoundBank';
import { renderSoundData } from '../../src/audio/SoundRecipes';
import { miningLoop } from '../../src/audio/Synth';
import { VoiceAllocator } from '../../src/audio/VoiceAllocator';
import { BUS, heardGain, stateMix } from './audioHarness';

const SR = 48000;

/** Zero-crossing rate per second (crude spectral-content proxy). */
function zcr(a: Float32Array): number {
  let n = 0;
  for (let i = 1; i < a.length; i++) if ((a[i - 1]! < 0) !== (a[i]! < 0)) n++;
  return (n / a.length) * SR;
}

/** Max normalised correlation at zero lag (identical → 1). */
function corr(a: Float32Array, b: Float32Array): number {
  const n = Math.min(a.length, b.length);
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < n; i++) {
    ab += a[i]! * b[i]!;
    aa += a[i]! * a[i]!;
    bb += b[i]! * b[i]!;
  }
  return ab / Math.sqrt(aa * bb || 1);
}

describe('SFX bank — levels, durations, loops (every cue, every variation)', () => {
  const data = renderSoundData(SR);

  it('every variation is finite, below clipping, not silent, DC-free, sensibly long', () => {
    for (const id of SOUND_IDS) {
      const d = SOUND_DEFS[id];
      const vs = data[id];
      expect(vs.length, id).toBe(d.variants);
      const sr = soundRate(id, SR);
      for (const v of vs) {
        const l = levels(v, sr);
        expect(l.nonFinite, id).toBe(0);
        expect(l.peak, id).toBeLessThanOrEqual(0.98);
        expect(l.peak, id).toBeGreaterThan(0.2);
        expect(l.rmsDb, id).toBeGreaterThan(-40);
        expect(Math.abs(l.dc), id).toBeLessThan(2e-3);
        if (d.loop) expect(l.seconds, id).toBeGreaterThanOrEqual(2);
        else {
          expect(l.seconds, id).toBeGreaterThan(0.03);
          expect(l.seconds, id).toBeLessThan(6);
          // Ends in silence (no click at the end).
          expect(Math.abs(v[v.length - 1]!), id).toBeLessThan(0.01);
        }
      }
    }
  }, 60_000);

  it('loops are seamless: no step at the loop point, same level and timbre across it', () => {
    const loops = SOUND_IDS.filter((id) => SOUND_DEFS[id].loop);
    expect(loops.length).toBeGreaterThanOrEqual(9);
    for (const id of loops) {
      const v = data[id][0]!;
      const s = loopSeam(v, soundRate(id, SR));
      expect(s.stepRatio, id).toBeLessThanOrEqual(1);
      expect(s.levelJumpDb, id).toBeLessThan(3);
      expect(s.centroidRatio, id).toBeLessThan(1.6);
    }
    // The mining loop keeps its exact 2 s length.
    expect(miningLoop(SR, 1234, 2).length).toBe(SR * 2);
  });

  it('frequent sounds have 3–5 variations that really differ', () => {
    const frequent: SoundId[] = [
      'carbineShot', 'scatterShot', 'arcShot', 'impactRock', 'impactCrystal', 'hitTick', 'hitCrit', 'hitArmour', 'killConfirm', 'pickup0', 'pickup7',
      'footRock', 'footGlass', 'footCinder', 'footFungal', 'skitterChitter', 'sporelingStep', 'leaperStep', 'bulwarkStep', 'nodekeeperStep',
      'skitterHit', 'sporelingHit', 'leaperHit', 'bulwarkHit', 'nodekeeperHit', 'shieldHit', 'hpDamage', 'miningSparks', 'dryClick', 'alienChirp',
    ];
    for (const id of frequent) {
      const vs = data[id];
      expect(vs.length, id).toBeGreaterThanOrEqual(3);
      expect(vs.length, id).toBeLessThanOrEqual(5);
      for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) expect(corr(vs[i]!, vs[j]!), `${id} ${i}/${j}`).toBeLessThan(0.995);
      expect(SOUND_DEFS[id].pitchVariation, id).toBeLessThanOrEqual(0.06);
    }
  });

  it('the carbine shot is layered (broadband transient + low body), pickup notes ascend', () => {
    const s = data.carbineShot[0]!;
    const head = s.subarray(0, Math.round(SR * 0.004));
    const body = s.subarray(Math.round(SR * 0.04), Math.round(SR * 0.12));
    expect(zcr(head)).toBeGreaterThan(zcr(body) * 1.5);
    const f = (id: 'pickup0' | 'pickup7') => zcr(data[id][0]!.subarray(0, SR * 0.1));
    expect(f('pickup7')).toBeGreaterThan(f('pickup0') * 2);
    for (let i = 1; i < 8; i++) expect(zcr(data[`pickup${i}` as SoundId][0]!.subarray(0, SR * 0.1))).toBeGreaterThan(zcr(data[`pickup${i - 1}` as SoundId][0]!.subarray(0, SR * 0.1)));
  });

  it('cues are distinct within each role (species, surfaces, weapons, biome beds)', () => {
    const roles: Record<string, SoundId[]> = {
      spawn: ['skitterSpawn', 'sporelingSpawn', 'leaperSpawn', 'bulwarkSpawn', 'nodekeeperSpawn'],
      move: ['skitterChitter', 'sporelingStep', 'leaperStep', 'bulwarkStep', 'nodekeeperStep'],
      telegraph: ['skitterTelegraph', 'sporelingTelegraph', 'leaperTelegraph', 'bulwarkTelegraph', 'nodeWaveTell', 'nodeFanTell', 'nodeRootTell'],
      attack: ['skitterBite', 'sporelingSpit', 'leaperPounce', 'bulwarkCharge', 'nodeFan', 'nodeWave'],
      hit: ['skitterHit', 'sporelingHit', 'leaperHit', 'bulwarkHit', 'nodekeeperHit'],
      death: ['skitterDeath', 'sporelingDeath', 'leaperDeath', 'bulwarkDeath', 'nodekeeperDeath'],
      footsteps: ['footRock', 'footGlass', 'footCinder', 'footFungal'],
      weapons: ['carbineShot', 'scatterShot', 'arcShot'],
      beds: ['bedCalm', 'bedGlass', 'bedCinder', 'bedOrganic', 'bedOutpost'],
      landmarks: ['heartReveal', 'heartPulse', 'networkWake', 'beaconStart', 'shuttleArrival', 'shuttleLaunch'],
    };
    for (const [role, ids] of Object.entries(roles)) {
      const f = ids.map((id) => features(data[id][0]!, soundRate(id, SR)));
      for (let i = 0; i < ids.length; i++)
        for (let j = i + 1; j < ids.length; j++) expect(featureDistance(f[i]!, f[j]!), `${role}: ${ids[i]} vs ${ids[j]}`).toBeGreaterThan(0.6);
    }
  });

  it('telegraphs, attacks and hit feedback read above the music where they matter (octave-band masking)', () => {
    const combat = (['hostile', 'heart', 'holdout', 'countdown'] as const).map((s) => stateMix(s, 2).l);
    const music = BUS.music * BUS.master;
    // [cue, distance in m (null = non-spatial), required margin dB]
    const checks: [SoundId, number | null, number][] = [
      ['skitterTelegraph', 3, 8], ['sporelingTelegraph', 10, 8], ['leaperTelegraph', 8, 8], ['bulwarkTelegraph', 8, 8],
      ['nodeWaveTell', 10, 8], ['nodeFanTell', 10, 8], ['nodeRootTell', 10, 8],
      ['skitterBite', 2, 6], ['sporelingSpit', 10, 6], ['leaperLand', 3, 6], ['bulwarkImpact', 3, 6], ['nodeWave', 6, 6],
      ['hitTick', null, 6], ['hitCrit', null, 6], ['killConfirm', null, 6], ['hitArmour', null, 6], ['hpDamage', null, 6], ['shieldHit', null, 6],
      ['shieldBreak', null, 6], ['countdownWarn', null, 6], ['waveStart', null, 6], ['pickup0', null, 6], ['objectiveComplete', null, 6],
    ];
    for (const [id, d, need] of checks) {
      const x = data[id][0]!;
      for (const m of combat) expect(maskingMargin(x, SR, heardGain(id, d), m, MUSIC_SR, music).margin, `${id} @${d ?? 'ui'}`).toBeGreaterThanOrEqual(need);
    }
    // Footsteps stay audible under the exploration bed.
    const explore = stateMix('explore', 0).l;
    for (const id of ['footRock', 'footGlass', 'footCinder', 'footFungal'] as const) expect(maskingMargin(data[id][0]!, SR, heardGain(id, null), explore, MUSIC_SR, music).margin, id).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it('envelopes match their role: telegraphs ramp up, impacts are immediate', () => {
    for (const id of ['sporelingTelegraph', 'leaperTelegraph', 'bulwarkTelegraph', 'nodeWaveTell'] as const) expect(envelopeShape(data[id][0]!, SR).attack, id).toBeGreaterThan(0.15);
    for (const id of ['carbineShot', 'hitTick', 'impactRock', 'skitterBite', 'footRock'] as const) expect(envelopeShape(data[id][0]!, SR).attack, id).toBeLessThan(0.02);
  });
});

describe('VoiceAllocator (voice cap with priority)', () => {
  it('caps voices, steals the lowest-priority oldest, drops when nothing can be stolen', () => {
    const va = new VoiceAllocator(4);
    const a = va.acquire(1, 0)!;
    va.acquire(2, 1);
    va.acquire(2, 2);
    va.acquire(3, 3);
    expect(va.count).toBe(4);
    const e = va.acquire(2, 4)!;
    expect(e.steal).toBe(a.id); // lowest priority (1) stolen
    const f = va.acquire(0, 5);
    expect(f).toBeNull(); // ambience cannot steal higher-priority voices
    expect(va.dropped).toBe(1);
    // Loops are not stolen by one-shots.
    const v2 = new VoiceAllocator(1);
    v2.acquire(2, 0, true);
    expect(v2.acquire(3, 1, false)).toBeNull();
    v2.clear();
    expect(v2.count).toBe(0);
  });
});
