/**
 * AudioManager — the game's single Web Audio mixer (spec §13), owned by GameApp (persistent; never
 * re-created on restart).
 *  - The AudioContext is created (once) and resumed ONLY from a trusted user gesture (`unlock`);
 *    before that every call is a silent no-op, so the game is fully playable muted.
 *  - Graph: SFX voices → sfx bus; ambience beds → ambience bus → sfx bus; music stems → stem gains →
 *    menu attenuation → music duck → music bus; sfx + music → global duck (audio drop) → master →
 *    limiter (compressor) → destination. Volumes from Settings (0–100), applied live.
 *  - Buffers are rendered procedurally off the main thread (`AudioRenderer` workers) after unlock
 *    and arrive progressively; a cue that is not ready yet is silently skipped.
 *  - One-shots: voice cap (28) with priority stealing; ±6 % pitch variation from a dedicated audio
 *    RNG (separate from gameplay RNG); spatial sounds use pooled PannerNodes (per-reach distance
 *    model) relative to the camera listener.
 *  - Loops (mining, flight, channel) have attack/release envelopes and stop on release, pause, death
 *    and restart. Ambience beds (≤ 3) are managed outside the SFX voice cap and cross-fade.
 *  - Music: five sample-locked stems driven by the `MusicDirector`, ornaments on bar lines, stings.
 *    Stems loop from the moment they are ready and never restart.
 *  - Pause = gameplay SFX stopped, music attenuated, UI cues still audible; hidden tab = context
 *    suspended.
 */
import { mulberry32 } from '../math/seededRandom';
import type { ReadonlyV3 } from '../math/vec3';
import { buildJobs, type RenderResult } from './AudioJobs';
import { WorkerAudioRenderer, type AudioRenderer } from './AudioRenderer';
import { BAR, LOOP_BARS, LOOP_SECONDS, ORNAMENT_CHORD, STEM_IDS, type StemId, type StingId } from './Music';
import { layerCurve, MusicDirector, type MusicInputs, type MusicState, type LayerGains } from './MusicDirector';
import { SOUND_DEFS, SOUND_IDS, type SoundId, type SoundReach } from './SoundBank';
import { applyListener, configurePanner, setPannerPosition } from './Spatial';
import { VoiceAllocator } from './VoiceAllocator';

export type AudioState = 'none' | 'suspended' | 'running' | 'closed';

export interface PlayOptions {
  /** World position for a spatial sound (omit for the player's own / UI sounds). */
  position?: ReadonlyV3;
  volume?: number;
  /** Explicit playback rate (skips random variation). */
  rate?: number;
  /** Variation index (default random from the audio RNG). */
  variant?: number;
  /** Start delay in seconds. */
  delay?: number;
  /** Route around the duck bus (stingers that play during an audio drop). */
  stinger?: boolean;
  /** Route through the music bus (musical cues follow the music volume). */
  music?: boolean;
  /** UI cue: plays even while gameplay audio is paused (menus). */
  ui?: boolean;
}

/** What the ambience beds should be doing (null = silence). */
export interface AmbienceSpec {
  /** Biome bed id (or null for none). */
  readonly bed: SoundId | null;
  readonly bedLevel: number;
  readonly drone: number;
  readonly sun: number;
}

interface Voice {
  readonly id: number;
  readonly src: AudioBufferSourceNode;
  readonly gain: GainNode;
  readonly panner: PannerNode | null;
}

interface Loop {
  readonly key: string;
  readonly src: AudioBufferSourceNode;
  readonly gain: GainNode;
  readonly voiceId: number;
  readonly panner: PannerNode | null;
  stopping: boolean;
}

interface Bed {
  readonly id: SoundId;
  readonly src: AudioBufferSourceNode;
  readonly gain: GainNode;
  level: number;
  dying: boolean;
}

export const MAX_VOICES = 28;
const PANNER_POOL = 18;
/** Music level while a menu pauses the game (spec §14.4 "suspend or attenuate"). */
export const MENU_MUSIC_LEVEL = 0.4;
const AMBIENCE_FADE = 1.8;

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  private musicDuckNode: GainNode | null = null;
  private musicMenu: GainNode | null = null;
  /** Shared duck stage for music + SFX (global-response audio drop). */
  private duckBus: GainNode | null = null;
  private sfx: GainNode | null = null;
  private ambienceBus: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private readonly bank: Partial<Record<SoundId, AudioBuffer[]>> = {};
  private readonly bankCount: Partial<Record<SoundId, number>> = {};
  private readonly allocator = new VoiceAllocator(MAX_VOICES);
  private readonly voices = new Map<number, Voice>();
  private readonly loops = new Map<string, Loop>();
  private readonly beds: Bed[] = [];
  private readonly freePanners: PannerNode[] = [];
  private readonly rnd = mulberry32(0xa0d10);
  private volumes = { master: 80, music: 70, sfx: 85 };
  private paused = false;
  private hidden = false;
  private renderer: AudioRenderer | null = null;
  // Music.
  readonly director = new MusicDirector();
  private readonly stems: Partial<Record<StemId, { buffer: AudioBuffer; src: AudioBufferSourceNode | null; gain: GainNode | null }>> = {};
  private musicT0 = -1;
  private ornamentGain: GainNode | null = null;
  private readonly ornaments: AudioBuffer[] = [];
  private readonly stingBuffers: Partial<Record<StingId, AudioBuffer>> = {};
  private nextOrnamentBar = -1;
  private lastOrnament = -1;
  private appliedGains: Record<string, number> = {};
  private menuLevel = 1;
  /** Diagnostics / tests. */
  contextsCreated = 0;
  played = 0;
  unlockError = '';
  jobsTotal = 0;
  jobsDone = 0;
  renderMs = 0;
  /** Longest main-thread time spent turning one render result into an AudioBuffer. */
  maxIngestMs = 0;
  readyAt = -1;
  unlockedAt = -1;
  ornamentsPlayed = 0;
  stingsPlayed = 0;
  ducks = 0;
  musicDucks = 0;

  constructor(private readonly makeRenderer: () => AudioRenderer = () => new WorkerAudioRenderer(), private readonly contextFactory?: () => AudioContext) {}

  get state(): AudioState {
    if (!this.ctx) return 'none';
    return this.ctx.state === 'running' ? 'running' : this.ctx.state === 'closed' ? 'closed' : 'suspended';
  }

  get activeVoices(): number {
    return this.voices.size;
  }

  get activeLoops(): number {
    let n = 0;
    for (const l of this.loops.values()) if (!l.stopping) n++;
    return n;
  }

  get activeBeds(): number {
    return this.beds.filter((b) => !b.dying).length;
  }

  get dropped(): number {
    return this.allocator.dropped;
  }

  get stolen(): number {
    return this.allocator.stolen;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get isHidden(): boolean {
    return this.hidden;
  }

  /** Call from a trusted user gesture: creates the context once, then resumes it. */
  unlock(): void {
    if (typeof window === 'undefined' && !this.contextFactory) return;
    try {
      if (!this.ctx) {
        const ctx = this.contextFactory ? this.contextFactory() : this.createContext();
        if (!ctx) return;
        this.ctx = ctx;
        this.contextsCreated++;
        this.unlockedAt = now();
        this.buildGraph(ctx);
        this.startRender(ctx);
      }
      if (this.ctx.state === 'suspended' && !this.hidden) void this.ctx.resume().catch(() => undefined);
    } catch (err) {
      this.unlockError = err instanceof Error ? err.message : String(err);
    }
  }

  private createContext(): AudioContext | null {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    return Ctor ? new Ctor({ latencyHint: 'interactive' }) : null;
  }

  private startRender(ctx: AudioContext): void {
    const jobs = buildJobs(ctx.sampleRate);
    this.jobsTotal = jobs.length;
    this.renderer = this.makeRenderer();
    this.renderer.start(jobs, (r) => this.ingest(r), () => (this.readyAt = now()));
  }

  /** A finished render job → AudioBuffer (the only main-thread cost of procedural audio). */
  private ingest(r: RenderResult): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = now();
    this.jobsDone++;
    this.renderMs += r.ms;
    const b = ctx.createBuffer(r.channels.length, r.channels[0]!.length, r.sr);
    r.channels.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i));
    const job = r.job;
    switch (job.kind) {
      case 'sfx': {
        const list = (this.bank[job.id] ??= []);
        list[job.variant] = b;
        this.bankCount[job.id] = (this.bankCount[job.id] ?? 0) + 1;
        break;
      }
      case 'stem':
        this.stems[job.id] = { buffer: b, src: null, gain: null };
        this.startStem(job.id);
        break;
      case 'ornament':
        this.ornaments[job.index] = b;
        break;
      case 'sting':
        this.stingBuffers[job.id] = b;
        break;
    }
    this.maxIngestMs = Math.max(this.maxIngestMs, now() - t0);
  }

  /** Ready variants of a cue (sparse while rendering). */
  private variantsOf(id: SoundId): AudioBuffer[] | null {
    const list = this.bank[id];
    if (!list) return null;
    if ((this.bankCount[id] ?? 0) === SOUND_DEFS[id].variants) return list;
    const ready = list.filter(Boolean);
    return ready.length ? ready : null;
  }

  isReady(id: SoundId): boolean {
    return (this.bankCount[id] ?? 0) > 0;
  }

  /** Fraction of render jobs completed (0..1). */
  get renderProgress(): number {
    return this.jobsTotal ? this.jobsDone / this.jobsTotal : 0;
  }

  setVolumes(master: number, music: number, sfx: number): void {
    this.volumes = { master, music, sfx };
    this.applyVolumes();
  }

  get volumeGains(): { master: number; music: number; sfx: number } {
    return { master: volumeCurve(this.volumes.master), music: volumeCurve(this.volumes.music), sfx: volumeCurve(this.volumes.sfx) };
  }

  /** Live bus node gains (null before the context exists) — what the sliders actually drive. */
  get busGains(): { master: number; music: number; sfx: number } | null {
    if (!this.master || !this.music || !this.sfx) return null;
    return { master: this.master.gain.value, music: this.music.gain.value, sfx: this.sfx.gain.value };
  }

  /** Listener at the camera (world space; the camera's up is the radial up). */
  setListener(pos: ReadonlyV3, forward: ReadonlyV3, up: ReadonlyV3): void {
    if (this.ctx) applyListener(this.ctx, pos, forward, up);
  }

  private canPlay(ui = false): boolean {
    const ctx = this.ctx;
    return !!ctx && !!this.sfx && ctx.state === 'running' && !this.hidden && (!this.paused || ui);
  }

  /** Play a one-shot. Returns the voice id or 0 if silent/dropped/not rendered yet. */
  play(id: SoundId, o: PlayOptions = {}): number {
    const ctx = this.ctx;
    if (!ctx || !this.canPlay(o.ui) || !this.sfx) return 0;
    const def = SOUND_DEFS[id];
    const variants = this.variantsOf(id);
    if (!variants) return 0;
    const a = this.allocator.acquire(def.priority, ctx.currentTime, false);
    if (!a) return 0;
    if (a.steal !== null) this.stopVoice(a.steal);
    const v = o.variant ?? Math.floor(this.rnd() * variants.length);
    const src = ctx.createBufferSource();
    src.buffer = variants[((v % variants.length) + variants.length) % variants.length]!;
    src.playbackRate.value = o.rate ?? 1 + (this.rnd() * 2 - 1) * def.pitchVariation;
    const gain = ctx.createGain();
    const out = o.music && this.musicDuckNode ? this.musicDuckNode : o.stinger && this.master ? this.master : this.sfx;
    gain.gain.value = def.volume * (o.volume ?? 1) * (o.stinger && !o.music ? this.sfx.gain.value : 1);
    src.connect(gain);
    const panner = o.position ? this.takePanner(o.position, def.reach ?? 'near') : null;
    if (panner) {
      gain.connect(panner);
      panner.connect(out);
    } else gain.connect(out);
    const voice: Voice = { id: a.id, src, gain, panner };
    this.voices.set(a.id, voice);
    src.onended = () => this.cleanupVoice(a.id);
    src.start(o.delay ? ctx.currentTime + o.delay : 0);
    this.played++;
    return a.id;
  }

  /**
   * Brief audio drop (spec §8.4: "audio drops briefly then a bass throb"): music + SFX dip to
   * `1 − depth` within `attack` s, hold, and recover over `release` s. Stingers bypass it.
   */
  duck(depth = 0.8, attack = 0.08, hold = 0.35, release = 1.2): boolean {
    if (!this.ramp(this.duckBus, depth, attack, hold, release)) return false;
    this.ducks++;
    return true;
  }

  /** Music-only duck around important cues (heart pulse, wave horns, elite tells — not all combat). */
  duckMusic(depth = 0.5, attack = 0.06, hold = 0.4, release = 1): boolean {
    if (!this.ramp(this.musicDuckNode, depth, attack, hold, release)) return false;
    this.musicDucks++;
    return true;
  }

  private ramp(node: GainNode | null, depth: number, attack: number, hold: number, release: number): boolean {
    const ctx = this.ctx;
    if (!ctx || !node || this.paused || this.hidden || ctx.state !== 'running') return false;
    const t = ctx.currentTime;
    const g = node.gain;
    const floor = Math.max(0.02, 1 - depth);
    g.cancelScheduledValues(t);
    g.setValueAtTime(Math.min(g.value, 1), t);
    g.linearRampToValueAtTime(floor, t + attack);
    g.setValueAtTime(floor, t + attack + hold);
    g.linearRampToValueAtTime(1, t + attack + hold + release);
    return true;
  }

  /** Start (or keep) a named loop with an attack ramp. */
  startLoop(key: string, id: SoundId, o: { attack?: number; volume?: number; position?: ReadonlyV3 } = {}): void {
    const ctx = this.ctx;
    if (!ctx || !this.canPlay() || !this.sfx) return;
    const existing = this.loops.get(key);
    if (existing && !existing.stopping) return;
    const variants = this.variantsOf(id);
    if (!variants) return;
    if (existing) this.killLoop(existing);
    const def = SOUND_DEFS[id];
    const a = this.allocator.acquire(def.priority, ctx.currentTime, true);
    if (!a) return;
    if (a.steal !== null) this.stopVoice(a.steal);
    const src = ctx.createBufferSource();
    src.buffer = variants[0]!;
    src.loop = true;
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(def.volume * (o.volume ?? 1), t + (o.attack ?? 0.08));
    src.connect(gain);
    const panner = o.position ? this.takePanner(o.position, def.reach ?? 'near') : null;
    if (panner) {
      gain.connect(panner);
      panner.connect(this.sfx);
    } else gain.connect(this.sfx);
    src.start();
    this.loops.set(key, { key, src, gain, voiceId: a.id, panner, stopping: false });
  }

  /** Release a loop with a short fade (no click); fully stopped after `release` seconds. */
  stopLoop(key: string, release = 0.14): void {
    const l = this.loops.get(key);
    const ctx = this.ctx;
    if (!l || !ctx || l.stopping) return;
    l.stopping = true;
    const t = ctx.currentTime;
    l.gain.gain.cancelScheduledValues(t);
    l.gain.gain.setValueAtTime(l.gain.gain.value, t);
    l.gain.gain.linearRampToValueAtTime(0, t + release);
    try {
      l.src.stop(t + release + 0.02);
    } catch {
      /* already stopped */
    }
    l.src.onended = () => this.killLoop(l);
  }

  hasLoop(key: string): boolean {
    const l = this.loops.get(key);
    return !!l && !l.stopping;
  }

  /** Stop every loop immediately (pause / death / restart). */
  stopLoops(): void {
    for (const l of [...this.loops.values()]) this.killLoop(l);
  }

  /** Stop every gameplay sound (session reset / pause): voices, loops, ambience. Music keeps going. */
  stopAll(): void {
    this.stopLoops();
    for (const id of [...this.voices.keys()]) this.stopVoice(id);
    this.allocator.clear();
    this.stopAmbience();
  }

  /**
   * Menus: gameplay audio paused (voices/loops/ambience stopped, gameplay cues blocked), music
   * attenuated to `musicLevel`, UI cues still play. The context keeps running.
   */
  setPaused(paused: boolean, musicLevel = MENU_MUSIC_LEVEL): void {
    const level = paused ? musicLevel : 1;
    if (paused !== this.paused) {
      this.paused = paused;
      if (paused) this.stopAll();
    }
    if (level !== this.menuLevel) {
      this.menuLevel = level;
      const ctx = this.ctx;
      if (ctx && this.musicMenu) this.musicMenu.gain.setTargetAtTime(level, ctx.currentTime, 0.12);
    }
  }

  /** Hidden tab / lost focus: suspend the whole context (no time debt, no sound). */
  setHidden(hidden: boolean): void {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    const ctx = this.ctx;
    if (!ctx) return;
    if (hidden) {
      this.stopAll();
      void ctx.suspend().catch(() => undefined);
    } else if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  }

  /** Current gain reduction of the master limiter (dB, ≤ 0) — diagnostics / e2e. */
  get limiterReduction(): number {
    return this.limiter ? this.limiter.reduction : 0;
  }

  get musicMenuLevel(): number {
    return this.menuLevel;
  }

  dispose(): void {
    this.stopAll();
    this.renderer?.dispose();
    this.renderer = null;
    for (const s of Object.values(this.stems)) this.stopSource(s?.src ?? null);
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) void ctx.close().catch(() => undefined);
  }

  // ---------------------------------------------------------------- ambience

  /** Drive the ambience beds (idempotent; called every frame). Cross-fades bed changes. */
  setAmbience(spec: AmbienceSpec | null): void {
    const ctx = this.ctx;
    if (!ctx || !this.ambienceBus) return;
    const want = new Map<SoundId, number>();
    if (spec && this.canPlay()) {
      if (spec.drone > 0) want.set('ambDrone', spec.drone);
      if (spec.sun > 0) want.set('ambSun', spec.sun);
      if (spec.bed && spec.bedLevel > 0) want.set(spec.bed, spec.bedLevel);
    }
    const t = ctx.currentTime;
    for (const b of this.beds) {
      const lvl = want.get(b.id);
      if (lvl === undefined) {
        if (!b.dying) {
          b.dying = true;
          b.gain.gain.cancelScheduledValues(t);
          b.gain.gain.setTargetAtTime(0, t, AMBIENCE_FADE / 4);
          try {
            b.src.stop(t + AMBIENCE_FADE + 0.2);
          } catch {
            /* stopped */
          }
        }
      } else if (!b.dying && Math.abs(lvl - b.level) > 0.01) {
        b.level = lvl;
        b.gain.gain.setTargetAtTime(SOUND_DEFS[b.id].volume * lvl, t, AMBIENCE_FADE / 4);
      }
    }
    for (const [id, lvl] of want) {
      if (this.beds.some((b) => b.id === id && !b.dying)) continue;
      const buffer = this.variantsOf(id)?.[0];
      if (!buffer) continue;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, t);
      gain.gain.setTargetAtTime(SOUND_DEFS[id].volume * lvl, t, AMBIENCE_FADE / 4);
      src.connect(gain);
      gain.connect(this.ambienceBus);
      // Start at a random point so beds do not always begin on the same breath.
      src.start(t, this.rnd() * buffer.duration);
      const bed: Bed = { id, src, gain, level: lvl, dying: false };
      src.onended = () => {
        const i = this.beds.indexOf(bed);
        if (i >= 0) this.beds.splice(i, 1);
        try {
          gain.disconnect();
        } catch {
          /* ignore */
        }
      };
      this.beds.push(bed);
    }
  }

  stopAmbience(): void {
    for (const b of this.beds.splice(0)) {
      b.src.onended = null;
      this.stopSource(b.src);
      try {
        b.gain.disconnect();
      } catch {
        /* ignore */
      }
    }
  }

  get ambienceIds(): SoundId[] {
    return this.beds.filter((b) => !b.dying).map((b) => b.id);
  }

  // ---------------------------------------------------------------- music

  /** Advance the adaptive score (real time, every frame). */
  updateMusic(dt: number, inputs: MusicInputs): void {
    const gains = this.director.update(Math.max(0, Math.min(0.25, dt)), inputs);
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    for (const id of STEM_IDS) {
      const s = this.stems[id];
      if (!s?.gain) continue;
      this.setGain(id, s.gain, gains[id], t);
    }
    if (this.ornamentGain) this.setGain('ornament', this.ornamentGain, gains.ornament, t);
    this.scheduleOrnaments(gains.ornament);
  }

  private setGain(key: string, node: GainNode, value: number, t: number): void {
    // Equal-power-ish layer curve: perceived crossfades stay smooth at low gains.
    const v = layerCurve(value);
    if (Math.abs((this.appliedGains[key] ?? -1) - v) < 0.002) return;
    this.appliedGains[key] = v;
    node.gain.setTargetAtTime(v, t, 0.06);
  }

  /** Start a stem on the shared timeline (sample-locked to the stems already playing). */
  private startStem(id: StemId): void {
    const ctx = this.ctx;
    const s = this.stems[id];
    if (!ctx || !s || !this.musicMenu) return;
    const when = ctx.currentTime + 0.05;
    if (this.musicT0 < 0) this.musicT0 = when;
    const offset = (((when - this.musicT0) % LOOP_SECONDS) + LOOP_SECONDS) % LOOP_SECONDS;
    const src = ctx.createBufferSource();
    src.buffer = s.buffer;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain);
    gain.connect(this.musicMenu);
    src.start(when, offset);
    s.src = src;
    s.gain = gain;
    this.appliedGains[id] = 0;
  }

  /** Bar-line ornaments: a bell phrase on chord changes now and then (generative variety). */
  private scheduleOrnaments(level: number): void {
    const ctx = this.ctx;
    if (!ctx || this.musicT0 < 0 || !this.ornamentGain) return;
    const pos = (ctx.currentTime - this.musicT0) / BAR;
    const bar = Math.floor(pos) + 1;
    if (bar <= this.nextOrnamentBar) return;
    if (bar - pos > 0.25) return; // decide shortly before the bar line
    this.nextOrnamentBar = bar;
    if (level < 0.1 || bar % 2 !== 0) return;
    const chord = (bar % LOOP_BARS) / 2;
    if (this.rnd() > 0.4) return;
    const choices = ORNAMENT_CHORD.map((c, i) => (c === chord && this.ornaments[i] && i !== this.lastOrnament ? i : -1)).filter((i) => i >= 0);
    if (!choices.length) return;
    const pick = choices[Math.floor(this.rnd() * choices.length)]!;
    this.lastOrnament = pick;
    const src = ctx.createBufferSource();
    src.buffer = this.ornaments[pick]!;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) {
      pan.pan.value = (this.rnd() * 2 - 1) * 0.5;
      src.connect(pan);
      pan.connect(this.ornamentGain);
    } else src.connect(this.ornamentGain);
    src.onended = () => {
      try {
        src.disconnect();
        pan?.disconnect();
      } catch {
        /* ignore */
      }
    };
    src.start(Math.max(ctx.currentTime, this.musicT0 + bar * BAR));
    this.ornamentsPlayed++;
  }

  /** End-of-contract sting on the music bus (rendered with the score's instruments). */
  playSting(id: StingId): boolean {
    const ctx = this.ctx;
    const b = this.stingBuffers[id];
    if (!ctx || !b || !this.musicDuckNode || ctx.state !== 'running' || this.hidden) return false;
    const src = ctx.createBufferSource();
    src.buffer = b;
    const g = ctx.createGain();
    g.gain.value = 0.9;
    src.connect(g);
    g.connect(this.musicDuckNode);
    src.onended = () => {
      try {
        src.disconnect();
        g.disconnect();
      } catch {
        /* ignore */
      }
    };
    src.start();
    this.stingsPlayed++;
    return true;
  }

  get musicState(): MusicState {
    return this.director.state;
  }

  get musicGains(): Readonly<LayerGains> {
    return this.director.gains;
  }

  get stemsReady(): number {
    return STEM_IDS.filter((id) => this.stems[id]?.src).length;
  }

  // ---------------------------------------------------------------- internals

  private buildGraph(ctx: AudioContext): void {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4;
    limiter.knee.value = 4;
    limiter.ratio.value = 16;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    // Safety soft-clip after the limiter: identity below ±0.9, smoothly saturating to ±1 above
    // (the compressor's 2 ms attack can let a transient through; this keeps it off hard clipping).
    const safety = ctx.createWaveShaper();
    safety.curve = softClipCurve(2049) as Float32Array<ArrayBuffer>;
    safety.oversample = 'none';
    limiter.connect(safety);
    safety.connect(ctx.destination);
    this.limiter = limiter;
    this.master = ctx.createGain();
    this.master.connect(limiter);
    this.duckBus = ctx.createGain();
    this.duckBus.connect(this.master);
    this.music = ctx.createGain();
    this.music.connect(this.duckBus);
    this.musicDuckNode = ctx.createGain();
    this.musicDuckNode.connect(this.music);
    this.musicMenu = ctx.createGain();
    this.musicMenu.gain.value = this.menuLevel;
    this.musicMenu.connect(this.musicDuckNode);
    this.ornamentGain = ctx.createGain();
    this.ornamentGain.gain.value = 0;
    this.ornamentGain.connect(this.musicMenu);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.duckBus);
    this.ambienceBus = ctx.createGain();
    this.ambienceBus.connect(this.sfx);
    for (let i = 0; i < PANNER_POOL; i++) this.freePanners.push(ctx.createPanner());
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (this.master) this.master.gain.value = volumeCurve(this.volumes.master);
    if (this.music) this.music.gain.value = volumeCurve(this.volumes.music);
    if (this.sfx) this.sfx.gain.value = volumeCurve(this.volumes.sfx);
  }

  private takePanner(pos: ReadonlyV3, reach: SoundReach): PannerNode | null {
    const ctx = this.ctx;
    const p = this.freePanners.pop() ?? null;
    if (!p || !ctx) return null;
    configurePanner(p, reach);
    setPannerPosition(ctx, p, pos);
    return p;
  }

  private releasePanner(p: PannerNode | null): void {
    if (!p) return;
    try {
      p.disconnect();
    } catch {
      /* not connected */
    }
    this.freePanners.push(p);
  }

  private stopSource(src: AudioBufferSourceNode | null): void {
    if (!src) return;
    try {
      src.stop();
    } catch {
      /* already stopped */
    }
    try {
      src.disconnect();
    } catch {
      /* ignore */
    }
  }

  private stopVoice(id: number): void {
    const v = this.voices.get(id);
    if (!v) {
      // Might be a loop's voice id.
      for (const l of this.loops.values()) if (l.voiceId === id) this.killLoop(l);
      this.allocator.release(id);
      return;
    }
    v.src.onended = null;
    try {
      v.src.stop();
    } catch {
      /* already stopped */
    }
    this.cleanupVoice(id);
  }

  private cleanupVoice(id: number): void {
    const v = this.voices.get(id);
    if (!v) return;
    this.voices.delete(id);
    this.allocator.release(id);
    try {
      v.src.disconnect();
      v.gain.disconnect();
    } catch {
      /* ignore */
    }
    this.releasePanner(v.panner);
  }

  private killLoop(l: Loop): void {
    if (this.loops.get(l.key) !== l) return;
    this.loops.delete(l.key);
    l.src.onended = null;
    try {
      l.src.stop();
    } catch {
      /* already stopped */
    }
    try {
      l.src.disconnect();
      l.gain.disconnect();
    } catch {
      /* ignore */
    }
    this.releasePanner(l.panner);
    this.allocator.release(l.voiceId);
  }

  /** Every SoundId that has finished rendering (diagnostics). */
  get readyIds(): number {
    return SOUND_IDS.filter((id) => this.isReady(id)).length;
  }
}

/** WaveShaper curve over [−1, 1]: identity up to ±0.9, then tanh-saturated toward ±1. */
export function softClipCurve(n: number): Float32Array {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    c[i] = a <= 0.9 ? x : Math.sign(x) * (0.9 + 0.1 * Math.tanh((a - 0.9) / 0.1));
  }
  return c;
}

/** Slider (0–100) → linear gain (perceptual curve). */
export const volumeCurve = (v: number): number => Math.pow(Math.max(0, Math.min(100, v)) / 100, 1.6);

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());
