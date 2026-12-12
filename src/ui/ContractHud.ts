/**
 * Contract HUD (spec §2.1, §9, §11.3): reads the run's Contract every frame; owns no game state.
 *  - objective block (top right): `RECOVER 3 CORES • 0/3` → `FUNGAL HEARTS • n/3` and a guidance
 *    line (nearest reachable heart by jumps / tendrils to cut / beacon route / holdout / board);
 *  - narrative system messages (spec §2.1 wording) as a short, skippable-by-time banner;
 *  - encounter / holdout status (top centre): wave n/N with the count of REQUIRED creatures left
 *    (never ambient), the 2 s wave telegraph, `EXTRACTION IN 32s` with a progress ring;
 *  - the escape overlay (letterbox, final message, SKIP after 1 s) and the suit-power fade during
 *    the death beat.
 */
import type { ContractEvent } from '../app/Contract';
import type { RunSession } from '../app/RunSession';
import { STORY } from '../config/hostility';
import { button, el } from './dom';

const SVG_NS = 'http://www.w3.org/2000/svg';
const RING_R = 22;
const RING_C = 2 * Math.PI * RING_R;

interface StoryLine {
  text: string;
  age: number;
}

export class ContractHud {
  readonly objective: HTMLElement;
  private readonly objTitle: HTMLElement;
  private readonly objDetail: HTMLElement;
  readonly story: HTMLElement;
  private readonly storyText: HTMLElement;
  readonly status: HTMLElement;
  private readonly statusMain: HTMLElement;
  private readonly statusSub: HTMLElement;
  private readonly ring: SVGSVGElement;
  private readonly ringArc: SVGCircleElement;
  readonly escape: HTMLElement;
  private readonly escapeText: HTMLElement;
  readonly escapeSkip: HTMLButtonElement;
  readonly powerFail: HTMLElement;
  private readonly queue: StoryLine[] = [];
  private readonly events: ContractEvent[] = [];
  private session: RunSession | null = null;
  private acc = 1;
  private waveFlash = 0;
  /** Tests / diagnostics: what is shown. */
  shown = { objective: '', detail: '', story: '', status: '', statusSub: '' };

  constructor() {
    this.objTitle = el('div', { className: 'hud-objective', text: `${STORY.objectiveCores} • 0/3` });
    this.objDetail = el('div', { className: 'hud-objective-detail', text: '' });
    this.objective = el('div', { className: 'hud-objective-block', attrs: { role: 'status', 'aria-live': 'polite' } }, [this.objTitle, this.objDetail]);
    this.storyText = el('div', { className: 'story-text', text: '' });
    this.story = el('div', { className: 'story-banner', attrs: { role: 'status', 'aria-live': 'assertive' } }, [el('div', { className: 'story-tag', text: 'VANTA // SYSTEM MESSAGE' }), this.storyText]);
    this.story.hidden = true;
    this.statusMain = el('div', { className: 'contract-status-main', text: '' });
    this.statusSub = el('div', { className: 'contract-status-sub', text: '' });
    this.ring = document.createElementNS(SVG_NS, 'svg');
    this.ring.setAttribute('viewBox', '0 0 56 56');
    this.ring.setAttribute('class', 'contract-ring');
    this.ring.setAttribute('aria-hidden', 'true');
    const track = document.createElementNS(SVG_NS, 'circle');
    track.setAttribute('cx', '28'); track.setAttribute('cy', '28'); track.setAttribute('r', String(RING_R));
    track.setAttribute('class', 'ring-track');
    this.ringArc = document.createElementNS(SVG_NS, 'circle');
    this.ringArc.setAttribute('cx', '28'); this.ringArc.setAttribute('cy', '28'); this.ringArc.setAttribute('r', String(RING_R));
    this.ringArc.setAttribute('class', 'ring-arc');
    this.ringArc.setAttribute('stroke-dasharray', RING_C.toFixed(2));
    this.ring.append(track, this.ringArc);
    this.status = el('div', { className: 'contract-status', attrs: { role: 'status', 'aria-live': 'off' } }, [el('div', { className: 'contract-status-text' }, [this.statusMain, this.statusSub])]);
    this.status.prepend(this.ring as unknown as HTMLElement);
    this.status.hidden = true;
    this.escapeText = el('div', { className: 'escape-text', text: STORY.success });
    this.escapeSkip = button('SKIP ▸', 'skip-escape', { className: 'btn btn-ghost escape-skip' });
    this.escape = el('section', { className: 'screen escape-overlay menu', attrs: { role: 'dialog', 'aria-label': 'Escape sequence' } }, [
      el('div', { className: 'letterbox top' }),
      el('div', { className: 'letterbox bottom' }),
      this.escapeText,
      this.escapeSkip,
    ]);
    this.powerFail = el('div', { className: 'power-fail', attrs: { 'aria-hidden': 'true' } }, [el('div', { className: 'power-fail-text', text: 'SUIT POWER FAILING' })]);
    this.powerFail.hidden = true;
  }

  /** Per frame while the HUD shows. `dt` = simulated real time (0 when paused). */
  frame(dt: number, session: RunSession, defeatIn: number): void {
    if (this.session !== session) {
      this.session = session;
      this.queue.length = 0;
      this.story.hidden = true;
      this.waveFlash = 0;
    }
    for (const e of session.drainContractHud(this.events)) {
      if (e.type === 'story') this.queue.push({ text: e.text, age: 0 });
      else if (e.type === 'heart' && (e.ev.type === 'waveTelegraph' || e.ev.type === 'waveStart')) this.waveFlash = 1;
    }
    this.events.length = 0;
    this.updateStory(dt);
    this.waveFlash = Math.max(0, this.waveFlash - dt * 1.5);
    // Death beat: suit power fades (pulse continues in the world behind).
    const fading = defeatIn >= 0;
    this.powerFail.hidden = !fading;
    if (fading) this.powerFail.style.opacity = Math.min(1, 1 - defeatIn / 1.4).toFixed(2);
    this.acc += dt;
    if (this.acc < 0.1 && dt > 0) return;
    this.acc = 0;
    const c = session.contract;
    const wid = session.travel.worldId;
    const obj = c.objective(wid, session.travel.flying);
    if (this.objTitle.textContent !== obj.title) this.objTitle.textContent = obj.title;
    if (this.objDetail.textContent !== obj.detail) this.objDetail.textContent = obj.detail;
    this.objective.dataset.hearts = String(obj.hearts);
    this.shown.objective = obj.title;
    this.shown.detail = obj.detail;
    // Encounter / holdout status.
    let main = '';
    let sub = '';
    let ring: number | null = null;
    let kind = '';
    const hs = c.hearts;
    const enc = hs.encounter;
    const ex = c.extraction;
    if (enc && enc.heart.worldId === wid) {
      kind = 'heart';
      const total = enc.waves.length;
      if (enc.stage === 'telegraph') {
        main = `WAVE ${enc.wave + 1}/${total} INCOMING`;
        sub = 'THE HEART CALLS ITS DEFENDERS';
        ring = 1 - Math.max(0, enc.timer) / 2;
      } else if (enc.stage === 'fighting') {
        const n = hs.waveRemaining;
        main = `WAVE ${enc.wave + 1}/${total} · ${n} HOSTILE${n === 1 ? '' : 'S'} LEFT`;
        sub = 'DEFEAT THE HEART\'S DEFENDERS';
      } else if (enc.stage === 'interval') {
        main = `WAVE ${enc.wave + 1}/${total} CLEARED`;
        sub = 'NEXT WAVE FORMING';
      } else {
        main = 'ALL WAVES CLEARED';
        sub = 'HOLD E AT THE HEART TO HARVEST THE CORE';
        ring = enc.channel / 2.2;
      }
    } else if (ex.worldId === wid && (ex.status === 'arming' || ex.status === 'holdout' || ex.status === 'open' || ex.status === 'boarding')) {
      kind = 'extraction';
      if (ex.status === 'arming') {
        main = 'TRANSMITTING';
        sub = 'LAST LIGHT // SHUTTLE REQUESTED';
        ring = 1 - Math.max(0, ex.timer) / 2;
      } else if (ex.status === 'holdout') {
        main = `EXTRACTION IN ${Math.ceil(ex.countdown)}s`;
        sub = 'SURVIVE · STAY NEAR THE LANDING ZONE';
        ring = 1 - ex.countdown / ex.holdoutSeconds;
      } else {
        main = 'SHUTTLE DOWN';
        sub = 'BOARD THE SHUTTLE (E AT THE RAMP)';
        ring = 1;
      }
    }
    this.status.hidden = main === '';
    this.status.dataset.kind = kind;
    this.status.classList.toggle('flash', this.waveFlash > 0.2);
    if (this.statusMain.textContent !== main) this.statusMain.textContent = main;
    if (this.statusSub.textContent !== sub) this.statusSub.textContent = sub;
    this.ring.style.display = ring === null ? 'none' : '';
    if (ring !== null) this.ringArc.setAttribute('stroke-dashoffset', (RING_C * (1 - Math.max(0, Math.min(1, ring)))).toFixed(2));
    this.shown.status = main;
    this.shown.statusSub = sub;
  }

  private updateStory(dt: number): void {
    const cur = this.queue[0];
    if (!cur) {
      this.story.hidden = true;
      this.shown.story = '';
      return;
    }
    cur.age += dt;
    const life = 6.5;
    if (cur.age >= life) {
      this.queue.shift();
      return;
    }
    this.story.hidden = false;
    if (this.storyText.textContent !== cur.text) this.storyText.textContent = cur.text;
    const a = cur.age < 0.35 ? cur.age / 0.35 : cur.age > life - 0.8 ? Math.max(0, (life - cur.age) / 0.8) : 1;
    this.story.style.opacity = a.toFixed(2);
    this.shown.story = cur.text;
  }

  /** Escape overlay: the final message, SKIP after 1 s. */
  frameEscape(elapsed: number): void {
    this.escapeSkip.hidden = elapsed < 1;
    const a = Math.max(0, Math.min(1, (elapsed - 1.2) / 0.8));
    this.escapeText.style.opacity = a.toFixed(2);
  }
}
