/**
 * Synth — pure, deterministic procedural sound rendering (spec §13: original synthetic sounds,
 * layered, no single repeated beep). Every recipe renders a mono Float32Array at a given sample
 * rate from a seed, so variations differ but are reproducible and testable in node.
 * Building blocks: noise (white), one-pole/biquad-ish filters, damped resonators (modal "metal" and
 * "glass" partials), exponential envelopes, sine sweeps. Output is normalised to a target peak.
 */
import { mulberry32 } from '../math/seededRandom';

export type Recipe = (sr: number, seed: number) => Float32Array;

export const TAU = Math.PI * 2;

export function buf(sr: number, seconds: number): Float32Array {
  return new Float32Array(Math.max(1, Math.ceil(sr * seconds)));
}

export function env(t: number, attack: number, decay: number): number {
  if (t < 0) return 0;
  if (t < attack) return t / attack;
  return Math.exp(-(t - attack) / decay);
}

/** Add damped sine partials (modal resonator) starting at `start` seconds. */
export function modes(out: Float32Array, sr: number, start: number, partials: readonly (readonly [freq: number, amp: number, decay: number])[], gain = 1): void {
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
export function noiseBurst(out: Float32Array, sr: number, rnd: () => number, o: { start: number; dur: number; attack: number; decay: number; gain: number; f: number; q: number; sweepTo?: number }): void {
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
export function sweep(out: Float32Array, sr: number, o: { start: number; dur: number; f0: number; f1: number; attack: number; decay: number; gain: number; drive?: number }): void {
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
export function lowpass(out: Float32Array, sr: number, cutoff: number): void {
  const a = 1 - Math.exp((-TAU * cutoff) / sr);
  let y = 0;
  for (let i = 0; i < out.length; i++) {
    y += (out[i]! - y) * a;
    out[i] = y;
  }
}

/**
 * Remove DC, normalise to `peak`, soft-clip safety, fade the last 4 ms (no clicks).
 * One-shots get a gentle DC-blocking high-pass (12 Hz, starts from rest so the onset stays at 0);
 * seamless loops get their mean subtracted instead (a filter would break the loop seam).
 */
export function finish(out: Float32Array, sr: number, peak = 0.9, loop = false): Float32Array {
  if (loop) {
    let mean = 0;
    for (let i = 0; i < out.length; i++) mean += out[i]!;
    mean /= Math.max(1, out.length);
    for (let i = 0; i < out.length; i++) out[i]! -= mean;
  } else {
    const a = Math.exp((-TAU * 12) / sr);
    let x1 = 0;
    let y1 = 0;
    for (let i = 0; i < out.length; i++) {
      const x = out[i]!;
      const y = x - x1 + a * y1;
      x1 = x;
      y1 = y;
      out[i] = y;
    }
  }
  let m = 0;
  for (let i = 0; i < out.length; i++) m = Math.max(m, Math.abs(out[i]!));
  const k = m > 0 ? peak / m : 0;
  const fade = Math.min(out.length, Math.ceil(sr * 0.004));
  for (let i = 0; i < out.length; i++) {
    let v = out[i]! * k;
    v = Math.tanh(v * 1.1) / Math.tanh(1.1);
    const tail = out.length - i;
    if (!loop && tail < fade) v *= tail / fade;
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
  return finish(o, sr, 0.6, true);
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
  // Fundamental stays in tune (the motif); the bell's overtone mix and ring vary per variation.
  modes(o, sr, 0, [[f, 0.5, 0.13 + r() * 0.06], [f * (2 + r() * 0.012), 0.12 + r() * 0.1, 0.06 + r() * 0.04], [f * (3 + r() * 0.03), 0.05 + r() * 0.06, 0.05], [f * 0.5, 0.06 + r() * 0.08, 0.12]]);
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
export const hitTick: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.07);
  const k = 0.97 + r() * 0.06;
  modes(o, sr, 0, [[2400 * k, 0.4, 0.008], [3600 * k, 0.22, 0.005], [5300 * k, 0.16, 0.004]]);
  noiseBurst(o, sr, r, { start: 0, dur: 0.008, attack: 0.0002, decay: 0.0015, gain: 0.3, f: 6500, q: 1.2 });
  return finish(o, sr, 0.55);
};

// ---------------------------------------------------------------- wildlife (chunk 05)

/** Mix `src` into `out` at `start` seconds with `gain` (used for echoes / layering). */
export function mixIn(out: Float32Array, src: Float32Array, sr: number, start: number, gain: number): void {
  const s0 = Math.floor(start * sr);
  for (let i = 0; i < src.length && s0 + i < out.length; i++) out[s0 + i]! += src[i]! * gain;
}

/** Rapid chitin clicks (count, spacing jitter). */
export function clicks(out: Float32Array, sr: number, r: () => number, start: number, count: number, spacing: number, f: number, gain: number): void {
  for (let k = 0; k < count; k++) {
    const st = start + k * spacing * (0.7 + r() * 0.6);
    modes(out, sr, st, [[f * (0.85 + r() * 0.3), 0.4 * gain, 0.004], [f * 1.7, 0.22 * gain, 0.003]]);
    noiseBurst(out, sr, r, { start: st, dur: 0.006, attack: 0.0002, decay: 0.0015, gain: 0.25 * gain, f: f * 1.4, q: 1.5 });
  }
}

/** Skitter burrowing out: rumble + gravel scrape + rising chitter. */
export const skitterSpawn: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.2);
  sweep(o, sr, { start: 0, dur: 1.1, f0: 62, f1: 38, attack: 0.25, decay: 0.45, gain: 0.7, drive: 1.6 });
  const grit = buf(sr, 1.2);
  noiseBurst(grit, sr, r, { start: 0, dur: 1.1, attack: 0.3, decay: 0.35, gain: 0.9, f: 850, q: 0.9 });
  for (let i = 0; i < grit.length; i++) grit[i]! *= 0.55 + 0.45 * Math.sin((i / sr) * TAU * 13);
  for (let i = 0; i < o.length; i++) o[i]! += grit[i]!;
  clicks(o, sr, r, 0.75, 7, 0.045, 3600, 0.9);
  return finish(o, sr, 0.8);
};

/** Skitter movement: a quick chitter of claws. */
export const skitterChitter: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.2);
  clicks(o, sr, r, 0, 3 + Math.floor(r() * 3), 0.03, 3000 + r() * 1500, 1);
  noiseBurst(o, sr, r, { start: 0, dur: 0.15, attack: 0.01, decay: 0.04, gain: 0.12, f: 1800, q: 1 });
  return finish(o, sr, 0.5);
};

/** Skitter telegraph: hiss + rising screech + rattle (clearly an attack warning). */
export const skitterTelegraph: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.5);
  noiseBurst(o, sr, r, { start: 0, dur: 0.45, attack: 0.15, decay: 0.12, gain: 0.7, f: 5200, q: 0.9, sweepTo: 6800 });
  sweep(o, sr, { start: 0.02, dur: 0.4, f0: 820, f1: 2300, attack: 0.18, decay: 0.12, gain: 0.45, drive: 3 });
  clicks(o, sr, r, 0.05, 8, 0.04, 2600, 0.6);
  return finish(o, sr, 0.75);
};

/** Skitter bite: sharp mandible snap + wet crunch. */
export const skitterBite: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.22);
  noiseBurst(o, sr, r, { start: 0, dur: 0.012, attack: 0.0002, decay: 0.002, gain: 1.2, f: 4500, q: 0.8 });
  modes(o, sr, 0, [[2500 + r() * 300, 0.45, 0.012], [4100, 0.3, 0.008], [1300, 0.25, 0.02]]);
  noiseBurst(o, sr, r, { start: 0.008, dur: 0.12, attack: 0.002, decay: 0.03, gain: 0.7, f: 600, q: 0.8, sweepTo: 300 });
  return finish(o, sr, 0.8);
};

/** Bullet into chitin + flesh. */
export const skitterHit: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.18);
  modes(o, sr, 0, [[1250 + r() * 400, 0.4, 0.01], [2100 + r() * 300, 0.25, 0.007]]);
  noiseBurst(o, sr, r, { start: 0, dur: 0.1, attack: 0.001, decay: 0.022, gain: 0.8, f: 700, q: 0.9, sweepTo: 350 });
  return finish(o, sr, 0.6);
};

/** Skitter death: crunch + descending squeal + spore puff. */
export const skitterDeath: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.95);
  noiseBurst(o, sr, r, { start: 0, dur: 0.1, attack: 0.001, decay: 0.03, gain: 1, f: 1400, q: 0.7 });
  modes(o, sr, 0, [[900, 0.4, 0.02], [1700, 0.3, 0.015]]);
  sweep(o, sr, { start: 0.03, dur: 0.5, f0: 1700, f1: 320, attack: 0.02, decay: 0.18, gain: 0.45, drive: 2.5 });
  noiseBurst(o, sr, r, { start: 0.15, dur: 0.75, attack: 0.1, decay: 0.22, gain: 0.45, f: 3000, q: 0.7 });
  return finish(o, sr, 0.8);
};

/** Sporeling emergence: wet bubbling bloom + breathy swell. */
export const sporelingSpawn: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.5);
  sweep(o, sr, { start: 0, dur: 1.3, f0: 48, f1: 92, attack: 0.4, decay: 0.5, gain: 0.6 });
  const bub = buf(sr, 1.5);
  noiseBurst(bub, sr, r, { start: 0, dur: 1.3, attack: 0.3, decay: 0.5, gain: 0.8, f: 520, q: 2.5, sweepTo: 900 });
  for (let i = 0; i < bub.length; i++) bub[i]! *= 0.4 + 0.6 * Math.max(0, Math.sin((i / sr) * TAU * (7 + 4 * (i / bub.length))));
  for (let i = 0; i < o.length; i++) o[i]! += bub[i]!;
  noiseBurst(o, sr, r, { start: 0.5, dur: 0.9, attack: 0.4, decay: 0.25, gain: 0.35, f: 1600, q: 0.6 });
  for (let k = 0; k < 6; k++) modes(o, sr, 0.2 + r() * 1.0, [[300 + r() * 500, 0.18, 0.03]]);
  return finish(o, sr, 0.75);
};

/** Sporeling footstep: soft heavy thud + creak. */
export const sporelingStep: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.25);
  sweep(o, sr, { start: 0, dur: 0.12, f0: 115 + r() * 20, f1: 48, attack: 0.002, decay: 0.04, gain: 0.8 });
  noiseBurst(o, sr, r, { start: 0, dur: 0.08, attack: 0.002, decay: 0.02, gain: 0.35, f: 400, q: 0.8 });
  modes(o, sr, 0.03, [[310 + r() * 80, 0.12, 0.04], [520, 0.08, 0.03]]);
  return finish(o, sr, 0.5);
};

/** Sporeling telegraph: gurgling inhale swelling upward. */
export const sporelingTelegraph: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.75);
  const n = buf(sr, 0.75);
  noiseBurst(n, sr, r, { start: 0, dur: 0.7, attack: 0.45, decay: 0.12, gain: 0.9, f: 420, q: 2, sweepTo: 1500 });
  for (let i = 0; i < n.length; i++) n[i]! *= 0.5 + 0.5 * Math.sin((i / sr) * TAU * (11 + 10 * (i / n.length)));
  for (let i = 0; i < o.length; i++) o[i]! += n[i]!;
  sweep(o, sr, { start: 0, dur: 0.68, f0: 170, f1: 330, attack: 0.45, decay: 0.1, gain: 0.4 });
  return finish(o, sr, 0.7);
};

/** Sporeling spit: the distinct launch hiss + pop + wet tail. */
export const sporelingSpit: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.55);
  noiseBurst(o, sr, r, { start: 0, dur: 0.35, attack: 0.004, decay: 0.08, gain: 1, f: 6000, q: 0.8, sweepTo: 2200 });
  sweep(o, sr, { start: 0, dur: 0.12, f0: 320, f1: 80, attack: 0.001, decay: 0.035, gain: 0.8, drive: 1.8 });
  noiseBurst(o, sr, r, { start: 0.04, dur: 0.4, attack: 0.02, decay: 0.1, gain: 0.3, f: 900, q: 1.2 });
  return finish(o, sr, 0.8);
};

/** Bullet into soft fungal flesh: wet thump. */
export const sporelingHit: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.2);
  sweep(o, sr, { start: 0, dur: 0.1, f0: 190 + r() * 30, f1: 70, attack: 0.001, decay: 0.03, gain: 0.8 });
  noiseBurst(o, sr, r, { start: 0, dur: 0.12, attack: 0.002, decay: 0.03, gain: 0.6, f: 750, q: 1.2, sweepTo: 400 });
  return finish(o, sr, 0.6);
};

/** Sporeling death: deflating groan, sac burst pop, long spore hiss. */
export const sporelingDeath: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.15);
  sweep(o, sr, { start: 0, dur: 0.7, f0: 170, f1: 55, attack: 0.03, decay: 0.3, gain: 0.6, drive: 2 });
  noiseBurst(o, sr, r, { start: 0.12, dur: 0.05, attack: 0.0005, decay: 0.012, gain: 1, f: 1800, q: 0.7 });
  sweep(o, sr, { start: 0.12, dur: 0.08, f0: 400, f1: 90, attack: 0.001, decay: 0.03, gain: 0.7 });
  noiseBurst(o, sr, r, { start: 0.16, dur: 0.95, attack: 0.08, decay: 0.3, gain: 0.5, f: 4200, q: 0.7 });
  return finish(o, sr, 0.8);
};

/** Spore projectile splash: wet splat + acid fizz. */
export const sporeImpact: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.45);
  noiseBurst(o, sr, r, { start: 0, dur: 0.08, attack: 0.001, decay: 0.02, gain: 0.9, f: 900, q: 0.8 });
  noiseBurst(o, sr, r, { start: 0.01, dur: 0.42, attack: 0.02, decay: 0.12, gain: 0.45, f: 5200, q: 1.2 });
  return finish(o, sr, 0.6);
};

/** Critical (weakspot) confirm: bright metallic ping over the hit. */
export const hitCrit: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.25);
  modes(o, sr, 0, [[2640, 0.4, 0.06], [3960, 0.28, 0.04], [5280, 0.18, 0.03]]);
  noiseBurst(o, sr, r, { start: 0, dur: 0.02, attack: 0.0003, decay: 0.004, gain: 0.5, f: 6000, q: 1 });
  return finish(o, sr, 0.55);
};

/** Armour deflect: inharmonic ping + ricochet whine (Bulwark shell in chunk 09). */
export const hitArmour: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.3);
  const k = 0.95 + r() * 0.1;
  modes(o, sr, 0, [[1900 * k, 0.4, 0.05], [4300 * k * (0.98 + r() * 0.04), 0.25, 0.035], [6100 * k, 0.15, 0.02]]);
  sweep(o, sr, { start: 0.01, dur: 0.18, f0: 3200 * k, f1: 1400 * k, attack: 0.002, decay: 0.06, gain: 0.25 });
  noiseBurst(o, sr, r, { start: 0, dur: 0.02, attack: 0.0003, decay: 0.004, gain: 0.4, f: 5000, q: 1 });
  return finish(o, sr, 0.55);
};

/** Kill confirm: low thunk + two-note rising chime. */
export const killConfirm: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.5);
  // Body thump and a short crunch vary per variation; the two-note chime stays in tune.
  sweep(o, sr, { start: 0, dur: 0.12, f0: 135 + r() * 35, f1: 50 + r() * 10, attack: 0.001, decay: 0.035 + r() * 0.015, gain: 0.7 });
  noiseBurst(o, sr, r, { start: 0, dur: 0.05, attack: 0.0005, decay: 0.01, gain: 0.25, f: 1800 + r() * 1400, q: 1.2 });
  modes(o, sr, 0.02, [[880, 0.3, 0.12], [1760, 0.08, 0.06]]);
  modes(o, sr, 0.085 + r() * 0.012, [[1318.5, 0.32, 0.16], [2637, 0.08, 0.07]]);
  return finish(o, sr, 0.6);
};

/** Shield absorbs a hit: electric crackle buzz. */
export const shieldHit: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.28);
  const n = buf(sr, 0.28);
  noiseBurst(n, sr, r, { start: 0, dur: 0.25, attack: 0.002, decay: 0.07, gain: 1, f: 3200, q: 1.5 });
  for (let i = 0; i < n.length; i++) n[i]! *= r() < 0.35 ? 1 : 0.2;
  for (let i = 0; i < o.length; i++) o[i]! += n[i]!;
  sweep(o, sr, { start: 0, dur: 0.22, f0: 130, f1: 110, attack: 0.002, decay: 0.07, gain: 0.5, drive: 4 });
  return finish(o, sr, 0.6);
};

/** Shield breaks: glassy electric shatter + falling sweep. */
export const shieldBreak: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.8);
  noiseBurst(o, sr, r, { start: 0, dur: 0.25, attack: 0.001, decay: 0.06, gain: 1, f: 4200, q: 0.7 });
  const f0 = 1500 + r() * 200;
  modes(o, sr, 0, [[f0, 0.3, 0.12], [f0 * 2.6, 0.2, 0.08], [f0 * 4.1, 0.12, 0.05]]);
  sweep(o, sr, { start: 0.02, dur: 0.6, f0: 1200, f1: 180, attack: 0.01, decay: 0.2, gain: 0.45, drive: 2 });
  return finish(o, sr, 0.75);
};

/** Shield regeneration starts: rising shimmer. */
export const shieldRegen: Recipe = (sr) => {
  const o = buf(sr, 0.85);
  sweep(o, sr, { start: 0, dur: 0.8, f0: 320, f1: 940, attack: 0.3, decay: 0.25, gain: 0.35 });
  sweep(o, sr, { start: 0.05, dur: 0.75, f0: 1280, f1: 2400, attack: 0.35, decay: 0.2, gain: 0.12 });
  return finish(o, sr, 0.45);
};

/** Health damage: dull body thud (felt, not seen). */
export const hpDamage: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.32);
  const v = r();
  sweep(o, sr, { start: 0, dur: 0.18, f0: 85 + v * 25, f1: 34 + v * 8, attack: 0.002, decay: 0.06 + r() * 0.025, gain: 1, drive: 1.3 + r() * 0.6 });
  noiseBurst(o, sr, r, { start: 0, dur: 0.12, attack: 0.002, decay: 0.03, gain: 0.5, f: 280 + r() * 120, q: 0.7 });
  // Suit-plate crack: a short bright crunch so damage reads on small speakers too.
  noiseBurst(o, sr, r, { start: 0.002, dur: 0.04, attack: 0.0004, decay: 0.008, gain: 0.22, f: 2400 + r() * 900, q: 1.1 });
  return finish(o, sr, 0.75);
};

/** Heal: soft warm major chord. */
export const heal: Recipe = (sr) => {
  const o = buf(sr, 0.8);
  modes(o, sr, 0, [[523.25, 0.3, 0.3], [1046.5, 0.06, 0.15]]);
  modes(o, sr, 0.05, [[659.25, 0.26, 0.28]]);
  modes(o, sr, 0.1, [[783.99, 0.24, 0.26], [1567.98, 0.05, 0.12]]);
  return finish(o, sr, 0.5);
};

/** Low-health heartbeat (two low thumps). */
export const heartbeat: Recipe = (sr) => {
  const o = buf(sr, 0.6);
  sweep(o, sr, { start: 0, dur: 0.12, f0: 72, f1: 42, attack: 0.004, decay: 0.045, gain: 1 });
  sweep(o, sr, { start: 0.22, dur: 0.1, f0: 64, f1: 40, attack: 0.004, decay: 0.04, gain: 0.7 });
  lowpass(o, sr, 400);
  return finish(o, sr, 0.7);
};

/** First-contact cue: a distant alien chitter-call with a long, echoing tail. */
export const threatCue: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.8);
  const call = buf(sr, 0.9);
  let ph = 0;
  for (let i = 0; i < call.length; i++) {
    const t = i / sr;
    const f = 1150 + 260 * Math.sin(TAU * 9 * t) + 300 * (t / 0.9);
    ph += (TAU * f) / sr;
    const gate = 0.5 + 0.5 * Math.sign(Math.sin(TAU * 16 * t));
    call[i] = Math.tanh(Math.sin(ph) * 2) * env(t, 0.05, 0.35) * (0.35 + 0.65 * gate);
  }
  noiseBurst(call, sr, r, { start: 0, dur: 0.8, attack: 0.05, decay: 0.3, gain: 0.25, f: 2500, q: 2 });
  lowpass(call, sr, 2600);
  mixIn(o, call, sr, 0, 1);
  mixIn(o, call, sr, 0.28, 0.45);
  mixIn(o, call, sr, 0.56, 0.22);
  mixIn(o, call, sr, 0.84, 0.1);
  return finish(o, sr, 0.7);
};

// ---------------------------------------------------------------- travel (chunk 07, spec §13 movement)

/** Launch swell: springcap "boing" thump + rising air swell + bright VANTA thruster hiss. */
export const launchSwell: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.6);
  // Springcap: low elastic thump with a wobbling pitch.
  const n = Math.ceil(0.5 * sr);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = 70 + 90 * Math.exp(-t / 0.08) + 14 * Math.sin(TAU * 11 * t) * Math.exp(-t / 0.15);
    ph += (TAU * f) / sr;
    o[i]! += Math.sin(ph) * 0.9 * env(t, 0.003, 0.16);
  }
  // Rising air swell (noise band sweeping up) and a thruster hiss.
  noiseBurst(o, sr, r, { start: 0.02, dur: 1.5, attack: 0.45, decay: 0.45, gain: 0.85, f: 260, q: 0.7, sweepTo: 2400 });
  noiseBurst(o, sr, r, { start: 0.05, dur: 0.9, attack: 0.03, decay: 0.22, gain: 0.35, f: 5200, q: 1.4, sweepTo: 3400 });
  sweep(o, sr, { start: 0.04, dur: 1.2, f0: 55, f1: 160, attack: 0.25, decay: 0.5, gain: 0.35 });
  return finish(o, sr, 0.85);
};

/** Flight rush loop (seamless, `seconds` long): layered wind bands with slow buffeting. */
export function flightRush(sr: number, seed: number, seconds = 2): Float32Array {
  const r = mulberry32(seed);
  const n = Math.round(sr * seconds);
  const extra = Math.round(sr * 0.3);
  const low = new Float32Array(n + extra);
  const high = new Float32Array(n + extra);
  noiseBurst(low, sr, r, { start: 0, dur: (n + extra) / sr, attack: 0.001, decay: 1e9, gain: 1, f: 380, q: 0.55 });
  noiseBurst(high, sr, r, { start: 0, dur: (n + extra) / sr, attack: 0.001, decay: 1e9, gain: 0.5, f: 2100, q: 0.9 });
  const o = new Float32Array(n);
  const cyc = (f: number) => Math.round(f * seconds) / seconds;
  const buff = cyc(1.5), flutter = cyc(7);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const a = i < extra ? i / extra : 1;
    const lo = i < extra ? low[i]! * a + low[n + i]! * (1 - a) : low[i]!;
    const hi = i < extra ? high[i]! * a + high[n + i]! * (1 - a) : high[i]!;
    const m = 0.75 + 0.25 * Math.sin(TAU * buff * t);
    o[i] = lo * m + hi * (0.6 + 0.4 * Math.sin(TAU * flutter * t + 1.3)) * 0.7 + Math.sin(TAU * cyc(48) * t) * 0.08;
  }
  return finish(o, sr, 0.55, true);
}

/** Capture rumble: sub rumble + gravel-like grain as the destination's gravity takes hold. */
export const captureRumble: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.1);
  sweep(o, sr, { start: 0, dur: 1.0, f0: 34, f1: 52, attack: 0.12, decay: 0.45, gain: 1, drive: 1.6 });
  noiseBurst(o, sr, r, { start: 0, dur: 1.0, attack: 0.15, decay: 0.35, gain: 0.7, f: 140, q: 0.6 });
  for (let k = 0; k < 9; k++) noiseBurst(o, sr, r, { start: r() * 0.8, dur: 0.05, attack: 0.002, decay: 0.012, gain: 0.25, f: 700 + r() * 600, q: 1.5 });
  return finish(o, sr, 0.8);
};

/** Landing impact: boot thump + dust hiss + suit servo settle. */
export const landingImpact: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.8);
  sweep(o, sr, { start: 0, dur: 0.16, f0: 120, f1: 42, attack: 0.001, decay: 0.07, gain: 1, drive: 2 });
  noiseBurst(o, sr, r, { start: 0, dur: 0.08, attack: 0.0005, decay: 0.02, gain: 0.8, f: 900, q: 0.8 });
  noiseBurst(o, sr, r, { start: 0.01, dur: 0.7, attack: 0.02, decay: 0.2, gain: 0.45, f: 1800, q: 0.6, sweepTo: 900 });
  modes(o, sr, 0.09, [[620 + r() * 40, 0.12, 0.05], [940, 0.08, 0.04]]);
  return finish(o, sr, 0.85);
};

/** Pad ready: soft VANTA targeting chirp (two rising notes) when a launch pad locks on. */
export const padReady: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.45);
  modes(o, sr, 0, [[880, 0.3, 0.06], [1760, 0.08, 0.04]]);
  modes(o, sr, 0.07, [[1318.5, 0.32, 0.12], [2637, 0.08, 0.06]]);
  noiseBurst(o, sr, r, { start: 0, dur: 0.03, attack: 0.001, decay: 0.006, gain: 0.08, f: 6000, q: 2 });
  return finish(o, sr, 0.5);
};

/** Launch denied / route cancelled: low double buzz. */
export const launchDenied: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.4);
  for (const st of [0, 0.16]) {
    const n = Math.ceil(0.12 * sr);
    const s0 = Math.floor(st * sr);
    for (let i = 0; i < n && s0 + i < o.length; i++) {
      const t = i / sr;
      const v = Math.sign(Math.sin(TAU * 146 * t)) * 0.4 + Math.sin(TAU * 73 * t) * 0.4;
      o[s0 + i]! += v * env(t, 0.004, 0.06);
    }
  }
  noiseBurst(o, sr, r, { start: 0, dur: 0.3, attack: 0.002, decay: 0.08, gain: 0.1, f: 1200, q: 1 });
  lowpass(o, sr, 2400);
  return finish(o, sr, 0.55);
};

// ---------------------------------------------------------------- chunk 08: weapons + terminal UI

/**
 * Scatter Drill: a heavy layered BOOM — sub-bass punch, wide low-mid blast body, rattling pellet
 * spray (many tiny bright grains spreading over ~60 ms), drill-motor whine-down and a rolling
 * outdoor tail. Much lower and wider than the carbine crack.
 */
export const scatterShot: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.9);
  const v = r();
  noiseBurst(o, sr, r, { start: 0, dur: 0.02, attack: 0.0004, decay: 0.005, gain: 1.6, f: 3600, q: 0.6 });
  sweep(o, sr, { start: 0, dur: 0.24, f0: 120 + v * 14, f1: 34, attack: 0.001, decay: 0.07, gain: 1.5, drive: 3 });
  noiseBurst(o, sr, r, { start: 0, dur: 0.3, attack: 0.001, decay: 0.05 + v * 0.01, gain: 1.9, f: 520, q: 0.7, sweepTo: 180 });
  noiseBurst(o, sr, r, { start: 0.002, dur: 0.16, attack: 0.001, decay: 0.03, gain: 1.0, f: 1400, q: 0.9, sweepTo: 600 });
  // Pellet spray: grains scattered over the first ~60 ms.
  for (let k = 0; k < 14; k++) {
    const st = 0.004 + r() * 0.06;
    modes(o, sr, st, [[3800 + r() * 3000, 0.06, 0.003], [7200 + r() * 1500, 0.035, 0.002]]);
  }
  // Drill motor whine spinning down after the shot.
  const whine = buf(sr, 0.9);
  sweep(whine, sr, { start: 0.05, dur: 0.45, f0: 880, f1: 260, attack: 0.02, decay: 0.16, gain: 0.16 });
  sweep(whine, sr, { start: 0.05, dur: 0.45, f0: 1760, f1: 520, attack: 0.02, decay: 0.12, gain: 0.06 });
  for (let i = 0; i < o.length; i++) o[i]! += whine[i]!;
  // Mechanical drum index clack.
  modes(o, sr, 0.17 + r() * 0.02, [[1900, 0.3, 0.012], [3100, 0.2, 0.008], [640, 0.3, 0.03]]);
  const tail = buf(sr, 0.9);
  noiseBurst(tail, sr, r, { start: 0.01, dur: 0.85, attack: 0.01, decay: 0.22, gain: 0.55, f: 300, q: 0.5 });
  lowpass(tail, sr, 900);
  for (let i = 0; i < o.length; i++) o[i]! += tail[i]!;
  return finish(o, sr, 0.95);
};

/**
 * Arc Driver: capacitor whump + electric CRACKLE — a sharp snap, a buzzing arc (harsh square-ish
 * tone with random-rate crackle bursts), a rising zap sweep and an ozone fizz tail.
 */
export const arcShot: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.55);
  noiseBurst(o, sr, r, { start: 0, dur: 0.008, attack: 0.0002, decay: 0.0018, gain: 1.4, f: 7000, q: 0.8 });
  sweep(o, sr, { start: 0, dur: 0.1, f0: 160, f1: 60, attack: 0.001, decay: 0.03, gain: 0.8, drive: 2 });
  // Buzzing arc body (pulse wave with jittered pitch) + crackle grains.
  const n = Math.ceil(0.2 * sr);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = 118 + 40 * Math.sin(t * 90) + (r() - 0.5) * 60;
    ph += (TAU * f) / sr;
    const sq = Math.tanh(Math.sin(ph) * 6) * 0.35 + Math.sin(ph * 3.01) * 0.12;
    o[i]! += sq * env(t, 0.002, 0.06);
  }
  for (let k = 0; k < 26; k++) {
    const st = r() * 0.22;
    noiseBurst(o, sr, r, { start: st, dur: 0.006, attack: 0.0002, decay: 0.0015, gain: 0.55 * (1 - st * 3), f: 2500 + r() * 5000, q: 1.2 });
  }
  sweep(o, sr, { start: 0.004, dur: 0.12, f0: 700, f1: 3200, attack: 0.002, decay: 0.04, gain: 0.22 });
  const fizz = buf(sr, 0.55);
  noiseBurst(fizz, sr, r, { start: 0.04, dur: 0.48, attack: 0.02, decay: 0.12, gain: 0.3, f: 5200, q: 0.8 });
  for (let i = 0; i < o.length; i++) o[i]! += fizz[i]! * (0.6 + 0.4 * Math.sin((i / sr) * TAU * 37));
  return finish(o, sr, 0.9);
};

/** Arc chain jump: short bright zap (one per chained target, spatial). */
export const arcChain: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.22);
  for (let k = 0; k < 9; k++) {
    const st = r() * 0.08;
    noiseBurst(o, sr, r, { start: st, dur: 0.006, attack: 0.0002, decay: 0.0015, gain: 0.7, f: 3000 + r() * 4500, q: 1.4 });
  }
  sweep(o, sr, { start: 0, dur: 0.07, f0: 1800, f1: 4200, attack: 0.001, decay: 0.03, gain: 0.25 });
  noiseBurst(o, sr, r, { start: 0.01, dur: 0.2, attack: 0.005, decay: 0.05, gain: 0.2, f: 6000, q: 0.8 });
  return finish(o, sr, 0.7);
};

/** Scatter reload 1: drum unlatches and swings out (heavy ratchet + hinge). */
export const scatterOpen: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.35);
  for (let k = 0; k < 5; k++) modes(o, sr, k * 0.022, [[1500 + k * 60, 0.3, 0.008], [2700, 0.18, 0.005]]);
  noiseBurst(o, sr, r, { start: 0.08, dur: 0.2, attack: 0.02, decay: 0.06, gain: 0.45, f: 900, q: 1.2, sweepTo: 600 });
  modes(o, sr, 0.24, [[520, 0.4, 0.03], [1300, 0.25, 0.015]]);
  return finish(o, sr, 0.6);
};

/** Scatter reload 2: shells pushed into the drum (two quick thunks with brass ring). */
export const shellIn: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.3);
  for (const st of [0, 0.11]) {
    sweep(o, sr, { start: st, dur: 0.05, f0: 300, f1: 140, attack: 0.001, decay: 0.015, gain: 0.5 });
    modes(o, sr, st + 0.003, [[3300 + r() * 200, 0.22, 0.02], [5200, 0.12, 0.012]]);
  }
  return finish(o, sr, 0.6);
};

/** Scatter reload 3: drum slams home + drill spin-up chirp. */
export const scatterClose: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.4);
  sweep(o, sr, { start: 0, dur: 0.07, f0: 220, f1: 80, attack: 0.001, decay: 0.025, gain: 0.8 });
  modes(o, sr, 0, [[1100, 0.35, 0.02], [2400, 0.25, 0.01]]);
  noiseBurst(o, sr, r, { start: 0, dur: 0.03, attack: 0.0005, decay: 0.008, gain: 0.5, f: 1600, q: 1 });
  sweep(o, sr, { start: 0.08, dur: 0.25, f0: 300, f1: 1100, attack: 0.03, decay: 0.12, gain: 0.18 });
  return finish(o, sr, 0.7);
};

/** Arc reload 1: spent capacitor cell ejects (hiss + latch). */
export const cellOut: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.4);
  modes(o, sr, 0, [[2100, 0.35, 0.01], [3600, 0.2, 0.006]]);
  noiseBurst(o, sr, r, { start: 0.01, dur: 0.3, attack: 0.005, decay: 0.09, gain: 0.5, f: 4200, q: 0.9, sweepTo: 2000 });
  return finish(o, sr, 0.55);
};

/** Arc reload 2: fresh cell seated (thunk + click). */
export const cellIn: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.25);
  sweep(o, sr, { start: 0, dur: 0.06, f0: 260, f1: 110, attack: 0.001, decay: 0.02, gain: 0.6 });
  modes(o, sr, 0.04, [[2600, 0.4, 0.008], [4100, 0.22, 0.005]]);
  noiseBurst(o, sr, r, { start: 0, dur: 0.04, attack: 0.0005, decay: 0.01, gain: 0.35, f: 1200, q: 1 });
  return finish(o, sr, 0.6);
};

/** Arc reload 3: capacitor charge-up whine with a ready ping. */
export const arcCharge: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.5);
  sweep(o, sr, { start: 0, dur: 0.32, f0: 400, f1: 2400, attack: 0.08, decay: 0.2, gain: 0.3 });
  sweep(o, sr, { start: 0, dur: 0.32, f0: 800, f1: 4800, attack: 0.08, decay: 0.15, gain: 0.1 });
  modes(o, sr, 0.3, [[2637, 0.3, 0.06], [3951, 0.15, 0.04]]);
  noiseBurst(o, sr, r, { start: 0.25, dur: 0.05, attack: 0.001, decay: 0.01, gain: 0.2, f: 6500, q: 1.5 });
  return finish(o, sr, 0.55);
};

/** Upgrade purchase: VANTA register — mechanical latch, rising two-note confirm and a shimmer. */
export const upgradeBuy: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.7);
  modes(o, sr, 0, [[1800, 0.3, 0.01], [3000, 0.18, 0.006]]);
  modes(o, sr, 0.04, [[659.3, 0.35, 0.12], [1318.5, 0.12, 0.08]]);
  modes(o, sr, 0.13, [[987.8, 0.4, 0.22], [1975.5, 0.14, 0.12], [2963, 0.06, 0.08]]);
  noiseBurst(o, sr, r, { start: 0.12, dur: 0.4, attack: 0.03, decay: 0.12, gain: 0.08, f: 7000, q: 2 });
  sweep(o, sr, { start: 0, dur: 0.06, f0: 180, f1: 90, attack: 0.001, decay: 0.02, gain: 0.3 });
  return finish(o, sr, 0.6);
};

/** Unaffordable / unavailable: muted double thud + low buzz (clearly negative, not harsh). */
export const upgradeDenied: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.35);
  for (const st of [0, 0.1]) {
    sweep(o, sr, { start: st, dur: 0.06, f0: 180, f1: 120, attack: 0.002, decay: 0.03, gain: 0.5 });
    modes(o, sr, st, [[233, 0.25, 0.05], [311, 0.12, 0.04]]);
  }
  noiseBurst(o, sr, r, { start: 0, dur: 0.2, attack: 0.002, decay: 0.05, gain: 0.08, f: 900, q: 1 });
  return finish(o, sr, 0.5);
};

/** Menu focus / tab tick: tiny soft click. */
export const uiFocus: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.08);
  modes(o, sr, 0, [[2400 + r() * 100, 0.3, 0.008], [4800, 0.1, 0.004]]);
  return finish(o, sr, 0.3);
};

// ---------------------------------------------------------------- chunk 09: late wildlife, environment, hostility

/** Leaper burrows out: short scrabble + a springy twang. */
export const leaperSpawn: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.9);
  noiseBurst(o, sr, r, { start: 0, dur: 0.6, attack: 0.15, decay: 0.2, gain: 0.7, f: 1100, q: 0.9 });
  clicks(o, sr, r, 0.2, 6, 0.05, 3300, 0.8);
  sweep(o, sr, { start: 0.45, dur: 0.35, f0: 260, f1: 520, attack: 0.005, decay: 0.12, gain: 0.45, drive: 2 });
  return finish(o, sr, 0.85);
};

/** Leaper footfall: light double tick. */
export const leaperStep: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.12);
  clicks(o, sr, r, 0, 2, 0.035, 2600 + r() * 600, 0.9);
  return finish(o, sr, 0.6);
};

/** Leaper crouch: coil creak under tension rising in pitch + magenta crest rattle. */
export const leaperTelegraph: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.7);
  sweep(o, sr, { start: 0, dur: 0.65, f0: 180, f1: 640, attack: 0.4, decay: 0.15, gain: 0.55, drive: 3.5 });
  for (let i = 0; i < 9; i++) modes(o, sr, i * 0.07, [[900 + i * 120, 0.12, 0.02], [1900 + i * 200, 0.06, 0.012]]);
  noiseBurst(o, sr, r, { start: 0.1, dur: 0.55, attack: 0.3, decay: 0.12, gain: 0.25, f: 4200, q: 3, sweepTo: 7000 });
  return finish(o, sr, 0.85);
};

/** Leaper launch: air whoosh. */
export const leaperPounce: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.6);
  noiseBurst(o, sr, r, { start: 0, dur: 0.55, attack: 0.04, decay: 0.18, gain: 0.9, f: 700, q: 0.8, sweepTo: 2600 });
  sweep(o, sr, { start: 0, dur: 0.12, f0: 140, f1: 60, attack: 0.002, decay: 0.04, gain: 0.6 });
  return finish(o, sr, 0.8);
};

/** Leaper landing shock: heavy thump + ground crack. */
export const leaperLand: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.6);
  sweep(o, sr, { start: 0, dur: 0.3, f0: 120, f1: 40, attack: 0.002, decay: 0.09, gain: 1, drive: 2 });
  noiseBurst(o, sr, r, { start: 0, dur: 0.4, attack: 0.002, decay: 0.08, gain: 0.8, f: 600, q: 0.8, sweepTo: 250 });
  modes(o, sr, 0.01, [[1600 + r() * 300, 0.2, 0.02], [2700, 0.12, 0.012]]);
  return finish(o, sr, 0.9);
};

export const leaperHit: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.2);
  noiseBurst(o, sr, r, { start: 0, dur: 0.12, attack: 0.001, decay: 0.03, gain: 0.8, f: 1400, q: 1.1, sweepTo: 800 });
  modes(o, sr, 0, [[1700 + r() * 300, 0.3, 0.015], [3100, 0.15, 0.01]]);
  return finish(o, sr, 0.75);
};

export const leaperDeath: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.0);
  sweep(o, sr, { start: 0, dur: 0.6, f0: 900, f1: 180, attack: 0.01, decay: 0.25, gain: 0.5, drive: 2.5 });
  noiseBurst(o, sr, r, { start: 0.05, dur: 0.9, attack: 0.05, decay: 0.3, gain: 0.5, f: 2800, q: 0.7 });
  clicks(o, sr, r, 0.1, 5, 0.06, 2400, 0.6);
  return finish(o, sr, 0.85);
};

/** Bulwark emerging: grinding shell plates + deep groan. */
export const bulwarkSpawn: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.5);
  sweep(o, sr, { start: 0, dur: 1.4, f0: 48, f1: 34, attack: 0.3, decay: 0.6, gain: 0.8, drive: 2 });
  noiseBurst(o, sr, r, { start: 0.1, dur: 1.3, attack: 0.4, decay: 0.4, gain: 0.7, f: 420, q: 1.5 });
  for (let i = 0; i < 5; i++) modes(o, sr, 0.3 + i * 0.2, [[320 + r() * 80, 0.25, 0.06], [710, 0.12, 0.04]]);
  return finish(o, sr, 0.9);
};

/** Bulwark footfall: heavy thud. */
export const bulwarkStep: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.25);
  sweep(o, sr, { start: 0, dur: 0.2, f0: 85 + r() * 10, f1: 40, attack: 0.003, decay: 0.06, gain: 0.9 });
  noiseBurst(o, sr, r, { start: 0, dur: 0.15, attack: 0.003, decay: 0.04, gain: 0.3, f: 300, q: 0.8 });
  return finish(o, sr, 0.7);
};

/** Bulwark windup: low growl + scraping dig-in, rising. */
export const bulwarkTelegraph: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.0);
  sweep(o, sr, { start: 0, dur: 0.95, f0: 70, f1: 120, attack: 0.5, decay: 0.2, gain: 0.8, drive: 3 });
  noiseBurst(o, sr, r, { start: 0, dur: 0.95, attack: 0.5, decay: 0.15, gain: 0.6, f: 650, q: 1.2, sweepTo: 1400 });
  clicks(o, sr, r, 0.1, 8, 0.09, 1200, 0.5);
  return finish(o, sr, 0.9);
};

/** Bulwark charge: rumbling rush. */
export const bulwarkCharge: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.1);
  sweep(o, sr, { start: 0, dur: 1.0, f0: 60, f1: 48, attack: 0.03, decay: 0.5, gain: 0.8, drive: 2.5 });
  noiseBurst(o, sr, r, { start: 0, dur: 1.0, attack: 0.05, decay: 0.45, gain: 0.8, f: 380, q: 0.7 });
  for (let i = 0; i < 8; i++) sweep(o, sr, { start: i * 0.12, dur: 0.1, f0: 90, f1: 45, attack: 0.002, decay: 0.03, gain: 0.5 });
  return finish(o, sr, 0.9);
};

/** Bulwark hits an obstacle: armour clang + crunch (the stun). */
export const bulwarkImpact: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.9);
  sweep(o, sr, { start: 0, dur: 0.25, f0: 150, f1: 45, attack: 0.001, decay: 0.08, gain: 1, drive: 2 });
  modes(o, sr, 0, [[420 + r() * 40, 0.4, 0.18], [980, 0.3, 0.12], [1730, 0.2, 0.08], [2600, 0.12, 0.05]]);
  noiseBurst(o, sr, r, { start: 0, dur: 0.5, attack: 0.001, decay: 0.1, gain: 0.7, f: 900, q: 0.7, sweepTo: 300 });
  return finish(o, sr, 0.95);
};

export const bulwarkHit: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.25);
  noiseBurst(o, sr, r, { start: 0, dur: 0.15, attack: 0.001, decay: 0.04, gain: 0.9, f: 650, q: 0.9, sweepTo: 350 });
  sweep(o, sr, { start: 0, dur: 0.1, f0: 140, f1: 70, attack: 0.001, decay: 0.03, gain: 0.5 });
  return finish(o, sr, 0.75);
};

export const bulwarkDeath: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.4);
  sweep(o, sr, { start: 0, dur: 1.2, f0: 110, f1: 32, attack: 0.02, decay: 0.5, gain: 0.8, drive: 2 });
  modes(o, sr, 0.15, [[360, 0.3, 0.2], [800, 0.2, 0.12]]);
  noiseBurst(o, sr, r, { start: 0.2, dur: 1.1, attack: 0.1, decay: 0.4, gain: 0.5, f: 2000, q: 0.6 });
  return finish(o, sr, 0.9);
};

/** Nodekeeper erupting from the ground: deep roar, roots tearing, luminous swell. */
export const nodekeeperSpawn: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 2.0);
  sweep(o, sr, { start: 0, dur: 1.9, f0: 36, f1: 52, attack: 0.5, decay: 0.8, gain: 0.9, drive: 2.5 });
  noiseBurst(o, sr, r, { start: 0, dur: 1.8, attack: 0.6, decay: 0.5, gain: 0.7, f: 300, q: 1.2, sweepTo: 900 });
  for (let i = 0; i < 6; i++) modes(o, sr, 0.4 + i * 0.18, [[200 + r() * 60, 0.25, 0.1], [460, 0.12, 0.06]]);
  sweep(o, sr, { start: 1.0, dur: 0.9, f0: 300, f1: 900, attack: 0.4, decay: 0.3, gain: 0.25 });
  // Elite signature: the luminous crown wakes — a bright, slightly detuned tritone shimmer + crackle.
  tone(o, sr, 0.9, 1.05, 739.99, 0.16, 0.35, 0.4, 0.008);
  tone(o, sr, 0.95, 1.0, 1046.5, 0.12, 0.35, 0.4, 0.01);
  tone(o, sr, 1.0, 0.95, 1479.98, 0.08, 0.3, 0.35, 0.012);
  noiseBurst(o, sr, r, { start: 1.1, dur: 0.85, attack: 0.25, decay: 0.3, gain: 0.25, f: 5200, q: 2.5 });
  return finish(o, sr, 0.95);
};

/** Nodekeeper root step: woody creak. */
export const nodekeeperStep: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.35);
  modes(o, sr, 0, [[180 + r() * 40, 0.35, 0.06], [390, 0.2, 0.04], [820, 0.1, 0.02]]);
  noiseBurst(o, sr, r, { start: 0, dur: 0.25, attack: 0.02, decay: 0.06, gain: 0.3, f: 500, q: 2 });
  return finish(o, sr, 0.65);
};

/** Wave windup: deep charging hum, swelling. */
export const nodeWaveTell: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.2);
  sweep(o, sr, { start: 0, dur: 1.1, f0: 45, f1: 95, attack: 0.9, decay: 0.15, gain: 0.9, drive: 3 });
  sweep(o, sr, { start: 0, dur: 1.1, f0: 220, f1: 470, attack: 0.9, decay: 0.15, gain: 0.25 });
  noiseBurst(o, sr, r, { start: 0.3, dur: 0.8, attack: 0.6, decay: 0.1, gain: 0.3, f: 1200, q: 2 });
  return finish(o, sr, 0.9);
};

/** Wave release: ground slam boom + rolling sweep outward. */
export const nodeWave: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.4);
  sweep(o, sr, { start: 0, dur: 0.5, f0: 110, f1: 30, attack: 0.002, decay: 0.2, gain: 1, drive: 2.5 });
  noiseBurst(o, sr, r, { start: 0, dur: 1.3, attack: 0.01, decay: 0.45, gain: 0.7, f: 500, q: 0.7, sweepTo: 180 });
  noiseBurst(o, sr, r, { start: 0.05, dur: 1.0, attack: 0.05, decay: 0.35, gain: 0.3, f: 2500, q: 1.5, sweepTo: 900 });
  return finish(o, sr, 0.95);
};

/** Fan windup: long inhale hiss through the crown pores. */
export const nodeFanTell: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.95);
  noiseBurst(o, sr, r, { start: 0, dur: 0.9, attack: 0.7, decay: 0.1, gain: 0.8, f: 1500, q: 1.5, sweepTo: 4200 });
  sweep(o, sr, { start: 0.2, dur: 0.7, f0: 300, f1: 760, attack: 0.5, decay: 0.1, gain: 0.3 });
  return finish(o, sr, 0.85);
};

/** Fan release: five staggered spore puffs. */
export const nodeFan: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.8);
  for (let i = 0; i < 5; i++) {
    const st = i * 0.04 + r() * 0.01;
    noiseBurst(o, sr, r, { start: st, dur: 0.35, attack: 0.004, decay: 0.08, gain: 0.7, f: 900 + i * 180, q: 1.2, sweepTo: 2600 });
    sweep(o, sr, { start: st, dur: 0.1, f0: 260 + i * 20, f1: 120, attack: 0.002, decay: 0.03, gain: 0.35 });
  }
  return finish(o, sr, 0.9);
};

/** Root windup: roots grinding into the ground. */
export const nodeRootTell: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.2);
  sweep(o, sr, { start: 0, dur: 1.1, f0: 42, f1: 36, attack: 0.3, decay: 0.5, gain: 0.8, drive: 2 });
  noiseBurst(o, sr, r, { start: 0, dur: 1.1, attack: 0.3, decay: 0.4, gain: 0.7, f: 260, q: 1.4 });
  for (let i = 0; i < 7; i++) modes(o, sr, 0.1 + i * 0.14, [[150 + r() * 50, 0.2, 0.07], [330, 0.1, 0.04]]);
  return finish(o, sr, 0.9);
};

/** Summon: burrowing chitter swarm cue. */
export const nodeSummon: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.9);
  noiseBurst(o, sr, r, { start: 0, dur: 0.7, attack: 0.1, decay: 0.25, gain: 0.6, f: 850, q: 0.9 });
  clicks(o, sr, r, 0.1, 12, 0.05, 3400, 0.8);
  sweep(o, sr, { start: 0, dur: 0.5, f0: 70, f1: 45, attack: 0.05, decay: 0.2, gain: 0.5 });
  return finish(o, sr, 0.85);
};

/** Enrage: roar with a bright harmonic shriek. */
export const nodeEnrage: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.3);
  sweep(o, sr, { start: 0, dur: 1.2, f0: 90, f1: 60, attack: 0.1, decay: 0.5, gain: 0.9, drive: 4 });
  sweep(o, sr, { start: 0.05, dur: 1.0, f0: 700, f1: 1300, attack: 0.2, decay: 0.35, gain: 0.3, drive: 2 });
  noiseBurst(o, sr, r, { start: 0, dur: 1.2, attack: 0.1, decay: 0.4, gain: 0.5, f: 1800, q: 0.8 });
  return finish(o, sr, 0.95);
};

export const nodekeeperHit: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.3);
  modes(o, sr, 0, [[240 + r() * 40, 0.4, 0.05], [610, 0.2, 0.03]]);
  noiseBurst(o, sr, r, { start: 0, dur: 0.2, attack: 0.001, decay: 0.05, gain: 0.6, f: 900, q: 1, sweepTo: 400 });
  return finish(o, sr, 0.75);
};

/** Nodekeeper death: collapsing roar, crystalline release of the core. */
export const nodekeeperDeath: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 2.2);
  sweep(o, sr, { start: 0, dur: 1.8, f0: 120, f1: 28, attack: 0.05, decay: 0.8, gain: 0.9, drive: 2.5 });
  noiseBurst(o, sr, r, { start: 0, dur: 2.0, attack: 0.1, decay: 0.7, gain: 0.6, f: 600, q: 0.7, sweepTo: 200 });
  modes(o, sr, 0.4, [[1320, 0.3, 0.5], [1980, 0.2, 0.4], [2640, 0.15, 0.3], [3520, 0.1, 0.2]]);
  return finish(o, sr, 0.95);
};

/** Spore pod rupturing (warning): wet tear + rising hiss. */
export const podRupture: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.4);
  noiseBurst(o, sr, r, { start: 0, dur: 0.35, attack: 0.002, decay: 0.12, gain: 0.8, f: 1200, q: 1.6, sweepTo: 4200 });
  sweep(o, sr, { start: 0, dur: 0.12, f0: 300, f1: 120, attack: 0.002, decay: 0.04, gain: 0.5 });
  return finish(o, sr, 0.8);
};

/** Spore pod blast: low boom + wet burst + spore hiss tail. */
export const podBlast: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.2);
  sweep(o, sr, { start: 0, dur: 0.45, f0: 140, f1: 35, attack: 0.001, decay: 0.15, gain: 1, drive: 3 });
  noiseBurst(o, sr, r, { start: 0, dur: 0.6, attack: 0.001, decay: 0.12, gain: 1, f: 800, q: 0.6, sweepTo: 300 });
  noiseBurst(o, sr, r, { start: 0.05, dur: 1.1, attack: 0.05, decay: 0.4, gain: 0.35, f: 4500, q: 0.8 });
  return finish(o, sr, 0.95);
};

/** Vein node severed: fibrous snap, organic tear, descending moan. */
export const veinSever: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.3);
  modes(o, sr, 0, [[2100 + r() * 200, 0.4, 0.02], [3400, 0.25, 0.012]]);
  noiseBurst(o, sr, r, { start: 0, dur: 0.4, attack: 0.002, decay: 0.1, gain: 0.8, f: 1500, q: 1, sweepTo: 500 });
  sweep(o, sr, { start: 0.05, dur: 1.2, f0: 320, f1: 80, attack: 0.05, decay: 0.45, gain: 0.5, drive: 2 });
  return finish(o, sr, 0.9);
};

/** Hazard pool forming: bubbling fizz (warning). */
export const hazardForm: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.7);
  for (let i = 0; i < 10; i++) modes(o, sr, i * 0.05 + r() * 0.02, [[600 + r() * 900, 0.15, 0.015]]);
  noiseBurst(o, sr, r, { start: 0, dur: 0.6, attack: 0.05, decay: 0.2, gain: 0.4, f: 3000, q: 1.2 });
  return finish(o, sr, 0.7);
};

/** Standing in a pool: acid sizzle tick. */
export const hazardTick: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.3);
  noiseBurst(o, sr, r, { start: 0, dur: 0.28, attack: 0.005, decay: 0.08, gain: 0.8, f: 5200, q: 1.5, sweepTo: 3000 });
  modes(o, sr, 0, [[700, 0.2, 0.03]]);
  return finish(o, sr, 0.75);
};

/** Local alarm rising a band: two-tone organic warning (pitch up). */
export const alarmRise: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.9);
  modes(o, sr, 0, [[392, 0.35, 0.18], [784, 0.12, 0.1]]);
  modes(o, sr, 0.22, [[523, 0.35, 0.22], [1046, 0.12, 0.12]]);
  noiseBurst(o, sr, r, { start: 0, dur: 0.6, attack: 0.1, decay: 0.2, gain: 0.15, f: 900, q: 3 });
  return finish(o, sr, 0.7);
};

/**
 * Global response (spec §8.4/§13 "network wake bass hit"): after the brief audio drop, a sub
 * hit and a slow bass throb (three swells) with a low shimmer.
 */
export const networkWake: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 4.2);
  sweep(o, sr, { start: 0, dur: 1.2, f0: 64, f1: 30, attack: 0.004, decay: 0.5, gain: 1, drive: 2 });
  for (let i = 0; i < 3; i++) sweep(o, sr, { start: 1.0 + i * 0.95, dur: 0.9, f0: 46, f1: 40, attack: 0.25, decay: 0.3, gain: 0.7 - i * 0.12, drive: 1.5 });
  noiseBurst(o, sr, r, { start: 0.2, dur: 3.6, attack: 1.2, decay: 1.2, gain: 0.12, f: 2600, q: 4, sweepTo: 1400 });
  return finish(o, sr, 0.95);
};

// ---------------------------------------------------------------- hearts / extraction / stings (chunk 10)

/** Plain sine partial with attack/decay envelope (musical tones for cues and stings). */
export function tone(out: Float32Array, sr: number, start: number, dur: number, f: number, gain: number, attack: number, decay: number, vibrato = 0): void {
  const s0 = Math.floor(start * sr);
  const len = Math.min(out.length - s0, Math.ceil(dur * sr));
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const fv = f * (1 + vibrato * Math.sin(t * TAU * 5.2));
    ph += (TAU * fv) / sr;
    // Soft square-ish body: fundamental + odd harmonics, gently.
    const v = Math.sin(ph) + 0.18 * Math.sin(ph * 3) + 0.06 * Math.sin(ph * 5);
    out[s0 + i]! += v * gain * env(t, attack, decay) * Math.min(1, (len - i) / (sr * 0.01));
  }
}

/** Tendril severed: wet organic snap, tearing fibres, falling squeal. */
export const tendrilCut: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.1);
  noiseBurst(o, sr, r, { start: 0, dur: 0.18, attack: 0.001, decay: 0.05, gain: 1, f: 1800, q: 0.9, sweepTo: 600 });
  for (let i = 0; i < 8; i++) noiseBurst(o, sr, r, { start: 0.03 + i * 0.035 + r() * 0.01, dur: 0.05, attack: 0.001, decay: 0.012, gain: 0.45, f: 2500 + r() * 1500, q: 4 });
  sweep(o, sr, { start: 0.02, dur: 0.9, f0: 900, f1: 210, attack: 0.01, decay: 0.3, gain: 0.35 });
  sweep(o, sr, { start: 0, dur: 0.4, f0: 110, f1: 45, attack: 0.002, decay: 0.12, gain: 0.7, drive: 2 });
  return finish(o, sr, 0.9);
};

/** Shield break / heart reveal: glassy membrane shatter over a deep organic exhale, then a bright reveal chord. */
export const heartReveal: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 2.6);
  noiseBurst(o, sr, r, { start: 0, dur: 0.5, attack: 0.001, decay: 0.12, gain: 0.9, f: 4200, q: 0.8, sweepTo: 1800 });
  for (let i = 0; i < 14; i++) modes(o, sr, r() * 0.35, [[2200 + r() * 3800, 0.18, 0.05 + r() * 0.08]]);
  sweep(o, sr, { start: 0, dur: 1.4, f0: 90, f1: 38, attack: 0.01, decay: 0.55, gain: 0.9, drive: 1.8 });
  // Reveal: open fifth + ninth on D, slow swell.
  tone(o, sr, 0.35, 2.2, 293.66, 0.18, 0.4, 0.8);
  tone(o, sr, 0.35, 2.2, 440, 0.14, 0.5, 0.8);
  tone(o, sr, 0.45, 2.1, 659.25, 0.08, 0.6, 0.7, 0.004);
  return finish(o, sr, 0.92);
};

/** Heart pulse (harvest): a huge low heartbeat (lub-dub) with a rising choir-like shimmer. */
export const heartPulse: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 3.2);
  for (const [t, g] of [[0, 1], [0.28, 0.75], [1.25, 0.6], [1.53, 0.45]] as const) sweep(o, sr, { start: t, dur: 0.45, f0: 72, f1: 34, attack: 0.004, decay: 0.16, gain: g, drive: 2.4 });
  tone(o, sr, 0.1, 2.8, 587.33, 0.1, 0.8, 1, 0.006);
  tone(o, sr, 0.25, 2.6, 880, 0.07, 0.9, 0.9, 0.006);
  tone(o, sr, 0.4, 2.4, 1174.66, 0.05, 1, 0.8, 0.006);
  noiseBurst(o, sr, r, { start: 0.1, dur: 2.6, attack: 0.9, decay: 0.8, gain: 0.08, f: 3200, q: 3, sweepTo: 5200 });
  return finish(o, sr, 0.95);
};

/** Harvest channel: a rising, building drone while E is held (2.2 s). */
export const harvestChannel: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 2.4);
  sweep(o, sr, { start: 0, dur: 2.3, f0: 180, f1: 720, attack: 1.8, decay: 0.6, gain: 0.5 });
  sweep(o, sr, { start: 0, dur: 2.3, f0: 270, f1: 1080, attack: 1.9, decay: 0.6, gain: 0.25 });
  noiseBurst(o, sr, r, { start: 0, dur: 2.3, attack: 1.6, decay: 0.8, gain: 0.25, f: 1200, q: 2, sweepTo: 5000 });
  return finish(o, sr, 0.7);
};

/** Wave start: an organic horn swell from the network + clicking burrows. */
export const waveStart: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.9);
  sweep(o, sr, { start: 0, dur: 1.6, f0: 98, f1: 146, attack: 0.35, decay: 0.6, gain: 0.8, drive: 2.6 });
  sweep(o, sr, { start: 0.05, dur: 1.5, f0: 147, f1: 220, attack: 0.4, decay: 0.55, gain: 0.35, drive: 2 });
  for (let i = 0; i < 10; i++) modes(o, sr, 0.5 + r() * 1.1, [[500 + r() * 800, 0.18, 0.02]]);
  noiseBurst(o, sr, r, { start: 0.2, dur: 1.4, attack: 0.4, decay: 0.5, gain: 0.2, f: 700, q: 1.5 });
  return finish(o, sr, 0.85);
};

/** Encounter start / abort: short descending (abort) or ascending (start) organic two-note figure. */
export const encounterStart: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.4);
  tone(o, sr, 0, 0.6, 220, 0.3, 0.02, 0.25);
  tone(o, sr, 0.18, 1.1, 329.63, 0.3, 0.02, 0.4);
  sweep(o, sr, { start: 0, dur: 0.6, f0: 80, f1: 40, attack: 0.005, decay: 0.2, gain: 0.6, drive: 2 });
  noiseBurst(o, sr, r, { start: 0, dur: 0.8, attack: 0.05, decay: 0.3, gain: 0.15, f: 1500, q: 2 });
  return finish(o, sr, 0.85);
};

export const abortHarvest: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.2);
  tone(o, sr, 0, 0.5, 329.63, 0.28, 0.01, 0.2);
  tone(o, sr, 0.16, 0.9, 207.65, 0.28, 0.01, 0.35);
  noiseBurst(o, sr, r, { start: 0, dur: 0.4, attack: 0.002, decay: 0.12, gain: 0.25, f: 900, q: 1.5, sweepTo: 300 });
  return finish(o, sr, 0.8);
};

/** Beacon start: VANTA radio handshake — data chirps, a carrier tone and a warm confirmation chord. */
export const beaconStart: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 2.4);
  for (let i = 0; i < 16; i++) tone(o, sr, i * 0.07, 0.05, 1200 + Math.floor(r() * 4) * 300, 0.12, 0.002, 0.02);
  sweep(o, sr, { start: 1.1, dur: 0.25, f0: 600, f1: 1400, attack: 0.01, decay: 0.08, gain: 0.25 });
  noiseBurst(o, sr, r, { start: 0, dur: 1.2, attack: 0.02, decay: 0.5, gain: 0.08, f: 2400, q: 0.8 });
  tone(o, sr, 1.25, 1.1, 392, 0.22, 0.04, 0.5);
  tone(o, sr, 1.25, 1.1, 493.88, 0.18, 0.04, 0.5);
  tone(o, sr, 1.25, 1.1, 587.33, 0.16, 0.04, 0.5);
  return finish(o, sr, 0.85);
};

/** Countdown warning: two short clean beeps (10 s / 5 s left). */
export const countdownWarn: Recipe = (sr) => {
  const o = buf(sr, 0.5);
  tone(o, sr, 0, 0.12, 1318.5, 0.4, 0.004, 0.05);
  tone(o, sr, 0.18, 0.14, 1318.5, 0.4, 0.004, 0.06);
  return finish(o, sr, 0.75);
};

/** Shuttle arrival: descending engine roar with thruster crackle and a heavy touchdown. */
export const shuttleArrival: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 3.4);
  noiseBurst(o, sr, r, { start: 0, dur: 3.0, attack: 1.2, decay: 0.7, gain: 0.7, f: 500, q: 0.6, sweepTo: 220 });
  sweep(o, sr, { start: 0, dur: 2.8, f0: 140, f1: 70, attack: 1.0, decay: 0.8, gain: 0.5, drive: 1.6 });
  for (let i = 0; i < 18; i++) noiseBurst(o, sr, r, { start: 0.6 + r() * 2.2, dur: 0.04, attack: 0.001, decay: 0.01, gain: 0.25, f: 3000 + r() * 2000, q: 3 });
  sweep(o, sr, { start: 2.75, dur: 0.6, f0: 90, f1: 32, attack: 0.002, decay: 0.2, gain: 1, drive: 2.5 });
  modes(o, sr, 2.78, [[180, 0.3, 0.12], [420, 0.15, 0.06]]);
  return finish(o, sr, 0.92);
};

/** Ramp opening: hydraulic hiss + latch clunks. */
export const rampOpen: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.4);
  noiseBurst(o, sr, r, { start: 0, dur: 0.5, attack: 0.01, decay: 0.15, gain: 0.6, f: 4500, q: 0.8, sweepTo: 2000 });
  modes(o, sr, 0.05, [[240, 0.4, 0.05], [620, 0.2, 0.03]]);
  sweep(o, sr, { start: 0.2, dur: 1.0, f0: 130, f1: 90, attack: 0.1, decay: 0.4, gain: 0.35 });
  modes(o, sr, 1.15, [[180, 0.5, 0.06], [480, 0.25, 0.03]]);
  return finish(o, sr, 0.8);
};

/** Shuttle launch: rising thruster roar into a fading departure. */
export const shuttleLaunch: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 4.5);
  noiseBurst(o, sr, r, { start: 0, dur: 4.3, attack: 0.5, decay: 1.6, gain: 0.8, f: 300, q: 0.5, sweepTo: 1400 });
  sweep(o, sr, { start: 0, dur: 4.2, f0: 60, f1: 170, attack: 0.4, decay: 1.4, gain: 0.6, drive: 2 });
  sweep(o, sr, { start: 0.1, dur: 4, f0: 400, f1: 1600, attack: 0.8, decay: 1.2, gain: 0.12 });
  return finish(o, sr, 0.92);
};
