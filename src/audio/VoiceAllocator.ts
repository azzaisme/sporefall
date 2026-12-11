/**
 * VoiceAllocator — pure SFX voice cap with priorities (spec §13: cap ~24–32 simultaneous voices,
 * prioritise attacks/UI/rewards over ambience). When full, a new voice steals the lowest-priority
 * (then oldest) active voice whose priority is ≤ the new one; otherwise the new sound is dropped.
 */
export interface VoiceSlot {
  readonly id: number;
  readonly priority: number;
  readonly startedAt: number;
  /** Loops are never stolen by one-shots of the same priority. */
  readonly loop: boolean;
}

export class VoiceAllocator {
  private readonly active = new Map<number, VoiceSlot>();
  private nextId = 1;
  dropped = 0;
  stolen = 0;

  constructor(readonly maxVoices = 28) {}

  get count(): number {
    return this.active.size;
  }

  /** Returns the new voice id and (if any) the id of the voice that must be stopped. */
  acquire(priority: number, now: number, loop = false): { id: number; steal: number | null } | null {
    let steal: number | null = null;
    if (this.active.size >= this.maxVoices) {
      let victim: VoiceSlot | null = null;
      for (const v of this.active.values()) {
        if (v.loop && !loop) continue;
        if (v.priority > priority) continue;
        if (!victim || v.priority < victim.priority || (v.priority === victim.priority && v.startedAt < victim.startedAt)) victim = v;
      }
      if (!victim) {
        this.dropped++;
        return null;
      }
      this.active.delete(victim.id);
      steal = victim.id;
      this.stolen++;
    }
    const id = this.nextId++;
    this.active.set(id, { id, priority, startedAt: now, loop });
    return { id, steal };
  }

  release(id: number): void {
    this.active.delete(id);
  }

  clear(): void {
    this.active.clear();
  }
}
