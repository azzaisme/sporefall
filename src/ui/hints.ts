/**
 * Contextual first-minute hints (spec §11.1, basic level for chunk 04): driven by what the player is
 * actually doing, labelled with the CURRENT bindings, non-blocking, disabled by the Hints setting.
 *  - aiming at a deposit inside beam range and not mining → `HOLD RMB — EXTRACT` (until 2 depleted)
 *  - aiming at a deposit beyond beam range → `LMB — FIRE` (until 40 shots fired)
 *  - magazine ≤ 25 % (not reloading) → `R — RELOAD` (until 2 manual reloads; always when empty)
 *  - first Skitter has emerged and is hunting (intro creature, or any creature before the player
 *    has landed 3 hits on wildlife) → `LMB — FIRE` (§11.1 first-contact beat)
 * Chunk 13: `ui/Tutorial.ts` (the onboarding director) calls this for the contextual beats.
 */
import { codeLabel, type Action, type Bindings } from '../app/InputState';
import type { GameplayState, HintCounters } from '../app/Gameplay';

export type HintId = 'extract' | 'fire' | 'reload' | 'move';

export interface Hint {
  readonly id: HintId;
  readonly text: string;
}

export function bindingLabel(bindings: Bindings, action: Action): string {
  const code = bindings[action][0];
  return code ? codeLabel(code).toUpperCase() : '—';
}

/**
 * `learned` (chunk 13 onboarding director): beats learned in an earlier contract stay quiet; an
 * empty magazine still always shows the reload key.
 */
export function computeHint(s: GameplayState, c: HintCounters, bindings: Bindings, learned: (id: HintId) => boolean = () => false): Hint | null {
  const w = s.weapon;
  if (!w.reloading && !w.swapping && w.ammo <= Math.floor(w.magazine * 0.25) && (w.ammo === 0 || (c.manualReloads < 2 && !learned('reload')))) {
    return { id: 'reload', text: `${bindingLabel(bindings, 'reload')} — RELOAD` };
  }
  if (c.enemyHits < 3 && !learned('fire') && !s.mining.active) {
    const hunting = s.enemies.some((e) => e.aggro && e.state !== 'spawn' && e.state !== 'death' && (e.intro || e.los) && e.distance < 30);
    if (hunting) return { id: 'fire', text: `${bindingLabel(bindings, 'fire')} — FIRE` };
  }
  const a = s.aim;
  if (a.targetKind === 'deposit' && !s.mining.active && !learned('extract')) {
    if (a.inMiningRange && c.depositsDepleted < 2) return { id: 'extract', text: `HOLD ${bindingLabel(bindings, 'mine')} — EXTRACT` };
    if (!a.inMiningRange && c.shotsFired < 40) return { id: 'fire', text: `${bindingLabel(bindings, 'fire')} — FIRE` };
  }
  return null;
}
