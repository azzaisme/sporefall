/**
 * Synth — pure, deterministic procedural sound rendering (spec §13: original synthetic sounds,
 * layered, no single repeated beep). Every recipe renders a mono Float32Array at a given sample
 * rate from a seed, so variations differ but are reproducible and testable in node.
 * Building blocks: noise (white), one-pole/biquad-ish filters, damped resonators (modal "metal" and
 * "glass" partials), exponential envelopes, sine sweeps. Output is normalised to a target peak.
 */
import { mulberry32 } from '../math/seededRandom';

export type Recipe = (sr: number, seed: number) => Float32Array;

const TAU = Math.PI * 2;

function buf(sr: number, seconds: number): Float32Array {
  return new Float32Array(Math.max(1, Math.ceil(sr * seconds)));
}

function env(t: number, attack: number, decay: number): number {
  if (t < 0) return 0;
  if (t < attack) return t / attack;
  return Math.exp(-(t - attack) / decay);
}

/** Add damped sine partials (modal resonator) starting at `start` seconds. */
function modes(out: Float32Array, sr: number, start: number, partials: readonly (readonly [freq: number, amp: number, decay: number])[], gain = 1): void {
  const s0 = Math.floor(start * sr);
  for (const [f, a, d] of partials) {
    const len = Math.min(out.length - s0, Math.ceil(d * 7 * sr));
    const w = (TAU * f) / sr;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      out[s0 + i]! += Math.sin(w * i) * a * gain * Math.exp(-t / d) * Math.min(1, i / (sr * 0.0006));
    }
  }
}

/** Filtered noise burst: band emphasis via a 2-pole resonant bandpass (RBJ-style). */
function noiseBurst(out: Float32Array, sr: number, rnd: () => number, o: { start: number; dur: number; attack: number; decay: number; gain: number; f: number; q: number; sweepTo?: number }): void {
  const s0 = Math.floor(o.start * sr);
  const len = Math.min(out.length - s0, Math.ceil(o.dur * sr));
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const f = o.sweepTo ? o.f * Math.pow(o.sweepTo / o.f, t / o.dur) : o.f;
    const w0 = (TAU * Math.min(f, sr * 0.45)) / sr;
    const alpha = Math.sin(w0) / (2 * o.q);
    const b0 = alpha, b2 = -alpha, a0 = 1 + alpha, a1 = -2 * Math.cos(w0), a2 = 1 - alpha;
    const x = rnd() * 2 - 1;
    const y = (b0 * x + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    out[s0 + i]! += y * o.gain * env(t, o.attack, o.decay);
  }
}

/** Sine with exponential pitch sweep (kick/thump body). */
function sweep(out: Float32Array, sr: number, o: { start: number; dur: number; f0: number; f1: number; attack: number; decay: number; gain: number; drive?: number }): void {
  const s0 = Math.floor(o.start * sr);
  const len = Math.min(out.length - s0, Math.ceil(o.dur * sr));
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const f = o.f0 * Math.pow(o.f1 / o.f0, Math.min(1, t / o.dur));
    ph += (TAU * f) / sr;
    let v = Math.sin(ph);
    if (o.drive) v = Math.tanh(v * o.drive) / Math.tanh(o.drive);
    out[s0 + i]! += v * o.gain * env(t, o.attack, o.decay);
  }
}

/** One-pole low-pass in place (cheap smoothing for tails). */
function lowpass(out: Float32Array, sr: number, cutoff: number): void {
  const a = 1 - Math.exp((-TAU * cutoff) / sr);
  let y = 0;
  for (let i = 0; i < out.length; i++) {
    y += (out[i]! - y) * a;
    out[i] = y;
  }
}

/** Normalise to `peak`, soft-clip safety, fade the last 4 ms (no clicks). */
export function finish(out: Float32Array, sr: number, peak = 0.9): Float32Array {
  let m = 0;
  for (let i = 0; i < out.length; i++) m = Math.max(m, Math.abs(out[i]!));
  const k = m > 0 ? peak / m : 0;
  const fade = Math.min(out.length, Math.ceil(sr * 0.004));
  for (let i = 0; i < out.length; i++) {
    let v = out[i]! * k;
    v = Math.tanh(v * 1.1) / Math.tanh(1.1);
    const tail = out.length - i;
    if (tail < fade) v *= tail / fade;
    out[i] = v;
  }
  return out;
}

// ---------------------------------------------------------------- recipes

/** Rivet Carbine: transient crack + mid "rivet" body + low thump + delayed mechanical clack + tail. */
export const carbineShot: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.34);
  const v = r();
  noiseBurst(o, sr, r, { start: 0, dur: 0.012, attack: 0.0004, decay: 0.003, gain: 1.4, f: 5200, q: 0.7 });
  noiseBurst(o, sr, r, { start: 0, dur: 0.12, attack: 0.001, decay: 0.022 + v * 0.008, gain: 1.6, f: 1500 + v * 500, q: 1.1, sweepTo: 700 });
  sweep(o, sr, { start: 0, dur: 0.12, f0: 190 + v * 30, f1: 52, attack: 0.001, decay: 0.035, gain: 0.95, drive: 2.2 });
  // Mechanical clack (bolt cycling) ~35 ms later: metal modes.
  const ck = 0.032 + r() * 0.008;
  modes(o, sr, ck, [[2650 + r() * 200, 0.32, 0.007], [4100 + r() * 300, 0.22, 0.005], [6900, 0.12, 0.003]]);
  noiseBurst(o, sr, r, { start: ck, dur: 0.02, attack: 0.0003, decay: 0.004, gain: 0.35, f: 3500, q: 2 });
  // Air tail.
  const tail = buf(sr, 0.34);
  noiseBurst(tail, sr, r, { start: 0.005, dur: 0.33, attack: 0.004, decay: 0.09, gain: 0.35, f: 600, q: 0.6 });
  lowpass(tail, sr, 1800);
  for (let i = 0; i < o.length; i++) o[i]! += tail[i]!;
  return finish(o, sr, 0.92);
};

/** Dry fire: hollow trigger click + tiny spring rattle. */
export const dryClick: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.12);
  modes(o, sr, 0, [[3300 + r() * 200, 0.5, 0.006], [5200, 0.3, 0.004], [1250, 0.25, 0.012]]);
  modes(o, sr, 0.022, [[2800, 0.18, 0.005], [4700, 0.12, 0.003]]);
  noiseBurst(o, sr, r, { start: 0, dur: 0.01, attack: 0.0002, decay: 0.002, gain: 0.4, f: 6000, q: 1 });
  return finish(o, sr, 0.6);
};

/** Reload phase 1: magazine release + slide out. */
export const reloadOut: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.3);
  modes(o, sr, 0, [[1800, 0.4, 0.01], [3100, 0.3, 0.006], [700, 0.3, 0.02]]);
  noiseBurst(o, sr, r, { start: 0.015, dur: 0.18, attack: 0.02, decay: 0.06, gain: 0.5, f: 2400, q: 1.5, sweepTo: 1200 });
  return finish(o, sr, 0.55);
};

/** Reload phase 2: magazine seated (thunk + latch click). */
export const reloadIn: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.25);
  sweep(o, sr, { start: 0, dur: 0.08, f0: 240, f1: 90, attack: 0.001, decay: 0.025, gain: 0.7 });
  noiseBurst(o, sr, r, { start: 0, dur: 0.05, attack: 0.0005, decay: 0.012, gain: 0.6, f: 900, q: 0.9 });
  modes(o, sr, 0.045, [[2900, 0.4, 0.008], [4600, 0.25, 0.005]]);
  return finish(o, sr, 0.65);
};

/** Reload phase 3: bolt rack (pull + release). */
export const reloadBolt: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.3);
  noiseBurst(o, sr, r, { start: 0, dur: 0.07, attack: 0.005, decay: 0.03, gain: 0.5, f: 3000, q: 2, sweepTo: 1800 });
  modes(o, sr, 0.06, [[2200, 0.45, 0.01], [3700, 0.3, 0.007], [900, 0.25, 0.02]]);
  modes(o, sr, 0.11, [[2500, 0.5, 0.012], [4300, 0.35, 0.006], [1100, 0.3, 0.025]]);
  return finish(o, sr, 0.7);
};

/** Weapon swap: cloth whoosh + holster click. */
export const swap: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.26);
  noiseBurst(o, sr, r, { start: 0, dur: 0.18, attack: 0.05, decay: 0.05, gain: 0.5, f: 800, q: 0.7, sweepTo: 1600 });
  modes(o, sr, 0.16, [[2000, 0.35, 0.008], [3400, 0.2, 0.005]]);
  return finish(o, sr, 0.5);
};

/**
 * Mining beam loop (exactly `seconds` long, seamless): detuned industrial hum with harmonic stack,
 * slow phasing, crackling filtered noise and a shimmering high partial. Every periodic component
 * completes an integer number of cycles in the loop; noise is cross-faded at the seam.
 */
export function miningLoop(sr: number, seed: number, seconds = 2): Float32Array {
  const r = mulberry32(seed);
  const n = Math.round(sr * seconds);
  const o = new Float32Array(n);
  const cyc = (f: number) => Math.round(f * seconds) / seconds; // snap to integer cycles
  const base = cyc(98);
  const harm = [1, 2, 3, 4, 5, 7];
  const amps = [0.5, 0.32, 0.2, 0.14, 0.09, 0.05];
  const det = cyc(base * 1.006);
  const trem = cyc(6);
  const shimmer = cyc(1568);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let v = 0;
    for (let k = 0; k < harm.length; k++) {
      v += Math.sin(TAU * base * harm[k]! * t) * amps[k]!;
      v += Math.sin(TAU * det * harm[k]! * t + k) * amps[k]! * 0.5;
    }
    v *= 0.8 + 0.2 * Math.sin(TAU * trem * t);
    v += Math.sin(TAU * shimmer * t) * 0.07 * (0.5 + 0.5 * Math.sin(TAU * cyc(3) * t));
    o[i] = v * 0.45;
  }
  // Crackle: band-passed noise with random grain bursts, rendered over 1.25× and wrapped with a crossfade.
  const extra = Math.round(sr * 0.25);
  const noise = new Float32Array(n + extra);
  noiseBurst(noise, sr, r, { start: 0, dur: (n + extra) / sr, attack: 0.001, decay: 1e9, gain: 0.35, f: 2600, q: 0.8 });
  let g = 0;
  for (let i = 0; i < noise.length; i++) {
    if (r() < 0.0009) g = 1;
    g *= 0.9993;
    noise[i]! *= 0.25 + g * 0.9;
  }
  for (let i = 0; i < n; i++) {
    let v = noise[i]!;
    if (i < extra) {
      const a = i / extra;
      v = noise[i]! * a + noise[n + i]! * (1 - a);
    }
    o[i]! += v;
  }
  return finish(o, sr, 0.6);
}

/** Mining surface sparks: a few sharp crackles. */
export const miningSparks: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.16);
  const n = 3 + Math.floor(r() * 3);
  for (let k = 0; k < n; k++) {
    const st = r() * 0.1;
    noiseBurst(o, sr, r, { start: st, dur: 0.02, attack: 0.0002, decay: 0.003 + r() * 0.003, gain: 0.6 + r() * 0.4, f: 4000 + r() * 3000, q: 1.2 });
    modes(o, sr, st, [[5000 + r() * 3000, 0.15, 0.004]]);
  }
  return finish(o, sr, 0.5);
};

/** Crystal fracture (damage stage): glassy crack with inharmonic ringing. */
export const crystalFracture: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.6);
  noiseBurst(o, sr, r, { start: 0, dur: 0.06, attack: 0.0003, decay: 0.012, gain: 1.0, f: 3800, q: 0.9 });
  const f0 = 1150 + r() * 250;
  modes(o, sr, 0.002, [[f0, 0.35, 0.09], [f0 * 2.76, 0.25, 0.05], [f0 * 5.4, 0.18, 0.03], [f0 * 8.9, 0.1, 0.02]]);
  // Secondary splinters.
  for (let k = 0; k < 3; k++) {
    const st = 0.02 + r() * 0.08;
    noiseBurst(o, sr, r, { start: st, dur: 0.02, attack: 0.0002, decay: 0.004, gain: 0.4, f: 5500 + r() * 2000, q: 2 });
  }
  return finish(o, sr, 0.75);
};

/** Final shatter: crystalline crash + bright musical chime (E major colour, original). */
export const shatterChime: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.6);
  noiseBurst(o, sr, r, { start: 0, dur: 0.35, attack: 0.0005, decay: 0.06, gain: 1.1, f: 4200, q: 0.6, sweepTo: 2600 });
  sweep(o, sr, { start: 0, dur: 0.18, f0: 160, f1: 60, attack: 0.001, decay: 0.05, gain: 0.6 });
  const notes = [659.25, 987.77, 1318.5, 1975.5];
  notes.forEach((f, i) => {
    const st = 0.015 + i * 0.035;
    modes(o, sr, st, [[f, 0.4, 0.45 - i * 0.05], [f * 2.001, 0.12, 0.25], [f * 3.0, 0.05, 0.12]], 0.9);
  });
  // Shimmer tail.
  const tail = buf(sr, 1.6);
  noiseBurst(tail, sr, r, { start: 0.05, dur: 1.4, attack: 0.05, decay: 0.35, gain: 0.12, f: 7000, q: 3 });
  for (let i = 0; i < o.length; i++) o[i]! += tail[i]!;
  return finish(o, sr, 0.85);
};

/** Pickup note (soft bell) at frequency `f` — the HUD ascends a short original motif. */
export function pickupNote(sr: number, seed: number, f: number): Float32Array {
  const r = mulberry32(seed);
  const o = buf(sr, 0.5);
  modes(o, sr, 0, [[f, 0.5, 0.16], [f * 2, 0.18, 0.08], [f * 3.01, 0.08, 0.05], [f * 0.5, 0.1, 0.12]]);
  noiseBurst(o, sr, r, { start: 0, dur: 0.015, attack: 0.0003, decay: 0.003, gain: 0.15, f: 8000, q: 1 });
  return finish(o, sr, 0.5);
}

/** Pickup motif: C-major pentatonic rising over two octaves (original sequence). */
export const PICKUP_MOTIF_HZ: readonly number[] = [783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0, 2093.0];

/** Bullet impact on rock: dull tick with grit. */
export const impactRock: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.12);
  noiseBurst(o, sr, r, { start: 0, dur: 0.08, attack: 0.0004, decay: 0.012, gain: 1, f: 1600 + r() * 600, q: 0.8 });
  sweep(o, sr, { start: 0, dur: 0.05, f0: 320, f1: 120, attack: 0.0005, decay: 0.012, gain: 0.5 });
  return finish(o, sr, 0.6);
};

/** Bullet impact on crystal: glassy tick. */
export const impactCrystal: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.2);
  noiseBurst(o, sr, r, { start: 0, dur: 0.03, attack: 0.0002, decay: 0.006, gain: 0.7, f: 5000, q: 1 });
  const f0 = 2100 + r() * 500;
  modes(o, sr, 0, [[f0, 0.3, 0.04], [f0 * 2.7, 0.15, 0.02]]);
  return finish(o, sr, 0.55);
};

/** HUD hit confirmation tick (UI bus priority). */
export const hitTick: Recipe = (sr) => {
  const o = buf(sr, 0.06);
  modes(o, sr, 0, [[2400, 0.4, 0.008], [3600, 0.2, 0.005]]);
  return finish(o, sr, 0.4);
};
