/**
 * Entry point: capability check, then create the persistent GameApp, UI and diagnostics.
 */
import './ui/styles.css';
import { checkCapabilities } from './capability';
import { GameApp } from './app/GameApp';
import { UIManager } from './ui/UIManager';
import { Diagnostics } from './debug/Diagnostics';
import { el, button } from './ui/dom';
import { Bench, isBench } from './debug/Bench';

function showUnsupported(mount: HTMLElement, title: string, message: string, steps: readonly string[]): void {
  const retry = button('RETRY', 'reload', { className: 'btn btn-primary' });
  retry.addEventListener('click', () => window.location.reload());
  mount.append(el('section', { className: 'screen screen-center panel menu unsupported', attrs: { role: 'alert' } }, [
    el('div', { className: 'wordmark', text: 'SPOREFALL' }),
    el('h2', { text: title }),
    el('p', { text: message }),
    el('ol', { className: 'unsupported-steps' }, steps.map((t) => el('li', { text: t }))),
    retry,
  ]));
  retry.focus();
  document.documentElement.dataset.phase = 'unsupported';
}

function boot(): void {
  const mount = document.getElementById('app');
  const canvas = document.getElementById('game-canvas');
  if (!mount || !(canvas instanceof HTMLCanvasElement)) throw new Error('index.html is missing #app or #game-canvas');

  const cap = checkCapabilities();
  if (!cap.ok) {
    canvas.remove();
    showUnsupported(mount, cap.title, cap.message, cap.steps);
    return;
  }

  let failStageOnce: string | null = null;
  if (__SPOREFALL_TEST_HOOKS__) {
    failStageOnce = new URLSearchParams(window.location.search).get('failStage');
  }

  const game = new GameApp(canvas, { failStageOnce, debugRun: __SPOREFALL_TEST_HOOKS__ });
  const ui = new UIManager(game, mount, game.scope);
  const diagnostics = new Diagnostics(mount, game.scope);
  game.view = ui;
  game.diagnostics = diagnostics;

  if (__SPOREFALL_TEST_HOOKS__) {
    void import('./debug/TestHooks').then((m) => m.installTestHooks(game, () => diagnostics.isVisible, ui));
  }

  if (isBench()) new Bench(game, mount);

  void game.load();
}

boot();
