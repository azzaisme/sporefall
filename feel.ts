// The presentation clock never changes aim, collision, or the fixed-step input state.
export const handFov = 65;
export const bufferSeconds = 0.125;
export const mouseScale = 0.0022;
export function travelCm(gain: number, cpi = 800) {
  return (2 * Math.PI * 2.54) / (mouseScale * gain * cpi);
}

export type Axis = { x: number; v: number };
export function spring(a: Axis, target: number, omega: number, dt: number) {
  // Exact critically damped step, following OpenGame's spring helper.
  const delta = a.x - target,
    c = a.v + omega * delta,
    decay = Math.exp(-omega * dt);
  a.v = (a.v - c * omega * dt) * decay;
  a.x = target + (delta + c * dt) * decay;
  if (Math.abs(a.x - target) < 1e-6 && Math.abs(a.v) < 1e-5) {
    a.x = target;
    a.v = 0;
  }
  return a.x;
}

export function recoverKick(kick: number, dt: number) {
  const next = kick * Math.exp(-13 * dt);
  return next < 0.0002 ? 0 : next;
}

export function severity(loss: number, broken: boolean) {
  return Math.min(1, 0.19 + loss / 34 + (broken ? 0.2 : 0));
}

export class ImpactClock {
  remaining = 0;
  lock = 0;
  accent() {
    if (this.lock > 0) return;
    this.remaining = 0.044;
    this.lock = 0.65;
  }
  step(dt: number) {
    this.lock = Math.max(0, this.lock - dt);
    const held = Math.min(dt, this.remaining);
    this.remaining -= held;
    return dt - held;
  }
}

export class Motion {
  roll = { x: 0, v: 0 };
  lag = { x: 0, v: 0 };
  pitch = { x: 0, v: 0 };
  lateral = { x: 0, v: 0 };
  rise = { x: 0, v: 0 };
  lean = { x: 0, v: 0 };
  zoom = 0;
  phase = 0;
  land = 0;
  distance = 0;
  lastSpeed = 0;
  private previous = {
    lag: 0,
    pitch: 0,
    lateral: 0,
    rise: 0,
    lean: 0,
    zoom: 0,
  };
  sample(f: number) {
    const p = this.previous;
    return {
      lag: p.lag + (this.lag.x - p.lag) * f,
      pitch: p.pitch + (this.pitch.x - p.pitch) * f,
      lateral: p.lateral + (this.lateral.x - p.lateral) * f,
      rise: p.rise + (this.rise.x - p.rise) * f,
      lean: p.lean + (this.lean.x - p.lean) * f,
      zoom: p.zoom + (this.zoom - p.zoom) * f,
    };
  }
  turn(dx: number, dy: number) {
    this.lag.v += dx * 31;
    this.pitch.v += dy * 22;
  }
  strike(side: number, weight: number) {
    this.roll.v = -side * weight * 164;
    this.pitch.v += 3.6 * weight;
  }
  step(
    dt: number,
    distance: number,
    side: number,
    sprint: boolean,
    slide: boolean,
    grounded: boolean,
    vault: boolean,
  ) {
    this.previous = this.sample(1);
    const speed = distance / dt;
    const walk = grounded && !slide ? Math.min(1, speed / 12) : 0;
    if (grounded) {
      this.distance += distance;
      this.phase += (distance * Math.PI) / 1.46;
    }
    const speedGain = sprint ? Math.min(1, speed / 12.5) * 6 : 0;
    const target = slide ? Math.min(1, speed / 12) * 7 : vault ? 2 : speedGain;
    this.zoom +=
      (target - this.zoom) * -Math.expm1(-dt * (target > this.zoom ? 6 : 11));
    spring(this.lateral, Math.cos(this.phase) * walk * 0.0048, 32, dt);
    spring(this.rise, Math.sin(2 * this.phase) * walk * 0.005, 40, dt);
    spring(this.lean, side * walk * 3.6, 24, dt);
    if (grounded && this.lastSpeed > speed)
      this.pitch.v -= Math.min(0.45, (this.lastSpeed - speed) * 0.082);
    this.lastSpeed = speed;
    spring(this.pitch, 0, 28, dt);
    spring(this.lag, 0, 26, dt);
    spring(this.roll, 0, 31, dt);
  }
}
