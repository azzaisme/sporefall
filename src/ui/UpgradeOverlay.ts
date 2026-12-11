/**
 * Upgrade terminal overlay (spec §10.1): opened with E at a VANTA supply station, pauses the run.
 * Tabs `WEAPONS` / `SUIT` / `EXTRACTION`; every upgrade of the §10.1 table as a card with its
 * glyph, owned ranks (pips + `RANK 1 / 3`), the per-rank effect, before → after stat lines (always
 * visible, never hover-only), price and a BUY button. Unaffordable / maxed / owned / nothing-to-
 * repair cards stay focusable but are marked disabled with the reason on the button. A mouse
 * tooltip (title) repeats the full description. Purchases go through `UpgradeService.purchase`
 * (atomic); feedback = card flash, currency pulse, status line and a sound.
 *
 * Keyboard: Tab / Shift+Tab or ↑ ↓ move between cards, ← → (or 1–3) switch tabs, Enter / Space buy,
 * Esc closes to the pause menu. RESUME (a click) closes and recaptures the mouse.
 */
import type { RunSession } from '../app/RunSession';
import { UPGRADES, type UpgradeId, type UpgradeTab } from '../config/upgrades';
import { WEAPON_HUD, WEAPON_ORDER, WEAPONS } from '../config/weapons';
import type { PurchaseResult } from '../player/UpgradeService';
import { el } from './dom';
import { terminalIcon, upgradeIcon, weaponIcon } from './icons';

export const UPGRADE_TABS: readonly { id: UpgradeTab; label: string }[] = [
  { id: 'weapons', label: 'WEAPONS' },
  { id: 'suit', label: 'SUIT' },
  { id: 'extraction', label: 'EXTRACTION' },
];

/** Card order per tab (unlocks first on WEAPONS — they are the big choices). */
export const TAB_ORDER: Readonly<Record<UpgradeTab, readonly UpgradeId[]>> = {
  weapons: ['unlockScatterDrill', 'unlockArcDriver', 'weaponPower', 'cycleAccelerator', 'expandedMagazine', 'quickLoader'],
  suit: ['armourPlating', 'shieldCapacitor', 'sprintActuator', 'dashCapacitor', 'emergencyRepair'],
  extraction: ['extractionCoil', 'magnetArray', 'highYieldRefining'],
};

const TAB_ACCENT: Readonly<Record<UpgradeTab, string>> = { weapons: '#ff9a3c', suit: '#7ee0a0', extraction: '#2ad9e7' };

interface Card {
  readonly id: UpgradeId;
  readonly root: HTMLElement;
  readonly rank: HTMLElement;
  readonly pips: HTMLElement;
  readonly lines: HTMLElement;
  readonly buy: HTMLButtonElement;
}

export class UpgradeOverlay {
  readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly currency: HTMLElement;
  private readonly difficulty: HTMLElement;
  private readonly tabButtons = new Map<UpgradeTab, HTMLButtonElement>();
  private readonly grid: HTMLElement;
  private readonly loadout: HTMLElement;
  private readonly status: HTMLElement;
  private readonly cards = new Map<UpgradeId, Card>();
  tab: UpgradeTab = 'weapons';
  private lastBalance = -1;
  private statusTimer: number | null = null;
  /** Tests / diagnostics: last purchase feedback text. */
  lastStatus = '';

  constructor() {
    this.title = el('h2', { id: 'upgrade-title', text: 'VANTA SUPPLY STATION' });
    this.currency = el('span', { className: 'upgrade-currency-value', text: '0' });
    this.difficulty = el('span', { className: 'upgrade-difficulty', text: '' });
    const tabs = el('div', { className: 'upgrade-tabs', attrs: { role: 'tablist', 'aria-label': 'Upgrade categories' } });
    for (const t of UPGRADE_TABS) {
      const b = el('button', { className: 'upgrade-tab', text: t.label, attrs: { type: 'button', role: 'tab', 'aria-selected': 'false', id: `upg-tab-${t.id}` }, dataset: { action: 'upg-tab', tab: t.id } });
      b.style.setProperty('--tab-accent', TAB_ACCENT[t.id]);
      this.tabButtons.set(t.id, b);
      tabs.append(b);
    }
    this.grid = el('div', { className: 'upgrade-grid', attrs: { role: 'tabpanel', 'aria-labelledby': 'upg-tab-weapons' } });
    for (const t of UPGRADE_TABS) for (const id of TAB_ORDER[t.id]) this.cards.set(id, this.buildCard(id));
    this.loadout = el('div', { className: 'upgrade-loadout', attrs: { 'aria-label': 'Owned weapons' } });
    this.status = el('p', { className: 'upgrade-status', text: '', attrs: { 'aria-live': 'polite' } });
    this.root = el('section', { className: 'screen upgrade-screen menu', attrs: { role: 'dialog', 'aria-labelledby': 'upgrade-title' } }, [
      el('div', { className: 'upgrade-panel panel' }, [
        el('header', { className: 'upgrade-header' }, [
          el('div', { className: 'upgrade-brand' }, [terminalIcon('terminal-icon'), el('div', {}, [this.title, el('p', { className: 'upgrade-sub muted', text: 'VANTA EXTRACTION // FIELD SUPPLY — SIMULATION PAUSED' })])]),
          el('div', { className: 'upgrade-wallet' }, [
            el('span', { className: 'upgrade-currency-label', text: 'MYCELITE' }),
            this.currency,
            this.difficulty,
          ]),
        ]),
        tabs,
        this.grid,
        el('footer', { className: 'upgrade-footer' }, [
          this.loadout,
          this.status,
          el('div', { className: 'row upgrade-buttons' }, [
            el('button', { className: 'btn btn-primary', text: 'RESUME', attrs: { type: 'button' }, dataset: { action: 'upg-resume', autofocus: '' } }),
          ]),
          el('p', { className: 'muted upgrade-help', text: '← → or 1–3: tabs · ↑ ↓ / Tab: upgrades · Enter: buy · Esc: close (click Resume to recapture the mouse). Upgrades last for this contract.' }),
        ]),
      ]),
    ]);
    this.setTab('weapons');
  }

  private buildCard(id: UpgradeId): Card {
    const u = UPGRADES[id];
    const accent = TAB_ACCENT[u.tab];
    const rank = el('span', { className: 'upgrade-rank', text: '' });
    const pips = el('span', { className: 'upgrade-pips', attrs: { 'aria-hidden': 'true' } });
    const lines = el('dl', { className: 'upgrade-lines' });
    const buy = el('button', { className: 'btn upgrade-buy', text: 'BUY', attrs: { type: 'button' }, dataset: { action: 'upg-buy', upgrade: id } });
    const icon = upgradeIcon(id, accent);
    const root = el('article', { className: `upgrade-card kind-${u.kind}`, attrs: { title: `${u.name}: ${u.effect}${u.kind === 'ranked' ? ` (per rank, ${u.costs.length} ranks: ${u.costs.join(' / ')} M)` : u.kind === 'repeatable' ? ' (repeatable)' : ' (one-time unlock)'}` }, dataset: { upgrade: id } }, [
      el('div', { className: 'upgrade-card-head' }, [
        el('span', { className: 'upgrade-icon-wrap' }, [icon]),
        el('div', { className: 'upgrade-name-block' }, [el('h4', { className: 'upgrade-name', text: u.name.toUpperCase() }), el('div', { className: 'upgrade-rank-row' }, [pips, rank])]),
      ]),
      el('p', { className: 'upgrade-effect', text: u.effect }),
      lines,
      buy,
    ]);
    root.style.setProperty('--card-accent', accent);
    return { id, root, rank, pips, lines, buy };
  }

  setTab(tab: UpgradeTab): void {
    this.tab = tab;
    for (const [id, b] of this.tabButtons) {
      const on = id === tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    }
    this.grid.setAttribute('aria-labelledby', `upg-tab-${tab}`);
    this.grid.replaceChildren(...TAB_ORDER[tab].map((id) => this.cards.get(id)!.root));
  }

  /** Cycle tabs (← →). */
  moveTab(dir: number): void {
    const i = UPGRADE_TABS.findIndex((t) => t.id === this.tab);
    const n = UPGRADE_TABS.length;
    this.setTab(UPGRADE_TABS[(((i + dir) % n) + n) % n]!.id);
    this.tabButtons.get(this.tab)?.focus({ preventScroll: true });
  }

  /** Move keyboard focus between the visible BUY buttons (↑ ↓). */
  moveFocus(dir: number): void {
    const buttons = TAB_ORDER[this.tab].map((id) => this.cards.get(id)!.buy);
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = i < 0 ? (dir > 0 ? 0 : buttons.length - 1) : Math.max(0, Math.min(buttons.length - 1, i + dir));
    buttons[next]?.focus({ preventScroll: true });
  }

  /** Focus the first card's BUY button (on open). */
  focusFirst(): void {
    this.cards.get(TAB_ORDER[this.tab][0]!)?.buy.focus({ preventScroll: true });
  }

  /** Refresh every card from the authoritative UpgradeService / ledger (in place). */
  sync(session: RunSession): void {
    const g = session.gameplay;
    const u = g.upgrades;
    const world = session.belt.worlds.find((w) => w.id === session.travel.worldId);
    const title = `VANTA SUPPLY STATION · ${(world?.name ?? '').toUpperCase()}`;
    if (this.title.textContent !== title) this.title.textContent = title;
    const bal = g.ledger.balance;
    this.currency.textContent = `${bal} M`;
    if (this.lastBalance >= 0 && bal !== this.lastBalance) this.pulse(this.currency, bal < this.lastBalance ? 'spent' : 'gain');
    this.lastBalance = bal;
    this.difficulty.textContent = `${session.difficulty.name.toUpperCase()} (${session.difficulty.label.toUpperCase()})`;
    for (const card of this.cards.values()) {
      const st = u.status(card.id);
      const max = st.maxRank;
      card.pips.replaceChildren();
      if (Number.isFinite(max)) {
        for (let i = 0; i < max; i++) card.pips.append(el('span', { className: `pip${i < st.rank ? ' on' : ''}` }));
        card.rank.textContent = st.kind === 'unlock' ? (st.rank > 0 ? 'OWNED' : 'NOT OWNED') : `RANK ${st.rank} / ${max}`;
      } else card.rank.textContent = st.rank > 0 ? `REPEATABLE · USED ${st.rank}×` : 'REPEATABLE';
      card.lines.replaceChildren();
      for (const line of u.effectLines(card.id)) {
        const dd = el('dd', {}, [el('span', { className: 'before', text: line.before })]);
        if (line.after !== null) dd.append(el('span', { className: 'arrow', text: ' → ' }), el('span', { className: 'after', text: line.after }));
        card.lines.append(el('dt', { text: line.label }), dd);
      }
      const label = st.available
        ? `BUY · ${st.cost} M`
        : st.reason === 'unaffordable'
          ? `${st.cost} M · NEED ${Math.max(0, (st.cost ?? 0) - bal)} MORE`
          : (st.reasonText ?? 'UNAVAILABLE');
      if (card.buy.textContent !== label) card.buy.textContent = label;
      card.buy.setAttribute('aria-disabled', st.available ? 'false' : 'true');
      card.buy.setAttribute('aria-label', `${UPGRADES[card.id].name}: ${label}`);
      card.buy.classList.toggle('disabled', !st.available);
      card.root.classList.toggle('maxed', st.reason === 'maxed' || st.reason === 'owned');
      card.root.classList.toggle('unaffordable', st.reason === 'unaffordable');
    }
    // Owned weapons (equipped highlighted; numbers = selection keys).
    const w = g.weapons;
    this.loadout.replaceChildren(el('span', { className: 'upgrade-loadout-label', text: 'LOADOUT' }), ...WEAPON_ORDER.map((id) => {
      const owned = w.owns(id);
      const hud = WEAPON_HUD[id];
      return el('span', { className: `loadout-slot${owned ? ' owned' : ''}${w.equipped === id ? ' equipped' : ''}` }, [
        el('span', { className: 'slot-key', text: String(hud.slot) }),
        weaponIcon(id, hud.accent, 'weapon-icon small'),
        el('span', { className: 'slot-name', text: owned ? WEAPONS[id].name.toUpperCase() : 'LOCKED' }),
      ]);
    }));
  }

  /** Show purchase feedback (card flash, status line). */
  feedback(result: PurchaseResult): void {
    const card = this.cards.get(result.id);
    const name = UPGRADES[result.id].name.toUpperCase();
    let text: string;
    if (result.ok) {
      const u = UPGRADES[result.id];
      text = u.kind === 'unlock' ? `${name} UNLOCKED AND EQUIPPED · −${result.cost} M` : u.kind === 'repeatable' ? `${name} APPLIED · −${result.cost} M` : `${name} RANK ${result.rank} INSTALLED · −${result.cost} M`;
      if (card) this.pulse(card.root, 'bought');
    } else {
      const reason = result.reason === 'unaffordable' ? 'NOT ENOUGH MYCELITE' : result.reason === 'maxed' ? 'ALREADY AT MAX RANK' : result.reason === 'owned' ? 'ALREADY OWNED' : result.reason === 'full' ? 'HP AND SHIELD ALREADY FULL' : 'UNAVAILABLE';
      text = `${name}: ${reason}`;
      if (card) this.pulse(card.root, 'denied');
    }
    this.lastStatus = text;
    this.status.textContent = text;
    this.status.classList.toggle('denied', !result.ok);
    this.status.classList.toggle('ok', result.ok);
    if (this.statusTimer !== null) window.clearTimeout(this.statusTimer);
    this.statusTimer = window.setTimeout(() => {
      this.status.textContent = '';
      this.statusTimer = null;
    }, 4000);
  }

  /** Reset per-open state (status line). */
  opened(): void {
    this.status.textContent = '';
    this.lastStatus = '';
    this.lastBalance = -1;
  }

  private pulse(node: HTMLElement, cls: string): void {
    node.classList.remove(cls);
    // Restart the CSS animation.
    void node.offsetWidth;
    node.classList.add(cls);
  }
}
