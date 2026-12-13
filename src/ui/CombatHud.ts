/**
 * Combat HUD (spec §7.2, §11.3): weapon name + `18 / 24` with reload progress, `MYCELITE 148`,
 * an adaptive crosshair (gap from the real spread and FOV, minimal dot while mining, cyan bracket
 * over interactable targets), hit markers (white normal, amber crit, larger kill), the targeted
 * deposit's rarity + HP, floating `+12 M` reward numbers near the crosshair, and contextual hints.
 * Reads the authoritative state each frame (text at ~10 Hz); never owns game state.
 */
import type { FeedbackEvent } from '../app/Gameplay';
import type { RunSession } from '../app/RunSession';
import { Vec3 } from 'playcanvas';
import { ECONOMY } from '../config/player';
import { ENEMIES } from '../config/enemies';
import { createRayHit, SOLID_MASK } from '../world/CollisionWorld';
import type { ReadonlyV3 } from '../math/vec3';
import type { Hint } from './hints';
import { el } from './dom';
import { hudIcon, weaponIcon } from './icons';
import { setKeyText } from './keycaps';
import { bindingLabel } from './hints';
import type { Bindings } from '../app/InputState';
import { WEAPON_HUD, WEAPON_ORDER, type WeaponId } from '../config/weapons';
import { DamageNumberPool, DamageNumbersView, type NumberProjector } from './DamageNumbers';
import { PlayerFeedbackHud } from './PlayerFeedbackHud';
import { HostilityHud } from './HostilityHud';
import { ENVIRONMENT } from '../config/enemies';

const TIER_LABEL = { standard: 'STANDARD DEPOSIT', rich: 'RICH DEPOSIT', rare: 'RARE DEPOSIT' } as const;
/** Heal numbers rise beside the crosshair (screen fractions). */
const HEAL_ANCHOR = { x: 0.455, y: 0.585, z: 0 };

function lift(p: ReadonlyV3, up: ReadonlyV3, h: number): { x: number; y: number; z: number } {
  return { x: p.x + up.x * h, y: p.y + up.y * h, z: p.z + up.z * h };
}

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
  /** Resources-panel row (chunk 16b: placed top-right by UIManager). */
  readonly currencyBlock: HTMLElement;
  private readonly weaponName: HTMLElement;
  private readonly loadoutChips = new Map<WeaponId, HTMLElement>();
  /** Bottom-centre weapon slot cards 1/2/3 (chunk 16b): selected highlighted, locked dimmed. */
  readonly slots: HTMLElement;
  /** Live bindings for key-cap chips (set by UIManager every frame). */
  bindings: Bindings | null = null;
  private lastLoadout = '';
  private readonly ammo: HTMLElement;
  private readonly ammoMax: HTMLElement;
  private readonly reloadBar: HTMLElement;
  private readonly reloadFill: HTMLElement;
  /** Target bar (placed by UIManager in the below-crosshair column). */
  readonly target: HTMLElement;
  private readonly targetLabel: HTMLElement;
  private readonly targetTag: HTMLElement;
  private readonly targetFill: HTMLElement;
  private readonly targetValue: HTMLElement;
  /** Centre hint line (placed by UIManager in the below-crosshair column). */
  readonly hintNode: HTMLElement;
  /** The onboarding director's hint for this frame (null = none). */
  tutorialHint: Hint | null = null;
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
  reducedMotion = false;
  /** Full-screen layers (damage numbers, damage feedback, threat marker) under the HUD text. */
  readonly overlay: HTMLElement;
  readonly numbers = new DamageNumbersView(new DamageNumberPool());
  readonly playerFx = new PlayerFeedbackHud();
  readonly hostility = new HostilityHud();
  private readonly targetSub: HTMLElement;
  private readonly wv = new Vec3();
  private readonly sv = new Vec3();
  private readonly ray = createRayHit();
  private session: RunSession | null = null;
  private readonly projector: NumberProjector = {
    project: (p, out) => {
      const s = this.session;
      const cam = s?.world.camera.entity;
      if (!s || !cam?.camera) return null;
      const cp = cam.getPosition();
      const f = cam.forward;
      if ((p.x - cp.x) * f.x + (p.y - cp.y) * f.y + (p.z - cp.z) * f.z < 0.2) return null;
      this.wv.set(p.x, p.y, p.z);
      cam.camera.worldToScreen(this.wv, this.sv);
      out.x = this.sv.x;
      out.y = this.sv.y;
      return out;
    },
    occluded: (p) => {
      const s = this.session;
      const cam = s?.world.camera.entity;
      if (!s || !cam) return false;
      const cp = cam.getPosition();
      const dx = p.x - cp.x, dy = p.y - cp.y, dz = p.z - cp.z;
      const len = Math.hypot(dx, dy, dz);
      if (len < 0.5) return false;
      const d = { x: dx / len, y: dy / len, z: dz / len };
      return s.world.planet.collision.raycast({ x: cp.x, y: cp.y, z: cp.z }, d, len - 0.35, SOLID_MASK, this.ray);
    },
  };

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

    // Target bar: name (single line, ellipsis) + optional ELITE tag | HP value; bar; one sub-line
    // (armour / effect), all in normal flow — long names never wrap into the bar (§11.3).
    this.targetLabel = el('span', { className: 'target-label', text: '' });
    this.targetTag = el('span', { className: 'target-tag', text: 'ELITE' });
    this.targetTag.hidden = true;
    this.targetValue = el('span', { className: 'target-value', text: '' });
    this.targetFill = el('div', { className: 'target-fill' });
    this.targetSub = el('div', { className: 'target-sub', text: '' });
    this.targetSub.hidden = true;
    this.target = el('div', { className: 'target-bar', attrs: { 'aria-live': 'off' } }, [
      el('div', { className: 'target-head' }, [el('span', { className: 'target-name' }, [this.targetLabel, this.targetTag]), this.targetValue]),
      el('div', { className: 'target-track' }, [this.targetFill]),
      this.targetSub,
    ]);
    this.target.hidden = true;
    this.hintNode = el('div', { className: 'hud-hint', text: '' });
    this.hintNode.hidden = true;
    const popLayer = el('div', { className: 'reward-layer' });
    for (let i = 0; i < 6; i++) {
      const node = el('div', { className: 'reward-pop', text: '' });
      node.hidden = true;
      popLayer.append(node);
      this.popups.push({ node, age: 0, life: 0.9, active: false });
    }
    this.centre = el('div', { className: 'hud-centre' }, [this.crosshair, popLayer]);
    this.overlay = el('div', { className: 'hud-overlay' }, [this.playerFx.root, this.numbers.layer]);

    this.currency = el('span', { className: 'currency-value res-value', text: '0' });
    this.currencyBlock = el('div', { className: 'hud-currency res-row' }, [hudIcon('mycelite', 'hud-icon res-icon'), el('span', { className: 'currency-label res-label', text: 'MYCELITE' }), this.currency]);
    this.weaponName = el('span', { className: 'weapon-name', text: 'RIVET CARBINE' });
    this.ammo = el('span', { className: 'ammo-value', text: '24' });
    this.ammoMax = el('span', { className: 'ammo-max', text: ' / 24' });
    this.reloadFill = el('div', { className: 'reload-fill' });
    // Reload readout: label + progress bar (the crosshair also dims while reloading).
    this.reloadBar = el('div', { className: 'reload-box' }, [el('span', { className: 'reload-label', text: 'RELOADING' }), el('div', { className: 'reload-bar' }, [this.reloadFill])]);
    this.reloadBar.hidden = true;
    // Chunk 16b: weapon slot cards (bottom centre) — slot key, the weapon's side silhouette, a lock
    // glyph while the weapon is not yet bought. Every slot is always shown; owned ones are live.
    this.slots = el('div', { className: 'hud-slots hud-loadout', attrs: { 'aria-label': 'Weapon slots' } });
    for (const id of WEAPON_ORDER) {
      const hud = WEAPON_HUD[id];
      const icon = weaponIcon(id, hud.accent, 'weapon-icon slot-icon');
      const slot = el('div', { className: 'loadout-chip slot-card locked', dataset: { weapon: id }, attrs: { 'aria-label': `${hud.slot}: ${hud.short}` } }, [
        el('span', { className: 'chip-key', text: String(hud.slot) }),
        icon,
        hudIcon('lock', 'hud-icon slot-lock'),
        el('span', { className: 'chip-name', text: hud.short }),
      ]);
      slot.style.setProperty('--chip-accent', hud.accent);
      this.slots.append(slot);
      this.loadoutChips.set(id, slot);
    }
    // Bottom-right: weapon name + magazine (stacked, narrow so it stays right of the viewmodel).
    this.bottomRight = el('div', { className: 'hud-weapon-block' }, [
      el('div', { className: 'hud-weapon hud-panel' }, [this.weaponName, el('span', { className: 'ammo' }, [this.ammo, this.ammoMax]), this.reloadBar]),
    ]);
  }

  frame(dt: number, session: RunSession, fovDeg: number, damageNumbers = true): void {
    const g = session.gameplay;
    const s = g.state;
    if (this.session !== session) {
      this.session = session;
      this.numbers.clear();
    }
    this.numbers.enabled = damageNumbers;
    this.numbers.reducedMotion = this.reducedMotion;
    this.playerFx.reducedMotion = this.reducedMotion;
    // --- feedback (hit markers, rewards, damage numbers, damage indicators) every frame
    const C = session.world.planet.collision;
    for (const e of session.drainHudFeedback(this.events)) {
      if (e.type === 'hitMarker' && e.targetKind !== 'deposit') this.showMarker(e.kill ? 'kill' : e.crit ? 'crit' : 'hit');
      else if (e.type === 'hitMarker') this.showMarker('hit-soft');
      else if (e.type === 'pickupCollected' && e.kind === 'currency') this.addReward(e.amount);
      else if (e.type === 'pickupCollected' && e.kind === 'health') this.numbers.pool.add(null, 'heal', e.amount, HEAL_ANCHOR, { screen: true });
      else if (e.type === 'enemy' && e.ev.type === 'hit') {
        const up = C.upAt(e.ev.position, { x: 0, y: 0, z: 0 });
        this.numbers.pool.add(e.ev.id, e.ev.crit ? 'crit' : e.ev.armoured ? 'armour' : 'normal', e.ev.amount, lift(e.ev.position, up, 0.3), { kill: e.ev.killed });
      } else if (e.type === 'depositShatter') {
        const up = C.upAt(e.info.position, { x: 0, y: 0, z: 0 });
        this.numbers.pool.add(`dep-${e.info.depositId}`, 'mining', e.info.reward, lift(e.info.position, up, 0.7));
      }
    }
    this.playerFx.frame(dt, this.events, session);
    this.hostility.reducedMotion = this.reducedMotion;
    this.hostility.frame(dt, session, this.events);
    this.events.length = 0;
    this.numbers.frame(dt, this.projector, typeof window !== 'undefined' ? window.innerWidth : 1280, typeof window !== 'undefined' ? window.innerHeight : 720);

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
    const loadoutKey = `${w.id}|${w.owned.join(',')}`;
    if (loadoutKey !== this.lastLoadout) {
      this.lastLoadout = loadoutKey;
      for (const [id, chip] of this.loadoutChips) {
        const owned = w.owned.includes(id);
        chip.classList.toggle('locked', !owned);
        chip.classList.toggle('equipped', id === w.id);
        chip.setAttribute('aria-label', `${WEAPON_HUD[id].slot}: ${WEAPON_HUD[id].short}${owned ? (id === w.id ? ' (equipped)' : '') : ' (locked)'}`);
      }
      this.bottomRight.dataset.weapon = w.id;
    }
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
      this.targetTag.hidden = true;
      this.targetLabel.textContent = TIER_LABEL[a.depositTier];
      this.targetValue.textContent = `${Math.ceil(a.hp)} / ${a.maxHp}`;
      this.targetFill.style.width = `${Math.max(0, Math.min(100, (a.hp / a.maxHp) * 100)).toFixed(1)}%`;
      // Chunk 16b: `HOLD [RMB] MINE MYCELITE` key-cap chip in beam range (live binding), unless
      // the onboarding hint already says it.
      const chip = a.inMiningRange && !s.mining.active && this.tutorialHint?.id !== 'extract' && this.bindings;
      if (chip) setKeyText(this.targetSub, `HOLD ${bindingLabel(this.bindings!, 'mine')} — MINE MYCELITE`);
      this.targetSub.hidden = !chip;
      this.targetSub.classList.toggle('keychip', !!chip);
    } else if (a.targetKind === 'enemy' && a.enemySpecies && a.maxHp > 0) {
      this.target.hidden = false;
      this.target.dataset.tier = 'enemy';
      this.targetLabel.textContent = ENEMIES[a.enemySpecies].name.toUpperCase();
      this.targetTag.hidden = !ENEMIES[a.enemySpecies].elite;
      this.targetValue.textContent = `${Math.ceil(a.hp)} / ${a.maxHp}`;
      this.targetFill.style.width = `${Math.max(0, Math.min(100, (a.hp / a.maxHp) * 100)).toFixed(1)}%`;
      // Armour is shown apart from health: the shell rule, and when the weakspot is open.
      const sub = a.enemySpecies === 'bulwark' ? (a.exposed ? 'SEAM EXPOSED — SHOOT THE BACK' : 'FRONT SHELL −55% · REAR UNARMOURED')
        : a.enemySpecies === 'nodekeeper' ? (a.exposed ? 'CORE EXPOSED ×1.5' : 'CORE SHIELDED · WAIT FOR RECOVERY') : '';
      setKeyText(this.targetSub, sub);
      this.targetSub.classList.remove('keychip');
      this.targetSub.hidden = !sub;
    } else if ((a.targetKind === 'pod' || a.targetKind === 'vein') && a.maxHp > 0) {
      this.target.hidden = false;
      this.target.dataset.tier = a.targetKind;
      this.targetTag.hidden = true;
      this.targetLabel.textContent = a.targetKind === 'pod' ? 'SPORE POD' : 'VEIN NODE';
      this.targetValue.textContent = `${Math.ceil(a.hp)} / ${a.maxHp}`;
      this.targetFill.style.width = `${Math.max(0, Math.min(100, (a.hp / a.maxHp) * 100)).toFixed(1)}%`;
      this.targetSub.classList.remove('keychip');
      setKeyText(this.targetSub, a.targetKind === 'pod' ? `EXPLODES · ${ENVIRONMENT.sporePod.enemyRadius} M BLAST` : `SEVER: ALARM −${ENVIRONMENT.veinNode.alarmReduction} · +${ENVIRONMENT.veinNode.reward} M`);
      this.targetSub.hidden = false;
    } else this.target.hidden = true;
    if (this.target.hidden) this.targetSub.hidden = true;
    // Hint (chosen by the onboarding director; objective prompts already suppressed it).
    const hint = this.tutorialHint;
    this.hintNode.hidden = !hint;
    if (hint) {
      setKeyText(this.hintNode, hint.text);
      this.hintNode.dataset.hint = hint.id;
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
