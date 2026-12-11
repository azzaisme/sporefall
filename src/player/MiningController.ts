/**
 * MiningController — the RMB industrial extraction beam (spec §6.1), pure and fixed-step.
 *  - Range 9 m from the eye along the view ray; the beam stops at the FIRST solid it meets
 *    (terrain, prop, deposit or enemy hitbox — never through terrain/props).
 *  - 40 extraction damage per second delivered in 10 Hz ticks (4 per tick at base), scaled by the
 *    Extraction Coil modifier; damage goes through the DamageSystem as `sourceKind: 'mining'`, whose
 *    matrix gives 100 % vs deposits/veins, 20 % vs enemies, 0 vs shielded heart shells.
 *  - Usable at all times except menus, transfer/capture and channel interactions (`canMine`).
 *  - While active the player's `mining` flag slows movement to 75 % (the controller reads it).
 *  - Releasing never banks partial ticks; restarting begins a fresh 0.1 s tick.
 */
import { MINING } from '../config/player';
import { copy, type ReadonlyV3, type V3, v3 } from '../math/vec3';
import { createShotHit, type Hitscan, type ShotHit } from '../combat/Hitscan';
import type { DamageSystem } from '../combat/DamageSystem';

export interface MiningModifiers {
  /** Multiplier on extraction DPS (Extraction Coil). */
  readonly dps: number;
}

export type MiningEvent =
  | { readonly type: 'beamStart' }
  | { readonly type: 'beamStop' }
  /** One 10 Hz extraction tick that landed on something (target may be null for terrain/props). */
  | { readonly type: 'tick'; readonly targetId: string | null; readonly point: V3; readonly normal: V3; readonly layer: number };

export class MiningController {
  active = false;
  /** Seconds accumulated toward the next 10 Hz extraction tick. */
  private tickTimer = 0;
  readonly beam: ShotHit = createShotHit();
  /** Beam origin (eye) of the latest tick, for presentation. */
  readonly origin = v3();
  ticksDelivered = 0;
  readonly events: MiningEvent[] = [];
  modifiers: () => MiningModifiers = () => ({ dps: 1 });

  constructor(private readonly hitscan: Hitscan, private readonly damage: DamageSystem) {}

  get tickInterval(): number {
    return 1 / MINING.tickHz;
  }

  /** Damage per 10 Hz tick at the current modifiers. */
  get damagePerTick(): number {
    return (MINING.damagePerSecond * Math.max(0, this.modifiers().dps)) / MINING.tickHz;
  }

  tick(dt: number, held: boolean, canMine: boolean, eye: ReadonlyV3, viewDir: ReadonlyV3): void {
    const want = held && canMine;
    if (want !== this.active) {
      this.active = want;
      this.tickTimer = 0;
      this.events.push({ type: want ? 'beamStart' : 'beamStop' });
    }
    if (!want) {
      this.beam.hit = false;
      this.beam.target = null;
      return;
    }
    copy(this.origin, eye);
    this.hitscan.cast(eye, viewDir, MINING.range, this.beam);
    this.tickTimer += dt;
    const interval = this.tickInterval;
    // Ticks land every 0.1 s of continuous beam time (bounded: at most 2 per fixed step).
    let n = 0;
    while (this.tickTimer >= interval - 1e-9 && n < 2) {
      this.tickTimer -= interval;
      n++;
      const b = this.beam;
      if (!b.hit) continue;
      this.ticksDelivered++;
      const target = b.target;
      if (target) {
        this.damage.request({
          source: 'miningBeam',
          sourceKind: 'mining',
          targetId: target.id,
          amount: this.damagePerTick,
          weakspot: false,
          position: b.point,
          direction: b.dir,
          knockback: 0,
        });
      }
      this.events.push({ type: 'tick', targetId: target ? target.id : null, point: v3(b.point.x, b.point.y, b.point.z), normal: v3(b.normal.x, b.normal.y, b.normal.z), layer: b.layer });
    }
    if (this.tickTimer > interval) this.tickTimer = interval;
  }

  /** Force the beam off (pause/death/transfer); emits beamStop once if it was active. */
  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.tickTimer = 0;
    this.beam.hit = false;
    this.beam.target = null;
    this.events.push({ type: 'beamStop' });
  }

  drainEvents(out: MiningEvent[]): MiningEvent[] {
    for (const e of this.events) out.push(e);
    this.events.length = 0;
    return out;
  }
}
