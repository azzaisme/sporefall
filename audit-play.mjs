import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
const dir = process.argv[2] || "release/audit";
mkdirSync(dir, { recursive: true });
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  p.setDefaultTimeout(90000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (!r.ok() && r.status() != 304) errors.push(r.status() + " " + r.url());
  });
  if (process.env.LOW)
    await p.addInitScript(() =>
      localStorage.setItem(
        "sporefall-prefs",
        JSON.stringify({ Quality: 0, "Reduced motion": true }),
      ),
    );
  await p.goto(process.env.URL || process.env.BASE || "http://localhost:5182/");
  await p.getByText("Start contract").waitFor();
  console.log(
    "title ms",
    Math.round(await p.evaluate(() => performance.now())),
  );
  await p.screenshot({ path: dir + "/title.jpg", quality: 90 });
  await p.keyboard.press("ArrowDown");
  assert.match(
    await p.evaluate(() => document.activeElement.innerText),
    /start contract/i,
  );
  await p.keyboard.press("Enter");
  await p.getByText("Begin descent").click();
  await p.locator("main.off").waitFor({ state: "attached" });
  await p.waitForTimeout(1000);
  await p.screenshot({ path: dir + "/opening.jpg", quality: 93 });
  const metrics = await p.evaluate(async () => {
    const frames = [];
    let last;
    for (let i = 0; i < 16; i++) {
      const now = await new Promise(requestAnimationFrame);
      if (last) frames.push(now - last);
      last = now;
    }
    frames.sort((a, b) => a - b);
    return {
      median: frames[7],
      slowest: frames.at(-1),
      sounds: performance
        .getEntriesByType("resource")
        .filter((x) => x.name.endsWith(".mp3")).length,
      qa: !!window.qa,
    };
  });
  console.log("frame intervals", metrics);
  assert.ok(metrics.sounds >= 54);
  if (process.env.PRODUCTION) assert.equal(metrics.qa, false);
  await p.keyboard.press("Escape");
  await p.getByText("Settings").click();
  await p.setViewportSize({ width: 880, height: 560 });
  await p.screenshot({ path: dir + "/settings.jpg" });
  assert.equal(
    await p
      .locator("input,select")
      .evaluateAll(
        (nodes) =>
          nodes.filter((n) => !n.labels.length && !n.getAttribute("aria-label"))
            .length,
      ),
    0,
  );
  await p.keyboard.press("Escape");
  await p.getByText("Resume", { exact: true }).click();
  await p.locator("main.off").waitFor({ state: "attached" });
  await p.screenshot({ path: dir + "/resumed.jpg" });
  console.log("After resume", await p.evaluate(()=>({
    locked: document.pointerLockElement?.id,
    size:[innerWidth,innerHeight],
    hint:document.querySelector(".hint")?.textContent,
  })));
  await p.mouse.down({ button: "right" });
  await p.screenshot({ path: dir + "/beam.jpg" });
  await p
    .locator("#hud")
    .filter({ hasText: /Mycelite [1-9]/ })
    .waitFor();
  await p.mouse.up({ button: "right" });
  await p.screenshot({ path: dir + "/mine.jpg" });
  console.log("errors", errors);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
