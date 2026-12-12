/**
 * Music — the original procedural score (spec §13 music row), rendered offline (pure JS, stereo).
 *
 * Form: 96 BPM, 4/4, an 8-bar loop (20 s) in D minor over i – VI – iv – V
 * (Dm9 ×2 | B♭maj9 ×2 | Gm9 ×2 | Asus4 | A). Every gameplay stem has exactly the same length and is
 * started sample-locked, so the MusicDirector layers them by gain (vertical re-orchestration):
 *  - `explore`  — exploration bed: slow detuned pad chords, sub roots, airy suit-noise wash;
 *  - `motif`    — the SPOREFALL leitmotif on a glass bell with ping-pong echoes (title / escape);
 *  - `tension`  — threat layer: plucked bass ostinato, ghosted hats, low toms, swells into bar 4/8;
 *  - `battle`   — heart-battle pulse: lub-dub kick, claps, pumping 16th bass, chord stabs;
 *  - `critical` — extraction build: 16th arpeggio with a rising/falling filter, string tremolo,
 *                 tom fills, a crash swell on the downbeat.
 * Plus short bell `ornaments` (two per chord) the director drops onto bar lines for variety, and the
 * success / failure `stings`.
 * Every note's release, every echo and the reverb tail is folded back over the loop start, so stems
 * loop without a seam. Each stem is normalised to a target RMS so the layer balance is fixed here.
 */
import { mulberry32 } from '../math/seededRandom';
import {
  foldStereo, loopDelay, loopReverb, midiHz, mixPan, mixStereo, normaliseStereo, sawBlep, squareBlep, stereo, Svf, TAU,
  type Stereo,
} from './MusicDsp';

export const MUSIC_SR = 32000;
export const BPM = 96;
export const BEAT = 60 / BPM;
export const BAR = BEAT * 4;
export const LOOP_BARS = 8;
export const LOOP_SECONDS = BAR * LOOP_BARS;

export type StemId = 'explore' | 'motif' | 'tension' | 'battle' | 'critical';
export const STEM_IDS: readonly StemId[] = ['explore', 'motif', 'tension', 'battle', 'critical'];

/** Target loudness per stem (dBFS RMS) — fixes the layer balance at render time. */
export const STEM_RMS_DB: Readonly<Record<StemId, number>> = {
  explore: -21,
  motif: -24,
  tension: -22.5,
  battle: -21,
  critical: -24.5,
};

// ---------------------------------------------------------------- harmony

interface Chord {
  readonly root: number;
  readonly pad: readonly number[];
  /** Chord tones for arpeggios (ascending, MIDI). */
  readonly arp: readonly number[];
}

const DM9: Chord = { root: 38, pad: [50, 57, 60, 65, 76], arp: [62, 65, 69, 72, 74, 77] };
const BBMAJ9: Chord = { root: 34, pad: [46, 53, 57, 62, 72], arp: [58, 62, 65, 69, 72, 74] };
const GM9: Chord = { root: 31, pad: [43, 50, 53, 58, 69], arp: [55, 58, 62, 65, 69, 70] };
const ASUS: Chord = { root: 33, pad: [45, 52, 57, 62, 64], arp: [57, 62, 64, 69, 74, 76] };
const AMAJ: Chord = { root: 33, pad: [45, 52, 57, 61, 64], arp: [57, 61, 64, 69, 73, 76] };

/** One chord per bar. */
export const PROGRESSION: readonly Chord[] = [DM9, DM9, BBMAJ9, BBMAJ9, GM9, GM9, ASUS, AMAJ];

/** Leitmotif (MIDI, start beat, length beats) over the 8 bars — original. */
const MOTIF: readonly (readonly [number, number, number])[] = [
  [69, 0, 0.5], [74, 0.5, 0.5], [76, 1, 1], [77, 2, 0.75], [76, 2.75, 0.25], [72, 3, 1], [74, 4, 2.5], [69, 6.5, 0.5], [72, 7, 1],
  [77, 8, 0.5], [76, 8.5, 0.5], [74, 9, 1], [72, 10, 0.75], [74, 10.75, 0.25], [69, 11, 1], [70, 12, 2], [65, 14, 1], [69, 15, 1],
  [67, 16, 0.5], [70, 16.5, 0.5], [74, 17, 1], [77, 18, 1], [76, 19, 0.5], [74, 19.5, 0.5], [74, 20, 2.5], [70, 22.5, 0.5], [69, 23, 1],
  [69, 24, 0.5], [73, 24.5, 0.5], [76, 25, 1.5], [74, 26.5, 0.5], [73, 27, 1], [69, 28, 3.5],
];

/**
 * Ornament phrases (two per chord pair: bars 0, 2, 4, 6), one bar long, answering fragments of the
 * motif an octave or so higher. [midi, beat, length].
 */
export const ORNAMENTS: readonly (readonly (readonly [number, number, number])[])[] = [
  [[81, 0, 0.5], [86, 0.5, 0.5], [88, 1, 2]],
  [[77, 0, 0.75], [76, 0.75, 0.25], [74, 1, 0.5], [76, 1.5, 0.5], [81, 2, 2]],
  [[82, 0, 0.5], [81, 0.5, 0.5], [77, 1, 1], [74, 2, 2]],
  [[74, 0, 0.5], [77, 0.5, 0.5], [81, 1, 0.5], [84, 1.5, 2.5]],
  [[79, 0, 0.5], [82, 0.5, 0.5], [86, 1, 1.5], [82, 2.5, 1.5]],
  [[74, 0, 1], [77, 1, 0.5], [79, 1.5, 0.5], [82, 2, 2]],
  [[81, 0, 0.5], [85, 0.5, 0.5], [88, 1, 1], [85, 2, 0.5], [81, 2.5, 1.5]],
  [[76, 0, 0.5], [74, 0.5, 0.5], [73, 1, 1], [76, 2, 2]],
];
/** Chord-pair index (0..3) each ornament belongs to. */
export const ORNAMENT_CHORD: readonly number[] = [0, 0, 1, 1, 2, 2, 3, 3];
export const ORNAMENT_SECONDS = BAR + 2.5;

// ---------------------------------------------------------------- instruments (mono note renders)

/** Detuned 3-saw pad voice → stereo (left/centre/right oscillators), low-passed, slow envelope. */
function padNote(dst: Stereo, sr: number, start: number, midi: number, dur: number, vel: number, o: { attack: number; release: number; cutoff: number; lfo?: (t: number) => number }): void {
  const f = midiHz(midi);
  const det = [-0.0042, 0, 0.0047];
  const pans = [-0.7, 0, 0.7];
  const len = Math.ceil((dur + o.release) * sr);
  const s0 = Math.round(start * sr);
  const filt = [new Svf(sr, o.cutoff, 0.6), new Svf(sr, o.cutoff, 0.6), new Svf(sr, o.cutoff, 0.6)];
  const ph = [0.13, 0.57, 0.31];
  const gl = pans.map((p) => Math.cos(((p + 1) * Math.PI) / 4) * Math.SQRT2);
  const gr = pans.map((p) => Math.sin(((p + 1) * Math.PI) / 4) * Math.SQRT2);
  for (let i = 0; i < len && s0 + i < dst.l.length; i++) {
    const t = i / sr;
    if ((i & 63) === 0) {
      const c = o.lfo ? o.cutoff * o.lfo(start + t) : o.cutoff;
      for (const fl of filt) fl.set(c * (0.8 + 0.2 * Math.min(1, t / o.attack)), 0.6);
    }
    const a = t < o.attack ? (t / o.attack) ** 2 : t < dur ? 1 : Math.exp(-(t - dur) / (o.release * 0.3));
    for (let k = 0; k < 3; k++) {
      const dt = (f * (1 + det[k]!)) / sr;
      ph[k] = (ph[k]! + dt) % 1;
      const v = filt[k]!.tick(sawBlep(ph[k]!, dt)) * a * vel * 0.33;
      dst.l[s0 + i]! += v * gl[k]!;
      dst.r[s0 + i]! += v * gr[k]!;
    }
  }
}

/** Glass bell: 2-operator FM (ratio 3.5, decaying index) + octave partial + soft tine click. */
function bellNote(sr: number, midi: number, vel: number, decay = 1.1, bright = 1): Float32Array {
  const f = midiHz(midi);
  const len = Math.ceil(decay * 4.2 * sr);
  const o = new Float32Array(len);
  let pc = 0;
  let pm = 0;
  let p2 = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    pm += (TAU * f * 3.5) / sr;
    const idx = (2.4 * Math.exp(-t / 0.12) + 0.35) * bright;
    pc += (TAU * f) / sr;
    p2 += (TAU * f * 2.001) / sr;
    const env = Math.min(1, t / 0.002, (len - i) / (sr * 0.02)) * Math.exp(-t / decay);
    o[i] = (Math.sin(pc + idx * Math.sin(pm)) * 0.8 + Math.sin(p2) * 0.18 * Math.exp(-t / (decay * 0.4))) * env * vel;
  }
  return o;
}

/** Plucked bass: band-limited saw + sub sine through a low-pass whose cutoff snaps down. */
function bassNote(sr: number, midi: number, dur: number, vel: number, o: { cut: number; tau: number; drive?: number }): Float32Array {
  const f = midiHz(midi);
  const len = Math.ceil((dur + 0.08) * sr);
  const out = new Float32Array(len);
  const flt = new Svf(sr, o.cut, 1.2);
  let p = 0;
  let ps = 0;
  const dt = f / sr;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    if ((i & 31) === 0) flt.set(120 + o.cut * Math.exp(-t / o.tau), 1.2);
    p = (p + dt) % 1;
    ps += (TAU * f) / sr;
    let v = flt.tick(sawBlep(p, dt) * 0.7 + squareBlep(p, dt) * 0.3) + Math.sin(ps) * 0.55;
    if (o.drive) v = Math.tanh(v * o.drive) / Math.tanh(o.drive);
    const env = Math.min(1, t / 0.004) * (t < dur ? Math.exp(-t / (dur * 1.6)) : Math.exp(-dur / (dur * 1.6)) * Math.max(0, 1 - (t - dur) / 0.08));
    out[i] = v * env * vel;
  }
  return out;
}

/** Kick: sine sweep body + short click. */
function kick(sr: number, r: () => number, vel: number, f0 = 115, f1 = 44): Float32Array {
  const len = Math.ceil(0.5 * sr);
  const o = new Float32Array(len);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const f = f1 + (f0 - f1) * Math.exp(-t / 0.035);
    ph += (TAU * f) / sr;
    const v = Math.tanh(Math.sin(ph) * 1.8) * Math.exp(-t / 0.2) + (r() * 2 - 1) * Math.exp(-t / 0.0015) * 0.35;
    o[i] = v * vel * Math.min(1, t / 0.0005);
  }
  return o;
}

/** Noise percussion (hat / clap / swell / shaker): band-passed noise with an envelope. */
function noiseHit(sr: number, r: () => number, o: { dur: number; f: number; q: number; attack: number; decay: number; hp?: number; bursts?: number; sweepTo?: number; vel: number }): Float32Array {
  const len = Math.ceil(o.dur * sr);
  const out = new Float32Array(len);
  const bp = new Svf(sr, o.f, o.q);
  const hp = o.hp ? new Svf(sr, o.hp, 0.7) : null;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    if (o.sweepTo && (i & 63) === 0) bp.set(o.f * Math.pow(o.sweepTo / o.f, t / o.dur), o.q);
    let x = r() * 2 - 1;
    if (hp) {
      hp.tick(x);
      x = hp.hp;
    }
    bp.tick(x);
    let env = t < o.attack ? t / o.attack : Math.exp(-(t - o.attack) / o.decay);
    if (o.bursts) {
      // Clap: a few retriggered bursts 9 ms apart before the body.
      const k = Math.floor(t / 0.009);
      if (k < o.bursts) env = Math.exp(-(t - k * 0.009) / 0.004);
    }
    out[i] = bp.bp * env * o.vel * (1 - Math.max(0, (t - (o.dur - 0.01)) / 0.01));
  }
  return out;
}

/** Tom: pitched sine sweep + soft noise. */
function tom(sr: number, r: () => number, f: number, vel: number): Float32Array {
  const len = Math.ceil(0.6 * sr);
  const o = new Float32Array(len);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    ph += (TAU * f * (0.72 + 0.28 * Math.exp(-t / 0.06))) / sr;
    o[i] = (Math.sin(ph) * Math.exp(-t / 0.22) + (r() * 2 - 1) * 0.12 * Math.exp(-t / 0.02)) * vel;
  }
  return o;
}

/** Arp pluck: saw through a resonant low-pass with a fast envelope. */
function arpNote(sr: number, midi: number, vel: number, cutoff: number): Float32Array {
  const f = midiHz(midi);
  const len = Math.ceil(0.34 * sr);
  const o = new Float32Array(len);
  const flt = new Svf(sr, cutoff, 2.6);
  let p = 0;
  const dt = f / sr;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    if ((i & 31) === 0) flt.set(cutoff * (0.35 + 0.65 * Math.exp(-t / 0.06)), 2.6);
    p = (p + dt) % 1;
    o[i] = flt.tick(sawBlep(p, dt)) * Math.min(1, t / 0.002) * Math.exp(-t / 0.11) * vel;
  }
  return o;
}

/** Sine with a slow attack/release (sub roots, drones). */
function subNote(sr: number, midi: number, dur: number, vel: number, attack: number, release: number): Float32Array {
  const f = midiHz(midi);
  const len = Math.ceil((dur + release) * sr);
  const o = new Float32Array(len);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    ph += (TAU * f) / sr;
    const env = t < attack ? t / attack : t < dur ? 1 : Math.exp(-(t - dur) / (release * 0.3));
    o[i] = (Math.sin(ph) + 0.12 * Math.sin(ph * 2)) * env * vel;
  }
  return o;
}

// ---------------------------------------------------------------- stems

const beatsToS = (b: number): number => b * BEAT;

/** Render tracks into a loop buffer (+ tail), add reverb/echo sends, fold, normalise. */
function finishStem(sr: number, dry: Stereo, sends: { reverb?: Stereo; reverbGain?: number; delay?: Stereo; delayBeats?: number; delayFb?: number; delayGain?: number }, rmsDb: number): Stereo {
  const n = Math.round(LOOP_SECONDS * sr);
  const out = foldStereo(dry, n);
  if (sends.delay) {
    const d = loopDelay(foldStereo(sends.delay, n), beatsToS(sends.delayBeats ?? 0.75) * sr, sends.delayFb ?? 0.42, 0.35);
    mixStereo(out, d, sends.delayGain ?? 0.5);
  }
  if (sends.reverb) {
    const rv = loopReverb(foldStereo(sends.reverb, n), sr);
    mixStereo(out, rv, sends.reverbGain ?? 0.5);
  }
  return normaliseStereo(out, rmsDb);
}

/** Integer-cycle LFO over the loop (seamless): value in [1−depth, 1+depth]. */
const loopLfo = (cycles: number, depth: number, phase = 0) => (t: number): number => 1 + depth * Math.sin(TAU * ((cycles * t) / LOOP_SECONDS) + phase);

function renderExplore(sr: number, seed: number): Stereo {
  const r = mulberry32(seed);
  const tail = Math.ceil(4 * sr);
  const n = Math.round(LOOP_SECONDS * sr) + tail;
  const dry = stereo(n);
  const wet = stereo(n);
  // Pad: one chord per two bars (bars 6/7 split sus → major).
  const lfo = loopLfo(2, 0.35);
  for (let b = 0; b < LOOP_BARS; b++) {
    const ch = PROGRESSION[b]!;
    const prev = PROGRESSION[(b + LOOP_BARS - 1) % LOOP_BARS]!;
    if (b !== 0 && prev === ch) continue;
    const len = b === 6 || b === 7 ? BAR : BAR * 2;
    for (let k = 0; k < ch.pad.length; k++) {
      const vel = k === ch.pad.length - 1 ? 0.45 : 0.85;
      padNote(dry, sr, b * BAR + 0.02 * k, ch.pad[k]!, len - 0.1, vel, { attack: 1.1, release: 2.2, cutoff: 1500, lfo });
    }
    // Sub root, soft.
    mixPan(dry, subNote(sr, ch.root + 12, len - 0.2, 0.55, 0.6, 1.6), Math.round(b * BAR * sr), 1, 0);
  }
  // Airy suit-noise wash with integer-cycle breathing (2 breaths per loop).
  // Noise is rendered for loop + 0.5 s and the overrun cross-faded onto the start (equal power:
  // uncorrelated noise), so the level stays constant across the seam.
  const nl = Math.round(LOOP_SECONDS * sr);
  const xf = Math.round(0.5 * sr);
  const bpL = new Svf(sr, 900, 0.9);
  const bpR = new Svf(sr, 1100, 0.9);
  const rawL = new Float32Array(nl + xf);
  const rawR = new Float32Array(nl + xf);
  for (let i = 0; i < nl + xf; i++) {
    bpL.tick(r() * 2 - 1);
    bpR.tick(r() * 2 - 1);
    rawL[i] = bpL.bp;
    rawR[i] = bpR.bp;
  }
  const breath = loopLfo(4, 0.6, 1.1);
  for (let i = 0; i < nl; i++) {
    const g = 0.05 * breath(i / sr);
    let l = rawL[i]!;
    let rr = rawR[i]!;
    if (i < xf) {
      const a = Math.sin(((i / xf) * Math.PI) / 2);
      const b = Math.cos(((i / xf) * Math.PI) / 2);
      l = rawL[i]! * a + rawL[nl + i]! * b;
      rr = rawR[i]! * a + rawR[nl + i]! * b;
    }
    dry.l[i]! += l * g;
    dry.r[i]! += rr * g;
  }
  mixStereo(wet, dry, 1);
  return finishStem(sr, dry, { reverb: wet, reverbGain: 0.9 }, STEM_RMS_DB.explore);
}

function renderMotif(sr: number): Stereo {
  const tail = Math.ceil(5 * sr);
  const n = Math.round(LOOP_SECONDS * sr) + tail;
  const dry = stereo(n);
  for (const [m, b, l] of MOTIF) {
    const vel = 0.75 + (l >= 1 ? 0.15 : 0);
    mixPan(dry, bellNote(sr, m, vel, 0.55 + l * 0.35), Math.round(beatsToS(b) * sr), 1, -0.12);
    // Soft octave-below doubling for body.
    mixPan(dry, bellNote(sr, m - 12, vel * 0.3, 0.6 + l * 0.3, 0.6), Math.round(beatsToS(b) * sr), 1, 0.15);
  }
  return finishStem(sr, dry, { reverb: dry, reverbGain: 1.1, delay: dry, delayBeats: 0.75, delayFb: 0.38, delayGain: 0.45 }, STEM_RMS_DB.motif);
}

function renderTension(sr: number, seed: number): Stereo {
  const r = mulberry32(seed);
  const tail = Math.ceil(3 * sr);
  const n = Math.round(LOOP_SECONDS * sr) + tail;
  const dry = stereo(n);
  const wet = stereo(n);
  const pattern = [0, 0, 12, 0, 0, 7, 10, 0];
  const accents = [1, 0.55, 0.8, 0.5, 0.9, 0.55, 0.75, 0.6];
  for (let b = 0; b < LOOP_BARS; b++) {
    const ch = PROGRESSION[b]!;
    for (let k = 0; k < 8; k++) {
      const t = b * BAR + k * (BEAT / 2);
      const note = bassNote(sr, ch.root + 12 + pattern[k]!, BEAT * 0.42, accents[k]! * 0.8, { cut: 900 + accents[k]! * 900, tau: 0.07, drive: 1.4 });
      mixPan(dry, note, Math.round(t * sr), 1, 0);
      // Ghosted hats on the off-8ths, quieter on-beats.
      const hv = k % 2 === 1 ? 0.34 : 0.16;
      mixPan(dry, noiseHit(sr, r, { dur: 0.08, f: 8200, q: 1.1, attack: 0.0008, decay: 0.022, hp: 5000, vel: hv }), Math.round((t + (r() - 0.5) * 0.004) * sr), 1, k % 2 ? 0.35 : -0.25);
    }
    // Low toms: beat 1 and the "and" of 3.
    mixPan(dry, tom(sr, r, 72, 0.7), Math.round(b * BAR * sr), 1, -0.15);
    mixPan(dry, tom(sr, r, 64, 0.55), Math.round((b * BAR + BEAT * 2.5) * sr), 1, 0.2);
    if (b === 3 || b === 7) {
      // Reverse-noise swell into the next phrase.
      mixPan(wet, noiseHit(sr, r, { dur: BAR * 0.5, f: 600, q: 1.4, attack: BAR * 0.48, decay: 0.03, sweepTo: 4500, vel: 0.38 }), Math.round((b * BAR + BAR * 0.5) * sr), 1, 0);
    }
  }
  mixStereo(dry, wet, 1);
  const send = stereo(n);
  mixStereo(send, dry, 0.5);
  return finishStem(sr, dry, { reverb: send, reverbGain: 0.45 }, STEM_RMS_DB.tension);
}

function renderBattle(sr: number, seed: number): Stereo {
  const r = mulberry32(seed);
  const tail = Math.ceil(3 * sr);
  const n = Math.round(LOOP_SECONDS * sr) + tail;
  const dry = stereo(n);
  const kicks: number[] = [];
  for (let b = 0; b < LOOP_BARS; b++) {
    const bt = b * BAR;
    // Heartbeat kick: lub-dub on beats 1 and 3.
    for (const [o, v] of [[0, 1], [0.5, 0.72], [2, 0.95], [2.5, 0.7]] as const) {
      mixPan(dry, kick(sr, r, v * 0.95), Math.round((bt + o * BEAT) * sr), 1, 0);
      kicks.push(bt + o * BEAT);
    }
    // Claps on 2 and 4.
    for (const o of [1, 3]) mixPan(dry, noiseHit(sr, r, { dur: 0.3, f: 1500, q: 0.9, attack: 0.001, decay: 0.08, bursts: 3, vel: 0.55 }), Math.round((bt + o * BEAT) * sr), 1, 0.08);
    // Metallic 16th ticks.
    for (let s = 0; s < 16; s++) {
      const v = s % 4 === 2 ? 0.22 : s % 2 ? 0.1 : 0.06;
      mixPan(dry, noiseHit(sr, r, { dur: 0.05, f: 10500, q: 2, attack: 0.0005, decay: 0.012, hp: 7000, vel: v }), Math.round((bt + (s * BEAT) / 4) * sr), 1, s % 2 ? 0.45 : -0.45);
    }
  }
  // Pumping 16th bass (sidechained to the kick) in its own buffer.
  const bass = stereo(n);
  for (let b = 0; b < LOOP_BARS; b++) {
    const ch = PROGRESSION[b]!;
    for (let s = 0; s < 16; s++) {
      const oct = s % 4 === 3 ? 12 : 0;
      const note = bassNote(sr, ch.root + 12 + oct, BEAT / 4 - 0.01, s % 4 === 0 ? 0.85 : 0.6, { cut: 1400, tau: 0.045, drive: 2 });
      mixPan(bass, note, Math.round((b * BAR + (s * BEAT) / 4) * sr), 1, 0);
    }
    // Chord stab on the "and" of 4 every second bar.
    if (b % 2 === 1) for (const m of ch.pad.slice(1, 4)) padNote(dry, sr, b * BAR + BEAT * 3.5, m + 12, 0.18, 0.5, { attack: 0.005, release: 0.4, cutoff: 3200 });
  }
  const duck = new Float32Array(n).fill(1);
  const w = Math.round(0.25 * sr);
  for (const k of kicks) {
    const s0 = Math.round(k * sr);
    for (let j = 0; j < w && s0 + j < n; j++) duck[s0 + j] = Math.min(duck[s0 + j]!, 0.35 + 0.65 * (j / w));
  }
  for (let i = 0; i < n; i++) {
    dry.l[i]! += bass.l[i]! * duck[i]! * 0.9;
    dry.r[i]! += bass.r[i]! * duck[i]! * 0.9;
  }
  const send = stereo(n);
  mixStereo(send, dry, 0.3);
  return finishStem(sr, dry, { reverb: send, reverbGain: 0.35 }, STEM_RMS_DB.battle);
}

function renderCritical(sr: number, seed: number): Stereo {
  const r = mulberry32(seed);
  const tail = Math.ceil(4 * sr);
  const n = Math.round(LOOP_SECONDS * sr) + tail;
  const dry = stereo(n);
  const wet = stereo(n);
  // 16th arpeggio: up-down over chord tones, filter rising for 4 bars then falling (seamless).
  const order = [0, 1, 2, 3, 4, 5, 4, 3, 2, 3, 4, 5, 4, 3, 2, 1];
  for (let b = 0; b < LOOP_BARS; b++) {
    const ch = PROGRESSION[b]!;
    for (let s = 0; s < 16; s++) {
      const t = b * BAR + (s * BEAT) / 4;
      const tri = 1 - Math.abs(((t / LOOP_SECONDS) * 2) % 2 - 1);
      const cutoff = 800 + 2600 * tri;
      const note = arpNote(sr, ch.arp[order[s]!]! + (s >= 8 ? 12 : 0), s % 4 === 0 ? 0.8 : 0.55, cutoff);
      mixPan(dry, note, Math.round(t * sr), 1, s % 2 ? 0.3 : -0.3);
      mixPan(wet, note, Math.round(t * sr), 0.5, 0);
    }
    // String tremolo: top two chord tones an octave up, 16th amplitude tremolo.
    const tremBuf = stereo(Math.ceil((BAR + 1.2) * sr));
    for (const m of ch.pad.slice(-2)) padNote(tremBuf, sr, 0, m + 12, BAR - 0.05, 0.42, { attack: 0.25, release: 0.9, cutoff: 4200 });
    for (let i = 0; i < tremBuf.l.length; i++) {
      const t = i / sr;
      const g = 0.6 + 0.4 * Math.cos((TAU * t) / (BEAT / 4));
      tremBuf.l[i]! *= g;
      tremBuf.r[i]! *= g;
    }
    mixStereo(dry, tremBuf, 1, Math.round(b * BAR * sr));
    mixStereo(wet, tremBuf, 0.8, Math.round(b * BAR * sr));
    // Tom fill into bars 4 and 8.
    if (b === 3 || b === 7) {
      [0, 0.5, 1, 1.25, 1.5, 1.75].forEach((o, k) => mixPan(dry, tom(sr, r, 150 - k * 14, 0.55 + k * 0.06), Math.round((b * BAR + BEAT * 2 + o * BEAT) * sr), 1, -0.5 + k * 0.2));
    }
  }
  // Crash swell on the downbeat.
  mixPan(wet, noiseHit(sr, r, { dur: 3.5, f: 6500, q: 0.7, attack: 0.004, decay: 1.1, hp: 3000, vel: 0.5 }), 0, 1, 0);
  mixPan(dry, kick(sr, r, 0.9, 90, 36), 0, 1, 0);
  return finishStem(sr, dry, { reverb: wet, reverbGain: 0.7 }, STEM_RMS_DB.critical);
}

export function renderStem(id: StemId, sr = MUSIC_SR, seed = 0x5f0e): Stereo {
  switch (id) {
    case 'explore': return renderExplore(sr, seed);
    case 'motif': return renderMotif(sr);
    case 'tension': return renderTension(sr, seed + 1);
    case 'battle': return renderBattle(sr, seed + 2);
    case 'critical': return renderCritical(sr, seed + 3);
  }
}

/** One ornament phrase (mono bell line with its own echo/room baked in). */
export function renderOrnament(index: number, sr = MUSIC_SR): Float32Array {
  const n = Math.ceil(ORNAMENT_SECONDS * sr);
  const dry = stereo(n);
  for (const [m, b, l] of ORNAMENTS[index]!) mixPan(dry, bellNote(sr, m, 0.7, 0.5 + l * 0.3, 0.8), Math.round(beatsToS(b) * sr), 1, 0);
  const rv = loopReverb(dry, sr, 0.8, 0.4, false);
  const out = new Float32Array(n);
  let pk = 0;
  for (let i = 0; i < n; i++) {
    const fade = Math.min(1, (n - i) / (sr * 0.6));
    out[i] = (dry.l[i]! + rv.l[i]! * 0.9 + rv.r[i]! * 0.3) * fade;
    pk = Math.max(pk, Math.abs(out[i]!));
  }
  const k = pk > 0 ? 0.6 / pk : 0;
  for (let i = 0; i < n; i++) out[i]! *= k;
  return out;
}

export type StingId = 'success' | 'failure';

/** End-of-contract stings in the score's own palette (pad + bell + organism pulse). */
export function renderSting(id: StingId, sr = MUSIC_SR, seed = 0x57a9): Stereo {
  const r = mulberry32(seed);
  const len = id === 'success' ? 7 : 6;
  const n = Math.ceil(len * sr);
  const dry = stereo(n);
  if (id === 'success') {
    // Rising motif in D major resolving to a wide D(add9) chord; the pulse carries on underneath.
    [[69, 0], [74, 0.22], [76, 0.44], [78, 0.66], [81, 0.95]].forEach(([m, t]) => mixPan(dry, bellNote(sr, m!, 0.8, 1.2), Math.round(t! * sr), 1, -0.1));
    for (const [m, v] of [[50, 0.8], [57, 0.8], [62, 0.7], [66, 0.7], [69, 0.55], [76, 0.4]] as const) padNote(dry, sr, 0.9, m, 4.2, v, { attack: 0.9, release: 1.8, cutoff: 2600 });
    mixPan(dry, subNote(sr, 38, 4, 0.6, 0.5, 1.5), Math.round(0.9 * sr), 1, 0);
    for (let i = 0; i < 3; i++) mixPan(dry, kick(sr, r, 0.55 - i * 0.12, 70, 34), Math.round((1.6 + i * 1.3) * sr), 1, 0);
  } else {
    // Suit power-down, a descending minor figure over B♭m → Dm, the network pulse continuing.
    mixPan(dry, noiseHit(sr, r, { dur: 1.3, f: 2400, q: 0.8, attack: 0.005, decay: 0.45, sweepTo: 180, vel: 0.35 }), 0, 1, 0);
    [[77, 0.4], [76, 0.85], [73, 1.3], [74, 1.9]].forEach(([m, t]) => mixPan(dry, bellNote(sr, m!, 0.75, 1.3, 0.7), Math.round(t! * sr), 1, 0.1));
    for (const m of [46, 53, 58, 61]) padNote(dry, sr, 0.35, m, 1.5, 0.7, { attack: 0.5, release: 1.2, cutoff: 1400 });
    for (const m of [50, 53, 57, 62]) padNote(dry, sr, 1.9, m, 2.4, 0.65, { attack: 0.6, release: 1.6, cutoff: 1100 });
    for (let i = 0; i < 3; i++) mixPan(dry, kick(sr, r, 0.6 - i * 0.12, 64, 32), Math.round((2 + i * 1.05) * sr), 1, 0);
  }
  const rv = loopReverb(dry, sr, 0.84, 0.3, false);
  mixStereo(dry, rv, 0.8);
  // Fade the last 0.8 s, normalise to −1 dBFS peak-ish via the RMS normaliser's ceiling.
  for (let i = 0; i < n; i++) {
    const f = Math.min(1, (n - i) / (sr * 0.8));
    dry.l[i]! *= f;
    dry.r[i]! *= f;
  }
  return normaliseStereo(dry, -17, 0.89);
}
