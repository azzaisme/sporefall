/**
 * Original vector icons (spec §12.3 UI: weapon / health / shield / terminal icons — no emoji).
 * Built as inline SVG through the DOM API (no innerHTML). Weapon icons are side silhouettes
 * matching the first-person models: the long Rivet Carbine, the drum-fed multi-bore Scatter Drill
 * and the forked, coil-ringed Arc Driver. Upgrade icons are simple 24×24 glyphs.
 */
import type { UpgradeId } from '../config/upgrades';
import type { WeaponId } from '../config/weapons';

const NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}

interface Shape {
  readonly d: string;
  /** 'body' = main fill, 'accent' = weapon accent colour, 'dark' = recess, 'line' = stroke only. */
  readonly role: 'body' | 'accent' | 'dark' | 'line';
}

/** Weapon silhouettes in a 96×40 box (muzzle to the right). */
const WEAPON_SHAPES: Readonly<Record<WeaponId, readonly Shape[]>> = {
  rivetCarbine: [
    { role: 'body', d: 'M6 14 L18 12 L22 10 L58 10 L60 13 L78 13 L78 17 L90 17 L90 22 L78 22 L78 24 L58 24 L50 26 L36 26 L33 36 L26 36 L28 26 L20 26 L6 24 Z' },
    { role: 'dark', d: 'M38 26 L48 26 L46 37 L37 37 Z' },
    { role: 'accent', d: 'M24 16 L56 16 L56 18 L24 18 Z' },
    { role: 'accent', d: 'M88 18 L92 18 L92 21 L88 21 Z' },
    { role: 'dark', d: 'M30 6 L46 6 L46 10 L30 10 Z' },
  ],
  scatterDrill: [
    { role: 'body', d: 'M4 16 L16 12 L24 8 L60 8 L64 11 L74 11 L74 29 L64 29 L58 31 L34 31 L31 38 L23 38 L25 30 L16 28 L4 25 Z' },
    { role: 'dark', d: 'M36 14 A9 9 0 1 1 36 30 A9 9 0 1 1 36 14 Z' },
    { role: 'accent', d: 'M36 18 A4 4 0 1 1 36 26 A4 4 0 1 1 36 18 Z' },
    { role: 'body', d: 'M74 12 L88 13 L92 15 L92 25 L88 27 L74 28 Z' },
    { role: 'dark', d: 'M80 15 L90 16 L90 18 L80 18 Z M80 22 L90 22 L90 24 L80 24 Z' },
    { role: 'accent', d: 'M92 16 L95 17 L95 23 L92 24 Z' },
  ],
  arcDriver: [
    { role: 'body', d: 'M6 15 L18 12 L22 9 L56 9 L60 12 L66 12 L66 26 L56 26 L48 28 L36 28 L33 37 L26 37 L28 28 L18 27 L6 24 Z' },
    { role: 'accent', d: 'M28 4 L50 4 L52 9 L26 9 Z' },
    { role: 'dark', d: 'M68 13 L72 13 L72 25 L68 25 Z M75 13 L79 13 L79 25 L75 25 Z' },
    { role: 'body', d: 'M66 11 L90 6 L93 8 L78 15 L66 16 Z M66 22 L78 23 L93 30 L90 32 L66 27 Z' },
    { role: 'accent', d: 'M86 8 L95 7 L95 9 Z M86 30 L95 31 L95 29 Z' },
    { role: 'line', d: 'M82 12 L86 17 L81 19 L86 25' },
  ],
};

/** Upgrade glyphs (24×24). */
const UPGRADE_SHAPES: Readonly<Record<Exclude<UpgradeId, 'unlockScatterDrill' | 'unlockArcDriver'>, readonly Shape[]>> = {
  weaponPower: [{ role: 'accent', d: 'M13 2 L5 13 L11 13 L9 22 L19 9 L13 9 Z' }],
  cycleAccelerator: [{ role: 'line', d: 'M12 4 A8 8 0 1 1 4.5 9' }, { role: 'accent', d: 'M2 4 L8 4 L5 10 Z' }, { role: 'body', d: 'M11 7 L13 7 L13 12 L16 14 L15 16 L11 13 Z' }],
  expandedMagazine: [{ role: 'body', d: 'M7 3 L17 3 L17 21 L7 21 Z' }, { role: 'dark', d: 'M9 6 L15 6 L15 8 L9 8 Z M9 10 L15 10 L15 12 L9 12 Z M9 14 L15 14 L15 16 L9 16 Z' }, { role: 'accent', d: 'M18 9 L22 9 L22 11 L18 11 Z M19 7 L21 7 L21 13 L19 13 Z' }],
  quickLoader: [{ role: 'body', d: 'M6 5 L14 5 L14 19 L6 19 Z' }, { role: 'accent', d: 'M15 8 L22 12 L15 16 Z' }],
  armourPlating: [{ role: 'body', d: 'M12 2 L20 5 L20 12 C20 17 16 20 12 22 C8 20 4 17 4 12 L4 5 Z' }, { role: 'accent', d: 'M11 8 L13 8 L13 11 L16 11 L16 13 L13 13 L13 16 L11 16 L11 13 L8 13 L8 11 L11 11 Z' }],
  shieldCapacitor: [{ role: 'line', d: 'M12 2 L20 5 L20 12 C20 17 16 20 12 22 C8 20 4 17 4 12 L4 5 Z' }, { role: 'accent', d: 'M12 6 L17 8 L17 12 C17 15 15 17 12 18 Z' }],
  sprintActuator: [{ role: 'accent', d: 'M3 7 L11 7 L11 9 L3 9 Z M1 11 L9 11 L9 13 L1 13 Z M3 15 L11 15 L11 17 L3 17 Z' }, { role: 'body', d: 'M12 5 L22 12 L12 19 L14 12 Z' }],
  dashCapacitor: [{ role: 'body', d: 'M4 12 L12 4 L12 9 L20 9 L20 15 L12 15 L12 20 Z' }, { role: 'accent', d: 'M21 6 L23 6 L23 18 L21 18 Z' }],
  extractionCoil: [{ role: 'body', d: 'M3 9 L11 9 L11 15 L3 15 Z' }, { role: 'line', d: 'M12 10 C14 6 16 14 18 10 C19 8 20 10 22 9' }, { role: 'accent', d: 'M17 14 L22 13 L20 19 Z' }],
  magnetArray: [{ role: 'body', d: 'M5 4 L10 4 L10 13 A2 2 0 0 0 14 13 L14 4 L19 4 L19 13 A7 7 0 0 1 5 13 Z' }, { role: 'accent', d: 'M5 4 L10 4 L10 7 L5 7 Z M14 4 L19 4 L19 7 L14 7 Z' }],
  highYieldRefining: [{ role: 'accent', d: 'M12 2 L18 8 L12 22 L6 8 Z' }, { role: 'dark', d: 'M12 5 L15 8 L12 16 L9 8 Z' }, { role: 'body', d: 'M18 15 L22 15 L22 17 L18 17 Z M19 14 L21 14 L21 18 L19 18 Z' }],
  emergencyRepair: [{ role: 'body', d: 'M4 6 L20 6 L20 20 L4 20 Z' }, { role: 'dark', d: 'M9 3 L15 3 L15 6 L9 6 Z' }, { role: 'accent', d: 'M10.5 9 L13.5 9 L13.5 12 L16.5 12 L16.5 15 L13.5 15 L13.5 18 L10.5 18 L10.5 15 L7.5 15 L7.5 12 L10.5 12 Z' }],
};

function fillFor(role: Shape['role'], accent: string): Record<string, string> {
  switch (role) {
    case 'accent': return { fill: accent };
    case 'dark': return { fill: 'rgba(6, 10, 22, 0.85)' };
    case 'line': return { fill: 'none', stroke: accent, 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
    default: return { fill: 'currentColor' };
  }
}

function build(shapes: readonly Shape[], viewBox: string, accent: string, className: string, label: string): SVGSVGElement {
  const svg = svgEl('svg', { viewBox, class: className, role: 'img', 'aria-label': label, focusable: 'false' });
  for (const s of shapes) svg.append(svgEl('path', { d: s.d, ...fillFor(s.role, accent) }));
  return svg;
}

/** Side-silhouette weapon icon (HUD weapon block, owned-weapon strip, upgrade menu). */
export function weaponIcon(id: WeaponId, accent: string, className = 'weapon-icon'): SVGSVGElement {
  return build(WEAPON_SHAPES[id], '0 0 96 40', accent, className, id);
}

/** Upgrade glyph (unlock upgrades use the weapon silhouette). */
export function upgradeIcon(id: UpgradeId, accent: string, className = 'upgrade-icon'): SVGSVGElement {
  if (id === 'unlockScatterDrill') return weaponIcon('scatterDrill', accent, `${className} wide`);
  if (id === 'unlockArcDriver') return weaponIcon('arcDriver', accent, `${className} wide`);
  return build(UPGRADE_SHAPES[id], '0 0 24 24', accent, className, id);
}

/** VANTA station glyph (terminal header / prompt). */
export function terminalIcon(className = 'terminal-icon'): SVGSVGElement {
  return build([
    { role: 'body', d: 'M5 3 L19 3 L19 21 L5 21 Z' },
    { role: 'dark', d: 'M7 5 L17 5 L17 12 L7 12 Z' },
    { role: 'accent', d: 'M8 14 L11 14 L11 16 L8 16 Z M13 14 L16 14 L16 16 L13 16 Z M8 18 L16 18 L16 19 L8 19 Z' },
    { role: 'line', d: 'M9 9 L11 7 L13 9 L15 7' },
  ], '0 0 24 24', '#d3a45f', className, 'VANTA terminal');
}

// ---------------------------------------------------------------- HUD glyphs (chunk 13)

export type HudIconName = 'heart' | 'heartHarvested' | 'shield' | 'health' | 'map' | 'dash' | 'alarm' | 'beacon' | 'terminal' | 'mycelite' | 'reload' | 'mouse' | 'keyboard' | 'splat' | 'objective' | 'kills' | 'lock' | 'check';

/**
 * Cohesive 24×24 line glyphs for the HUD and menus (§12.3 UI row): 2 px strokes in `currentColor`,
 * filled accents where state matters (a harvested heart is filled, an intact one is an outline) —
 * shape carries the meaning, colour only reinforces it.
 */
const HUD_ICONS: Readonly<Record<HudIconName, readonly Shape[]>> = {
  // Fungal heart: a lobed core inside a root cage (outline = intact).
  heart: [
    { role: 'line', d: 'M12 20 C6 16 4 12.5 4 9.5 A4 4 0 0 1 12 7.5 A4 4 0 0 1 20 9.5 C20 12.5 18 16 12 20 Z' },
    { role: 'line', d: 'M12 7.5 L12 3 M8 5 L9.5 7.2 M16 5 L14.5 7.2' },
  ],
  heartHarvested: [
    { role: 'accent', d: 'M12 20 C6 16 4 12.5 4 9.5 A4 4 0 0 1 12 7.5 A4 4 0 0 1 20 9.5 C20 12.5 18 16 12 20 Z' },
    { role: 'line', d: 'M12 7.5 L12 3 M8 5 L9.5 7.2 M16 5 L14.5 7.2' },
  ],
  // Shield: a faceted plate with an energy chevron.
  shield: [
    { role: 'line', d: 'M12 2.5 L19.5 5.5 L19.5 11.5 C19.5 16 16.5 19.2 12 21.5 C7.5 19.2 4.5 16 4.5 11.5 L4.5 5.5 Z' },
    { role: 'accent', d: 'M8.5 10.5 L12 8 L15.5 10.5 L15.5 12.5 L12 10 L8.5 12.5 Z' },
  ],
  // Health: a suit-integrity cross in a rounded square.
  health: [
    { role: 'line', d: 'M6 3.5 L18 3.5 A2.5 2.5 0 0 1 20.5 6 L20.5 18 A2.5 2.5 0 0 1 18 20.5 L6 20.5 A2.5 2.5 0 0 1 3.5 18 L3.5 6 A2.5 2.5 0 0 1 6 3.5 Z' },
    { role: 'accent', d: 'M10.4 7 L13.6 7 L13.6 10.4 L17 10.4 L17 13.6 L13.6 13.6 L13.6 17 L10.4 17 L10.4 13.6 L7 13.6 L7 10.4 L10.4 10.4 Z' },
  ],
  // Belt map: three linked worlds.
  map: [
    { role: 'line', d: 'M7 8 L16.5 6 M7.5 9.5 L11 16 M17 8.5 L13 16' },
    { role: 'accent', d: 'M5 8 A2.5 2.5 0 1 1 10 8 A2.5 2.5 0 1 1 5 8 Z M14.5 6.5 A2.5 2.5 0 1 1 19.5 6.5 A2.5 2.5 0 1 1 14.5 6.5 Z M9.5 17.5 A2.5 2.5 0 1 1 14.5 17.5 A2.5 2.5 0 1 1 9.5 17.5 Z' },
  ],
  // Dash: forward chevrons with speed lines.
  dash: [
    { role: 'accent', d: 'M9 5 L16 12 L9 19 L11.5 12 Z' },
    { role: 'line', d: 'M14.5 6.5 L20 12 L14.5 17.5 M2.5 9 L7 9 M1.5 12 L7.5 12 M2.5 15 L7 15' },
  ],
  // Local alarm: a spore with radiating pulses.
  alarm: [
    { role: 'accent', d: 'M9 12 A3 3 0 1 1 15 12 A3 3 0 1 1 9 12 Z' },
    { role: 'line', d: 'M6 7 A7.5 7.5 0 0 0 6 17 M18 7 A7.5 7.5 0 0 1 18 17 M3 4.5 A11 11 0 0 0 3 19.5 M21 4.5 A11 11 0 0 1 21 19.5' },
  ],
  // Extraction beacon: a mast with a signal arc.
  beacon: [
    { role: 'line', d: 'M12 9 L12 21 M8 21 L16 21 M7.5 6.5 A6 6 0 0 1 16.5 6.5 M5 4 A9.5 9.5 0 0 1 19 4' },
    { role: 'accent', d: 'M10.2 9 A1.8 1.8 0 1 1 13.8 9 A1.8 1.8 0 1 1 10.2 9 Z' },
  ],
  terminal: [
    { role: 'line', d: 'M5 3 L19 3 L19 21 L5 21 Z M5 13 L19 13' },
    { role: 'accent', d: 'M8 5.5 L16 5.5 L16 10.5 L8 10.5 Z M8 16 L11 16 L11 18 L8 18 Z M13 16 L16 16 L16 18 L13 18 Z' },
  ],
  // Mycelite: a faceted crystal.
  mycelite: [
    { role: 'accent', d: 'M12 2 L17.5 8 L12 22 L6.5 8 Z' },
    { role: 'line', d: 'M6.5 8 L17.5 8 M12 2 L10 8 L12 22 L14 8 Z' },
  ],
  reload: [
    { role: 'line', d: 'M19 12 A7 7 0 1 1 16.5 6.6' },
    { role: 'accent', d: 'M14.5 3 L20.5 4.5 L17.5 9.5 Z' },
  ],
  mouse: [
    { role: 'line', d: 'M12 3 C8 3 6.5 5.5 6.5 9 L6.5 15 C6.5 18.5 8.5 21 12 21 C15.5 21 17.5 18.5 17.5 15 L17.5 9 C17.5 5.5 16 3 12 3 Z M12 3 L12 9.5 M6.5 9.5 L17.5 9.5' },
  ],
  keyboard: [
    { role: 'line', d: 'M3 6.5 L21 6.5 L21 17.5 L3 17.5 Z M7 14.5 L17 14.5' },
    { role: 'accent', d: 'M5.5 9 L7.5 9 L7.5 11 L5.5 11 Z M9 9 L11 9 L11 11 L9 11 Z M12.5 9 L14.5 9 L14.5 11 L12.5 11 Z M16 9 L18 9 L18 11 L16 11 Z' },
  ],
  // Chunk 16b — fungal hostility: a bursting spore with stubby tendrils and droplets (filled).
  splat: [
    { role: 'accent', d: 'M12 6.2 C13.6 6.2 14 4 15.4 3.6 C16.8 3.2 17.2 5.4 16.4 6.8 C17.8 6.2 20.6 6 20.8 7.8 C21 9.4 18.6 9.6 17.9 10.6 C19.2 11 21.6 12 21 13.8 C20.4 15.6 18 14.2 17 13.6 C17.6 15.2 18.4 18 16.6 18.6 C14.8 19.2 14.4 16.6 13.6 15.6 C13.2 17.2 13 20.6 11.2 20.6 C9.4 20.6 10 17.4 9.6 15.8 C8.6 17 7 19.4 5.6 18.2 C4.2 17 6.6 15 7.2 13.8 C5.8 14.2 3.2 14.8 3 13 C2.8 11.2 5.6 11.2 6.6 10.6 C5.6 9.8 3.4 8.2 4.4 6.8 C5.4 5.4 7.6 7.4 8.6 8 C8.2 6.6 8 4 9.8 3.8 C11.4 3.6 11 6 12 6.2 Z' },
    { role: 'dark', d: 'M10 11.8 A2 2 0 1 1 14 11.8 A2 2 0 1 1 10 11.8 Z' },
    { role: 'accent', d: 'M21.2 3.2 A1.1 1.1 0 1 1 23.4 3.2 A1.1 1.1 0 1 1 21.2 3.2 Z M1.4 18.6 A0.9 0.9 0 1 1 3.2 18.6 A0.9 0.9 0 1 1 1.4 18.6 Z' },
  ],
  // Objectives: a reticle ring with a filled core.
  objective: [
    { role: 'line', d: 'M12 3.5 A8.5 8.5 0 1 1 11.99 3.5 Z M12 1 L12 4.5 M12 19.5 L12 23 M1 12 L4.5 12 M19.5 12 L23 12' },
    { role: 'accent', d: 'M8.6 12 A3.4 3.4 0 1 1 15.4 12 A3.4 3.4 0 1 1 8.6 12 Z' },
  ],
  // Kills: three raking claw marks.
  kills: [
    { role: 'accent', d: 'M5 4 L8.2 4 C8 10 9.4 15 12.4 20.4 L10.6 21 C6.8 16 5 10.6 5 4 Z M10.6 3 L13.6 3 C13.6 9 14.8 13.6 17.6 18.4 L15.8 19 C12.2 14.6 10.6 9.6 10.6 3 Z M16 4.6 L18.8 4.6 C18.8 9 19.6 12 21 15 L19.4 15.6 C17 12.6 16 9 16 4.6 Z' },
  ],
  // Locked weapon slot: a padlock.
  lock: [
    { role: 'line', d: 'M8 10.5 L8 7.5 A4 4 0 0 1 16 7.5 L16 10.5' },
    { role: 'accent', d: 'M5.5 10.5 L18.5 10.5 L18.5 20.5 L5.5 20.5 Z' },
    { role: 'dark', d: 'M11 14 L13 14 L13 17.5 L11 17.5 Z' },
  ],
  // Objective done: a check mark.
  check: [
    { role: 'line', d: 'M5 12.5 L10 17.5 L19.5 6.5' },
  ],
};

/** HUD / menu glyph; the accent defaults to `currentColor` so CSS (and high contrast) can recolour it. */
export function hudIcon(name: HudIconName, className = 'hud-icon', accent = 'currentColor', label = ''): SVGSVGElement {
  const svg = build(HUD_ICONS[name], '0 0 24 24', accent, className, label || name);
  if (!label) {
    svg.setAttribute('aria-hidden', 'true');
    svg.removeAttribute('role');
    svg.removeAttribute('aria-label');
  }
  return svg;
}

/**
 * Chunk 16b HUD wordmark accent: a magenta spore splat with flung droplets, drawn under / after
 * the SPOREFALL letters (pure vector, original shape).
 */
export function wordmarkSplat(className = 'hud-splat'): SVGSVGElement {
  const svg = build([
    { role: 'accent', d: 'M30 14 C34 13 35 6 39 7 C42 8 40 13 41 15 C44 12 50 9 52 12 C54 15 48 17 47 19 C51 19 58 19 58 23 C58 27 51 25 48 25 C50 28 54 33 51 35 C48 37 45 31 43 29 C43 33 43 39 39 39 C35 39 37 32 35 30 C33 33 29 37 26 35 C23 33 28 29 29 27 C25 28 19 30 18 27 C17 24 23 22 26 21 C23 19 18 16 20 13 C22 10 27 14 30 14 Z' },
    { role: 'accent', d: 'M60 10 A2.4 2.4 0 1 1 64.8 10 A2.4 2.4 0 1 1 60 10 Z M66 20 A1.4 1.4 0 1 1 68.8 20 A1.4 1.4 0 1 1 66 20 Z M10 30 A1.8 1.8 0 1 1 13.6 30 A1.8 1.8 0 1 1 10 30 Z M4 22 A1.1 1.1 0 1 1 6.2 22 A1.1 1.1 0 1 1 4 22 Z M55 37 A1.6 1.6 0 1 1 58.2 37 A1.6 1.6 0 1 1 55 37 Z' },
    { role: 'line', d: 'M41 15 C46 8 54 4 62 3 M47 25 C56 27 62 31 66 36' },
  ], '0 0 72 42', '#ff4fc4', className, 'spore splat');
  svg.setAttribute('aria-hidden', 'true');
  svg.removeAttribute('role');
  svg.removeAttribute('aria-label');
  return svg;
}

/** The SPOREFALL wordmark glyph: a crystal shard bursting from a spore cap (title / loading). */
export function sporeGlyph(className = 'spore-glyph'): SVGSVGElement {
  const svg = build([
    { role: 'accent', d: 'M24 4 L30 16 L24 30 L18 16 Z' },
    { role: 'dark', d: 'M24 9 L27 16 L24 24 L21 16 Z' },
    { role: 'line', d: 'M8 34 C12 24 36 24 40 34 Z M14 34 L14 40 M24 30 L24 44 M34 34 L34 40' },
  ], '0 0 48 48', '#2ad9e7', className, 'SPOREFALL');
  svg.setAttribute('aria-hidden', 'true');
  svg.removeAttribute('role');
  return svg;
}
