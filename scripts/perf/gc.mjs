// Allocation rate during play (Low): JS heap sampled every 100 ms via CDP; allocation = sum of
// positive deltas, GC events = drops. Phases: idle walk 10 s, combat 10 s (4 skitters + sporeling).
import { chromium } from 'playwright';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
await page.addInitScript(() => localStorage.setItem('sporefall.settings.v1', JSON.stringify({ version: 1, values: { quality: 'low' } })));
const cdp = await ctx.newCDPSession(page);
await page.goto('http://127.0.0.1:4174/');
await page.waitForFunction(() => document.documentElement.dataset.phase === 'title');
await page.getByRole('button', { name: 'START CONTRACT' }).click();
await page.getByRole('button', { name: 'START', exact: true }).click();
await page.getByRole('button', { name: /SKIP/ }).click();
await page.evaluate(() => window.__SPOREFALL_TEST__.finishBelt());
await page.evaluate(() => window.__SPOREFALL_TEST__.simulateCapture(true));
await page.waitForFunction(() => window.__SPOREFALL_TEST__.snapshot().audio.render.progress === 1, null, { timeout: 60000 }); await page.waitForTimeout(2000);
const api = (n, ...a) => page.evaluate(([n, a]) => window.__SPOREFALL_TEST__[n](...a), [n, a]);
async function sample(label, secs, act) {
  let prev = (await cdp.send('Runtime.getHeapUsage')).usedSize, alloc = 0, drops = 0, maxDrop = 0;
  const t0 = Date.now(); const s0 = (await api('snapshot')).sessionTicks;
  while (Date.now() - t0 < secs * 1000) {
    if (act) await act();
    await page.waitForTimeout(100);
    const u = (await cdp.send('Runtime.getHeapUsage')).usedSize;
    if (u >= prev) alloc += u - prev; else { drops++; maxDrop = Math.max(maxDrop, prev - u); }
    prev = u;
  }
  const s1 = (await api('snapshot')).sessionTicks;
  const simS = (s1 - s0) / 60;
  console.log(`${label}: ${(alloc / 1048576).toFixed(1)} MB allocated over ${simS.toFixed(1)} s simulated (${(alloc / 1048576 / Math.max(0.1, simS)).toFixed(2)} MB per sim-second, ${(alloc / Math.max(1, s1 - s0) / 1024).toFixed(1)} KB per tick), heap drops ${drops} (max ${(maxDrop / 1048576).toFixed(1)} MB), heap now ${(prev / 1048576).toFixed(1)} MB`);
}

await sample('idle', 8); await api('holdAction', 'moveForward', true); await sample('walk', 10);
await api('holdAction', 'moveForward', false);
for (let i = 0; i < 4; i++) await api('spawnEnemy', 'skitter', 6 + i, { aggro: true, emerge: false, lateral: i - 1.5 });
await api('spawnEnemy', 'sporeling', 10, { aggro: true, emerge: false });
await api('setInvulnerable', true);
await api('holdAction', 'fire', true);
await sample('combat', 10);
await browser.close();
