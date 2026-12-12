/**
 * MusicDsp — small, deterministic DSP toolkit for the procedural score (pure; runs in node tests,
 * the render worker and the main-thread fallback). Everything works on plain Float32Arrays:
 *  - band-limited oscillators (polyBLEP saw / square), sine, FM bell;
 *  - TPT state-variable filter (stable under per-block cutoff modulation);
 *  - circular (loop-domain) feedback delay and Freeverb-style stereo reverb, so effect tails wrap
 *    around the loop point and stems loop seamlessly;
 *  - MIDI → Hz, wrap-folding of note tails, RMS normalisation with a soft safety clip.
 */
export const TAU = Math.PI * 2;

export const midiHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

export interface Stereo {
  readonly l: Float32Array;
  readonly r: Float32Array;
}

export function stereo(n: number): Stereo {
  return { l: new Float32Array(n), r: new Float32Array(n) };
}

/** polyBLEP residual for a discontinuity at phase 0 (t in [0,1), dt = f/sr). */
function blep(t: number, dt: number): number {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

/** Band-limited saw sample at phase `p` (0..1) with increment `dt`. */
export function sawBlep(p: number, dt: number): number {
  return 2 * p - 1 - blep(p, dt);
}

/** Band-limited square (pulse width 0.5). */
export function squareBlep(p: number, dt: number): number {
  let v = p < 0.5 ? 1 : -1;
  v += blep(p, dt);
  let q = p + 0.5;
  if (q >= 1) q -= 1;
  v -= blep(q, dt);
  return v;
}

/**
 * Zavalishin TPT state-variable filter. `set(cutoff, q)` recomputes coefficients (call per block
 * when modulating). `lp/bp/hp` hold the outputs of the last `tick`.
 */
export class Svf {
  private ic1 = 0;
  private ic2 = 0;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;
  private k = 1;
  lp = 0;
  bp = 0;
  hp = 0;

  constructor(private readonly sr: number, cutoff = 1000, q = 0.707) {
    this.set(cutoff, q);
  }

  set(cutoff: number, q: number): void {
    const fc = Math.max(10, Math.min(cutoff, this.sr * 0.45));
    const g = Math.tan((Math.PI * fc) / this.sr);
    this.k = 1 / Math.max(0.1, q);
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }

  tick(x: number): number {
    const v3 = x - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    this.lp = v2;
    this.bp = v1;
    this.hp = x - this.k * v1 - v2;
    return v2;
  }
}

/** Fold everything past `loopLen` back onto the start (note/effect tails wrap round the loop). */
export function foldTail(buf: Float32Array, loopLen: number): Float32Array {
  const out = buf.subarray(0, loopLen).slice();
  for (let i = loopLen; i < buf.length; i++) out[(i - loopLen) % loopLen]! += buf[i]!;
  return out;
}

export function foldStereo(s: Stereo, loopLen: number): Stereo {
  return { l: foldTail(s.l, loopLen), r: foldTail(s.r, loopLen) };
}

/** Mix `src` (mono) into a stereo bus at `start` samples with constant-power pan (−1..1). */
export function mixPan(dst: Stereo, src: Float32Array, start: number, gain: number, pan: number): void {
  const a = ((pan + 1) * Math.PI) / 4;
  const gl = Math.cos(a) * gain * Math.SQRT2;
  const gr = Math.sin(a) * gain * Math.SQRT2;
  const n = Math.min(src.length, dst.l.length - start);
  for (let i = 0; i < n; i++) {
    const v = src[i]!;
    dst.l[start + i]! += v * gl;
    dst.r[start + i]! += v * gr;
  }
}

export function mixStereo(dst: Stereo, src: Stereo, gain: number, start = 0): void {
  const n = Math.min(src.l.length, dst.l.length - start);
  for (let i = 0; i < n; i++) {
    dst.l[start + i]! += src.l[i]! * gain;
    dst.r[start + i]! += src.r[i]! * gain;
  }
}

/**
 * Circular stereo feedback delay (ping-pong): y = x + fb·y[n−D] evaluated around the loop until the
 * tail has converged, so the echo of the last bar lands on the first. Returns wet only.
 */
export function loopDelay(src: Stereo, delay: number, feedback: number, damp: number, passes = 4): Stereo {
  const n = src.l.length;
  const out = stereo(n);
  const d = Math.max(1, Math.min(n - 1, Math.round(delay)));
  let lpL = 0;
  let lpR = 0;
  for (let p = 0; p < passes; p++) {
    for (let i = 0; i < n; i++) {
      const j = (i - d + n) % n;
      // Ping-pong: each side hears the other side's input and echo D samples ago (wet only).
      lpL += (src.r[j]! * 0.7 + feedback * out.r[j]! - lpL) * damp;
      lpR += (src.l[j]! * 0.7 + feedback * out.l[j]! - lpR) * damp;
      out.l[i] = lpL;
      out.r[i] = lpR;
    }
  }
  return out;
}

class Comb {
  private readonly b: Float32Array;
  private i = 0;
  private store = 0;
  constructor(len: number, private readonly fb: number, private readonly damp: number) {
    this.b = new Float32Array(len);
  }
  tick(x: number): number {
    const y = this.b[this.i]!;
    this.store = y * (1 - this.damp) + this.store * this.damp;
    this.b[this.i] = x + this.store * this.fb;
    if (++this.i >= this.b.length) this.i = 0;
    return y;
  }
}

class Allpass {
  private readonly b: Float32Array;
  private i = 0;
  constructor(len: number) {
    this.b = new Float32Array(len);
  }
  tick(x: number): number {
    const bo = this.b[this.i]!;
    const y = -x + bo;
    this.b[this.i] = x + bo * 0.5;
    if (++this.i >= this.b.length) this.i = 0;
    return y;
  }
}

/**
 * Freeverb-style stereo reverb run in the loop domain: one warm-up pass over the loop, then the
 * output pass (the state at the end of the loop continues into its start → seamless). Wet only.
 */
export function loopReverb(src: Stereo, sr: number, room = 0.82, damp = 0.35, loop = true): Stereo {
  const sc = sr / 44100;
  const combL = [1116, 1188, 1277, 1356, 1422, 1491].map((l) => new Comb(Math.round(l * sc), room, damp));
  const combR = [1116, 1188, 1277, 1356, 1422, 1491].map((l) => new Comb(Math.round((l + 23) * sc), room, damp));
  const apL = [556, 441, 341].map((l) => new Allpass(Math.round(l * sc)));
  const apR = [556, 441, 341].map((l) => new Allpass(Math.round((l + 23) * sc)));
  const n = src.l.length;
  const out = stereo(n);
  for (let p = loop ? 0 : 1; p < 2; p++) {
    for (let i = 0; i < n; i++) {
      const x = (src.l[i]! + src.r[i]!) * 0.08;
      let l = 0;
      let r = 0;
      for (const c of combL) l += c.tick(x);
      for (const c of combR) r += c.tick(x);
      for (const a of apL) l = a.tick(l);
      for (const a of apR) r = a.tick(r);
      if (p === 1) {
        out.l[i] = l;
        out.r[i] = r;
      }
    }
  }
  return out;
}

export function rmsStereo(s: Stereo): number {
  let sq = 0;
  for (let i = 0; i < s.l.length; i++) sq += s.l[i]! * s.l[i]! + s.r[i]! * s.r[i]!;
  return Math.sqrt(sq / Math.max(1, s.l.length * 2));
}

export function peakStereo(s: Stereo): number {
  let m = 0;
  for (let i = 0; i < s.l.length; i++) m = Math.max(m, Math.abs(s.l[i]!), Math.abs(s.r[i]!));
  return m;
}

/**
 * Scale to a target RMS (dBFS), then a soft knee above `ceiling` so peaks never exceed it. Loops
 * get their DC removed by mean subtraction (keeps the seam).
 */
export function normaliseStereo(s: Stereo, targetRmsDb: number, ceiling = 0.9): Stereo {
  for (const ch of [s.l, s.r]) {
    let mean = 0;
    for (let i = 0; i < ch.length; i++) mean += ch[i]!;
    mean /= Math.max(1, ch.length);
    for (let i = 0; i < ch.length; i++) ch[i]! -= mean;
  }
  const rms = rmsStereo(s);
  const k = rms > 0 ? Math.pow(10, targetRmsDb / 20) / rms : 0;
  const knee = ceiling * 0.75;
  for (const ch of [s.l, s.r]) {
    for (let i = 0; i < ch.length; i++) {
      let v = ch[i]! * k;
      const a = Math.abs(v);
      if (a > knee) v = Math.sign(v) * (knee + (ceiling - knee) * Math.tanh((a - knee) / (ceiling - knee)));
      ch[i] = v;
    }
  }
  return s;
}
