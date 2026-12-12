/**
 * Render quality presets (spec §12.2, §14.6) and the post-processing hookup.
 *
 * One profile per `Settings.quality`; `GameApp.applySettings` pushes the active profile into every
 * consumer through `RenderQuality.apply(level)` (and chunk 13's settings UI only has to change the
 * setting). What a preset really changes:
 *  - pixel ratio cap and render-scale multiplier (device `maxPixelRatio`),
 *  - sun shadows: resolution, cascades, distance, filter (Low = one small cascade near the player),
 *  - post: HDR CameraFrame with restrained bloom on emissives (Medium/High), SSAO contact shading
 *    (High); Low renders straight to the back buffer with the camera's own ACES tone mapping,
 *  - FX sprite budget (`FxBatch.budgetScale`).
 * The CameraFrame is only created when the device can render an HDR format; any failure falls back
 * to the Low path (no post) and is recorded in `PostFx.failure` (diagnostics / tests).
 */
import { CameraFrame, SHADOW_PCF3_32F, SHADOW_PCF5_32F, SSAOTYPE_LIGHTING, SSAOTYPE_NONE, TONEMAP_ACES, type AppBase, type CameraComponent } from 'playcanvas';
import type { QualityLevel } from '../app/SettingsStore';

export interface QualityProfile {
  readonly level: QualityLevel;
  /** devicePixelRatio cap (before render scale). */
  readonly pixelRatioCap: number;
  /** Multiplier on the user's render-scale slider. */
  readonly renderScale: number;
  readonly shadows: { readonly resolution: number; readonly cascades: number; readonly distance: number; readonly type: number };
  /** HDR post (bloom) through CameraFrame. */
  readonly post: boolean;
  /** Bloom intensity (engine range 0–0.1) and threshold (scene-referred). */
  readonly bloom: { readonly intensity: number; readonly threshold: number; readonly blurLevel: number; readonly highQuality: boolean };
  /** Screen-space contact occlusion. */
  readonly ssao: boolean;
  /** Fraction of every FX batch's sprite pool (~250 Low / ~700 Medium active particles). */
  readonly fxBudget: number;
}

export const QUALITY_PROFILES: Readonly<Record<QualityLevel, QualityProfile>> = {
  low: {
    level: 'low', pixelRatioCap: 1, renderScale: 0.72,
    shadows: { resolution: 1024, cascades: 1, distance: 26, type: SHADOW_PCF3_32F },
    post: false, bloom: { intensity: 0, threshold: 1, blurLevel: 0, highQuality: false }, ssao: false, fxBudget: 0.4,
  },
  medium: {
    level: 'medium', pixelRatioCap: 1.25, renderScale: 0.9,
    shadows: { resolution: 2048, cascades: 2, distance: 42, type: SHADOW_PCF3_32F },
    post: true, bloom: { intensity: 0.022, threshold: 0.85, blurLevel: 12, highQuality: false }, ssao: false, fxBudget: 1,
  },
  high: {
    level: 'high', pixelRatioCap: 1.5, renderScale: 1,
    shadows: { resolution: 2048, cascades: 2, distance: 52, type: SHADOW_PCF5_32F },
    post: true, bloom: { intensity: 0.028, threshold: 0.8, blurLevel: 14, highQuality: true }, ssao: true, fxBudget: 1,
  },
};

/** Effective device pixel ratio for a preset and the user's render-scale slider (§14.6). */
export function effectivePixelRatio(level: QualityLevel, userScale: number, devicePixelRatio: number): number {
  const p = QUALITY_PROFILES[level];
  const scale = Math.max(0.5, Math.min(1, userScale * p.renderScale));
  return Math.min(devicePixelRatio, p.pixelRatioCap) * scale;
}

/** Bloom/SSAO wrapper around one camera. Safe to call `apply` repeatedly; `destroy` releases it. */
export class PostFx {
  private frame: CameraFrame | null = null;
  failure: string | null = null;
  enabled = false;

  constructor(private readonly app: AppBase, private readonly camera: CameraComponent) {}

  apply(profile: QualityProfile): void {
    if (!profile.post || this.failure) {
      this.setEnabled(false);
      return;
    }
    try {
      if (!this.frame) this.frame = new CameraFrame(this.app, this.camera);
      const f = this.frame;
      f.rendering.toneMapping = TONEMAP_ACES;
      f.rendering.samples = 1;
      f.bloom.intensity = profile.bloom.intensity;
      f.bloom.threshold = profile.bloom.threshold;
      f.bloom.blurLevel = profile.bloom.blurLevel;
      f.bloom.highQuality = profile.bloom.highQuality;
      f.ssao.type = profile.ssao ? SSAOTYPE_LIGHTING : SSAOTYPE_NONE;
      if (profile.ssao) {
        f.ssao.intensity = 0.4;
        f.ssao.radius = 22;
        f.ssao.samples = 10;
        f.ssao.power = 4;
        f.ssao.scale = 0.5;
      }
      f.vignette.intensity = 0;
      f.update();
      if (!f.enabled) f.enabled = true;
      this.enabled = true;
    } catch (err) {
      this.failure = err instanceof Error ? err.message : String(err);
      console.warn('[SPOREFALL] post-processing unavailable, using the Low path:', this.failure);
      this.destroyFrame();
    }
  }

  setEnabled(on: boolean): void {
    if (!on) {
      if (this.frame) this.frame.enabled = false;
      this.enabled = false;
    }
  }

  private destroyFrame(): void {
    try {
      this.frame?.destroy();
    } catch {
      /* already released */
    }
    this.frame = null;
    this.enabled = false;
  }

  destroy(): void {
    this.destroyFrame();
  }
}
