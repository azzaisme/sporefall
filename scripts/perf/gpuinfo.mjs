// Prints the WebGL vendor/renderer Chromium uses under each launch mode (GPU QA pass, qa/GPU_QA.md).
// Usage: node scripts/perf/gpuinfo.mjs
import { chromium } from 'playwright';
import { gpuLaunchOptions } from './gpu.mjs';

const modes = [
  ['default (cloud) launch', {}],
  ['GPU args, headless shell', { ...gpuLaunchOptions({ headed: false }), channel: undefined }],
  ['E2E_GPU=1 new headless', gpuLaunchOptions({ headed: false })],
  ['E2E_GPU=1 headed', gpuLaunchOptions({ headed: true })],
];
for (const [label, opts] of modes) {
  const browser = await chromium.launch(opts);
  const page = await browser.newPage();
  await page.setContent('<canvas id=c></canvas>');
  const info = await page.evaluate(() => {
    const gl = document.getElementById('c').getContext('webgl2');
    if (!gl) return { error: 'no webgl2' };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      ua: navigator.userAgent,
    };
  });
  console.log(label.padEnd(26), browser.version(), JSON.stringify(info));
  await browser.close();
}
