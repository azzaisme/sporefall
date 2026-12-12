/**
 * AudioAnalysis — pure, objective measurements of rendered audio (spec §13 verification: nobody
 * has listened yet, so every cue and music state is checked by numbers). Used by the unit tests and
 * the WAV preview exporter; never shipped in the game bundle's hot path.
 *  - levels: peak, RMS, DC offset, non-finite samples, crest factor, short-term loudness;
 *  - envelope: attack time, time to decay −20 dB below peak;
 *  - spectrum: spectral centroid, band energy split, spectral flatness (FFT, Hann, 1024);
 *  - loops: seam discontinuity vs typical sample step, level/spectrum match across the boundary;
 *  - distinctness: distance between feature vectors;
 *  - WAV encoding (16-bit PCM) for the previews in `qa/audio/`.
 */

export const dB = (v: number): number => (v > 0 ? 20 * Math.log10(v) : -Infinity);

export interface LevelStats {
  readonly peak: number;
  readonly rms: number;
  readonly dc: number;
  readonly nonFinite: number;
  readonly seconds: number;
  readonly peakDb: number;
  readonly rmsDb: number;
  readonly crestDb: number;
}

export function levels(x: ArrayLike<number>, sr: number): LevelStats {
  let peak = 0;
  let sum = 0;
  let sq = 0;
  let bad = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!;
    if (!Number.isFinite(v)) {
      bad++;
      continue;
    }
    const a = Math.abs(v);
    if (a > peak) peak = a;
    sum += v;
    sq += v * v;
  }
  const n = Math.max(1, x.length);
  const rms = Math.sqrt(sq / n);
  return { peak, rms, dc: sum / n, nonFinite: bad, seconds: x.length / sr, peakDb: dB(peak), rmsDb: dB(rms), crestDb: dB(peak) - dB(rms) };
}

/** Max RMS over sliding windows (`win` seconds, 50 % hop) — "how loud does it get" (dBFS). */
export function shortTermMax(x: ArrayLike<number>, sr: number, win = 0.05): number {
  const w = Math.max(1, Math.round(sr * win));
  const hop = Math.max(1, w >> 1);
  let best = 0;
  for (let s = 0; s < Math.max(1, x.length - w + 1); s += hop) {
    let sq = 0;
    const e = Math.min(x.length, s + w);
    for (let i = s; i < e; i++) sq += x[i]! * x[i]!;
    best = Math.max(best, sq / w);
  }
  return dB(Math.sqrt(best));
}

/** RMS envelope in `hop`-second frames. */
export function envelope(x: ArrayLike<number>, sr: number, hop = 0.01): Float32Array {
  const h = Math.max(1, Math.round(sr * hop));
  const out = new Float32Array(Math.ceil(x.length / h));
  for (let f = 0; f < out.length; f++) {
    let sq = 0;
    const s = f * h;
    const e = Math.min(x.length, s + h);
    for (let i = s; i < e; i++) sq += x[i]! * x[i]!;
    out[f] = Math.sqrt(sq / Math.max(1, e - s));
  }
  return out;
}

export interface EnvelopeShape {
  /** Seconds from start to 90 % of the envelope peak. */
  readonly attack: number;
  /** Seconds from the peak until the envelope stays below −20 dB of it. */
  readonly decay20: number;
  /** Seconds the sound is within 30 dB of its peak (perceived length). */
  readonly activeSeconds: number;
}

export function envelopeShape(x: ArrayLike<number>, sr: number): EnvelopeShape {
  const hop = 0.005;
  const env = envelope(x, sr, hop);
  let pk = 0;
  let pi = 0;
  for (let i = 0; i < env.length; i++) if (env[i]! > pk) (pk = env[i]!), (pi = i);
  let a = 0;
  while (a < env.length && env[a]! < pk * 0.9) a++;
  let last = pi;
  for (let i = pi; i < env.length; i++) if (env[i]! > pk * 0.1) last = i;
  let first = 0;
  while (first < env.length && env[first]! < pk * 0.0316) first++;
  let end = env.length - 1;
  while (end > 0 && env[end]! < pk * 0.0316) end--;
  return { attack: a * hop, decay20: (last - pi) * hop, activeSeconds: Math.max(0, end - first) * hop };
}

// ---------------------------------------------------------------- spectrum

function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b]! * cr - im[b]! * ci;
        const ti = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - tr;
        im[b] = im[a]! - ti;
        re[a] = re[a]! + tr;
        im[a] = im[a]! + ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

/** Energy-weighted average magnitude spectrum (Hann, `size`-point frames, ≤ `maxFrames` frames). */
export function averageSpectrum(x: ArrayLike<number>, size = 1024, maxFrames = 96): Float64Array {
  const mag = new Float64Array(size / 2);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const frames = Math.max(1, Math.floor(x.length / size));
  const step = Math.max(1, Math.floor(frames / maxFrames));
  for (let f = 0; f < frames; f += step) {
    const s = f * size;
    for (let i = 0; i < size; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
      re[i] = (s + i < x.length ? x[s + i]! : 0) * w;
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k < size / 2; k++) mag[k]! += Math.hypot(re[k]!, im[k]!);
  }
  return mag;
}

export interface SpectralStats {
  /** Hz (magnitude-weighted mean frequency). */
  readonly centroid: number;
  /** Energy fractions below 250 Hz, 250–2000 Hz, above 2000 Hz. */
  readonly low: number;
  readonly mid: number;
  readonly high: number;
  /** 0 (tonal) … 1 (white noise). */
  readonly flatness: number;
}

export function spectral(x: ArrayLike<number>, sr: number, size = 1024): SpectralStats {
  const mag = averageSpectrum(x, size);
  let wsum = 0;
  let msum = 0;
  let lo = 0;
  let mi = 0;
  let hi = 0;
  let logSum = 0;
  let n = 0;
  for (let k = 1; k < mag.length; k++) {
    const f = (k * sr) / size;
    const m = mag[k]!;
    wsum += f * m;
    msum += m;
    const e = m * m;
    if (f < 250) lo += e;
    else if (f < 2000) mi += e;
    else hi += e;
    logSum += Math.log(m + 1e-12);
    n++;
  }
  const tot = lo + mi + hi || 1;
  const geo = Math.exp(logSum / n);
  const arith = msum / n || 1e-12;
  return { centroid: msum > 0 ? wsum / msum : 0, low: lo / tot, mid: mi / tot, high: hi / tot, flatness: geo / arith };
}

// ---------------------------------------------------------------- loops

export interface SeamStats {
  /** |x[N−1] → x[0]| step divided by the 99.9th-percentile sample step inside the loop (≤ 1 = seamless). */
  readonly stepRatio: number;
  /** Level difference (dB) between the last and first `win` seconds. */
  readonly levelJumpDb: number;
  /** Centroid ratio between the last and first windows (1 = same timbre). */
  readonly centroidRatio: number;
}

export function loopSeam(x: ArrayLike<number>, sr: number, win = 0.1): SeamStats {
  const n = x.length;
  const steps: number[] = [];
  const stride = Math.max(1, Math.floor(n / 50000));
  for (let i = 1; i < n; i += stride) steps.push(Math.abs(x[i]! - x[i - 1]!));
  steps.sort((a, b) => a - b);
  const typical = steps[Math.min(steps.length - 1, Math.floor(steps.length * 0.999))]! || 1e-9;
  const seam = Math.abs(x[0]! - x[n - 1]!);
  const w = Math.min(Math.floor(n / 2), Math.round(sr * win));
  const head = Array.prototype.slice.call(x, 0, w) as number[];
  const tail = Array.prototype.slice.call(x, n - w, n) as number[];
  const lh = levels(head, sr).rms;
  const lt = levels(tail, sr).rms;
  const ch = spectral(head, sr, 512).centroid;
  const ct = spectral(tail, sr, 512).centroid;
  return { stepRatio: seam / typical, levelJumpDb: Math.abs(dB(lt + 1e-9) - dB(lh + 1e-9)), centroidRatio: ch > 0 && ct > 0 ? Math.max(ch, ct) / Math.min(ch, ct) : 1 };
}

// ---------------------------------------------------------------- distinctness

export interface CueFeatures {
  readonly centroid: number;
  readonly low: number;
  readonly high: number;
  readonly flatness: number;
  readonly attack: number;
  readonly active: number;
  /** Envelope onsets per second (granular crunch / chitter trains vs single hits). */
  readonly onsets: number;
}

/** Local envelope peaks (5 ms frames) rising ≥ 6 dB over the previous trough and within 24 dB of the max, per second of active sound. */
export function onsetRate(x: ArrayLike<number>, sr: number): number {
  const env = envelope(x, sr, 0.005);
  let mx = 0;
  for (const v of env) mx = Math.max(mx, v);
  let trough = Infinity;
  let n = 0;
  let rising = false;
  for (let i = 1; i < env.length - 1; i++) {
    const v = env[i]!;
    trough = Math.min(trough, v);
    if (v > env[i - 1]! && v >= env[i + 1]! && v > mx * 0.063 && v > trough * 2) {
      if (!rising) n++;
      rising = true;
      trough = v;
    } else if (v < env[i - 1]!) rising = false;
  }
  const act = envelopeShape(x, sr).activeSeconds;
  return n / Math.max(0.05, act);
}

export function features(x: ArrayLike<number>, sr: number): CueFeatures {
  const s = spectral(x, sr);
  const e = envelopeShape(x, sr);
  return { centroid: s.centroid, low: s.low, high: s.high, flatness: s.flatness, attack: e.attack, active: e.activeSeconds, onsets: onsetRate(x, sr) };
}

/** Perceptual-ish distance: log-centroid (octaves), band balance, noisiness, envelope (log seconds). */
export function featureDistance(a: CueFeatures, b: CueFeatures): number {
  const oct = Math.abs(Math.log2((a.centroid + 50) / (b.centroid + 50)));
  const bands = Math.abs(a.low - b.low) + Math.abs(a.high - b.high);
  const flat = Math.abs(a.flatness - b.flatness) * 2;
  const att = Math.abs(Math.log2((a.attack + 0.01) / (b.attack + 0.01))) * 0.35;
  const len = Math.abs(Math.log2((a.active + 0.02) / (b.active + 0.02))) * 0.5;
  const ons = Math.abs(Math.log2((a.onsets + 2) / (b.onsets + 2))) * 0.35;
  return oct + bands + flat + att + len + ons;
}

// ---------------------------------------------------------------- WAV

/** 16-bit PCM WAV (interleaved) from 1–2 channels. Values are clamped to [−1, 1]. */
export function encodeWav(channels: readonly ArrayLike<number>[], sr: number): Uint8Array {
  const ch = channels.length;
  const n = channels[0]!.length;
  const data = n * ch * 2;
  const out = new Uint8Array(44 + data);
  const v = new DataView(out.buffer);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i);
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + data, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, ch, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * ch * 2, true);
  v.setUint16(32, ch * 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, data, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, channels[c]![i]!));
      v.setInt16(o, Math.round(s * 32767), true);
      o += 2;
    }
  }
  return out;
}

// ---------------------------------------------------------------- masking (cue vs music)

/** Octave-band centres (Hz) used for masking margins. */
export const OCTAVES: readonly number[] = [63, 125, 250, 500, 1000, 2000, 4000, 8000];

/**
 * Mean-square power per octave band (Parseval-normalised, independent of sample rate and FFT
 * size), over [start, end) samples. Returns linear power per band.
 */
export function bandPower(x: ArrayLike<number>, sr: number, start = 0, end = x.length, size = 1024): Float64Array {
  const out = new Float64Array(OCTAVES.length);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  let w2 = 0;
  const w = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
    w2 += w[i]! * w[i]!;
  }
  const hop = size >> 1;
  let frames = 0;
  for (let s = start; s + size <= Math.max(end, start + size) && s < x.length; s += hop) {
    for (let i = 0; i < size; i++) {
      re[i] = (s + i < x.length ? x[s + i]! : 0) * w[i]!;
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 1; k < size / 2; k++) {
      const f = (k * sr) / size;
      const b = OCTAVES.findIndex((c) => f >= c / Math.SQRT2 && f < c * Math.SQRT2);
      if (b >= 0) out[b]! += (2 * (re[k]! * re[k]! + im[k]! * im[k]!)) / (size * w2);
    }
    frames++;
  }
  for (let b = 0; b < out.length; b++) out[b]! /= Math.max(1, frames);
  return out;
}

/** Window (samples) of `len` seconds centred on the loudest part of a cue. */
export function loudestWindow(x: ArrayLike<number>, sr: number, len = 0.1): [number, number] {
  const env = envelope(x, sr, 0.005);
  let pi = 0;
  for (let i = 0; i < env.length; i++) if (env[i]! > env[pi]!) pi = i;
  const c = Math.round(pi * 0.005 * sr);
  const h = Math.round((len * sr) / 2);
  const s = Math.max(0, c - h);
  return [s, Math.min(x.length, s + 2 * h)];
}

/**
 * Masking margin (dB): how far a cue rises above a music bed in the octave bands that carry the
 * cue (bands within 12 dB of the cue's strongest band). Returns the best band margin — a cue is
 * "discernible" when at least one of its own main bands clearly clears the music there.
 */
export function maskingMargin(cue: ArrayLike<number>, cueSr: number, cueGain: number, music: ArrayLike<number>, musicSr: number, musicGain: number): { margin: number; band: number } {
  const [s, e] = loudestWindow(cue, cueSr);
  const pc = bandPower(cue, cueSr, s, e, 1024);
  const pm = bandPower(music, musicSr, 0, music.length, 1024);
  let top = 0;
  for (const v of pc) top = Math.max(top, v);
  let best = -Infinity;
  let band = -1;
  for (let b = 0; b < OCTAVES.length; b++) {
    if (pc[b]! < top * 0.063) continue; // within 12 dB of the strongest band
    const m = 10 * Math.log10((pc[b]! * cueGain * cueGain + 1e-20) / (pm[b]! * musicGain * musicGain + 1e-20));
    if (m > best) (best = m), (band = OCTAVES[b]!);
  }
  return { margin: best, band };
}
