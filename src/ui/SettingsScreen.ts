/**
 * Settings (spec §11.5), reachable from the title and the pause menu. Four tabs — AUDIO, CONTROLS,
 * DISPLAY, ACCESSIBILITY — of real, live settings: every control writes the validated
 * SettingsStore, which persists (`sporefall.settings.v1`) and GameApp applies at once (audio buses,
 * camera, input bindings, render quality, HUD classes).
 *
 * Key remapping (§4.1): movement, jump, sprint, dash, reload, interact, fire and mine. Click a key
 * (or Enter on it) and press a key or mouse button; Esc cancels. Esc / Tab / Enter / 1–3 and the
 * wheel are reserved. A key already used by another action SWAPS with it (nothing is left unbound)
 * and the status line says so. Hints everywhere read the live bindings.
 *
 * Fullscreen is optional and never persisted (browsers require a gesture); Esc or the same button
 * leaves it.
 */
import { REMAPPABLE_ACTIONS, assignBinding, codeLabel, type RemappableAction } from '../app/InputState';
import {
  QUALITY_LEVELS, SETTING_RANGES, SPRINT_MODES,
  type BooleanSettingKey, type NumericSettingKey, type QualityLevel, type Settings, type SettingsStore,
} from '../app/SettingsStore';
import type { ResourceScope } from '../app/ResourceScope';
import { button, el } from './dom';

export type SettingsTab = 'audio' | 'controls' | 'display' | 'access';
export const SETTINGS_TABS: readonly { id: SettingsTab; label: string }[] = [
  { id: 'audio', label: 'AUDIO' },
  { id: 'controls', label: 'CONTROLS' },
  { id: 'display', label: 'DISPLAY' },
  { id: 'access', label: 'ACCESSIBILITY' },
];

export const ACTION_NAMES: Readonly<Record<RemappableAction, string>> = {
  moveForward: 'Move forward', moveBack: 'Move back', moveLeft: 'Strafe left', moveRight: 'Strafe right',
  jump: 'Jump / launch (hold on pad)', sprint: 'Sprint', dash: 'Dash', reload: 'Reload',
  interact: 'Interact / jump to world', fire: 'Fire weapon', mine: 'Mine (hold)',
};

interface NumericDef { key: NumericSettingKey; label: string; tab: SettingsTab; format: (v: number) => string; help?: string }
interface ToggleDef { key: BooleanSettingKey; label: string; tab: SettingsTab; help: string }

const NUMERIC: readonly NumericDef[] = [
  { key: 'masterVolume', label: 'Master volume', tab: 'audio', format: (v) => `${Math.round(v)}` },
  { key: 'musicVolume', label: 'Music', tab: 'audio', format: (v) => `${Math.round(v)}` },
  { key: 'sfxVolume', label: 'Sound effects', tab: 'audio', format: (v) => `${Math.round(v)}` },
  { key: 'sensitivity', label: 'Mouse sensitivity', tab: 'controls', format: (v) => `${v.toFixed(2)}×` },
  { key: 'fov', label: 'Field of view', tab: 'display', format: (v) => `${Math.round(v)}°` },
  { key: 'renderScale', label: 'Render scale', tab: 'display', format: (v) => `${Math.round(v * 100)}%`, help: 'Lower = faster, softer image.' },
];

const TOGGLES: readonly ToggleDef[] = [
  { key: 'muted', label: 'Mute all audio', tab: 'audio', help: 'Silences everything; the game is fully playable muted (every cue has a visual).' },
  { key: 'invertY', label: 'Invert mouse Y', tab: 'controls', help: 'Moving the mouse down looks up.' },
  { key: 'damageNumbers', label: 'Damage numbers', tab: 'display', help: 'Floating damage / reward numbers.' },
  { key: 'cameraShake', label: 'Camera shake', tab: 'display', help: 'Shake from blasts, landings and hits.' },
  { key: 'headBob', label: 'Head bob', tab: 'display', help: 'Camera and weapon sway while walking.' },
  { key: 'reducedMotion', label: 'Reduced motion', tab: 'access', help: 'No shake, bob, strong vignette or rapid pulses; slower title and flight camera.' },
  { key: 'highContrast', label: 'High-contrast colours', tab: 'access', help: 'Solid HUD backings, brighter markers and warning-yellow ground telegraphs.' },
  { key: 'hints', label: 'Tutorial hints', tab: 'access', help: 'First-minute prompts, guidance and key reminders.' },
  { key: 'systemMessages', label: 'Subtitles / system messages', tab: 'access', help: 'Story and system lines. Objectives and warnings always show.' },
];

const QUALITY_HELP: Readonly<Record<QualityLevel, string>> = {
  low: 'Low — single shadow cascade, no bloom, fewer particles. Best for older laptops.',
  medium: 'Medium — balanced shadows and bloom. Recommended.',
  high: 'High — sharper shadows, ambient occlusion, more particles.',
  ultra: 'Ultra — native resolution and the richest lighting. Needs a strong GPU; never chosen automatically.',
};

export interface SettingsHost {
  readonly settings: SettingsStore;
  resetTutorial(): void;
  /** Effective render info for the readout (pixel ratio, bloom availability). */
  renderInfo(): { pixelRatio: number; post: boolean; postFailure: string | null; aa?: string };
  uiCue(kind: 'click' | 'back' | 'focus'): void;
}

export class SettingsScreen {
  readonly root: HTMLElement;
  private tab: SettingsTab = 'audio';
  private readonly tabButtons = new Map<SettingsTab, HTMLButtonElement>();
  private readonly panels = new Map<SettingsTab, HTMLElement>();
  private readonly numeric = new Map<NumericSettingKey, { input: HTMLInputElement; value: HTMLElement }>();
  private readonly toggles = new Map<BooleanSettingKey, HTMLInputElement>();
  private readonly bindButtons = new Map<RemappableAction, HTMLButtonElement>();
  private readonly quality: HTMLSelectElement;
  private readonly qualityHelp: HTMLElement;
  private readonly sprint: HTMLSelectElement;
  private readonly renderReadout: HTMLElement;
  private readonly fullscreenButton: HTMLButtonElement;
  private readonly fullscreenHelp: HTMLParagraphElement;
  readonly note: HTMLElement;
  /** Action waiting for a key (rebinding), or null. */
  listening: RemappableAction | null = null;
  /** The click that follows a mouse-button assignment must not start listening again. */
  private suppressClickUntil = 0;

  constructor(private readonly host: SettingsHost, scope: ResourceScope) {
    const tablist = el('div', { className: 'settings-tabs', attrs: { role: 'tablist', 'aria-label': 'Settings sections' } });
    for (const t of SETTINGS_TABS) {
      const b = el('button', { className: 'settings-tab', id: `settings-tab-${t.id}`, text: t.label, attrs: { type: 'button', role: 'tab', 'aria-controls': `settings-panel-${t.id}` }, dataset: { action: 'settings-tab', tab: t.id } });
      this.tabButtons.set(t.id, b);
      tablist.append(b);
      this.panels.set(t.id, el('div', { className: 'settings-panel', id: `settings-panel-${t.id}`, attrs: { role: 'tabpanel', 'aria-labelledby': `settings-tab-${t.id}` } }));
    }

    for (const d of NUMERIC) {
      const id = `set-${d.key}`;
      const r = SETTING_RANGES[d.key];
      const input = el('input', { id, attrs: { type: 'range', min: String(r.min), max: String(r.max), step: String(r.step) }, dataset: { setting: d.key } });
      const value = el('span', { className: 'setting-value', text: '' });
      this.numeric.set(d.key, { input, value });
      this.panels.get(d.tab)!.append(el('div', { className: 'setting setting-range' }, [
        el('label', { attrs: { for: id }, text: d.label }), input, value,
        d.help ? el('p', { className: 'setting-help', text: d.help }) : null,
      ]));
    }
    for (const d of TOGGLES) {
      const id = `set-${d.key}`;
      const input = el('input', { id, attrs: { type: 'checkbox', 'aria-describedby': `${id}-help` }, dataset: { setting: d.key } });
      this.toggles.set(d.key, input);
      this.panels.get(d.tab)!.append(el('div', { className: 'setting setting-toggle' }, [
        input,
        el('label', { attrs: { for: id }, text: d.label }),
        el('p', { className: 'setting-help', id: `${id}-help`, text: d.help }),
      ]));
    }

    // Controls: sprint mode + bindings.
    this.sprint = el('select', { id: 'set-sprintMode', dataset: { setting: 'sprintMode' } },
      SPRINT_MODES.map((m) => el('option', { attrs: { value: m }, text: m === 'hold' ? 'Hold' : 'Toggle' })));
    const controls = this.panels.get('controls')!;
    controls.append(el('div', { className: 'setting setting-select' }, [el('label', { attrs: { for: 'set-sprintMode' }, text: 'Sprint' }), this.sprint]));
    const rows = REMAPPABLE_ACTIONS.map((a) => {
      const b = el('button', { className: 'bind-key', attrs: { type: 'button', 'aria-label': `${ACTION_NAMES[a]}: change key` }, dataset: { action: 'rebind', bind: a } });
      this.bindButtons.set(a, b);
      return el('div', { className: 'bind-row' }, [el('span', { className: 'bind-name', text: ACTION_NAMES[a] }), b]);
    });
    controls.append(
      el('h3', { className: 'settings-sub', text: 'KEY BINDINGS' }),
      el('p', { className: 'setting-help', text: 'Select a key, then press the new key or mouse button (Esc cancels). Taking a key from another action swaps them.' }),
      el('div', { className: 'bind-grid' }, rows),
      el('div', { className: 'row row-left' }, [button('RESET KEYS', 'reset-bindings', { className: 'btn btn-small' })]),
      el('p', { className: 'setting-help', text: 'Fixed: Esc pause · Tab belt map · 1 / 2 / 3 and mouse wheel weapons · F3 diagnostics.' }),
    );

    // Display: quality + readout + fullscreen.
    this.quality = el('select', { id: 'set-quality', dataset: { setting: 'quality' } },
      QUALITY_LEVELS.map((q) => el('option', { attrs: { value: q }, text: q[0]!.toUpperCase() + q.slice(1) })));
    this.qualityHelp = el('p', { className: 'setting-help', id: 'set-quality-help', text: '' });
    this.renderReadout = el('p', { className: 'setting-help render-readout', text: '' });
    this.fullscreenButton = button('ENTER FULLSCREEN', 'toggle-fullscreen', { className: 'btn btn-small' });
    this.fullscreenHelp = el('p', { className: 'setting-help', id: 'set-fullscreen-help', text: '' });
    this.fullscreenButton.setAttribute('aria-describedby', 'set-fullscreen-help');
    const display = this.panels.get('display')!;
    display.prepend(
      el('div', { className: 'setting setting-select' }, [el('label', { attrs: { for: 'set-quality' }, text: 'Quality' }), this.quality, this.qualityHelp]),
      this.renderReadout,
    );
    display.append(el('div', { className: 'setting setting-select' }, [el('span', { className: 'setting-label', text: 'Fullscreen' }), this.fullscreenButton,
      this.fullscreenHelp]));

    this.panels.get('access')!.append(el('div', { className: 'row row-left' }, [button('RESET TUTORIAL', 'reset-tutorial', { className: 'btn btn-small' })]));

    this.note = el('p', { className: 'settings-note', attrs: { role: 'status', 'aria-live': 'polite' }, text: '' });
    this.root = el('section', { className: 'screen screen-center menu panel settings', attrs: { role: 'dialog', 'aria-labelledby': 'settings-title' } }, [
      el('div', { className: 'panel-head' }, [el('h2', { id: 'settings-title', text: 'SETTINGS' }), el('p', { className: 'panel-kicker', text: 'Changes apply immediately and are saved on this device.' })]),
      tablist,
      el('div', { className: 'settings-body' }, [...this.panels.values()]),
      this.note,
      el('div', { className: 'row settings-actions' }, [
        button('BACK', 'back', { className: 'btn btn-primary', autofocus: true }),
        button('RESET DEFAULTS', 'reset-settings'),
      ]),
    ]);

    scope.listen(this.root, 'click', (ev) => this.onClick(ev));
    scope.listen(this.root, 'input', (ev) => this.onInput(ev));
    scope.listen(this.root, 'change', (ev) => this.onInput(ev));
    scope.listen(tablist, 'keydown', (ev) => {
      if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
      ev.preventDefault();
      const i = SETTINGS_TABS.findIndex((t) => t.id === this.tab);
      const next = SETTINGS_TABS[(i + (ev.key === 'ArrowRight' ? 1 : -1) + SETTINGS_TABS.length) % SETTINGS_TABS.length]!;
      this.setTab(next.id);
      this.tabButtons.get(next.id)?.focus();
      host.uiCue('focus');
    });
    // Rebinding listens on the window in the CAPTURE phase so nothing else (pause/Esc handling,
    // the game's input) sees the key being assigned.
    scope.listen(window, 'keydown', (ev) => {
      if (!this.listening) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (ev.code === 'Escape') this.stopListening('Cancelled.');
      else this.assign(ev.code);
    }, { capture: true });
    scope.listen(window, 'mousedown', (ev) => {
      if (!this.listening) return;
      // Clicking another settings control cancels; mouse buttons on the waiting key are bound.
      const onKey = ev.target instanceof Element && ev.target.closest('.bind-key.listening');
      if (!onKey) {
        this.stopListening('Cancelled.');
        return;
      }
      ev.preventDefault();
      ev.stopImmediatePropagation();
      this.suppressClickUntil = performance.now() + 600;
      this.assign(`Mouse${ev.button}`);
    }, { capture: true });
    scope.listen(this.root, 'contextmenu', (ev) => {
      if (this.listening) ev.preventDefault();
    });
    scope.listen(document, 'fullscreenchange', () => this.syncFullscreen());
    this.setTab('audio');
  }

  get activeTab(): SettingsTab {
    return this.tab;
  }

  setTab(tab: SettingsTab): void {
    this.tab = tab;
    for (const [id, b] of this.tabButtons) {
      const on = id === tab;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      b.classList.toggle('active', on);
    }
    for (const [id, p] of this.panels) p.hidden = id !== tab;
  }

  /** Called when the screen opens. */
  opened(): void {
    this.note.textContent = '';
    this.stopListening(null);
    this.sync(this.host.settings.values);
  }

  closed(): void {
    this.stopListening(null);
  }

  private onClick(ev: MouseEvent): void {
    const target = ev.target instanceof Element ? ev.target.closest<HTMLElement>('[data-action]') : null;
    if (!target) return;
    switch (target.dataset.action) {
      case 'settings-tab': {
        const t = target.dataset.tab as SettingsTab | undefined;
        if (t) this.setTab(t);
        break;
      }
      case 'rebind': {
        const a = target.dataset.bind as RemappableAction | undefined;
        if (!a || performance.now() < this.suppressClickUntil) break;
        if (this.listening === a) this.stopListening('Cancelled.');
        else this.startListening(a);
        break;
      }
      case 'reset-bindings':
        this.host.settings.resetBindings();
        this.note.textContent = 'Key bindings reset to defaults.';
        break;
      case 'reset-settings':
        this.host.settings.resetDefaults();
        this.note.textContent = 'Settings reset to defaults.';
        break;
      case 'reset-tutorial':
        this.host.resetTutorial();
        this.note.textContent = 'Tutorial hints will show again on your next contract.';
        break;
      case 'toggle-fullscreen':
        void this.toggleFullscreen();
        break;
      default:
        break;
    }
  }

  private onInput(ev: Event): void {
    const t = ev.target;
    if (!(t instanceof HTMLInputElement || t instanceof HTMLSelectElement)) return;
    const key = t.dataset.setting as keyof Settings | undefined;
    if (!key) return;
    const s = this.host.settings;
    if (t instanceof HTMLSelectElement) s.update({ [key]: t.value } as Partial<Settings>);
    else if (t.type === 'checkbox') s.update({ [key]: t.checked } as Partial<Settings>);
    else if (t.type === 'range') s.update({ [key]: Number(t.value) } as Partial<Settings>);
  }

  private startListening(a: RemappableAction): void {
    this.stopListening(null);
    this.listening = a;
    const b = this.bindButtons.get(a)!;
    b.classList.add('listening');
    b.textContent = 'PRESS A KEY…';
    this.note.textContent = `${ACTION_NAMES[a]}: press a key or mouse button (Esc cancels).`;
  }

  private stopListening(message: string | null): void {
    const a = this.listening;
    this.listening = null;
    if (a) this.bindButtons.get(a)?.classList.remove('listening');
    if (message !== null) this.note.textContent = message;
    this.syncBindings(this.host.settings.values);
  }

  /** Assign the captured code to the waiting action (swap on conflict; reserved keys refused). */
  assign(code: string): void {
    const a = this.listening;
    if (!a) return;
    const s = this.host.settings;
    const r = assignBinding(s.values.bindings, a, code);
    if (r.rejected) {
      this.note.textContent = `${codeLabel(code)} is reserved (Esc, Tab, Enter, 1–3, wheel). Choose another key.`;
      return;
    }
    s.update({ bindings: r.map });
    this.host.uiCue('click');
    const msg = r.swapped
      ? `${ACTION_NAMES[a]} → ${codeLabel(code)}. ${ACTION_NAMES[r.swapped]} now uses ${codeLabel(r.map[r.swapped])} (swapped).`
      : `${ACTION_NAMES[a]} → ${codeLabel(code)}.`;
    const btn = this.bindButtons.get(a);
    this.stopListening(msg);
    btn?.focus();
  }

  private async toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      this.note.textContent = 'Fullscreen is not available here (embedded page or browser setting).';
    }
    this.syncFullscreen();
  }

  private syncFullscreen(): void {
    const on = !!document.fullscreenElement;
    this.fullscreenButton.textContent = on ? 'EXIT FULLSCREEN' : 'ENTER FULLSCREEN';
    this.fullscreenButton.setAttribute('aria-pressed', String(on));
    this.fullscreenButton.disabled = !document.fullscreenEnabled;
    // Embedded without fullscreen permission (an iframe lacking `allowfullscreen`): say where the
    // control is instead of showing a dead button.
    this.fullscreenHelp.textContent = document.fullscreenEnabled
      ? 'Optional. Esc (or this button) leaves fullscreen.'
      : 'Not available in this embedded page. Use the host page\'s fullscreen button (on itch.io: the button below the game).';
  }

  /** Reflect the stored settings in the controls (skips the control being dragged). */
  sync(s: Readonly<Settings>): void {
    const active = document.activeElement;
    for (const d of NUMERIC) {
      const e = this.numeric.get(d.key)!;
      if (e.input !== active) e.input.value = String(s[d.key]);
      e.value.textContent = d.format(s[d.key]);
    }
    for (const [key, input] of this.toggles) input.checked = s[key];
    if (this.quality !== active) this.quality.value = s.quality;
    this.qualityHelp.textContent = QUALITY_HELP[s.quality];
    if (this.sprint !== active) this.sprint.value = s.sprintMode;
    this.syncBindings(s);
    const info = this.host.renderInfo();
    this.renderReadout.textContent = `In effect: pixel ratio ${info.pixelRatio.toFixed(2)} · bloom ${info.postFailure ? 'unavailable on this device' : info.post ? 'on' : 'off'}${info.aa && info.aa !== 'none' ? ` · anti-aliasing ${info.aa.toUpperCase()}` : ''}`;
    this.syncFullscreen();
  }

  private syncBindings(s: Readonly<Settings>): void {
    for (const [a, b] of this.bindButtons) {
      if (this.listening === a) continue;
      const label = codeLabel(s.bindings[a]).toUpperCase();
      if (b.textContent !== label) b.textContent = label;
      b.dataset.code = s.bindings[a];
    }
  }
}
