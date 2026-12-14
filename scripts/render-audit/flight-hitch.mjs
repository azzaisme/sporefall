// Chunk 19: shader programs compiled by a REAL first flight (FLIGHT=1: walk onto a pad, aim, press E,
// fly, land) or by warps to every world (ALL=1), with the material / node that owns each new program.
// node scripts/render-audit/flight-hitch.mjs <port> <quality> [seed]   (needs a test build on <port>)
// node hitch.mjs <port> <quality> [seed]
import { chromium } from 'playwright';
const [port, q = 'medium', seed = '12345'] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.addInitScript(([q]) => { localStorage.setItem('sporefall.settings.v1', JSON.stringify({ version: 1, values: { quality: q } })); localStorage.setItem('sporefall.renderDebug', '{"smaa":true}'); }, [q]);
await page.goto(`http://127.0.0.1:${port}/`);
await page.waitForFunction(() => document.documentElement.dataset.phase === 'title', null, { timeout: 60000 });
await page.getByRole('button', { name: 'START CONTRACT' }).click();
await page.locator('input[name="difficulty"][value="easy"]').check();
await page.locator('#seed-input').fill(seed);
await page.getByRole('button', { name: 'START', exact: true }).click();
await page.waitForFunction(() => document.documentElement.dataset.phase === 'briefing', null, { timeout: 60000 });
await page.getByRole('button', { name: /SKIP/ }).click();
await page.waitForFunction(() => document.documentElement.dataset.phase === 'playing', null, { timeout: 60000 });
const h = (n, ...a) => page.evaluate(([n, a]) => window.__SPOREFALL_TEST__[n](...a), [n, a]);
await h('finishBelt');
await h('simulateCapture', true);
await h('setInvulnerable', true);
await h('setAmbientSpawning', false);
for (let i = 0; i < 200; i++) { const s = await h('snapshot'); if (s.simulating && s.belt?.ready) break; await page.waitForTimeout(200); }
await page.waitForTimeout(3000);
const snap = await h('snapshot');
const worlds = snap.belt.worlds.map((w) => w.id);
const startId = snap.travel.activeWorldId;
const probe = async (label, fn, ms) => {
  const s0 = (await h('sceneStats')).shaders;
  await fn();
  await page.waitForTimeout(ms);
  const s1 = (await h('sceneStats')).shaders;
  console.log(label, 'compiled', s1 - s0, s1 > s0 ? JSON.stringify(await h('shaderOwners', s1 - s0)) : '');
};
const others = worlds.filter((w) => w !== startId);
if (process.env.FLIGHT) {
  // A REAL first flight: walk onto the first pad, aim at its destination, press E, fly, land.
  const s0 = await h('snapshot');
  const to = s0.travel.pads[0].to;
  await h('approachPad', to, 1.0);
  for (let i = 0; i < 100; i++) { const s = await h('snapshot'); if (s.travel?.selectedPad?.to === to) break; await page.keyboard.down('KeyW'); await page.waitForTimeout(100); await page.keyboard.up('KeyW'); }
  const w = (await h('snapshot')).belt.worlds.find((x) => x.id === to);
  await h('lookAt', w.center[0], w.center[1], w.center[2]);
  await page.waitForTimeout(300);
  const sh0 = (await h('sceneStats')).shaders;
  await page.evaluate(() => { const w = window; w.__t = []; w.__on = true; const st = (t) => { if (!w.__on) return; w.__t.push(t); requestAnimationFrame(st); }; requestAnimationFrame(st); });
  await page.keyboard.press('KeyE');
  let flew = false;
  for (let i = 0; i < 600; i++) { const s = await h('snapshot'); if (s.travel?.flying) flew = true; if (flew && !s.travel?.flying) break; await page.waitForTimeout(100); }
  await page.waitForTimeout(3000);
  const worst = await page.evaluate(() => { const w = window; w.__on = false; let m = 0; for (let i = 1; i < w.__t.length; i++) m = Math.max(m, w.__t[i] - w.__t[i - 1]); return Math.round(m); });
  const sh1 = (await h('sceneStats')).shaders;
  console.log(`FLIGHT ${startId}->${to} flew ${flew} active ${(await h('snapshot')).travel.activeWorldId} compiled ${sh1 - sh0} worstFrame ${worst} ms`, sh1 > sh0 ? JSON.stringify(await h('shaderOwners', sh1 - sh0)) : '');
  await browser.close();
  process.exit(0);
}
for (const w of process.env.ALL ? others : others.slice(0, 1)) await probe(`warp ${startId}->${w}`, () => h('warpTo', w), 3500);
await probe(`return ->${startId}`, () => h('warpTo', startId), 3500);
await browser.close();
