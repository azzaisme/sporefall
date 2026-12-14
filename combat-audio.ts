// Pre-render short one-shots at a fixed rate. Playback can vary in pitch without
// allocating a graph of oscillators and filters for every overlapping impact.
export const rate = 32000;
export const lengths = {
  rivet: 0.31,
  scatter: 0.58,
  arc: 0.46,
  shell: 0.17,
  weak: 0.27,
  stone: 0.17,
  splinter: 0.43,
  crystal: 0.23,
  fracture: 0.75,
  shatter: 0.54,
  heavy: 0.84,
  smash: 0.32,
  shield: 0.35,
  plunge: 0.27,
  impact: 0.65,
  skid: 0.56,
};
export type Cue = keyof typeof lengths;
export function synth(cue: Cue) {
  const pcm = new Float32Array(Math.ceil(rate * lengths[cue]));
  let seed = 8751;
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  }
  // Falling resonances with independently shaped attack and decay.
  function sweep(
    start: number,
    end: number,
    fall: number,
    decay: number,
    gain: number,
    delay = 0,
    grit = 0,
  ) {
    let phase = 0;
    for (let j = Math.round(delay * rate), i = 0; j < pcm.length; j++, i++) {
      const t = i / rate;
      phase +=
        ((Math.PI * 2) / rate) *
        (end + (start - end) * Math.exp(-t / fall)) *
        (1 + grit * noise());
      pcm[j] +=
        gain * Math.sin(phase) * Math.exp(-t / decay) * Math.min(1, t * 1800);
    }
  }
  function crack(
    low: number,
    high: number,
    decay: number,
    gain: number,
    delay = 0,
  ) {
    const a = 1 - Math.exp((-6.283 * low) / rate),
      b = 1 - Math.exp((-6.283 * high) / rate);
    let bottom = 0,
      top = 0;
    for (let j = Math.round(delay * rate), i = 0; j < pcm.length; j++, i++) {
      const n = noise();
      bottom += (n - bottom) * a;
      top += (n - top) * b;
      pcm[j] += (top - bottom) * gain * Math.exp(-i / (rate * decay));
    }
  }
  switch (cue) {
    case "rivet":
    case "scatter": {
      const big = cue === "scatter";
      crack(1100, 11200, 0.014, 1.16);
      crack(145, 2100, big ? 0.111 : 0.043, big ? 1.9 : 1.16, 0.003);
      sweep(350, big ? 51 : 84, 0.012, big ? 0.14 : 0.066, 0.81, 0.002, 0.18);
      sweep(1280, 405, 0.01, 0.027, 0.29, 0, 0.15);
      for (const d of big ? [0.11, 0.19] : [0.055]) {
        crack(900, 7000, 0.012, 0.42, d);
        sweep(810, 610, 0.012, 0.016, 0.15, d);
      }
      break;
    }
    case "arc":
      crack(2600, 11500, 0.043, 0.7);
      sweep(210, 65, 0.048, 0.084, 0.7);
      for (const f of [1850, 1883, 926])
        sweep(f, 127, 0.054, 0.089, 0.26, 0, 0.025);
      sweep(420, 1320, 0.091, 0.066, 0.16, 0.045);
      break;
    case "shell":
    case "weak":
      crack(400, 8800, 0.021, 0.86);
      sweep(520, 124, 0.008, 0.045, 0.51, 0, 0.45);
      sweep(1120, 661, 0.014, 0.024, 0.26);
      if (cue === "weak") {
        sweep(1780, 1568, 0.018, 0.057, 0.24, 0.009);
        sweep(2350, 2345, 0.03, 0.048, 0.14, 0.024);
      }
      break;
    case "crystal":
      crack(1250, 9500, 0.013, 0.62);
      sweep(1530, 1440, 0.006, 0.045, 0.34);
      sweep(2680, 2650, 0.008, 0.034, 0.19, 0.009);
      break;
    case "fracture":
      crack(350, 7900, 0.054, 1.1);
      sweep(309, 74, 0.025, 0.078, 0.74);
      for (let j = 0; j < 14; j++) {
        const delay = 0.016 + j * 0.021 + 0.009 * noise(),
          f = 1320 + noise() * 785;
        sweep(f * 1.05, f, 0.004, 0.053, 0.24, delay);
        sweep(f * 2.31, f * 2.3, 0.003, 0.044, 0.13, delay);
        crack(1400, 8000, 0.014, 0.48, delay);
      }
      break;
    case "splinter":
      crack(240, 7400, 0.032, 1.3);
      sweep(440, 86, 0.017, 0.067, 0.78);
      for (let j = 0; j < 5; j++) {
        crack(950, 6400, 0.016, 0.59, 0.019 + j * 0.023);
        sweep(
          1160 + j * 110,
          820 + j * 120,
          0.008,
          0.054,
          0.16,
          0.028 + j * 0.026,
        );
      }
      break;
    case "skid":
      crack(280, 2800, 0.145, 0.65);
      sweep(265, 70, 0.13, 0.15, 0.28, 0, 0.34);
      for (let i = 1; i <= 7; i++) crack(1200, 6500, 0.02, 0.24, i * 0.053);
      break;
    case "plunge":
      sweep(830, 56, 0.063, 0.081, 0.46);
      crack(370, 4200, 0.071, 0.42);
      break;
    case "impact":
      sweep(220, 38, 0.019, 0.16, 1.04);
      crack(55, 1450, 0.12, 1.44);
      for (let j = 0; j < 11; j++) crack(730, 5900, 0.022, 0.36, 0.027 * j);
      break;
    case "stone":
      crack(850, 9200, 0.026, 0.64);
      sweep(1680, 820, 0.022, 0.033, 0.19, 0, 0.17);
      break;
    case "shatter":
    case "heavy": {
      const big = cue === "heavy";
      sweep(265, big ? 39 : 63, 0.028, big ? 0.19 : 0.093, 0.9, 0.004, 0.15);
      crack(96, 1450, big ? 0.16 : 0.084, 1.43);
      sweep(big ? 270 : 630, 86, 0.063, 0.104, 0.4, 0.014, 0.57);
      for (let j = 0; j < (big ? 15 : 9); j++) {
        const d = 0.022 + j * 0.018 + 0.008 * noise();
        const f = 800 + noise() * 510;
        crack(620, 7600, 0.012, 0.54, d);
        sweep(f * 1.34, f * 0.58, 0.013, 0.024, 0.17, d, 0.21);
      }
      break;
    }
    case "smash":
      crack(150, 3300, 0.058, 1.6);
      sweep(440, 53, 0.015, 0.075, 0.96);
      sweep(999, 348, 0.02, 0.041, 0.24, 0.017);
      break;
    case "shield":
      crack(1800, 9000, 0.043, 0.78);
      sweep(154, 48, 0.021, 0.079, 0.71);
      sweep(934, 242, 0.06, 0.054, 0.29, 0, 0.14);
      break;
  }
  for (let j = 0; j < pcm.length; j++)
    pcm[j] =
      0.76 * Math.tanh(pcm[j]) * Math.min(1, (pcm.length - j) / 400, j / 9);
  return pcm;
}
