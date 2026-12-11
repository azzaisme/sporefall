/** Tiny DOM builder. All text goes through textContent (never innerHTML) — spec §14.7. */
type Child = Node | string | null | undefined | false;

export interface ElOptions {
  className?: string;
  id?: string;
  text?: string;
  attrs?: Record<string, string>;
  dataset?: Record<string, string>;
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, opts: ElOptions = {}, children: Child[] = []): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (opts.className) node.className = opts.className;
  if (opts.id) node.id = opts.id;
  if (opts.text !== undefined) node.textContent = opts.text;
  if (opts.attrs) for (const [k, v] of Object.entries(opts.attrs)) node.setAttribute(k, v);
  if (opts.dataset) for (const [k, v] of Object.entries(opts.dataset)) node.dataset[k] = v;
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    node.append(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
}

export function button(label: string, action: string, opts: { className?: string; autofocus?: boolean } = {}): HTMLButtonElement {
  const b = el('button', { className: opts.className ?? 'btn', text: label, attrs: { type: 'button' }, dataset: { action } });
  if (opts.autofocus) b.dataset.autofocus = 'true';
  return b;
}
