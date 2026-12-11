/** Audio foundation (spec §13): procedural buffers are real, layered, bounded; voice cap priority. */
import { describe, expect, it } from 'vitest';
import { renderSoundData, SOUND_DEFS, SOUND_IDS } from '../../src/audio/SoundBank';
import { miningLoop } from '../../src/audio/Synth';
import { VoiceAllocator } from '../../src/audio/VoiceAllocator';

const SR = 48000;

/** Zero-crossing rate per second (crude spectral-content proxy). */
function zcr(a: Float32Array): number {
  let n = 0;
  for (let i = 1; i < a.length; i++) if ((a[i - 1]! < 0) !== (a[i]! < 0)) n++;
  return (n / a.length) * SR;
}

describe('SoundBank synthesis', () => {
  const data = renderSoundData(SR);

  it('renders every cue with its variations: finite, below clipping, not silent', () => {
    for (const id of SOUND_IDS) {
      const vs = data[id];
      expect(vs.length).toBe(SOUND_DEFS[id].variants);
      for (const v of vs) {
        let peak = 0;
        let energy = 0;
        let bad = 0;
        for (const x of v) {
          if (!Number.isFinite(x)) bad++;
          peak = Math.max(peak, Math.abs(x));
          energy += x * x;
        }
        expect(bad, id).toBe(0);
        expect(peak, id).toBeLessThanOrEqual(1);
        expect(peak, id).toBeGreaterThan(0.2);
        expect(energy / v.length, id).toBeGreaterThan(1e-4);
        // Fades out (no click at the end).
        expect(Math.abs(v[v.length - 1]!), id).toBeLessThan(0.01);
      }
    }
  }, 30_000);

  it('variations differ and the carbine shot is layered (broadband transient + low body)', () => {
    const shots = data.carbineShot;
    expect(shots[0]).not.toEqual(shots[1]);
    const s = shots[0]!;
    const head = s.subarray(0, Math.round(SR * 0.004));
    const body = s.subarray(Math.round(SR * 0.04), Math.round(SR * 0.12));
    // Transient is noisy/high-frequency; later body is lower — not a single sine.
    expect(zcr(head)).toBeGreaterThan(zcr(body) * 1.5);
  });

  it('the mining loop is seamless (no step at the loop point)', () => {
    const l = miningLoop(SR, 1234, 2);
    expect(l.length).toBe(SR * 2);
    const jump = Math.abs(l[0]! - l[l.length - 1]!);
    let typical = 0;
    for (let i = 1; i < l.length; i++) typical = Math.max(typical, Math.abs(l[i]! - l[i - 1]!));
    expect(jump).toBeLessThanOrEqual(typical);
  });

  it('pickup notes ascend', () => {
    const f = (id: 'pickup0' | 'pickup7') => zcr(data[id][0]!.subarray(0, SR * 0.1));
    expect(f('pickup7')).toBeGreaterThan(f('pickup0') * 2);
  });
});

describe('VoiceAllocator (voice cap with priority)', () => {
  it('caps voices, steals the lowest-priority oldest, drops when nothing can be stolen', () => {
    const va = new VoiceAllocator(4);
    const a = va.acquire(1, 0)!;
    va.acquire(2, 1);
    va.acquire(2, 2);
    va.acquire(3, 3);
    expect(va.count).toBe(4);
    const e = va.acquire(2, 4)!;
    expect(e.steal).toBe(a.id); // lowest priority (1) stolen
    const f = va.acquire(0, 5);
    expect(f).toBeNull(); // ambience cannot steal higher-priority voices
    expect(va.dropped).toBe(1);
    // Loops are not stolen by one-shots.
    const v2 = new VoiceAllocator(1);
    v2.acquire(2, 0, true);
    expect(v2.acquire(3, 1, false)).toBeNull();
    v2.clear();
    expect(v2.count).toBe(0);
  });
});
