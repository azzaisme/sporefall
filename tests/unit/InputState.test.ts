import { describe, expect, it } from 'vitest';
import { InputState, MAX_MOUSE_EVENT_DELTA, codeLabel } from '../../src/app/InputState';

function captured(): InputState {
  const s = new InputState();
  s.setCaptured(true);
  return s;
}

describe('InputState (U16 key reset / §14.4 edges)', () => {
  it('ignores game input while not captured', () => {
    const s = new InputState();
    s.keyDown('KeyW');
    s.mouseDown(0);
    s.mouseMove(10, 10);
    s.wheel(1);
    const snap = s.consumeTick();
    expect(snap.held.size).toBe(0);
    expect(snap.pressed.size).toBe(0);
    expect(snap.lookX).toBe(0);
  });

  it('delivers press edges exactly once and holds while down', () => {
    const s = captured();
    s.keyDown('Space');
    const a = s.consumeTick();
    expect(a.pressed.has('jump')).toBe(true);
    expect(a.held.has('jump')).toBe(true);
    const b = s.consumeTick();
    expect(b.pressed.has('jump')).toBe(false);
    expect(b.held.has('jump')).toBe(true);
    s.keyUp('Space');
    const c = s.consumeTick();
    expect(c.released.has('jump')).toBe(true);
    expect(c.held.has('jump')).toBe(false);
    expect(s.consumeTick().released.size).toBe(0);
  });

  it('keeps a quick tap (press + release before the tick)', () => {
    const s = captured();
    s.keyDown('KeyE');
    s.keyUp('KeyE');
    const snap = s.consumeTick();
    expect(snap.pressed.has('interact')).toBe(true);
    expect(snap.released.has('interact')).toBe(true);
    expect(snap.held.has('interact')).toBe(false);
    expect(snap.down('interact')).toBe(true);
  });

  it('ignores key auto-repeat', () => {
    const s = captured();
    s.keyDown('KeyR');
    s.consumeTick();
    s.keyDown('KeyR', true);
    expect(s.consumeTick().pressed.has('reload')).toBe(false);
  });

  it('accumulates mouse deltas and delivers them once', () => {
    const s = captured();
    s.mouseMove(3, -2);
    s.mouseMove(4, 1);
    const a = s.consumeTick();
    expect([a.lookX, a.lookY]).toEqual([7, -1]);
    const b = s.consumeTick();
    expect([b.lookX, b.lookY]).toEqual([0, 0]);
  });

  it('caps single mouse event spikes and ignores non-finite deltas', () => {
    const s = captured();
    s.mouseMove(10000, -10000);
    s.mouseMove(Number.NaN, 5);
    const a = s.consumeTick();
    expect(a.lookX).toBe(MAX_MOUSE_EVENT_DELTA);
    expect(a.lookY).toBe(-MAX_MOUSE_EVENT_DELTA);
  });

  it('does not fire on the click that acquires capture', () => {
    const s = new InputState();
    s.mouseDown(0); // click on "Resume" / canvas while not captured
    s.setCaptured(true); // lock granted while button still down
    expect(s.consumeTick().pressed.has('fire')).toBe(false);
    s.mouseUp(0); // release of the acquiring click
    const after = s.consumeTick();
    expect(after.released.has('fire')).toBe(false);
    expect(after.held.has('fire')).toBe(false);
    expect(s.suppressedClicks).toBe(1);
    s.mouseDown(0); // the next real click fires
    expect(s.consumeTick().pressed.has('fire')).toBe(true);
  });

  it('clears held keys, edges and deltas on blur (clearAll) and capture loss', () => {
    const s = captured();
    s.keyDown('KeyW');
    s.mouseDown(2);
    s.mouseMove(5, 5);
    s.clearAll();
    const a = s.consumeTick();
    expect(a.held.size).toBe(0);
    expect(a.pressed.size).toBe(0);
    expect(a.lookX).toBe(0);
    // A key held through the blur does not come back as held.
    s.keyDown('KeyD');
    s.setCaptured(false);
    expect(s.consumeTick().held.size).toBe(0);
    expect(s.heldCount).toBe(0);
  });

  it('multiple codes bound to one action produce one edge', () => {
    const s = captured();
    s.keyDown('ShiftLeft');
    s.keyDown('ShiftRight');
    const a = s.consumeTick();
    expect(a.pressed.has('sprint')).toBe(true);
    s.keyUp('ShiftLeft');
    const b = s.consumeTick();
    expect(b.released.has('sprint')).toBe(false);
    expect(b.held.has('sprint')).toBe(true);
    s.keyUp('ShiftRight');
    expect(s.consumeTick().released.has('sprint')).toBe(true);
  });

  it('wheel produces weapon-cycle edges', () => {
    const s = captured();
    s.wheel(120);
    s.wheel(-120);
    const a = s.consumeTick();
    expect(a.pressed.has('weaponNext')).toBe(true);
    expect(a.pressed.has('weaponPrev')).toBe(true);
    expect(a.held.has('weaponNext')).toBe(false);
  });

  it('rebinding clears state and changes mapping', () => {
    const s = captured();
    s.keyDown('KeyW');
    s.setBindings({ ...s.getBindings(), moveForward: ['ArrowUp'] });
    expect(s.consumeTick().held.size).toBe(0);
    s.keyDown('ArrowUp');
    expect(s.consumeTick().held.has('moveForward')).toBe(true);
    expect(s.isBound('KeyW')).toBe(false);
  });

  it('labels codes for hints', () => {
    expect(codeLabel('KeyQ')).toBe('Q');
    expect(codeLabel('Digit2')).toBe('2');
    expect(codeLabel('Mouse2')).toBe('RMB');
    expect(codeLabel('ShiftLeft')).toBe('Shift');
  });
});
