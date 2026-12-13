/**
 * Benchmark mode (`#bench` in the URL): a self-driving frame-rate probe that also works on phones
 * and tablets, which have no mouse or keyboard. It lifts the touch-only gate, starts a run on the
 * curated first seed, emulates pointer capture so the simulation runs, slowly turns the camera,
 * and shows a large readout: average fps, 1 % low, p95 frame time, preset, canvas size, scene
 * triangles, shader programs and GPU. Buttons switch the quality preset (Low … Ultra), take a 20 s
 * sample of the current preset, or (SAMPLE ALL, chunk 19) cycle every preset and report a 20 s
 * sample of each in one tap. Nothing here runs without `#bench`.
 */
import type { GameApp } from '../app/GameApp';
import { QUALITY_LEVELS, type QualityLevel } from '../app/SettingsStore';
import { el, button } from '../ui/dom';

export function isBench(): boolean {
  try {
    return typeof window !== 'undefined' && window.location.hash === '#bench';
  } catch {
    return false;
  }
}

const WINDOW_S = 10;
const SAMPLE_MS = 20_000;
/** SAMPLE ALL: settle time after a preset switch (programs compile, dynamic resolution resets). */
const SETTLE_MS = 3_000;

export class Bench {
  private readonly node: HTMLElement;
  private readonly readout: HTMLElement;
  private readonly result: HTMLElement;
  private times: number[] = [];
  private last = 0;
  private orbit = true;
  private sampling: { until: number; frames: number[]; quality: string } | null = null;
  /** SAMPLE ALL queue: presets still to sample, and the lines reported so far. */
  private sweep: { queue: QualityLevel[]; lines: string[]; settleUntil: number; restore: QualityLevel } | null = null;
  private readonly gpu: string;

  constructor(private readonly game: GameApp, mount: HTMLElement) {
    this.gpu = gpuName();
    this.readout = el('pre', { className: 'bench-readout' });
    this.result = el('pre', { className: 'bench-result' });
    const start = button('START RUN', 'bench-start', { className: 'btn btn-primary' });
    start.addEventListener('click', () => this.start());
    const q = QUALITY_LEVELS.map((level) => {
      const b = button(level.toUpperCase(), `bench-q-${level}`, { className: 'btn' });
      b.addEventListener('click', () => {
        this.game.settings.update({ quality: level });
        this.times = [];
      });
      return b;
    });
    const orbit = button('ORBIT ON/OFF', 'bench-orbit', { className: 'btn' });
    orbit.addEventListener('click', () => { this.orbit = !this.orbit; });
    const sample = button('SAMPLE 20 S', 'bench-sample', { className: 'btn' });
    sample.addEventListener('click', () => {
      this.sweep = null;
      this.sampling = { until: performance.now() + SAMPLE_MS, frames: [], quality: this.game.settings.values.quality };
      this.result.textContent = 'sampling 20 s…';
    });
    const all = button('SAMPLE ALL', 'bench-sample-all', { className: 'btn' });
    all.addEventListener('click', () => this.sampleAll());
    const fs = button('FULLSCREEN', 'bench-fs', { className: 'btn' });
    fs.addEventListener('click', () => { void document.documentElement.requestFullscreen?.().catch(() => undefined); });
    const controls = el('div', {}, [
      el('div', { className: 'bench-row' }, [start, ...q]),
      el('div', { className: 'bench-row' }, [orbit, sample, all, fs]),
    ]);
    const hide = button('HIDE BUTTONS', 'bench-hide', { className: 'btn' });
    hide.addEventListener('click', () => {
      controls.hidden = !controls.hidden;
      hide.textContent = controls.hidden ? 'SHOW BUTTONS' : 'HIDE BUTTONS';
    });
    this.node = el('section', { id: 'bench', attrs: { 'aria-label': 'Benchmark' } }, [
      this.readout,
      this.result,
      controls,
      hide,
    ]);
    mount.append(this.node);
    requestAnimationFrame((t) => this.tick(t));
  }

  private start(): void {
    const g = this.game;
    if (g.phase === 'title') g.startRun('normal', 'SURVEY-12');
    // Skip the briefing as soon as the belt allows it; capture is emulated in bench mode.
    const go = (): void => {
      if (g.phase === 'briefing') g.skipBriefing(true);
      else if (g.phase === 'title') requestAnimationFrame(go);
      if (g.phase === 'playing' && !g.captured) g.input?.requestCapture();
      if (g.phase !== 'playing') setTimeout(go, 250);
    };
    go();
  }

  /** One tap: Low → Ultra, each preset settled for 3 s then sampled for 20 s; the user's preset is restored. */
  private sampleAll(): void {
    this.sampling = null;
    this.sweep = { queue: [...QUALITY_LEVELS], lines: [], settleUntil: 0, restore: this.game.settings.values.quality };
    this.nextSweep(performance.now());
  }

  private nextSweep(t: number): void {
    const sw = this.sweep;
    if (!sw) return;
    const level = sw.queue.shift();
    if (!level) {
      this.game.settings.update({ quality: sw.restore });
      this.result.textContent = ['SAMPLE ALL (20 s each)', ...sw.lines].join('\n');
      this.sweep = null;
      return;
    }
    this.game.settings.update({ quality: level });
    this.times = [];
    sw.settleUntil = t + SETTLE_MS;
    this.result.textContent = ['SAMPLE ALL: settling ' + level.toUpperCase() + '…', ...sw.lines].join('\n');
  }

  private tick(t: number): void {
    if (this.last > 0) {
      const dt = t - this.last;
      this.times.push(dt);
      const sw = this.sweep;
      if (sw && !this.sampling && sw.settleUntil > 0 && t >= sw.settleUntil) {
        sw.settleUntil = 0;
        this.sampling = { until: t + SAMPLE_MS, frames: [], quality: this.game.settings.values.quality };
        this.result.textContent = ['SAMPLE ALL: sampling ' + this.sampling.quality.toUpperCase() + ' 20 s…', ...sw.lines].join('\n');
      } else if (this.sampling) {
        this.sampling.frames.push(dt);
        if (t >= this.sampling.until) {
          const line = `${this.sampling.quality.toUpperCase().padEnd(6)} ${summarise(this.sampling.frames)}  ${this.costLine()}`;
          this.sampling = null;
          if (sw) {
            sw.lines.push(line);
            this.nextSweep(t);
          } else this.result.textContent = `20 s: ${line}`;
        }
      }
    }
    this.last = t;
    let sum = 0;
    for (let i = this.times.length - 1; i >= 0; i--) {
      sum += this.times[i] ?? 0;
      if (sum > WINDOW_S * 1000) { this.times.splice(0, i); break; }
    }
    if (this.orbit && this.game.simulating) this.game.input?.state.mouseMove(1.5, 0);
    if ((t | 0) % 4 === 0 || this.times.length % 15 === 0) this.render();
    requestAnimationFrame((n) => this.tick(n));
  }

  /** Draw calls, scene triangles and shader programs right now (for sample lines). */
  private costLine(): string {
    const r = this.game.renderState();
    const st = this.game.sceneStats();
    return `draws ${r.drawCalls}  tris ${fmtK(st.triangles)}  shaders ${st.shaders}  canvas ${st.canvas.width}×${st.canvas.height}`;
  }

  private render(): void {
    const r = this.game.renderState();
    const st = this.game.sceneStats();
    const c = st.canvas;
    this.readout.textContent = [
      `SPOREFALL BENCH  ${this.game.settings.values.quality.toUpperCase()}  ${this.game.phase}`,
      `last ${WINDOW_S}s: ${summarise(this.times)}`,
      `draw calls ${r.drawCalls}  triangles ${fmtK(st.triangles)}  shaders ${st.shaders}`,
      `aa ${r.aa}  scale ${r.sceneScale.toFixed(2)}×${r.dynamicScale.toFixed(2)}  shadows ${r.shadowResolution}×${r.cascades}`,
      `canvas ${c.width}×${c.height}  css ${c.cssWidth}×${c.cssHeight}  dpr ${c.dpr}`,
      `gpu ${this.gpu}`,
    ].join('\n');
  }
}

function fmtK(n: number): string {
  return n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : `${Math.round(n / 1000)}k`;
}

function summarise(frames: readonly number[]): string {
  if (frames.length < 2) return 'collecting…';
  const total = frames.reduce((a, b) => a + b, 0);
  const sorted = [...frames].sort((a, b) => b - a);
  const worst1 = sorted.slice(0, Math.max(1, Math.floor(sorted.length / 100)));
  const low1 = 1000 / (worst1.reduce((a, b) => a + b, 0) / worst1.length);
  const p95 = sorted[Math.floor(sorted.length * 0.05)] ?? 0;
  const worst = sorted[0] ?? 0;
  return `avg ${(1000 * frames.length / total).toFixed(0)} fps  1% low ${low1.toFixed(0)} fps  p95 ${p95.toFixed(1)} ms  worst ${worst.toFixed(0)} ms`;
}

function gpuName(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return 'unknown';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return 'unknown';
  }
}
