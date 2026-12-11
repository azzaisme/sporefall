/**
 * Player damage feedback (spec §7.2, §12.4 "Damage", §11.5 accessibility):
 *  - directional damage wedges around the crosshair (red-orange; shield-only hits orange with a
 *    cyan core), pooled (4), fade 0.9 s — always shown (informational, not a flash);
 *  - shield shimmer at the screen edges on a shield hit, a stronger crackle when it BREAKS;
 *  - HP damage edge pulse proportional to the damage; low-health vignette (< 30 % HP) that pulses
 *    slowly (< 1 Hz) and is static under reduced motion. Edge effects never cover the centre view.
 *  - first-contact threat marker: warning diamond + species + distance over the intro creature,
 *    clamped to the screen edge with an arrow when off-screen.
 */
import { Vec3 } from 'playcanvas';
import type { FeedbackEvent } from '../app/Gameplay';
import type { RunSession } from '../app/RunSession';
import { ENEMIES } from '../config/enemies';
import { el } from './dom';

interface Wedge {
  readonly node: HTMLElement;
  age: number;
  life: number;
  active: boolean;
  /** Source direction in world space (re-projected every frame as the view turns). */
  fx: number;
  fy: number;
  fz: number;
}

export class PlayerFeedbackHud {
  readonly root: HTMLElement;
  private readonly wedges: Wedge[] = [];
  private readonly shimmer: HTMLElement;
  private readonly hurt: HTMLElement;
  private readonly low: HTMLElement;
  private readonly marker: HTMLElement;
  private readonly markerLabel: HTMLElement;
  private readonly markerArrow: HTMLElement;
  private shimmerT = 9;
  private shimmerStrength = 0;
  private hurtT = 9;
  private hurtStrength = 0;
  private time = 0;
  private readonly world = new Vec3();
  private readonly screen = new Vec3();
  reducedMotion = false;
  /** Diagnostics / tests. */
  wedgesShown = 0;
  shieldBreaks = 0;
  markerVisible = false;

  constructor() {
    this.shimmer = el('div', { className: 'fx-shield-shimmer', attrs: { 'aria-hidden': 'true' } });
    this.hurt = el('div', { className: 'fx-hurt', attrs: { 'aria-hidden': 'true' } });
    this.low = el('div', { className: 'fx-lowhp', attrs: { 'aria-hidden': 'true' } });
    const ring = el('div', { className: 'dmg-ring', attrs: { 'aria-hidden': 'true' } });
    for (let i = 0; i < 4; i++) {
      const node = el('div', { className: 'dmg-wedge' }, [el('i', { className: 'dmg-wedge-core' })]);
      node.hidden = true;
      ring.append(node);
      this.wedges.push({ node, age: 0, life: 0.9, active: false, fx: 0, fy: 0, fz: 0 });
    }
    this.markerLabel = el('span', { className: 'threat-label', text: '' });
    this.markerArrow = el('i', { className: 'threat-arrow' });
    this.marker = el('div', { className: 'threat-marker', attrs: { 'aria-hidden': 'true' } }, [el('i', { className: 'threat-diamond' }), this.markerLabel, this.markerArrow]);
    this.marker.hidden = true;
    this.root = el('div', { className: 'fx-layer' }, [this.low, this.hurt, this.shimmer, ring, this.marker]);
  }

  /** Feed the frame's HUD events and animate. `dt` is 0 while paused (frozen). */
  frame(dt: number, events: readonly FeedbackEvent[], session: RunSession): void {
    this.time += dt;
    const cam = session.world.camera.entity;
    const cp = cam.getPosition();
    for (const e of events) {
      if (e.type !== 'playerDamaged') continue;
      const w = this.wedges.find((x) => !x.active) ?? this.wedges.reduce((a, b) => (b.age > a.age ? b : a));
      w.active = true;
      w.age = 0;
      w.life = 0.95;
      w.fx = e.from.x - cp.x;
      w.fy = e.from.y - cp.y;
      w.fz = e.from.z - cp.z;
      w.node.classList.toggle('shield', e.healthDamage <= 0);
      w.node.hidden = false;
      this.wedgesShown++;
      if (e.shieldDamage > 0) {
        this.shimmerT = 0;
        this.shimmerStrength = e.shieldBroken ? 1 : 0.55;
        this.shimmer.classList.toggle('broken', e.shieldBroken);
        if (e.shieldBroken) this.shieldBreaks++;
      }
      if (e.healthDamage > 0) {
        this.hurtT = 0;
        this.hurtStrength = Math.min(1, 0.35 + e.healthDamage / 25);
      }
    }
    // Wedges: angle of the source in the camera's view plane (0 = ahead → top of the ring).
    const right = cam.right;
    const fwd = cam.forward;
    for (const w of this.wedges) {
      if (!w.active) continue;
      w.age += dt;
      if (w.age >= w.life) {
        w.active = false;
        w.node.hidden = true;
        continue;
      }
      const ang = Math.atan2(w.fx * right.x + w.fy * right.y + w.fz * right.z, w.fx * fwd.x + w.fy * fwd.y + w.fz * fwd.z);
      const f = w.age / w.life;
      w.node.style.transform = `rotate(${((ang * 180) / Math.PI).toFixed(1)}deg)`;
      w.node.style.opacity = (f < 0.5 ? 1 : 1 - (f - 0.5) / 0.5).toFixed(3);
    }
    // Shield shimmer / break (edges only; reduced motion: a short, gentler fade).
    this.shimmerT += dt;
    const sLife = this.shimmerStrength >= 1 ? 0.6 : 0.35;
    const sk = this.shimmerT < sLife ? (1 - this.shimmerT / sLife) * this.shimmerStrength * (this.reducedMotion ? 0.5 : 1) : 0;
    this.shimmer.style.opacity = sk.toFixed(3);
    // HP damage pulse.
    this.hurtT += dt;
    const hk = this.hurtT < 0.45 ? (1 - this.hurtT / 0.45) * this.hurtStrength * (this.reducedMotion ? 0.5 : 1) : 0;
    this.hurt.style.opacity = hk.toFixed(3);
    // Low-health vignette (slow pulse, < 1 Hz).
    const v = session.vitals;
    const frac = v.dead ? 0 : v.health / v.maxHealth;
    if (frac < 0.3 && !v.dead) {
      const base = 0.35 + (0.3 - frac) * 1.6;
      const pulse = this.reducedMotion ? 0 : Math.sin(this.time * Math.PI * 1.4) * 0.12;
      this.low.style.opacity = Math.min(0.85, base + pulse).toFixed(3);
    } else this.low.style.opacity = '0';
    this.updateMarker(session);
  }

  private updateMarker(session: RunSession): void {
    const g = session.gameplay;
    const intro = g.enemies.enemies.find((e) => e.intro && e.state !== 'death');
    let show = false;
    if (intro) {
      const sinceBorn = g.enemies.time - intro.bornAt;
      // Until the player has engaged it (hit it / it attacked / it is close), max 14 s.
      show = sinceBorn < 14 && !Number.isFinite(intro.lastHitAt) && intro.attacks === 0 && intro.distance > 5;
    }
    this.markerVisible = show;
    if (!show || !intro) {
      this.marker.hidden = true;
      return;
    }
    const camEnt = session.world.camera.entity;
    const camera = camEnt.camera;
    if (!camera) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const up = intro.up;
    const px = intro.foot.x + up.x * 1.3, py = intro.foot.y + up.y * 1.3, pz = intro.foot.z + up.z * 1.3;
    const cp = camEnt.getPosition();
    const f = camEnt.forward;
    const ahead = (px - cp.x) * f.x + (py - cp.y) * f.y + (pz - cp.z) * f.z;
    this.world.set(px, py, pz);
    const proj = camera.worldToScreen(this.world, this.screen);
    let x = proj.x;
    let y = proj.y;
    // Clamp box keeps the edge marker clear of the top/bottom HUD bands.
    const left = 60, right = w - 60, top = 90, bottom = h - 140;
    let off = ahead <= 0.1 || x < left || x > right || y < top || y > bottom;
    if (ahead <= 0.1) {
      // Behind: mirror so the arrow points the shorter way round.
      x = w - x;
      y = h - y;
      off = true;
    }
    if (off) {
      const cx = (left + right) / 2, cy = (top + bottom) / 2;
      let dx = x - cx, dy = y - cy;
      if (Math.abs(dx) < 1e-3 && Math.abs(dy) < 1e-3) dy = 1;
      const k = Math.min(Math.abs((right - cx) / (dx || 1e-6)), Math.abs((bottom - cy) / (dy || 1e-6)));
      dx *= k;
      dy *= k;
      x = cx + dx;
      y = cy + dy;
      this.markerArrow.style.transform = `rotate(${((Math.atan2(dy, dx) * 180) / Math.PI + 90).toFixed(1)}deg)`;
    }
    this.marker.classList.toggle('offscreen', off);
    this.marker.hidden = false;
    this.marker.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    const dist = Math.round(intro.geoDistance);
    this.markerLabel.textContent = `${ENEMIES[intro.species].name.toUpperCase()} · ${dist} m`;
  }
}
