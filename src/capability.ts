/** Early capability checks (spec §1.4, §14.1): WebGL2 required; touch-only devices get guidance. */

export type CapabilityResult =
  | { ok: true }
  | { ok: false; reason: 'webgl2' | 'touch'; title: string; message: string; steps: readonly string[] };

export function hasWebGL2(doc: Document = document): boolean {
  try {
    const canvas = doc.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** True for phones/tablets with no fine pointer (mouse/trackpad). */
export function isTouchOnly(win: Window = window): boolean {
  try {
    const coarse = win.matchMedia('(pointer: coarse)').matches;
    const anyFine = win.matchMedia('(any-pointer: fine)').matches;
    return coarse && !anyFine;
  } catch {
    return false;
  }
}

export function checkCapabilities(): CapabilityResult {
  // Benchmark mode (#bench) is self-driving, so phones and tablets may run it.
  const bench = typeof window !== 'undefined' && window.location.hash === '#bench';
  if (!bench && isTouchOnly()) {
    return {
      ok: false,
      reason: 'touch',
      title: 'DESKTOP REQUIRED',
      message: 'SPOREFALL is a first-person shooter played with a mouse and keyboard. Please open this page in Chrome, Edge or Firefox on a desktop or laptop computer.',
      steps: ['Open this page on a desktop or laptop computer.', 'Use a mouse (or trackpad) and keyboard.', 'Chrome, Edge or Firefox recommended.'],
    };
  }
  if (!hasWebGL2()) {
    return {
      ok: false,
      reason: 'webgl2',
      title: 'GRAPHICS NOT SUPPORTED',
      message: 'SPOREFALL needs WebGL 2, which is unavailable in this browser right now.',
      steps: [
        'Enable hardware acceleration in your browser settings (Chrome/Edge: Settings → System; Firefox: Settings → Performance).',
        'Update your browser (Chrome, Edge or Firefox recommended) and your graphics drivers.',
        'Close other tabs using 3D graphics, then press Retry.',
      ],
    };
  }
  return { ok: true };
}
