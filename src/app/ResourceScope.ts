/**
 * Ownership scope for disposable resources (spec §14.3). Everything a run creates — entities,
 * DOM listeners, timers, bus subscriptions, GPU resources — is registered here and released in
 * reverse order by a single idempotent `dispose()`.
 */

export interface Disposable {
  dispose(): void;
}

export type Teardown = Disposable | (() => void);

/** Something with a `destroy()` method, e.g. a PlayCanvas Entity, Mesh or Material. */
export interface Destroyable {
  destroy(): void;
}

/** Live counters used by diagnostics/test hooks to prove there is no listener growth. */
export const scopeStats = {
  liveScopes: 0,
  liveDomListeners: 0,
  liveTimers: 0,
};

export class ResourceScope implements Disposable {
  private items: Teardown[] = [];
  private disposed = false;
  private readonly children = new Set<ResourceScope>();

  constructor(readonly name = 'scope') {
    scopeStats.liveScopes++;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  get size(): number {
    return this.items.length;
  }

  private assertLive(): void {
    if (this.disposed) throw new Error(`ResourceScope "${this.name}" used after dispose`);
  }

  /** Register a teardown; returns the argument for chaining. */
  add<T extends Teardown>(item: T): T {
    this.assertLive();
    this.items.push(item);
    return item;
  }

  /** Register an object destroyed with `.destroy()` (entities, meshes, materials...). */
  own<T extends Destroyable>(obj: T): T {
    this.add(() => obj.destroy());
    return obj;
  }

  /** Add a DOM (or any EventTarget) listener that is removed on dispose. */
  listen<K extends keyof WindowEventMap>(target: Window, type: K, handler: (ev: WindowEventMap[K]) => void, options?: AddEventListenerOptions): Disposable;
  listen<K extends keyof DocumentEventMap>(target: Document, type: K, handler: (ev: DocumentEventMap[K]) => void, options?: AddEventListenerOptions): Disposable;
  listen<K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, handler: (ev: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions): Disposable;
  listen(target: EventTarget, type: string, handler: (ev: Event) => void, options?: AddEventListenerOptions): Disposable;
  listen(target: EventTarget, type: string, handler: (ev: never) => void, options?: AddEventListenerOptions): Disposable {
    this.assertLive();
    const fn = handler as unknown as EventListener;
    target.addEventListener(type, fn, options);
    scopeStats.liveDomListeners++;
    let active = true;
    const d: Disposable = {
      dispose: () => {
        if (!active) return;
        active = false;
        target.removeEventListener(type, fn, options);
        scopeStats.liveDomListeners--;
      },
    };
    this.items.push(d);
    return d;
  }

  /** setTimeout that is cleared on dispose. */
  timeout(fn: () => void, ms: number): Disposable {
    this.assertLive();
    let active = true;
    scopeStats.liveTimers++;
    const id = setTimeout(() => {
      if (!active) return;
      active = false;
      scopeStats.liveTimers--;
      fn();
    }, ms);
    const d: Disposable = {
      dispose: () => {
        if (!active) return;
        active = false;
        scopeStats.liveTimers--;
        clearTimeout(id);
      },
    };
    this.items.push(d);
    return d;
  }

  /** Create a child scope disposed together with (and before) this scope's remaining items. */
  child(name: string): ResourceScope {
    this.assertLive();
    const c = new ResourceScope(name);
    this.children.add(c);
    this.items.push({
      dispose: () => {
        this.children.delete(c);
        c.dispose();
      },
    });
    return c;
  }

  /**
   * Dispose every registered item in reverse registration order. Errors are collected and
   * rethrown after all items have been released, so one failure cannot leak the rest.
   */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    scopeStats.liveScopes--;
    const items = this.items;
    this.items = [];
    const errors: unknown[] = [];
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      try {
        if (typeof item === 'function') item();
        else item?.dispose();
      } catch (err) {
        errors.push(err);
      }
    }
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) throw new AggregateError(errors, `ResourceScope "${this.name}" dispose errors`);
  }
}
