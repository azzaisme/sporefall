// Linger after contact to avoid restarting the exploration cue between volleys.
export class Direction {
  tension = 0;
  quiet = 0;
  tick(dt: number, combat: boolean, travelling: boolean) {
    if (travelling) {
      this.tension = this.quiet = 0;
      return;
    }
    this.tension = combat ? 3.5 : Math.max(0, this.tension - dt);
    this.quiet = this.tension ? 0 : this.quiet + dt;
  }
  score(battle: number, flight: boolean) {
    return battle === 3
      ? 3
      : flight
        ? 1
        : battle >= 0 || this.tension > 0
          ? 2
          : 0;
  }
  aside(elapsed: number, tier: number) {
    if (this.quiet < 2.5) return;
    if (!tier && elapsed > 22 && elapsed < 105) return "quiet";
    if (tier < 3 && elapsed > 115 && elapsed < 210) return "dispatch";
  }
}
