import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs"
import {createServer} from "vite"
const base=process.argv[3]
let server
if(base){
 const path=base+"/main.ts"
 const src=readFileSync(path,"utf8")
 const current=readFileSync("main.ts","utf8")
 const marker='      if(cmd.startsWith("photo-")'
 const still='      if (cmd == "still")'
 const start='      if(cmd.startsWith("grove-")'
 const insert=src.includes(marker)?marker:still
 const photo=current.slice(current.indexOf(start),current.indexOf(insert))
 if(!src.includes(start))writeFileSync(path,src.replace(insert,()=>photo+insert))
 server=await createServer({root:base,cacheDir:base+"/.cache",server:{host:'127.0.0.1',port:5193,strictPort:true}})
 await server.listen()
 process.env.BASE="http://127.0.0.1:5193"
}
const dir = "release/" + (process.argv[2] || "perf");
mkdirSync(dir, { recursive: true });
const frames = Number(process.env.FRAMES || 4);
const quality = Number(process.env.QUALITY ?? 2);
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 1152, height: 648 } });
  p.setDefaultTimeout(120000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text().slice(0, 200));
  });
  await p.addInitScript((q) => {
    localStorage.setItem(
      "sporefall-prefs",
      JSON.stringify({ Quality: q, "Adaptive resolution": false }),
    );
    const stats = (window.renderStats = { draws: 0, vertices: 0 });
    for (const name of ["drawElements", "drawArrays","drawElementsInstanced","drawArraysInstanced"]) {
      const proto = WebGL2RenderingContext.prototype,
        draw = proto[name];
      proto[name] = function (...args) {
        stats.draws++;
        stats.vertices += args[name.startsWith("drawArrays") ? 2 : 1]*(name.endsWith("Instanced")?args.at(-1):1);
        return draw.apply(this, args);
      };
    }
  }, quality);
  await p.goto((process.env.BASE || "http://localhost:5182") + "/?qa#capture");
  await p.getByText("Start contract").click();
  await p.getByText("Begin descent").click();
  await p.locator("main.off").waitFor({ state: "attached" });
  const results = [];
  for (const state of (process.env.SHOTS||"still photo-terrain photo-cap photo-gem photo-station photo-0 contact flight arena retryAudit photo-surface photo-plain photo-vista photo-pad photo-canopy photo-near photo-high photo-side photo-south photo-1 photo-2 photo-3 photo-4 photo-5 photo-6 photo-swarm").split(" ")) {
    const result = await p.evaluate(
      async ({ state, frames }) => {
        const gl = document.querySelector("#game").getContext("webgl2");
        const stats = window.renderStats;
        const wait = async () => {
          const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const start = performance.now();
          try {
            for (;;) {
              const status = gl.clientWaitSync(fence, 0, 0);
              if (
                status === gl.WAIT_FAILED ||
                performance.now() - start > 90000
              )
                throw Error("GPU timeout or failed fence");
              if (status !== gl.TIMEOUT_EXPIRED) return;
              await new Promise((res) => setTimeout(res, 1));
            }
          } finally {
            gl.deleteSync(fence);
          }
        };
        window.qa(state);
        window.qa("still");
        await new Promise(requestAnimationFrame);
        await wait();
        const samples = [];
        for (let i = 0; i <= frames; i++) {
          await new Promise(requestAnimationFrame);
          stats.vertices = stats.draws = 0;
          const start = performance.now();
          window.qa("still");
          await new Promise(requestAnimationFrame);
          const submitted = performance.now();
          if (!stats.draws) throw Error("No WebGL frame submitted");
          await wait();
          if (i)
            samples.push({
              ms: performance.now() - start,
              submit: submitted - start,
              draws: stats.draws,
              tri: Math.round(stats.vertices / 3),
            });
        }
        const sorted = samples.map((s) => s.ms).sort((a, b) => a - b);
        return {
          state,
          size: [gl.drawingBufferWidth, gl.drawingBufferHeight],
          median: sorted[Math.ceil(frames * 0.5) - 1],
          p95: sorted[Math.ceil(frames * 0.95) - 1],
          samples,
        };
      },
      { state, frames: ["still","contact","flight","arena","photo-swarm"].includes(state)?frames:1 },
    );
    results.push(result);
    console.log(
      state,
      result.size,
      result.median,
      result.p95,
      result.samples[0],
    );
    writeFileSync(
      dir + "/frames.json",
      JSON.stringify({ quality, results }, null, 2),
    );
    await p.screenshot({ path: dir + "/" + state + ".png" });
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();await server?.close()
}
