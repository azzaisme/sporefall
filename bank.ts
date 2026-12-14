import effects from "./effects.json";
export type Effect = Exclude<keyof typeof effects, "knock">;
const tracks = ["orbit", "flight", "swarm", "rescue"];
const buffers = new Map<string, AudioBuffer>();
const loops = new Map<string, GainNode>();
let ready: Promise<void> | undefined;
let clickedAt = 0;
let playClick: (() => void) | undefined;
export function menuClick(play: () => void) {
  if (buffers.has("click")) return play();
  clickedAt = performance.now();
  playClick = play;
}
export function preload(ac: AudioContext) {
  return (ready ??= Promise.all(
    [
      "click",
      tracks[0],
      ...Object.keys(effects).filter((x) => x !== "knock" && x !== "click"),
      ...tracks.slice(1),
    ].map(async (name) => {
      if (buffers.has(name)) return;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await fetch("./sound/" + name + ".mp3", {
            signal: AbortSignal.timeout(18000),
          });
          if (!response.ok) throw new Error(name);
          buffers.set(
            name,
            await ac.decodeAudioData(await response.arrayBuffer()),
          );
          break;
        } catch (error) {
          if (attempt) throw error;
        }
      }
      if (name === "click" && playClick) {
        if (performance.now() - clickedAt < 160) playClick();
        playClick = undefined;
      }
    }),
  )
    .then(() => {})
    .catch((error) => {
      ready = undefined;
      throw error;
    }));
}
export function sample(name: Effect) {
  return buffers.get(name);
}
export function mix(
  ac: AudioContext,
  out: AudioNode,
  mode: number,
  volume: number,
) {
  tracks.forEach((name, i) => {
    let level = loops.get(name);
    if (!level) {
      const buffer = buffers.get(name);
      if (!buffer || i !== mode || !volume) return;
      const src = ac.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      level = ac.createGain();
      level.gain.value = 0;
      src.connect(level).connect(out);
      src.start();
      loops.set(name, level);
    }
    const target = i === mode ? volume : 0;
    if (last.get(name) !== target) {
      level.gain.setTargetAtTime(
        target,
        ac.currentTime,
        volume && mode >= 0 ? 0.16 : 0.024,
      );
      last.set(name, target);
    }
  });
}
const last = new Map<string, number>();
