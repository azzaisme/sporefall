/**
 * AudioJobs — the list of procedural render jobs (light: metadata only, safe for the main bundle).
 * Order matters: UI cues first (they can sound on the very next click), then the title score
 * (`explore` + `motif`), the core gameplay cues and ambience beds, the remaining stems, ornaments,
 * stings and everything else. `AudioRender.renderJob` executes one job (worker or fallback).
 */
import { ORNAMENTS, STEM_IDS, type StemId, type StingId } from './Music';
import { SOUND_DEFS, SOUND_IDS, soundRate, soundSeeds, type SoundId } from './SoundBank';

export type RenderJob =
  | { readonly kind: 'sfx'; readonly id: SoundId; readonly variant: number; readonly seed: number; readonly sr: number }
  | { readonly kind: 'stem'; readonly id: StemId }
  | { readonly kind: 'ornament'; readonly index: number }
  | { readonly kind: 'sting'; readonly id: StingId };

export interface RenderResult {
  readonly job: RenderJob;
  readonly sr: number;
  readonly channels: Float32Array[];
  /** Render time (ms) wherever it ran. */
  readonly ms: number;
}

const FIRST: readonly SoundId[] = ['uiClick', 'uiBack', 'uiFocus', 'ambDrone', 'ambSun'];
const CORE: readonly SoundId[] = [
  'carbineShot', 'dryClick', 'reloadOut', 'reloadIn', 'reloadBolt', 'swap', 'miningLoop', 'miningSparks', 'crystalFracture', 'shatterChime',
  'impactRock', 'impactCrystal', 'hitTick', 'footRock', 'footGlass', 'footCinder', 'footFungal', 'jumpPush', 'dashThrust', 'landSoft', 'landHeavy',
  'bedCalm', 'bedGlass', 'bedCinder', 'bedOrganic', 'bedOutpost',
];

export function buildJobs(contextRate: number): RenderJob[] {
  const seeds = soundSeeds();
  const sfx = (id: SoundId): RenderJob[] => seeds[id].map((seed, variant) => ({ kind: 'sfx', id, variant, seed, sr: soundRate(id, contextRate) }) as const);
  const jobs: RenderJob[] = [];
  const done = new Set<SoundId>();
  const add = (ids: readonly SoundId[]) => {
    for (const id of ids) {
      if (done.has(id)) continue;
      done.add(id);
      jobs.push(...sfx(id));
    }
  };
  add(FIRST);
  jobs.push({ kind: 'stem', id: 'explore' }, { kind: 'stem', id: 'motif' });
  add(CORE);
  // Pickups and enemy cues next (priority 3 first).
  add(SOUND_IDS.filter((id) => SOUND_DEFS[id].priority === 3));
  for (const id of STEM_IDS) if (id !== 'explore' && id !== 'motif') jobs.push({ kind: 'stem', id });
  add(SOUND_IDS);
  for (let i = 0; i < ORNAMENTS.length; i++) jobs.push({ kind: 'ornament', index: i });
  jobs.push({ kind: 'sting', id: 'success' }, { kind: 'sting', id: 'failure' });
  return jobs;
}

