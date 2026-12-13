/**
 * Key-cap prompt chips (chunk 16b): renders `KEY — ACTION` text (the format every prompt / hint
 * already uses, built from the LIVE bindings) as `[KEY] ACTION` with a drawn key cap, like the
 * reference's `[E] Mine Mycelite`. The text content is unchanged — the ` — ` separator stays in
 * the DOM as visually-hidden text — so screen readers, tests and diagnostics read the same string.
 *
 *  - Segments are split on ` · ` (e.g. `WASD — MOVE · MOUSE — LOOK · SPACE — JUMP`).
 *  - A leading `HOLD ` stays as a small word before the cap (`HOLD [RMB] EXTRACT`).
 *  - Text without ` — ` is shown as-is (e.g. `LAUNCH LOCKED`).
 */
import { el } from './dom';

const SEP = ' — ';
const SEG = ' · ';

/** Parsed segment: optional HOLD prefix, key label, action label (key null = plain text). */
export interface KeySegment {
  readonly hold: boolean;
  readonly key: string | null;
  readonly label: string;
}

export function parseKeyText(text: string): KeySegment[] {
  return text.split(SEG).map((seg) => {
    const i = seg.indexOf(SEP);
    if (i <= 0) return { hold: false, key: null, label: seg };
    let key = seg.slice(0, i);
    const hold = key.startsWith('HOLD ');
    if (hold) key = key.slice(5);
    // Long "keys" are not key labels (e.g. sentences that use an em dash): keep plain text.
    if (key.length > 9 || key.length === 0) return { hold: false, key: null, label: seg };
    return { hold, key, label: seg.slice(i + SEP.length) };
  });
}

const shown = new WeakMap<HTMLElement, string>();

/** Fill `node` with key-cap chips for `text` (no-op when unchanged). */
export function setKeyText(node: HTMLElement, text: string): void {
  if (shown.get(node) === text && node.textContent === text) return;
  shown.set(node, text);
  const parts: Node[] = [];
  parseKeyText(text).forEach((s, i) => {
    if (i > 0) parts.push(el('span', { className: 'kc-dot', text: SEG }));
    if (!s.key) {
      parts.push(el('span', { className: 'kc-label', text: s.label }));
      return;
    }
    if (s.hold) parts.push(el('span', { className: 'kc-hold', text: 'HOLD' }), document.createTextNode(' '));
    parts.push(el('kbd', { className: 'keycap', text: s.key }), el('span', { className: 'visually-hidden', text: SEP }), el('span', { className: 'kc-label', text: s.label }));
  });
  node.replaceChildren(...parts);
}
