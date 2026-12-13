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
import { hudIcon } from './icons';
import type { NotificationCenter } from './Notifications';

const SVG_NS = 'http://www.w3.org/2000/svg';
const RING_R = 22;
const RING_C = 2 * Math.PI * RING_R;

export class ContractHud {
  readonly objective: HTMLElement;
  private readonly objTitle: HTMLElement;
  private readonly objDetail: HTMLElement;
  /** Chunk 16b objective checklist rows: cores (n/3) and extraction. */
  readonly coresRow: HTMLElement;
  private readonly extractRow: HTMLElement;
  private readonly extractText: HTMLElement;
  /** Live label of the interact binding (set by UIManager; status lines name the real key). */
  interactLabel = 'E';
  /** Shared HUD notification queue: narrative lines are system messages (§11.5 setting). */
  sink: NotificationCenter | null = null;
  readonly status: HTMLElement;
  private readonly statusMain: HTMLElement;
  private readonly statusSub: HTMLElement;
  private readonly ring: SVGSVGElement;
  private readonly ringArc: SVGCircleElement;
  readonly escape: HTMLElement;
  private readonly escapeText: HTMLElement;
  readonly escapeSkip: HTMLButtonElement;
  readonly powerFail: HTMLElement;
  private readonly events: ContractEvent[] = [];
  private session: RunSession | null = null;
  private acc = 1;
  private waveFlash = 0;
  /** Tests / diagnostics: what is shown. */
  shown = { objective: '', detail: '', story: '', status: '', statusSub: '' };

  constructor() {
    this.objTitle = el('div', { className: 'hud-objective', text: `${STORY.objectiveCores} • 0/3` });
    this.objDetail = el('div', { className: 'hud-objective-detail', text: '' });
    // Checklist like the target look: a drawn checkbox per real objective (shape, not colour, says
    // done: the box gets a check mark), the guidance line underneath.
    const box = () => el('span', { className: 'obj-check', attrs: { 'aria-hidden': 'true' } }, [hudIcon('check', 'hud-icon obj-tick')]);
    this.coresRow = el('li', { className: 'obj-row obj-cores' }, [box(), this.objTitle]);
    this.extractText = el('span', { className: 'obj-text', text: 'EXTRACT AT THE BEACON' });
    this.extractRow = el('li', { className: 'obj-row obj-extract' }, [box(), this.extractText]);
    this.objective = el('div', { className: 'hud-objective-block', attrs: { role: 'status', 'aria-live': 'polite' } }, [
      el('ul', { className: 'obj-list' }, [this.coresRow, this.extractRow]),
      this.objDetail,
    ]);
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

  /** An encounter / extraction status is on screen (it overrides tutorial hints, §11.3). */
  get statusActive(): boolean {
    return !this.status.hidden;
  }

  /** Per frame while the HUD shows. `dt` = simulated real time (0 when paused). */
  frame(dt: number, session: RunSession, defeatIn: number): void {
    if (this.session !== session) {
      this.session = session;
      this.waveFlash = 0;
    }
    for (const e of session.drainContractHud(this.events)) {
      if (e.type === 'story') this.sink?.push({ kind: 'story', title: 'VANTA // SYSTEM MESSAGE', text: e.text });
      else if (e.type === 'heart' && (e.ev.type === 'waveTelegraph' || e.ev.type === 'waveStart')) this.waveFlash = 1;
    }
    this.events.length = 0;
    this.shown.story = this.sink?.text('story') ?? '';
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
    const key = this.interactLabel;
    const detail = obj.detail.replace(/\bHOLD E\b/, `HOLD ${key}`);
    if (this.objTitle.textContent !== obj.title) this.objTitle.textContent = obj.title;
    if (this.objDetail.textContent !== detail) this.objDetail.textContent = detail;
    this.objective.dataset.hearts = String(obj.hearts);
    this.coresRow.classList.toggle('done', obj.hearts >= 3);
    const exDone = c.extraction.status === 'boarded';
    this.extractRow.classList.toggle('done', exDone);
    this.extractRow.classList.toggle('pending', !c.extraction.active);
    this.shown.objective = obj.title;
    this.shown.detail = detail;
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
        sub = `HOLD ${this.interactLabel} AT THE HEART TO HARVEST THE CORE`;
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
        sub = `BOARD THE SHUTTLE (${this.interactLabel} AT THE RAMP)`;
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

  /** Escape overlay: the final message, SKIP after 1 s. */
  frameEscape(elapsed: number): void {
    this.escapeSkip.hidden = elapsed < 1;
    const a = Math.max(0, Math.min(1, (elapsed - 1.2) / 0.8));
    this.escapeText.style.opacity = a.toFixed(2);
  }
}
