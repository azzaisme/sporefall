/**
 * SoundBank — the procedurally rendered SFX set (spec §13 weapon / mining / reward cues) and its
 * mixing metadata. Rendering is pure (`Synth`); this module only turns arrays into AudioBuffers.
 * Each id has 1–5 variations; playback adds ±6 % pitch variation (except musical pickup notes).
 */
import * as S from './Synth';

export type SoundId =
  | 'carbineShot' | 'dryClick' | 'reloadOut' | 'reloadIn' | 'reloadBolt' | 'swap'
  | 'miningLoop' | 'miningSparks' | 'crystalFracture' | 'shatterChime'
  | 'pickup0' | 'pickup1' | 'pickup2' | 'pickup3' | 'pickup4' | 'pickup5' | 'pickup6' | 'pickup7'
  | 'impactRock' | 'impactCrystal' | 'hitTick';

export interface SoundDef {
  readonly variants: number;
  /** 0 ambience … 3 UI/rewards/attacks (voice stealing). */
  readonly priority: number;
  readonly volume: number;
  readonly pitchVariation: number;
  readonly render: (sr: number, seed: number) => Float32Array;
}

const pickup = (i: number): SoundDef => ({ variants: 1, priority: 3, volume: 0.55, pitchVariation: 0, render: (sr, seed) => S.pickupNote(sr, seed, S.PICKUP_MOTIF_HZ[i]!) });

export const SOUND_DEFS: Readonly<Record<SoundId, SoundDef>> = {
  carbineShot: { variants: 4, priority: 2, volume: 0.62, pitchVariation: 0.06, render: S.carbineShot },
  dryClick: { variants: 2, priority: 2, volume: 0.7, pitchVariation: 0.06, render: S.dryClick },
  reloadOut: { variants: 1, priority: 2, volume: 0.75, pitchVariation: 0.04, render: S.reloadOut },
  reloadIn: { variants: 1, priority: 2, volume: 0.8, pitchVariation: 0.04, render: S.reloadIn },
  reloadBolt: { variants: 1, priority: 2, volume: 0.8, pitchVariation: 0.04, render: S.reloadBolt },
  swap: { variants: 1, priority: 2, volume: 0.6, pitchVariation: 0.05, render: S.swap },
  miningLoop: { variants: 1, priority: 2, volume: 0.42, pitchVariation: 0, render: (sr, seed) => S.miningLoop(sr, seed, 2) },
  miningSparks: { variants: 4, priority: 1, volume: 0.35, pitchVariation: 0.06, render: S.miningSparks },
  crystalFracture: { variants: 3, priority: 2, volume: 0.7, pitchVariation: 0.06, render: S.crystalFracture },
  shatterChime: { variants: 2, priority: 3, volume: 0.85, pitchVariation: 0.03, render: S.shatterChime },
  pickup0: pickup(0), pickup1: pickup(1), pickup2: pickup(2), pickup3: pickup(3),
  pickup4: pickup(4), pickup5: pickup(5), pickup6: pickup(6), pickup7: pickup(7),
  impactRock: { variants: 4, priority: 1, volume: 0.45, pitchVariation: 0.06, render: S.impactRock },
  impactCrystal: { variants: 3, priority: 1, volume: 0.5, pitchVariation: 0.06, render: S.impactCrystal },
  hitTick: { variants: 1, priority: 3, volume: 0.4, pitchVariation: 0.03, render: S.hitTick },
};

export const SOUND_IDS = Object.keys(SOUND_DEFS) as SoundId[];

export type SoundBank = Readonly<Record<SoundId, readonly AudioBuffer[]>>;

/** Pure render of every variation as Float32Arrays (tests use this without Web Audio). */
export function renderSoundData(sampleRate: number): Record<SoundId, Float32Array[]> {
  const out = {} as Record<SoundId, Float32Array[]>;
  let seed = 0x50f7;
  for (const id of SOUND_IDS) {
    const d = SOUND_DEFS[id];
    out[id] = [];
    for (let v = 0; v < d.variants; v++) out[id].push(d.render(sampleRate, (seed = (seed * 1664525 + 1013904223) >>> 0)));
  }
  return out;
}

export function renderSoundBank(ctx: BaseAudioContext): SoundBank {
  const data = renderSoundData(ctx.sampleRate);
  const bank = {} as Record<SoundId, AudioBuffer[]>;
  for (const id of SOUND_IDS) {
    bank[id] = data[id].map((arr) => {
      const b = ctx.createBuffer(1, arr.length, ctx.sampleRate);
      b.copyToChannel(arr as Float32Array<ArrayBuffer>, 0);
      return b;
    });
  }
  return bank;
}

/** Pickup note id for a position in the ascending motif. */
export function pickupSound(step: number): SoundId {
  return `pickup${Math.max(0, Math.min(7, step))}` as SoundId;
}
