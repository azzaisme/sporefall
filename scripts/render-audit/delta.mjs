// Chunk 17: per-scene draw-call / triangle / SwiftShader frame-time deltas between two capture tags.
// Usage: node scripts/render-audit/delta.mjs <tagA> <tagB>
import { readFileSync } from 'node:fs';
const [a, b] = process.argv.slice(2).map((t) => JSON.parse(readFileSync(`qa/render-audit/${t}/stats.json`, 'utf8')));
const agg = {};
for (const k of Object.keys(a)) {
  if (!b[k] || !a[k].drawCalls) continue;
  const q = k.split('-')[0];
  agg[q] ??= { n: 0, dA: 0, dB: 0, tA: 0, tB: 0, mA: 0, mB: 0 };
  const g = agg[q];
  g.n++; g.dA += a[k].drawCalls; g.dB += b[k].drawCalls; g.tA += a[k].triangles; g.tB += b[k].triangles; g.mA += a[k].medianFrameMs; g.mB += b[k].medianFrameMs;
  console.log(`${k.padEnd(22)} draws ${a[k].drawCalls} -> ${b[k].drawCalls}  tris ${a[k].triangles} -> ${b[k].triangles}  ms ${Math.round(a[k].medianFrameMs)} -> ${Math.round(b[k].medianFrameMs)}`);
}
for (const [q, g] of Object.entries(agg)) console.log(`MEAN ${q}: draws ${(g.dA / g.n).toFixed(0)} -> ${(g.dB / g.n).toFixed(0)}, scene tris ${(g.tA / g.n / 1000).toFixed(0)}k -> ${(g.tB / g.n / 1000).toFixed(0)}k, SwiftShader median frame ${(g.mA / g.n).toFixed(0)} -> ${(g.mB / g.n).toFixed(0)} ms (${g.n} scenes)`);
