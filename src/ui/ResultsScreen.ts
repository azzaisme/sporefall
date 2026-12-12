/**
 * Results screen (spec §10.3) for VICTORY and DEFEAT: outcome, seed (selectable + Copy Seed with a
 * clipboard fallback), difficulty, hearts, active time, worlds visited, crystals mined, M earned /
 * spent, kills by species, damage dealt / received, accuracy (a dash with no eligible shots),
 * upgrades purchased and the score (+ personal best / saved status). Actions: Retry Same Seed,
 * New Belt, Main Menu, Copy Seed. Text always goes through textContent.
 */
import type { RunResults } from '../app/RunResults';
import { formatAccuracy, formatClock, killLines } from '../app/RunResults';
import type { ScoreRecord } from '../app/ScoreStore';
import { STORY } from '../config/hostility';
import { button, el } from './dom';

export class ResultsScreen {
  readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly subtitle: HTMLElement;
  private readonly score: HTMLElement;
  private readonly scoreNote: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly kills: HTMLElement;
  private readonly upgrades: HTMLElement;
  private readonly seedField: HTMLInputElement;
  private readonly copyStatus: HTMLElement;
  private readonly history: HTMLElement;
  /** Tests: last rendered values (label → text). */
  shown: Record<string, string> = {};

  constructor() {
    this.title = el('h2', { id: 'results-title', text: '' });
    this.subtitle = el('p', { className: 'results-sub', text: '' });
    this.score = el('div', { className: 'results-score-value', text: '0' });
    this.scoreNote = el('div', { className: 'results-score-note', text: '' });
    this.grid = el('div', { className: 'results-grid' });
    this.kills = el('ul', { className: 'results-list results-kills' });
    this.upgrades = el('ul', { className: 'results-list results-upgrades' });
    this.seedField = el('input', { className: 'results-seed', attrs: { type: 'text', readonly: 'true', 'aria-label': 'Run seed', spellcheck: 'false' } });
    this.copyStatus = el('span', { className: 'results-copy-status', attrs: { role: 'status' }, text: '' });
    this.history = el('ol', { className: 'results-history' });
    this.root = el('section', { className: 'screen results menu', attrs: { role: 'dialog', 'aria-labelledby': 'results-title' } }, [
      el('div', { className: 'panel results-panel' }, [
        el('div', { className: 'results-head' }, [
          el('div', {}, [this.title, this.subtitle]),
          el('div', { className: 'results-score' }, [el('span', { text: 'SCORE' }), this.score, this.scoreNote]),
        ]),
        el('div', { className: 'results-seed-row' }, [el('span', { className: 'muted', text: 'SEED' }), this.seedField, button('COPY SEED', 'copy-seed', { className: 'btn btn-small' }), this.copyStatus]),
        this.grid,
        el('div', { className: 'results-columns' }, [
          el('div', {}, [el('h3', { text: 'WILDLIFE KILLED' }), this.kills]),
          el('div', {}, [el('h3', { text: 'UPGRADES PURCHASED' }), this.upgrades]),
          el('div', {}, [el('h3', { text: 'RECENT CONTRACTS' }), this.history]),
        ]),
        el('div', { className: 'row results-actions' }, [
          button('RETRY SAME SEED', 'retry-run', { className: 'btn btn-primary btn-large', autofocus: true }),
          button('NEW BELT', 'new-belt', { className: 'btn btn-large' }),
          button('MAIN MENU', 'defeat-menu', { className: 'btn' }),
        ]),
      ]),
    ]);
  }

  show(r: RunResults, outcome: { saved: boolean; newBest: boolean; debug: boolean } | null, best: ScoreRecord | null, history: readonly ScoreRecord[], persistent: boolean): void {
    this.root.classList.toggle('victory', r.victory);
    this.root.classList.toggle('defeat', !r.victory);
    this.title.textContent = r.victory ? 'CONTRACT COMPLETE' : 'CONTRACT FAILED';
    this.subtitle.textContent = r.victory ? STORY.success.replace('CONTRACT COMPLETE. ', '') : r.cause ? `Suit integrity lost — ${r.cause.toUpperCase()}` : 'Suit integrity lost';
    this.score.textContent = String(r.score);
    let note = '';
    if (!outcome || outcome.debug) note = 'TEST RUN — SCORE NOT SAVED';
    else if (!persistent || !outcome.saved) note = outcome.newBest ? 'NEW PERSONAL BEST (NOT SAVED: STORAGE UNAVAILABLE)' : 'STORAGE UNAVAILABLE — SCORE NOT SAVED';
    else if (outcome.newBest) note = `NEW PERSONAL BEST · ${r.difficultyName.toUpperCase()}`;
    else if (best) note = `BEST (${r.difficultyName.toUpperCase()}): ${best.score}`;
    this.scoreNote.textContent = note;
    this.seedField.value = r.seedLabel;
    this.copyStatus.textContent = '';
    const stats: [string, string][] = [
      ['OUTCOME', r.victory ? 'VICTORY' : 'DEFEAT'],
      ['DIFFICULTY', r.difficultyName.toUpperCase()],
      ['HEARTS HARVESTED', `${r.hearts}/3`],
      ['ACTIVE TIME', formatClock(r.activeSeconds)],
      ['WORLDS VISITED', `${r.worldsVisited}/7`],
      ['CRYSTALS MINED', String(r.crystalsMined)],
      ['MYCELITE EARNED', `${r.currencyEarned} M`],
      ['MYCELITE SPENT', `${r.currencySpent} M`],
      ['WILDLIFE KILLED', String(r.kills)],
      ['DAMAGE DEALT', String(r.damageDealt)],
      ['DAMAGE RECEIVED', String(r.damageReceived)],
      ['ACCURACY', formatAccuracy(r.accuracy)],
    ];
    this.grid.replaceChildren(...stats.map(([k, v]) => el('div', { className: 'results-stat' }, [el('span', { text: k }), el('b', { text: v })])));
    const kl = killLines(r);
    this.kills.replaceChildren(...(kl.length ? kl.map((k) => el('li', {}, [el('span', { text: k.name }), el('b', { text: String(k.count) })])) : [el('li', { className: 'muted', text: 'None' })]));
    this.upgrades.replaceChildren(...(r.upgrades.length ? r.upgrades.map((u) => el('li', {}, [el('span', { text: u.name }), el('b', { text: u.rank > 1 ? `R${u.rank} · ${u.cost} M` : `${u.cost} M` })])) : [el('li', { className: 'muted', text: 'None' })]));
    this.history.replaceChildren(...(history.length ? history.map((h) => el('li', { className: h.victory ? 'win' : 'loss' }, [el('span', { text: `${h.victory ? 'VICTORY' : 'DEFEAT'} · ${h.difficulty.toUpperCase()} · ${h.hearts}/3` }), el('b', { text: String(h.score) })])) : [el('li', { className: 'muted', text: persistent ? 'No saved contracts yet' : 'Scores are not saved (storage unavailable)' })]));
    this.shown = Object.fromEntries([...stats, ['SCORE', String(r.score)], ['NOTE', note], ['SEED', r.seedLabel], ['TITLE', this.title.textContent ?? '']]);
    this.shown.KILLS_BY_SPECIES = kl.map((k) => `${k.name}:${k.count}`).join(',');
    this.shown.UPGRADES = r.upgrades.map((u) => u.name).join(',');
  }

  /** Copy Seed: clipboard when available; otherwise select the text for manual copy. */
  async copySeed(): Promise<boolean> {
    const text = this.seedField.value;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        this.copyStatus.textContent = 'COPIED';
        return true;
      }
    } catch {
      /* fall through to selection */
    }
    this.seedField.focus();
    this.seedField.select();
    this.copyStatus.textContent = 'SELECTED — PRESS CTRL+C';
    return false;
  }
}
