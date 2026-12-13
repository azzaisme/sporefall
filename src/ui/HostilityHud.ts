/**
 * Hostility HUD (spec §8.3, §8.4, §11.3):
 *  - LOCAL ALARM: label + 4-segment meter (Dormant / Alert / Agitated / Hostile, one segment per band,
 *    partially filled) + the band NAME — readable without colour (the hostile band also gets a
 *    hatched pattern); a short reason line on changes ("VEIN SEVERED −12", "DEPOSIT +9", "COMBAT +3").
 *  - GLOBAL RESPONSE: `GLOBAL RESPONSE: <TIER>` with three tier pips; on a tier change a banner
 *    explains the cause for a few seconds (no flashing).
 * Reads the authoritative state; never owns game state. Text updates at ~10 Hz.
 *
 * Chunk 16b (target-look restyle): both live in ONE top-centre "FUNGAL HOSTILITY" panel. Mapping:
 *  - the segmented magenta BAR is the active world's LOCAL ALARM (0–100): four band segments
 *    (Dormant / Alert / Agitated / Hostile), each drawn as three ticks, so 12 visible segments;
 *    the band name + value sit in the header (the hostile band is hatched, never colour alone);
 *  - the GLOBAL RESPONSE tier (belt-wide, raised by harvested hearts) is the row under the bar:
 *    three diamond pips + `GLOBAL RESPONSE: <TIER>`. It never fills the bar, because it is a
 *    different, monotonic quantity (enemy HP / damage multipliers), not the local wake-up meter.
 */
import type { FeedbackEvent } from '../app/Gameplay';
import type { RunSession } from '../app/RunSession';
import { ALARM, GLOBAL_TIERS } from '../config/hostility';
import { alarmBand, TIER_EXPLANATION } from '../combat/Hostility';
import { el } from './dom';
import { hudIcon } from './icons';
import type { NotificationCenter } from './Notifications';

const REASON: Readonly<Record<string, string>> = { depletion: 'DEPOSIT', combat: 'SUSTAINED FIRE', vein: 'VEIN SEVERED', heart: 'HEART DISTURBED', floor: 'HEART ARENA' };

export class HostilityHud {
  readonly alarmBlock: HTMLElement;
  readonly tierBlock: HTMLElement;
  /** Shared HUD notification queue: the tier explanation is a system message (§11.5 setting). */
  sink: NotificationCenter | null = null;
  private readonly segFills: HTMLElement[] = [];
  private readonly segs: HTMLElement[] = [];
  private readonly bandLabel: HTMLElement;
  private readonly alarmValue: HTMLElement;
  private readonly reason: HTMLElement;
  private readonly tierText: HTMLElement;
  private readonly pips: HTMLElement[] = [];
  private reasonAge = 99;
  private acc = 1;
  private shownTier = -1;
  reducedMotion = false;

  constructor() {
    const meter = el('div', { className: 'alarm-meter', attrs: { 'aria-hidden': 'true' } });
    for (let i = 0; i < 4; i++) {
      const fill = el('div', { className: 'alarm-seg-fill' });
      const seg = el('div', { className: `alarm-seg band-${i}`, attrs: { title: ALARM.bands[i]!.label } }, [fill]);
      meter.append(seg);
      this.segs.push(seg);
      this.segFills.push(fill);
    }
    this.bandLabel = el('span', { className: 'alarm-band', text: 'DORMANT' });
    this.alarmValue = el('span', { className: 'alarm-value', text: '0' });
    this.reason = el('div', { className: 'alarm-reason', text: '' });
    this.reason.hidden = true;
    this.tierText = el('span', { className: 'tier-text', text: 'GLOBAL RESPONSE: DORMANT' });
    const pipBox = el('span', { className: 'tier-pips', attrs: { 'aria-hidden': 'true' } });
    for (let i = 0; i < 3; i++) {
      const p = el('i', { className: 'tier-pip' });
      pipBox.append(p);
      this.pips.push(p);
    }
    this.tierBlock = el('div', { className: 'hud-tier' }, [pipBox, this.tierText]);
    this.alarmBlock = el('div', { className: 'hud-alarm hud-hostility hud-panel', attrs: { role: 'status', 'aria-live': 'off' } }, [
      hudIcon('splat', 'hud-icon hostility-icon'),
      el('div', { className: 'hostility-body' }, [
        el('div', { className: 'alarm-head' }, [
          el('span', { className: 'alarm-label', text: 'FUNGAL HOSTILITY' }),
          el('span', { className: 'visually-hidden', text: ' · LOCAL ALARM ' }),
          this.bandLabel,
          this.alarmValue,
        ]),
        meter,
        el('div', { className: 'hostility-foot' }, [this.reason, this.tierBlock]),
      ]),
    ]);
  }

  /** Per frame: feedback events (alarm reasons, tier changes) + state at ~10 Hz. */
  frame(dt: number, session: RunSession, events: readonly FeedbackEvent[]): void {
    for (const e of events) {
      if (e.type === 'alarmChange' && Math.abs(e.delta) >= 0.5) {
        const r = REASON[e.reason] ?? e.reason.toUpperCase();
        this.reason.textContent = `${r} ${e.delta > 0 ? '+' : '−'}${Math.round(Math.abs(e.delta))}`;
        this.reason.dataset.dir = e.delta > 0 ? 'up' : 'down';
        this.reason.hidden = false;
        this.reasonAge = 0;
      } else if (e.type === 'globalTier') {
        const t = GLOBAL_TIERS[e.change.tier]!;
        this.sink?.push({ key: 'tier', kind: 'tier', title: `GLOBAL RESPONSE: ${t.label}`, text: TIER_EXPLANATION[e.change.tier] ?? '' });
      }
    }
    this.reasonAge += dt;
    if (!this.reason.hidden && this.reasonAge > 2.8) this.reason.hidden = true;
    this.acc += dt;
    if (this.acc < 0.1) return;
    this.acc = 0;
    const g = session.gameplay;
    const detached = g.detached;
    this.alarmBlock.classList.toggle('offworld', detached);
    const alarm = detached ? 0 : g.worldStates.get(g.planet.spec.id).alarm;
    const band = alarmBand(alarm);
    for (let i = 0; i < 4; i++) {
      const lo = i * 25;
      const f = Math.max(0, Math.min(1, (alarm - lo) / 25));
      this.segFills[i]!.style.width = `${(f * 100).toFixed(1)}%`;
      this.segs[i]!.classList.toggle('active', i === band);
    }
    const label = detached ? 'IN TRANSIT' : ALARM.bands[band]!.label;
    if (this.bandLabel.textContent !== label) this.bandLabel.textContent = label;
    this.alarmBlock.dataset.band = String(band);
    const v = String(Math.round(alarm));
    if (this.alarmValue.textContent !== v) this.alarmValue.textContent = v;
    const tier = g.globalTier;
    if (tier !== this.shownTier) {
      this.shownTier = tier;
      this.tierText.textContent = `GLOBAL RESPONSE: ${GLOBAL_TIERS[tier]!.label}`;
      this.tierBlock.dataset.tier = String(tier);
      this.pips.forEach((p, i) => p.classList.toggle('on', i < tier));
    }
  }

  /** DOM-derived snapshot for e2e assertions. */
  get snapshot(): { band: string; value: number; reason: string | null; tier: string; banner: string | null } {
    return {
      band: this.bandLabel.textContent ?? '',
      value: Number(this.alarmValue.textContent ?? '0'),
      reason: this.reason.hidden ? null : this.reason.textContent,
      tier: this.tierText.textContent ?? '',
      banner: (() => {
        const n = this.sink?.shown.find((q) => q.kind === 'tier');
        return n ? `${n.title} — ${n.text}` : null;
      })(),
    };
  }
}
