/**
 * DOM/CSS interface layer (spec §11). Builds every screen once, then shows/hides them from the
 * GameApp phase/overlay state. Pointer events are disabled on the overlay root except on menus.
 * The UI never owns authoritative game state; it reads GameApp/stores and calls GameApp actions.
 *
 * M0 styling is intentionally clean and simple; chunk 13 polishes HUD/menus.
 */
import { DIFFICULTIES, DIFFICULTY_ORDER, type DifficultyId } from '../config/difficulty';
import { ACTIONS, DEFAULT_BINDINGS, codeLabel, type Action } from '../app/InputState';
import type { GameApp, GameView, LoadingProgress } from '../app/GameApp';
import type { ResourceScope } from '../app/ResourceScope';
import {
  QUALITY_LEVELS, SETTING_RANGES, SPRINT_MODES,
  type BooleanSettingKey, type NumericSettingKey, type Settings,
} from '../app/SettingsStore';
import { MAX_SEED_INPUT_LENGTH } from '../math/seededRandom';
import { button, el } from './dom';
import { CombatHud } from './CombatHud';
import { MapOverlay } from './MapOverlay';
import { TravelHud } from './TravelHud';
import { UpgradeOverlay } from './UpgradeOverlay';
import { ContractHud } from './ContractHud';
import { ResultsScreen } from './ResultsScreen';
import type { UpgradeId, UpgradeTab } from '../config/upgrades';
import type { WorldId } from '../config/world';

type ScreenId = 'loading' | 'error' | 'title' | 'newRun' | 'briefing' | 'hud' | 'pause' | 'settings' | 'howTo' | 'credits' | 'results' | 'escape' | 'map' | 'upgrades';

const ACTION_LABELS: Readonly<Record<Action, string>> = {
  moveForward: 'Move forward', moveBack: 'Move back', moveLeft: 'Strafe left', moveRight: 'Strafe right',
  jump: 'Jump / hold on launch pad to transfer', sprint: 'Sprint', dash: 'Dash', reload: 'Reload',
  interact: 'Interact / launch', fire: 'Fire weapon', mine: 'Mine (hold)',
  weapon1: 'Weapon 1', weapon2: 'Weapon 2', weapon3: 'Weapon 3', weaponNext: 'Next weapon', weaponPrev: 'Previous weapon',
  map: 'Belt map',
};

const NUMERIC_SETTINGS: readonly { key: NumericSettingKey; label: string; format: (v: number) => string }[] = [
  { key: 'masterVolume', label: 'Master volume', format: (v) => `${Math.round(v)}` },
  { key: 'musicVolume', label: 'Music volume', format: (v) => `${Math.round(v)}` },
  { key: 'sfxVolume', label: 'SFX volume', format: (v) => `${Math.round(v)}` },
  { key: 'sensitivity', label: 'Mouse sensitivity', format: (v) => `${v.toFixed(2)}×` },
  { key: 'fov', label: 'Field of view', format: (v) => `${Math.round(v)}°` },
  { key: 'renderScale', label: 'Render scale', format: (v) => `${Math.round(v * 100)}%` },
];

const BOOLEAN_SETTINGS: readonly { key: BooleanSettingKey; label: string }[] = [
  { key: 'invertY', label: 'Invert Y' },
  { key: 'reducedMotion', label: 'Reduced motion' },
  { key: 'cameraShake', label: 'Camera shake' },
  { key: 'headBob', label: 'Head bob' },
  { key: 'damageNumbers', label: 'Damage numbers' },
  { key: 'hints', label: 'Hints' },
  { key: 'systemMessages', label: 'System messages' },
  { key: 'highContrast', label: 'High-contrast colours' },
];

const BRIEFING_LINES = [
  'VANTA EXTRACTION // CONTRACT 07',
  'Locate three high-purity Mycelite cores.',
  'Recover your samples. Reach the extraction beacon.',
  'Local biological activity: negligible.',
];

export class UIManager implements GameView {
  readonly root: HTMLElement;
  private readonly screens = new Map<ScreenId, HTMLElement>();
  private visible = new Set<ScreenId>();
  private pendingConfirm: 'restart' | 'menu' | null = null;
  private hudAccumulator = 0;
  private lastNavKeyAt = -1e9;
  /** Honest belt-generation stage on the briefing screen ("Generating Glass Reef (3/7)"). */
  private briefingStatus!: HTMLElement;
  private chartingNotice!: HTMLElement;

  // Elements updated dynamically.
  private loadingLabel!: HTMLElement;
  private loadingBar!: HTMLElement;
  private loadingCount!: HTMLElement;
  private errorText!: HTMLElement;
  private bestLine!: HTMLElement;
  private storageWarning!: HTMLElement;
  private seedInput!: HTMLInputElement;
  private difficultyInputs = new Map<DifficultyId, HTMLInputElement>();
  private pauseHeading!: HTMLElement;
  private pauseNote!: HTMLElement;
  private resumeButton!: HTMLButtonElement;
  private confirmBox!: HTMLElement;
  private confirmText!: HTMLElement;
  private hudTimer!: HTMLElement;
  private hudSeed!: HTMLElement;
  private hudWorld!: HTMLElement;
  private hudVitals!: HTMLElement;
  private hudShield!: { value: HTMLElement; fill: HTMLElement };
  private hudHealth!: { value: HTMLElement; fill: HTMLElement };
  private hudDash!: HTMLElement;
  private readonly combat = new CombatHud();
  readonly travelHud = new TravelHud();
  /** Hostility HUD (alarm meter, global response) — exposed for the test probe. */
  get hostility(): CombatHud['hostility'] {
    return this.combat.hostility;
  }
  readonly map = new MapOverlay();
  readonly upgrades = new UpgradeOverlay();
  readonly contractHud = new ContractHud();
  readonly results = new ResultsScreen();
  private shownResults: object | null = null;
  private mapAcc = 0;
  private settingsNote!: HTMLElement;
  private numericInputs = new Map<NumericSettingKey, { input: HTMLInputElement; value: HTMLElement }>();
  private booleanInputs = new Map<BooleanSettingKey, HTMLInputElement>();
  private qualitySelect!: HTMLSelectElement;
  private sprintSelect!: HTMLSelectElement;

  constructor(private readonly game: GameApp, mount: HTMLElement, scope: ResourceScope) {
    this.root = el('div', { id: 'ui-root', attrs: { 'aria-live': 'polite' } });
    mount.append(this.root);
    scope.add(() => this.root.remove());

    this.buildLoading();
    this.buildError();
    this.buildTitle();
    this.buildNewRun();
    this.buildBriefing();
    this.buildHud();
    this.buildPause();
    this.buildSettings();
    this.buildHowTo();
    this.buildCredits();
    this.addScreen('results', this.results.root);
    this.addScreen('escape', this.contractHud.escape);
    this.addScreen('map', this.map.root);
    this.addScreen('upgrades', this.upgrades.root);

    scope.listen(this.root, 'click', (ev) => this.onClick(ev));
    scope.listen(this.root, 'input', (ev) => this.onInput(ev));
    // UI focus/click cue inside the upgrade menu (spec §13 rewards/UI).
    scope.listen(this.upgrades.root, 'focusin', () => this.game.audio.play('uiFocus', { volume: 0.5, ui: true }));
    // Keyboard focus moves between menu buttons get a soft focus tick (not programmatic autofocus).
    scope.listen(window, 'keydown', (ev) => {
      if (ev.key === 'Tab' || ev.key.startsWith('Arrow')) this.lastNavKeyAt = performance.now();
    }, { capture: true });
    scope.listen(this.root, 'focusin', (ev) => {
      if (performance.now() - this.lastNavKeyAt > 400) return;
      if (ev.target instanceof HTMLElement && ev.target.matches('button, input, select') && !this.upgrades.root.contains(ev.target)) this.game.audio.play('uiFocus', { volume: 0.45, ui: true });
    });
    scope.listen(this.root, 'change', (ev) => this.onInput(ev));
    scope.listen(window, 'keydown', (ev) => {
      if (this.game.overlay === 'upgrades') {
        this.onUpgradeKey(ev);
        return;
      }
      if (this.game.overlay !== 'map') return;
      if (ev.code === 'ArrowDown' || ev.code === 'ArrowRight') { ev.preventDefault(); this.map.moveFocus(1); }
      else if (ev.code === 'ArrowUp' || ev.code === 'ArrowLeft') { ev.preventDefault(); this.map.moveFocus(-1); }
    });
    this.sync();
  }

  // ---------------------------------------------------------------- build

  private addScreen(id: ScreenId, node: HTMLElement): HTMLElement {
    node.dataset.screen = id;
    node.hidden = true;
    this.screens.set(id, node);
    this.root.append(node);
    return node;
  }

  private buildLoading(): void {
    this.loadingLabel = el('div', { className: 'loading-label', text: 'Starting…' });
    this.loadingCount = el('div', { className: 'loading-count', text: '' });
    this.loadingBar = el('div', { className: 'loading-bar-fill' });
    this.addScreen('loading', el('section', { className: 'screen screen-center loading' }, [
      el('div', { className: 'wordmark', text: 'SPOREFALL' }),
      el('div', { className: 'loading-bar', attrs: { role: 'progressbar', 'aria-label': 'Loading' } }, [this.loadingBar]),
      this.loadingLabel,
      this.loadingCount,
    ]));
  }

  private buildError(): void {
    this.errorText = el('p', { className: 'error-text', text: '' });
    this.addScreen('error', el('section', { className: 'screen screen-center menu panel error', attrs: { role: 'alertdialog', 'aria-labelledby': 'error-title' } }, [
      el('h2', { id: 'error-title', text: 'SOMETHING WENT WRONG' }),
      this.errorText,
      el('p', { className: 'muted', text: 'Retry usually fixes temporary problems. If it keeps failing, reload the page or update your browser and graphics drivers.' }),
      button('RETRY', 'retry', { className: 'btn btn-primary', autofocus: true }),
    ]));
  }

  private buildTitle(): void {
    this.bestLine = el('p', { className: 'best-line', text: '' });
    this.storageWarning = el('p', { className: 'storage-warning', text: 'Local storage is unavailable: settings and scores will not be saved this session.' });
    this.addScreen('title', el('section', { className: 'screen title-screen menu' }, [
      el('div', { className: 'title-panel' }, [
        el('h1', { className: 'wordmark', text: 'SPOREFALL' }),
        el('p', { className: 'subtitle', text: 'THE BELT IS ALIVE' }),
        el('nav', { className: 'menu-buttons', attrs: { 'aria-label': 'Main menu' } }, [
          button('START CONTRACT', 'start-contract', { className: 'btn btn-primary btn-large', autofocus: true }),
          button('SETTINGS', 'open-settings'),
          button('HOW TO PLAY', 'open-howto'),
          button('CREDITS', 'open-credits'),
        ]),
        this.bestLine,
        this.storageWarning,
        el('p', { className: 'version', text: `VANTA EXTRACTION // build ${__SPOREFALL_VERSION__}` }),
      ]),
    ]));
  }

  private buildNewRun(): void {
    const options = DIFFICULTY_ORDER.map((id) => {
      const d = DIFFICULTIES[id];
      const input = el('input', { attrs: { type: 'radio', name: 'difficulty', value: id } });
      this.difficultyInputs.set(id, input);
      return el('label', { className: 'difficulty-option' }, [
        input,
        el('span', { className: 'difficulty-name', text: `${d.name.toUpperCase()} (${d.label})` }),
        el('span', { className: 'difficulty-desc', text: d.description }),
      ]);
    });
    this.seedInput = el('input', {
      id: 'seed-input',
      attrs: { type: 'text', maxlength: String(MAX_SEED_INPUT_LENGTH), placeholder: 'Random', autocomplete: 'off', spellcheck: 'false' },
    });
    this.addScreen('newRun', el('section', { className: 'screen screen-center menu panel', attrs: { role: 'dialog', 'aria-labelledby': 'newrun-title' } }, [
      el('h2', { id: 'newrun-title', text: 'NEW CONTRACT' }),
      el('fieldset', { className: 'difficulty' }, [el('legend', { text: 'Difficulty (fixed for the whole run)' }), ...options]),
      el('label', { className: 'seed-label', attrs: { for: 'seed-input' }, text: 'Belt seed (optional — a number or short text; blank for random)' }),
      this.seedInput,
      el('div', { className: 'row' }, [
        button('START', 'begin-run', { className: 'btn btn-primary', autofocus: true }),
        button('BACK', 'back'),
      ]),
    ]));
  }

  private buildBriefing(): void {
    const lines = BRIEFING_LINES.map((t, i) => el('p', { className: `briefing-line line-${i}`, text: t }));
    this.addScreen('briefing', el('section', { className: 'screen briefing menu', dataset: { action: 'skip-briefing' } }, [
      el('div', { className: 'briefing-text' }, lines),
      button('SKIP ▸', 'skip-briefing', { className: 'btn btn-ghost briefing-skip', autofocus: true }),
      el('p', { className: 'briefing-hint', text: 'Click, Space or Enter to deploy' }),
      (this.briefingStatus = el('p', { className: 'briefing-status', attrs: { 'aria-live': 'off' }, text: '' })),
    ]));
    // Deployed before the belt finished charting (briefing skipped early): simulation is held
    // for the remaining fraction of a second; say so instead of looking frozen.
    this.chartingNotice = el('div', { className: 'belt-charting', attrs: { role: 'status' }, text: '' });
    this.chartingNotice.hidden = true;
    this.root.append(this.chartingNotice);
  }

  private buildHud(): void {
    this.hudTimer = el('span', { className: 'hud-timer', text: '00:00' });
    this.hudSeed = el('div', { className: 'hud-seed hud-seed-line', text: '' });
    this.hudWorld = el('div', { className: 'hud-world', text: 'SPOREFALL' });
    const meter = (kind: 'shield' | 'health', label: string): { value: HTMLElement; fill: HTMLElement } => {
      const value = el('span', { className: 'hud-meter-value', text: '' });
      const fill = el('div', { className: 'hud-meter-fill' });
      this.hudVitals.append(el('div', { className: `hud-meter hud-${kind}` }, [
        el('span', { className: 'hud-meter-label', text: label }),
        value,
        el('div', { className: 'hud-meter-bar', attrs: { 'aria-hidden': 'true' } }, [fill]),
      ]));
      return { value, fill };
    };
    this.hudVitals = el('div', { className: 'hud-vitals' });
    this.hudShield = meter('shield', 'SHIELD');
    this.hudHealth = meter('health', 'HEALTH');
    this.hudDash = el('div', { className: 'hud-dash', text: 'DASH ◉ READY' });
    this.addScreen('hud', el('section', { className: 'screen hud' }, [
      this.combat.overlay,
      this.travelHud.markers.root,
      this.travelHud.notices,
      el('div', { className: 'hud-top-left' }, [
        this.hudWorld,
        el('div', { className: 'hud-clock' }, [el('span', { className: 'muted', text: 'ACTIVE ' }), this.hudTimer]),
        this.combat.hostility.alarmBlock,
      ]),
      el('div', { className: 'hud-top-right' }, [this.contractHud.objective, this.combat.hostility.tierBlock, this.hudSeed]),
      this.combat.hostility.banner,
      this.contractHud.status,
      this.contractHud.story,
      this.contractHud.powerFail,
      this.combat.centre,
      this.travelHud.prompt,
      el('div', { className: 'hud-bottom-left' }, [this.hudVitals, this.hudDash]),
      el('div', { className: 'hud-bottom-right hud-bottom-right-combat' }, [this.combat.bottomRight]),
    ]));
  }

  private buildPause(): void {
    this.pauseHeading = el('h2', { id: 'pause-title', text: 'PAUSED' });
    this.pauseNote = el('p', { className: 'pause-note', text: '' });
    this.resumeButton = button('RESUME', 'resume', { className: 'btn btn-primary btn-large', autofocus: true });
    this.confirmText = el('p', { text: '' });
    this.confirmBox = el('div', { className: 'confirm', attrs: { role: 'alertdialog' } }, [
      this.confirmText,
      el('div', { className: 'row' }, [button('CONFIRM', 'confirm-yes', { className: 'btn btn-danger' }), button('CANCEL', 'confirm-no')]),
    ]);
    this.confirmBox.hidden = true;
    const b = (a: Action) => DEFAULT_BINDINGS[a].map(codeLabel).join('/');
    this.addScreen('pause', el('section', { className: 'screen screen-center menu panel pause', attrs: { role: 'dialog', 'aria-labelledby': 'pause-title' } }, [
      this.pauseHeading,
      this.pauseNote,
      this.resumeButton,
      el('nav', { className: 'menu-buttons', attrs: { 'aria-label': 'Pause menu' } }, [
        button('SETTINGS', 'open-settings'),
        button('HOW TO PLAY', 'open-howto'),
        button('RESTART CONTRACT', 'restart'),
        button('MAIN MENU', 'main-menu'),
      ]),
      this.confirmBox,
      el('div', { className: 'pause-guide' }, [
        el('p', { text: 'OBJECTIVE: Recover 3 Mycelite cores, then reach the extraction beacon.' }),
        el('p', { className: 'muted', text: `Move WASD · Look mouse · Fire LMB · Mine RMB · Jump ${b('jump')} · Sprint ${b('sprint')} · Dash ${b('dash')} · Interact / launch ${b('interact')} · Map ${b('map')} · Esc pause` }),
      ]),
    ]));
  }

  private buildSettings(): void {
    const sliders = NUMERIC_SETTINGS.map(({ key, label }) => {
      const r = SETTING_RANGES[key];
      const id = `set-${key}`;
      const input = el('input', { id, attrs: { type: 'range', min: String(r.min), max: String(r.max), step: String(r.step) }, dataset: { setting: key } });
      const value = el('span', { className: 'setting-value', text: '' });
      this.numericInputs.set(key, { input, value });
      return el('div', { className: 'setting' }, [el('label', { attrs: { for: id }, text: label }), input, value]);
    });
    const toggles = BOOLEAN_SETTINGS.map(({ key, label }) => {
      const id = `set-${key}`;
      const input = el('input', { id, attrs: { type: 'checkbox' }, dataset: { setting: key } });
      this.booleanInputs.set(key, input);
      return el('div', { className: 'setting setting-toggle' }, [input, el('label', { attrs: { for: id }, text: label })]);
    });
    this.qualitySelect = el('select', { id: 'set-quality', dataset: { setting: 'quality' } },
      QUALITY_LEVELS.map((q) => el('option', { attrs: { value: q }, text: q[0]?.toUpperCase() + q.slice(1) })));
    this.sprintSelect = el('select', { id: 'set-sprintMode', dataset: { setting: 'sprintMode' } },
      SPRINT_MODES.map((m) => el('option', { attrs: { value: m }, text: m === 'hold' ? 'Hold' : 'Toggle' })));
    this.settingsNote = el('p', { className: 'muted settings-note', text: '' });
    this.addScreen('settings', el('section', { className: 'screen screen-center menu panel settings', attrs: { role: 'dialog', 'aria-labelledby': 'settings-title' } }, [
      el('h2', { id: 'settings-title', text: 'SETTINGS' }),
      el('div', { className: 'settings-grid' }, [
        el('div', { className: 'settings-col' }, [
          el('h3', { text: 'Audio & controls' }),
          ...sliders.slice(0, 4),
          el('div', { className: 'setting' }, [el('label', { attrs: { for: 'set-sprintMode' }, text: 'Sprint' }), this.sprintSelect]),
        ]),
        el('div', { className: 'settings-col' }, [
          el('h3', { text: 'Display' }),
          ...sliders.slice(4),
          el('div', { className: 'setting' }, [el('label', { attrs: { for: 'set-quality' }, text: 'Quality' }), this.qualitySelect]),
          el('h3', { text: 'Comfort & accessibility' }),
          ...toggles,
        ]),
      ]),
      this.settingsNote,
      el('div', { className: 'row' }, [
        button('BACK', 'back', { className: 'btn btn-primary', autofocus: true }),
        button('RESET DEFAULTS', 'reset-settings'),
        button('RESET TUTORIAL HINTS', 'reset-tutorial'),
      ]),
    ]));
  }

  private buildHowTo(): void {
    const bindings = DEFAULT_BINDINGS;
    const rows = ACTIONS.map((a) => el('tr', {}, [
      el('th', { attrs: { scope: 'row' }, text: ACTION_LABELS[a] }),
      el('td', { text: bindings[a].map(codeLabel).join(' / ') }),
    ]));
    rows.push(el('tr', {}, [el('th', { attrs: { scope: 'row' }, text: 'Pause / release mouse' }), el('td', { text: 'Esc' })]));
    rows.push(el('tr', {}, [el('th', { attrs: { scope: 'row' }, text: 'Diagnostics overlay' }), el('td', { text: 'F3' })]));
    this.addScreen('howTo', el('section', { className: 'screen screen-center menu panel howto', attrs: { role: 'dialog', 'aria-labelledby': 'howto-title' } }, [
      el('h2', { id: 'howto-title', text: 'HOW TO PLAY' }),
      el('p', { text: 'Mine glowing Mycelite crystals for currency, fight the wildlife that responds, buy upgrades at VANTA terminals and launch between tiny planets from springcap pads. Harvest three fungal hearts, then reach the extraction beacon on Last Light and survive until the shuttle opens.' }),
      el('p', { className: 'muted', text: 'Click the game to capture the mouse. Esc releases it and pauses; click Resume to continue.' }),
      el('table', { className: 'controls' }, [el('tbody', {}, rows)]),
      button('BACK', 'back', { className: 'btn btn-primary', autofocus: true }),
    ]));
  }

  private buildCredits(): void {
    this.addScreen('credits', el('section', { className: 'screen screen-center menu panel credits', attrs: { role: 'dialog', 'aria-labelledby': 'credits-title' } }, [
      el('h2', { id: 'credits-title', text: 'CREDITS' }),
      el('p', { text: 'SPOREFALL — an original game. VANTA Extraction is a fictional company.' }),
      el('p', { text: 'All models, materials, sound and music are original and generated procedurally in code. No third-party art or audio assets are used.' }),
      el('h3', { text: 'Software' }),
      el('ul', {}, [
        el('li', { text: 'PlayCanvas Engine 2.24.4 — MIT License, © 2011–2026 PlayCanvas Ltd.' }),
        el('li', { text: 'Built with Vite and TypeScript (build tools, not shipped at runtime).' }),
      ]),
      el('p', { className: 'muted', text: 'Full licence texts: THIRD_PARTY_NOTICES.txt in the game folder.' }),
      button('BACK', 'back', { className: 'btn btn-primary', autofocus: true }),
    ]));
  }

  // ---------------------------------------------------------------- events

  private onClick(ev: MouseEvent): void {
    const target = ev.target instanceof Element ? ev.target.closest<HTMLElement>('[data-action]') : null;
    if (!target) return;
    const action = target.dataset.action;
    const g = this.game;
    // UI click cue (spec §13 Rewards/UI "focus/click"); purchases and tabs have their own.
    if (action && !action.startsWith('upg-')) g.audio.play(action === 'back' || action === 'confirm-no' || action === 'map-clear' ? 'uiBack' : 'uiClick', { ui: true });
    switch (action) {
      case 'start-contract': g.openOverlay('newRun'); break;
      case 'open-settings': this.settingsNote.textContent = ''; g.openOverlay('settings'); break;
      case 'open-howto': g.openOverlay('howTo'); break;
      case 'open-credits': g.openOverlay('credits'); break;
      case 'back': g.closeOverlay(); break;
      case 'begin-run': {
        const difficulty = DIFFICULTY_ORDER.find((d) => this.difficultyInputs.get(d)?.checked) ?? g.settings.values.lastDifficulty;
        g.startRun(difficulty, this.seedInput.value);
        break;
      }
      case 'skip-briefing': ev.stopPropagation(); g.skipBriefing(true); break;
      case 'resume': g.resume(); break;
      case 'restart': this.askConfirm('restart'); break;
      case 'main-menu': this.askConfirm('menu'); break;
      case 'confirm-yes': {
        const what = this.pendingConfirm;
        this.hideConfirm();
        if (what === 'restart') {
          g.input?.requestCapture();
          g.restartRun();
        } else if (what === 'menu') {
          g.quitToTitle();
        }
        break;
      }
      case 'confirm-no': this.hideConfirm(); this.resumeButton.focus(); break;
      case 'retry': g.retryAfterError(); break;
      case 'retry-run': g.input?.requestCapture(); g.restartRun(); break;
      case 'defeat-menu': g.quitToTitle(); break;
      case 'new-belt': g.newBelt(); break;
      case 'copy-seed': void this.results.copySeed(); break;
      case 'skip-escape': g.skipEscape(); break;
      case 'map-select': {
        const id = target.dataset.world as WorldId | undefined;
        if (id && g.session) {
          const t = g.session.travel;
          t.setWaypoint(t.waypoint === id ? null : id);
          this.map.sync(g.session);
        }
        break;
      }
      case 'map-clear': g.session?.travel.setWaypoint(null); if (g.session) this.map.sync(g.session); break;
      case 'map-resume': g.closeMap(true); break;
      case 'upg-tab': {
        const tab = target.dataset.tab as UpgradeTab | undefined;
        if (tab) {
          this.upgrades.setTab(tab);
          if (g.session) this.upgrades.sync(g.session);
          g.audio.play('uiFocus', { volume: 0.7, ui: true });
        }
        break;
      }
      case 'upg-buy': this.buyUpgrade(target.dataset.upgrade as UpgradeId | undefined); break;
      case 'upg-resume': g.closeUpgrades(true); break;
      case 'reset-settings': g.settings.resetDefaults(); this.settingsNote.textContent = 'Settings reset to defaults.'; break;
      case 'reset-tutorial': g.tutorial.reset(); this.settingsNote.textContent = 'Tutorial hints will show again on your next contract.'; break;
      default: break;
    }
  }

  /** Atomic purchase through the run's UpgradeService (rapid clicks are each validated). */
  private buyUpgrade(id: UpgradeId | undefined): void {
    const g = this.game;
    const session = g.session;
    if (!id || !session || g.overlay !== 'upgrades') return;
    const result = session.gameplay.upgrades.purchase(id);
    g.audio.play(result.ok ? 'upgradeBuy' : 'upgradeDenied', { ui: true });
    this.upgrades.feedback(result);
    this.upgrades.sync(session);
  }

  private onUpgradeKey(ev: KeyboardEvent): void {
    const u = this.upgrades;
    const g = this.game;
    switch (ev.code) {
      case 'ArrowLeft': ev.preventDefault(); u.moveTab(-1); if (g.session) u.sync(g.session); break;
      case 'ArrowRight': ev.preventDefault(); u.moveTab(1); if (g.session) u.sync(g.session); break;
      case 'ArrowDown': ev.preventDefault(); u.moveFocus(1); break;
      case 'ArrowUp': ev.preventDefault(); u.moveFocus(-1); break;
      case 'Digit1': case 'Digit2': case 'Digit3': {
        const tab = (['weapons', 'suit', 'extraction'] as const)[Number(ev.code.slice(5)) - 1]!;
        u.setTab(tab);
        if (g.session) u.sync(g.session);
        u.focusFirst();
        break;
      }
      case 'KeyE':
        // E (the interact key that opened it) also closes the terminal and recaptures the mouse.
        if (!ev.repeat) g.closeUpgrades(true);
        break;
      default: break;
    }
  }

  private onInput(ev: Event): void {
    const t = ev.target;
    if (!(t instanceof HTMLInputElement || t instanceof HTMLSelectElement)) return;
    const key = t.dataset.setting as keyof Settings | undefined;
    if (!key) return;
    const s = this.game.settings;
    if (t instanceof HTMLSelectElement) {
      s.update({ [key]: t.value } as Partial<Settings>);
    } else if (t.type === 'checkbox') {
      s.update({ [key]: t.checked } as Partial<Settings>);
    } else if (t.type === 'range') {
      s.update({ [key]: Number(t.value) } as Partial<Settings>);
    }
  }

  private askConfirm(what: 'restart' | 'menu'): void {
    this.pendingConfirm = what;
    this.confirmText.textContent = what === 'restart'
      ? 'Restart this contract? Current run progress will be lost.'
      : 'Abandon this contract and return to the main menu?';
    this.confirmBox.hidden = false;
    this.confirmBox.querySelector<HTMLButtonElement>('[data-action="confirm-no"]')?.focus();
  }

  private hideConfirm(): void {
    this.pendingConfirm = null;
    this.confirmBox.hidden = true;
  }

  // ---------------------------------------------------------------- GameView

  setLoading(p: LoadingProgress): void {
    const pct = p.total > 0 ? Math.round((p.index / p.total) * 100) : 0;
    this.loadingBar.style.width = `${pct}%`;
    this.loadingBar.parentElement?.setAttribute('aria-valuenow', String(pct));
    this.loadingLabel.textContent = p.label;
    this.loadingCount.textContent = p.index < p.total ? `Stage ${p.index + 1} of ${p.total}` : 'Complete';
  }

  setError(message: string): void {
    this.errorText.textContent = message;
  }

  sync(): void {
    const g = this.game;
    const phase = g.phase;
    const overlay = g.overlay;
    const next = new Set<ScreenId>();
    if (phase === 'boot' || phase === 'loading') next.add('loading');
    if (phase === 'error') next.add('error');
    if (phase === 'title' && overlay === 'none') next.add('title');
    if (phase === 'briefing') next.add('briefing');
    if (g.phases.isActivePhase && phase !== 'escape') next.add('hud');
    if (overlay === 'pause') next.add('pause');
    if (overlay === 'newRun') next.add('newRun');
    if (overlay === 'settings') next.add('settings');
    if (overlay === 'howTo') next.add('howTo');
    if (overlay === 'credits') next.add('credits');
    if (overlay === 'map') next.add('map');
    if (overlay === 'upgrades') next.add('upgrades');
    if ((phase === 'defeat' || phase === 'victory') && overlay === 'none') next.add('results');
    if (phase === 'escape' && overlay === 'none') next.add('escape');

    const newlyShown: ScreenId[] = [];
    for (const [id, node] of this.screens) {
      const show = next.has(id);
      if (show && node.hidden) newlyShown.push(id);
      node.hidden = !show;
    }
    this.visible = next;
    if (overlay !== 'pause') this.hideConfirm();

    const s = g.settings.values;
    document.documentElement.classList.toggle('high-contrast', s.highContrast);
    document.documentElement.classList.toggle('reduced-motion', s.reducedMotion);
    document.documentElement.dataset.phase = phase;
    document.documentElement.dataset.overlay = overlay;
    this.syncTitle();
    this.syncPause();
    // Render the results once per finished run (sync may run before the results exist, e.g. from
    // the capture release that accompanies the phase change).
    if (next.has('results') && g.results && this.shownResults !== g.results) {
      this.shownResults = g.results;
      this.results.show(g.results, g.scoreOutcome, g.scores.best(g.results.difficulty), g.scores.history(), g.scores.persistent);
      this.results.root.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true });
    }
    this.syncSettings(s);
    if (newlyShown.includes('newRun')) {
      const d = s.lastDifficulty;
      for (const [id, input] of this.difficultyInputs) input.checked = id === d;
    }
    // Move keyboard focus into the top-most newly shown menu.
    if (newlyShown.includes('map') && g.session) this.map.sync(g.session);
    if (newlyShown.includes('upgrades') && g.session) {
      this.upgrades.opened();
      this.upgrades.sync(g.session);
      this.upgrades.focusFirst();
    }
    const focusOrder: ScreenId[] = ['error', 'settings', 'howTo', 'credits', 'newRun', 'map', 'pause', 'results', 'briefing', 'title'];
    const target = focusOrder.find((id) => newlyShown.includes(id));
    if (target) {
      const node = this.screens.get(target);
      node?.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true });
    }
  }

  private syncTitle(): void {
    const g = this.game;
    const d = g.settings.values.lastDifficulty;
    const best = g.scores.best(d);
    this.bestLine.textContent = best ? `PERSONAL BEST · ${DIFFICULTIES[d].name.toUpperCase()} · ${best.score}${best.victory ? ' · EXTRACTED' : ''}` : '';
    this.bestLine.hidden = !best;
    this.storageWarning.hidden = g.storage.available;
  }

  private syncPause(): void {
    const g = this.game;
    const deploy = g.pauseReason === 'deploy';
    this.pauseHeading.textContent = deploy ? 'READY TO DEPLOY' : 'PAUSED';
    if (g.lockDenied) {
      this.pauseNote.textContent = 'The browser did not grant mouse capture. Click to resume (wait a moment after pressing Esc).';
      this.resumeButton.textContent = 'CLICK TO RESUME';
    } else {
      this.pauseNote.textContent = deploy ? 'Click to capture the mouse and begin.' : 'Simulation frozen. Click Resume to recapture the mouse.';
      this.resumeButton.textContent = deploy ? 'CLICK TO DEPLOY' : 'RESUME';
    }
  }

  private syncSettings(s: Readonly<Settings>): void {
    const active = document.activeElement;
    for (const { key, format } of NUMERIC_SETTINGS) {
      const entry = this.numericInputs.get(key);
      if (!entry) continue;
      if (entry.input !== active) entry.input.value = String(s[key]);
      entry.value.textContent = format(s[key]);
    }
    for (const [key, input] of this.booleanInputs) input.checked = s[key];
    if (this.qualitySelect !== active) this.qualitySelect.value = s.quality;
    if (this.sprintSelect !== active) this.sprintSelect.value = s.sprintMode;
  }

  frame(realDt: number): void {
    if (this.visible.has('escape')) this.contractHud.frameEscape(this.game.escapeTime);
    if (this.visible.has('briefing')) {
      const p = this.game.session?.generationProgress;
      const text = !p ? '' : p.done ? 'BELT SURVEY COMPLETE — 7 WORLDS CHARTED' : `CHARTING BELT · ${p.label.toUpperCase()}`;
      if (this.briefingStatus.textContent !== text) this.briefingStatus.textContent = text;
    }
    const charting = this.visible.has('hud') && !!this.game.session && !this.game.session.beltReady;
    if (charting) {
      const text = `CHARTING BELT · ${this.game.session!.generationProgress.label.toUpperCase()}`;
      if (this.chartingNotice.textContent !== text) this.chartingNotice.textContent = text;
    }
    if (this.chartingNotice.hidden === charting) this.chartingNotice.hidden = !charting;
    if (this.visible.has('map') && this.game.session) {
      this.mapAcc += realDt;
      if (this.mapAcc > 0.5) {
        this.mapAcc = 0;
        this.map.sync(this.game.session);
      }
    }
    if (!this.visible.has('hud')) return;
    const live = this.game.session;
    if (live) {
      // Paused: freeze HUD animation (simulation time is frozen too).
      const sdt = this.game.simulating ? realDt : 0;
      this.travelHud.enabledHints = this.game.settings.values.hints;
      this.travelHud.frame(sdt, live, this.game.input?.state.getBindings() ?? DEFAULT_BINDINGS);
      this.combat.suppressHint = this.travelHud.active;
      this.combat.enabledHints = this.game.settings.values.hints;
      this.combat.reducedMotion = this.game.settings.values.reducedMotion;
      this.combat.frame(sdt, live, this.game.input?.state.getBindings() ?? DEFAULT_BINDINGS, live.world.camera.fov || this.game.settings.values.fov, this.game.settings.values.damageNumbers);
      this.contractHud.frame(this.game.defeatIn >= 0 ? realDt : sdt, live, this.game.defeatIn);
    }
    this.hudAccumulator += realDt;
    if (this.hudAccumulator < 0.1) return; // HUD text at ~10 Hz (§14.4 step 7)
    this.hudAccumulator = 0;
    const session = this.game.session;
    const t = Math.floor(session?.activeSeconds ?? 0);
    this.hudTimer.textContent = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    this.hudSeed.textContent = session ? `SEED ${session.config.seedLabel} · ${DIFFICULTIES[session.config.difficulty].name.toUpperCase()}` : '';
    if (!session) return;
    // Real values read from the authoritative vitals / controller (§11.3; chunk 13 polishes).
    const v = session.vitals;
    const p = session.player;
    // World name switches on arrival (landing); in flight it shows the destination.
    const tc = session.travel.transfer;
    const dest = tc ? session.belt.worlds.find((w) => w.id === tc.route.to)?.name.toUpperCase() : null;
    const worldText = dest ? `SPOREFALL / IN FLIGHT → ${dest}` : `SPOREFALL / ${session.world.planet.spec.name.toUpperCase()}`;
    if (this.hudWorld.textContent !== worldText) this.hudWorld.textContent = worldText;
    this.setMeter(this.hudShield, v.shield, v.maxShield, v.shieldRegenerating);
    this.setMeter(this.hudHealth, v.health, v.maxHealth, false);
    this.hudHealth.fill.parentElement?.parentElement?.classList.toggle('low', v.health / v.maxHealth < 0.3);
    const ready = p.dashReady;
    this.hudDash.textContent = ready ? 'DASH ◉ READY' : `DASH ○ ${p.dashCooldownLeft.toFixed(1)}s`;
    this.hudDash.classList.toggle('cooling', !ready);
  }

  private setMeter(m: { value: HTMLElement; fill: HTMLElement }, value: number, max: number, regen: boolean): void {
    const v = Math.max(0, Math.ceil(value - 1e-6));
    m.value.textContent = `${v}/${Math.round(max)}`;
    m.fill.style.width = `${max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0}%`;
    m.fill.classList.toggle('regen', regen);
  }

  isVisible(id: ScreenId): boolean {
    return this.visible.has(id);
  }
}
