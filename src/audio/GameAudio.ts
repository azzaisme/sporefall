/**
 * GameAudio — run-scoped consumer that turns simulation feedback into sounds through the persistent
 * AudioManager (spec §13): carbine shot + mechanical clack, dry click, reload phases timed to the
 * real reload progress (magazine out / in / bolt, matching the viewmodel), swap, mining loop with
 * attack/release, surface sparks, crystal fracture, final chime and ascending pickup notes.
 * Impacts and mining sounds are spatial (3D distance + pan); the player's own weapon is not.
 */
import type { FeedbackEvent } from '../app/Gameplay';
import type { AudioManager } from './AudioManager';
import { pickupSound } from './SoundBank';

const RELOAD_CUES: readonly [number, 'reloadOut' | 'reloadIn' | 'reloadBolt'][] = [[0.08, 'reloadOut'], [0.52, 'reloadIn'], [0.82, 'reloadBolt']];

export class GameAudio {
  private reloadCue = 0;
  private reloading = false;
  private pickupStep = 0;
  private lastPickupAt = -10;
  private time = 0;
  private sparkToggle = false;
  private impactToggle = 0;

  constructor(private readonly audio: AudioManager) {}

  /** Consume one render's feedback. `reloadProgress` is the weapon's real progress (null = idle). */
  update(dt: number, events: readonly FeedbackEvent[], reloadProgress: number | null): void {
    this.time += dt;
    const a = this.audio;
    for (const e of events) {
      switch (e.type) {
        case 'shot': {
          a.play('carbineShot');
          const p = e.record.pellets[0];
          // Impacts are spatial; every other one is enough at 8 shots/s (voice budget).
          if (p && p.hit && this.impactToggle++ % 2 === 0) a.play(p.targetKind === 'deposit' ? 'impactCrystal' : 'impactRock', { position: p.point, volume: 0.9 });
          break;
        }
        case 'dryFire':
          a.play('dryClick');
          break;
        case 'reloadStart':
          this.reloading = true;
          this.reloadCue = 0;
          break;
        case 'reloadCancelled':
          this.reloading = false;
          break;
        case 'reloadComplete':
          // Play any remaining phase cues (e.g. a very short reload).
          while (this.reloading && this.reloadCue < RELOAD_CUES.length) a.play(RELOAD_CUES[this.reloadCue++]![1]);
          this.reloading = false;
          break;
        case 'swapStart':
          a.play('swap');
          break;
        case 'beamStart':
          a.startLoop('mining', 'miningLoop', { attack: 0.08 });
          break;
        case 'beamStop':
          a.stopLoop('mining', 0.14);
          break;
        case 'miningTick':
          this.sparkToggle = !this.sparkToggle;
          if (this.sparkToggle) a.play('miningSparks', { position: e.point, volume: e.targetId ? 1 : 0.6 });
          break;
        case 'depositStage':
          break; // fracture sound is positional: played from 'depositHit' bookkeeping below
        case 'depositShatter':
          a.play('shatterChime', { position: e.info.position });
          a.play('crystalFracture', { position: e.info.position, volume: 1 });
          break;
        case 'pickupCollected':
          if (e.kind === 'currency') {
            if (this.time - this.lastPickupAt > 1.2) this.pickupStep = 0;
            a.play(pickupSound(this.pickupStep));
            this.pickupStep = Math.min(7, this.pickupStep + 1);
            this.lastPickupAt = this.time;
          } else a.play('pickup7', { rate: 0.5 });
          break;
        case 'hitMarker':
          if (e.targetKind !== 'deposit') a.play('hitTick');
          break;
        default:
          break;
      }
    }
    // Fracture cue when a deposit cracks (stage events carry no position; use the hit point).
    for (let i = 0; i < events.length; i++) {
      const e = events[i]!;
      if (e.type !== 'depositStage') continue;
      let pos = null;
      for (let k = i; k >= 0; k--) {
        const h = events[k]!;
        if (h.type === 'depositHit' && h.id === e.id) {
          pos = h.point;
          break;
        }
      }
      a.play('crystalFracture', pos ? { position: pos } : {});
    }
    // Reload phases follow the actual progress (so they match any reload duration).
    if (this.reloading && reloadProgress !== null) {
      while (this.reloadCue < RELOAD_CUES.length && reloadProgress >= RELOAD_CUES[this.reloadCue]![0]) a.play(RELOAD_CUES[this.reloadCue++]![1]);
    }
  }

  /** Session end / pause / death: stop loops immediately. */
  stop(): void {
    this.audio.stopLoops();
    this.reloading = false;
  }
}
