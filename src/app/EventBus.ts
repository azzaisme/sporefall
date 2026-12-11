/**
 * Typed, scoped event bus (spec §14.3). A scope owns every subscription it creates; disposing the
 * scope removes them all, so callbacks can never reach a torn-down run session.
 */
import type { Disposable } from './ResourceScope';

export type EventMap = object;
type Handler<T> = (payload: T) => void;

export class EventBus<E extends EventMap> {
  private readonly handlers = new Map<keyof E, Set<Handler<never>>>();
  private emitting = 0;

  on<K extends keyof E>(name: K, handler: Handler<E[K]>): Disposable {
    let set = this.handlers.get(name);
    if (!set) {
      set = new Set();
      this.handlers.set(name, set);
    }
    const stored = handler as Handler<never>;
    set.add(stored);
    let active = true;
    return {
      dispose: () => {
        if (!active) return;
        active = false;
        const current = this.handlers.get(name);
        if (current) {
          current.delete(stored);
          if (current.size === 0) this.handlers.delete(name);
        }
      },
    };
  }

  once<K extends keyof E>(name: K, handler: Handler<E[K]>): Disposable {
    const sub = this.on(name, (payload) => {
      sub.dispose();
      handler(payload);
    });
    return sub;
  }

  /** Emit synchronously. Handlers removed during emission are not called afterwards. */
  emit<K extends keyof E>(name: K, payload: E[K]): void {
    const set = this.handlers.get(name);
    if (!set || set.size === 0) return;
    this.emitting++;
    try {
      for (const handler of [...set]) {
        if (set.has(handler)) (handler as Handler<E[K]>)(payload);
      }
    } finally {
      this.emitting--;
    }
  }

  /** Create a scope whose subscriptions are all removed by `scope.dispose()`. */
  scope(): EventScope<E> {
    return new EventScope(this);
  }

  listenerCount(name?: keyof E): number {
    if (name !== undefined) return this.handlers.get(name)?.size ?? 0;
    let total = 0;
    for (const set of this.handlers.values()) total += set.size;
    return total;
  }

  get isEmitting(): boolean {
    return this.emitting > 0;
  }
}

export class EventScope<E extends EventMap> implements Disposable {
  private subs: Disposable[] = [];
  private disposed = false;

  constructor(private readonly bus: EventBus<E>) {}

  on<K extends keyof E>(name: K, handler: Handler<E[K]>): Disposable {
    if (this.disposed) throw new Error('EventScope.on after dispose');
    const sub = this.bus.on(name, handler);
    this.subs.push(sub);
    return sub;
  }

  emit<K extends keyof E>(name: K, payload: E[K]): void {
    if (this.disposed) return;
    this.bus.emit(name, payload);
  }

  get size(): number {
    return this.subs.length;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const subs = this.subs;
    this.subs = [];
    for (const sub of subs) sub.dispose();
  }
}
