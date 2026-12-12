/**
 * Belt map overlay (spec §11.4): opened with Tab, pauses the run. A readable tactical graph of the
 * seven worlds — role colours + icons, names, graph edges, visited / current / available
 * destinations, hearts intact / harvested, terminals and extraction — NOT a replacement for
 * travelling. Selecting a world (click, or the heart list with arrow keys + Enter) sets a waypoint:
 * the shortest route over the graph is highlighted and the next launch pad is named here and
 * marked in the world. Closes via Tab / Esc / Resume; the run resumes only once pointer lock is
 * re-acquired (GameApp).
 *
 * `mapLayout` (pure, unit-tested) projects the 3D world centres onto their best-fit plane (PCA)
 * and relaxes nodes apart so labels never overlap.
 */
import type { RunSession } from '../app/RunSession';
import type { WorldId } from '../config/world';
import type { BeltLayout } from '../world/BeltGenerator';
import { hopCounts, shortestPath } from '../world/BeltRoutes';
import { el } from './dom';

const SVG_NS = 'http://www.w3.org/2000/svg';
const VIEW_W = 1000;
const VIEW_H = 620;

/** Role/biome colours (map nodes, markers). */
export const WORLD_COLOURS: Readonly<Record<WorldId, string>> = {
  S: '#4fd6c4', G: '#5ee4ff', C: '#ff8a4a', A: '#b866e0', B: '#ec4fb8', D: '#9a94ff', X: '#ffc870',
};

export const ROLE_LABEL: Readonly<Record<string, string>> = {
  start: 'SAFEHAVEN', resource: 'RESOURCE WORLD', heart: 'FUNGAL HEART', extraction: 'EXTRACTION',
};

export interface MapNode {
  readonly id: WorldId;
  /** Normalised 0…1 position in the map box. */
  readonly x: number;
  readonly y: number;
}

/** Project world centres to 2D (best-fit plane), normalised into [pad, 1 − pad], with min spacing. */
export function mapLayout(belt: BeltLayout, minSpacing = 0.2, pad = 0.1, padX = 0.15): MapNode[] {
  const ws = belt.worlds;
  const n = ws.length;
  const cen = { x: 0, y: 0, z: 0 };
  for (const w of ws) { cen.x += w.center.x / n; cen.y += w.center.y / n; cen.z += w.center.z / n; }
  const P = ws.map((w) => [w.center.x - cen.x, w.center.y - cen.y, w.center.z - cen.z] as [number, number, number]);
  const cov = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const p of P) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cov[i * 3 + j]! += p[i]! * p[j]!;
  const mul = (v: number[]) => [0, 1, 2].map((i) => cov[i * 3]! * v[0]! + cov[i * 3 + 1]! * v[1]! + cov[i * 3 + 2]! * v[2]!);
  const norm = (v: number[]) => { const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1; return v.map((x) => x / l); };
  let e1 = norm([1, 0.3, 0.2]);
  for (let k = 0; k < 64; k++) e1 = norm(mul(e1));
  let e2 = norm([0.2, 1, 0.3]);
  for (let k = 0; k < 64; k++) {
    e2 = mul(e2);
    const d = e2[0]! * e1[0]! + e2[1]! * e1[1]! + e2[2]! * e1[2]!;
    e2 = norm([e2[0]! - e1[0]! * d, e2[1]! - e1[1]! * d, e2[2]! - e1[2]! * d]);
  }
  let pts = P.map((p) => ({ x: p[0] * e1[0]! + p[1] * e1[1]! + p[2] * e1[2]!, y: p[0] * e2[0]! + p[1] * e2[1]! + p[2] * e2[2]! }));
  // Deterministic orientation: Safehaven on the left, the extraction world toward the right/top.
  const si = ws.findIndex((w) => w.id === 'S');
  const xi = ws.findIndex((w) => w.id === 'X');
  if (si >= 0 && xi >= 0) {
    if (pts[si]!.x > pts[xi]!.x) pts = pts.map((p) => ({ x: -p.x, y: p.y }));
    if (pts[si]!.y < pts[xi]!.y) pts = pts.map((p) => ({ x: p.x, y: -p.y }));
  }
  const fit = () => {
    const minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y)), maxY = Math.max(...pts.map((p) => p.y));
    const sx = maxX - minX || 1, sy = maxY - minY || 1;
    pts = pts.map((p) => ({ x: padX + ((p.x - minX) / sx) * (1 - 2 * padX), y: pad + ((p.y - minY) / sy) * (1 - 2 * pad - 0.06) }));
  };
  fit();
  // Relax overlapping nodes apart (labels need room), then refit.
  for (let it = 0; it < 80; it++) {
    let moved = false;
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      const A = pts[a]!, B = pts[b]!;
      const dx = B.x - A.x, dy = (B.y - A.y) * (VIEW_H / VIEW_W);
      const d = Math.hypot(dx, dy);
      if (d >= minSpacing) continue;
      const push = (minSpacing - d) / 2 + 1e-4;
      const ux = d > 1e-6 ? dx / d : 1, uy = d > 1e-6 ? dy / d : 0;
      A.x -= ux * push; B.x += ux * push;
      A.y -= (uy * push) * (VIEW_W / VIEW_H); B.y += (uy * push) * (VIEW_W / VIEW_H);
      moved = true;
    }
    if (!moved) break;
    fit();
  }
  return ws.map((w, i) => ({ id: w.id, x: pts[i]!.x, y: pts[i]!.y }));
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, children: Element[] = []): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  for (const c of children) e.append(c);
  return e;
}

/** Small role icon paths centred on (0,0), radius ~10. */
function roleIcon(role: string): SVGElement {
  switch (role) {
    case 'start': return svg('path', { d: 'M-9 2 L0 -8 L9 2 M-6 0 V9 H6 V0', class: 'map-icon-line' });
    case 'resource': return svg('path', { d: 'M0 -10 L8 0 L0 10 L-8 0 Z', class: 'map-icon-fill' });
    case 'heart': {
      const g = svg('g', { class: 'map-icon-fill' });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        g.append(svg('circle', { cx: (Math.cos(a) * 5.5).toFixed(2), cy: (Math.sin(a) * 5.5).toFixed(2), r: 3.6 }));
      }
      g.append(svg('circle', { cx: 0, cy: 0, r: 3.2, class: 'map-icon-core' }));
      return g;
    }
    default: return svg('path', { d: 'M-8 6 L0 -4 L8 6 M-8 0 L0 -10 L8 0', class: 'map-icon-line' });
  }
}

export class MapOverlay {
  readonly root: HTMLElement;
  private readonly svgRoot: SVGSVGElement;
  private readonly heartList: HTMLElement;
  private readonly routeLine: HTMLElement;
  private readonly nextLine: HTMLElement;
  private readonly title: HTMLElement;
  private beltKey = '';
  private nodes: MapNode[] = [];
  private readonly edgeEls = new Map<string, SVGLineElement>();
  private readonly nodeEls = new Map<WorldId, { g: SVGGElement; disc: SVGCircleElement; sub: SVGTextElement }>();
  private readonly heartEls = new Map<WorldId, { b: HTMLButtonElement; label: HTMLElement; hops: HTMLElement; dot: HTMLElement }>();
  /** Data the e2e tests read (what is drawn). */
  drawn: { nodes: { id: string; name: string; current: boolean; visited: boolean; available: boolean; status: string }[]; edges: string[]; route: string[]; nextPad: string | null } = { nodes: [], edges: [], route: [], nextPad: null };

  constructor() {
    this.svgRoot = svg('svg', { viewBox: `0 0 ${VIEW_W} ${VIEW_H}`, class: 'map-graph', role: 'img', 'aria-label': 'Belt map: seven worlds and their launch routes' });
    this.heartList = el('div', { className: 'map-hearts' });
    this.routeLine = el('p', { className: 'map-route', text: '' });
    this.nextLine = el('p', { className: 'map-next', text: '' });
    this.title = el('h2', { id: 'map-title', text: 'BELT MAP' });
    const legend = el('div', { className: 'map-legend' }, [
      el('span', { className: 'lg lg-current', text: 'CURRENT' }),
      el('span', { className: 'lg lg-available', text: 'LAUNCH ROUTE' }),
      el('span', { className: 'lg lg-route', text: 'WAYPOINT ROUTE' }),
      el('span', { className: 'lg lg-uncharted', text: 'UNVISITED' }),
    ]);
    this.root = el('section', { className: 'screen map-screen menu', attrs: { role: 'dialog', 'aria-labelledby': 'map-title' } }, [
      el('div', { className: 'map-panel panel' }, [
        el('div', { className: 'map-main' }, [this.title, this.svgRoot, legend]),
        el('aside', { className: 'map-side' }, [
          el('h3', { text: 'FUNGAL HEARTS' }),
          this.heartList,
          this.routeLine,
          this.nextLine,
          el('div', { className: 'row map-buttons' }, [
            el('button', { className: 'btn btn-primary', text: 'RESUME', attrs: { type: 'button' }, dataset: { action: 'map-resume', autofocus: '' } }),
            el('button', { className: 'btn', text: 'CLEAR WAYPOINT', attrs: { type: 'button' }, dataset: { action: 'map-clear' } }),
          ]),
          el('p', { className: 'muted map-help', text: 'Click a world or choose a heart to set a waypoint. Tab / Esc closes the map; the run resumes when the mouse is captured again.' }),
        ]),
      ]),
    ]);
  }

  /** Arrow-key focus movement between the map's buttons (Tab is reserved for closing). */
  moveFocus(delta: number): void {
    const items = [...this.root.querySelectorAll<HTMLElement>('button')];
    if (items.length === 0) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = items[(i + delta + items.length) % items.length] ?? items[0]!;
    next.focus({ preventScroll: true });
  }

  /** Build the persistent SVG + list elements for a belt (once per run). */
  private build(belt: BeltLayout): void {
    this.nodes = mapLayout(belt);
    const pos = new Map(this.nodes.map((nd) => [nd.id, { x: nd.x * VIEW_W, y: nd.y * VIEW_H }]));
    const edgesG = svg('g', { class: 'map-edges' });
    this.edgeEls.clear();
    for (const e of belt.edges) {
      const a = pos.get(e.a)!, b = pos.get(e.b)!;
      const line = svg('line', { x1: a.x.toFixed(1), y1: a.y.toFixed(1), x2: b.x.toFixed(1), y2: b.y.toFixed(1), class: 'map-edge' });
      edgesG.append(line);
      this.edgeEls.set(e.id, line);
    }
    const nodesG = svg('g', { class: 'map-nodes' });
    this.nodeEls.clear();
    for (const w of belt.worlds) {
      const p = pos.get(w.id)!;
      const r = 16 + (w.radius - 18) * 1.6;
      const disc = svg('circle', { r: r.toFixed(1), class: 'map-disc', fill: WORLD_COLOURS[w.id] });
      const name = svg('text', { y: (r + 24).toFixed(1), class: 'map-name' });
      name.textContent = w.name.toUpperCase();
      const sub = svg('text', { y: (r + 41).toFixed(1), class: 'map-status' });
      const title = svg('title');
      title.textContent = `${w.name} — ${ROLE_LABEL[w.role] ?? w.role}`;
      const g = svg('g', { class: 'map-node', transform: `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`, 'data-action': 'map-select', 'data-world': w.id }, [
        svg('circle', { r: (r + 9).toFixed(1), class: 'map-halo' }), disc, roleIcon(w.role), name, sub, title,
      ]);
      nodesG.append(g);
      this.nodeEls.set(w.id, { g, disc, sub });
    }
    this.svgRoot.replaceChildren(edgesG, nodesG);
    this.heartEls.clear();
    this.heartList.replaceChildren(...belt.worlds.filter((w) => w.role === 'heart' || w.role === 'extraction').map((w) => {
      const label = el('span', { text: '' });
      const hops = el('span', { className: 'map-hops', text: '' });
      const dot = el('i', { className: 'map-heart-dot', attrs: { style: `background:${WORLD_COLOURS[w.id]}` } });
      const b = el('button', { className: 'btn map-heart', attrs: { type: 'button' }, dataset: { action: 'map-select', world: w.id } }, [dot, label, hops]);
      this.heartEls.set(w.id, { b, label, hops, dot });
      return b;
    }));
  }

  /** Refresh the map from the live session (elements are updated in place: clicks/focus survive). */
  sync(session: RunSession): void {
    const belt = session.belt;
    const key = `${belt.seed}`;
    if (key !== this.beltKey) {
      this.beltKey = key;
      this.build(belt);
    }
    const t = session.travel;
    const states = session.gameplay.worldStates;
    const current = t.flying ? (t.transfer!.target.id as WorldId) : t.worldId;
    const target = t.guideTarget;
    const path = target ? shortestPath(belt, current, target) : null;
    const routeEdges = new Set<string>();
    if (path) for (let i = 1; i < path.worlds.length; i++) routeEdges.add([path.worlds[i - 1], path.worlds[i]].sort().join('-'));
    const curDef = belt.worlds.find((w) => w.id === current)!;
    const available = new Set<WorldId>(curDef.neighbors);
    this.title.textContent = `BELT MAP · SEED ${session.config.seedLabel}`;

    const drawnEdges: string[] = [];
    for (const e of belt.edges) {
      const line = this.edgeEls.get(e.id);
      if (!line) continue;
      const k = [e.a, e.b].sort().join('-');
      const cls = routeEdges.has(k) ? 'map-edge route' : (e.a === current || e.b === current) ? 'map-edge available' : 'map-edge';
      if (line.getAttribute('class') !== cls) line.setAttribute('class', cls);
      drawnEdges.push(e.id);
    }
    const drawnNodes: MapOverlay['drawn']['nodes'] = [];
    const beaconActive = session.contract.extraction.active;
    for (const w of belt.worlds) {
      const n = this.nodeEls.get(w.id);
      if (!n) continue;
      const st = states.get(w.id);
      const isCur = w.id === current;
      const visited = st.visited;
      const harvested = !!st.heart?.harvested;
      const status: string[] = [];
      if (isCur) status.push('YOU ARE HERE');
      else if (available.has(w.id)) status.push('LAUNCH ROUTE');
      if (w.role === 'heart') status.push(harvested ? 'HEART HARVESTED' : 'HEART INTACT');
      if (w.role === 'start' || w.role === 'resource' || w.role === 'extraction') status.push('TERMINAL');
      if (w.role === 'extraction') status.push(beaconActive ? 'BEACON ACTIVE' : 'EXTRACTION');
      if (!visited && !isCur) status.push('UNVISITED');
      const cls = ['map-node', `role-${w.role}`, isCur ? 'current' : '', visited ? 'visited' : 'uncharted', available.has(w.id) ? 'available' : '', target === w.id ? 'waypoint' : '', harvested ? 'harvested' : '', w.role === 'extraction' && beaconActive ? 'beacon-active' : ''].filter(Boolean).join(' ');
      if (n.g.getAttribute('class') !== cls) n.g.setAttribute('class', cls);
      n.disc.setAttribute('fill', harvested ? '#59606b' : WORLD_COLOURS[w.id]);
      const text = status.join(' · ');
      if (n.sub.textContent !== text) n.sub.textContent = text;
      drawnNodes.push({ id: w.id, name: w.name, current: isCur, visited, available: available.has(w.id), status: text });
    }
    const hops = hopCounts(belt, current);
    for (const [id, h] of this.heartEls) {
      const w = belt.worlds.find((x) => x.id === id)!;
      const harvested = !!states.get(id).heart?.harvested;
      const j = hops.get(id) ?? 0;
      const label = w.role === 'heart' ? `${w.name.toUpperCase()} · ${harvested ? 'HARVESTED' : 'INTACT'}` : `${w.name.toUpperCase()} · ${beaconActive ? 'BEACON ACTIVE' : 'EXTRACTION'}`;
      if (h.label.textContent !== label) h.label.textContent = label;
      const hopText = id === current ? 'HERE' : `${j} JUMP${j === 1 ? '' : 'S'}`;
      if (h.hops.textContent !== hopText) h.hops.textContent = hopText;
      h.b.classList.toggle('selected', target === id);
      h.b.classList.toggle('harvested', harvested);
      h.b.setAttribute('aria-pressed', String(target === id));
      h.dot.style.background = harvested ? '#59606b' : WORLD_COLOURS[id];
    }
    const names = new Map(belt.worlds.map((w) => [w.id, w.name.toUpperCase()]));
    if (path && path.worlds.length > 1) {
      this.routeLine.textContent = `ROUTE: ${path.worlds.map((id) => names.get(id)).join(' → ')} (${path.jumps} JUMP${path.jumps === 1 ? '' : 'S'})`;
      const next = names.get(path.worlds[1] as WorldId)!;
      this.nextLine.textContent = t.flying ? `IN FLIGHT TO ${names.get(current)}` : `NEXT PAD: JUMP TO ${next}`;
    } else {
      this.routeLine.textContent = target ? `${names.get(target)} — YOU ARE HERE` : 'No waypoint set. Select a fungal heart to plot a route.';
      this.nextLine.textContent = '';
    }
    this.drawn = { nodes: drawnNodes, edges: drawnEdges, route: path ? path.worlds.slice() : [], nextPad: path && path.worlds.length > 1 ? (path.worlds[1] as string) : null };
  }
}
