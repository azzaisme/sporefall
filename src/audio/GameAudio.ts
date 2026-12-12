/**
 * GameAudio — run-scoped consumer that turns simulation feedback into sounds through the persistent
 * AudioManager (spec §13): carbine shot + mechanical clack, dry click, reload phases timed to the
 * real reload progress (magazine out / in / bolt, matching the viewmodel), swap, mining loop with
 * attack/release, surface sparks, crystal fracture, final chime and ascending pickup notes.
 * Impacts and mining sounds are spatial (3D distance + pan); the player's own weapon is not.
 */
import type { FeedbackEvent } from '../app/Gameplay';
import type { Enemy } from '../combat/Enemy';
import type { EnemyId } from '../config/enemies';
import type { ReadonlyV3 } from '../math/vec3';
import type { AudioManager } from './AudioManager';
import { pickupSound, type SoundId } from './SoundBank';
import type { TravelFeedback } from '../app/TravelSystem';
import type { WeaponId } from '../config/weapons';
import type { Contract, ContractEvent } from '../app/Contract';
import { CollisionLayer } from '../world/CollisionWorld';
import { mulberry32 } from '../math/seededRandom';
import type { AmbienceSpec } from './AudioManager';

/** Surface family per biome template (spec §13 "footstep variations by rock type"). */
const BIOME_STEP: Readonly<Record<string, SoundId>> = { S: 'footRock', G: 'footGlass', C: 'footCinder', A: 'footFungal', B: 'footFungal', D: 'footFungal', X: 'footRock' };
/** Fungal ambience bed per biome template (calm / glass reef / cinder vents / organic heart worlds / outpost). */
const BIOME_BED: Readonly<Record<string, SoundId>> = { S: 'bedCalm', G: 'bedGlass', C: 'bedCinder', A: 'bedOrganic', B: 'bedOrganic', D: 'bedOrganic', X: 'bedOutpost' };
/** Chirp pitch per biome (each world's wildlife sounds a little different). */
const BIOME_CHIRP_RATE: Readonly<Record<string, number>> = { S: 1, G: 1.18, C: 0.92, A: 0.84, B: 0.9, D: 0.8, X: 1.06 };
/** Metres walked per footstep (half the camera stride, so steps land on the head-bob dips). */
export const STEP_DISTANCE = 1.6;
/** Landing speeds (m/s): below → a footstep, above HEAVY → heavy landing. */
export const LAND_SOFT = 3;
export const LAND_HEAVY = 9;
/** Projectile pass-by radius (m). */
export const PASS_BY = 4.5;

/** Player state the movement cues read each render. */
export interface PlayerAudioInfo {
  readonly grounded: boolean;
  readonly tangentSpeed: number;
  readonly groundLayer: number;
  readonly sprinting: boolean;
  readonly jumps: number;
  readonly dashes: number;
  readonly landings: number;
  readonly lastLandingSpeed: number;
  readonly mode: string;
  readonly biome: string;
  readonly eye: ReadonlyV3;
  readonly up: ReadonlyV3;
  readonly forward: ReadonlyV3;
}

/** Per-species cue set (spec §13 "each distinct spawn, movement, telegraph, attack, damage and death"). */
const SPECIES_CUES: Readonly<Partial<Record<EnemyId, { spawn: SoundId; move: SoundId; telegraph: SoundId; attack: SoundId; hit: SoundId; death: SoundId; moveEvery: number }>>> = {
  skitter: { spawn: 'skitterSpawn', move: 'skitterChitter', telegraph: 'skitterTelegraph', attack: 'skitterBite', hit: 'skitterHit', death: 'skitterDeath', moveEvery: 0.55 },
  sporeling: { spawn: 'sporelingSpawn', move: 'sporelingStep', telegraph: 'sporelingTelegraph', attack: 'sporelingSpit', hit: 'sporelingHit', death: 'sporelingDeath', moveEvery: 0.38 },
  leaper: { spawn: 'leaperSpawn', move: 'leaperStep', telegraph: 'leaperTelegraph', attack: 'leaperPounce', hit: 'leaperHit', death: 'leaperDeath', moveEvery: 0.7 },
  bulwark: { spawn: 'bulwarkSpawn', move: 'bulwarkStep', telegraph: 'bulwarkTelegraph', attack: 'bulwarkCharge', hit: 'bulwarkHit', death: 'bulwarkDeath', moveEvery: 0.6 },
  nodekeeper: { spawn: 'nodekeeperSpawn', move: 'nodekeeperStep', telegraph: 'nodeWaveTell', attack: 'nodeFan', hit: 'nodekeeperHit', death: 'nodekeeperDeath', moveEvery: 0.9 },
};

/** Nodekeeper telegraph / release cue per attack (0 wave, 1 fan, 2 root). */
const NODE_TELL: readonly SoundId[] = ['nodeWaveTell', 'nodeFanTell', 'nodeRootTell'];

/** World context for continuous cues (enemy movement, low-health heartbeat). */
export interface AudioContextInfo {
  readonly enemies: readonly Enemy[];
  /** Live projectiles (positional pass-by cue for dodged spores). */
  readonly projectiles?: readonly { readonly active: boolean; readonly serial: number; readonly pos: ReadonlyV3 }[];
  readonly listener: ReadonlyV3;
  readonly healthFraction: number;
  readonly dead: boolean;
}

/**
 * Reload phase cues per weapon at fractions of the REAL reload (any duration, Quick Loader
 * included) — the same fractions the viewmodel choreography uses (`Viewmodel` reload bands).
 */
export const RELOAD_CUES: Readonly<Record<WeaponId, readonly (readonly [number, SoundId])[]>> = {
  rivetCarbine: [[0.08, 'reloadOut'], [0.52, 'reloadIn'], [0.82, 'reloadBolt']],
  scatterDrill: [[0.06, 'scatterOpen'], [0.3, 'shellIn'], [0.55, 'shellIn'], [0.84, 'scatterClose']],
  arcDriver: [[0.08, 'cellOut'], [0.5, 'cellIn'], [0.78, 'arcCharge']],
};

const SHOT_SOUND: Readonly<Record<WeaponId, SoundId>> = { rivetCarbine: 'carbineShot', scatterDrill: 'scatterShot', arcDriver: 'arcShot' };

export class GameAudio {
  private reloadCue = 0;
  private reloading = false;
  private reloadWeapon: WeaponId = 'rivetCarbine';
  private pickupStep = 0;
  private lastPickupAt = -10;
  private time = 0;
  private sparkToggle = false;
  private impactToggle = 0;
  /** Gait distance at the last movement cue per enemy. */
  private readonly lastStep = new Map<string, number>();
  private heartbeatIn = 0;
  /** Closest distance so far per projectile serial (−1 once its pass-by played). */
  private readonly projSeen = new Map<number, number>();
  passBys = 0;
  private readonly near: Enemy[] = [];

  private padSelected = false;
  private rush = false;
  private beam = false;
  private stride = 0;
  private counters: { jumps: number; dashes: number; landings: number } | null = null;
  private chirpIn = 6;
  private countdownSecond = -1;
  /** Separate from gameplay RNG (spec §13): chirp timing/placement. */
  private readonly rnd = mulberry32(0xc41f);
  /** Diagnostics / tests. */
  steps = 0;
  chirps = 0;
  lastSurface: SoundId | null = null;

  constructor(private readonly audio: AudioManager) {}

  /**
   * Travel cues (spec §13 movement: launch swell, flight rush, landing impact; capture rumble
   * §12.4): one-shots from travel events, the rush loop while flying, a targeting chirp when a
   * launch pad locks on.
   */
  travel(events: readonly TravelFeedback[], flight: { speed: number; phase: string } | null, padSelected: boolean): void {
    const a = this.audio;
    for (const e of events) {
      switch (e.type) {
        case 'launch': a.play('launchSwell'); a.duckMusic(0.25, 0.1, 0.5, 1.4); break;
        case 'captureStart': a.play('captureRumble'); break;
        case 'land': a.play('landingImpact'); break;
        case 'cancel': a.play('launchDenied'); break;
        default: break;
      }
    }
    const rushing = flight !== null && flight.phase !== 'landed';
    if (rushing && !a.hasLoop('flight-rush')) a.startLoop('flight-rush', 'flightRush', { attack: 0.5, volume: 0.9 });
    else if (!rushing && this.rush) a.stopLoop('flight-rush', 0.35);
    this.rush = rushing;
    if (padSelected && !this.padSelected && !flight) a.play('padReady');
    this.padSelected = padSelected;
  }

  private channeling = false;

  /**
   * Contract cues (spec §13 hearts/escape + basic music stings; chunk 12 builds the adaptive score):
   * tendril cut, shield break / heart reveal, encounter start / abort, wave start, harvest channel
   * (loop while held), heart pulse on harvest, beacon start, countdown warnings, shuttle arrival,
   * ramp, boarding → launch. Musical stings go through the music bus.
   */
  contract(events: readonly ContractEvent[], contract: Contract): void {
    const a = this.audio;
    for (const e of events) {
      if (e.type === 'heart') {
        const ev = e.ev;
        switch (ev.type) {
          case 'tendrilCut': a.play('tendrilCut', { position: ev.position }); break;
          case 'tendrilHit': a.play('impactCrystal', { position: ev.position, volume: 0.5 }); break;
          case 'shieldBreak': a.play('heartReveal', { position: ev.position, volume: 1 }); a.duck(0.4, 0.05, 0.3, 0.9); break;
          case 'encounterStart': a.play('encounterStart', { music: true }); a.duckMusic(0.4, 0.05, 0.6, 1.2); break;
          case 'waveTelegraph': a.play('waveStart'); a.duckMusic(0.35, 0.08, 0.8, 1.2); break;
          case 'waveCleared': if (ev.wave + 1 < ev.total) a.play('objectiveComplete', { volume: 0.55 }); break;
          case 'abort': a.play('abortHarvest', { music: true }); break;
          case 'channelReady': a.play('objectiveComplete'); a.duckMusic(0.3, 0.05, 0.5, 1); break;
          case 'harvest': a.play('heartPulse', { stinger: true }); a.duckMusic(0.75, 0.05, 1.6, 2.2); break;
          case 'relocate': a.play('skitterSpawn', { position: ev.position, volume: 0.6 }); break;
          case 'healthPack': a.play('heal', { volume: 0.6 }); break;
          default: break;
        }
      } else if (e.type === 'extraction') {
        const ev = e.ev;
        switch (ev.type) {
          case 'beaconActive': a.play('beaconStart', { volume: 0.6, music: true }); a.play('objectiveComplete', { delay: 1.3, volume: 0.6 }); break;
          case 'arming': a.play('beaconStart', { position: ev.position }); a.duckMusic(0.35, 0.05, 1.2, 1.2); break;
          case 'holdoutStart': a.play('waveStart', { volume: 1 }); a.duckMusic(0.35, 0.08, 0.8, 1.2); break;
          case 'countdownWarning': a.play('countdownWarn'); a.duckMusic(0.25, 0.03, 0.4, 0.6); break;
          case 'shuttleInbound': a.play('shuttleArrival'); a.duckMusic(0.35, 0.2, 1.5, 1.5); break;
          case 'shuttleLanded': a.play('rampOpen', { position: ev.position, delay: 0.3 }); break;
          case 'boardingStart': a.play('uiFocus'); break;
          case 'boardingInterrupted': a.play('upgradeDenied', { volume: 0.7 }); break;
          case 'boarded': a.play('shuttleLaunch', { stinger: true }); break;
          default: break;
        }
      }
    }
    // Final seconds of the holdout: a short tick each second (paired with the HUD countdown).
    const x = contract.extraction;
    const sec = x.status === 'holdout' ? Math.ceil(x.countdown) : -1;
    if (sec !== this.countdownSecond) {
      if (sec > 0 && sec <= 4 && this.countdownSecond > sec) a.play('uiClick', { volume: 0.7, rate: 1.25 });
      this.countdownSecond = sec;
    }
    const enc = contract.hearts.encounter;
    const ch = !!enc && enc.stage === 'channel' && enc.channel > 0;
    if (ch && !a.hasLoop('heart-channel')) a.startLoop('heart-channel', 'harvestChannel', { attack: 0.05 });
    else if (!ch && this.channeling) a.stopLoop('heart-channel', 0.12);
    this.channeling = ch;
  }

  /** Musical stings at the end of a contract (success / failure), from the score's palette. */
  sting(victory: boolean): void {
    this.audio.playSting(victory ? 'success' : 'failure');
  }

  /**
   * Movement cues (spec §13): footsteps by surface (biome rock type, crystal deposits) every
   * `STEP_DISTANCE` m walked, jump push-off, dash thrust, soft / heavy landings by impact speed.
   */
  movement(dt: number, p: PlayerAudioInfo): void {
    const a = this.audio;
    const c = this.counters;
    this.counters = { jumps: p.jumps, dashes: p.dashes, landings: p.landings };
    if (!c) return;
    if (p.mode === 'transfer' || p.mode === 'capture') {
      this.stride = 0;
      return;
    }
    if (p.jumps > c.jumps) a.play('jumpPush');
    if (p.dashes > c.dashes) a.play('dashThrust');
    const surface = this.surface(p);
    if (p.landings > c.landings) {
      const v = p.lastLandingSpeed;
      if (v >= LAND_HEAVY) a.play('landHeavy', { volume: Math.min(1, 0.7 + (v - LAND_HEAVY) * 0.05) });
      else if (v >= LAND_SOFT) {
        a.play('landSoft', { volume: 0.55 + (v - LAND_SOFT) * 0.07 });
        a.play(surface, { volume: 0.7 });
      } else a.play(surface, { volume: 0.6 });
      this.stride = 0;
    }
    if (p.grounded && p.tangentSpeed > 0.6 && dt > 0) {
      this.stride += p.tangentSpeed * dt;
      if (this.stride >= STEP_DISTANCE) {
        this.stride -= STEP_DISTANCE;
        const vol = Math.min(1, 0.55 + p.tangentSpeed * 0.06) * (p.sprinting ? 1.1 : 1);
        a.play(surface, { volume: vol });
        this.steps++;
        this.lastSurface = surface;
      }
    } else if (!p.grounded) this.stride = STEP_DISTANCE * 0.6;
  }

  private surface(p: PlayerAudioInfo): SoundId {
    if (p.groundLayer === CollisionLayer.DEPOSIT) return 'footGlass';
    return BIOME_STEP[p.biome] ?? 'footRock';
  }

  /** Ambience spec for the active world (biome bed + space drone + sun hum), quieter beds in flight. */
  static ambienceFor(biome: string | null, flying: boolean, band: number): AmbienceSpec {
    if (flying || !biome) return { bed: null, bedLevel: 0, drone: 0.95, sun: 0.85 };
    return { bed: BIOME_BED[biome] ?? 'bedCalm', bedLevel: band >= 3 ? 0.65 : band >= 2 ? 0.8 : 1, drone: 0.5, sun: 0.32 };
  }

  /** Ambience beds + occasional alien chirps around the player (positional, biome-pitched). */
  ambience(dt: number, biome: string | null, flying: boolean, band: number, p: PlayerAudioInfo | null, quiet: boolean): void {
    const a = this.audio;
    a.setAmbience(GameAudio.ambienceFor(biome, flying, band));
    if (!p || flying || !biome || dt <= 0) return;
    this.chirpIn -= dt;
    if (this.chirpIn > 0) return;
    this.chirpIn = 7 + this.rnd() * 10;
    if (quiet) return;
    // Somewhere 12–24 m away on the local tangent plane, a little above the ground.
    const ang = this.rnd() * Math.PI * 2;
    const d = 12 + this.rnd() * 12;
    const f = p.forward;
    const u = p.up;
    const rx = f.y * u.z - f.z * u.y;
    const ry = f.z * u.x - f.x * u.z;
    const rz = f.x * u.y - f.y * u.x;
    const cs = Math.cos(ang) * d;
    const sn = Math.sin(ang) * d;
    const pos = { x: p.eye.x + f.x * cs + rx * sn + u.x * 1.5, y: p.eye.y + f.y * cs + ry * sn + u.y * 1.5, z: p.eye.z + f.z * cs + rz * sn + u.z * 1.5 };
    const rate = (BIOME_CHIRP_RATE[biome] ?? 1) * (1 + (this.rnd() * 2 - 1) * 0.06);
    if (a.play('alienChirp', { position: pos, rate })) this.chirps++;
  }

  /** Consume one render's feedback. `reloadProgress` is the weapon's real progress (null = idle). */
  update(dt: number, events: readonly FeedbackEvent[], reloadProgress: number | null, world: AudioContextInfo | null = null): void {
    this.time += dt;
    const a = this.audio;
    for (const e of events) {
      switch (e.type) {
        case 'shot': {
          const weapon = e.record.weapon as WeaponId;
          a.play(SHOT_SOUND[weapon] ?? 'carbineShot');
          // Impacts are spatial; every other one is enough at 8 shots/s (voice budget). Scatter:
          // up to two impact voices for the whole pattern.
          let impacts = 0;
          for (const p of e.record.pellets) {
            if (!p.hit || p.targetKind === 'enemy') continue;
            if (weapon === 'rivetCarbine' && this.impactToggle++ % 2 !== 0) break;
            a.play(p.targetKind === 'deposit' ? 'impactCrystal' : 'impactRock', { position: p.point, volume: weapon === 'scatterDrill' ? 0.7 : 0.9 });
            if (++impacts >= (weapon === 'scatterDrill' ? 2 : 1)) break;
          }
          for (const link of e.record.chain) a.play('arcChain', { position: link.to });
          break;
        }
        case 'dryFire':
          a.play('dryClick');
          break;
        case 'reloadStart':
          this.reloading = true;
          this.reloadCue = 0;
          this.reloadWeapon = e.weapon;
          break;
        case 'reloadCancelled':
          this.reloading = false;
          break;
        case 'reloadComplete':
          // Play any remaining phase cues (e.g. a very short reload).
          {
            const cues = RELOAD_CUES[this.reloadWeapon];
            while (this.reloading && this.reloadCue < cues.length) a.play(cues[this.reloadCue++]![1]);
          }
          this.reloading = false;
          break;
        case 'swapStart':
          a.play('swap');
          break;
        case 'beamStart':
          this.beam = true;
          a.startLoop('mining', 'miningLoop', { attack: 0.08 });
          break;
        case 'beamStop':
          this.beam = false;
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
          } else a.play('heal');
          break;
        case 'hitMarker':
          if (e.targetKind === 'deposit') break;
          if (e.kill) a.play('killConfirm');
          else if (e.crit) a.play('hitCrit');
          else a.play('hitTick');
          break;
        case 'enemy':
          this.enemyCue(e.ev);
          break;
        case 'environment': {
          const ev = e.ev;
          if (ev.type === 'podRupture') a.play('podRupture', { position: ev.position });
          else if (ev.type === 'podBlast') a.play('podBlast', { position: ev.position });
          else if (ev.type === 'veinSevered') a.play('veinSever', { position: ev.position });
          else if (ev.type === 'podHit' || ev.type === 'veinHit') a.play('impactRock', { position: ev.position, volume: 0.6 });
          break;
        }
        case 'hazard':
          if (e.ev.type === 'poolSpawn') a.play('hazardForm', { position: e.ev.position });
          else if (e.ev.type === 'poolTick') a.play('hazardTick');
          break;
        case 'alarmBand':
          if (e.band > e.previous) a.play('alarmRise');
          break;
        case 'globalTier':
          // Audio drop, then the network-wake bass hit + throb (stinger bypasses the duck).
          a.duck(0.85, 0.06, 0.45, 1.6);
          a.play('networkWake', { delay: 0.32, stinger: true });
          break;
        case 'projectile':
          if (e.ev.type === 'impact' && !e.ev.hitPlayer) a.play('sporeImpact', { position: e.ev.position, volume: 0.8 });
          break;
        case 'playerDamaged':
          if (e.shieldBroken) a.play('shieldBreak');
          else if (e.shieldDamage > 0) a.play('shieldHit');
          if (e.healthDamage > 0) a.play('hpDamage');
          if (e.kind === 'projectile') a.play('sporeImpact', { volume: 0.7 });
          break;
        case 'shieldRegen':
          a.play('shieldRegen');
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
    // Loops follow state, not only edges: a loop whose buffer was still rendering (or that a pause
    // stopped) starts as soon as it can while the action continues.
    if (this.beam && !a.hasLoop('mining')) a.startLoop('mining', 'miningLoop', { attack: 0.08 });
    if (world && dt > 0) this.continuous(dt, world);
    // Reload phases follow the actual progress (so they match any reload duration).
    if (this.reloading && reloadProgress !== null) {
      const cues = RELOAD_CUES[this.reloadWeapon];
      while (this.reloadCue < cues.length && reloadProgress >= cues[this.reloadCue]![0]) a.play(cues[this.reloadCue++]![1]);
    }
  }

  private enemyCue(ev: Extract<FeedbackEvent, { type: 'enemy' }>['ev']): void {
    const a = this.audio;
    switch (ev.type) {
      case 'spawn': {
        const c = SPECIES_CUES[ev.species];
        if (!c) break;
        if (ev.emerge) a.play(c.spawn, { position: ev.position });
        // First contact: a distant call so the player looks for it (paired with the HUD marker).
        if (ev.intro) a.play('threatCue', { position: ev.position, volume: 1 });
        break;
      }
      case 'telegraph': {
        const c = SPECIES_CUES[ev.species];
        if (ev.species === 'nodekeeper') {
          a.play(NODE_TELL[ev.attack ?? 0] ?? 'nodeWaveTell', { position: ev.position });
          a.duckMusic(0.3, 0.05, 0.6, 0.8);
        }
        else if (c) a.play(c.telegraph, { position: ev.position });
        break;
      }
      case 'strike': {
        const c = SPECIES_CUES[ev.species];
        if (ev.species === 'nodekeeper') {
          if (ev.attack === 1) a.play('nodeFan', { position: ev.position });
        } else if (c && ev.species !== 'skitter') a.play(c.attack, { position: ev.position });
        break;
      }
      case 'bite':
        if (ev.species === 'bulwark') a.play('bulwarkImpact', { position: ev.position, volume: ev.hit ? 1 : 0.6 });
        else a.play('skitterBite', { position: ev.position, volume: ev.hit ? 1 : 0.7 });
        break;
      case 'landing':
        a.play('leaperLand', { position: ev.position, volume: ev.hit ? 1 : 0.8 });
        break;
      case 'impact':
        a.play('bulwarkImpact', { position: ev.position });
        break;
      case 'wave':
        a.play('nodeWave', { position: ev.position });
        break;
      case 'summon':
        a.play('nodeSummon', { position: ev.position });
        break;
      case 'enrage':
        a.play('nodeEnrage', { position: ev.position });
        break;
      case 'hit': {
        const c = SPECIES_CUES[ev.species];
        if (c && !ev.killed) a.play(c.hit, { position: ev.position });
        if (ev.armoured) a.play('hitArmour');
        break;
      }
      case 'death': {
        const c = SPECIES_CUES[ev.species];
        if (c) a.play(c.death, { position: ev.position });
        this.lastStep.delete(ev.id);
        break;
      }
      default:
        break;
    }
  }

  /** Movement cues for the nearest moving creatures + low-health heartbeat. */
  private continuous(dt: number, w: AudioContextInfo): void {
    const a = this.audio;
    const near = this.near;
    near.length = 0;
    for (const e of w.enemies) {
      if (e.state === 'death' || e.state === 'spawn') continue;
      const d = Math.hypot(e.foot.x - w.listener.x, e.foot.y - w.listener.y, e.foot.z - w.listener.z);
      if (d < 18) near.push(e);
    }
    near.sort((p, q) => Math.hypot(p.foot.x - w.listener.x, p.foot.y - w.listener.y, p.foot.z - w.listener.z) - Math.hypot(q.foot.x - w.listener.x, q.foot.y - w.listener.y, q.foot.z - w.listener.z));
    for (let i = 0; i < near.length; i++) {
      const e = near[i]!;
      const c = SPECIES_CUES[e.species];
      if (!c) continue;
      const last = this.lastStep.get(e.id);
      if (last === undefined) {
        this.lastStep.set(e.id, e.gait);
        continue;
      }
      if (e.gait - last >= c.moveEvery) {
        this.lastStep.set(e.id, e.gait);
        if (i < 3) a.play(c.move, { position: e.foot, volume: 0.9 });
      }
    }
    if (this.lastStep.size > 64) this.lastStep.clear();
    // Spore pass-by: a projectile's closest approach within 4.5 m (it missed) whooshes past.
    if (w.projectiles) {
      const seen = this.projSeen;
      for (const p of w.projectiles) {
        if (!p.active) continue;
        const d = Math.hypot(p.pos.x - w.listener.x, p.pos.y - w.listener.y, p.pos.z - w.listener.z);
        const prev = seen.get(p.serial);
        if (prev !== undefined && prev >= 0 && prev < PASS_BY && d > prev + 0.02) {
          a.play('sporeWhiz', { position: p.pos });
          seen.set(p.serial, -1);
          this.passBys++;
        } else if (prev === undefined || prev >= 0) seen.set(p.serial, Math.min(d, prev ?? d));
      }
      if (seen.size > 64) seen.clear();
    }
    // Heartbeat below 30 % health, faster when lower.
    if (!w.dead && w.healthFraction < 0.3) {
      this.heartbeatIn -= dt;
      if (this.heartbeatIn <= 0) {
        a.play('heartbeat', { volume: 0.6 + (0.3 - w.healthFraction) * 1.3 });
        this.heartbeatIn = 0.65 + w.healthFraction * 1.4;
      }
    } else this.heartbeatIn = 0;
  }

  /** Session end / pause / death: stop loops immediately. */
  stop(): void {
    this.channeling = false;
    this.audio.stopLoops();
    this.audio.setAmbience(null);
    this.reloading = false;
    this.rush = false;
    this.beam = false;
    this.stride = 0;
  }
}
