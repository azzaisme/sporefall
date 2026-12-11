import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/app/EventBus';
import { ResourceScope, scopeStats } from '../../src/app/ResourceScope';

interface Ev {
  ping: number;
  pong: string;
}

describe('EventBus (U16)', () => {
  it('delivers typed events and unsubscribes', () => {
    const bus = new EventBus<Ev>();
    const got: number[] = [];
    const sub = bus.on('ping', (n) => got.push(n));
    bus.emit('ping', 1);
    sub.dispose();
    sub.dispose(); // idempotent
    bus.emit('ping', 2);
    expect(got).toEqual([1]);
    expect(bus.listenerCount()).toBe(0);
  });

  it('scopes remove all their subscriptions and block stale emits', () => {
    const bus = new EventBus<Ev>();
    const scope = bus.scope();
    let calls = 0;
    scope.on('ping', () => calls++);
    scope.on('pong', () => calls++);
    bus.on('ping', () => calls++);
    expect(bus.listenerCount()).toBe(3);
    scope.dispose();
    expect(bus.listenerCount()).toBe(1);
    bus.emit('ping', 0);
    bus.emit('pong', '');
    expect(calls).toBe(1);
    scope.emit('ping', 0); // emitting through a disposed scope is a no-op
    expect(calls).toBe(1);
    expect(() => scope.on('ping', () => {})).toThrow();
  });

  it('handlers removed during emit are not called', () => {
    const bus = new EventBus<Ev>();
    const order: string[] = [];
    const b = { dispose: () => {} };
    bus.on('ping', () => {
      order.push('a');
      b.dispose();
    });
    const realB = bus.on('ping', () => order.push('b'));
    b.dispose = () => realB.dispose();
    bus.emit('ping', 0);
    expect(order).toEqual(['a']);
  });

  it('once fires a single time', () => {
    const bus = new EventBus<Ev>();
    let n = 0;
    bus.once('pong', () => n++);
    bus.emit('pong', 'x');
    bus.emit('pong', 'y');
    expect(n).toBe(1);
    expect(bus.listenerCount('pong')).toBe(0);
  });
});

describe('ResourceScope (U16)', () => {
  it('disposes in reverse order exactly once', () => {
    const order: number[] = [];
    const s = new ResourceScope('t');
    s.add(() => order.push(1));
    s.add({ dispose: () => order.push(2) });
    s.own({ destroy: () => order.push(3) });
    s.dispose();
    s.dispose();
    expect(order).toEqual([3, 2, 1]);
    expect(s.isDisposed).toBe(true);
    expect(() => s.add(() => {})).toThrow();
  });

  it('removes DOM-style listeners and tracks the live count', () => {
    const before = scopeStats.liveDomListeners;
    const target = new EventTarget();
    const s = new ResourceScope('dom');
    let hits = 0;
    s.listen(target, 'ping', () => hits++);
    s.listen(target, 'ping', () => hits++);
    expect(scopeStats.liveDomListeners).toBe(before + 2);
    target.dispatchEvent(new Event('ping'));
    expect(hits).toBe(2);
    s.dispose();
    expect(scopeStats.liveDomListeners).toBe(before);
    target.dispatchEvent(new Event('ping'));
    expect(hits).toBe(2);
  });

  it('child scopes are disposed with their parent', () => {
    const order: string[] = [];
    const parent = new ResourceScope('p');
    parent.add(() => order.push('parent-item'));
    const child = parent.child('c');
    child.add(() => order.push('child-item'));
    parent.dispose();
    expect(child.isDisposed).toBe(true);
    expect(order).toEqual(['child-item', 'parent-item']);
  });

  it('clears timers on dispose', async () => {
    const s = new ResourceScope('timers');
    let fired = false;
    s.timeout(() => { fired = true; }, 5);
    const live = scopeStats.liveTimers;
    s.dispose();
    expect(scopeStats.liveTimers).toBe(live - 1);
    await new Promise((r) => setTimeout(r, 20));
    expect(fired).toBe(false);
  });

  it('releases everything even if one teardown throws', () => {
    const s = new ResourceScope('err');
    let released = 0;
    s.add(() => released++);
    s.add(() => { throw new Error('boom'); });
    s.add(() => released++);
    expect(() => s.dispose()).toThrow('boom');
    expect(released).toBe(2);
  });

  it('live scope counter returns to baseline', () => {
    const base = scopeStats.liveScopes;
    const scopes = Array.from({ length: 10 }, (_, i) => new ResourceScope(`s${i}`));
    expect(scopeStats.liveScopes).toBe(base + 10);
    scopes.forEach((s) => s.dispose());
    expect(scopeStats.liveScopes).toBe(base);
  });
});
