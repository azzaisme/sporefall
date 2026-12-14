import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const urls = process.argv.slice(2);
  if (!urls.length) urls.push("http://localhost:5199/");
  for (let run = 0; run < Number(process.env.RUNS || 3); run++) {
    for (const [version, url] of urls.entries()) {
      const p = await browser.newPage({
        viewport: { width: 800, height: 450 },
      });
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(120000);
      await p.addInitScript(() => {
        const metrics = (window.metrics = {});
        const stamp = () => Math.round(performance.now());
        const observer = new MutationObserver(() => {
          if (!metrics.menu && document.querySelector("main.title button")) {
            metrics.menu = stamp();
          }
          if (!document.querySelector("#hud .tr")) return;
          observer.disconnect();
          metrics.hud = stamp();
          requestAnimationFrame(async () => {
            const gl = document.querySelector("#game").getContext("webgl2");
            const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
            gl.flush();
            let result;
            do {
              await new Promise((r) => setTimeout(r, 4));
              result = gl.clientWaitSync(fence, 0, 0);
            } while (result === gl.TIMEOUT_EXPIRED);
            gl.deleteSync(fence);
            if (result === gl.WAIT_FAILED) throw Error("Failed to sync");
            metrics.complete = stamp();
          });
        });
        observer.observe(document, { childList: true, subtree: true });
        document.addEventListener(
          "click",
          (e) => {
            if (
              e.target.closest("button")?.textContent.includes("Begin descent")
            )
              metrics.begin = stamp();
          },
          true,
        );
      });
      await p.goto(url, { waitUntil: "commit" });
      await p.getByText("Start contract").click();
      await p.getByText("Begin descent").click();
      await p.waitForFunction(() => window.metrics.complete > 0);
      const metrics = await p.evaluate(() => window.metrics);
      assert.ok(metrics.begin && metrics.menu);
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({ version, run, ...metrics }));
      await p.context().close();
    }
  }
} finally {
  await browser.close();
}
