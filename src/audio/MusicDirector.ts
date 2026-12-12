/**
 * MusicDirector — pure adaptive-music logic (spec §13: "dynamic music crossfade intensity over
 * 1–2 s based on alarm/encounter/global tier, avoid abrupt restarts every alarm change").
 *
 * The stems never restart: they loop sample-locked from the moment the score is ready, and the
 * director only moves each layer's gain toward a per-state target at a fixed slew rate (a full
 * 0 → 1 swing takes `CROSSFADE_SECONDS`). Intensity rises at once but only falls after the lower
 * level has held for `FALL_HOLD_SECONDS` (no flapping when the alarm hovers on a band edge).
 *
 * Inputs: phase, alarm band, global tier, heart encounter stage, extraction status + countdown,
 * flight, nearby combat, death. Output: layer gains (`explore`, `motif`, `tension`, `battle`,
 * `critical`), the ornament level and a readable `state` label for tests / diagnostics.
 */
import type { StemId } from './Music';

export type MusicPhase = 'none' | 'title' | 'briefing' | 'playing' | 'extraction' | 'escape' | 'victory' | 'defeat';
export type EncounterMusic = 'none' | 'telegraph' | 'fighting' | 'interval' | 'channel';
export type ExtractionMusic = 'dormant' | 'ready' | 'arming' | 'holdout' | 'open' | 'boarding' | 'boarded';

export interface MusicInputs {
  readonly phase: MusicPhase;
  /** Local alarm band of the active world (0 dormant … 3 hostile). */
  readonly band: number;
  /** Global hostility tier 0–3. */
  readonly tier: number;
  readonly encounter: EncounterMusic;
  readonly extraction: ExtractionMusic;
  /** Holdout seconds left (0 otherwise). */
  readonly countdown: number;
  readonly flying: boolean;
  /** Creatures engaged with the player nearby (chasing / attacking within ~20 m). */
  readonly engaged: number;
  readonly dead: boolean;
}

export type MusicState =
  | 'silent' | 'title' | 'briefing' | 'explore' | 'transit' | 'alert' | 'agitated' | 'hostile'
  | 'heart' | 'channel' | 'holdout' | 'countdown' | 'shuttle' | 'escape' | 'results' | 'afterglow' | 'death';

export type LayerId = StemId | 'ornament';
export const LAYER_IDS: readonly LayerId[] = ['explore', 'motif', 'tension', 'battle', 'critical', 'ornament'];
export type LayerGains = Record<LayerId, number>;

/** Director gain (0..1, linear slew) → stem amplitude: equal-power-ish so cross-fades feel even. */
export const layerCurve = (v: number): number => Math.sin((Math.max(0, Math.min(1, v)) * Math.PI) / 2);

export const CROSSFADE_SECONDS = 1.6;
/** Faster slew for hard cuts (death, escape, results). */
export const FAST_FADE_SECONDS = 0.9;
export const FALL_HOLD_SECONDS = 6;
/** After the end-of-run sting, a quiet bed returns. */
export const AFTERGLOW_DELAY = 7;
/** Countdown seconds under which the extraction build peaks. */
export const COUNTDOWN_PEAK = 15;

const Z: LayerGains = { explore: 0, motif: 0, tension: 0, battle: 0, critical: 0, ornament: 0 };
const g = (p: Partial<LayerGains>): LayerGains => ({ ...Z, ...p });

/** Target gains per state (before the tier colouring). */
export const STATE_TARGETS: Readonly<Record<MusicState, LayerGains>> = {
  silent: g({}),
  title: g({ explore: 0.8, motif: 1 }),
  briefing: g({ explore: 0.75, motif: 0.55 }),
  explore: g({ explore: 1, ornament: 1 }),
  transit: g({ explore: 0.9, motif: 0.45 }),
  alert: g({ explore: 1, tension: 0.55, ornament: 0.6 }),
  agitated: g({ explore: 0.9, tension: 0.9, battle: 0.25 }),
  hostile: g({ explore: 0.75, tension: 1, battle: 0.65 }),
  heart: g({ explore: 0.6, tension: 0.85, battle: 1 }),
  channel: g({ explore: 0.7, tension: 0.5, battle: 0.45, critical: 0.5 }),
  holdout: g({ explore: 0.5, tension: 0.85, battle: 1, critical: 0.8 }),
  countdown: g({ explore: 0.3, tension: 0.7, battle: 1, critical: 1 }),
  shuttle: g({ explore: 0.55, tension: 0.4, battle: 0.7, critical: 1 }),
  escape: g({ explore: 1, motif: 0.9 }),
  results: g({}),
  afterglow: g({ explore: 0.45, motif: 0.25 }),
  death: g({}),
};

/** Intensity rank for hysteresis between gameplay states (higher = more intense). */
const RANK: Partial<Record<MusicState, number>> = { explore: 0, transit: 0, alert: 1, agitated: 2, hostile: 3 };

export function classify(i: MusicInputs): MusicState {
  switch (i.phase) {
    case 'none': return 'silent';
    case 'title': return 'title';
    case 'briefing': return 'briefing';
    case 'escape': return 'escape';
    case 'victory':
    case 'defeat': return 'results';
    default: break;
  }
  if (i.dead) return 'death';
  const x = i.extraction;
  if (x === 'holdout') return i.countdown > 0 && i.countdown <= COUNTDOWN_PEAK ? 'countdown' : 'holdout';
  if (x === 'open' || x === 'boarding' || x === 'boarded') return 'shuttle';
  if (i.encounter === 'channel') return 'channel';
  if (i.encounter !== 'none') return 'heart';
  if (i.flying) return 'transit';
  // Ambient: alarm band, raised one step when creatures are actively engaging the player.
  let band = Math.max(0, Math.min(3, Math.round(i.band)));
  if (i.engaged >= 3) band = Math.max(band, 2);
  else if (i.engaged >= 1) band = Math.max(band, 1);
  return (['explore', 'alert', 'agitated', 'hostile'] as const)[band]!;
}

/** Tier colouring: the network's hostility tints even calm states (spec §8.4 tier changes). */
export function targetsFor(state: MusicState, tier: number): LayerGains {
  const t = { ...STATE_TARGETS[state] };
  const rank = RANK[state];
  if (rank !== undefined) {
    if (tier >= 1) t.tension = Math.max(t.tension, 0.15 + 0.1 * Math.min(3, tier));
    if (tier >= 3) {
      // Critical tier (escape active): an undercurrent of the extraction build everywhere.
      t.critical = Math.max(t.critical, 0.3);
      t.ornament = Math.min(t.ornament, 0.4);
    }
  }
  return t;
}

export class MusicDirector {
  readonly gains: LayerGains = { ...Z };
  state: MusicState = 'silent';
  /** State currently driving the targets (after hysteresis). */
  private held: MusicState = 'silent';
  private lowerFor = 0;
  private resultsFor = 0;
  private target: LayerGains = { ...Z };
  /** Number of state changes (diagnostics / tests). */
  transitions = 0;

  /** Advance by `dt` real seconds. Returns the current gains (smoothed). */
  update(dt: number, inputs: MusicInputs): Readonly<LayerGains> {
    const raw = classify(inputs);
    let next = raw;
    const rNew = RANK[raw];
    const rHeld = RANK[this.held];
    if (rNew !== undefined && rHeld !== undefined && rNew < rHeld) {
      // Falling intensity: only after the lower state has held for a while.
      this.lowerFor += dt;
      next = this.lowerFor >= FALL_HOLD_SECONDS ? raw : this.held;
    } else this.lowerFor = 0;
    if (next === 'results') {
      this.resultsFor += dt;
      if (this.resultsFor >= AFTERGLOW_DELAY) next = 'afterglow';
    } else this.resultsFor = 0;
    if (next !== this.held) {
      this.held = next;
      this.lowerFor = 0;
      this.transitions++;
    }
    this.state = this.held === 'results' && this.resultsFor >= AFTERGLOW_DELAY ? 'afterglow' : this.held;
    this.target = targetsFor(this.state, inputs.tier);
    const fast = this.state === 'death' || this.state === 'escape' || this.state === 'results';
    const step = dt / (fast ? FAST_FADE_SECONDS : CROSSFADE_SECONDS);
    for (const id of LAYER_IDS) {
      const cur = this.gains[id];
      const tgt = this.target[id];
      this.gains[id] = cur < tgt ? Math.min(tgt, cur + step) : Math.max(tgt, cur - step);
    }
    return this.gains;
  }

  get targets(): Readonly<LayerGains> {
    return this.target;
  }

  /** Jump straight to the targets (used when the score first becomes audible). */
  snap(): void {
    for (const id of LAYER_IDS) this.gains[id] = this.target[id];
  }

  reset(): void {
    for (const id of LAYER_IDS) this.gains[id] = 0;
    this.held = 'silent';
    this.state = 'silent';
    this.lowerFor = 0;
    this.resultsFor = 0;
  }
}
