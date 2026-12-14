// A bounded buffer keeps per-frame work constant. Only opening the report
// sorts the intervals, using a copy so play can continue afterwards.
export class Benchmark {
  private times = new Float64Array(7200);
  private sizes = new Uint32Array(this.times.length);
  private scenes = new Uint8Array(this.times.length);
  private last?: number;
  private total = 0;
  resume() {
    this.last = undefined;
  }
  clear() {
    this.total = 0;
    this.resume();
  }
  frame(now: number, width: number, height: number, scene: number) {
    if (this.last !== undefined && now > this.last) {
      const i = this.total++ % this.times.length;
      this.times[i] = now - this.last;
      this.sizes[i] = width * 65536 + height;
      this.scenes[i] = scene;
    }
    this.last = now;
  }
  report() {
    const n = Math.min(this.total, this.times.length);
    if (!n) return ["No frames yet. Resume play to start sampling."];
    const times = this.times.slice(0, n).sort();
    const ms = times.reduce((a, b) => a + b, 0);
    const worst = Math.ceil(n / 100);
    const low = (1000 * worst) / times.slice(-worst).reduce((a, b) => a + b, 0);
    const size = (v: number) => (v >>> 16) + " × " + (v & 65535);
    const sizes = this.sizes.subarray(0, n);
    const min = Math.min(...sizes),
      max = Math.max(...sizes);
    const scenes = ["Exploration", "Combat", "Flight"].flatMap((name, id) => {
      let sum = 0,
        count = 0;
      for (let i = 0; i < n; i++)
        if (this.scenes[i] === id) {
          sum += this.times[i];
          count++;
        }
      return count
        ? [
            name +
              "   " +
              ((1000 * count) / sum).toFixed(1) +
              " FPS  ·  " +
              (sum / 1000).toFixed(1) +
              " s",
          ]
        : [];
    });
    return [
      (this.total > n ? "Latest " : "") +
        n +
        " frame intervals  ·  " +
        (ms / 1000).toFixed(1) +
        " s of play",
      "Average " +
        ((1000 * n) / ms).toFixed(1) +
        " FPS   ·   1% low " +
        (n >= 100 ? low.toFixed(1) + " FPS" : "needs 100 frames"),
      "Frame time   p50 " +
        times[Math.ceil(n * 0.5) - 1].toFixed(1) +
        " ms   ·   p95 " +
        times[Math.ceil(n * 0.95) - 1].toFixed(1) +
        " ms",
      ...scenes,
      "Render size   " + size(min) + (max === min ? "" : " to " + size(max)),
    ];
  }
}

export function deviceInfo(canvas: HTMLCanvasElement) {
  // Some browsers deliberately mask the GPU or omit hardware properties.
  let renderer = "Unavailable";
  try {
    const gl = canvas.getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    if (gl)
      renderer =
        gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) ||
        renderer;
  } catch {}
  const ua = navigator.userAgent;
  const browser =
    ua.match(/(?:Edg|OPR|Firefox)\/\d+/)?.[0] ??
    ua.match(/(?:Chrome|CriOS)\/\d+/)?.[0] ??
    (ua.includes("Safari/")
      ? "Safari " + (ua.match(/Version\/(\d+)/)?.[1] ?? "")
      : "Unknown browser");
  const platform =
    ua.match(/Android|iPhone|iPad|Windows|CrOS|Mac OS X|Linux/)?.[0] ??
    "Unknown OS";
  const ram = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return [
    "Platform   " + platform + "  ·  " + browser,
    "WebGL 2 renderer   " + renderer,
    "Logical CPUs   " +
      (navigator.hardwareConcurrency || "Unavailable") +
      (ram ? "  ·  Approx. device memory " + ram + " GB" : ""),
    "Viewport   " +
      innerWidth +
      " × " +
      innerHeight +
      " CSS px  ·  DPR " +
      devicePixelRatio.toFixed(2),
  ];
}
