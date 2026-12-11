import { describe, expect, it } from 'vitest';
import { PhaseMachine, type GamePhase } from '../../src/app/PhaseMachine';

function at(...path: GamePhase[]): PhaseMachine {
  const m = new PhaseMachine();
  for (const p of path) expect(m.transition(p)).toBe(true);
  return m;
}

describe('PhaseMachine guards (U16)', () => {
  it('follows the mandatory happy path', () => {
    const m = at('loading', 'title', 'briefing', 'playing', 'extraction', 'escape', 'victory');
    expect(m.phase).toBe('victory');
    expect(m.rejected).toBe(0);
  });

  it('rejects illegal transitions and counts them', () => {
    const m = new PhaseMachine();
    expect(m.transition('playing')).toBe(false);
    expect(m.transition('title')).toBe(false);
    expect(m.phase).toBe('boot');
    expect(m.rejected).toBe(2);
    const t = at('loading', 'title');
    expect(t.transition('victory')).toBe(false);
    expect(t.transition('extraction')).toBe(false);
    const p = at('loading', 'title', 'briefing', 'playing');
    expect(p.transition('victory')).toBe(false);
    expect(p.transition('escape')).toBe(false);
  });

  it('defeat only from playing or extraction', () => {
    expect(at('loading', 'title', 'briefing', 'playing').transition('defeat')).toBe(true);
    expect(at('loading', 'title', 'briefing', 'playing', 'extraction').transition('defeat')).toBe(true);
    expect(at('loading', 'title', 'briefing', 'playing', 'extraction', 'escape').transition('defeat')).toBe(false);
    expect(at('loading', 'title', 'briefing').transition('defeat')).toBe(false);
  });

  it('error is reachable from any phase except itself, and only leads to loading', () => {
    const m = at('loading', 'title', 'briefing', 'playing');
    expect(m.transition('error')).toBe(true);
    expect(m.transition('error')).toBe(false);
    expect(m.transition('title')).toBe(false);
    expect(m.transition('loading')).toBe(true);
  });

  it('restart is a playing → playing transition that notifies listeners', () => {
    const m = at('loading', 'title', 'briefing', 'playing');
    const seen: string[] = [];
    m.onPhase((c) => seen.push(`${c.from}>${c.to}`));
    expect(m.transition('playing')).toBe(true);
    expect(seen).toEqual(['playing>playing']);
  });

  it('pause/upgrades/map overlays only during active play', () => {
    const t = at('loading', 'title');
    expect(t.openOverlay('pause')).toBe(false);
    expect(t.openOverlay('map')).toBe(false);
    expect(t.openOverlay('upgrades')).toBe(false);
    expect(t.overlay).toBe('none');
    const p = at('loading', 'title', 'briefing', 'playing');
    expect(p.openOverlay('pause')).toBe(true);
    expect(p.simulationAllowed).toBe(false);
    expect(p.openOverlay('pause')).toBe(false); // already open
    const b = at('loading', 'title', 'briefing');
    expect(b.openOverlay('pause')).toBe(false);
    expect(b.simulationAllowed).toBe(false);
  });

  it('sub-overlays return to their parent overlay', () => {
    const p = at('loading', 'title', 'briefing', 'playing');
    p.openOverlay('pause');
    expect(p.openOverlay('settings')).toBe(true);
    expect(p.parentOverlay).toBe('pause');
    expect(p.closeOverlay()).toBe(true);
    expect(p.overlay).toBe('pause');
    expect(p.openOverlay('howTo')).toBe(true);
    expect(p.openOverlay('settings')).toBe(false); // no settings on top of howTo
    p.closeOverlay();
    p.closeOverlay();
    expect(p.overlay).toBe('none');
    expect(p.simulationAllowed).toBe(true);
  });

  it('credits/newRun only on the title; pause replaces map', () => {
    const t = at('loading', 'title');
    expect(t.openOverlay('newRun')).toBe(true);
    expect(t.openOverlay('credits')).toBe(false);
    t.closeOverlay();
    expect(t.openOverlay('credits')).toBe(true);
    const p = at('loading', 'title', 'briefing', 'playing');
    expect(p.openOverlay('credits')).toBe(false);
    expect(p.openOverlay('map')).toBe(true);
    expect(p.openOverlay('pause')).toBe(true);
    p.closeOverlay();
    expect(p.overlay).toBe('none');
  });

  it('phase changes clear overlays', () => {
    const p = at('loading', 'title', 'briefing', 'playing');
    p.openOverlay('pause');
    p.openOverlay('settings');
    const overlays: string[] = [];
    p.onOverlay((c) => overlays.push(c.to));
    p.transition('title');
    expect(p.overlay).toBe('none');
    expect(p.parentOverlay).toBe('none');
    expect(overlays).toEqual(['none']);
  });

  it('listener unsubscribe works', () => {
    const m = new PhaseMachine();
    let n = 0;
    const off = m.onPhase(() => n++);
    m.transition('loading');
    off();
    m.transition('title');
    expect(n).toBe(1);
  });
});
