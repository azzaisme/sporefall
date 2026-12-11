/**
 * Combat HUD (spec §7.2, §11.3): weapon name + `18 / 24` with reload progress, `MYCELITE 148`,
 * an adaptive crosshair (gap from the real spread and FOV, minimal dot while mining, cyan bracket
 * over interactable targets), hit markers (white normal, amber crit, larger kill), the targeted
 * deposit's rarity + HP, floating `+12 M` reward numbers near the crosshair, and contextual hints.
 * Reads the authoritative state each frame (text at ~10 Hz); never owns game state.
 */
import type { Bindings } from '../app/InputState';
import type { FeedbackEvent } from '../app/Gameplay';
import type { RunSession } from '../app/RunSession';
import { ECONOMY } from '../config/player';
import { computeHint } from './hints';
import { el } from './dom';

const TIER_LABEL = { standard: 'STANDARD DEPOSIT', rich: 'RICH DEPOSIT', rare: 'RARE DEPOSIT' } as const;

interface Popup {
  readonly node: HTMLElement;
  age: number;
  life: number;
  active: boolean;
}

export class CombatHud {
  readonly crosshair: HTMLElement;
  readonly bottomRight: HTMLElement;
  readonly centre: HTMLElement;
  private readonly ticks: HTMLElement[] = [];
  private readonly dot: HTMLElement;
  private readonly marker: HTMLElement;
  private readonly currency: HTMLElement;
  private readonly currencyBlock: HTMLElement;
  private readonly weaponName: HTMLElement;
  private readonly ammo: HTMLElement;
  private readonly ammoMax: HTMLElement;
  private readonly reloadBar: HTMLElement;
  private readonly reloadFill: HTMLElement;
  private readonly target: HTMLElement;
  private readonly targetLabel: HTMLElement;
  private readonly targetFill: HTMLElement;
  private readonly targetValue: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly popups: Popup[] = [];
  private readonly events: FeedbackEvent[] = [];
  private gap = 8;
  private markerAge = 9;
  private markerLife = 0.18;
  private textAcc = 1;
  private lastCurrency = -1;
  private flashCurrency = 0;
  private rewardSum = 0;
  private rewardAge = 99;
  private rewardPopup: Popup | null = null;
  enabledHints = true;
  reducedMotion = false;

  constructor() {
    const tick = (cls: string) => {
      const t = el('div', { className: `xh-tick ${cls}` });
      this.ticks.push(t);
      return t;
    };
    this.dot = el('div', { className: 'xh-dot' });
    this.marker = el('div', { className: 'hitmarker', attrs: { 'aria-hidden': 'true' } }, [
      el('i', { className: 'hm hm-tl' }), el('i', { className: 'hm hm-tr' }), el('i', { className: 'hm hm-bl' }), el('i', { className: 'hm hm-br' }),
    ]);
    this.crosshair = el('div', { className: 'crosshair2', attrs: { 'aria-hidden': 'true' } }, [tick('xh-t'), tick('xh-b'), tick('xh-l'), tick('xh-r'), this.dot, this.marker]);

    this.targetLabel = el('span', { className: 'target-label', text: '' });
    this.targetValue = el('span', { className: 'target-value', text: '' });
    this.targetFill = el('div', { className: 'target-fill' });
    this.target = el('div', { className: 'target-bar', attrs: { 'aria-live': 'off' } }, [
      el('div', { className: 'target-head' }, [this.targetLabel, this.targetValue]),
      el('div', { className: 'target-track' }, [this.targetFill]),
    ]);
    this.target.hidden = true;
    this.hint = el('div', { className: 'hud-hint', text: '' });
    this.hint.hidden = true;
    const popLayer = el('div', { className: 'reward-layer' });
    for (let i = 0; i < 6; i++) {
      const node = el('div', { className: 'reward-pop', text: '' });
      node.hidden = true;
      popLayer.append(node);
      this.popups.push({ node, age: 0, life: 0.9, active: false });
    }
    this.centre = el('div', { className: 'hud-centre' }, [this.crosshair, popLayer, this.target, this.hint]);

    this.currency = el('span', { className: 'currency-value', text: '0' });
    this.currencyBlock = el('div', { className: 'hud-currency' }, [el('span', { className: 'currency-label', text: 'MYCELITE' }), this.currency]);
    this.weaponName = el('span', { className: 'weapon-name', text: 'RIVET CARBINE' });
    this.ammo = el('span', { className: 'ammo-value', text: '24' });
    this.ammoMax = el('span', { className: 'ammo-max', text: ' / 24' });
    this.reloadFill = el('div', { className: 'reload-fill' });
    this.reloadBar = el('div', { className: 'reload-bar' }, [this.reloadFill]);
    this.reloadBar.hidden = true;
    this.bottomRight = el('div', { className: 'hud-weapon-block' }, [
      this.currencyBlock,
      el('div', { className: 'hud-weapon' }, [this.weaponName, el('span', { className: 'ammo' }, [this.ammo, this.ammoMax])]),
      this.reloadBar,
    ]);
  }

  frame(dt: number, session: RunSession, bindings: Bindings, fovDeg: number): void {
    const g = session.gameplay;
    const s = g.state;
    // --- feedback (hit markers, rewards) every frame
    for (const e of session.drainHudFeedback(this.events)) {
      if (e.type === 'hitMarker' && e.targetKind !== 'deposit') this.showMarker(e.kill ? 'kill' : e.crit ? 'crit' : 'hit');
      else if (e.type === 'hitMarker') this.showMarker('hit-soft');
      else if (e.type === 'pickupCollected' && e.kind === 'currency') this.addReward(e.amount);
      else if (e.type === 'pickupCollected' && e.kind === 'health') this.popup(`+${e.amount} HP`, 'heal');
    }
    this.events.length = 0;

    // --- crosshair: gap from the actual spread half-angle and the camera FOV
    const h = typeof window !== 'undefined' ? window.innerHeight : 720;
    const spreadPx = (Math.tan((s.weapon.spreadDeg * Math.PI) / 180) / Math.tan((fovDeg * Math.PI) / 360)) * (h / 2);
    const target = Math.max(4, spreadPx);
    this.gap += (target - this.gap) * Math.min(1, dt * 14);
    const mining = s.mining.active;
    const interact = s.aim.targetKind === 'deposit' && (s.aim.inMiningRange || mining);
    this.crosshair.classList.toggle('mining', mining);
    this.crosshair.classList.toggle('interact', interact);
    this.crosshair.classList.toggle('reloading', s.weapon.reloading);
    this.crosshair.style.setProperty('--gap', `${this.gap.toFixed(1)}px`);
    // Hit marker fade.
    if (this.markerAge < this.markerLife) {
      this.markerAge += dt;
      const f = Math.max(0, 1 - this.markerAge / this.markerLife);
      this.marker.style.opacity = f.toFixed(3);
      if (this.markerAge >= this.markerLife) this.marker.className = 'hitmarker';
    }
    this.updatePopups(dt);

    // --- text at ~10 Hz
    this.textAcc += dt;
    if (this.textAcc < 0.1) return;
    this.textAcc = 0;
    const w = s.weapon;
    this.weaponName.textContent = w.name.toUpperCase();
    this.ammo.textContent = String(w.ammo);
    this.ammoMax.textContent = ` / ${w.magazine}`;
    this.ammo.classList.toggle('low', w.ammo <= Math.floor(w.magazine * 0.25));
    this.reloadBar.hidden = !w.reloading;
    if (w.reloading) this.reloadFill.style.width = `${Math.round((w.reloadProgress ?? 0) * 100)}%`;
    if (s.currency !== this.lastCurrency) {
      if (this.lastCurrency >= 0 && s.currency > this.lastCurrency) this.flashCurrency = 0.5;
      this.lastCurrency = s.currency;
      this.currency.textContent = String(s.currency);
    }
    this.flashCurrency = Math.max(0, this.flashCurrency - 0.1);
    this.currencyBlock.classList.toggle('gain', this.flashCurrency > 0);
    // Target bar: deposit rarity + HP only when targeted.
    const a = s.aim;
    if (a.targetKind === 'deposit' && a.depositTier && a.maxHp > 0) {
      this.target.hidden = false;
      this.target.dataset.tier = a.depositTier;
      this.targetLabel.textContent = TIER_LABEL[a.depositTier];
      this.targetValue.textContent = `${Math.ceil(a.hp)} / ${a.maxHp}`;
      this.targetFill.style.width = `${Math.max(0, Math.min(100, (a.hp / a.maxHp) * 100)).toFixed(1)}%`;
    } else this.target.hidden = true;
    // Hints.
    const hint = this.enabledHints ? computeHint(s, g.counters, bindings) : null;
    this.hint.hidden = !hint;
    if (hint) {
      this.hint.textContent = hint.text;
      this.hint.dataset.hint = hint.id;
    }
  }

  private showMarker(kind: 'hit' | 'crit' | 'kill' | 'hit-soft'): void {
    this.marker.className = `hitmarker show ${kind}`;
    this.markerAge = 0;
    this.markerLife = kind === 'kill' ? 0.32 : 0.18;
    this.marker.style.opacity = '1';
  }

  /** Aggregate rewards that arrive close together into one `+N M` number. */
  private addReward(amount: number): void {
    if (this.rewardPopup && this.rewardPopup.active && this.rewardAge < ECONOMY.rewardAggregateSeconds) {
      this.rewardSum += amount;
      this.rewardPopup.node.textContent = `+${this.rewardSum} M`;
      this.rewardPopup.age = Math.min(this.rewardPopup.age, 0.15);
      this.rewardAge = 0;
      this.rewardPopup.node.classList.remove('bump');
      void this.rewardPopup.node.offsetWidth;
      this.rewardPopup.node.classList.add('bump');
      return;
    }
    this.rewardSum = amount;
    this.rewardAge = 0;
    this.rewardPopup = this.popup(`+${amount} M`, 'currency');
  }

  private popup(text: string, kind: string): Popup | null {
    const p = this.popups.find((q) => !q.active) ?? this.popups[0]!;
    p.active = true;
    p.age = 0;
    p.life = 1.0;
    p.node.textContent = text;
    p.node.className = `reward-pop ${kind}`;
    p.node.hidden = false;
    return p;
  }

  private updatePopups(dt: number): void {
    this.rewardAge += dt;
    let slot = 0;
    for (const p of this.popups) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.node.hidden = true;
        continue;
      }
      const t = p.age / p.life;
      const rise = this.reducedMotion ? 0 : t * 26;
      const fade = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
      p.node.style.transform = `translate(-50%, ${(-rise - slot * 4).toFixed(1)}px)`;
      p.node.style.opacity = fade.toFixed(3);
      slot++;
    }
  }
}
