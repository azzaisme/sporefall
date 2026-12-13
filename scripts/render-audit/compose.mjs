// Chunk 17 render audit: build side-by-side / grid comparison JPEGs from capture PNGs.
// Usage: node scripts/render-audit/compose.mjs <spec.json> <out.jpg>
// spec = { cols: 2, cellWidth: 640, title?: string, cells: [{ path, label, crop?: [x,y,w,h] }] }
// Crops are scaled to the cell width with nearest-neighbour sampling (aliasing stays visible).
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const [specPath, outPath] = process.argv.slice(2);
const spec = JSON.parse(readFileSync(specPath, 'utf8'));
const cells = spec.cells.map((c) => ({ ...c, data: `data:image/png;base64,${readFileSync(c.path).toString('base64')}` }));
const browser = await chromium.launch();
const page = await browser.newPage();
const b64 = await page.evaluate(async ({ cells, cols, cellWidth, title }) => {
  const imgs = await Promise.all(cells.map((c) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = c.data; })));
  const dims = cells.map((c, k) => { const [x, y, w, h] = c.crop ?? [0, 0, imgs[k].width, imgs[k].height]; return { x, y, w, h, ch: Math.round((cellWidth * h) / w) }; });
  const rows = Math.ceil(cells.length / cols);
  const head = title ? 34 : 0;
  const label = 26;
  const rowH = [];
  for (let r = 0; r < rows; r++) rowH.push(Math.max(...dims.slice(r * cols, r * cols + cols).map((d) => d.ch)) + label);
  const cv = document.createElement('canvas');
  cv.width = cols * cellWidth + (cols + 1) * 6;
  cv.height = head + rowH.reduce((a, b) => a + b + 6, 6);
  const g = cv.getContext('2d');
  g.fillStyle = '#111018';
  g.fillRect(0, 0, cv.width, cv.height);
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#fff';
  g.font = 'bold 20px sans-serif';
  if (title) g.fillText(title, 8, 24);
  let y = head + 6;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const k = r * cols + c;
      if (k >= cells.length) break;
      const d = dims[k];
      const x = 6 + c * (cellWidth + 6);
      g.fillStyle = '#ddd';
      g.font = '16px sans-serif';
      g.fillText(cells[k].label, x + 2, y + 18);
      g.drawImage(imgs[k], d.x, d.y, d.w, d.h, x, y + label, cellWidth, d.ch);
    }
    y += rowH[r] + 6;
  }
  return cv.toDataURL('image/jpeg', 0.88).split(',')[1];
}, { cells, cols: spec.cols ?? 2, cellWidth: spec.cellWidth ?? 640, title: spec.title });
writeFileSync(outPath, Buffer.from(b64, 'base64'));
await browser.close();
console.log(`wrote ${outPath}`);
