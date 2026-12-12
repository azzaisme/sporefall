import { chromium } from 'playwright';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
await page.addInitScript(() => localStorage.setItem('sporefall.settings.v1', JSON.stringify({ version: 1, values: { quality: 'low' } })));
const cdp = await ctx.newCDPSession(page);
await page.goto('http://127.0.0.1:4175/');
await page.waitForFunction(() => document.documentElement.dataset.phase === 'title', null, { timeout: 60000 });
await page.getByRole('button', { name: 'START CONTRACT' }).click();
await page.getByRole('button', { name: 'START', exact: true }).click();
await page.getByRole('button', { name: /SKIP/ }).click();
await page.evaluate(() => window.__SPOREFALL_TEST__.finishBelt());
await page.evaluate(() => window.__SPOREFALL_TEST__.simulateCapture(true));
await page.waitForFunction(() => window.__SPOREFALL_TEST__.snapshot().audio.render.progress === 1, null, { timeout: 90000 });
await page.waitForTimeout(1500);
const api = (n, ...a) => page.evaluate(([n, a]) => window.__SPOREFALL_TEST__[n](...a), [n, a]);
const mode = process.argv[2] ?? 'walk';
await cdp.send('HeapProfiler.enable');
if (mode === 'walk') await api('holdAction', 'moveForward', true);
if (mode === 'combat') { await api('setInvulnerable', true); for (let i = 0; i < 4; i++) await api('spawnEnemy', 'skitter', 6 + i, { aggro: true, emerge: false }); await api('holdAction', 'fire', true); }
await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
const t0 = (await api('snapshot')).sessionTicks;
await page.waitForTimeout(6000);
const { profile } = await cdp.send('HeapProfiler.stopSampling');
const t1 = (await api('snapshot')).sessionTicks;
const agg = new Map();
const walk = (n, stack) => {
  const name = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`;
  const self = n.selfSize;
  if (self > 0) { const k = name + '  <-  ' + stack.slice(-2).join(' < '); agg.set(k, (agg.get(k) ?? 0) + self); }
  for (const c of n.children) walk(c, [...stack, name]);
};
walk(profile.head, []);
const total = [...agg.values()].reduce((a, b) => a + b, 0);
console.log(mode, 'ticks', t1 - t0, 'sampled total MB', (total / 1048576).toFixed(1));
for (const [k, v] of [...agg].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log((v / 1048576).toFixed(2).padStart(7), 'MB', k.slice(0, 230));
await browser.close();
