/**
 * SynthWorld — procedural movement, ambience and UI cues added in chunk 12 (spec §13 rows
 * Ambience, Movement, Rewards/UI). Same conventions as `Synth`: pure, seeded, mono Float32Array,
 * layered (never one oscillator), DC-free, normalised by `finish`.
 *  - Footsteps per surface family (5 variations each): basalt rock, glass/crystal shelf, cinder
 *    gravel, fungal flesh; plus jump push-off, dash thrust, soft / heavy landing.
 *  - Ambience beds (seamless loops): deep space drone, distant sun hum, and one fungal bed per
 *    biome family (calm breathing, glass reef, cinder vents, organic heart-world breathing, outpost
 *    wind); alien chirps as spatial one-shots.
 *  - UI: click / back, objective complete.
 * Seamless loops: periodic parts complete integer cycles over the loop; noisy parts are rendered
 * past the end and the overrun is equal-power cross-faded onto the start; sparse events are kept
 * clear of the seam.
 */
import { mulberry32 } from '../math/seededRandom';
import { buf, finish, modes, noiseBurst, sweep, TAU, tone, type Recipe } from './Synth';

// ---------------------------------------------------------------- movement

export type SurfaceFamily = 'rock' | 'glass' | 'cinder' | 'fungal';

/** Suit "kit" rattle shared by every step (stylised suit audio). */
function suitRattle(o: Float32Array, sr: number, r: () => number, start: number, gain: number): void {
  modes(o, sr, start + 0.012 + r() * 0.01, [[2900 + r() * 600, 0.08 * gain, 0.006], [4700 + r() * 500, 0.05 * gain, 0.004]]);
}

/** Basalt: heel thud + gritty scuff + pebble ticks. */
export const footRock: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.26);
  sweep(o, sr, { start: 0, dur: 0.09, f0: 150 + r() * 30, f1: 65, attack: 0.001, decay: 0.028, gain: 0.8, drive: 1.5 });
  noiseBurst(o, sr, r, { start: 0.004, dur: 0.12, attack: 0.002, decay: 0.022 + r() * 0.01, gain: 0.75, f: 1500 + r() * 700, q: 0.8 });
  for (let k = 0; k < 2 + Math.floor(r() * 3); k++) modes(o, sr, 0.02 + r() * 0.08, [[2200 + r() * 2200, 0.1, 0.005]]);
  suitRattle(o, sr, r, 0, 1);
  return finish(o, sr, 0.62);
};

/** Glass reef / crystal: lighter thud, glassy crunch, a couple of ringing shards. */
export const footGlass: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.32);
  sweep(o, sr, { start: 0, dur: 0.07, f0: 190, f1: 90, attack: 0.001, decay: 0.022, gain: 0.55 });
  noiseBurst(o, sr, r, { start: 0.003, dur: 0.07, attack: 0.001, decay: 0.014, gain: 0.6, f: 4200 + r() * 1500, q: 1.1 });
  for (let k = 0; k < 3; k++) {
    const f = 2600 + r() * 2600;
    modes(o, sr, 0.008 + r() * 0.05, [[f, 0.16, 0.05 + r() * 0.04], [f * 2.71, 0.07, 0.02]]);
  }
  suitRattle(o, sr, r, 0, 0.8);
  return finish(o, sr, 0.58);
};

/** Cinder gravel: a long, bright granular crunch of many small grains over a dull thud. */
export const footCinder: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.32);
  sweep(o, sr, { start: 0, dur: 0.07, f0: 120, f1: 60, attack: 0.001, decay: 0.022, gain: 0.45, drive: 1.4 });
  const n = 22 + Math.floor(r() * 10);
  for (let k = 0; k < n; k++) {
    const st = 0.002 + Math.pow(r(), 1.3) * 0.2;
    noiseBurst(o, sr, r, { start: st, dur: 0.012, attack: 0.0003, decay: 0.0015 + r() * 0.0025, gain: 0.3 + r() * 0.4, f: 3000 + r() * 4500, q: 1.8 });
  }
  suitRattle(o, sr, r, 0, 0.9);
  return finish(o, sr, 0.62);
};

/** Fungal flesh: soft, damp squelch with a small air pop. */
export const footFungal: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.32);
  sweep(o, sr, { start: 0, dur: 0.11, f0: 110 + r() * 25, f1: 55, attack: 0.004, decay: 0.04, gain: 0.75 });
  noiseBurst(o, sr, r, { start: 0.006, dur: 0.16, attack: 0.01, decay: 0.045, gain: 0.55, f: 750 + r() * 250, q: 1.8, sweepTo: 330 });
  sweep(o, sr, { start: 0.05 + r() * 0.03, dur: 0.06, f0: 420 + r() * 120, f1: 190, attack: 0.002, decay: 0.018, gain: 0.22 });
  suitRattle(o, sr, r, 0, 0.6);
  return finish(o, sr, 0.58);
};

/** Jump: boot push-off thump, suit servo chirp, a short rising air puff. */
export const jumpPush: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.4);
  sweep(o, sr, { start: 0, dur: 0.1, f0: 125, f1: 62, attack: 0.001, decay: 0.035, gain: 0.7, drive: 1.5 });
  noiseBurst(o, sr, r, { start: 0.01, dur: 0.26, attack: 0.05, decay: 0.07, gain: 0.55, f: 800, q: 0.9, sweepTo: 2600 });
  sweep(o, sr, { start: 0.02, dur: 0.12, f0: 520 + r() * 80, f1: 980, attack: 0.01, decay: 0.05, gain: 0.12 });
  return finish(o, sr, 0.6);
};

/** Dash: ignition click, thruster burst sweeping down, low rumble, tail hiss. */
export const dashThrust: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.6);
  modes(o, sr, 0, [[3200 + r() * 300, 0.25, 0.004], [1800, 0.2, 0.006]]);
  noiseBurst(o, sr, r, { start: 0.005, dur: 0.45, attack: 0.012, decay: 0.12, gain: 1, f: 2600 + r() * 400, q: 0.8, sweepTo: 650 });
  sweep(o, sr, { start: 0, dur: 0.35, f0: 95, f1: 58, attack: 0.01, decay: 0.12, gain: 0.55, drive: 2 });
  noiseBurst(o, sr, r, { start: 0.1, dur: 0.45, attack: 0.05, decay: 0.15, gain: 0.25, f: 5200, q: 1.2 });
  return finish(o, sr, 0.78);
};

/** Soft landing: boot thud, dust, suit clank. */
export const landSoft: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.4);
  sweep(o, sr, { start: 0, dur: 0.14, f0: 120, f1: 50, attack: 0.001, decay: 0.05, gain: 0.9, drive: 1.8 });
  noiseBurst(o, sr, r, { start: 0.004, dur: 0.25, attack: 0.004, decay: 0.06, gain: 0.5, f: 700 + r() * 300, q: 0.7 });
  modes(o, sr, 0.03 + r() * 0.02, [[1400 + r() * 200, 0.12, 0.02], [2300, 0.08, 0.012]]);
  return finish(o, sr, 0.68);
};

/** Heavy landing: bigger body, debris scatter, servo groan. */
export const landHeavy: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.7);
  sweep(o, sr, { start: 0, dur: 0.25, f0: 100, f1: 36, attack: 0.001, decay: 0.09, gain: 1, drive: 2.4 });
  noiseBurst(o, sr, r, { start: 0.004, dur: 0.45, attack: 0.004, decay: 0.11, gain: 0.7, f: 500, q: 0.6 });
  for (let k = 0; k < 8; k++) noiseBurst(o, sr, r, { start: 0.04 + r() * 0.3, dur: 0.015, attack: 0.0004, decay: 0.004, gain: 0.25, f: 2000 + r() * 2500, q: 1.5 });
  sweep(o, sr, { start: 0.05, dur: 0.3, f0: 240, f1: 170, attack: 0.03, decay: 0.12, gain: 0.12 });
  return finish(o, sr, 0.85);
};

// ---------------------------------------------------------------- UI

export const uiClick: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.16);
  modes(o, sr, 0, [[1850 + r() * 60, 0.35, 0.006], [2900, 0.18, 0.004]]);
  tone(o, sr, 0.004, 0.09, 880, 0.12, 0.002, 0.03);
  tone(o, sr, 0.03, 0.1, 1318.5, 0.1, 0.002, 0.035);
  return finish(o, sr, 0.5);
};

export const uiBack: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.16);
  modes(o, sr, 0, [[1500 + r() * 60, 0.3, 0.006], [2400, 0.15, 0.004]]);
  tone(o, sr, 0.004, 0.09, 1174.66, 0.1, 0.002, 0.03);
  tone(o, sr, 0.03, 0.1, 783.99, 0.1, 0.002, 0.035);
  return finish(o, sr, 0.45);
};

/** Objective complete: bright rising chime (A5 D6 E6 A6) over a soft low bloom. */
export const objectiveComplete: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.5);
  [880, 1174.66, 1318.51, 1760].forEach((f, i) => modes(o, sr, i * 0.07, [[f, 0.32, 0.4], [f * 2.001, 0.1, 0.18], [f * 3.0, 0.04, 0.08]]));
  tone(o, sr, 0.05, 1.2, 293.66, 0.12, 0.08, 0.45);
  noiseBurst(o, sr, r, { start: 0.2, dur: 1.1, attack: 0.15, decay: 0.35, gain: 0.05, f: 6500, q: 3 });
  return finish(o, sr, 0.75);
};

// ---------------------------------------------------------------- ambience

const AMB_SECONDS = 12;

/** Seamless-loop helper: `tonal` (n) is used as is; `noisy` (n + xf) gets its overrun faded onto the start. */
function loopify(tonal: Float32Array, noisy: Float32Array, sr: number, xfSeconds: number, peak: number): Float32Array {
  const n = tonal.length;
  const xf = noisy.length - n;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = noisy[i]!;
    if (i < xf) {
      const u = i / xf;
      v = noisy[i]! * Math.sin((u * Math.PI) / 2) + noisy[n + i]! * Math.cos((u * Math.PI) / 2);
    }
    out[i] = tonal[i]! + v;
  }
  void xfSeconds;
  return finish(out, sr, peak, true);
}

/** Integer-cycle frequency for a loop of `seconds`. */
const cyc = (f: number, seconds: number) => Math.max(1, Math.round(f * seconds)) / seconds;

/** Slow-breathing band of noise (seamless when `breaths` is an integer). */
function breathingNoise(out: Float32Array, sr: number, r: () => number, o: { f: number; q: number; gain: number; breaths: number; seconds: number; sharp?: number; phase?: number }): void {
  const tmp = new Float32Array(out.length);
  noiseBurst(tmp, sr, r, { start: 0, dur: out.length / sr, attack: 0.001, decay: 1e9, gain: 1, f: o.f, q: o.q });
  const sharp = o.sharp ?? 2;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const ph = (t * o.breaths) / o.seconds + (o.phase ?? 0);
    const b = Math.pow(0.5 + 0.5 * Math.sin(TAU * ph), sharp);
    out[i]! += tmp[i]! * o.gain * (0.15 + 0.85 * b);
  }
}

/** Deep space drone: beating low partials, a rumble that breathes, a faint suit hum. */
export function ambDrone(sr: number, seed: number): Float32Array {
  const r = mulberry32(seed);
  const s = AMB_SECONDS;
  const n = Math.round(sr * s);
  const xf = Math.round(sr * 1.5);
  const tonal = new Float32Array(n);
  const parts: [number, number][] = [[36.71, 0.5], [cyc(36.71, s) + 1 / s, 0.35], [55, 0.32], [73.42, 0.22], [110, 0.05], [220, 0.025], [330, 0.012]];
  for (const [f0, a] of parts) {
    const f = cyc(f0, s);
    for (let i = 0; i < n; i++) tonal[i]! += Math.sin((TAU * f * i) / sr) * a * (0.8 + 0.2 * Math.sin((TAU * 2 * i) / (sr * s)));
  }
  const noisy = new Float32Array(n + xf);
  breathingNoise(noisy, sr, r, { f: 90, q: 0.7, gain: 0.5, breaths: 2, seconds: s });
  return loopify(tonal, noisy, sr, 1.5, 0.55);
}

/** Distant sun hum: a stylised tonal shimmer (slow chorus) with a faint solar-wind hiss. */
export function ambSun(sr: number, seed: number): Float32Array {
  const r = mulberry32(seed);
  const s = AMB_SECONDS;
  const n = Math.round(sr * s);
  const xf = Math.round(sr * 1.5);
  const tonal = new Float32Array(n);
  for (const [f0, a] of [[146.83, 0.3], [220, 0.22], [293.66, 0.14], [440, 0.06], [587.33, 0.03]] as const) {
    const f = cyc(f0, s);
    const f2 = f + 2 / s; // slow beating partner
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      tonal[i]! += (Math.sin(TAU * f * t) + Math.sin(TAU * f2 * t + 1.3) * 0.7) * a * (0.6 + 0.4 * Math.sin((TAU * 3 * t) / s + f0));
    }
  }
  const noisy = new Float32Array(n + xf);
  breathingNoise(noisy, sr, r, { f: 3200, q: 1.5, gain: 0.18, breaths: 3, seconds: s, sharp: 1 });
  return loopify(tonal, noisy, sr, 1.5, 0.45);
}

export type BedFamily = 'calm' | 'glass' | 'cinder' | 'organic' | 'outpost';

/** Sparse event times kept clear of the loop seam. */
function eventTimes(r: () => number, count: number, s: number, tail: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < count; k++) out.push(1.6 + r() * (s - 1.6 - tail));
  return out;
}

/** Creak: a slow train of low resonant grains (stretching fungal tissue / settling rock). */
function creak(o: Float32Array, sr: number, r: () => number, start: number, f: number, gain: number): void {
  const grains = 8 + Math.floor(r() * 10);
  const rate = 0.018 + r() * 0.02;
  for (let k = 0; k < grains; k++) {
    const g = gain * Math.sin((Math.PI * (k + 0.5)) / grains);
    modes(o, sr, start + k * rate * (0.8 + r() * 0.4), [[f * (1 + k * 0.01), 0.25 * g, 0.012], [f * 2.4, 0.1 * g, 0.008]]);
  }
}

/** Fungal ambience bed per biome family (seamless 12 s loop). */
export function ambBed(family: BedFamily, sr: number, seed: number): Float32Array {
  const r = mulberry32(seed);
  const s = AMB_SECONDS;
  const n = Math.round(sr * s);
  const xf = Math.round(sr * 1.5);
  const tonal = new Float32Array(n);
  const noisy = new Float32Array(n + xf);
  switch (family) {
    case 'calm':
      breathingNoise(noisy, sr, r, { f: 420, q: 1.1, gain: 0.42, breaths: 3, seconds: s });
      breathingNoise(noisy, sr, r, { f: 1500, q: 0.7, gain: 0.1, breaths: 1, seconds: s, sharp: 1 });
      for (const t of eventTimes(r, 3, s, 1)) creak(noisy, sr, r, t, 190 + r() * 120, 0.8);
      break;
    case 'glass':
      breathingNoise(noisy, sr, r, { f: 1700, q: 1.2, gain: 0.22, breaths: 2, seconds: s, sharp: 1 });
      breathingNoise(noisy, sr, r, { f: 500, q: 1, gain: 0.2, breaths: 3, seconds: s });
      for (const t of eventTimes(r, 9, s, 0.8)) {
        const f = 2800 + r() * 3500;
        modes(noisy, sr, t, [[f, 0.12 + r() * 0.1, 0.12 + r() * 0.15], [f * 2.63, 0.05, 0.06]]);
      }
      break;
    case 'cinder': {
      breathingNoise(noisy, sr, r, { f: 2600, q: 0.6, gain: 0.3, breaths: 4, seconds: s, sharp: 3 });
      breathingNoise(noisy, sr, r, { f: 70, q: 0.8, gain: 0.5, breaths: 2, seconds: s, sharp: 1 });
      for (const t of eventTimes(r, 26, s, 0.3)) noiseBurst(noisy, sr, r, { start: t, dur: 0.012, attack: 0.0003, decay: 0.002, gain: 0.25 + r() * 0.4, f: 2500 + r() * 3000, q: 1.3 });
      break;
    }
    case 'organic': {
      breathingNoise(noisy, sr, r, { f: 260, q: 1.4, gain: 0.55, breaths: 3, seconds: s, sharp: 2.5 });
      breathingNoise(noisy, sr, r, { f: 900, q: 2.5, gain: 0.12, breaths: 3, seconds: s, sharp: 4, phase: 0.08 });
      for (const t of eventTimes(r, 4, s, 1)) creak(noisy, sr, r, t, 120 + r() * 90, 1);
      // Distant throb of the organism: 4 lub-dubs per loop.
      for (let k = 0; k < 4; k++) {
        const t0 = (k * s) / 4 + 0.4;
        for (const [o, gn] of [[0, 0.5], [0.3, 0.35]] as const) {
          const s0 = Math.round((t0 + o) * sr);
          const len = Math.round(0.4 * sr);
          let ph = 0;
          for (let i = 0; i < len && s0 + i < n; i++) {
            const tt = i / sr;
            ph += (TAU * (40 + 25 * Math.exp(-tt / 0.05))) / sr;
            tonal[s0 + i]! += Math.sin(ph) * gn * Math.exp(-tt / 0.1) * Math.min(1, tt / 0.004);
          }
        }
      }
      break;
    }
    case 'outpost': {
      breathingNoise(noisy, sr, r, { f: 600, q: 0.6, gain: 0.32, breaths: 2, seconds: s, sharp: 1.5 });
      breathingNoise(noisy, sr, r, { f: 2200, q: 1.8, gain: 0.08, breaths: 3, seconds: s, sharp: 2, phase: 0.3 });
      // Distant machinery hum (60/120/180 Hz) with a slow beat.
      for (const [f0, a] of [[60, 0.12], [120, 0.08], [180, 0.05], [427, 0.02]] as const) {
        const f = cyc(f0, s);
        for (let i = 0; i < n; i++) tonal[i]! += Math.sin((TAU * f * i) / sr) * a * (0.7 + 0.3 * Math.sin((TAU * 2 * i) / (sr * s)));
      }
      break;
    }
  }
  return loopify(tonal, noisy, sr, 1.5, family === 'cinder' ? 0.5 : 0.55);
}

/** Spore pass-by: a wet, bubbling whoosh falling in pitch (Doppler) as a dodged projectile flies past. */
export const sporeWhiz: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 0.45);
  noiseBurst(o, sr, r, { start: 0, dur: 0.4, attack: 0.12, decay: 0.08, gain: 0.8, f: 2400 + r() * 500, q: 2.2, sweepTo: 700 });
  sweep(o, sr, { start: 0.02, dur: 0.36, f0: 900 + r() * 150, f1: 380, attack: 0.1, decay: 0.08, gain: 0.25 });
  for (let k = 0; k < 6; k++) modes(o, sr, 0.05 + r() * 0.25, [[600 + r() * 900, 0.08, 0.012]]);
  return finish(o, sr, 0.6);
};

/** Occasional alien chirp: formant-like FM trills, upward or downward, with a quiet echo. */
export const alienChirp: Recipe = (sr, seed) => {
  const r = mulberry32(seed);
  const o = buf(sr, 1.3);
  const up = r() < 0.5;
  const notes = 2 + Math.floor(r() * 4);
  const base = 900 + r() * 1400;
  let t = 0;
  for (let k = 0; k < notes; k++) {
    const dur = 0.05 + r() * 0.09;
    const f0 = base * (up ? 1 + k * 0.12 : 1.4 - k * 0.12);
    const f1 = f0 * (up ? 1.25 : 0.8);
    const s0 = Math.floor(t * sr);
    const len = Math.ceil(dur * sr);
    let ph = 0;
    let pm = 0;
    const tr = 28 + r() * 30;
    for (let i = 0; i < len && s0 + i < o.length; i++) {
      const u = i / len;
      const f = f0 * Math.pow(f1 / f0, u);
      pm += (TAU * tr) / sr;
      ph += (TAU * f * (1 + 0.04 * Math.sin(pm))) / sr;
      const e = Math.sin(Math.PI * u) ** 1.5;
      o[s0 + i]! += (Math.sin(ph) + 0.3 * Math.sin(ph * 2.02)) * e * 0.5;
    }
    t += dur + 0.02 + r() * 0.06;
  }
  // Echo off the terrain: two quieter repeats, low-passed by recursion.
  const first = o.slice();
  for (const [d, gn] of [[0.23, 0.32], [0.47, 0.14]] as const) {
    const s0 = Math.floor(d * sr);
    let y = 0;
    for (let i = 0; i + s0 < o.length; i++) {
      y += (first[i]! - y) * 0.35;
      o[i + s0]! += y * gn;
    }
  }
  return finish(o, sr, 0.5);
};
