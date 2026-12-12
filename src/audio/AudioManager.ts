/**
 * AudioManager — the game's single Web Audio mixer (spec §13), owned by GameApp (persistent; never
 * re-created on restart).
 *  - The AudioContext is created (once) and resumed ONLY from a trusted user gesture (`unlock`);
 *    before that every call is a silent no-op, so the game is fully playable muted.
 *  - Buses: master (→ limiter → destination), music, SFX; volumes from Settings (0–100).
 *  - Buffers are rendered procedurally (`SoundBank`) on unlock at the context's sample rate.
 *  - One-shots: voice cap with priority stealing; ±6 % pitch variation from a dedicated audio RNG
 *    (seeded separately from gameplay RNG); spatial sounds go through a pool of PannerNodes with
 *    inverse distance attenuation and equal-power panning relative to the camera listener.
 *  - Loops (mining beam) have attack/release envelopes and are stopped on release, pause, death and
 *    restart (`stopLoops` / `stopAll`) — no ghost sounds.
 */
import { mulberry32 } from '../math/seededRandom';
import type { ReadonlyV3 } from '../math/vec3';
import { SOUND_DEFS, renderSoundBank, type SoundBank, type SoundId } from './SoundBank';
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
  /** Route through the music bus (musical stings follow the music volume). */
  music?: boolean;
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

const MAX_VOICES = 28;
const PANNER_POOL = 16;

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  /** Shared duck stage for music + SFX (global-response audio drop). */
  private duckBus: GainNode | null = null;
  private sfx: GainNode | null = null;
  private bank: SoundBank | null = null;
  private readonly allocator = new VoiceAllocator(MAX_VOICES);
  private readonly voices = new Map<number, Voice>();
  private readonly loops = new Map<string, Loop>();
  private readonly freePanners: PannerNode[] = [];
  private readonly rnd = mulberry32(0xa0d10);
  private volumes = { master: 80, music: 70, sfx: 85 };
  private paused = false;
  /** Diagnostics / tests. */
  contextsCreated = 0;
  played = 0;
  unlockError = '';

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

  get dropped(): number {
    return this.allocator.dropped;
  }

  /** Call from a trusted user gesture: creates the context once, then resumes it. */
  unlock(): void {
    if (typeof window === 'undefined') return;
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        const ctx = new Ctor({ latencyHint: 'interactive' });
        this.ctx = ctx;
        this.contextsCreated++;
        this.buildGraph(ctx);
        this.bank = renderSoundBank(ctx);
      }
      if (this.ctx.state === 'suspended' && !this.paused) void this.ctx.resume().catch(() => undefined);
    } catch (err) {
      this.unlockError = err instanceof Error ? err.message : String(err);
    }
  }

  setVolumes(master: number, music: number, sfx: number): void {
    this.volumes = { master, music, sfx };
    this.applyVolumes();
  }

  /** Listener at the camera (world space). */
  setListener(pos: ReadonlyV3, forward: ReadonlyV3, up: ReadonlyV3): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const l = ctx.listener;
    if (l.positionX) {
      const t = ctx.currentTime;
      l.positionX.setValueAtTime(pos.x, t);
      l.positionY.setValueAtTime(pos.y, t);
      l.positionZ.setValueAtTime(pos.z, t);
      l.forwardX.setValueAtTime(forward.x, t);
      l.forwardY.setValueAtTime(forward.y, t);
      l.forwardZ.setValueAtTime(forward.z, t);
      l.upX.setValueAtTime(up.x, t);
      l.upY.setValueAtTime(up.y, t);
      l.upZ.setValueAtTime(up.z, t);
    } else {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
  }

  /** Play a one-shot. Returns the voice id or 0 if silent/dropped. */
  play(id: SoundId, o: PlayOptions = {}): number {
    const ctx = this.ctx;
    const bank = this.bank;
    if (!ctx || !bank || !this.sfx || this.paused || ctx.state !== 'running') return 0;
    const def = SOUND_DEFS[id];
    const variants = bank[id];
    if (!variants || variants.length === 0) return 0;
    const a = this.allocator.acquire(def.priority, ctx.currentTime, false);
    if (!a) return 0;
    if (a.steal !== null) this.stopVoice(a.steal);
    const v = o.variant ?? Math.floor(this.rnd() * variants.length);
    const src = ctx.createBufferSource();
    src.buffer = variants[((v % variants.length) + variants.length) % variants.length]!;
    src.playbackRate.value = o.rate ?? 1 + (this.rnd() * 2 - 1) * def.pitchVariation;
    const gain = ctx.createGain();
    const out = o.music && this.music ? this.music : o.stinger && this.master ? this.master : this.sfx;
    gain.gain.value = def.volume * (o.volume ?? 1) * (o.stinger && !o.music ? this.sfx.gain.value : 1);
    src.connect(gain);
    const panner = o.position ? this.takePanner(o.position) : null;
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
    const ctx = this.ctx;
    const d = this.duckBus;
    if (!ctx || !d || this.paused || ctx.state !== 'running') return false;
    const t = ctx.currentTime;
    const g = d.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(Math.max(0.02, 1 - depth), t + attack);
    g.setValueAtTime(Math.max(0.02, 1 - depth), t + attack + hold);
    g.linearRampToValueAtTime(1, t + attack + hold + release);
    this.ducks++;
    return true;
  }

  /** Number of audio drops performed (tests / diagnostics). */
  ducks = 0;

  /** Start (or keep) a named loop with an attack ramp. */
  startLoop(key: string, id: SoundId, o: { attack?: number; volume?: number; position?: ReadonlyV3 } = {}): void {
    const ctx = this.ctx;
    const bank = this.bank;
    if (!ctx || !bank || !this.sfx || this.paused || ctx.state !== 'running') return;
    const existing = this.loops.get(key);
    if (existing && !existing.stopping) return;
    if (existing) this.killLoop(existing);
    const def = SOUND_DEFS[id];
    const a = this.allocator.acquire(def.priority, ctx.currentTime, true);
    if (!a) return;
    if (a.steal !== null) this.stopVoice(a.steal);
    const src = ctx.createBufferSource();
    src.buffer = bank[id]![0]!;
    src.loop = true;
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(def.volume * (o.volume ?? 1), t + (o.attack ?? 0.08));
    src.connect(gain);
    const panner = o.position ? this.takePanner(o.position) : null;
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

  /** Stop every loop immediately (pause / death / restart). */
  stopLoops(): void {
    for (const l of [...this.loops.values()]) this.killLoop(l);
  }

  /** Stop everything (session reset): no ghost sounds. */
  stopAll(): void {
    this.stopLoops();
    for (const id of [...this.voices.keys()]) this.stopVoice(id);
    this.allocator.clear();
  }

  /** Pause: stop loops, suspend the context. Resume restores it (only after a gesture unlocked it). */
  setPaused(paused: boolean): void {
    if (paused === this.paused) return;
    this.paused = paused;
    const ctx = this.ctx;
    if (!ctx) return;
    if (paused) {
      this.stopAll();
      void ctx.suspend().catch(() => undefined);
    } else if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  }

  get isPaused(): boolean {
    return this.paused;
  }

  dispose(): void {
    this.stopAll();
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) void ctx.close().catch(() => undefined);
  }

  // ---------------------------------------------------------------- internals

  private buildGraph(ctx: AudioContext): void {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;
    limiter.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.connect(limiter);
    this.duckBus = ctx.createGain();
    this.duckBus.connect(this.master);
    this.music = ctx.createGain();
    this.music.connect(this.duckBus);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.duckBus);
    for (let i = 0; i < PANNER_POOL; i++) {
      const p = ctx.createPanner();
      p.panningModel = 'equalpower';
      p.distanceModel = 'inverse';
      p.refDistance = 2.5;
      p.maxDistance = 80;
      p.rolloffFactor = 1.1;
      this.freePanners.push(p);
    }
    this.applyVolumes();
  }

  private applyVolumes(): void {
    const curve = (v: number) => Math.pow(Math.max(0, Math.min(100, v)) / 100, 1.6);
    if (this.master) this.master.gain.value = curve(this.volumes.master);
    if (this.music) this.music.gain.value = curve(this.volumes.music);
    if (this.sfx) this.sfx.gain.value = curve(this.volumes.sfx);
  }

  private takePanner(pos: ReadonlyV3): PannerNode | null {
    const ctx = this.ctx;
    const p = this.freePanners.pop() ?? null;
    if (!p || !ctx) return null;
    const t = ctx.currentTime;
    if (p.positionX) {
      p.positionX.setValueAtTime(pos.x, t);
      p.positionY.setValueAtTime(pos.y, t);
      p.positionZ.setValueAtTime(pos.z, t);
    } else p.setPosition(pos.x, pos.y, pos.z);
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
}
