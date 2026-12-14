import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
const frames = Number(process.env.FRAMES || 120);
assert.ok(Number.isInteger(frames) && frames >= 3);
const folder = "release/ascent";
mkdirSync(folder, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text().slice(0, 300));
  });
  await page.addInitScript(() =>
    localStorage.setItem(
      "sporefall-prefs",
      JSON.stringify({ Quality: 2, "Adaptive resolution": false }),
    ),
  );
  await page.goto(
    (process.env.BASE || "http://localhost:5182") + "/?qa#capture",
  );
  await page.getByText("Start contract").click();
  await page.getByText("Begin descent").click();
  await page.locator("main.off").waitFor({ state: "attached" });
  for (let i = 0; i < frames; i++) {
    const time = 0.001 + (4.99 * i) / (frames - 1);
    const state = await page.evaluate(async (t) => {
      window.qa("rescue:" + t);
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
      return window.qa("ascentState").state;
    }, time);
    assert.equal(state, "ending");
    await page.screenshot({
      path: folder + "/" + String(i).padStart(3, "0") + ".jpg",
      quality: 95,
    });
  }
  assert.deepEqual(errors, []);
  console.log(frames, "stepped frames captured");
} finally {
  await browser.close();
}
