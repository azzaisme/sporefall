/**
 * SoundBank — the procedurally rendered SFX set (spec §13 weapon / mining / reward cues) and its
 * mixing metadata only (recipes live in `SoundRecipes`, rendered off the main thread).
 * Each id has 1–5 variations; playback adds ±6 % pitch variation (except musical pickup notes).
 */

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
  | 'beaconStart' | 'countdownWarn' | 'shuttleArrival' | 'rampOpen' | 'shuttleLaunch'
  | 'footRock' | 'footGlass' | 'footCinder' | 'footFungal' | 'jumpPush' | 'dashThrust' | 'landSoft' | 'landHeavy'
  | 'uiClick' | 'uiBack' | 'objectiveComplete'
  | 'ambDrone' | 'ambSun' | 'bedCalm' | 'bedGlass' | 'bedCinder' | 'bedOrganic' | 'bedOutpost' | 'alienChirp' | 'sporeWhiz';

/**
 * Spatial reach (PannerNode distance model per class): `near` = impacts/steps (fall off fast),
 * `far` = telegraphs/attacks/landmark cues that must read across a small planet, `ambient` = chirps.
 */
export type SoundReach = 'near' | 'far' | 'ambient';

export interface SoundDef {
  readonly variants: number;
  /** 0 ambience … 3 UI/rewards/attacks (voice stealing). */
  readonly priority: number;
  readonly volume: number;
  readonly pitchVariation: number;
  /** Render sample rate override (ambience beds are rendered at 24 kHz to save memory). */
  readonly rate?: number;
  /** Seamless loop (no end fade; looped by the player). */
  readonly loop?: boolean;
  readonly reach?: SoundReach;
}

const pickup = (_i: number): SoundDef => ({ variants: 3, priority: 3, volume: 0.55, pitchVariation: 0 });

export const SOUND_DEFS: Readonly<Record<SoundId, SoundDef>> = {
  carbineShot: { variants: 4, priority: 2, volume: 0.62, pitchVariation: 0.06 },
  dryClick: { variants: 3, priority: 2, volume: 0.7, pitchVariation: 0.06 },
  reloadOut: { variants: 1, priority: 2, volume: 0.75, pitchVariation: 0.04 },
  reloadIn: { variants: 1, priority: 2, volume: 0.8, pitchVariation: 0.04 },
  reloadBolt: { variants: 1, priority: 2, volume: 0.8, pitchVariation: 0.04 },
  swap: { variants: 1, priority: 2, volume: 0.6, pitchVariation: 0.05 },
  miningLoop: { variants: 1, priority: 2, volume: 0.42, pitchVariation: 0, loop: true },
  miningSparks: { variants: 4, priority: 1, volume: 0.35, pitchVariation: 0.06 },
  crystalFracture: { variants: 3, priority: 2, volume: 0.7, pitchVariation: 0.06 },
  shatterChime: { variants: 2, priority: 3, volume: 0.85, pitchVariation: 0.03 },
  pickup0: pickup(0), pickup1: pickup(1), pickup2: pickup(2), pickup3: pickup(3),
  pickup4: pickup(4), pickup5: pickup(5), pickup6: pickup(6), pickup7: pickup(7),
  impactRock: { variants: 4, priority: 1, volume: 0.45, pitchVariation: 0.06 },
  impactCrystal: { variants: 4, priority: 1, volume: 0.5, pitchVariation: 0.06 },
  hitTick: { variants: 3, priority: 3, volume: 0.7, pitchVariation: 0.03 },
  skitterSpawn: { variants: 2, priority: 2, volume: 0.85, pitchVariation: 0.06, reach: 'far' },
  skitterChitter: { variants: 4, priority: 1, volume: 0.42, pitchVariation: 0.06 },
  skitterTelegraph: { variants: 2, priority: 3, volume: 0.8, pitchVariation: 0.05, reach: 'far' },
  skitterBite: { variants: 4, priority: 3, volume: 1, pitchVariation: 0.06, reach: 'far' },
  skitterHit: { variants: 4, priority: 2, volume: 0.6, pitchVariation: 0.06 },
  skitterDeath: { variants: 2, priority: 2, volume: 0.85, pitchVariation: 0.05 },
  sporelingSpawn: { variants: 2, priority: 2, volume: 0.85, pitchVariation: 0.05, reach: 'far' },
  sporelingStep: { variants: 4, priority: 1, volume: 0.5, pitchVariation: 0.06 },
  sporelingTelegraph: { variants: 2, priority: 3, volume: 0.8, pitchVariation: 0.04, reach: 'far' },
  sporelingSpit: { variants: 3, priority: 3, volume: 0.9, pitchVariation: 0.05, reach: 'far' },
  sporelingHit: { variants: 4, priority: 2, volume: 0.6, pitchVariation: 0.06 },
  sporelingDeath: { variants: 2, priority: 2, volume: 0.85, pitchVariation: 0.05 },
  sporeImpact: { variants: 3, priority: 2, volume: 0.65, pitchVariation: 0.06 },
  hitCrit: { variants: 3, priority: 3, volume: 0.5, pitchVariation: 0.03 },
  hitArmour: { variants: 3, priority: 3, volume: 0.5, pitchVariation: 0.05 },
  killConfirm: { variants: 3, priority: 3, volume: 0.6, pitchVariation: 0.02 },
  shieldHit: { variants: 4, priority: 3, volume: 0.7, pitchVariation: 0.05 },
  shieldBreak: { variants: 1, priority: 3, volume: 0.85, pitchVariation: 0.02 },
  shieldRegen: { variants: 1, priority: 2, volume: 0.45, pitchVariation: 0 },
  hpDamage: { variants: 4, priority: 3, volume: 0.85, pitchVariation: 0.05 },
  heal: { variants: 1, priority: 3, volume: 0.6, pitchVariation: 0 },
  heartbeat: { variants: 1, priority: 3, volume: 0.7, pitchVariation: 0 },
  threatCue: { variants: 2, priority: 3, volume: 1, pitchVariation: 0.03, reach: 'far' },
  launchSwell: { variants: 2, priority: 3, volume: 0.85, pitchVariation: 0.04 },
  flightRush: { variants: 1, priority: 2, volume: 0.5, pitchVariation: 0, loop: true },
  captureRumble: { variants: 1, priority: 3, volume: 0.8, pitchVariation: 0.03 },
  landingImpact: { variants: 2, priority: 3, volume: 0.9, pitchVariation: 0.05 },
  padReady: { variants: 1, priority: 3, volume: 0.45, pitchVariation: 0 },
  launchDenied: { variants: 1, priority: 3, volume: 0.6, pitchVariation: 0 },
  scatterShot: { variants: 3, priority: 2, volume: 0.8, pitchVariation: 0.05 },
  arcShot: { variants: 3, priority: 2, volume: 0.62, pitchVariation: 0.05 },
  arcChain: { variants: 4, priority: 2, volume: 0.5, pitchVariation: 0.06 },
  scatterOpen: { variants: 1, priority: 2, volume: 0.75, pitchVariation: 0.04 },
  shellIn: { variants: 3, priority: 2, volume: 0.75, pitchVariation: 0.05 },
  scatterClose: { variants: 1, priority: 2, volume: 0.8, pitchVariation: 0.04 },
  cellOut: { variants: 1, priority: 2, volume: 0.7, pitchVariation: 0.04 },
  cellIn: { variants: 1, priority: 2, volume: 0.75, pitchVariation: 0.04 },
  arcCharge: { variants: 1, priority: 2, volume: 0.6, pitchVariation: 0.03 },
  upgradeBuy: { variants: 1, priority: 3, volume: 0.7, pitchVariation: 0 },
  upgradeDenied: { variants: 1, priority: 3, volume: 0.6, pitchVariation: 0 },
  uiFocus: { variants: 3, priority: 3, volume: 0.35, pitchVariation: 0.02 },
  leaperSpawn: { variants: 1, priority: 2, volume: 0.8, pitchVariation: 0.05, reach: 'far' },
  leaperStep: { variants: 4, priority: 1, volume: 0.4, pitchVariation: 0.06 },
  leaperTelegraph: { variants: 2, priority: 3, volume: 0.85, pitchVariation: 0.04, reach: 'far' },
  leaperPounce: { variants: 1, priority: 3, volume: 0.7, pitchVariation: 0.05, reach: 'far' },
  leaperLand: { variants: 2, priority: 3, volume: 0.9, pitchVariation: 0.05, reach: 'far' },
  leaperHit: { variants: 3, priority: 2, volume: 0.6, pitchVariation: 0.06 },
  leaperDeath: { variants: 1, priority: 2, volume: 0.85, pitchVariation: 0.05 },
  bulwarkSpawn: { variants: 1, priority: 2, volume: 0.9, pitchVariation: 0.04, reach: 'far' },
  bulwarkStep: { variants: 4, priority: 1, volume: 0.55, pitchVariation: 0.06 },
  bulwarkTelegraph: { variants: 1, priority: 3, volume: 0.9, pitchVariation: 0.03, reach: 'far' },
  bulwarkCharge: { variants: 1, priority: 3, volume: 0.85, pitchVariation: 0.04, reach: 'far' },
  bulwarkImpact: { variants: 1, priority: 3, volume: 0.95, pitchVariation: 0.04, reach: 'far' },
  bulwarkHit: { variants: 3, priority: 2, volume: 0.6, pitchVariation: 0.06 },
  bulwarkDeath: { variants: 1, priority: 2, volume: 0.9, pitchVariation: 0.04 },
  nodekeeperSpawn: { variants: 1, priority: 3, volume: 1, pitchVariation: 0.02, reach: 'far' },
  nodekeeperStep: { variants: 4, priority: 1, volume: 0.55, pitchVariation: 0.06 },
  nodeWaveTell: { variants: 1, priority: 3, volume: 0.95, pitchVariation: 0.02, reach: 'far' },
  nodeWave: { variants: 1, priority: 3, volume: 1, pitchVariation: 0.03, reach: 'far' },
  nodeFanTell: { variants: 1, priority: 3, volume: 0.85, pitchVariation: 0.03, reach: 'far' },
  nodeFan: { variants: 1, priority: 3, volume: 0.85, pitchVariation: 0.04, reach: 'far' },
  nodeRootTell: { variants: 1, priority: 3, volume: 0.9, pitchVariation: 0.03, reach: 'far' },
  nodeSummon: { variants: 1, priority: 3, volume: 0.8, pitchVariation: 0.04, reach: 'far' },
  nodeEnrage: { variants: 1, priority: 3, volume: 1, pitchVariation: 0.02, reach: 'far' },
  nodekeeperHit: { variants: 3, priority: 2, volume: 0.6, pitchVariation: 0.06 },
  nodekeeperDeath: { variants: 1, priority: 3, volume: 1, pitchVariation: 0.02, reach: 'far' },
  podRupture: { variants: 1, priority: 3, volume: 0.75, pitchVariation: 0.05 },
  podBlast: { variants: 2, priority: 3, volume: 0.95, pitchVariation: 0.05, reach: 'far' },
  veinSever: { variants: 1, priority: 3, volume: 0.9, pitchVariation: 0.03 },
  hazardForm: { variants: 1, priority: 2, volume: 0.6, pitchVariation: 0.06 },
  hazardTick: { variants: 2, priority: 3, volume: 0.55, pitchVariation: 0.06 },
  alarmRise: { variants: 1, priority: 3, volume: 0.55, pitchVariation: 0 },
  networkWake: { variants: 1, priority: 3, volume: 1, pitchVariation: 0 },
  tendrilCut: { variants: 2, priority: 3, volume: 0.85, pitchVariation: 0.05, reach: 'far' },
  heartReveal: { variants: 1, priority: 3, volume: 0.95, pitchVariation: 0, reach: 'far' },
  heartPulse: { variants: 1, priority: 3, volume: 1, pitchVariation: 0 },
  harvestChannel: { variants: 1, priority: 3, volume: 0.6, pitchVariation: 0 },
  waveStart: { variants: 2, priority: 3, volume: 0.85, pitchVariation: 0.03 },
  encounterStart: { variants: 1, priority: 3, volume: 0.8, pitchVariation: 0 },
  abortHarvest: { variants: 1, priority: 3, volume: 0.75, pitchVariation: 0 },
  beaconStart: { variants: 1, priority: 3, volume: 0.85, pitchVariation: 0, reach: 'far' },
  countdownWarn: { variants: 1, priority: 3, volume: 0.65, pitchVariation: 0 },
  shuttleArrival: { variants: 1, priority: 3, volume: 0.9, pitchVariation: 0 },
  rampOpen: { variants: 1, priority: 3, volume: 0.75, pitchVariation: 0, reach: 'far' },
  shuttleLaunch: { variants: 1, priority: 3, volume: 0.95, pitchVariation: 0 },
  // Chunk 12: movement (spec §13 "footstep variations by rock type, jump, dash thrust, landing").
  footRock: { variants: 5, priority: 1, volume: 0.55, pitchVariation: 0.06 },
  footGlass: { variants: 5, priority: 1, volume: 0.52, pitchVariation: 0.06 },
  footCinder: { variants: 5, priority: 1, volume: 0.55, pitchVariation: 0.06 },
  footFungal: { variants: 5, priority: 1, volume: 0.58, pitchVariation: 0.06 },
  jumpPush: { variants: 3, priority: 2, volume: 0.5, pitchVariation: 0.05 },
  dashThrust: { variants: 3, priority: 2, volume: 0.62, pitchVariation: 0.05 },
  landSoft: { variants: 3, priority: 2, volume: 0.55, pitchVariation: 0.06 },
  landHeavy: { variants: 2, priority: 2, volume: 0.75, pitchVariation: 0.05 },
  // UI.
  uiClick: { variants: 3, priority: 3, volume: 0.42, pitchVariation: 0.02 },
  uiBack: { variants: 2, priority: 3, volume: 0.4, pitchVariation: 0.02 },
  objectiveComplete: { variants: 1, priority: 3, volume: 0.65, pitchVariation: 0 },
  // Ambience (beds are looped by AudioManager outside the SFX voice cap; chirps are spatial one-shots).
  ambDrone: { variants: 1, priority: 0, volume: 0.5, pitchVariation: 0, rate: 24000, loop: true },
  ambSun: { variants: 1, priority: 0, volume: 0.22, pitchVariation: 0, rate: 24000, loop: true },
  bedCalm: { variants: 1, priority: 0, volume: 0.32, pitchVariation: 0, rate: 24000, loop: true },
  bedGlass: { variants: 1, priority: 0, volume: 0.3, pitchVariation: 0, rate: 24000, loop: true },
  bedCinder: { variants: 1, priority: 0, volume: 0.28, pitchVariation: 0, rate: 24000, loop: true },
  bedOrganic: { variants: 1, priority: 0, volume: 0.34, pitchVariation: 0, rate: 24000, loop: true },
  bedOutpost: { variants: 1, priority: 0, volume: 0.3, pitchVariation: 0, rate: 24000, loop: true },
  alienChirp: { variants: 5, priority: 0, volume: 0.32, pitchVariation: 0.06, reach: 'ambient' },
  sporeWhiz: { variants: 3, priority: 2, volume: 0.6, pitchVariation: 0.06 },
};

export const SOUND_IDS = Object.keys(SOUND_DEFS) as SoundId[];

export type SoundBank = Partial<Record<SoundId, readonly AudioBuffer[]>>;

/** Deterministic seed per (id, variant): the same sequence the bank has always used. */
export function soundSeeds(): Record<SoundId, number[]> {
  const out = {} as Record<SoundId, number[]>;
  let seed = 0x50f7;
  for (const id of SOUND_IDS) {
    out[id] = [];
    for (let v = 0; v < SOUND_DEFS[id].variants; v++) out[id].push((seed = (seed * 1664525 + 1013904223) >>> 0));
  }
  return out;
}

/** Sample rate a cue is rendered at (its own override, else the context's). */
export const soundRate = (id: SoundId, contextRate: number): number => SOUND_DEFS[id].rate ?? contextRate;

/** Pickup note id for a position in the ascending motif. */
export function pickupSound(step: number): SoundId {
  return `pickup${Math.max(0, Math.min(7, step))}` as SoundId;
}
