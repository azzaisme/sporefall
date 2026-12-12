/**
 * SoundBank — the procedurally rendered SFX set (spec §13 weapon / mining / reward cues) and its
 * mixing metadata. Rendering is pure (`Synth`); this module only turns arrays into AudioBuffers.
 * Each id has 1–5 variations; playback adds ±6 % pitch variation (except musical pickup notes).
 */
import * as S from './Synth';

export type SoundId =
  | 'carbineShot' | 'dryClick' | 'reloadOut' | 'reloadIn' | 'reloadBolt' | 'swap'
  | 'miningLoop' | 'miningSparks' | 'crystalFracture' | 'shatterChime'
  | 'pickup0' | 'pickup1' | 'pickup2' | 'pickup3' | 'pickup4' | 'pickup5' | 'pickup6' | 'pickup7'
  | 'impactRock' | 'impactCrystal' | 'hitTick'
  | 'skitterSpawn' | 'skitterChitter' | 'skitterTelegraph' | 'skitterBite' | 'skitterHit' | 'skitterDeath'
  | 'sporelingSpawn' | 'sporelingStep' | 'sporelingTelegraph' | 'sporelingSpit' | 'sporelingHit' | 'sporelingDeath'
  | 'sporeImpact' | 'hitCrit' | 'hitArmour' | 'killConfirm'
  | 'shieldHit' | 'shieldBreak' | 'shieldRegen' | 'hpDamage' | 'heal' | 'heartbeat' | 'threatCue'
  | 'launchSwell' | 'flightRush' | 'captureRumble' | 'landingImpact' | 'padReady' | 'launchDenied'
  | 'scatterShot' | 'arcShot' | 'arcChain' | 'scatterOpen' | 'shellIn' | 'scatterClose' | 'cellOut' | 'cellIn' | 'arcCharge'
  | 'upgradeBuy' | 'upgradeDenied' | 'uiFocus'
  | 'leaperSpawn' | 'leaperStep' | 'leaperTelegraph' | 'leaperPounce' | 'leaperLand' | 'leaperHit' | 'leaperDeath'
  | 'bulwarkSpawn' | 'bulwarkStep' | 'bulwarkTelegraph' | 'bulwarkCharge' | 'bulwarkImpact' | 'bulwarkHit' | 'bulwarkDeath'
  | 'nodekeeperSpawn' | 'nodekeeperStep' | 'nodeWaveTell' | 'nodeWave' | 'nodeFanTell' | 'nodeFan' | 'nodeRootTell' | 'nodeSummon' | 'nodeEnrage' | 'nodekeeperHit' | 'nodekeeperDeath'
  | 'podRupture' | 'podBlast' | 'veinSever' | 'hazardForm' | 'hazardTick' | 'alarmRise' | 'networkWake'
  | 'tendrilCut' | 'heartReveal' | 'heartPulse' | 'harvestChannel' | 'waveStart' | 'encounterStart' | 'abortHarvest'
  | 'beaconStart' | 'countdownWarn' | 'shuttleArrival' | 'rampOpen' | 'shuttleLaunch' | 'stingSuccess' | 'stingFailure';

export interface SoundDef {
  readonly variants: number;
  /** 0 ambience … 3 UI/rewards/attacks (voice stealing). */
  readonly priority: number;
  readonly volume: number;
  readonly pitchVariation: number;
  readonly render: (sr: number, seed: number) => Float32Array;
}

const pickup = (i: number): SoundDef => ({ variants: 1, priority: 3, volume: 0.55, pitchVariation: 0, render: (sr, seed) => S.pickupNote(sr, seed, S.PICKUP_MOTIF_HZ[i]!) });

export const SOUND_DEFS: Readonly<Record<SoundId, SoundDef>> = {
  carbineShot: { variants: 4, priority: 2, volume: 0.62, pitchVariation: 0.06, render: S.carbineShot },
  dryClick: { variants: 2, priority: 2, volume: 0.7, pitchVariation: 0.06, render: S.dryClick },
  reloadOut: { variants: 1, priority: 2, volume: 0.75, pitchVariation: 0.04, render: S.reloadOut },
  reloadIn: { variants: 1, priority: 2, volume: 0.8, pitchVariation: 0.04, render: S.reloadIn },
  reloadBolt: { variants: 1, priority: 2, volume: 0.8, pitchVariation: 0.04, render: S.reloadBolt },
  swap: { variants: 1, priority: 2, volume: 0.6, pitchVariation: 0.05, render: S.swap },
  miningLoop: { variants: 1, priority: 2, volume: 0.42, pitchVariation: 0, render: (sr, seed) => S.miningLoop(sr, seed, 2) },
  miningSparks: { variants: 4, priority: 1, volume: 0.35, pitchVariation: 0.06, render: S.miningSparks },
  crystalFracture: { variants: 3, priority: 2, volume: 0.7, pitchVariation: 0.06, render: S.crystalFracture },
  shatterChime: { variants: 2, priority: 3, volume: 0.85, pitchVariation: 0.03, render: S.shatterChime },
  pickup0: pickup(0), pickup1: pickup(1), pickup2: pickup(2), pickup3: pickup(3),
  pickup4: pickup(4), pickup5: pickup(5), pickup6: pickup(6), pickup7: pickup(7),
  impactRock: { variants: 4, priority: 1, volume: 0.45, pitchVariation: 0.06, render: S.impactRock },
  impactCrystal: { variants: 3, priority: 1, volume: 0.5, pitchVariation: 0.06, render: S.impactCrystal },
  hitTick: { variants: 1, priority: 3, volume: 0.4, pitchVariation: 0.03, render: S.hitTick },
  skitterSpawn: { variants: 2, priority: 2, volume: 0.85, pitchVariation: 0.06, render: S.skitterSpawn },
  skitterChitter: { variants: 4, priority: 1, volume: 0.42, pitchVariation: 0.06, render: S.skitterChitter },
  skitterTelegraph: { variants: 2, priority: 3, volume: 0.8, pitchVariation: 0.05, render: S.skitterTelegraph },
  skitterBite: { variants: 3, priority: 3, volume: 0.85, pitchVariation: 0.06, render: S.skitterBite },
  skitterHit: { variants: 3, priority: 2, volume: 0.6, pitchVariation: 0.06, render: S.skitterHit },
  skitterDeath: { variants: 2, priority: 2, volume: 0.85, pitchVariation: 0.05, render: S.skitterDeath },
  sporelingSpawn: { variants: 2, priority: 2, volume: 0.85, pitchVariation: 0.05, render: S.sporelingSpawn },
  sporelingStep: { variants: 3, priority: 1, volume: 0.5, pitchVariation: 0.06, render: S.sporelingStep },
  sporelingTelegraph: { variants: 2, priority: 3, volume: 0.8, pitchVariation: 0.04, render: S.sporelingTelegraph },
  sporelingSpit: { variants: 3, priority: 3, volume: 0.9, pitchVariation: 0.05, render: S.sporelingSpit },
  sporelingHit: { variants: 3, priority: 2, volume: 0.6, pitchVariation: 0.06, render: S.sporelingHit },
  sporelingDeath: { variants: 2, priority: 2, volume: 0.85, pitchVariation: 0.05, render: S.sporelingDeath },
  sporeImpact: { variants: 3, priority: 2, volume: 0.65, pitchVariation: 0.06, render: S.sporeImpact },
  hitCrit: { variants: 2, priority: 3, volume: 0.5, pitchVariation: 0.03, render: S.hitCrit },
  hitArmour: { variants: 2, priority: 3, volume: 0.5, pitchVariation: 0.05, render: S.hitArmour },
  killConfirm: { variants: 1, priority: 3, volume: 0.6, pitchVariation: 0.02, render: S.killConfirm },
  shieldHit: { variants: 3, priority: 3, volume: 0.7, pitchVariation: 0.05, render: S.shieldHit },
  shieldBreak: { variants: 1, priority: 3, volume: 0.85, pitchVariation: 0.02, render: S.shieldBreak },
  shieldRegen: { variants: 1, priority: 2, volume: 0.45, pitchVariation: 0, render: S.shieldRegen },
  hpDamage: { variants: 3, priority: 3, volume: 0.85, pitchVariation: 0.05, render: S.hpDamage },
  heal: { variants: 1, priority: 3, volume: 0.6, pitchVariation: 0, render: S.heal },
  heartbeat: { variants: 1, priority: 3, volume: 0.7, pitchVariation: 0, render: S.heartbeat },
  threatCue: { variants: 2, priority: 3, volume: 1, pitchVariation: 0.03, render: S.threatCue },
  launchSwell: { variants: 2, priority: 3, volume: 0.85, pitchVariation: 0.04, render: S.launchSwell },
  flightRush: { variants: 1, priority: 2, volume: 0.5, pitchVariation: 0, render: (sr, seed) => S.flightRush(sr, seed, 2) },
  captureRumble: { variants: 1, priority: 3, volume: 0.8, pitchVariation: 0.03, render: S.captureRumble },
  landingImpact: { variants: 2, priority: 3, volume: 0.9, pitchVariation: 0.05, render: S.landingImpact },
  padReady: { variants: 1, priority: 3, volume: 0.45, pitchVariation: 0, render: S.padReady },
  launchDenied: { variants: 1, priority: 3, volume: 0.6, pitchVariation: 0, render: S.launchDenied },
  scatterShot: { variants: 3, priority: 2, volume: 0.8, pitchVariation: 0.05, render: S.scatterShot },
  arcShot: { variants: 3, priority: 2, volume: 0.62, pitchVariation: 0.05, render: S.arcShot },
  arcChain: { variants: 3, priority: 2, volume: 0.5, pitchVariation: 0.06, render: S.arcChain },
  scatterOpen: { variants: 1, priority: 2, volume: 0.75, pitchVariation: 0.04, render: S.scatterOpen },
  shellIn: { variants: 2, priority: 2, volume: 0.75, pitchVariation: 0.05, render: S.shellIn },
  scatterClose: { variants: 1, priority: 2, volume: 0.8, pitchVariation: 0.04, render: S.scatterClose },
  cellOut: { variants: 1, priority: 2, volume: 0.7, pitchVariation: 0.04, render: S.cellOut },
  cellIn: { variants: 1, priority: 2, volume: 0.75, pitchVariation: 0.04, render: S.cellIn },
  arcCharge: { variants: 1, priority: 2, volume: 0.6, pitchVariation: 0.03, render: S.arcCharge },
  upgradeBuy: { variants: 1, priority: 3, volume: 0.7, pitchVariation: 0, render: S.upgradeBuy },
  upgradeDenied: { variants: 1, priority: 3, volume: 0.6, pitchVariation: 0, render: S.upgradeDenied },
  uiFocus: { variants: 2, priority: 3, volume: 0.35, pitchVariation: 0.02, render: S.uiFocus },
  leaperSpawn: { variants: 1, priority: 2, volume: 0.8, pitchVariation: 0.05, render: S.leaperSpawn },
  leaperStep: { variants: 2, priority: 1, volume: 0.4, pitchVariation: 0.06, render: S.leaperStep },
  leaperTelegraph: { variants: 2, priority: 3, volume: 0.85, pitchVariation: 0.04, render: S.leaperTelegraph },
  leaperPounce: { variants: 1, priority: 3, volume: 0.7, pitchVariation: 0.05, render: S.leaperPounce },
  leaperLand: { variants: 2, priority: 3, volume: 0.9, pitchVariation: 0.05, render: S.leaperLand },
  leaperHit: { variants: 2, priority: 2, volume: 0.6, pitchVariation: 0.06, render: S.leaperHit },
  leaperDeath: { variants: 1, priority: 2, volume: 0.85, pitchVariation: 0.05, render: S.leaperDeath },
  bulwarkSpawn: { variants: 1, priority: 2, volume: 0.9, pitchVariation: 0.04, render: S.bulwarkSpawn },
  bulwarkStep: { variants: 2, priority: 1, volume: 0.55, pitchVariation: 0.06, render: S.bulwarkStep },
  bulwarkTelegraph: { variants: 1, priority: 3, volume: 0.9, pitchVariation: 0.03, render: S.bulwarkTelegraph },
  bulwarkCharge: { variants: 1, priority: 3, volume: 0.85, pitchVariation: 0.04, render: S.bulwarkCharge },
  bulwarkImpact: { variants: 1, priority: 3, volume: 0.95, pitchVariation: 0.04, render: S.bulwarkImpact },
  bulwarkHit: { variants: 2, priority: 2, volume: 0.6, pitchVariation: 0.06, render: S.bulwarkHit },
  bulwarkDeath: { variants: 1, priority: 2, volume: 0.9, pitchVariation: 0.04, render: S.bulwarkDeath },
  nodekeeperSpawn: { variants: 1, priority: 3, volume: 1, pitchVariation: 0.02, render: S.nodekeeperSpawn },
  nodekeeperStep: { variants: 2, priority: 1, volume: 0.55, pitchVariation: 0.06, render: S.nodekeeperStep },
  nodeWaveTell: { variants: 1, priority: 3, volume: 0.95, pitchVariation: 0.02, render: S.nodeWaveTell },
  nodeWave: { variants: 1, priority: 3, volume: 1, pitchVariation: 0.03, render: S.nodeWave },
  nodeFanTell: { variants: 1, priority: 3, volume: 0.85, pitchVariation: 0.03, render: S.nodeFanTell },
  nodeFan: { variants: 1, priority: 3, volume: 0.85, pitchVariation: 0.04, render: S.nodeFan },
  nodeRootTell: { variants: 1, priority: 3, volume: 0.9, pitchVariation: 0.03, render: S.nodeRootTell },
  nodeSummon: { variants: 1, priority: 3, volume: 0.8, pitchVariation: 0.04, render: S.nodeSummon },
  nodeEnrage: { variants: 1, priority: 3, volume: 1, pitchVariation: 0.02, render: S.nodeEnrage },
  nodekeeperHit: { variants: 2, priority: 2, volume: 0.6, pitchVariation: 0.06, render: S.nodekeeperHit },
  nodekeeperDeath: { variants: 1, priority: 3, volume: 1, pitchVariation: 0.02, render: S.nodekeeperDeath },
  podRupture: { variants: 1, priority: 3, volume: 0.75, pitchVariation: 0.05, render: S.podRupture },
  podBlast: { variants: 2, priority: 3, volume: 0.95, pitchVariation: 0.05, render: S.podBlast },
  veinSever: { variants: 1, priority: 3, volume: 0.9, pitchVariation: 0.03, render: S.veinSever },
  hazardForm: { variants: 1, priority: 2, volume: 0.6, pitchVariation: 0.06, render: S.hazardForm },
  hazardTick: { variants: 2, priority: 3, volume: 0.55, pitchVariation: 0.06, render: S.hazardTick },
  alarmRise: { variants: 1, priority: 3, volume: 0.55, pitchVariation: 0, render: S.alarmRise },
  networkWake: { variants: 1, priority: 3, volume: 1, pitchVariation: 0, render: S.networkWake },
  tendrilCut: { variants: 2, priority: 3, volume: 0.85, pitchVariation: 0.05, render: S.tendrilCut },
  heartReveal: { variants: 1, priority: 3, volume: 0.95, pitchVariation: 0, render: S.heartReveal },
  heartPulse: { variants: 1, priority: 3, volume: 1, pitchVariation: 0, render: S.heartPulse },
  harvestChannel: { variants: 1, priority: 3, volume: 0.6, pitchVariation: 0, render: S.harvestChannel },
  waveStart: { variants: 2, priority: 3, volume: 0.85, pitchVariation: 0.03, render: S.waveStart },
  encounterStart: { variants: 1, priority: 3, volume: 0.8, pitchVariation: 0, render: S.encounterStart },
  abortHarvest: { variants: 1, priority: 3, volume: 0.75, pitchVariation: 0, render: S.abortHarvest },
  beaconStart: { variants: 1, priority: 3, volume: 0.85, pitchVariation: 0, render: S.beaconStart },
  countdownWarn: { variants: 1, priority: 3, volume: 0.65, pitchVariation: 0, render: S.countdownWarn },
  shuttleArrival: { variants: 1, priority: 3, volume: 0.9, pitchVariation: 0, render: S.shuttleArrival },
  rampOpen: { variants: 1, priority: 3, volume: 0.75, pitchVariation: 0, render: S.rampOpen },
  shuttleLaunch: { variants: 1, priority: 3, volume: 0.95, pitchVariation: 0, render: S.shuttleLaunch },
  stingSuccess: { variants: 1, priority: 3, volume: 0.9, pitchVariation: 0, render: S.stingSuccess },
  stingFailure: { variants: 1, priority: 3, volume: 0.9, pitchVariation: 0, render: S.stingFailure },
};

export const SOUND_IDS = Object.keys(SOUND_DEFS) as SoundId[];

export type SoundBank = Readonly<Record<SoundId, readonly AudioBuffer[]>>;

/** Pure render of every variation as Float32Arrays (tests use this without Web Audio). */
export function renderSoundData(sampleRate: number): Record<SoundId, Float32Array[]> {
  const out = {} as Record<SoundId, Float32Array[]>;
  let seed = 0x50f7;
  for (const id of SOUND_IDS) {
    const d = SOUND_DEFS[id];
    out[id] = [];
    for (let v = 0; v < d.variants; v++) out[id].push(d.render(sampleRate, (seed = (seed * 1664525 + 1013904223) >>> 0)));
  }
  return out;
}

export function renderSoundBank(ctx: BaseAudioContext): SoundBank {
  const data = renderSoundData(ctx.sampleRate);
  const bank = {} as Record<SoundId, AudioBuffer[]>;
  for (const id of SOUND_IDS) {
    bank[id] = data[id].map((arr) => {
      const b = ctx.createBuffer(1, arr.length, ctx.sampleRate);
      b.copyToChannel(arr as Float32Array<ArrayBuffer>, 0);
      return b;
    });
  }
  return bank;
}

/** Pickup note id for a position in the ascending motif. */
export function pickupSound(step: number): SoundId {
  return `pickup${Math.max(0, Math.min(7, step))}` as SoundId;
}
