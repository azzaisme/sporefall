/**
 * Render worker: runs the procedural audio jobs off the main thread and posts each result as soon
 * as it is ready (sample data transferred, not copied).
 */
import { renderJob, type RenderJob } from './AudioRender';

interface Start {
  readonly jobs: readonly RenderJob[];
}

const scope = self as unknown as { onmessage: ((e: MessageEvent<Start>) => void) | null; postMessage: (msg: unknown, transfer?: Transferable[]) => void };

scope.onmessage = (e) => {
  for (const job of e.data.jobs) {
    try {
      const res = renderJob(job);
      scope.postMessage({ type: 'result', res }, res.channels.map((c) => c.buffer as ArrayBuffer));
    } catch (err) {
      scope.postMessage({ type: 'error', job, message: err instanceof Error ? err.message : String(err) });
    }
  }
  scope.postMessage({ type: 'done' });
};
