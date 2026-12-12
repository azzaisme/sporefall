/**
 * HUD notification queue (spec §11.3 "queue notifications by priority, max two visible";
 * "objective/extraction overrides tutorial hints"; §11.5 "subtitles/system messages" setting).
 *
 * Every transient top-centre message goes through here — narrative system messages, the global
 * response banner, travel warnings / arrivals, nearest-heart guidance and tutorial notes — so they
 * can never stack on top of each other. At most two are visible, highest priority first; the rest
 * wait (bounded) for a free slot. Re-pushing the same key refreshes it instead of duplicating.
 *
 * Settings gate whole classes of message, never objective-critical information:
 *  - `systemMessages` off hides narrative/system lines (story, tier explanation, arrival notes); the
 *    objective block, the GLOBAL RESPONSE line and warnings stay;
 *  - `hints` off hides guidance and tutorial notes.
 * The queue model is DOM-free (`NoticeQueue`, unit-tested); `NotificationCenter` renders it.
 */
import { el } from './dom';

export type NoticeKind = 'objective' | 'warn' | 'story' | 'tier' | 'info' | 'guide' | 'tutorial';

/** Higher wins a slot. Objective/extraction > warnings > narrative > tier > info > guidance > tutorial. */
export const NOTICE_PRIORITY: Readonly<Record<NoticeKind, number>> = { objective: 100, warn: 90, story: 80, tier: 70, info: 40, guide: 30, tutorial: 20 };
/** Classes governed by the "Subtitles / system messages" setting. */
const SYSTEM_KINDS: ReadonlySet<NoticeKind> = new Set(['story', 'tier', 'info']);
/** Classes governed by the "Hints" setting. */
const HINT_KINDS: ReadonlySet<NoticeKind> = new Set(['guide', 'tutorial']);
export const MAX_VISIBLE_NOTICES = 2;

export interface NoticeInput {
  /** Identity for refresh/dedupe (defaults to kind + text). */
  readonly key?: string;
  readonly kind: NoticeKind;
  readonly text: string;
  /** Optional heading line (tier banner title, story tag). */
  readonly title?: string;
  /** Seconds visible once shown. */
  readonly life?: number;
  /** Seconds it may wait for a slot before being dropped (stale guidance is worse than none). */
  readonly maxWait?: number;
}

export interface Notice {
  readonly key: string;
  readonly kind: NoticeKind;
  text: string;
  title: string;
  readonly priority: number;
  readonly seq: number;
  life: number;
  maxWait: number;
  /** Seconds shown (only advances while visible). */
  age: number;
  /** Seconds queued without a slot. */
  waited: number;
  shown: boolean;
}

const DEFAULT_LIFE: Readonly<Record<NoticeKind, number>> = { objective: 5, warn: 4, story: 6.5, tier: 6.8, info: 3, guide: 8, tutorial: 5 };
const DEFAULT_WAIT: Readonly<Record<NoticeKind, number>> = { objective: 30, warn: 6, story: 25, tier: 20, info: 3, guide: 10, tutorial: 4 };

export class NoticeQueue {
  private items: Notice[] = [];
  private seq = 0;
  systemMessages = true;
  hints = true;
  /** Total pushes rejected by a setting (diagnostics / tests). */
  filtered = 0;

  allowed(kind: NoticeKind): boolean {
    if (SYSTEM_KINDS.has(kind) && !this.systemMessages) return false;
    if (HINT_KINDS.has(kind) && !this.hints) return false;
    return true;
  }

  push(n: NoticeInput): boolean {
    if (!this.allowed(n.kind)) {
      this.filtered++;
      return false;
    }
    const key = n.key ?? `${n.kind}:${n.text}`;
    const existing = this.items.find((q) => q.key === key);
    if (existing) {
      existing.text = n.text;
      existing.title = n.title ?? existing.title;
      // Refresh: a visible notice restarts its fade-out window, a queued one keeps its place.
      if (existing.shown) existing.age = Math.min(existing.age, 0.4);
      else existing.waited = 0;
      return true;
    }
    this.items.push({
      key, kind: n.kind, text: n.text, title: n.title ?? '', priority: NOTICE_PRIORITY[n.kind], seq: this.seq++,
      life: n.life ?? DEFAULT_LIFE[n.kind], maxWait: n.maxWait ?? DEFAULT_WAIT[n.kind], age: 0, waited: 0, shown: false,
    });
    return true;
  }

  /** Drop every notice of a kind (e.g. tutorial notes once an objective takes over). */
  clearKind(kind: NoticeKind): void {
    this.items = this.items.filter((q) => q.kind !== kind);
  }

  clear(): void {
    this.items.length = 0;
  }

  /** Advance time; returns the visible notices (≤ 2, highest priority first). */
  update(dt: number): readonly Notice[] {
    // Settings may have changed since a notice was queued.
    this.items = this.items.filter((q) => this.allowed(q.kind));
    const visible = this.visible();
    for (const q of this.items) {
      if (visible.includes(q)) {
        q.shown = true;
        q.age += dt;
      } else {
        // Queued, or pre-empted by something more important: it may resume later (its shown time
        // paused) but only within its wait window — stale arrivals/guidance are dropped.
        q.waited += dt;
      }
    }
    this.items = this.items.filter((q) => q.age < q.life && q.waited < q.maxWait);
    return this.visible();
  }

  /** Highest priority first; among equals the earlier one keeps its slot (no flicker). */
  visible(): Notice[] {
    return [...this.items].sort((a, b) => b.priority - a.priority || a.seq - b.seq).slice(0, MAX_VISIBLE_NOTICES);
  }

  get size(): number {
    return this.items.length;
  }

  /** Visible notice of a kind (snapshot helpers). */
  shownOf(kind: NoticeKind): Notice | null {
    return this.visible().find((q) => q.kind === kind) ?? null;
  }
}

/** DOM view: two fixed slots stacked in normal flow (never overlapping). */
export class NotificationCenter {
  readonly root: HTMLElement;
  readonly queue = new NoticeQueue();
  private readonly slots: { node: HTMLElement; title: HTMLElement; text: HTMLElement }[] = [];
  reducedMotion = false;
  /** Visible notices after the last frame (tests / diagnostics). */
  shown: { kind: NoticeKind; title: string; text: string }[] = [];

  constructor() {
    this.root = el('div', { className: 'hud-notices', attrs: { role: 'status', 'aria-live': 'polite' } });
    for (let i = 0; i < MAX_VISIBLE_NOTICES; i++) {
      const title = el('div', { className: 'notice-title', text: '' });
      const text = el('div', { className: 'notice-text', text: '' });
      const node = el('div', { className: 'notice' }, [title, text]);
      node.hidden = true;
      this.root.append(node);
      this.slots.push({ node, title, text });
    }
  }

  push(n: NoticeInput): boolean {
    return this.queue.push(n);
  }

  frame(dt: number): void {
    const vis = this.queue.update(dt);
    this.shown = vis.map((q) => ({ kind: q.kind, title: q.title, text: q.text }));
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]!;
      const q = vis[i];
      if (!q) {
        if (!s.node.hidden) s.node.hidden = true;
        continue;
      }
      s.node.hidden = false;
      const cls = `notice notice-${q.kind}`;
      if (s.node.className !== cls) s.node.className = cls;
      s.node.dataset.key = q.key;
      if (s.title.textContent !== q.title) s.title.textContent = q.title;
      s.title.hidden = !q.title;
      if (s.text.textContent !== q.text) s.text.textContent = q.text;
      // Gentle fade in/out (no flashing); reduced motion: on/off only.
      const fadeIn = this.reducedMotion ? 1 : Math.min(1, q.age / 0.3);
      const fadeOut = this.reducedMotion ? (q.age < q.life ? 1 : 0) : Math.min(1, Math.max(0, (q.life - q.age) / 0.6));
      s.node.style.opacity = Math.min(fadeIn, fadeOut).toFixed(2);
    }
  }

  text(kind: NoticeKind): string {
    return this.shown.find((q) => q.kind === kind)?.text ?? '';
  }
}
