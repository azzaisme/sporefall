// Real-GPU frame-rate probe (GPU QA pass, qa/GPU_QA.md). Drives the TEST build (port 4174, see README)
// on hardware WebGL (gpu.mjs) and measures requestAnimationFrame intervals per scene:
//   safehaven  first view after deploy (ambient spawning off, standing still)
//   combat     carbine fire at a mixed group (2 Skitters, Sporeling, Leaper, Bulwark), dead ones replaced
//   map        Tab belt map open over the paused scene
//   flight     in-flight frames only, chained pad launches until the time budget is filled
// Usage: node scripts/perf/fps.mjs [low,medium,high] [1920x1080,1280x720] [seconds=60] [--headed] [--vsync] [--json=out.json]
//        [--scenes=safehaven,combat,map,flight] [--url=http://127.0.0.1:4176/] [--override=JSON] [--lowpower]
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { gpuLaunchOptions } from './gpu.mjs';

const pos = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const flag = (n) => process.argv.find((a) => a === `--${n}` || a.startsWith(`--${n}=`));
const presets = (pos[0] ?? 'low,medium,high').split(',');
const sizes = (pos[1] ?? '1920x1080,1280x720').split(',').map((s) => s.split('x').map(Number));
const SECONDS = Number(pos[2] ?? 60);
const scenes = (flag('scenes')?.split('=')[1] ?? 'safehaven,combat,map,flight').split(',');
const jsonOut = flag('json')?.split('=')[1];
const baseUrl = flag('url')?.slice('--url='.length) ?? 'http://127.0.0.1:4174/';
// --override='{"profile":{"high":{"ssao":false}},"dressing":2}' → localStorage 'sporefall.perf', read only by a local
// uncommitted perf-variant build (qa/GPU_QA.md, headroom section); the shipping/test builds ignore it.
const override = flag('override')?.slice('--override='.length) ?? null;

function stats(dts) {
  const s = dts.slice().sort((a, b) => a - b);
  const total = dts.reduce((a, b) => a + b, 0);
  const worst = s.slice(Math.floor(s.length * 0.99));
  const pct = (p) => s[Math.min(s.length - 1, Math.floor(s.length * p))];
  return {
    frames: dts.length,
    seconds: +(total / 1000).toFixed(1),
    avgFps: +((dts.length * 1000) / total).toFixed(1),
    low1Fps: +(1000 / (worst.reduce((a, b) => a + b, 0) / worst.length)).toFixed(1),
    p50Ms: +pct(0.5).toFixed(2),
    p95Ms: +pct(0.95).toFixed(2),
    p99Ms: +pct(0.99).toFixed(2),
    maxMs: +s[s.length - 1].toFixed(1),
  };
}

const results = [];
let rendererName = null;
const browser = await chromium.launch(gpuLaunchOptions({ headed: !!flag('headed'), uncapped: !flag('vsync'), lowPower: !!flag('lowpower') }));
for (const quality of presets) {
  for (const [width, height] of sizes) {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(([q, ov]) => {
      localStorage.setItem('sporefall.settings.v1', JSON.stringify({ version: 1, values: { quality: q } }));
      if (ov) localStorage.setItem('sporefall.perf', ov);
      const w = window;
      w.__rec = false; w.__dts = []; w.__all = [];
      let last = performance.now();
      const tick = (t) => { const dt = t - last; last = t; w.__all.push([t, dt]); if (w.__rec) w.__dts.push(dt); requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    }, [quality, override]);
    const api = (n, ...a) => page.evaluate(([n, a]) => window.__SPOREFALL_TEST__[n](...a), [n, a]);
    const record = async (ms) => { await page.evaluate(() => { window.__dts = []; window.__rec = true; }); await page.waitForTimeout(ms); return page.evaluate(() => { window.__rec = false; return window.__dts; }); };
    const drawCalls = async (n = 5) => { const v = []; for (let i = 0; i < n; i++) { v.push((await api('snapshot')).render.drawCalls); await page.waitForTimeout(200); } return { min: Math.min(...v), max: Math.max(...v) }; };

    await page.goto(baseUrl);
    await page.waitForFunction(() => document.documentElement.dataset.phase === 'title');
    await page.getByRole('button', { name: 'START CONTRACT' }).click();
    await page.getByRole('button', { name: 'START', exact: true }).click();
    await page.waitForFunction(() => document.documentElement.dataset.phase === 'briefing');
    const tSkip = await page.evaluate(() => performance.now());
    await page.getByRole('button', { name: /SKIP/ }).click();
    await page.waitForFunction(() => window.__SPOREFALL_TEST__?.snapshot().belt?.ready === true, null, { timeout: 60000, polling: 16 });
    const tReady = await page.evaluate(() => performance.now());
    await api('simulateCapture', true);
    await api('setInvulnerable', true);
    await api('setAmbientSpawning', false);
    await page.waitForTimeout(5000);
    // Deploy hitch: frames from SKIP to 5 s after the belt is ready (shader compiles + sliced generation).
    const deploy = await page.evaluate(([a, b]) => window.__all.filter(([t]) => t >= a && t <= b).map(([, d]) => d), [tSkip, tReady + 5000]);
    const render = (await api('snapshot')).render;
    rendererName ??= await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); });
    const row = { quality, size: `${width}x${height}`, renderQuality: render.quality, post: render.post, cascades: render.cascades, pixelRatio: render.pixelRatio,
      deploy: { skipToBeltReadyMs: Math.round(tReady - tSkip), worstFrameMs: Math.round(Math.max(...deploy)), framesOver100ms: deploy.filter((d) => d > 100).length }, scenes: {} };

    if (scenes.includes('safehaven')) {
      const dc = await drawCalls();
      row.scenes.safehaven = { ...stats(await record(SECONDS * 1000)), drawCalls: dc };
    }
    if (scenes.includes('combat')) {
      await api('setAmbientSpawning', true);
      const roster = ['skitter', 'skitter', 'sporeling', 'leaper', 'bulwark'];
      let ids = [];
      const refill = async () => {
        const alive = [];
        for (const id of ids) if (await api('aimAtEnemy', id)) alive.push(id);
        let k = 0;
        while (alive.length < roster.length) {
          const id = await api('spawnEnemy', roster[(alive.length + k++) % roster.length], 7 + (alive.length % 3) * 2, { lateral: (alive.length - 2) * 2.5, aggro: true });
          if (!id) break;
          alive.push(id);
        }
        ids = alive;
        if (ids[0]) await api('aimAtEnemy', ids[0]);
      };
      await refill();
      await page.waitForTimeout(1500);
      await api('holdAction', 'fire', true);
      const dc = await drawCalls();
      await page.evaluate(() => { window.__dts = []; window.__rec = true; });
      const t0 = Date.now();
      while (Date.now() - t0 < SECONDS * 1000) { await page.waitForTimeout(1000); await refill(); }
      const dts = await page.evaluate(() => { window.__rec = false; return window.__dts; });
      await api('holdAction', 'fire', false);
      row.scenes.combat = { ...stats(dts), drawCalls: dc, alive: ids.length };
      for (const id of ids) await api('damageEnemy', id, 1e6);
      await api('setAmbientSpawning', false);
      await page.waitForTimeout(1500);
    }
    if (scenes.includes('map')) {
      await page.keyboard.press('Tab');
      await page.waitForFunction(() => document.documentElement.dataset.overlay === 'map', null, { timeout: 10000 });
      await page.waitForTimeout(1000);
      const dc = await drawCalls();
      row.scenes.map = { ...stats(await record(SECONDS * 1000)), drawCalls: dc };
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      await api('simulateCapture', true);
      await page.waitForFunction(() => document.documentElement.dataset.overlay === 'none', null, { timeout: 10000 });
      await page.waitForTimeout(1000);
    }
    if (scenes.includes('flight')) {
      const all = []; const dcs = []; let flights = 0; let lastTo = null;
      while (all.reduce((a, b) => a + b, 0) < SECONDS * 1000 && flights < 25) {
        const s0 = await api('snapshot');
        const pad = s0.travel.candidates?.find((c) => c !== lastTo) ?? null;
        lastTo = s0.travel.activeWorldId;
        if (!(await api('approachPad', pad, 5.5))) break;
        await api('holdAction', 'moveForward', true);
        await page.waitForFunction(() => window.__SPOREFALL_TEST__.snapshot().travel.selectedPad !== null, null, { timeout: 10000 }).catch(() => {});
        await api('holdAction', 'moveForward', false);
        await page.waitForTimeout(800);
        const landed = s0.travel.landings;
        await api('tapAction', 'interact');
        await page.waitForFunction(() => window.__SPOREFALL_TEST__.snapshot().travel.flying, null, { timeout: 10000, polling: 16 });
        await page.evaluate(() => { window.__dts = []; window.__rec = true; });
        await page.waitForTimeout(1500);
        dcs.push((await api('snapshot')).render.drawCalls);
        await page.waitForFunction(() => !window.__SPOREFALL_TEST__.snapshot().travel.flying, null, { timeout: 60000, polling: 16 });
        all.push(...(await page.evaluate(() => { window.__rec = false; return window.__dts; })));
        await page.waitForFunction((n) => window.__SPOREFALL_TEST__.snapshot().travel.landings > n, landed, { timeout: 30000 });
        flights++;
        await page.waitForTimeout(1500);
      }
      row.scenes.flight = { ...stats(all), flights, drawCalls: { min: Math.min(...dcs), max: Math.max(...dcs) } };
    }
    row.errors = errors.slice(0, 5);
    results.push(row);
    console.log(JSON.stringify(row));
    await ctx.close();
  }
}
const version = browser.version();
console.log(`browser ${version} renderer ${rendererName}`);
await browser.close();
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ browser: version, renderer: rendererName, seconds: SECONDS, results }, null, 2));
