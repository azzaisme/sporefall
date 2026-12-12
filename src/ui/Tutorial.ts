/**
 * First-minute onboarding director (spec §11.1 "teach through doing"). Context-driven and
 * non-blocking: it only ever picks ONE centre hint (labelled with the current bindings) and pushes
 * short tutorial notes into the shared notification queue (lowest priority — objectives, warnings
 * and narrative always win a slot). Every beat can be ignored; the run never waits for it.
 *
 * Beats (in the order a new player meets them):
 *  - `move`    WASD — MOVE · MOUSE — LOOK · SPACE — JUMP until movement AND look are detected,
 *              or 8 s → a small reminder at the bottom of the screen until they are;
 *  - `extract` aim at a deposit in beam range → HOLD RMB — EXTRACT (until 2 deposits mined);
 *  - `magnet`  after the first depletion: the loot-magnet note (orbs fly to you);
 *  - `fire`    a creature is hunting → LMB — FIRE (until 3 hits on wildlife);
 *  - `reload`  magazine ≤ 25 % → R — RELOAD (until 2 manual reloads; always when empty);
 *  - `terminal` enough currency for an upgrade → terminal note + the station marker stays visible
 *              (until the upgrade menu is opened once);
 *  - springcap / flight steering / nearest heart are owned by TravelHud (pad prompt + marker, the
 *              first two flights' steering line, the post-landing guidance), gated by the same toggle.
 *
 * Learned beats persist in `sporefall.tutorial.v1` (TutorialStore) so a second contract is quiet;
 * Settings → "Reset tutorial" replays them. The Hints toggle hides all of it. Objective-critical
 * prompts (heart, beacon, pad, terminal prompts and encounter/extraction status) override hints.
 */
import { bindingLabel, computeHint, type Hint } from './hints';
import type { Bindings } from '../app/InputState';
import type { GameplayState, HintCounters } from '../app/Gameplay';
import type { NoticeInput } from './Notifications';

export type TutorialBeat = 'move' | 'extract' | 'magnet' | 'fire' | 'reload' | 'terminal' | 'flight';

/** Seconds before the movement hint collapses to the small reminder. */
export const MOVE_HINT_SECONDS = 8;
/** Movement (m of walking input) and look (rad) that count as "detected". */
export const MOVE_DETECT_METRES = 1.2;
export const LOOK_DETECT_RADIANS = 0.12;

export interface TutorialMemory {
  hasSeen(id: string): boolean;
  markSeen(id: string): void;
}

export interface TutorialInputs {
  readonly state: GameplayState;
  readonly counters: HintCounters;
  readonly bindings: Bindings;
  /** Horizontal distance walked since the run started (m). */
  readonly moved: number;
  /** Accumulated |yaw| + |pitch| turned since the run started (rad). */
  readonly looked: number;
  /** An upgrade is affordable right now. */
  readonly canAffordUpgrade: boolean;
  /** The upgrade menu has been opened during this run. */
  readonly terminalVisited: boolean;
  /** An objective / extraction prompt or status owns the player's attention (§11.3 override). */
  readonly objectiveActive: boolean;
  /** Player dead, flying, or otherwise not in control of a surface body. */
  readonly inControl: boolean;
}

export interface TutorialOutput {
  /** The one centre hint (below the crosshair), or null. */
  readonly hint: Hint | null;
  /** The small dismissible movement reminder (bottom centre), or null. */
  readonly reminder: string | null;
  /** Notes to push to the notification queue this frame (each beat once). */
  readonly notices: NoticeInput[];
}

export class TutorialDirector {
  enabled = true;
  private time = 0;
  private moveDone = false;
  private magnetShown = false;
  private terminalShown = false;
  private lastDepletions = 0;

  constructor(private readonly memory: TutorialMemory) {}

  /** A new run: per-run beats restart, learned ones stay learned. */
  reset(): void {
    this.time = 0;
    this.moveDone = this.memory.hasSeen('move');
    this.magnetShown = this.memory.hasSeen('magnet');
    this.terminalShown = this.memory.hasSeen('terminal');
    this.lastDepletions = 0;
  }

  learned(beat: TutorialBeat): boolean {
    return this.memory.hasSeen(beat);
  }

  update(dt: number, x: TutorialInputs): TutorialOutput {
    this.time += dt;
    const notices: NoticeInput[] = [];
    const s = x.state;
    const c = x.counters;
    const b = x.bindings;
    // Learning happens whether or not hints are displayed (turning hints on later stays sensible).
    if (!this.moveDone && x.moved >= MOVE_DETECT_METRES && x.looked >= LOOK_DETECT_RADIANS) {
      this.moveDone = true;
      this.memory.markSeen('move');
    }
    if (c.depositsDepleted >= 2) this.memory.markSeen('extract');
    if (c.enemyHits >= 3) this.memory.markSeen('fire');
    if (c.manualReloads >= 2) this.memory.markSeen('reload');
    if (x.terminalVisited) this.memory.markSeen('terminal');
    if (!this.enabled) {
      this.lastDepletions = c.depositsDepleted;
      return { hint: null, reminder: null, notices };
    }

    // Loot-magnet feedback right after the first depletion (§11.1).
    if (!this.magnetShown && c.depositsDepleted > this.lastDepletions && c.depositsDepleted >= 1) {
      this.magnetShown = true;
      this.memory.markSeen('magnet');
      notices.push({ key: 'tut-magnet', kind: 'tutorial', text: 'MYCELITE ORBS FLY TO YOU — STAY CLOSE TO COLLECT', life: 4 });
    }
    this.lastDepletions = c.depositsDepleted;
    // Upgrade prompt once something is affordable (until the terminal has been used).
    if (!this.terminalShown && x.canAffordUpgrade && !x.terminalVisited && !x.objectiveActive) {
      this.terminalShown = true;
      notices.push({ key: 'tut-terminal', kind: 'tutorial', text: 'UPGRADE AVAILABLE — VISIT THE VANTA TERMINAL (MARKED)', life: 6, maxWait: 10 });
    }

    if (x.objectiveActive || !x.inControl) return { hint: null, reminder: null, notices };
    const hint = this.contextHint(s, c, b);
    if (hint) return { hint, reminder: null, notices };
    if (!this.moveDone) {
      const move = `${bindingLabel(b, 'moveForward')}${bindingLabel(b, 'moveLeft')}${bindingLabel(b, 'moveBack')}${bindingLabel(b, 'moveRight')}`;
      const text = `${move} — MOVE · MOUSE — LOOK · ${bindingLabel(b, 'jump')} — JUMP`;
      if (this.time < MOVE_HINT_SECONDS) return { hint: { id: 'move', text }, reminder: null, notices };
      return { hint: null, reminder: text, notices };
    }
    return { hint: null, reminder: null, notices };
  }

  /** The contextual action hints (§11.1), labelled with the current bindings. */
  private contextHint(s: GameplayState, c: HintCounters, b: Bindings): Hint | null {
    return computeHint(s, c, b, (id) => this.learned(id as TutorialBeat));
  }
}
