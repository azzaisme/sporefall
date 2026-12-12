/**
 * Travel HUD (spec §4.4, §11.1, §11.3, §11.4): the launch prompt on a pad (`E — JUMP TO GLASS
 * REEF` with distance, role, heart/terminal status and the hold-Space alternative — real bindings),
 * the lock explanation, a choice line if pads overlap, the brief in-flight steering hint, travel
 * notices (cancelled route, arrival, nearest-heart guidance; max two, by priority) and the marker
 * targets for `WorldMarkers` (waypoint world, next pad / onboarding springcap, nearest interactable).
 * Reads authoritative state; owns nothing.
 */
import type { Bindings } from '../app/InputState';
import type { RunSession } from '../app/RunSession';
import type { TravelFeedback } from '../app/TravelSystem';
import type { WorldId } from '../config/world';
import type { LaunchPad } from '../world/LaunchPads';
import { el } from './dom';
import { bindingLabel } from './hints';
import { MAX_MARKERS, WorldMarkers, type MarkerTarget } from './WorldMarkers';

interface Notice {
  text: string;
  kind: 'warn' | 'info' | 'guide';
  priority: number;
  age: number;
  life: number;
}

/** The nearest-interactable marker shows only for things this close (no permanent clutter, §11.1). */
const NEAR_INTERACT_RANGE = 12;

const ROLE_TAG: Readonly<Record<string, string>> = { start: 'SAFEHAVEN · TERMINAL', resource: 'RESOURCE · TERMINAL', heart: 'FUNGAL HEART', extraction: 'EXTRACTION · TERMINAL' };

export class TravelHud {
  readonly prompt: HTMLElement;
  private readonly promptMain: HTMLElement;
  private readonly promptSub: HTMLElement;
  private readonly promptBar: HTMLElement;
  private readonly promptBarFill: HTMLElement;
  readonly notices: HTMLElement;
  private readonly noticeNodes: HTMLElement[] = [];
  private readonly queue: Notice[] = [];
  readonly markers = new WorldMarkers();
  private readonly events: TravelFeedback[] = [];
  private session: RunSession | null = null;
  private flightsHinted = 0;
  private lastFlightCount = 0;
  /** True while the travel prompt owns the centre hint line (CombatHud hides its hint). */
  active = false;
  enabledHints = true;
  /** Tests/diagnostics: last prompt text + notices shown. */
  promptText = '';
  noticeTexts: string[] = [];

  constructor() {
    this.promptMain = el('div', { className: 'travel-prompt-main', text: '' });
    this.promptSub = el('div', { className: 'travel-prompt-sub', text: '' });
    this.promptBarFill = el('div', { className: 'travel-prompt-bar-fill' });
    this.promptBar = el('div', { className: 'travel-prompt-bar', attrs: { 'aria-hidden': 'true' } }, [this.promptBarFill]);
    this.promptBar.hidden = true;
    this.prompt = el('div', { className: 'travel-prompt', attrs: { 'aria-live': 'polite' } }, [this.promptMain, this.promptSub, this.promptBar]);
    this.prompt.hidden = true;
    this.notices = el('div', { className: 'travel-notices', attrs: { 'aria-live': 'polite' } });
    for (let i = 0; i < 2; i++) {
      const n = el('div', { className: 'travel-notice', text: '' });
      n.hidden = true;
      this.notices.append(n);
      this.noticeNodes.push(n);
    }
  }

  private notify(text: string, kind: Notice['kind'], priority: number, life = 4): void {
    const existing = this.queue.find((q) => q.text === text);
    if (existing) {
      existing.age = 0;
      return;
    }
    this.queue.push({ text, kind, priority, age: 0, life });
    this.queue.sort((a, b) => b.priority - a.priority);
    if (this.queue.length > 6) this.queue.length = 6;
  }

  frame(dt: number, session: RunSession, bindings: Bindings): void {
    if (this.session !== session) {
      this.session = session;
      this.queue.length = 0;
      this.flightsHinted = 0;
      this.lastFlightCount = 0;
    }
    const t = session.travel;
    const names = (id: WorldId) => session.belt.worlds.find((w) => w.id === id)?.name.toUpperCase() ?? id;
    for (const e of session.drainTravelHud(this.events)) {
      if (e.type === 'cancel') this.notify(`ROUTE UNSTABLE — LAUNCH CANCELLED (${e.reason.toUpperCase()})`, 'warn', 3, 4);
      else if (e.type === 'land') {
        this.notify(`ARRIVED · ${names(e.to)}${e.fallback ? ' (SAFE LANDING PAD)' : ''}`, 'info', 1, 3);
        if (this.enabledHints && !t.waypoint && t.guidance) {
          const h = t.nearestHeart();
          if (h) this.notify(`NEAREST HEART: ${names(h.id)} — ${h.jumps} JUMP${h.jumps === 1 ? '' : 'S'} · ${bindingLabel(bindings, 'map')} — MAP`, 'guide', 2, 8);
        }
      }
    }
    this.events.length = 0;
    this.updateNotices(dt);

    // --- prompt
    let main = '';
    let sub = '';
    let terminal = false;
    let contract = '';
    let progress: number | null = null;
    const interact = bindingLabel(bindings, 'interact');
    const jump = bindingLabel(bindings, 'jump');
    if (t.flying) {
      const tc = t.transfer!;
      if (t.flights !== this.lastFlightCount) {
        this.lastFlightCount = t.flights;
        this.flightsHinted++;
      }
      if (this.enabledHints && this.flightsHinted <= 2 && tc.phase !== 'capture' && tc.phase !== 'landed') {
        const mv = `${bindingLabel(bindings, 'moveForward')}${bindingLabel(bindings, 'moveLeft')}${bindingLabel(bindings, 'moveBack')}${bindingLabel(bindings, 'moveRight')}`;
        main = `${mv} — STEER`;
        sub = `LANDING ON ${names(tc.route.to)}`;
      }
    } else {
      const pad = t.pads.selected;
      if (pad) {
        if (t.pads.locked) {
          main = 'LAUNCH LOCKED';
          sub = (t.pads.lockReason ?? '').toUpperCase();
        } else {
          main = `${interact} — JUMP TO ${pad.toName.toUpperCase()}`;
          sub = this.padDetails(session, pad, jump);
          const alts = t.pads.candidates.filter((c) => c !== pad);
          if (alts.length > 0) sub = `AIM TO CHOOSE: ${alts.map((c) => c.toName.toUpperCase()).join(' / ')} · ${sub}`;
        }
      } else if (session.terminals.nearby && !session.vitals.dead) {
        // §10.1 terminal prompt: one centre prompt at a time (pads win their own zone).
        terminal = true;
        if (session.terminals.locked) {
          main = 'TERMINAL LOCKED';
          sub = 'EXTRACTION IN PROGRESS — NO PURCHASES UNTIL EXTRACTED';
        } else {
          main = `${interact} — UPGRADE TERMINAL`;
          sub = `VANTA SUPPLY STATION · ${session.gameplay.ledger.balance} M AVAILABLE · SIMULATION PAUSES`;
        }
      } else if (session.contract.prompt && !session.vitals.dead) {
        // §9: heart / beacon / shuttle prompts (the key label follows the real binding).
        const cp = session.contract.prompt;
        contract = cp.kind;
        main = cp.main.replace(/^(HOLD )?E\b/, (m) => m.replace('E', interact)).replace(/^E AGAIN/, `${interact} AGAIN`);
        sub = cp.sub;
        progress = cp.progress;
      }
    }
    this.active = main !== '';
    this.promptText = main ? `${main}${sub ? ` | ${sub}` : ''}` : '';
    this.prompt.hidden = !main;
    if (main) {
      if (this.promptMain.textContent !== main) this.promptMain.textContent = main;
      if (this.promptSub.textContent !== sub) this.promptSub.textContent = sub;
      this.prompt.classList.toggle('locked', t.pads.locked && !t.flying);
      this.prompt.classList.toggle('flight', t.flying);
      this.prompt.classList.toggle('terminal', terminal);
      this.prompt.classList.toggle('contract', contract !== '');
      this.prompt.dataset.kind = contract;
      this.promptBar.hidden = progress === null;
      if (progress !== null) this.promptBarFill.style.width = `${(Math.max(0, Math.min(1, progress)) * 100).toFixed(1)}%`;
    }

    // --- markers
    this.markers.frame(dt, session, this.markerTargets(session, bindings));
  }

  private padDetails(session: RunSession, pad: LaunchPad, jump: string): string {
    const st = session.gameplay.worldStates.get(pad.to);
    const tags: string[] = [`${Math.round(pad.distance)} m`, ROLE_TAG[pad.toRole] ?? pad.toRole.toUpperCase()];
    if (pad.toRole === 'heart') tags.push(st.heart?.harvested ? 'HARVESTED' : 'HEART INTACT');
    if (!st.visited) tags.push('UNVISITED');
    tags.push(`OR HOLD ${jump}`);
    return tags.join(' · ');
  }

  /** Marker targets, by priority: waypoint world, route/onboarding pad, nearest interactable. */
  markerTargets(session: RunSession, bindings: Bindings): MarkerTarget[] {
    const t = session.travel;
    const out: MarkerTarget[] = [];
    const used = new Set<string>();
    const guide = t.guideTarget;
    if (guide) {
      const w = session.belt.worlds.find((x) => x.id === guide)!;
      const role = w.role === 'heart' ? 'HEART' : w.role === 'extraction' ? (session.contract.extraction.active ? 'EXTRACTION BEACON' : 'EXTRACTION') : w.role === 'resource' ? 'RESOURCE' : 'SAFEHAVEN';
      out.push({ id: `world-${w.id}`, kind: 'waypoint', label: `${w.name.toUpperCase()} · ${role}`, x: w.center.x, y: w.center.y, z: w.center.z, occlusion: false });
    }
    if (!t.flying) {
      // Objective markers on this world (heart until harvested, active beacon / landing zone,
      // open shuttle) — occluded ones are shown muted. Hidden while their own prompt shows.
      const p = session.player.position;
      for (const m of session.contract.markers(t.worldId)) {
        if (out.length >= MAX_MARKERS - 1) break;
        const d = Math.hypot(m.position.x - p.x, m.position.y - p.y, m.position.z - p.z);
        used.add(m.id);
        if (session.contract.prompt && d < 7) continue;
        out.push({ id: m.id, kind: 'objective', label: m.label, x: m.position.x, y: m.position.y, z: m.position.z, occlusion: true });
      }
      // No pad beckoning while launch is locked (heart encounter / extraction holdout).
      const pad = t.pads.locked ? null : session.beckonPad;
      if (pad && t.pads.selected !== pad) {
        const onboarding = !t.nextPad && session.readyToTravel;
        const label = onboarding ? `${bindingLabel(bindings, 'interact')} — JUMP TO ${pad.toName.toUpperCase()}` : `PAD → ${pad.toName.toUpperCase()}`;
        const id = `pad-${pad.worldId}-${pad.index}`;
        out.push({ id, kind: 'pad', label, x: pad.foot.x + pad.up.x * 1.6, y: pad.foot.y + pad.up.y * 1.6, z: pad.foot.z + pad.up.z * 1.6, occlusion: true });
        used.add(id);
      }
      const near = session.interactables.nearest(t.worldId, session.player.position, NEAR_INTERACT_RANGE, used);
      const prompted = near && ((near.item.kind === 'pad' && t.pads.selected && near.item.id === `pad-${t.pads.selected.worldId}-${t.pads.selected.index}`) || (near.item.kind === 'terminal' && session.terminals.nearby?.id === near.item.id));
      if (near && out.length < MAX_MARKERS && !prompted) {
        const i = near.item;
        // Terminals: above the mast beacon (never over the console the player looks at).
        const h = i.kind === 'terminal' ? 2.85 : 1.4;
        out.push({ id: i.id, kind: 'interact', label: i.label, x: i.position.x + i.up.x * h, y: i.position.y + i.up.y * h, z: i.position.z + i.up.z * h, occlusion: true });
      }
    }
    return out.slice(0, MAX_MARKERS);
  }

  private updateNotices(dt: number): void {
    for (const q of this.queue) q.age += dt;
    for (let i = this.queue.length - 1; i >= 0; i--) if (this.queue[i]!.age >= this.queue[i]!.life) this.queue.splice(i, 1);
    this.noticeTexts = [];
    for (let i = 0; i < this.noticeNodes.length; i++) {
      const n = this.noticeNodes[i]!;
      const q = this.queue[i];
      if (!q) {
        n.hidden = true;
        continue;
      }
      n.hidden = false;
      if (n.textContent !== q.text) n.textContent = q.text;
      n.className = `travel-notice ${q.kind}`;
      const fade = q.age > q.life - 0.5 ? Math.max(0, (q.life - q.age) / 0.5) : 1;
      n.style.opacity = fade.toFixed(2);
      this.noticeTexts.push(q.text);
    }
  }
}
