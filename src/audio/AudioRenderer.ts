/**
 * AudioRenderer — schedules the procedural render jobs off the main thread.
 *  - Default: one or two module workers (`audioRender.worker.ts`), jobs dealt round-robin so the
 *    first (UI + title score) arrive quickly; results stream back as transferable buffers.
 *  - Fallback (no Worker / worker failure): the same jobs run on the main thread in slices of at
 *    most ~6 ms of queued work per task (each job is atomic, so one large stem can still take longer
 *    once — recorded in `maxSliceMs`).
 * The consumer (AudioManager) only turns results into AudioBuffers; its own per-result cost is also
 * measured there.
 */
import type { RenderJob, RenderResult } from './AudioJobs';

export interface AudioRenderer {
  start(jobs: readonly RenderJob[], onResult: (r: RenderResult) => void, onDone: () => void): void;
  dispose(): void;
  readonly mode: string;
  /** Longest main-thread slice spent rendering (fallback only; 0 with workers). */
  readonly maxSliceMs: number;
}

interface WorkerMsg {
  readonly type: 'result' | 'error' | 'done';
  readonly res?: RenderResult;
  readonly message?: string;
}

export class WorkerAudioRenderer implements AudioRenderer {
  private workers: Worker[] = [];
  private disposed = false;
  mode = 'worker';
  maxSliceMs = 0;
  errors: string[] = [];

  start(jobs: readonly RenderJob[], onResult: (r: RenderResult) => void, onDone: () => void): void {
    let count = 1;
    try {
      const hc = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
      count = hc >= 4 ? 2 : 1;
      const lists: RenderJob[][] = Array.from({ length: count }, () => []);
      jobs.forEach((j, i) => lists[i % count]!.push(j));
      let pending = count;
      for (let w = 0; w < count; w++) {
        const worker = new Worker(new URL('./audioRender.worker.ts', import.meta.url), { type: 'module', name: `sporefall-audio-${w}` });
        this.workers.push(worker);
        const mine = lists[w]!;
        let received = 0;
        worker.onmessage = (e: MessageEvent<WorkerMsg>) => {
          if (this.disposed) return;
          const m = e.data;
          if (m.type === 'result' && m.res) {
            received++;
            onResult(m.res);
          } else if (m.type === 'error') this.errors.push(m.message ?? 'render error');
          else if (m.type === 'done') {
            worker.terminate();
            if (--pending === 0) onDone();
          }
        };
        worker.onerror = (ev) => {
          ev.preventDefault?.();
          if (this.disposed) return;
          // Worker failed (e.g. blocked by the host): finish its remaining jobs on the main thread.
          worker.terminate();
          this.mode = 'worker+fallback';
          this.errors.push(ev.message || 'worker error');
          const rest = mine.slice(received);
          received = mine.length;
          void runSliced(rest, onResult, (ms) => (this.maxSliceMs = Math.max(this.maxSliceMs, ms)), () => this.disposed).then(() => {
            if (--pending === 0) onDone();
          });
        };
        worker.postMessage({ jobs: mine });
      }
    } catch (err) {
      for (const w of this.workers) w.terminate();
      this.workers = [];
      this.mode = 'main-thread';
      this.errors.push(err instanceof Error ? err.message : String(err));
      void runSliced(jobs, onResult, (ms) => (this.maxSliceMs = Math.max(this.maxSliceMs, ms)), () => this.disposed).then(onDone);
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const w of this.workers) w.terminate();
    this.workers = [];
  }
}

const SLICE_MS = 6;

/** Main-thread fallback: run jobs in short slices, yielding to the event loop between them. */
export async function runSliced(jobs: readonly RenderJob[], onResult: (r: RenderResult) => void, onSlice: (ms: number) => void, cancelled: () => boolean): Promise<void> {
  const { renderJob } = await import('./AudioRender');
  let i = 0;
  while (i < jobs.length && !cancelled()) {
    const t0 = performance.now();
    do {
      onResult(renderJob(jobs[i++]!));
    } while (i < jobs.length && performance.now() - t0 < SLICE_MS);
    onSlice(performance.now() - t0);
    await new Promise((res) => setTimeout(res, 0));
  }
}
