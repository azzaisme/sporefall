/**
 * Offline audio harness shared by the analysis tests and the WAV preview exporter: renders the
 * score stems once, builds the music mix of any MusicDirector state exactly as the mixer layers it
 * (layer curve × stem), and places SFX cues at a distance through the same distance model, panner
 * and default bus gains the game uses. Pure JS (no Web Audio) — what nobody has listened to yet is
 * measured here.
 */
import { MUSIC_SR, renderStem, STEM_IDS, type StemId } from '../../src/audio/Music';
import { layerCurve, targetsFor, type MusicState } from '../../src/audio/MusicDirector';
import { stereo, type Stereo } from '../../src/audio/MusicDsp';
import { SOUND_DEFS, type SoundId } from '../../src/audio/SoundBank';
import { renderSoundData } from '../../src/audio/SoundRecipes';
import { distanceGain } from '../../src/audio/Spatial';
import { volumeCurve } from '../../src/audio/AudioManager';

/** Default settings (SettingsStore): master 80, music 70, SFX 85. */
export const BUS = { master: volumeCurve(80), music: volumeCurve(70), sfx: volumeCurve(85) };

let stems: Record<StemId, Stereo> | null = null;
export function allStems(): Record<StemId, Stereo> {
  if (!stems) {
    stems = {} as Record<StemId, Stereo>;
    for (const id of STEM_IDS) stems[id] = renderStem(id, MUSIC_SR);
  }
  return stems;
}

/** Music of a director state (targets after tier colouring), at full slider gain (pre-bus). */
export function stateMix(state: MusicState, tier = 0): Stereo {
  const s = allStems();
  const t = targetsFor(state, tier);
  const n = s.explore.l.length;
  const out = stereo(n);
  for (const id of STEM_IDS) {
    const g = layerCurve(t[id]);
    if (g <= 0) continue;
    const src = s[id];
    for (let i = 0; i < n; i++) {
      out.l[i]! += src.l[i]! * g;
      out.r[i]! += src.r[i]! * g;
    }
  }
  return out;
}

export function scaleStereo(s: Stereo, k: number): Stereo {
  return { l: s.l.map((v) => v * k), r: s.r.map((v) => v * k) };
}

let sfxCache: Partial<Record<SoundId, Float32Array[]>> = {};
export function cue(id: SoundId, sr = 48000): Float32Array[] {
  if (!sfxCache[id]) sfxCache = { ...sfxCache, ...renderSoundData(sr, [id]) };
  return sfxCache[id]!;
}

/**
 * Level of a cue as heard (one channel): def volume × SFX bus × master × distance (reach model) ×
 * equal-power front pan (−3 dB) for spatial cues. `distance` null = non-spatial (UI / own weapon).
 */
export function heardGain(id: SoundId, distance: number | null): number {
  const d = SOUND_DEFS[id];
  const spatial = distance === null ? 1 : distanceGain(d.reach ?? 'near', distance) * Math.SQRT1_2;
  return d.volume * BUS.sfx * BUS.master * spatial;
}
