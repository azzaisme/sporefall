// Chunk 17: image statistics for tone-mapping / bloom A/B: mean luminance (sRGB-encoded 0–255),
// fraction of near-white clipped pixels (all channels ≥ 250), and mean saturation (HSV) of pixels
// brighter than 40 % — "do emissives keep their colour or wash out to white?".
// Usage: node scripts/render-audit/imgstats.mjs <png> [<png> …]
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const files = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage();
for (const f of files) {
  const data = `data:image/png;base64,${readFileSync(f).toString('base64')}`;
  const r = await page.evaluate(async (src) => {
    const img = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = src; });
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let lum = 0, clip = 0, sat = 0, nb = 0;
    const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gg = d[i + 1], b = d[i + 2];
      lum += 0.2126 * r + 0.7152 * gg + 0.0722 * b;
      if (r >= 250 && gg >= 250 && b >= 250) clip++;
      const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
      if (mx > 102) { sat += (mx - mn) / mx; nb++; }
    }
    return { lum: +(lum / n).toFixed(1), clipPct: +((clip / n) * 100).toFixed(3), brightSat: +(nb ? sat / nb : 0).toFixed(3) };
  }, data);
  console.log(f.padEnd(52), JSON.stringify(r));
}
await browser.close();
