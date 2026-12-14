export const defaults = {
  Master: 75,
  Music: 45,
  Effects: 75,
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
  if (!ac || voices >= 28) return;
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
  o.connect(g).connect(ac.destination);
  o.start();
  o.stop(n + len);
  voices++;
  o.onended = () => {
    voices--;
    o.disconnect();
    g.disconnect();
  };
}
let seq = 0;
export function song(tier: number, battle: boolean) {
  let f = [55, 55, 65.41, 49, 55, 41.2, 49, 36.71][Math.floor(seq / 4) % 8];
  if (seq % 2 == 0) tone(f, 2.4, f * 0.996, "triangle", 0.19, true);
  tone(f * [4, 6, 8, 9, 12, 8, 6, 3][seq % 8], 1.5, f * 4, "sine", 0.065, true);
  if (battle || tier > 1) tone(125, 0.28, 33, "sine", 0.27, true);
  seq++;
}
