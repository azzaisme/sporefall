/**
 * Validated persisted preferences (spec §11.5, §14.7). Key: `sporefall.settings.v1`.
 */
import { PLAYER } from '../config/player';
import { DEFAULT_DIFFICULTY, isDifficultyId, type DifficultyId } from '../config/difficulty';
import { clampNumber, isRecord, readBool, readEnum, safeParse, type SafeStorage } from './storage';
import { DEFAULT_BINDING_MAP, REMAPPABLE_ACTIONS, sanitizeBindingMap, type BindingMap } from './InputState';

export const SETTINGS_KEY = 'sporefall.settings.v1';
export const SETTINGS_VERSION = 1;

/** Quality presets. `ultra` (chunk 19) is opt-in only: never a default and never auto-selected. */
export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';
export type SprintMode = 'hold' | 'toggle';

export interface Settings {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  sensitivity: number;
  fov: number;
  renderScale: number;
  quality: QualityLevel;
  invertY: boolean;
  reducedMotion: boolean;
  cameraShake: boolean;
  headBob: boolean;
  damageNumbers: boolean;
  hints: boolean;
  systemMessages: boolean;
  highContrast: boolean;
  /** Mute everything without losing the slider positions. */
  muted: boolean;
  sprintMode: SprintMode;
  /** Remapped primary key per action (§4.1); validated, conflict-free. */
  bindings: BindingMap;
  /** Last difficulty chosen on the New Run screen (§10.2: default Normal). */
  lastDifficulty: DifficultyId;
}

export type NumericSettingKey = 'masterVolume' | 'musicVolume' | 'sfxVolume' | 'sensitivity' | 'fov' | 'renderScale';
export type BooleanSettingKey = 'invertY' | 'reducedMotion' | 'cameraShake' | 'headBob' | 'damageNumbers' | 'hints' | 'systemMessages' | 'highContrast' | 'muted';

export interface NumericRange {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export const SETTING_RANGES: Readonly<Record<NumericSettingKey, NumericRange>> = {
  masterVolume: { min: 0, max: 100, step: 1 },
  musicVolume: { min: 0, max: 100, step: 1 },
  sfxVolume: { min: 0, max: 100, step: 1 },
  sensitivity: { min: 0.2, max: 3, step: 0.05 },
  fov: { min: PLAYER.minFovDeg, max: PLAYER.maxFovDeg, step: 1 },
  renderScale: { min: 0.6, max: 1, step: 0.05 },
};

export const QUALITY_LEVELS: readonly QualityLevel[] = ['low', 'medium', 'high', 'ultra'];
export const SPRINT_MODES: readonly SprintMode[] = ['hold', 'toggle'];

/** Device-pixel-ratio cap per quality preset (§14.6). */
export const QUALITY_PIXEL_RATIO_CAP: Readonly<Record<QualityLevel, number>> = { low: 1, medium: 1.25, high: 1.5, ultra: 1.5 };

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  masterVolume: 80,
  musicVolume: 70,
  sfxVolume: 85,
  sensitivity: 1,
  fov: PLAYER.defaultFovDeg,
  renderScale: 1,
  quality: 'medium',
  invertY: false,
  reducedMotion: false,
  cameraShake: true,
  headBob: true,
  damageNumbers: true,
  hints: true,
  systemMessages: true,
  highContrast: false,
  muted: false,
  sprintMode: 'hold',
  bindings: DEFAULT_BINDING_MAP,
  lastDifficulty: DEFAULT_DIFFICULTY,
});

/** Validate an arbitrary parsed value into a complete Settings object. */
export function sanitizeSettings(raw: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  const src = isRecord(raw) && isRecord(raw.values) ? raw.values : isRecord(raw) ? raw : {};
  const num = (key: NumericSettingKey): number => {
    const r = SETTING_RANGES[key];
    return clampNumber(src[key], r.min, r.max, d[key]);
  };
  return {
    masterVolume: num('masterVolume'),
    musicVolume: num('musicVolume'),
    sfxVolume: num('sfxVolume'),
    sensitivity: num('sensitivity'),
    fov: num('fov'),
    renderScale: num('renderScale'),
    quality: readEnum(src.quality, QUALITY_LEVELS, d.quality),
    invertY: readBool(src.invertY, d.invertY),
    reducedMotion: readBool(src.reducedMotion, d.reducedMotion),
    cameraShake: readBool(src.cameraShake, d.cameraShake),
    headBob: readBool(src.headBob, d.headBob),
    damageNumbers: readBool(src.damageNumbers, d.damageNumbers),
    hints: readBool(src.hints, d.hints),
    systemMessages: readBool(src.systemMessages, d.systemMessages),
    highContrast: readBool(src.highContrast, d.highContrast),
    muted: readBool(src.muted, d.muted),
    sprintMode: readEnum(src.sprintMode, SPRINT_MODES, d.sprintMode),
    bindings: sanitizeBindingMap(src.bindings),
    lastDifficulty: isDifficultyId(src.lastDifficulty) ? src.lastDifficulty : d.lastDifficulty,
  };
}

export class SettingsStore {
  private current: Settings;
  private readonly listeners = new Set<(s: Readonly<Settings>, changed: readonly (keyof Settings)[]) => void>();

  constructor(private readonly storage: SafeStorage) {
    this.current = sanitizeSettings(safeParse(storage.read(SETTINGS_KEY)));
  }

  get values(): Readonly<Settings> {
    return this.current;
  }

  get persistent(): boolean {
    return this.storage.available;
  }

  /** Apply a partial update, validate, persist and notify. Returns the changed keys. */
  update(patch: Partial<Settings>): (keyof Settings)[] {
    const next = sanitizeSettings({ ...this.current, ...patch });
    // Value equality for the binding map (a new object every sanitise): keep the old reference.
    if (REMAPPABLE_ACTIONS.every((a) => next.bindings[a] === this.current.bindings[a])) next.bindings = this.current.bindings;
    const changed = (Object.keys(next) as (keyof Settings)[]).filter((k) => next[k] !== this.current[k]);
    if (changed.length === 0) return changed;
    this.current = next;
    this.save();
    for (const l of [...this.listeners]) l(this.current, changed);
    return changed;
  }

  /** Restore the default key bindings only (Controls tab). */
  resetBindings(): void {
    this.update({ bindings: DEFAULT_BINDING_MAP });
  }

  resetDefaults(): void {
    // Difficulty choice is a run preference, not a setting the Reset button should discard.
    this.update({ ...DEFAULT_SETTINGS, lastDifficulty: this.current.lastDifficulty });
  }

  onChange(listener: (s: Readonly<Settings>, changed: readonly (keyof Settings)[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private save(): void {
    this.storage.write(SETTINGS_KEY, JSON.stringify({ version: SETTINGS_VERSION, values: this.current }));
  }
}
