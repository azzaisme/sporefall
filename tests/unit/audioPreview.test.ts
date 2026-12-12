/**
 * WAV preview exporter (chunk 12): renders the score states, a director-driven tour with real
 * cross-fades, a combat mix (music + positional cues at default bus gains), and SFX samplers into
 * `qa/audio/` so the owner can listen later. Skipped unless `AUDIO_PREVIEW=1`:
 *   AUDIO_PREVIEW=1 npx vitest run tests/unit/audioPreview.test.ts
 * Files are mono 20 kHz 16-bit (size budget < 8 MB), each peak-normalised to −1 dBFS; the
 * balance WITHIN a file is the game's (def volumes, distance model, bus gains).
 */
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { encodeWav, levels } from '../../src/audio/AudioAnalysis';
import { LOOP_SECONDS, MUSIC_SR, renderOrnament, renderSting, STEM_IDS } from '../../src/audio/Music';
import { layerCurve, MusicDirector, type MusicInputs } from '../../src/audio/MusicDirector';
import { SOUND_DEFS, soundRate, type SoundId } from '../../src/audio/SoundBank';
import { renderSoundData } from '../../src/audio/SoundRecipes';
import { allStems, BUS, heardGain, stateMix } from './audioHarness';

const OUT = 'qa/audio';
const SR = 20000;
const enabled = process.env.AUDIO_PREVIEW === '1';

/** Windowed-sinc resampler (anti-aliased) to `to` Hz. */
function resample(x: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return x.slice();
  const n = Math.floor((x.length * to) / from);
  const out = new Float32Array(n);
  const cut = Math.min(1, to / from) * 0.92;
  const half = 16;
  for (let i = 0; i < n; i++) {
    const pos = (i * from) / to;
    const c = Math.floor(pos);
    let acc = 0;
    let wsum = 0;
    for (let k = c - half + 1; k <= c + half; k++) {
      if (k < 0 || k >= x.length) continue;
      const d = pos - k;
      const sinc = d === 0 ? 1 : Math.sin(Math.PI * d * cut) / (Math.PI * d * cut);
      const w = 0.5 + 0.5 * Math.cos((Math.PI * d) / half);
      acc += x[k]! * sinc * w;
      wsum += sinc * w;
    }
    out[i] = wsum ? acc / wsum : 0;
  }
  return out;
}

const mono = (l: Float32Array, r: Float32Array): Float32Array => l.map((v, i) => (v + r[i]!) * 0.5);

function save(name: string, x: Float32Array, from: number, rows: string[], what: string): void {
  const y = resample(x, from, SR);
  const pk = levels(y, SR).peak || 1;
  const k = 0.891 / pk;
  for (let i = 0; i < y.length; i++) y[i]! *= k;
  writeFileSync(`${OUT}/${name}`, encodeWav([y], SR));
  rows.push(`| \`${name}\` | ${(y.length / SR).toFixed(1)} s | ${what} |`);
}

/** Concatenate cues with gaps (each at its def volume). Items: id | [id, variant] | [id, variant, gapAfter]. */
function sampler(ids: readonly (SoundId | readonly [SoundId, number] | readonly [SoundId, number, number])[], gap = 0.35, loopExcerpt = 2.5): Float32Array {
  const parts: Float32Array[] = [];
  const data = renderSoundData(48000, [...new Set(ids.map((i) => (Array.isArray(i) ? i[0] : i) as SoundId))]);
  for (const item of ids) {
    const [id, v, g] = (Array.isArray(item) ? [item[0], item[1], item[2] ?? gap] : [item, 0, gap]) as [SoundId, number, number];
    let x = data[id][v % data[id].length]!;
    const sr = soundRate(id, 48000);
    if (sr !== 48000) x = resample(x, sr, 48000);
    if (SOUND_DEFS[id].loop) {
      x = x.slice(0, Math.min(x.length, Math.round(48000 * loopExcerpt)));
      const f = Math.round(48000 * 0.15);
      for (let i = 0; i < f; i++) {
        x[i]! *= i / f;
        x[x.length - 1 - i]! *= i / f;
      }
    }
    const y = x.map((s) => s * SOUND_DEFS[id].volume);
    parts.push(y);
    // Negative gaps overlap the next cue (pickup motif runs).
    if (g >= 0) parts.push(new Float32Array(Math.round(48000 * g)));
    else parts.push(new Float32Array(0), new Float32Array(-Math.round(48000 * g)).fill(NaN));
  }
  let n = 0;
  for (const p of parts) n += p.length && Number.isNaN(p[0]) ? -p.length : p.length;
  const out = new Float32Array(Math.max(1, n + 48000));
  let o = 0;
  for (const p of parts) {
    if (p.length && Number.isNaN(p[0])) {
      o -= p.length;
      continue;
    }
    for (let i = 0; i < p.length && o + i < out.length; i++) out[o + i]! += p[i]!;
    o += p.length;
  }
  return out.subarray(0, Math.max(1, o));
}

describe.skipIf(!enabled)('audio previews → qa/audio', () => {
  it('renders the preview set', () => {
    mkdirSync(OUT, { recursive: true });
    const rows: string[] = ['| File | Length | What it is |', '|---|---|---|'];
    const stems = allStems();
    const n = stems.explore.l.length;

    // 1. Title score (one loop).
    const t = stateMix('title');
    save('music-title.wav', mono(t.l, t.r), MUSIC_SR, rows, 'Title screen: exploration bed + the SPOREFALL leitmotif on glass bell (one 20 s loop, 96 BPM, D minor).');

    // 2. Director-driven tour with real cross-fades and hysteresis (one loop = 20 s; the stems keep looping).
    const base: MusicInputs = { phase: 'playing', band: 0, tier: 0, encounter: 'none', extraction: 'dormant', countdown: 0, flying: false, engaged: 0, dead: false };
    const timeline: [number, Partial<MusicInputs>, string][] = [
      [0, {}, 'explore'], [9, { band: 1 }, 'alert'], [15, { band: 2 }, 'agitated'], [20, { band: 3 }, 'hostile'],
      [27, { encounter: 'fighting', band: 2, tier: 1 }, 'heart'], [35, { encounter: 'channel', tier: 1 }, 'channel'],
      [39, { phase: 'extraction', extraction: 'holdout', countdown: 40, tier: 3 }, 'holdout'],
      [46, { phase: 'extraction', extraction: 'holdout', countdown: 12, tier: 3 }, 'countdown'],
      [53, { phase: 'escape', tier: 3 }, 'escape'],
    ];
    const total = 60;
    const d = new MusicDirector();
    const tour = new Float32Array(Math.round(total * MUSIC_SR));
    const frame = Math.round(MUSIC_SR / 60);
    let cur = timeline[0]!;
    for (let f = 0; f * frame < tour.length; f++) {
      const sec = (f * frame) / MUSIC_SR;
      for (const e of timeline) if (sec >= e[0]) cur = e;
      const g = d.update(1 / 60, { ...base, ...cur[1] });
      for (let i = f * frame; i < Math.min(tour.length, (f + 1) * frame); i++) {
        const p = i % n;
        let v = 0;
        for (const id of STEM_IDS) v += (stems[id].l[p]! + stems[id].r[p]!) * 0.5 * layerCurve(g[id]);
        tour[i] = v;
      }
    }
    save('music-tour.wav', tour, MUSIC_SR, rows, `Adaptive score driven by the real MusicDirector: ${timeline.map(([s, , l]) => `${s}s ${l}`).join(' → ')} (1.6 s cross-fades, stems never restart).`);

    // 3. Stings + two ornaments.
    const su = renderSting('success');
    const fa = renderSting('failure');
    const gap = new Float32Array(MUSIC_SR);
    const st = new Float32Array(su.l.length + fa.l.length + gap.length * 3 + renderOrnament(0).length);
    let o = 0;
    for (const part of [mono(su.l, su.r), gap, mono(fa.l, fa.r), gap, renderOrnament(6)]) {
      st.set(part, o);
      o += part.length;
    }
    save('music-stings-ornaments.wav', st.subarray(0, o), MUSIC_SR, rows, 'Success sting, failure sting, then a bar-line ornament (a bell phrase the director drops over the exploration bed).');

    // 4. Combat mix: hostile music + cues as heard at default settings (distance model, buses).
    const h = stateMix('hostile', 2);
    const mixLen = Math.round(10 * 48000);
    const mix = new Float32Array(mixLen);
    const mres = resample(mono(h.l, h.r), MUSIC_SR, 48000);
    for (let i = 0; i < mixLen; i++) mix[i] = mres[i % mres.length]! * BUS.music * BUS.master;
    const events: [number, SoundId, number | null][] = [
      [0.5, 'skitterTelegraph', 3], [0.9, 'skitterBite', 2], [1.0, 'shieldHit', null], [1.6, 'carbineShot', null], [1.75, 'hitTick', null], [1.85, 'carbineShot', null],
      [2.0, 'hitCrit', null], [2.1, 'carbineShot', null], [2.25, 'killConfirm', null], [3.0, 'sporelingTelegraph', 10], [3.65, 'sporelingSpit', 10],
      [4.3, 'hpDamage', null], [4.4, 'sporeImpact', null], [5.2, 'leaperTelegraph', 8], [5.85, 'leaperLand', 3], [6.4, 'scatterShot', null], [6.5, 'hitArmour', null],
      [7.2, 'bulwarkTelegraph', 8], [8.1, 'bulwarkImpact', 4], [8.6, 'pickup0', null], [8.75, 'pickup1', null], [8.9, 'pickup2', null], [9.05, 'pickup3', null],
    ];
    const data = renderSoundData(48000, [...new Set(events.map((e) => e[1]))]);
    for (const [at, id, dist] of events) {
      const x = data[id][0]!;
      const g = heardGain(id, dist);
      const s0 = Math.round(at * 48000);
      for (let i = 0; i < x.length && s0 + i < mixLen; i++) mix[s0 + i]! += x[i]! * g;
    }
    save('mix-hostile-combat.wav', mix, 48000, rows, 'Hostile-band music with a scripted skirmish at default volumes: skitter tell/bite, shield hit, carbine + hit ticks/crit/kill, sporeling tell/spit, HP damage, leaper tell/landing, scatter + armour deflect, bulwark tell/impact, pickup notes. Checks that telegraphs and hit feedback read above the music.');

    // 5. SFX samplers (curated: every group, the key cues; the full catalogue is in IMPLEMENTATION_STATUS).
    save('sfx-weapons-mining.wav', sampler(['carbineShot', ['carbineShot', 1], ['carbineShot', 2], 'dryClick', 'reloadOut', 'reloadIn', 'reloadBolt', 'swap', 'scatterShot', 'arcShot', 'arcChain', 'miningLoop', 'miningSparks', 'crystalFracture', 'shatterChime'], 0.3, 1.8), 48000, rows,
      'Weapons (carbine ×3 variations, dry click, reload phases, swap, scatter boom, arc crackle + chain), mining (loop excerpt, sparks, crystal fracture, final chime).');
    save('sfx-creatures.wav', sampler(['skitterTelegraph', 'skitterBite', 'skitterDeath', 'sporelingTelegraph', 'sporelingSpit', 'sporelingDeath', 'leaperTelegraph', 'leaperLand', 'leaperDeath', 'bulwarkTelegraph', 'bulwarkImpact', 'bulwarkDeath', 'nodekeeperSpawn', 'nodeWaveTell', 'nodeFanTell', 'nodekeeperDeath'], 0.25), 48000, rows,
      'Per species: telegraph → attack → death for Skitter, Sporeling, Leaper (landing), Bulwark (impact); Nodekeeper spawn, wave tell, fan tell, death.');
    save('sfx-player-ui.wav', sampler(['footRock', ['footRock', 1], 'footGlass', ['footGlass', 1], 'footCinder', ['footCinder', 1], 'footFungal', ['footFungal', 1], 'jumpPush', 'landSoft', 'dashThrust', 'landHeavy',
      'hitTick', 'hitCrit', 'hitArmour', 'killConfirm', 'shieldHit', 'shieldBreak', 'hpDamage', 'heal',
      ['pickup0', 0, -0.36], ['pickup1', 0, -0.36], ['pickup2', 0, -0.36], ['pickup3', 0, -0.36], ['pickup4', 0, -0.36], ['pickup5', 0, -0.36], ['pickup6', 0, -0.36], ['pickup7', 0, 0.3],
      'upgradeBuy', 'upgradeDenied', 'uiClick', 'uiBack', 'objectiveComplete'], 0.22), 48000, rows,
      'Footsteps ×2 per surface (rock, glass, cinder, fungal), jump + soft landing, dash + heavy landing; hit / crit / armour / kill, shield hit / break, HP damage, heal; the ascending pickup motif; purchase, unaffordable, click, back, objective complete.');
    save('sfx-hearts-escape.wav', sampler(['networkWake', 'heartReveal', 'heartPulse', 'beaconStart', 'countdownWarn', 'shuttleArrival', 'shuttleLaunch'], 0.3), 48000, rows,
      'Network-wake bass hit, shield break / heart reveal, heart pulse (harvest), beacon start, countdown warning, shuttle arrival, launch.');
    save('ambience-beds.wav', sampler(['ambDrone', 'ambSun', 'bedCalm', 'bedGlass', 'bedCinder', 'bedOrganic', 'bedOutpost', 'alienChirp'], 0.25, 2.2), 48000, rows,
      'Ambience (2.2 s excerpts of the 12 s seamless loops): deep space drone, distant sun hum, biome beds — calm (Safehaven), glass reef, cinder vents, organic heart worlds, Last Light outpost — then an alien chirp.');

    let bytes = 0;
    for (const r of rows.slice(2)) bytes += statSync(`${OUT}/${r.split('`')[1]}`).size;
    writeFileSync(`${OUT}/README.md`, `# SPOREFALL audio previews (chunk 12)\n\nRendered offline from the game's own procedural recipes and score (nothing recorded or downloaded) by\n\`AUDIO_PREVIEW=1 npx vitest run tests/unit/audioPreview.test.ts\`. Mono, 20 kHz, 16-bit WAV, each file\npeak-normalised to −1 dBFS (the balance within a file is the game's: definition volumes, distance model and\ndefault bus gains). The game itself renders at the device rate (SFX) / 32 kHz stereo (score); these are\nreduced previews to keep the repository small. Nobody has listened to them yet.\n\n${rows.join('\n')}\n\nTotal: ${(bytes / 1048576).toFixed(2)} MB.\n`);
    expect(bytes).toBeLessThan(8 * 1048576);
    expect(LOOP_SECONDS).toBe(20);
  }, 300_000);
});
