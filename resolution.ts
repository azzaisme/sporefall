// Accumulate pressure across an uneven sequence of long frames. Require a
// longer stable interval before trying a higher resolution to avoid flapping.
export class ResolutionBudget {
  scale = 1;
  private debt = 0;
  private stable = 0;
  private cooldown = 0;
  private recovery = 3;
  update(dt: number) {
    if (!Number.isFinite(dt) || dt <= 0) return false;
    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - Math.min(dt, 0.1));
      return false;
    }
    this.debt = Math.max(0, this.debt + Math.min(0.04, dt - 0.022));
    this.stable =
      dt < 0.019 ? this.stable + dt : Math.max(0, this.stable - 0.18);
    if (this.debt >= 0.22) {
      this.debt = this.stable = 0;
      if (this.scale <= 0.7) return false;
      this.scale = Math.max(0.7, Math.round((this.scale - 0.1) * 10) / 10);
      this.cooldown = 0.6;
      this.recovery = Math.min(12, this.recovery + 1);
      return true;
    }
    if (this.scale < 1 && this.stable >= this.recovery) {
      this.scale = Math.min(1, Math.round((this.scale + 0.1) * 10) / 10);
      this.stable = this.debt = 0;
      this.cooldown = 0.8;
      return true;
    }
    return false;
  }
}
