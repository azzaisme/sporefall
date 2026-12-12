/**
 * AudioRender — executes one render job (pure; runs in the render worker or, as a fallback, in
 * main-thread slices). Spec §13 + "no main-thread hitches on Start".
 */
import { MUSIC_SR, renderOrnament, renderStem, renderSting } from './Music';
import { RECIPES } from './SoundRecipes';
import type { RenderJob, RenderResult } from './AudioJobs';

export type { RenderJob, RenderResult } from './AudioJobs';

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function renderJob(job: RenderJob): RenderResult {
  const t0 = now();
  switch (job.kind) {
    case 'sfx': {
      const data = RECIPES[job.id](job.sr, job.seed);
      return { job, sr: job.sr, channels: [data], ms: now() - t0 };
    }
    case 'stem': {
      const s = renderStem(job.id, MUSIC_SR);
      return { job, sr: MUSIC_SR, channels: [s.l, s.r], ms: now() - t0 };
    }
    case 'ornament':
      return { job, sr: MUSIC_SR, channels: [renderOrnament(job.index, MUSIC_SR)], ms: now() - t0 };
    case 'sting': {
      const s = renderSting(job.id, MUSIC_SR);
      return { job, sr: MUSIC_SR, channels: [s.l, s.r], ms: now() - t0 };
    }
  }
}
