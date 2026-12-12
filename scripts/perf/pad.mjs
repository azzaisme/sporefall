import { chromium } from 'playwright';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
await page.addInitScript(() => { localStorage.setItem('sporefall.settings.v1', JSON.stringify({ version: 1, quality: 'low' })); window.__frames = []; let last = performance.now(); const tick = (t) => { window.__frames.push(t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
await page.goto('http://127.0.0.1:4174/');
await page.waitForFunction(() => document.documentElement.dataset.phase === 'title');
await page.getByRole('button', { name: 'START CONTRACT' }).click();
await page.getByRole('button', { name: 'START', exact: true }).click();
await page.getByRole('button', { name: /SKIP/ }).click();
await page.waitForFunction(() => window.__SPOREFALL_TEST__?.snapshot().belt?.ready === true, null, { timeout: 30000, polling: 16 });
await page.evaluate(() => window.__SPOREFALL_TEST__.simulateCapture(true));
await page.waitForTimeout(1500);
console.log(await page.evaluate(() => window.__SPOREFALL_TEST__.approachPad(null, 18)));
await page.evaluate(() => { window.__frames = []; window.__SPOREFALL_TEST__.holdAction('moveForward', true); });
for (let i = 0; i < 12; i++) {
  await page.waitForTimeout(400);
  const t = await page.evaluate(() => { const s = window.__SPOREFALL_TEST__.snapshot(); const pad = s.travel.pads[0]; const p = s.player.position; return { d: Math.hypot(pad.foot[0]-p[0], pad.foot[1]-p[1], pad.foot[2]-p[2]).toFixed(1), prep: s.travel.preparing, full: s.travel.fullViews.join(''), ms: s.travel.lastPrepareMs, sync: s.travel.lastPrepareSyncMs, slice: s.travel.prepareSliceMaxMs }; });
  console.log(JSON.stringify(t));
}
await page.evaluate(() => window.__SPOREFALL_TEST__.holdAction('moveForward', false));
const f = await page.evaluate(() => window.__frames);
console.log('worst', f.slice().sort((a,b)=>b-a).slice(0,6).map(Math.round), 'median', Math.round(f.slice().sort((a,b)=>a-b)[f.length>>1]));
await browser.close();
