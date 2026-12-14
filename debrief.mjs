import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1024, height: 640 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(90000);
  await page.goto(
    (process.env.BASE || "http://localhost:5182") + "/?qa#capture",
  );
  await page.getByText("Start contract").click();
  await page.getByText("Begin descent").click();
  const playing = () => page.locator("main.off").waitFor({ state: "attached" });
  await playing();
  await page.evaluate(() => window.qa("loss"));
  const summary = page.locator(".debrief");
  assert.equal(await summary.locator("strong").count(), 3);
  assert.match(await summary.locator("strong").last().innerText(), /HP/);
  console.log(await summary.innerText());
  assert.ok(
    await page
      .locator("main.results section")
      .evaluate((e) => e.clientHeight === e.scrollHeight),
    "Debrief should fit at 1024 × 640",
  );
  if (process.env.CAPTURE)
    await page.screenshot({ path: "release/debrief.jpg", quality: 95 });
  assert.doesNotMatch(await page.locator("main.results").innerText(), /seed/i);
  await page.getByText("Retry", { exact: true }).click();
  await playing();
  const state = await page.evaluate(() => window.qa("info"));
  assert.equal(state.hp, 100);
  assert.equal(state.cleanCuts, 0);
  assert.equal(await summary.count(), 0);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
