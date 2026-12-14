import { menuClick, sample, preload, mix, type Effect } from "./bank";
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
let ac: AudioContext;
export function sound() {
  try {
    ac ??= new AudioContext();
    ac.resume();
    const loaded = preload(ac).catch(console.error);
    return loaded;
  } catch {}
}
export function clickSound() {
  sound();
  menuClick(() => playCue("click", 0.32));
}
export function scoreMusic(_tier: number, mode: number, duck = 1) {
  if (!ac || ac.state !== "running") return;
  mix(ac, output(), mode, (prefs.Master * prefs.Music * duck) / 10000);
}
export function flourish() {
  playCue("flourish", 0.9, 0, 1, true);
}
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
export function playCue(
  name: Effect,
  volume = 1,
  pan = 0,
  pitch = 1,
  music = false,
) {
  const gain = music ? prefs.Music : prefs.Effects;
  if (!ac || activeCues >= 22 || !prefs.Master || !gain) return;
  const buffer = sample(name);
  if (!buffer) return;
  const src = ac.createBufferSource(),
    level = ac.createGain(),
    stereo = ac.createStereoPanner();
  src.buffer = buffer;
  src.playbackRate.value =
    pitch *
    (music || name === "ring" || name === "chain"
      ? 1
      : 0.965 + 0.07 * Math.random());
  level.gain.value = (volume * prefs.Master * gain) / 10000;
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
