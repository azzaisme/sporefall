/**
 * Diagnostics overlay (F3): fps, frame ms, draw calls, fixed steps, dropped steps, phase/overlay,
 * capture state and lifecycle counters (spec §14.6). Text updates at 4 Hz.
 */
import type { DiagnosticsSink, GameApp } from '../app/GameApp';
import type { ResourceScope } from '../app/ResourceScope';
import { el } from '../ui/dom';

export class Diagnostics implements DiagnosticsSink {
  private readonly node: HTMLElement;
  private visible = false;
  private accum = 0;
  private frames = 0;
  private frameTimeSum = 0;
  private worstFrame = 0;

  constructor(mount: HTMLElement, scope: ResourceScope) {
    this.node = el('pre', { id: 'diagnostics', attrs: { 'aria-hidden': 'true' } });
    this.node.hidden = true;
    mount.append(this.node);
    scope.add(() => this.node.remove());
  }

  get isVisible(): boolean {
    return this.visible;
  }

  toggle(): void {
    this.visible = !this.visible;
    this.node.hidden = !this.visible;
    this.accum = 1; // refresh immediately
  }

  frame(game: GameApp, realDt: number): void {
    this.frames++;
    this.frameTimeSum += realDt;
    this.worstFrame = Math.max(this.worstFrame, realDt);
    this.accum += realDt;
    if (!this.visible || this.accum < 0.25) return;
    const fps = this.frameTimeSum > 0 ? this.frames / this.frameTimeSum : 0;
    const avgMs = this.frames > 0 ? (this.frameTimeSum / this.frames) * 1000 : 0;
    const app = game.app;
    const s = game.stats();
    const v = game.session?.viewState;
    const w = game.session?.worldState;
    const lines = [
      `SPOREFALL diagnostics (F3)`,
      `fps        ${fps.toFixed(1)}   frame ${avgMs.toFixed(2)} ms  worst ${(this.worstFrame * 1000).toFixed(1)} ms`,
      `draw calls ${app?.stats.drawCalls.total ?? 0}`,
      `canvas     ${app?.graphicsDevice.width ?? 0}x${app?.graphicsDevice.height ?? 0}  pixelRatio ${(app?.graphicsDevice.maxPixelRatio ?? 0).toFixed(2)}`,
      `phase      ${s.phase} / overlay ${s.overlay}`,
      `capture    ${s.captured ? 'locked' : 'free'}  simulating ${s.simulating}  lockDenied ${s.lockDenied}`,
      `steps      total ${s.totalSteps}  dropped ${s.droppedSteps}  clampedFrames ${s.clampedFrames}`,
      `run        #${s.sessionId ?? '-'}  active ${s.activeSeconds.toFixed(2)} s  ticks ${s.sessionTicks}`,
      `lifecycle  sessions ${s.sessionsCreated}/${s.sessionsDisposed} live ${s.liveSessions}  entities ${s.entities}`,
      `listeners  bus ${s.busListeners}  dom ${s.domListeners}  scopes ${s.liveScopes}  updateHandlers ${s.updateHandlers}`,
      v ? `camera     ${v.x.toFixed(1)}, ${v.y.toFixed(1)}, ${v.z.toFixed(1)}  yaw ${v.yaw.toFixed(2)} pitch ${v.pitch.toFixed(2)}  alt ${v.altitude.toFixed(2)} m` : 'camera     -',
      w ? `world      ${w.name} r${w.radius} seed ${w.seed}  gen ${w.generationMs} ms  valid ${w.valid}  lod ${w.highLod ? 'high' : 'low'}` : 'world      -',
      w ? `content    deposits ${w.deposits}  solid ${w.solidProps}  decor ${w.decor}  anchors ${w.anchors}  nav ${w.navMain}/${w.navNodes}` : 'content    -',
      w ? `triangles  terrain ${w.terrainTriangles}  props ${w.propTriangles}  instanced groups ${w.instanceGroups}` : 'triangles  -',
      `errors     ${s.runtimeErrors.length}  rejectedTransitions ${s.rejectedTransitions}`,
    ];
    this.node.textContent = lines.join('\n');
    this.accum = 0;
    this.frames = 0;
    this.frameTimeSum = 0;
    this.worstFrame = 0;
  }
}
