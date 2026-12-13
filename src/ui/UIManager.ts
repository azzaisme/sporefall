/**
 * DOM/CSS interface layer (spec §11). Builds every screen once, then shows/hides them from the
 * GameApp phase/overlay state. Pointer events are disabled on the overlay root except on menus.
 * The UI never owns authoritative game state; it reads GameApp/stores and calls GameApp actions.
 *
 * HUD layout (§11.3, chunk 13): fixed-width corner columns (top-left world/clock/alarm, top-right
 * objective/global response/seed, bottom-left vitals/dash, bottom-right currency/weapon), a
 * top-centre column constrained BETWEEN the corner columns (encounter/extraction status + the
 * two-slot notification queue) and a below-crosshair column (target bar → action prompt → hint).
 * Every text block lives in a flow container, so blocks stack instead of overlapping; the e2e
 * overlap check (tests/e2e/ui.spec.ts) verifies it across states and viewports.
 *
 * Chunk 16b restyle toward docs/reference/target-look.png (same flow-column skeleton): top-left
 * SPOREFALL wordmark + OBJECTIVES checklist panel (world, clock, seed in its footer); top-centre
 * FUNGAL HOSTILITY panel (local alarm bar + global response row) above the status / notices;
 * top-right resources panel (Mycelite, cores, kills — real counters only); bottom-left vitals
 * panel (health, shield, dash); bottom-centre weapon slot cards; bottom-right magazine + belt-map
 * key chip. Every block has a dark translucent rounded backing (`.hud-panel`; solid in high
 * contrast). Prompts and hints draw key caps from the live bindings (`keycaps.ts`).
 */
import { DIFFICULTIES, DIFFICULTY_ORDER, type DifficultyId } from '../config/difficulty';
import { ACTIONS, DEFAULT_BINDINGS, codeLabel, type Action, type Bindings } from '../app/InputState';
import { LOADING_STAGES, type GameApp, type GameView, type LoadingProgress } from '../app/GameApp';
import type { ResourceScope } from '../app/ResourceScope';
import type { Settings } from '../app/SettingsStore';
import { MAX_SEED_INPUT_LENGTH, randomSeed } from '../math/seededRandom';
import { FIRST_RUN_SEED_LABEL } from '../config/world';
import { ASSET_STATEMENT, BUILD_TOOLS, CREDITED_SOFTWARE, NOTICES_FILE, STUDIO_LINES } from '../config/credits';
import { UPGRADES, type UpgradeId, type UpgradeTab } from '../config/upgrades';
import type { WorldId } from '../config/world';
import { button, el } from './dom';
import { CombatHud } from './CombatHud';
import { MapOverlay } from './MapOverlay';
import { TravelHud } from './TravelHud';
import { UpgradeOverlay } from './UpgradeOverlay';
import { ContractHud } from './ContractHud';
import { ResultsScreen } from './ResultsScreen';
import { NotificationCenter } from './Notifications';
import { SettingsScreen } from './SettingsScreen';
import { TutorialDirector } from './Tutorial';
import { bindingLabel } from './hints';
import { hudIcon, sporeGlyph, wordmarkSplat, type HudIconName } from './icons';
import { setKeyText } from './keycaps';

type ScreenId = 'loading' | 'error' | 'title' | 'newRun' | 'briefing' | 'hud' | 'pause' | 'settings' | 'howTo' | 'credits' | 'results' | 'escape' | 'map' | 'upgrades';

/** How to Play rows: label + actions whose live bindings are shown. */
const CONTROL_ROWS: readonly { label: string; actions: readonly Action[] | null; fixed?: string }[] = [
  { label: 'Move', actions: ['moveForward', 'moveLeft', 'moveBack', 'moveRight'] },
  { label: 'Look / aim', actions: null, fixed: 'Mouse' },
  { label: 'Fire weapon', actions: ['fire'] },
  { label: 'Mine (hold)', actions: ['mine'] },
  { label: 'Jump · hold on a launch pad to transfer', actions: ['jump'] },
  { label: 'Sprint', actions: ['sprint'] },
  { label: 'Dash', actions: ['dash'] },
  { label: 'Reload', actions: ['reload'] },
  { label: 'Interact · upgrade terminal · jump to world', actions: ['interact'] },
  { label: 'Switch weapon', actions: ['weapon1', 'weapon2', 'weapon3'], fixed: '· wheel' },
  { label: 'Belt map (pauses)', actions: ['map'] },
  { label: 'Pause / release mouse', actions: null, fixed: 'Esc' },
];

/** The contract in six steps (How to Play + pause guide). */
const GUIDE_STEPS: readonly { icon: HudIconName; title: string; text: string }[] = [
  { icon: 'mycelite', title: 'MINE', text: 'Hold the beam on cyan Mycelite crystals. Orbs fly to you as currency.' },
  { icon: 'alarm', title: 'FIGHT', text: 'Mining and gunfire wake the wildlife. Watch the ground for painted warnings.' },
  { icon: 'terminal', title: 'UPGRADE', text: 'Spend Mycelite at VANTA terminals. The run pauses while you shop.' },
  { icon: 'map', title: 'TRAVEL', text: 'Stand on a glowing springcap pad and interact to fly to a neighbouring world.' },
  { icon: 'heart', title: 'HARVEST', text: 'Cut a heart’s two tendrils, survive its waves, then hold interact to take the core.' },
  { icon: 'beacon', title: 'EXTRACT', text: 'With three cores, activate the beacon on Last Light, survive, and board the shuttle.' },
];

const BRIEFING_LINES = [
  'VANTA EXTRACTION // CONTRACT 07',
  'Locate three high-purity Mycelite cores.',
  'Recover your samples. Reach the extraction beacon.',
  'Local biological activity: negligible.',
];

interface Meter { value: HTMLElement; cur: HTMLElement; max: HTMLElement; fill: HTMLElement; row: HTMLElement; tag: HTMLElement }

function joinKeys(b: Bindings, actions: readonly Action[]): string {
  return actions.map((a) => (b[a][0] ? codeLabel(b[a][0]!) : '—')).join(' ');
}

export class UIManager implements GameView {
  readonly root: HTMLElement;
  private readonly screens = new Map<ScreenId, HTMLElement>();
  private visible = new Set<ScreenId>();
  private pendingConfirm: 'restart' | 'menu' | null = null;
  private hudAccumulator = 0;
  private lastNavKeyAt = -1e9;
  private briefingStatus!: HTMLElement;
  private chartingNotice!: HTMLElement;

  // Elements updated dynamically.
  private loadingLabel!: HTMLElement;
  private loadingBar!: HTMLElement;
  private loadingCount!: HTMLElement;
  private loadingStages: HTMLElement[] = [];
  private errorText!: HTMLElement;
  private bestLine!: HTMLElement;
  private storageWarning!: HTMLElement;
  private seedInput!: HTMLInputElement;
  private seedNote!: HTMLElement;
  private difficultyInputs = new Map<DifficultyId, HTMLInputElement>();
  private pauseHeading!: HTMLElement;
  private pauseNote!: HTMLElement;
  private pauseObjective!: HTMLElement;
  private pauseControls!: HTMLElement;
  private resumeButton!: HTMLButtonElement;
  private confirmBox!: HTMLElement;
  private confirmText!: HTMLElement;
  private howToControls!: HTMLElement;
  private hudTimer!: HTMLElement;
  private hudSeed!: HTMLElement;
  private hudWorld!: HTMLElement;
  private hudVitals!: HTMLElement;
  private hudShield!: Meter;
  private hudHealth!: Meter;
  private hudWorldName!: HTMLElement;
  private resCores!: HTMLElement;
  private resKills!: HTMLElement;
  private mapChip!: HTMLElement;
  private hudDash!: HTMLElement;
  private hudDashText!: HTMLElement;
  private hudDashFill!: HTMLElement;
  private dashMax = 0;
  private heartPips: SVGSVGElement[][] = [];
  private shownHearts = -1;
  private reminder!: HTMLElement;
  private readonly combat = new CombatHud();
  readonly travelHud = new TravelHud();
  readonly notices = new NotificationCenter();
  readonly tutorial: TutorialDirector;
  /** Hostility HUD (alarm meter, global response) — exposed for the test probe. */
  get hostility(): CombatHud['hostility'] {
    return this.combat.hostility;
  }
  readonly map = new MapOverlay();
  readonly upgrades = new UpgradeOverlay();
  readonly contractHud = new ContractHud();
  readonly results = new ResultsScreen();
  readonly settingsScreen: SettingsScreen;
  private shownResults: object | null = null;
  private mapAcc = 0;
  private lastBindings: Bindings | null = null;
  /** Per-run tutorial tracking (session id → progress). */
  private tutSession = -1;
  private tutMoved = 0;
  private tutLooked = 0;
  private tutLastPos: { x: number; y: number; z: number } | null = null;
  private tutLastYaw = 0;
  private tutLastPitch = 0;
  private terminalVisited = false;
  private canAffordUpgrade = false;
  /** Last tutorial output (tests / diagnostics). */
  tutorialShown: { hint: string; reminder: string } = { hint: '', reminder: '' };

  constructor(private readonly game: GameApp, mount: HTMLElement, scope: ResourceScope) {
    this.root = el('div', { id: 'ui-root' });
    mount.append(this.root);
    scope.add(() => this.root.remove());
    this.tutorial = new TutorialDirector(game.tutorial);
    this.settingsScreen = new SettingsScreen({
      settings: game.settings,
      resetTutorial: () => game.tutorial.reset(),
      renderInfo: () => {
        const r = game.renderState();
        return { pixelRatio: r.pixelRatio, post: r.post || r.titlePost, postFailure: r.postFailure, aa: r.aa };
      },
      uiCue: (kind) => game.audio.play(kind === 'back' ? 'uiBack' : kind === 'focus' ? 'uiFocus' : 'uiClick', { volume: kind === 'focus' ? 0.45 : 1, ui: true }),
    }, scope);
    this.travelHud.sink = this.notices;
    this.contractHud.sink = this.notices;
    this.combat.hostility.sink = this.notices;

    this.buildLoading();
    this.buildError();
    this.buildTitle();
    this.buildNewRun();
    this.buildBriefing();
    this.buildHud();
    this.buildPause();
    this.addScreen('settings', this.settingsScreen.root);
    this.buildHowTo();
    this.buildCredits();
    this.addScreen('results', this.results.root);
    this.addScreen('escape', this.contractHud.escape);
    this.addScreen('map', this.map.root);
    this.addScreen('upgrades', this.upgrades.root);

    scope.listen(this.root, 'click', (ev) => this.onClick(ev));
    scope.listen(this.root, 'input', (ev) => this.onNewRunInput(ev));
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
    scope.listen(window, 'keydown', (ev) => {
      if (this.game.overlay === 'upgrades') {
        this.onUpgradeKey(ev);
        return;
      }
      if (this.game.overlay !== 'map') return;
      if (ev.code === 'ArrowDown' || ev.code === 'ArrowRight') { ev.preventDefault(); this.map.moveFocus(1); }
      else if (ev.code === 'ArrowUp' || ev.code === 'ArrowLeft') { ev.preventDefault(); this.map.moveFocus(-1); }
    });
    scope.listen(window, 'resize', () => this.onResize());
    this.onResize();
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
    this.loadingLabel = el('div', { className: 'loading-label', attrs: { 'aria-live': 'polite' }, text: 'Starting…' });
    this.loadingCount = el('div', { className: 'loading-count', text: '' });
    this.loadingBar = el('div', { className: 'loading-bar-fill' });
    this.loadingStages = LOADING_STAGES.map((s) => el('li', { className: 'loading-stage', text: s.label }));
    this.addScreen('loading', el('section', { className: 'screen screen-center loading' }, [
      sporeGlyph('spore-glyph loading-glyph'),
      el('div', { className: 'wordmark', text: 'SPOREFALL' }),
      el('div', { className: 'loading-bar', attrs: { role: 'progressbar', 'aria-label': 'Loading', 'aria-valuemin': '0', 'aria-valuemax': '100' } }, [this.loadingBar]),
      this.loadingLabel,
      this.loadingCount,
      el('ol', { className: 'loading-stages', attrs: { 'aria-label': 'Loading stages' } }, this.loadingStages),
    ]));
  }

  private buildError(): void {
    this.errorText = el('p', { className: 'error-text', text: '' });
    this.addScreen('error', el('section', { className: 'screen screen-center menu panel error', attrs: { role: 'alertdialog', 'aria-labelledby': 'error-title' } }, [
      el('h2', { id: 'error-title', text: 'SOMETHING WENT WRONG' }),
      this.errorText,
      el('p', { className: 'muted', text: 'Retry usually fixes temporary problems. If it keeps failing: reload the page, enable hardware acceleration in your browser settings, and update your browser and graphics drivers (Chrome, Edge or Firefox recommended).' }),
      button('RETRY', 'retry', { className: 'btn btn-primary', autofocus: true }),
    ]));
  }

  private buildTitle(): void {
    this.bestLine = el('p', { className: 'best-line', text: '' });
    this.storageWarning = el('p', { className: 'storage-warning', attrs: { role: 'note' }, text: 'Local storage is unavailable: settings and scores will not be saved this session.' });
    this.addScreen('title', el('section', { className: 'screen title-screen menu' }, [
      el('div', { className: 'title-panel' }, [
        el('div', { className: 'title-brand' }, [
          el('p', { className: 'title-kicker', text: 'VANTA EXTRACTION // CONTRACT 07' }),
          el('h1', { className: 'wordmark title-wordmark' }, [sporeGlyph('spore-glyph title-glyph'), el('span', { text: 'SPOREFALL' }), wordmarkSplat('title-splat')]),
          el('p', { className: 'subtitle', text: 'THE BELT IS ALIVE' }),
        ]),
        el('nav', { className: 'menu-buttons', attrs: { 'aria-label': 'Main menu' } }, [
          button('START CONTRACT', 'start-contract', { className: 'btn btn-primary btn-large', autofocus: true }),
          button('SETTINGS', 'open-settings'),
          button('HOW TO PLAY', 'open-howto'),
          button('CREDITS', 'open-credits'),
        ]),
        this.bestLine,
        this.storageWarning,
        el('div', { className: 'title-foot' }, [
          el('p', { className: 'title-requirements', text: 'Mouse + keyboard · desktop browser' }),
          el('p', { className: 'version', text: `build ${__SPOREFALL_VERSION__}` }),
        ]),
      ]),
    ]));
  }

  private buildNewRun(): void {
    const options = DIFFICULTY_ORDER.map((id) => {
      const d = DIFFICULTIES[id];
      const input = el('input', { attrs: { type: 'radio', name: 'difficulty', value: id } });
      this.difficultyInputs.set(id, input);
      return el('label', { className: `difficulty-option diff-${id}` }, [
        input,
        el('span', { className: 'difficulty-name' }, [el('b', { text: d.name.toUpperCase() }), el('span', { className: 'difficulty-label', text: d.label.toUpperCase() })]),
        el('span', { className: 'difficulty-desc', text: d.description }),
      ]);
    });
    this.seedInput = el('input', {
      id: 'seed-input',
      attrs: { type: 'text', maxlength: String(MAX_SEED_INPUT_LENGTH), placeholder: 'Random', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'seed-note' },
    });
    this.seedNote = el('p', { className: 'seed-note', id: 'seed-note', text: '' });
    this.addScreen('newRun', el('section', { className: 'screen screen-center menu panel newrun', attrs: { role: 'dialog', 'aria-labelledby': 'newrun-title' } }, [
      el('div', { className: 'panel-head' }, [el('h2', { id: 'newrun-title', text: 'NEW CONTRACT' }), el('p', { className: 'panel-kicker', text: 'Difficulty is fixed for the whole contract.' })]),
      el('fieldset', { className: 'difficulty' }, [el('legend', { text: 'DIFFICULTY' }), ...options]),
      el('div', { className: 'seed-block' }, [
        el('label', { className: 'seed-label', attrs: { for: 'seed-input' }, text: 'BELT SEED (OPTIONAL)' }),
        el('div', { className: 'seed-row' }, [this.seedInput, button('RANDOM', 'randomise-seed', { className: 'btn btn-small' })]),
        this.seedNote,
      ]),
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
    this.chartingNotice = el('div', { className: 'belt-charting', attrs: { role: 'status' }, text: '' });
    this.chartingNotice.hidden = true;
    this.root.append(this.chartingNotice);
  }

  private buildHud(): void {
    this.hudTimer = el('span', { className: 'hud-timer', text: '00:00' });
    this.hudSeed = el('div', { className: 'hud-seed hud-seed-line', text: '' });
    // "SPOREFALL / " stays in the text (screen readers, tests) but the wordmark already says it.
    this.hudWorldName = el('span', { className: 'hud-world-name', text: 'SAFEHAVEN' });
    this.hudWorld = el('div', { className: 'hud-world' }, [el('span', { className: 'visually-hidden', text: 'SPOREFALL / ' }), this.hudWorldName]);
    this.hudVitals = el('div', { className: 'hud-vitals' });
    const meter = (kind: 'shield' | 'health', label: string): Meter => {
      const cur = el('b', { className: 'hud-meter-cur', text: '' });
      const max = el('span', { className: 'hud-meter-max', text: '' });
      const value = el('span', { className: 'hud-meter-value' }, [cur, max]);
      const fill = el('div', { className: 'hud-meter-fill' });
      const tag = el('span', { className: 'hud-meter-tag', text: '' });
      const row = el('div', { className: `hud-meter hud-${kind}` }, [
        hudIcon(kind, 'hud-icon hud-meter-icon'),
        value,
        el('span', { className: 'hud-meter-label', text: label }),
        tag,
        el('div', { className: 'hud-meter-bar', attrs: { 'aria-hidden': 'true' } }, [fill]),
      ]);
      this.hudVitals.append(row);
      return { value, cur, max, fill, row, tag };
    };
    this.hudHealth = meter('health', 'HEALTH');
    this.hudShield = meter('shield', 'SHIELD');
    this.hudDashText = el('span', { className: 'hud-dash-text', text: 'DASH READY' });
    this.hudDashFill = el('div', { className: 'hud-dash-fill' });
    this.hudDash = el('div', { className: 'hud-dash' }, [hudIcon('dash', 'hud-icon hud-dash-icon'), el('div', { className: 'hud-dash-bar', attrs: { 'aria-hidden': 'true' } }, [this.hudDashFill]), this.hudDashText]);
    // Heart pips (shape + count, not colour alone) in the objectives header.
    const pips = el('span', { className: 'hud-heart-pips', attrs: { 'aria-hidden': 'true' } });
    for (let i = 0; i < 3; i++) {
      const pair = [hudIcon('heart', 'hud-icon heart-pip'), hudIcon('heartHarvested', 'hud-icon heart-pip harvested')];
      pair[1]!.style.display = 'none';
      pips.append(...pair);
      this.heartPips.push(pair);
    }
    this.reminder = el('div', { className: 'tutorial-reminder', attrs: { role: 'note' }, text: '' });
    this.reminder.hidden = true;
    // Resources (top right): real counters only — Mycelite, recovered cores, kills.
    this.resCores = el('span', { className: 'res-value', text: '0/3' });
    this.resKills = el('span', { className: 'res-value', text: '0' });
    const resources = el('div', { className: 'hud-resources hud-panel', attrs: { 'aria-label': 'Resources' } }, [
      this.combat.currencyBlock,
      el('div', { className: 'res-row res-cores' }, [hudIcon('heartHarvested', 'hud-icon res-icon'), el('span', { className: 'res-label', text: 'CORES' }), this.resCores]),
      el('div', { className: 'res-row res-kills' }, [hudIcon('kills', 'hud-icon res-icon'), el('span', { className: 'res-label', text: 'KILLS' }), this.resKills]),
    ]);
    this.mapChip = el('div', { className: 'hud-keychip' });
    this.addScreen('hud', el('section', { className: 'screen hud' }, [
      this.combat.overlay,
      this.travelHud.markers.root,
      el('div', { className: 'hud-top-left hud-col' }, [
        el('div', { className: 'hud-brand', attrs: { 'aria-hidden': 'true' } }, [wordmarkSplat('hud-splat'), el('span', { className: 'hud-wordmark', text: 'SPOREFALL' })]),
        el('div', { className: 'hud-objectives hud-panel' }, [
          el('div', { className: 'hud-panel-head' }, [hudIcon('objective', 'hud-icon'), el('span', { text: 'OBJECTIVES' }), pips]),
          this.contractHud.objective,
          el('div', { className: 'hud-meta' }, [
            this.hudWorld,
            el('div', { className: 'hud-clock' }, [el('span', { className: 'muted', text: 'ACTIVE ' }), this.hudTimer]),
            this.hudSeed,
          ]),
        ]),
      ]),
      el('div', { className: 'hud-top-right hud-col' }, [resources]),
      el('div', { className: 'hud-top-centre' }, [this.combat.hostility.alarmBlock, this.contractHud.status, this.notices.root]),
      this.contractHud.powerFail,
      this.combat.centre,
      el('div', { className: 'hud-below-centre' }, [this.combat.target, this.travelHud.prompt, this.combat.hintNode]),
      this.reminder,
      el('div', { className: 'hud-bottom-left hud-col' }, [el('div', { className: 'hud-vitals-panel hud-panel' }, [this.hudVitals, this.hudDash])]),
      el('div', { className: 'hud-bottom-centre' }, [this.combat.slots]),
      el('div', { className: 'hud-bottom-right hud-bottom-right-combat' }, [this.combat.bottomRight, this.mapChip]),
    ]));
  }

  private buildPause(): void {
    this.pauseHeading = el('h2', { id: 'pause-title', text: 'PAUSED' });
    this.pauseNote = el('p', { className: 'pause-note', text: '' });
    this.resumeButton = button('RESUME', 'resume', { className: 'btn btn-primary btn-large', autofocus: true });
    this.confirmText = el('p', { text: '' });
    this.confirmBox = el('div', { className: 'confirm', attrs: { role: 'alertdialog', 'aria-label': 'Confirm' } }, [
      this.confirmText,
      el('div', { className: 'row' }, [button('CONFIRM', 'confirm-yes', { className: 'btn btn-danger' }), button('CANCEL', 'confirm-no')]),
    ]);
    this.confirmBox.hidden = true;
    this.pauseObjective = el('p', { className: 'pause-objective', text: '' });
    this.pauseControls = el('dl', { className: 'pause-controls' });
    this.addScreen('pause', el('section', { className: 'screen screen-center menu panel pause', attrs: { role: 'dialog', 'aria-labelledby': 'pause-title' } }, [
      el('div', { className: 'pause-main' }, [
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
      ]),
      el('aside', { className: 'pause-guide', attrs: { 'aria-label': 'Objective and controls' } }, [
        el('h3', { text: 'OBJECTIVE' }),
        this.pauseObjective,
        el('h3', { text: 'CONTROLS' }),
        this.pauseControls,
      ]),
    ]));
  }

  private buildHowTo(): void {
    this.howToControls = el('tbody');
    const steps = GUIDE_STEPS.map((s, i) => el('li', { className: 'guide-step' }, [
      hudIcon(s.icon, 'hud-icon guide-icon'),
      el('div', {}, [el('b', { text: `${i + 1}. ${s.title}` }), el('p', { text: s.text })]),
    ]));
    this.addScreen('howTo', el('section', { className: 'screen screen-center menu panel howto', attrs: { role: 'dialog', 'aria-labelledby': 'howto-title' } }, [
      el('div', { className: 'panel-head' }, [el('h2', { id: 'howto-title', text: 'HOW TO PLAY' }), el('p', { className: 'panel-kicker', text: 'Recover three fungal-heart cores from a belt of tiny planets, then get out alive.' })]),
      el('div', { className: 'howto-grid' }, [
        el('div', {}, [el('h3', { text: 'THE CONTRACT' }), el('ol', { className: 'guide-steps' }, steps)]),
        el('div', {}, [
          el('h3', { text: 'CONTROLS' }),
          el('table', { className: 'controls' }, [el('caption', { className: 'visually-hidden', text: 'Current key bindings' }), this.howToControls]),
          el('p', { className: 'muted howto-note', text: 'Click the game to capture the mouse; Esc releases it and pauses. Keys can be changed in Settings → Controls.' }),
        ]),
      ]),
      button('BACK', 'back', { className: 'btn btn-primary', autofocus: true }),
    ]));
  }

  private buildCredits(): void {
    this.addScreen('credits', el('section', { className: 'screen screen-center menu panel credits', attrs: { role: 'dialog', 'aria-labelledby': 'credits-title' } }, [
      el('div', { className: 'panel-head' }, [el('h2', { id: 'credits-title', text: 'CREDITS' }), el('p', { className: 'panel-kicker', text: STUDIO_LINES.join(' ') })]),
      el('h3', { text: 'ASSETS' }),
      el('p', { text: ASSET_STATEMENT }),
      el('h3', { text: 'SOFTWARE' }),
      el('ul', { className: 'credits-list' }, CREDITED_SOFTWARE.map((c) => el('li', {}, [el('b', { text: `${c.name} ${c.version}` }), ` — ${c.licence}, ${c.copyright}`]))),
      el('p', { className: 'muted', text: `Built with ${BUILD_TOOLS.join(', ')} (build tools, not shipped in the game).` }),
      el('p', { className: 'muted', text: `Full licence texts: ${NOTICES_FILE} in the game folder.` }),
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
      case 'open-settings': g.openOverlay('settings'); break;
      case 'open-howto': g.openOverlay('howTo'); break;
      case 'open-credits': g.openOverlay('credits'); break;
      case 'back': g.closeOverlay(); break;
      case 'randomise-seed':
        this.seedInput.value = String(randomSeed());
        this.syncSeedNote();
        break;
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
      default: break;
    }
  }

  private onNewRunInput(ev: Event): void {
    if (ev.target === this.seedInput) this.syncSeedNote();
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
      default:
        // The interact key that opened it also closes the terminal and recaptures the mouse.
        if (!ev.repeat && (g.input?.state.getBindings().interact ?? ['KeyE']).includes(ev.code)) g.closeUpgrades(true);
        break;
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

  /** Small-desktop / short-viewport classes for the CSS (layout density). */
  private onResize(): void {
    if (typeof window === 'undefined') return;
    const h = window.innerHeight;
    const w = window.innerWidth;
    const html = document.documentElement;
    html.classList.toggle('vp-short', h < 700);
    html.classList.toggle('vp-narrow', w < 1180);
  }

  // ---------------------------------------------------------------- GameView

  setLoading(p: LoadingProgress): void {
    const pct = p.total > 0 ? Math.round((p.index / p.total) * 100) : 0;
    this.loadingBar.style.width = `${pct}%`;
    this.loadingBar.parentElement?.setAttribute('aria-valuenow', String(pct));
    this.loadingLabel.textContent = p.label;
    this.loadingCount.textContent = p.index < p.total ? `Stage ${p.index + 1} of ${p.total}` : 'Complete';
    this.loadingStages.forEach((n, i) => {
      n.classList.toggle('done', i < p.index);
      n.classList.toggle('active', i === p.index);
    });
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
    const wasSettings = this.visible.has('settings');
    this.visible = next;
    if (overlay !== 'pause') this.hideConfirm();

    const s = g.settings.values;
    const html = document.documentElement;
    html.classList.toggle('high-contrast', s.highContrast);
    html.classList.toggle('reduced-motion', s.reducedMotion);
    html.dataset.phase = phase;
    html.dataset.overlay = overlay;
    this.syncTitle();
    this.syncPause();
    if (newlyShown.includes('settings')) this.settingsScreen.opened();
    else if (wasSettings && !next.has('settings')) this.settingsScreen.closed();
    this.settingsScreen.sync(s);
    this.syncBindingsText(g.input?.state.getBindings() ?? DEFAULT_BINDINGS);
    // Render the results once per finished run (sync may run before the results exist, e.g. from
    // the capture release that accompanies the phase change).
    if (next.has('results') && g.results && this.shownResults !== g.results) {
      this.shownResults = g.results;
      this.results.show(g.results, g.scoreOutcome, g.scores.best(g.results.difficulty), g.scores.history(), g.scores.persistent);
      this.results.root.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true });
    }
    if (newlyShown.includes('newRun')) {
      const d = s.lastDifficulty;
      for (const [id, input] of this.difficultyInputs) input.checked = id === d;
      this.syncSeedNote();
    }
    if (newlyShown.includes('map') && g.session) this.map.sync(g.session);
    if (newlyShown.includes('upgrades') && g.session) {
      this.terminalVisited = true;
      this.upgrades.opened();
      this.upgrades.sync(g.session);
      this.upgrades.focusFirst();
    }
    // Move keyboard focus into the top-most newly shown menu.
    const focusOrder: ScreenId[] = ['error', 'settings', 'howTo', 'credits', 'newRun', 'map', 'pause', 'results', 'briefing', 'title'];
    const target = focusOrder.find((id) => newlyShown.includes(id));
    if (target) this.screens.get(target)?.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true });
  }

  private syncSeedNote(): void {
    const typed = this.seedInput.value.trim();
    const curated = !this.game.tutorial.firstRunComplete;
    this.seedNote.textContent = typed
      ? 'Same seed = same belt. Share it to fly the same contract.'
      : curated ? `Blank: the curated first-contract belt (${FIRST_RUN_SEED_LABEL}). A number or short text picks a belt.` : 'Blank: a random belt. A number or short text picks a belt you can share.';
  }

  /** How to Play table and the pause guide always show the live bindings. */
  private syncBindingsText(b: Bindings): void {
    if (b === this.lastBindings) return;
    this.lastBindings = b;
    this.howToControls.replaceChildren(...CONTROL_ROWS.map((r) => el('tr', {}, [
      el('th', { attrs: { scope: 'row' }, text: r.label }),
      el('td', {}, [...(r.actions ? [el('kbd', { text: joinKeys(b, r.actions) })] : []), r.fixed ? (r.actions ? ` ${r.fixed}` : el('kbd', { text: r.fixed })) : null]),
    ])));
    const rows: [string, string][] = [
      ['Move', joinKeys(b, ['moveForward', 'moveLeft', 'moveBack', 'moveRight'])],
      ['Fire / mine', `${bindingLabel(b, 'fire')} / ${bindingLabel(b, 'mine')}`],
      ['Jump / dash', `${bindingLabel(b, 'jump')} / ${bindingLabel(b, 'dash')}`],
      ['Sprint / reload', `${bindingLabel(b, 'sprint')} / ${bindingLabel(b, 'reload')}`],
      ['Interact / map', `${bindingLabel(b, 'interact')} / ${bindingLabel(b, 'map')}`],
    ];
    this.pauseControls.replaceChildren(...rows.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', {}, [el('kbd', { text: v })])]));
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
    const session = g.session;
    if (session) {
      const o = session.contract.objective(session.travel.worldId, session.travel.flying);
      this.pauseObjective.textContent = o.detail ? `${o.title} — ${o.detail}` : o.title;
    } else this.pauseObjective.textContent = 'Recover 3 Mycelite cores, then reach the extraction beacon.';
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
    const settings = this.game.settings.values;
    const bindings = this.game.input?.state.getBindings() ?? DEFAULT_BINDINGS;
    if (live) {
      // Paused: freeze HUD animation (simulation time is frozen too).
      const sdt = this.game.simulating ? realDt : 0;
      if (this.tutSession !== live.id) this.resetTutorialRun(live.id);
      this.notices.queue.systemMessages = settings.systemMessages;
      this.notices.queue.hints = settings.hints;
      this.notices.reducedMotion = settings.reducedMotion;
      this.travelHud.enabledHints = settings.hints;
      this.travelHud.flightHintsLearned = this.tutorial.learned('flight');
      this.travelHud.terminalBeckon = settings.hints && this.canAffordUpgrade && !this.terminalVisited && !live.terminals.locked && !this.contractHud.statusActive;
      this.combat.bindings = bindings;
      this.contractHud.interactLabel = bindingLabel(bindings, 'interact');
      this.travelHud.frame(sdt, live, bindings);
      if (this.travelHud.flightsHinted >= 2) this.game.tutorial.markSeen('flight');
      this.contractHud.frame(this.game.defeatIn >= 0 ? realDt : sdt, live, this.game.defeatIn);
      // Objective / extraction prompts and status override tutorial hints (§11.3).
      const objectiveActive = this.travelHud.active || this.contractHud.statusActive;
      if (objectiveActive) this.notices.queue.clearKind('tutorial');
      this.frameTutorial(sdt, live, bindings, objectiveActive);
      this.combat.reducedMotion = settings.reducedMotion;
      this.combat.frame(sdt, live, live.world.camera.fov || settings.fov, settings.damageNumbers);
      this.notices.frame(sdt);
    }
    this.hudAccumulator += realDt;
    if (this.hudAccumulator < 0.1) return; // HUD text at ~10 Hz (§14.4 step 7)
    this.hudAccumulator = 0;
    const session = this.game.session;
    const t = Math.floor(session?.activeSeconds ?? 0);
    this.hudTimer.textContent = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    this.hudSeed.textContent = session ? `SEED ${session.config.seedLabel} · ${DIFFICULTIES[session.config.difficulty].name.toUpperCase()}` : '';
    if (!session) return;
    this.canAffordUpgrade = this.anyUpgradeAffordable();
    const v = session.vitals;
    const p = session.player;
    // World name switches on arrival (landing); in flight it shows the destination.
    const tc = session.travel.transfer;
    const dest = tc ? session.belt.worlds.find((w) => w.id === tc.route.to)?.name.toUpperCase() : null;
    const worldText = dest ? `IN FLIGHT → ${dest}` : session.world.planet.spec.name.toUpperCase();
    if (this.hudWorldName.textContent !== worldText) this.hudWorldName.textContent = worldText;
    this.resCores.textContent = `${session.contract.hearts.harvestedCount}/3`;
    let kills = 0;
    for (const n of Object.values(session.gameplay.killsBySpecies)) kills += n ?? 0;
    this.resKills.textContent = String(kills);
    setKeyText(this.mapChip, `${bindingLabel(this.game.input?.state.getBindings() ?? DEFAULT_BINDINGS, 'map')} — BELT MAP`);
    this.setMeter(this.hudShield, v.shield, v.maxShield);
    this.hudShield.fill.classList.toggle('regen', v.shieldRegenerating);
    const shieldTag = v.shieldRegenerating ? 'REGEN' : v.shield <= 0 ? 'DOWN' : '';
    if (this.hudShield.tag.textContent !== shieldTag) this.hudShield.tag.textContent = shieldTag;
    this.hudShield.row.classList.toggle('broken', v.shield <= 0);
    this.setMeter(this.hudHealth, v.health, v.maxHealth);
    const low = v.health / v.maxHealth < 0.3;
    this.hudHealth.row.classList.toggle('low', low);
    const healthTag = low ? 'LOW' : '';
    if (this.hudHealth.tag.textContent !== healthTag) this.hudHealth.tag.textContent = healthTag;
    const ready = p.dashReady;
    if (!ready && p.dashCooldownLeft > this.dashMax) this.dashMax = p.dashCooldownLeft;
    this.hudDashText.textContent = ready ? 'DASH READY' : `DASH ${p.dashCooldownLeft.toFixed(1)}s`;
    this.hudDashFill.style.width = `${ready ? 100 : Math.round((1 - p.dashCooldownLeft / Math.max(0.1, this.dashMax)) * 100)}%`;
    this.hudDash.classList.toggle('cooling', !ready);
    if (ready) this.dashMax = 0;
    const hearts = session.contract.hearts.harvestedCount;
    if (hearts !== this.shownHearts) {
      this.shownHearts = hearts;
      this.heartPips.forEach(([empty, full], i) => {
        empty!.style.display = i < hearts ? 'none' : '';
        full!.style.display = i < hearts ? '' : 'none';
      });
    }
  }

  private resetTutorialRun(id: number): void {
    this.tutSession = id;
    this.tutMoved = 0;
    this.tutLooked = 0;
    this.tutLastPos = null;
    this.terminalVisited = false;
    this.canAffordUpgrade = false;
    this.notices.queue.clear();
    this.tutorial.reset();
  }

  /** Feed the onboarding director with what the player actually did (real movement and look). */
  private frameTutorial(dt: number, session: NonNullable<GameApp['session']>, bindings: Bindings, objectiveActive: boolean): void {
    const p = session.player;
    const pos = p.position;
    if (dt > 0) {
      if (this.tutLastPos && p.grounded) {
        const d = Math.hypot(pos.x - this.tutLastPos.x, pos.y - this.tutLastPos.y, pos.z - this.tutLastPos.z);
        if (d < 2) this.tutMoved += d; // ignore teleports / landings
      }
      const yaw = p.yawTotal;
      const pitch = p.frame.pitch;
      if (this.tutLastPos) this.tutLooked += Math.abs(yaw - this.tutLastYaw) + Math.abs(pitch - this.tutLastPitch);
      this.tutLastYaw = yaw;
      this.tutLastPitch = pitch;
      this.tutLastPos = { x: pos.x, y: pos.y, z: pos.z };
    }
    this.tutorial.enabled = this.game.settings.values.hints;
    const out = this.tutorial.update(dt, {
      state: session.gameplay.state,
      counters: session.gameplay.counters,
      bindings,
      moved: this.tutMoved,
      looked: this.tutLooked,
      canAffordUpgrade: this.canAffordUpgrade,
      terminalVisited: this.terminalVisited,
      objectiveActive,
      inControl: !session.vitals.dead && !session.travel.flying,
    });
    for (const n of out.notices) this.notices.push(n);
    this.combat.tutorialHint = out.hint;
    this.tutorialShown = { hint: out.hint?.text ?? '', reminder: out.reminder ?? '' };
    this.reminder.hidden = !out.reminder;
    if (out.reminder && this.reminder.textContent !== out.reminder) this.reminder.textContent = out.reminder;
  }

  private anyUpgradeAffordable(): boolean {
    const u = this.game.session?.gameplay.upgrades;
    if (!u) return false;
    for (const id of Object.keys(UPGRADES) as UpgradeId[]) {
      if (id === 'emergencyRepair') continue;
      if (u.status(id).available) return true;
    }
    return false;
  }

  private setMeter(m: Meter, value: number, max: number): void {
    const v = String(Math.max(0, Math.ceil(value - 1e-6)));
    const mx = `/${Math.round(max)}`;
    if (m.cur.textContent !== v) m.cur.textContent = v;
    if (m.max.textContent !== mx) m.max.textContent = mx;
    m.fill.style.width = `${max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0}%`;
  }

  isVisible(id: ScreenId): boolean {
    return this.visible.has(id);
  }

  /** Settings values in effect (tests). */
  get settingsValues(): Readonly<Settings> {
    return this.game.settings.values;
  }

  /** HUD state flags for tests (settings reaching the HUD). */
  hudFlags(): Record<string, boolean | number | string> {
    return {
      damageNumbers: this.combat.numbers.enabled,
      highContrast: document.documentElement.classList.contains('high-contrast'),
      reducedMotion: document.documentElement.classList.contains('reduced-motion'),
      hintsEnabled: this.tutorial.enabled,
      systemMessages: this.notices.queue.systemMessages,
      noticesFiltered: this.notices.queue.filtered,
      queued: this.notices.queue.size,
    };
  }

  /** Every action's current binding label (tests / How to Play). */
  bindingLabels(): Record<string, string> {
    const b = this.game.input?.state.getBindings() ?? DEFAULT_BINDINGS;
    return Object.fromEntries(ACTIONS.map((a) => [a, bindingLabel(b, a)]));
  }
}
