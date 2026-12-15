import { menuClick, sample, preload, mix, type Effect } from "./bank";
export const qualityNames = ["Low", "Medium", "High", "Ultra High"];
export const defaults = {
  "Hide HUD": false,
  Master: 75,
  Music: 45,
  Effects: 75,
  Voice: 90,
  Subtitles: true,
  Sensitivity: 1,
  FOV: 65,
  Quality: 2,
  "Adaptive resolution": true,
  "Sun shafts":
    typeof matchMedia === "undefined" ||
    !matchMedia("(pointer: coarse)").matches,
  "Story scenes":true,
  Bloom:true,
  Flashes:true,
  "FPS overlay": false,
  "Invert Y": false,
  "Reduced motion":
    typeof matchMedia !== "undefined" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches,
  Shake: true,
  Bob: true,
  "Damage numbers": true,
  Hints: true,
  Contrast: false,
  "Toggle sprint": false,
};
let failedStorage = false
function storageFailure(){
  if(failedStorage)return
  failedStorage = true
  if(typeof document==="undefined")return
  const alert=document.createElement("div")
  alert.id="save-alert"
  alert.setAttribute("role","status")
  alert.textContent="Browser storage unavailable. Changes may be lost when you close the game."
  document.body.append(alert)
}
export function read(k: string, d: any) {
  try {
    return JSON.parse(localStorage.getItem("sporefall-" + k)!) ?? d;
  } catch {
    storageFailure()
    return d;
  }
}
export function save(k: string, x: any) {
  try {
    localStorage.setItem("sporefall-" + k, JSON.stringify(x));
  } catch {storageFailure()}
}
export const prefs: typeof defaults = { ...defaults };
const saved = read("prefs", null);
for (const [key, value] of Object.entries(defaults)) {
  const raw = saved?.[key];
  if (typeof raw !== typeof value) continue;
  if (typeof value === "boolean") {
    Object.assign(prefs, { [key]: raw });
    continue;
  }
  const [min, max] =
    key === "Quality"
      ? [0, qualityNames.length - 1]
      : key === "FOV"
        ? [50, 85]
        : key === "Sensitivity"
          ? [0.2, 3]
          : [0, 100];
  if (
    Number.isFinite(raw) &&
    raw >= min &&
    raw <= max &&
    (key !== "Quality" || Number.isInteger(raw))
  )
    Object.assign(prefs, { [key]: raw });
}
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
const playing = new Map<
  AudioBufferSourceNode,
  { priority: number; level: GainNode }
>();
let linked = false;
export function linkRadio(channel: HTMLAudioElement) {
  if (!ac || linked) return;
  try {
    ac.createMediaElementSource(channel).connect(output());
    linked = true;
  } catch {}
}
export function silenceEffects() {
  if (!ac) return;
  for (const [src, { level }] of playing) {
    level.gain.setTargetAtTime(0, ac.currentTime, 0.005);
    src.stop(ac.currentTime + 0.025);
  }
  playing.clear();
}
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
  if (!ac || !prefs.Master || !gain) return;
  const buffer = sample(name);
  if (!buffer) return;
  const priority =
    music ||
    ["warning", "shield", "rivet", "arc", "scatter", "win", "loss"].includes(
      name,
    )
      ? 3
      : volume;
  if (playing.size >= 22) {
    let quiet = priority,
      victim: AudioBufferSourceNode | undefined;
    for (const [s, item] of playing)
      if (item.priority < quiet) {
        victim = s;
        quiet = item.priority;
      }
    if (!victim) return;
    playing.get(victim)!.level.gain.setTargetAtTime(0, ac.currentTime, 0.004);
    victim.stop(ac.currentTime + 0.02);
    playing.delete(victim);
  }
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
  playing.set(src, { priority, level });
  src.onended = () => {
    playing.delete(src);
    src.disconnect();
    level.disconnect();
    stereo.disconnect();
  };
  src.start();
}
