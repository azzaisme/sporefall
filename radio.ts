import lines from "./dialogue.json";
import { prefs, linkRadio } from "./audio";
type Cue = keyof typeof lines;
const story = new Set<Cue>([
  "intro",
  "retry",
  "first",
  "second",
  "third",
  "beacon",
  "cut",
  "bypass",
  "board",
  "win",
  "loss",
]);
const channel = new Audio();
let active: Cue | undefined,
  age = 0,
  quiet = 0,
  playing = false;
const queue: { id: Cue; ttl: number }[] = [];
const heard = new Set<Cue>();
const history: Cue[] = [];
export function resetRadio() {
  channel.pause();
  active = undefined;
  playing = false;
  age = quiet = 0;
  queue.length = history.length = 0;
  heard.clear();
}
export function pip(id: Cue) {
  if (heard.has(id) || queue.some((x) => x.id === id)) return;
  if (id === "cut" || id === "bypass") {
    // The player can commit while the approach line is still paused.
    const i = queue.findIndex((c) => c.id === "beacon");
    if (i >= 0) queue.splice(i, 1);
    if (active === "beacon") {
      channel.pause();
      playing = false;
      active = undefined;
    }
  }
  if (story.has(id)) {
    for (let i = queue.length - 1; i >= 0; i--)
      if (!story.has(queue[i].id)) queue.splice(i, 1);
    // Let the current sentence finish, then play the mission line before chatter.
    quiet = 0;
  } else if (queue.length || quiet > 0 || (active && !story.has(active)))
    return;
  queue.push({ id, ttl: story.has(id) ? Infinity : 6 });
}
export function radioTick(dt: number, live: boolean) {
  if (!live) {
    if (playing) {
      channel.pause();
      playing = false;
    }
    return;
  }
  quiet = Math.max(0, quiet - dt);
  for (let i = queue.length - 1; i >= 0; i--)
    if ((queue[i].ttl -= dt) <= 0) queue.splice(i, 1);
  if (active) {
    age += dt;
    const duration = Number.isFinite(channel.duration)
      ? channel.duration
      : lines[active].length / 15;
    if (
      age >= Math.max(3.4, duration + 0.46, lines[active].length / 18) &&
      (channel.ended || channel.paused || age > duration + 2)
    ) {
      quiet =
        queue.length && story.has(queue[0].id)
          ? 0.25
          : story.has(active)
            ? 1
            : 5;
      channel.pause();
      playing = false;
      active = undefined;
    }
  }
  if (!active && queue.length && !quiet) {
    active = queue.shift()!.id;
    age = 0;
    history.push(active);
    heard.add(active);
    linkRadio(channel);
    channel.src = "./pip/" + active + ".mp3";
  }
  if (active) {
    channel.volume = Math.max(
      0,
      Math.min(1, (prefs.Voice * prefs.Master) / 10000),
    );
    if (!playing && (!channel.ended || age === 0)) {
      playing = true;
      channel.play().catch(() => {});
    }
  }
}
export function restored() {
  const index = queue.findIndex((x) => x.id === "shield");
  if (index >= 0) queue.splice(index, 1);
  if (
    heard.has("shield") &&
    !heard.has("restored") &&
    active !== "shield" &&
    !quiet &&
    !queue.length &&
    !active
  )
    pip("restored");
}
export function speaking() {
  return !!active && playing && !channel.paused && prefs.Voice > 0;
}
export function caption() {
  if (!active || !prefs.Subtitles) return "";
  return (
    '<div class="radio"><b>▂▆▃▇▂ &nbsp; PIP &nbsp; / &nbsp; SHIP COMMS</b>' +
    lines[active] +
    "</div>"
  );
}
export function logbook() {
  return history.length
    ? history
        .map(
          (id) =>
            "<p><strong>" +
            (story.has(id) ? "Mission" : "Pip") +
            "</strong> &nbsp; " +
            lines[id] +
            "</p>",
        )
        .join("")
    : "<p>Waiting for a signal.</p>";
}
export function closing(win: boolean) {
  return lines[win ? "win" : "loss"];
}
export function conclusion(win: boolean) {
  resetRadio();
  pip(win ? "win" : "loss");
  radioTick(0, true);
}

// Track the recording when available. Missing or stalled audio must never
// trap the player in the opening, even with browser autoplay restrictions.
export function introTime(wallTime: number) {
  if (active !== "intro" || channel.paused || channel.ended) return wallTime;
  return Math.max(channel.currentTime, wallTime - 1);
}
export function finishIntro() {
  if (active === "intro") {
    channel.pause();
    active = undefined;
    playing = false;
    quiet = 1;
  }
}
