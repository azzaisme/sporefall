export const defaults = {
  Master: 75,
  Music: 45,
  Effects: 75,
  Voice: 90,
  Subtitles: true,
  Sensitivity: 1,
  FOV: 65,
  Quality: 2,
  "Invert Y": false,
  "Reduced motion": false,
  Shake: true,
  Bob: true,
  "Damage numbers": true,
  Hints: true,
  Contrast: false,
  "Toggle sprint": false,
};
export function read(k: string, d: any) {
  try {
    return JSON.parse(localStorage.getItem("sporefall-" + k)!) ?? d;
  } catch {
    return d;
  }
}
export function save(k: string, x: any) {
  try {
    localStorage.setItem("sporefall-" + k, JSON.stringify(x));
  } catch {}
}
export const prefs: typeof defaults = { ...defaults, ...read("prefs", {}) };
let ac: AudioContext,
  voices = 0;
export function sound() {
  try {
    ac ??= new AudioContext();
    ac.resume();
  } catch {}
}
export function tone(
  hz: number,
  len = 0.14,
  end = hz * 0.5,
  type: OscillatorType = "sine",
  vol = 0.18,
  music = false,
) {
  if (
    !ac ||
    voices >= 28 ||
    !prefs.Master ||
    !(music ? prefs.Music : prefs.Effects)
  )
    return;
  let n = ac.currentTime,
    o = ac.createOscillator(),
    g = ac.createGain(),
    amp = (vol * prefs.Master * (music ? prefs.Music : prefs.Effects)) / 10000;
  o.type = type;
  o.frequency.setValueAtTime(hz, n);
  o.frequency.exponentialRampToValueAtTime(end, n + len);
  g.gain.setValueAtTime(0.00001, n);
  g.gain.linearRampToValueAtTime(amp, n + (music ? 0.15 : 0.005));
  g.gain.exponentialRampToValueAtTime(0.00001, n + len);
  o.connect(g).connect(output());
  o.start();
  o.stop(n + len);
  voices++;
  o.onended = () => {
    voices--;
    o.disconnect();
    g.disconnect();
  };
}
let musicBus: GainNode | undefined,
  nextBeat = 0,
  beat = 0,
  lastLevel = -1;
function note(
  at: number,
  hz: number,
  duration: number,
  level: number,
  attack = 0.009,
  type: OscillatorType = "sine",
  end = hz,
) {
  const voice = ac.createOscillator(),
    amp = ac.createGain();
  voice.type = type;
  voice.frequency.setValueAtTime(hz, at);
  if (end !== hz)
    voice.frequency.exponentialRampToValueAtTime(end, at + duration * 0.62);
  amp.gain.setValueAtTime(0, at);
  amp.gain.linearRampToValueAtTime(level, at + attack);
  amp.gain.exponentialRampToValueAtTime(0.00001, at + duration);
  voice.connect(amp).connect(musicBus!);
  voice.onended = () => {
    voice.disconnect();
    amp.disconnect();
  };
  voice.start(at);
  voice.stop(at + duration);
}
export function scoreMusic(tier: number, mode: number, duck = 1) {
  if (!ac || ac.state !== "running") return;
  if (!musicBus) {
    musicBus = ac.createGain();
    musicBus.gain.value = 0;
    musicBus.connect(output());
  }
  const now = ac.currentTime,
    level = mode < 0 ? 0 : (prefs.Master * prefs.Music * duck) / 10000;
  if (lastLevel !== level)
    musicBus.gain.setTargetAtTime((lastLevel = level), now, 0.035);
  if (!level) return;
  if (nextBeat < now) nextBeat = now + 0.01;
  // Eighth notes at 112 BPM. The harmony continues through changes of scene.
  while (nextBeat < now + 0.16) {
    const t = nextBeat,
      i = beat % 8,
      bar = Math.floor(beat / 8) % 8;
    const root = [55, 43.654, 65.406, 49, 55, 36.708, 43.654, 49][bar];
    const third = [3, 4, 4, 4, 3, 3, 4, 4][bar];
    if (!i) {
      note(t, root, 3.5, 0.19, 0.12, "triangle");
      for (const interval of [0, third, 7, 14])
        note(t, 2 * root * 2 ** (interval / 12), 3.9, 0.07, 0.54);
    }
    if (
      i === 0 ||
      i === 3 ||
      i === 6 ||
      mode === 1 ||
      mode === 3 ||
      (tier >= 2 && i === 4)
    ) {
      const ratio = [4, 6, 8, 9, 8, 6, 4 * 2 ** (third / 12), 3][
        bar % 2 ? 7 - i : i
      ];
      const pitch = root * ratio * (mode === 1 ? 2 : 1);
      note(t, pitch, 1.2, 0.082);
      note(t + 0.178, pitch * 1.998, 0.92, 0.024);
    }
    if (mode >= 2) {
      if (i % 4 === 0 || i === 3 || (mode === 3 && i === 6))
        note(t, 142, 0.26, 0.29, 0.004, "sine", 36);
      if (i % 2 === 1)
        note(t, root * (i === 7 ? 1.5 : 1), 0.21, 0.13, 0.01, "triangle");
      if (i % 4 === 2)
        for (const partial of [812, 1211, 2237])
          note(t, partial, 0.095, 0.025, 0.003, "triangle", partial * 0.68);
    }
    beat++;
    nextBeat += 30 / 112;
  }
}
export function flourish() {
  if (!ac || !musicBus || !prefs.Music) return;
  const now = ac.currentTime;
  [220, 330, 440, 523.25, 659.25, 880].forEach((hz, i) =>
    note(now + 0.085 * i, hz, 1.55, 0.15),
  );
}
import { synth, rate, type Cue } from "./combat-audio.ts";
const samples = new Map<Cue, AudioBuffer>();
let bus: DynamicsCompressorNode | undefined;
let activeCues = 0;
function output() {
  if (!bus) {
    bus = ac.createDynamicsCompressor();
    bus.threshold.value = -10;
    bus.knee.value = 10;
    bus.ratio.value = 8;
    bus.attack.value = 0.002;
    bus.release.value = 0.094;
    bus.connect(ac.destination);
  }
  return bus;
}
export function playCue(name: Cue, volume = 1, pan = 0, pitch = 1) {
  if (!ac || activeCues >= 22 || !prefs.Master || !prefs.Effects) return;
  let buffer = samples.get(name);
  if (!buffer) {
    const pcm = synth(name);
    buffer = ac.createBuffer(1, pcm.length, rate);
    buffer.copyToChannel(pcm, 0);
    samples.set(name, buffer);
  }
  const src = ac.createBufferSource(),
    level = ac.createGain(),
    stereo = ac.createStereoPanner();
  src.buffer = buffer;
  src.playbackRate.value = pitch * (0.965 + 0.07 * Math.random());
  level.gain.value = (volume * prefs.Master * prefs.Effects) / 10000;
  stereo.pan.value = Math.max(-0.88, Math.min(0.88, pan));
  src.connect(level).connect(stereo).connect(output());
  activeCues++;
  src.onended = () => {
    activeCues--;
    src.disconnect();
    level.disconnect();
    stereo.disconnect();
  };
  src.start();
}
