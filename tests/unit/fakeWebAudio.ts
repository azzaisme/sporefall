/**
 * Minimal fake Web Audio graph for lifecycle tests in node: records every source start/stop,
 * context state changes and gain automation, so tests can assert "no ghost loops", "context never
 * recreated", "music stems never restarted", "pause attenuates music" without a browser.
 */
import type { RenderJob, RenderResult } from '../../src/audio/AudioJobs';
import type { AudioRenderer } from '../../src/audio/AudioRenderer';

class FakeParam {
  value: number;
  constructor(v = 0) {
    this.value = v;
  }
  setValueAtTime(v: number): this {
    this.value = v;
    return this;
  }
  linearRampToValueAtTime(v: number): this {
    this.value = v;
    return this;
  }
  setTargetAtTime(v: number): this {
    this.value = v;
    return this;
  }
  cancelScheduledValues(): this {
    return this;
  }
}

class FakeNode {
  readonly outputs = new Set<FakeNode>();
  constructor(readonly ctx: FakeAudioContext) {}
  connect(n: FakeNode): FakeNode {
    this.outputs.add(n);
    return n;
  }
  disconnect(): void {
    this.outputs.clear();
  }
}

export class FakeGain extends FakeNode {
  readonly gain = new FakeParam(1);
}

export class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  loop = false;
  readonly playbackRate = new FakeParam(1);
  onended: (() => void) | null = null;
  started = false;
  stopped = false;
  startArgs: number[] = [];
  start(when = 0, offset = 0): void {
    if (this.started) throw new Error('InvalidStateError: start called twice');
    this.started = true;
    this.startArgs = [when, offset];
    this.ctx.sources.push(this);
  }
  stop(): void {
    if (!this.started) throw new Error('InvalidStateError: not started');
    this.stopped = true;
  }
  /** Simulate the end of a one-shot. */
  end(): void {
    this.stopped = true;
    this.onended?.();
  }
}

export class FakeBuffer {
  constructor(readonly numberOfChannels: number, readonly length: number, readonly sampleRate: number) {}
  get duration(): number {
    return this.length / this.sampleRate;
  }
  copyToChannel(): void {}
}

class FakePanner extends FakeNode {
  panningModel = 'equalpower';
  distanceModel = 'inverse';
  refDistance = 1;
  rolloffFactor = 1;
  maxDistance = 10000;
  readonly positionX = new FakeParam();
  readonly positionY = new FakeParam();
  readonly positionZ = new FakeParam();
}

class FakeListener {
  readonly positionX = new FakeParam();
  readonly positionY = new FakeParam();
  readonly positionZ = new FakeParam();
  readonly forwardX = new FakeParam();
  readonly forwardY = new FakeParam();
  readonly forwardZ = new FakeParam(-1);
  readonly upX = new FakeParam();
  readonly upY = new FakeParam(1);
  readonly upZ = new FakeParam();
}

export class FakeAudioContext {
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  currentTime = 0;
  readonly sampleRate = 48000;
  readonly destination = new FakeNode(this);
  readonly listener = new FakeListener();
  readonly sources: FakeSource[] = [];
  resumes = 0;
  suspends = 0;
  static created = 0;
  constructor() {
    FakeAudioContext.created++;
  }
  createGain(): FakeGain {
    return new FakeGain(this);
  }
  createBufferSource(): FakeSource {
    return new FakeSource(this);
  }
  createBuffer(ch: number, len: number, sr: number): FakeBuffer {
    return new FakeBuffer(ch, len, sr);
  }
  createPanner(): FakePanner {
    return new FakePanner(this);
  }
  createStereoPanner(): FakeNode & { pan: FakeParam } {
    return Object.assign(new FakeNode(this), { pan: new FakeParam() });
  }
  createDynamicsCompressor(): FakeNode & { reduction: number } {
    return Object.assign(new FakeNode(this), { threshold: new FakeParam(), knee: new FakeParam(), ratio: new FakeParam(), attack: new FakeParam(), release: new FakeParam(), reduction: 0 });
  }
  createWaveShaper(): FakeNode & { curve: Float32Array | null; oversample: string } {
    return Object.assign(new FakeNode(this), { curve: null as Float32Array | null, oversample: 'none' });
  }
  resume(): Promise<void> {
    this.resumes++;
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.suspends++;
    this.state = 'suspended';
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.state = 'closed';
    return Promise.resolve();
  }
  /** Sources started and not stopped (still sounding). */
  get live(): FakeSource[] {
    return this.sources.filter((s) => !s.stopped);
  }
  liveLoops(): FakeSource[] {
    return this.live.filter((s) => s.loop);
  }
}

/** Renderer that delivers tiny placeholder buffers for every job synchronously (no synthesis). */
export class InstantRenderer implements AudioRenderer {
  readonly mode = 'instant';
  readonly maxSliceMs = 0;
  starts = 0;
  start(jobs: readonly RenderJob[], onResult: (r: RenderResult) => void, onDone: () => void): void {
    this.starts++;
    for (const job of jobs) {
      const sr = job.kind === 'sfx' ? job.sr : 32000;
      const ch = job.kind === 'stem' || job.kind === 'sting' ? 2 : 1;
      onResult({ job, sr, channels: Array.from({ length: ch }, () => new Float32Array(64)), ms: 0 });
    }
    onDone();
  }
  dispose(): void {}
}
