/**
 * Render quality presets (spec §12.2, §14.6) and the frame pipeline (chunk 17 render audit).
 *
 * One profile per `Settings.quality`; `GameApp.applySettings` pushes the active profile into every
 * consumer (`RunWorld.applyQuality`, `TitleBackdrop.applyQuality`). Chunk 17 pipeline, all presets:
 *
 *  1. The canvas backbuffer is NATIVE: CSS size × min(devicePixelRatio, preset cap), never scaled
 *     below the screen (the old render-scale shrank the canvas and the browser upscaled the whole
 *     frame, UI-adjacent viewmodel included). The device is created WITHOUT a multisampled
 *     backbuffer (`antialias: false`): nothing renders geometry into it any more, and on the
 *     owner's Iris Xe the MSAA backbuffer cost more than the whole bloom chain (qa/GPU_QA.md §5.2).
 *  2. The world renders into the CameraFrame's HDR target at `renderTargetScale` = preset render
 *     scale × the user's slider (Medium 0.9 keeps its integrated-GPU budget), then
 *  3. the VIEWMODEL renders into the same HDR target (`ViewmodelPassEffect`: its own camera, FOV,
 *     lights and a depth clear), so it gets the same anti-aliasing, tone mapping and bloom as the
 *     world (before chunk 17 it drew afterwards straight into the backbuffer: aliased world, MSAA
 *     gun, two tone-mapping paths),
 *  4. SMAA (engine `SmaaEffect`, resolve stage) anti-aliases the HDR image — geometry edges of the
 *     world AND the viewmodel, thin flora and strands, and shading edges MSAA cannot see;
 *     before chunk 17 Medium / High had NO anti-aliasing at all (`rendering.samples = 1`),
 *  5. bloom (Medium / High only) on genuinely bright emissives, SSAO (High only), then the compose
 *     pass tone-maps once and upscales to the native backbuffer (bilinear; no CAS sharpening —
 *     it re-sharpened the stair-steps SMAA had removed).
 * If the CameraFrame cannot be created (no HDR format etc.), the camera renders straight to the
 * backbuffer with its own tone mapping (no AA) and the failure is reported (`PostFx.failure`).
 */
import {
  CameraFrame,
  CameraFrameEffect,
  FRAMERESOURCE_SCENETARGET,
  GAMMA_NONE,
  RenderPass,
  RenderPassForward,
  SHADOW_PCF3_32F,
  SHADOW_PCF5_32F,
  SmaaEffect,
  SSAOTYPE_LIGHTING,
  SSAOTYPE_NONE,
  TONEMAP_NEUTRAL,
  TONEMAP_NONE,
  type AppBase,
  type CameraComponent,
  type GraphicsDevice,
  type Layer,
  type RenderTarget,
} from 'playcanvas';
import type { QualityLevel } from '../app/SettingsStore';

export interface QualityProfile {
  readonly level: QualityLevel;
  /** devicePixelRatio cap for the native backbuffer. */
  readonly pixelRatioCap: number;
  /** 3D render scale (× the user's slider) inside the HDR frame; the backbuffer stays native. */
  readonly renderScale: number;
  /**
   * Key-light shadows. `bias` / `normalBias` (chunk 17) scale with the texel size: the single
   * 0.25 / 0.06 pair was sized for Low's 1024 map and lifted contact shadows off the ground on
   * Medium / High (creatures and props looked pasted on).
   */
  readonly shadows: { readonly resolution: number; readonly cascades: number; readonly distance: number; readonly type: number; readonly bias: number; readonly normalBias: number };
  /** Bloom on (Medium / High). The HDR frame itself (AA + tone mapping) runs on every preset. */
  readonly post: boolean;
  /**
   * Bloom intensity (engine range 0–0.1) and threshold (scene-referred linear HDR, before
   * exposure). The engine's soft knee is threshold × 0.5, so the old 0.85 let anything above
   * ~0.43 (plain sun-lit caps, stalks, pale ground) bloom; 1.6 / 1.5 starts the knee at ~0.8,
   * above lit albedo, so only emissives (crystals, glow masks, hot spots, FX, the sun) bloom.
   */
  readonly bloom: { readonly intensity: number; readonly threshold: number; readonly blurLevel: number; readonly highQuality: boolean };
  /** Post anti-aliasing on the HDR frame. */
  readonly aa: { readonly smaa: boolean; readonly threshold: number; readonly searchSteps: number };
  /** Screen-space contact occlusion. */
  readonly ssao: boolean;
  /** Fraction of every FX batch's sprite pool (~250 Low / ~700 Medium active particles). */
  readonly fxBudget: number;
  /**
   * Chunk 18 shader-generated surface detail (art/ShaderDetail.ts): 0 = chunk-17 shading (Low),
   * 1 = albedo-only detail + crystal fresnel + cap back-light (Medium, ALU only),
   * 2 = + normal grit, crystal refraction and sparkle (High).
   */
  readonly shaderDetail: 0 | 1 | 2;
}

export const QUALITY_PROFILES: Readonly<Record<QualityLevel, QualityProfile>> = {
  low: {
    level: 'low', pixelRatioCap: 1, renderScale: 0.72,
    shadows: { resolution: 1024, cascades: 1, distance: 26, type: SHADOW_PCF3_32F, bias: 0.22, normalBias: 0.05 },
    post: false, bloom: { intensity: 0, threshold: 1, blurLevel: 0, highQuality: false },
    aa: { smaa: true, threshold: 0.12, searchSteps: 8 }, ssao: false, fxBudget: 0.4, shaderDetail: 0,
  },
  medium: {
    level: 'medium', pixelRatioCap: 1.25, renderScale: 0.9,
    shadows: { resolution: 2048, cascades: 2, distance: 42, type: SHADOW_PCF3_32F, bias: 0.12, normalBias: 0.035 },
    post: true, bloom: { intensity: 0.022, threshold: 1.6, blurLevel: 12, highQuality: false },
    aa: { smaa: true, threshold: 0.1, searchSteps: 16 }, ssao: false, fxBudget: 1, shaderDetail: 1,
  },
  high: {
    level: 'high', pixelRatioCap: 1.5, renderScale: 1,
    shadows: { resolution: 4096, cascades: 3, distance: 60, type: SHADOW_PCF5_32F, bias: 0.07, normalBias: 0.025 },
    post: true, bloom: { intensity: 0.026, threshold: 1.5, blurLevel: 14, highQuality: true },
    aa: { smaa: true, threshold: 0.08, searchSteps: 24 }, ssao: true, fxBudget: 1, shaderDetail: 2,
  },
  ultra: {
    level: 'ultra', pixelRatioCap: 1.5, renderScale: 1,
    shadows: { resolution: 4096, cascades: 3, distance: 60, type: SHADOW_PCF5_32F, bias: 0.07, normalBias: 0.025 },
    post: true, bloom: { intensity: 0.026, threshold: 1.5, blurLevel: 14, highQuality: true },
    aa: { smaa: true, threshold: 0.08, searchSteps: 24 }, ssao: true, fxBudget: 1, shaderDetail: 2,
  },
};

/**
 * Tone mapping (chunk 17): Khronos PBR NEUTRAL instead of the ACES fit. Measured on the game's own
 * emissive colours (IMPLEMENTATION_STATUS §37): ACES rotated authored hues by 14–17° as they got
 * bright (magenta caps 322° → 306°, gill orange 27° → 41°, hot spots 40° → 55°, Sporeling lime
 * 84° → 67°) and lifted mid-grey to 0.55; Neutral keeps every hue within ~3° and only desaturates
 * near peak, so emissives keep their colour instead of sliding to yellow-white. Neutral maps
 * mid-grey lower (0.41), so EXPOSURE restores the overall brightness of the ACES look.
 * Used by the HDR frame AND the cameras' own fallback path (no CameraFrame).
 */
export const TONE_MAPPING = TONEMAP_NEUTRAL;
export const EXPOSURE = 1.5;

/** Native backbuffer pixel ratio for a preset: min(devicePixelRatio, cap). */
export function backbufferPixelRatio(level: QualityLevel, devicePixelRatio: number): number {
  return Math.min(Math.max(0.5, devicePixelRatio || 1), QUALITY_PROFILES[level].pixelRatioCap);
}

/** 3D scale inside the HDR frame: preset render scale × the user's slider, clamped 0.5–1. */
export function sceneRenderScale(level: QualityLevel, userScale: number): number {
  return Math.max(0.5, Math.min(1, userScale * QUALITY_PROFILES[level].renderScale));
}

/**
 * Effective 3D pixel ratio (backbuffer ratio × 3D scale): what the settings readout shows and what
 * the old canvas-scaling path used to set as the device pixel ratio.
 */
export function effectivePixelRatio(level: QualityLevel, userScale: number, devicePixelRatio: number): number {
  return backbufferPixelRatio(level, devicePixelRatio) * sceneRenderScale(level, userScale);
}

/**
 * QA only (test build): per-cause A/B overrides for the chunk 17 audit, read from
 * `localStorage['sporefall.renderDebug']` (e.g. `{"smaa":false,"sharpness":0}`). Compiled out of
 * the shipped build (`__SPOREFALL_TEST_HOOKS__` is false there).
 */
interface RenderDebug { shaderDetail?: 0 | 1 | 2; haze?: boolean; vista?: boolean; spawnPitch?: number; dynamicResolution?: boolean; shadowBias?: number; normalBias?: number; geo?: Partial<{ normals: boolean; organic: boolean; floor: boolean; ao: boolean }>; smaa?: boolean; sharpness?: number; scale?: number; toneMapping?: number; exposure?: number; bloomIntensity?: number; bloomThreshold?: number }
export function renderDebug(): RenderDebug {
  if (!__SPOREFALL_TEST_HOOKS__) return {};
  try {
    return JSON.parse(localStorage.getItem('sporefall.renderDebug') ?? '{}') as RenderDebug;
  } catch {
    return {};
  }
}

/** The user's render-scale slider (set by GameApp before profiles are applied). */
let userRenderScale = 1;
export function setUserRenderScale(v: number): void {
  userRenderScale = v;
}

/** Overlay rendered into the HDR frame after the scene: the first-person viewmodel. */
export interface FrameOverlay {
  readonly camera: CameraComponent;
  readonly layer: Layer;
}

/**
 * Renders the viewmodel layer with its own camera into the CameraFrame's scene target after the
 * world (post-scene stage): depth cleared (the viewmodel camera's clear flags), colour kept, HDR
 * linear output (tone mapping / gamma happen once, in the compose pass). The viewmodel camera
 * stays enabled (its layer is culled for it as before) but its own frame pass is a disabled no-op.
 */
class ViewmodelPassEffect extends CameraFrameEffect {
  private pass: RenderPassForward | null = null;
  private readonly idle: RenderPass;

  constructor(device: GraphicsDevice, private readonly app: AppBase, private readonly overlay: FrameOverlay) {
    super(device, 'viewmodelOverlay', { requires: [FRAMERESOURCE_SCENETARGET] });
    this.idle = new RenderPass(device);
    this.idle.enabled = false;
  }

  override createPasses(...[resources, passes]: Parameters<CameraFrameEffect['createPasses']>): void {
    const rt = (resources as Record<string, unknown>)[FRAMERESOURCE_SCENETARGET] as RenderTarget;
    const p = new RenderPassForward(this.device, this.app.scene, this.overlay.camera);
    p.gammaCorrection = GAMMA_NONE;
    p.toneMapping = TONEMAP_NONE;
    p.init(rt);
    p.addLayer(this.overlay.layer, false, true);
    p.addLayer(this.overlay.layer, true, false);
    this.pass = p;
    passes.postScene.push(p);
  }

  override destroyPasses(): void {
    this.pass?.destroy();
    this.pass = null;
  }

  /** Viewmodel camera draws only through this effect while the frame is enabled. */
  bindCamera(on: boolean): void {
    const cam = this.overlay.camera;
    const has = cam.framePasses.includes(this.idle);
    if (on && !has) cam.framePasses = [this.idle];
    else if (!on && has) cam.framePasses = [];
  }

  override destroy(): void {
    this.bindCamera(false);
    super.destroy();
    this.idle.destroy();
  }
}

/**
 * True when WebGL runs on a SOFTWARE rasteriser (SwiftShader, llvmpipe, Microsoft Basic Render
 * Driver…). SMAA's three full-screen passes cost a fraction of a millisecond on any GPU but
 * ~100–250 ms per frame on a CPU rasteriser (chunk 17, measured in headless SwiftShader: Medium
 * first view ~200 ms/frame without SMAA, ~320–480 ms with it), so auto-quality turns SMAA off
 * there — such a device is the slowest a player can have. QA captures force it back on through
 * the test-build override (`renderDebug().smaa`), so screenshots still show the GPU image.
 */
let softwareRenderer: boolean | null = null;
export function isSoftwareRenderer(device: GraphicsDevice): boolean {
  if (softwareRenderer !== null) return softwareRenderer;
  let name = '';
  try {
    const gl = (device as unknown as { gl?: WebGL2RenderingContext }).gl;
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    name = String((ext && gl?.getParameter(ext.UNMASKED_RENDERER_WEBGL)) ?? (device as unknown as { unmaskedRenderer?: string }).unmaskedRenderer ?? '');
  } catch {
    name = '';
  }
  softwareRenderer = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  return softwareRenderer;
}

/** The HDR frame around one camera. Safe to call `apply` repeatedly; `destroy` releases it. */
export class PostFx {
  private frame: CameraFrame | null = null;
  private smaa: SmaaEffect | null = null;
  private overlayFx: ViewmodelPassEffect | null = null;
  failure: string | null = null;
  /** HDR frame active (AA + tone mapping; every preset unless it failed). */
  enabled = false;
  /** Bloom active. */
  bloom = false;
  /** AA in effect ('smaa' | 'none'). */
  aa = 'none';
  /** 3D render scale in effect inside the frame. */
  sceneScale = 1;
  /** Dynamic-resolution multiplier (≤ 1, `DynamicResolution`). */
  private dynamic = 1;
  private profile: QualityProfile | null = null;

  /** Apply a dynamic-resolution multiplier without touching anything else. */
  setDynamicScale(k: number): void {
    if (Math.abs(k - this.dynamic) < 1e-4) return;
    this.dynamic = k;
    if (this.profile && this.frame && this.enabled) this.apply(this.profile);
  }

  constructor(private readonly app: AppBase, private readonly camera: CameraComponent, private readonly overlay: FrameOverlay | null = null) {}

  apply(profile: QualityProfile): void {
    this.app.scene.exposure = renderDebug().exposure ?? EXPOSURE;
    if (this.failure) {
      this.setEnabled(false);
      return;
    }
    // Software rasteriser + a preset without bloom (Low): SMAA is off there anyway, so the HDR
    // frame would only add a full-resolution compose pass. Render straight to the (non-MSAA)
    // backbuffer instead — still cheaper than pre-chunk-17 Low. QA captures force SMAA on, which
    // keeps the frame.
    if (!profile.post && renderDebug().smaa !== true && isSoftwareRenderer(this.app.graphicsDevice)) {
      this.setEnabled(false);
      this.aa = 'none (software renderer)';
      return;
    }
    try {
      if (!this.frame) {
        this.frame = new CameraFrame(this.app, this.camera);
        if (this.overlay) {
          this.overlayFx = new ViewmodelPassEffect(this.app.graphicsDevice, this.app, this.overlay);
          this.frame.addEffect(this.overlayFx);
        }
        this.smaa = new SmaaEffect(this.app.graphicsDevice);
        this.frame.addEffect(this.smaa);
      }
      const f = this.frame;
      const dbg = renderDebug();
      this.profile = profile;
      const scale = dbg.scale ?? Math.max(0.5, sceneRenderScale(profile.level, userRenderScale) * this.dynamic);
      f.rendering.toneMapping = dbg.toneMapping ?? TONE_MAPPING;
      f.rendering.samples = 1;
      f.rendering.renderTargetScale = scale;
      // No contrast-adaptive sharpening: A/B showed CAS (0.35) re-creating the stair-steps SMAA
      // removes, once the 0.9× image is upscaled (qa/render-audit/01-aa-*).
      f.rendering.sharpness = dbg.sharpness ?? 0;
      const smaa = this.smaa!;
      smaa.enabled = dbg.smaa ?? (profile.aa.smaa && !isSoftwareRenderer(this.app.graphicsDevice));
      smaa.threshold = profile.aa.threshold;
      smaa.maxSearchSteps = profile.aa.searchSteps;
      f.bloom.intensity = dbg.bloomIntensity ?? (profile.post ? profile.bloom.intensity : 0);
      f.bloom.threshold = dbg.bloomThreshold ?? profile.bloom.threshold;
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
      this.overlayFx?.bindCamera(true);
      this.enabled = true;
      this.bloom = profile.post && profile.bloom.intensity > 0;
      this.aa = smaa.enabled ? 'smaa' : profile.aa.smaa ? 'none (software renderer)' : 'none';
      this.sceneScale = scale;
    } catch (err) {
      this.failure = err instanceof Error ? err.message : String(err);
      console.warn('[SPOREFALL] HDR frame unavailable, rendering straight to the backbuffer:', this.failure);
      this.destroyFrame();
    }
  }

  setEnabled(on: boolean): void {
    if (!on) {
      if (this.frame) this.frame.enabled = false;
      this.overlayFx?.bindCamera(false);
      this.enabled = false;
      this.bloom = false;
      this.aa = 'none';
      this.sceneScale = 1;
    }
  }

  private destroyFrame(): void {
    try {
      this.overlayFx?.destroy();
      this.smaa?.destroy();
      this.frame?.destroy();
    } catch {
      /* already released */
    }
    this.frame = null;
    this.smaa = null;
    this.overlayFx = null;
    this.enabled = false;
    this.bloom = false;
    this.aa = 'none';
    this.sceneScale = 1;
  }

  destroy(): void {
    this.destroyFrame();
  }
}
