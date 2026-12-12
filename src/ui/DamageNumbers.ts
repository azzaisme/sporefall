/**
 * Damage numbers (spec §7.2 — REQUIRED): white normal, yellow crit, green healing, cyan mining
 * gains; rapid hits on the same target aggregate over ~80 ms; pool of 64 (oldest recycled);
 * 0.5–0.75 s rise and fade; world-to-screen projection with occlusion (terrain/props between the
 * camera and the anchor hide the number) and active-world visibility (only the current planet's
 * events reach it); never over the crosshair (pushed out of a central keep-out ring); Settings
 * toggle "Damage numbers".
 *
 * `DamageNumberPool` is pure (unit-tested: aggregation, pool cap, lifetime). `DamageNumbersView`
 * renders it with 64 pooled DOM elements (no per-hit element creation).
 */
import type { ReadonlyV3 } from '../math/vec3';

/** `armour`: a hit reduced by armour (grey, with a shield mark) — armour reads apart from health. */
export type NumberKind = 'normal' | 'crit' | 'armour' | 'heal' | 'mining';

export const DAMAGE_NUMBERS = {
  cap: 64,
  aggregateSeconds: 0.08,
  life: 0.7,
  /** Screen-space keep-out radius around the crosshair (px at 720p, scaled by height/720). */
  keepOut: 44,
  risePx: 46,
} as const;

export interface DamageNumber {
  active: boolean;
  /** Aggregation key (target id); null = never aggregates. */
  key: string | null;
  kind: NumberKind;
  value: number;
  /** World anchor (ignored when `screen`). */
  x: number;
  y: number;
  z: number;
  /** Screen-anchored (fractions of the viewport) instead of world-anchored. */
  screen: boolean;
  age: number;
  life: number;
  kill: boolean;
  /** Hits merged into this number. */
  hits: number;
  /** Creation order (oldest recycled first). */
  serial: number;
  /** Small per-number horizontal offset (px) so neighbours don't overlap. */
  jitter: number;
  /** Set by the view: hidden by occlusion. */
  occluded: boolean;
  /** Set when (re)written so the view refreshes the element text. */
  dirty: boolean;
}

export class DamageNumberPool {
  readonly items: DamageNumber[] = [];
  private serial = 0;
  /** Counters (tests / diagnostics). */
  created = 0;
  merged = 0;
  recycled = 0;

  constructor(readonly cap: number = DAMAGE_NUMBERS.cap, readonly window: number = DAMAGE_NUMBERS.aggregateSeconds, readonly life: number = DAMAGE_NUMBERS.life) {
    for (let i = 0; i < cap; i++) {
      this.items.push({ active: false, key: null, kind: 'normal', value: 0, x: 0, y: 0, z: 0, screen: false, age: 0, life, kill: false, hits: 0, serial: 0, jitter: 0, occluded: false, dirty: false });
    }
  }

  get activeCount(): number {
    let n = 0;
    for (const d of this.items) if (d.active) n++;
    return n;
  }

  /**
   * Add a value. Hits on the same key within the aggregation window (since that number appeared)
   * merge into it (crit/kill upgrade the number); heals/mining never merge with damage.
   */
  add(key: string | null, kind: NumberKind, value: number, anchor: ReadonlyV3, o: { kill?: boolean; screen?: boolean } = {}): DamageNumber | null {
    if (!(value > 0) || !Number.isFinite(value)) return null;
    const damage = kind === 'normal' || kind === 'crit' || kind === 'armour';
    if (key !== null) {
      for (const d of this.items) {
        if (!d.active || d.key !== key || d.age > this.window) continue;
        const dDamage = d.kind === 'normal' || d.kind === 'crit' || d.kind === 'armour';
        if (dDamage !== damage || (!damage && d.kind !== kind)) continue;
        d.value += value;
        d.hits++;
        if (kind === 'crit') d.kind = 'crit';
        else if (kind === 'normal' && d.kind === 'armour') d.kind = 'normal';
        if (o.kill) d.kill = true;
        d.dirty = true;
        this.merged++;
        return d;
      }
    }
    let slot: DamageNumber | null = null;
    for (const d of this.items) {
      if (!d.active) {
        slot = d;
        break;
      }
    }
    if (!slot) {
      slot = this.items.reduce((a, b) => (b.serial < a.serial ? b : a));
      this.recycled++;
    }
    slot.active = true;
    slot.key = key;
    slot.kind = kind;
    slot.value = value;
    slot.x = anchor.x;
    slot.y = anchor.y;
    slot.z = anchor.z;
    slot.screen = !!o.screen;
    slot.age = 0;
    slot.life = this.life;
    slot.kill = !!o.kill;
    slot.hits = 1;
    slot.serial = ++this.serial;
    slot.jitter = (((this.serial * 37) % 9) - 4) * 4;
    slot.occluded = false;
    slot.dirty = true;
    this.created++;
    return slot;
  }

  tick(dt: number): void {
    if (!(dt > 0)) return;
    for (const d of this.items) {
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.life) d.active = false;
    }
  }

  clear(): void {
    for (const d of this.items) d.active = false;
  }
}

/** Text shown for a number. */
export function numberText(d: Pick<DamageNumber, 'kind' | 'value'>): string {
  const v = Math.max(1, Math.round(d.value));
  if (d.kind === 'heal') return `+${v}`;
  if (d.kind === 'mining') return `+${v}`;
  if (d.kind === 'armour') return `⛉${v}`;
  return String(v);
}

/**
 * Push a screen point out of the crosshair keep-out circle (centre cx, cy, radius r).
 * Returns the adjusted point in `out`.
 */
export function avoidCrosshair(x: number, y: number, cx: number, cy: number, r: number, out: { x: number; y: number }): { x: number; y: number } {
  let dx = x - cx;
  let dy = y - cy;
  const d = Math.hypot(dx, dy);
  if (d >= r) {
    out.x = x;
    out.y = y;
    return out;
  }
  if (d < 1e-3) {
    dx = 0.6;
    dy = -0.8;
  } else {
    dx /= d;
    dy /= d;
  }
  out.x = cx + dx * r;
  out.y = cy + dy * r;
  return out;
}

/** Projection + occlusion services the view needs (implemented by the HUD with the run camera). */
export interface NumberProjector {
  /** Screen position (CSS px) of a world point; null when behind the camera. */
  project(p: ReadonlyV3, out: { x: number; y: number }): { x: number; y: number } | null;
  /** True when solid geometry hides the point from the camera. */
  occluded(p: ReadonlyV3): boolean;
}

/** DOM renderer: 64 pooled absolutely-positioned elements in a full-screen layer. */
export class DamageNumbersView {
  readonly layer: HTMLElement;
  private readonly els: HTMLElement[] = [];
  private readonly pt = { x: 0, y: 0 };
  private readonly adj = { x: 0, y: 0 };
  enabled = true;
  reducedMotion = false;
  /** Diagnostics: numbers currently drawn. */
  visibleCount = 0;

  constructor(readonly pool: DamageNumberPool) {
    this.layer = document.createElement('div');
    this.layer.className = 'dmg-layer';
    this.layer.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < pool.cap; i++) {
      const e = document.createElement('div');
      e.className = 'dmg-num';
      e.hidden = true;
      this.layer.append(e);
      this.els.push(e);
    }
  }

  /** Advance (dt = simulation-gated frame time) and draw. */
  frame(dt: number, proj: NumberProjector, width: number, height: number): void {
    this.pool.tick(dt);
    const cx = width / 2;
    const cy = height / 2;
    const keep = DAMAGE_NUMBERS.keepOut * Math.max(0.75, height / 720);
    let visible = 0;
    const items = this.pool.items;
    for (let i = 0; i < items.length; i++) {
      const d = items[i]!;
      const el = this.els[i]!;
      if (!d.active || !this.enabled) {
        if (!el.hidden) el.hidden = true;
        continue;
      }
      if (d.dirty) {
        d.dirty = false;
        el.textContent = numberText(d);
        el.className = `dmg-num ${d.kind}${d.kill ? ' kill' : ''}`;
        // Occlusion test once per (re)write: terrain/props between camera and anchor hide it.
        d.occluded = !d.screen && proj.occluded(d);
      }
      let p: { x: number; y: number } | null;
      if (d.screen) {
        this.pt.x = d.x * width;
        this.pt.y = d.y * height;
        p = this.pt;
      } else p = proj.project(d, this.pt);
      if (!p || d.occluded) {
        if (!el.hidden) el.hidden = true;
        continue;
      }
      const t = d.age / d.life;
      const rise = this.reducedMotion ? 0 : DAMAGE_NUMBERS.risePx * (1 - (1 - t) * (1 - t)) * (height / 720);
      const q = avoidCrosshair(p.x + d.jitter, p.y - 14 - rise, cx, cy, keep, this.adj);
      const fade = t < 0.55 ? 1 : Math.max(0, 1 - (t - 0.55) / 0.45);
      const pop = this.reducedMotion ? 1 : t < 0.08 ? 1.25 - t * 3.1 : 1;
      el.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px) translate(-50%, -50%) scale(${pop.toFixed(3)})`;
      el.style.opacity = fade.toFixed(3);
      if (el.hidden) el.hidden = false;
      visible++;
    }
    this.visibleCount = visible;
  }

  clear(): void {
    this.pool.clear();
    for (const e of this.els) e.hidden = true;
  }
}
