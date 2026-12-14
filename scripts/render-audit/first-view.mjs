// Chunk 19: first-view capture of a running test build (vite preview --mode test) for quick per-cause
// ablations: node scripts/render-audit/first-view.mjs <port> <outPrefix> <quality,...> [seed] [renderDebugJSON]
// Prints draw calls, scene triangles, shader programs and canvas size per preset.
// Usage: node peek.mjs <port> <outPrefix> <quality,...> [seed] [renderDebugJSON]
import { chromium } from 'playwright';
const [port, out, qs, seed = 'CONTRACT-7', dbg = '{"smaa":true}'] = process.argv.slice(2);
const browser = await chromium.launch();
for (const q of qs.split(',')) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.addInitScript(([q, d]) => { localStorage.setItem('sporefall.settings.v1', JSON.stringify({ version: 1, values: { quality: q } })); localStorage.setItem('sporefall.renderDebug', d); }, [q, dbg]);
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForFunction(() => document.documentElement.dataset.phase === 'title', null, { timeout: 240000 });
  await page.getByRole('button', { name: 'START CONTRACT' }).click({ timeout: 240000 });
  await page.locator('input[name="difficulty"][value="easy"]').check();
  await page.locator('#seed-input').fill(seed);
  await page.getByRole('button', { name: 'START', exact: true }).click({ timeout: 240000 });
  await page.waitForFunction(() => document.documentElement.dataset.phase === 'briefing', null, { timeout: 240000 });
  await page.getByRole('button', { name: /SKIP/ }).click({ timeout: 240000 });
  await page.waitForFunction(() => document.documentElement.dataset.phase === 'playing', null, { timeout: 240000 });
  const h = (n, ...a) => page.evaluate(([n, a]) => window.__SPOREFALL_TEST__[n](...a), [n, a]);
  await h('finishBelt');
  await h('simulateCapture', true);
  await h('setAmbientSpawning', false);
  await page.addStyleTag({ content: '#ui-root { visibility: hidden !important; }' });
  await page.waitForTimeout(4000);
  await h('freezeTime', true);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}-${q}-fp.png` });
  const st = await h('sceneStats');
  const snap = await h('snapshot');
  console.log(q, 'draws', snap.render?.drawCalls, 'tris', st.triangles, 'shaders', st.shaders, 'canvas', JSON.stringify(st.canvas));
  await page.close();
}
await browser.close();
