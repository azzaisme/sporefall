// Offline production tool only. Never import into the browser bundle.
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  renameSync,
  writeFileSync,
  copyFileSync,
} from "node:fs";
import { pipeline } from "node:stream/promises";
import dialogue from "./dialogue.json" with { type: "json" };
import effects from "./effects.json" with { type: "json" };
const voice = "pFZP5JQG7iQjIQuC4Bku"; // Lily
const acting = {
  intro: ["hushed", "relieved"],
  win: ["surprised", "smiling"],
  retry: "relieved",
  slide: "deadpan",
  mine: "wistful",
  dash: "dryly",
  bounce: "delighted",
  slam: "wryly",
  armour: "urgent",
  shield: "concerned",
  restored: "reassuring",
  perfect: "impressed",
  boss: "dryly",
  first: "softly",
  second: "stunned",
  third: "hopeful",
  beacon: "anxious",
  cut: "quietly",
  bypass: "wryly",
  relay: "fondly",
  board: "urgent",
  loss: "quietly",
  quiet: "wistful",
  counter: "fondly",
  overdrive: "playful",
  dispatch: "deadpan",
};
const score = {
  orbit:
    "Lonely warm analogue pads, echoes of felt piano drifting over bioluminescent asteroid caves, gentle wonder",
  flight:
    "Soaring weightless string swells and quick sparkling arpeggios, exhilarating orbital flight",
  swarm:
    "Relentless syncopated industrial toms, serrated rhythmic bass and staccato low strings under a fungal swarm",
  rescue:
    "Climactic rescue against the clock, urgent accelerating feel, heroic ascending strings over thunderous drums",
};
const jobs = [];
function add(id, kind, params) {
  const hash = createHash("sha256")
    .update(JSON.stringify([kind, kind === "voice" ? voice : null, params]))
    .digest("hex")
    .slice(0, 20);
  const path = "release/takes/" + id + "-" + hash + ".mp3";
  jobs.push({ id, kind, params, path });
  return path;
}
const parts = {};
for (const [name, line] of Object.entries(dialogue)) {
  const direction = acting[name];
  if (!direction) throw Error(name);
  parts[name] = line.split("[Three knocks, then two.]").map((text, i) =>
    add(name + i, "voice", {
      text:
        "[" +
        (Array.isArray(direction) ? direction[i] : direction) +
        "] " +
        text.trim(),
      modelId: "eleven_v3",
      voiceSettings: { stability: 0.5, similarityBoost: 0.8 },
    }),
  );
}
const sounds = {};
for (const [name, [durationSeconds, description]] of Object.entries(effects)) {
  sounds[name] = add(name, "effect", {
    text:
      description +
      ". Isolated game sound, instant attack, no music or speech.",
    durationSeconds,
    modelId: "eleven_text_to_sound_v3",
  });
}
for (const [name, mood] of Object.entries(score)) {
  sounds[name] = add(name, "music", {
    prompt:
      "Instrumental looping science fiction game score, A minor at 120 BPM. Repeating three notes then two on glass bells. " +
      mood +
      ". Steady energy from first beat through last, no fade or finale, no vocals.",
    musicLengthMs: 33000,
    modelId: "music_v2_5",
    forceInstrumental: true,
  });
}
const mode = process.argv[2] ?? "plan";
if (!["plan", "preview", "all"].includes(mode))
  throw Error("Expected plan, preview or all");
const pending = jobs.filter(
  (j) => !existsSync(j.path) && (mode !== "preview" || j.id === "dash0"),
);
console.log(
  "Uncached requests",
  pending.length,
  "Speech characters",
  pending.reduce(
    (n, j) => n + (j.kind === "voice" ? j.params.text.length : 0),
    0,
  ),
  "Effects seconds",
  pending.reduce((n, j) => n + (j.params.durationSeconds || 0), 0).toFixed(1),
  "Music seconds",
  pending.reduce((n, j) => n + (j.params.musicLengthMs || 0) / 1000, 0),
);
if (mode === "plan") process.exit(0);
if (pending.length && !process.env.ELEVENLABS_API_KEY)
  throw Error("Run ElevenLabs onboarding first");
mkdirSync("release/takes", { recursive: true });
const client = new ElevenLabsClient();
const opts = { maxRetries: 0, timeoutInSeconds: 240 };
function ff(...args) {
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args]);
}
ff("-version");
for (const { kind, id, path, params } of pending) {
  console.log("Rendering", kind, id);
  try {
    const data = await (kind === "voice"
      ? client.textToSpeech.convert(voice, params, opts)
      : kind === "effect"
        ? client.textToSoundEffects.convert(params, opts)
        : client.music.compose(params, opts));
    await pipeline(data, createWriteStream(path + ".part"));
    ff("-xerror", "-i", path + ".part", "-f", "null", "-");
    renameSync(path + ".part", path);
  } catch (e) {
    console.error(
      id,
      e.statusCode ?? e.cause?.code ?? e.name,
      e.body?.detail?.status ?? "Render interrupted",
    );
    process.exit(1);
  }
}
if (mode === "preview") {
  console.log(parts.dash[0]);
  process.exit(0);
}
const stage = "release/mixed/";
mkdirSync(stage + "pip", { recursive: true });
mkdirSync(stage + "sound", { recursive: true });
const encode = ["-ar", "44100", "-b:a", "160k"];
for (const [name, files] of Object.entries(parts)) {
  const inputs = files.flatMap((path) => ["-i", path]);
  const graph =
    files.length === 1
      ? "[0:a]anull[voice]"
      : "[2:a]atrim=duration=0.45,apad=whole_dur=1.95,volume=0.5,asplit=5[a][b][c][d][e];" +
        "[a]adelay=130:all=1[k1];[b]adelay=335:all=1[k2];[c]adelay=540:all=1[k3];[d]adelay=1070:all=1[k4];[e]adelay=1290:all=1[k5];" +
        "[k1][k2][k3][k4][k5]amix=inputs=5:normalize=0,atrim=duration=1.98[signal];[0:a][signal][1:a]concat=n=3:v=0:a=1[voice]";
  if (files.length === 2) inputs.push("-i", sounds.knock);
  ff(
    ...inputs,
    "-filter_complex",
    graph + ";[voice]highpass=f=95,loudnorm=I=-16:TP=-2:LRA=8",
    "-ac",
    "1",
    ...encode,
    stage + "pip/" + name + ".mp3",
  );
}
for (const [name, path] of Object.entries(sounds)) {
  if (name === "knock") continue;
  const dest = stage + "sound/" + name + ".mp3";
  if (name in score) {
    // Crossfade the extra bar fragment back into the head, retaining 16 bars.
    ff(
      "-i",
      path,
      "-i",
      path,
      "-filter_complex",
      "[1:a]atrim=end=1.2,asetpts=PTS-STARTPTS[head];[0:a]atrim=start=1.2:end=33,asetpts=PTS-STARTPTS[tail];[tail][head]acrossfade=d=1:c1=qsin:c2=qsin,loudnorm=I=-20:TP=-3:LRA=8",
      ...encode,
      dest,
    );
  } else {
    // Brief sounds can be shorter than the loudness meter's integration window.
    // Measure the actual mono signal and cap transient boosts before encoding.
    const bytes = execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-i",
      path,
      "-ac",
      "1",
      "-ar",
      "44100",
      "-f",
      "f32le",
      "-",
    ]);
    const pcm = new Float32Array(
      bytes.buffer,
      bytes.byteOffset,
      bytes.length / 4,
    );
    let peak = 0,
      power = 0;
    for (const x of pcm) {
      peak = Math.max(peak, Math.abs(x));
      power += x * x;
    }
    if (!(peak > 0.0001)) throw Error("Silent effect " + name);
    const gain = Math.min(0.68 / peak, 0.112 / Math.sqrt(power / pcm.length));
    const start = Math.max(
      0,
      pcm.findIndex((x) => Math.abs(x) > peak * 0.045) - 220,
    );
    const end = Math.max(0, (pcm.length - start) / 44100 - 0.025);
    ff(
      "-i",
      path,
      "-af",
      `aformat=sample_rates=44100:channel_layouts=mono,atrim=start_sample=${start},asetpts=PTS-STARTPTS,volume=${gain},afade=t=in:d=0.001,afade=t=out:st=${end}:d=0.024`,
      "-ac",
      "1",
      ...encode,
      dest,
    );
  }
}
for (const dir of ["pip", "sound"]) {
  mkdirSync("public/" + dir, { recursive: true });
  for (const name of Object.keys(dir === "pip" ? parts : sounds)) {
    if (name === "knock") continue;
    const file = dir + "/" + name + ".mp3";
    ff("-xerror", "-i", stage + file, "-f", "null", "-");
  }
}
for (const dir of ["pip", "sound"])
  for (const name of Object.keys(dir === "pip" ? parts : sounds)) {
    if (name !== "knock")
      copyFileSync(
        stage + dir + "/" + name + ".mp3",
        "public/" + dir + "/" + name + ".mp3",
      );
  }
writeFileSync(
  "bank.json",
  JSON.stringify({ installed: true, provider: "ElevenLabs", voice }, null, 2) +
    "\n",
);
