/**
 * Interactables — the registry of things the player can use with the interact key on a world
 * (spec §11.3 "nearest interactable" marker, §11.4 guidance). Launch pads register here (chunk 07);
 * upgrade terminals (chunk 08), hearts and the extraction beacon (chunk 10) register the same way:
 *
 *   const off = session.interactables.register({
 *     id: 'terminal-S', kind: 'terminal', worldId: 'S', position, up, range: 2.5,
 *     label: 'UPGRADE TERMINAL', enabled: () => true,
 *   });
 *   session.scope.add(off);   // unregister with the run
 *
 * Markers show the nearest enabled interactable of the active world (muted when occluded); the
 * owning system still handles its own prompt/activation. Pure data; no GPU.
 */
import type { WorldId } from '../config/world';
import type { ReadonlyV3, V3 } from '../math/vec3';

export type InteractableKind = 'pad' | 'terminal' | 'heart' | 'beacon';

export interface Interactable {
  readonly id: string;
  readonly kind: InteractableKind;
  readonly worldId: WorldId;
  /** World-space anchor on the surface and its radial up. */
  readonly position: V3;
  readonly up: V3;
  /** Activation range (m). */
  readonly range: number;
  /** Short marker label, e.g. `PAD → GLASS REEF`, `UPGRADE TERMINAL`. */
  readonly label: string;
  /** Optional availability (locked/used items are skipped by the nearest query). */
  readonly enabled?: () => boolean;
}

export class Interactables {
  private readonly items = new Map<string, Interactable>();

  /** Register; returns the unregister function. Re-registering an id replaces it. */
  register(item: Interactable): () => void {
    this.items.set(item.id, item);
    return () => {
      if (this.items.get(item.id) === item) this.items.delete(item.id);
    };
  }

  unregister(id: string): void {
    this.items.delete(id);
  }

  get size(): number {
    return this.items.size;
  }

  get(id: string): Interactable | undefined {
    return this.items.get(id);
  }

  forWorld(worldId: WorldId): Interactable[] {
    return [...this.items.values()].filter((i) => i.worldId === worldId);
  }

  /** Nearest enabled interactable on `worldId` within `maxDistance` of `from` (excluding ids). */
  nearest(worldId: WorldId, from: ReadonlyV3, maxDistance: number, exclude?: ReadonlySet<string>): { item: Interactable; distance: number } | null {
    let best: { item: Interactable; distance: number } | null = null;
    for (const i of this.items.values()) {
      if (i.worldId !== worldId || exclude?.has(i.id)) continue;
      if (i.enabled && !i.enabled()) continue;
      const d = Math.hypot(i.position.x - from.x, i.position.y - from.y, i.position.z - from.z);
      if (d <= maxDistance && (!best || d < best.distance)) best = { item: i, distance: d };
    }
    return best;
  }
}
