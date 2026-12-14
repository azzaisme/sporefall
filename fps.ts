// Sample rendered frames against wall time. The simulation can run several
// fixed steps per frame and PlayCanvas caps its update delta after a stall.
export class FrameRate {
  private start?: number;
  private frames = 0;
  private label = "—";

  reset() {
    this.start = undefined;
    this.frames = 0;
    this.label = "—";
  }

  sample(now: number) {
    if (this.start === undefined) {
      this.start = now;
      return this.label;
    }
    this.frames++;
    const elapsed = now - this.start;
    if (elapsed >= 500) {
      const fps = (this.frames * 1000) / elapsed;
      this.label = fps.toFixed(fps < 10 ? 1 : 0);
      this.frames = 0;
      this.start = now;
    }
    return this.label;
  }
}
