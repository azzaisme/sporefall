/**
 * WorldMarkers — guidance markers projected by the run camera (spec §11.3, §11.4):
 *  - `waypoint`: the selected / guided destination world (name, distance, role),
 *  - `pad`: the launch pad that starts the guided route on the current world ("PAD → GLASS REEF"),
 *  - `interact`: the nearest other interactable within 12 m on the current world (pads now; terminals,
 *    hearts and the beacon register in chunks 08/10 via `RunSession.interactables`).
 * Off-screen / behind-camera targets clamp to the screen edge with an arrow pointing the shorter
 * way round. Markers whose line of sight is blocked by terrain/solids are shown muted (guidance,
 * not a pretend line of sight). Capped at MAX_MARKERS; wildlife is never marked (no wallhack).
 * `layoutMarker` is pure (unit-tested); the DOM layer reuses pooled elements.
 */
import { Vec3 } from 'playcanvas';
import type { RunSession } from '../app/RunSession';
import { createRayHit, SOLID_MASK } from '../world/CollisionWorld';
import { el } from './dom';

export type MarkerKind = 'waypoint' | 'pad' | 'interact' | 'objective';

export interface MarkerTarget {
  readonly id: string;
  readonly kind: MarkerKind;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Line-of-sight check against the active world's collision (false for far worlds). */
  readonly occlusion: boolean;
}

export const MAX_MARKERS = 3;

export interface ScreenBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export interface MarkerLayout {
  x: number;
  y: number;
  /** True when clamped to the edge (off-screen or behind the camera). */
  offscreen: boolean;
  /** Arrow angle in degrees (0 = up), meaningful when offscreen. */
  arrowDeg: number;
}

/**
 * Place a marker from its projected screen position. `ahead` = distance along the camera forward
 * (≤ 0 → behind: mirrored so the arrow points the shorter way round, always clamped to the edge).
 */
export function layoutMarker(sx: number, sy: number, ahead: number, w: number, h: number, box: ScreenBox, out: MarkerLayout): MarkerLayout {
  let x = sx;
  let y = sy;
  let off = ahead <= 0.1 || x < box.left || x > box.right || y < box.top || y > box.bottom;
  if (ahead <= 0.1) {
    x = w - x;
    y = h - y;
    off = true;
  }
  out.arrowDeg = 0;
  if (off) {
    const cx = (box.left + box.right) / 2, cy = (box.top + box.bottom) / 2;
    let dx = x - cx, dy = y - cy;
    if (Math.abs(dx) < 1e-3 && Math.abs(dy) < 1e-3) dy = 1;
    const k = Math.min(Math.abs((box.right - cx) / (dx || 1e-6)), Math.abs((box.bottom - cy) / (dy || 1e-6)));
    dx *= k;
    dy *= k;
    x = cx + dx;
    y = cy + dy;
    out.arrowDeg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
  }
  out.x = x;
  out.y = y;
  out.offscreen = off;
  return out;
}

interface Slot {
  readonly node: HTMLElement;
  readonly label: HTMLElement;
  readonly dist: HTMLElement;
  readonly arrow: HTMLElement;
}

export class WorldMarkers {
  readonly root: HTMLElement;
  private readonly slots: Slot[] = [];
  private readonly wv = new Vec3();
  private readonly sv = new Vec3();
  private readonly ray = createRayHit();
  private readonly lay: MarkerLayout = { x: 0, y: 0, offscreen: false, arrowDeg: 0 };
  private occlusionAcc = 0;
  private readonly occluded = new Map<string, boolean>();
  /** Diagnostics/tests: markers shown last frame. */
  shown: { id: string; kind: MarkerKind; label: string; offscreen: boolean; muted: boolean; x: number; y: number }[] = [];

  constructor() {
    this.root = el('div', { className: 'world-markers', attrs: { 'aria-hidden': 'true' } });
    for (let i = 0; i < MAX_MARKERS; i++) {
      const label = el('span', { className: 'wm-label', text: '' });
      const dist = el('span', { className: 'wm-dist', text: '' });
      const arrow = el('i', { className: 'wm-arrow' });
      const node = el('div', { className: 'world-marker' }, [el('i', { className: 'wm-icon' }), el('span', { className: 'wm-text' }, [label, dist]), arrow]);
      node.hidden = true;
      this.root.append(node);
      this.slots.push({ node, label, dist, arrow });
    }
  }

  frame(dt: number, session: RunSession, targets: readonly MarkerTarget[]): void {
    const cam = session.world.camera.entity;
    const camera = cam.camera;
    this.shown = [];
    if (!camera || typeof window === 'undefined') {
      for (const s of this.slots) s.node.hidden = true;
      return;
    }
    const w = window.innerWidth, h = window.innerHeight;
    const box: ScreenBox = { left: 70, right: w - 70, top: 96, bottom: h - 150 };
    const cp = cam.getPosition();
    const f = cam.forward;
    // Occlusion rays at ~8 Hz (cheap, stable).
    this.occlusionAcc += dt;
    const refresh = this.occlusionAcc >= 0.12 || dt === 0;
    if (refresh) this.occlusionAcc = 0;
    const C = session.world.planet.collision;
    const n = Math.min(MAX_MARKERS, targets.length);
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i]!;
      const t = i < n ? targets[i]! : null;
      if (!t) {
        slot.node.hidden = true;
        continue;
      }
      const ahead = (t.x - cp.x) * f.x + (t.y - cp.y) * f.y + (t.z - cp.z) * f.z;
      this.wv.set(t.x, t.y, t.z);
      camera.worldToScreen(this.wv, this.sv);
      const L = layoutMarker(this.sv.x, this.sv.y, ahead, w, h, box, this.lay);
      const dx = t.x - cp.x, dy = t.y - cp.y, dz = t.z - cp.z;
      const dist = Math.hypot(dx, dy, dz);
      if (refresh) {
        let occ = false;
        if (t.occlusion && dist > 0.5) {
          const d = { x: dx / dist, y: dy / dist, z: dz / dist };
          occ = C.raycast({ x: cp.x, y: cp.y, z: cp.z }, d, dist - 0.6, SOLID_MASK, this.ray);
        } else if (!t.occlusion && dist > 0.5) {
          // Far worlds: hidden behind the active world's terrain → muted guidance.
          const d = { x: dx / dist, y: dy / dist, z: dz / dist };
          occ = C.raycast({ x: cp.x, y: cp.y, z: cp.z }, d, Math.min(dist, 200), SOLID_MASK, this.ray);
        }
        this.occluded.set(t.id, occ);
      }
      const muted = this.occluded.get(t.id) ?? false;
      slot.node.hidden = false;
      // Near the right edge the label flips to the icon's left so it is never clipped.
      const flip = L.x > w - 230;
      slot.node.className = `world-marker wm-${t.kind}${L.offscreen ? ' offscreen' : ''}${muted ? ' muted' : ''}${flip ? ' flip' : ''}`;
      slot.node.style.transform = `translate(${L.x.toFixed(1)}px, ${L.y.toFixed(1)}px)`;
      if (L.offscreen) slot.arrow.style.transform = `rotate(${L.arrowDeg.toFixed(1)}deg)`;
      if (slot.label.textContent !== t.label) slot.label.textContent = t.label;
      const dt2 = `${Math.round(dist)} m`;
      if (slot.dist.textContent !== dt2) slot.dist.textContent = dt2;
      this.shown.push({ id: t.id, kind: t.kind, label: t.label, offscreen: L.offscreen, muted, x: L.x, y: L.y });
    }
  }

  hide(): void {
    for (const s of this.slots) s.node.hidden = true;
    this.shown = [];
  }
}
