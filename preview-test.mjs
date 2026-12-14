import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 1380, height: 950 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  await p.goto(process.env.PREVIEW || "http://localhost:3000/");
  await p.screenshot({ path: "../compare.jpg" });
  for (let option of await p.locator("nav button").all()) {
    await option.click();
    await p.evaluate(async () =>
      Promise.all(Array.from(document.images, (i) => i.decode())),
    );
  }
  await p.locator("input").focus();
  await p.keyboard.press("End");
  assert.equal(
    await p
      .locator("#stage")
      .evaluate((el) => el.style.getPropertyValue("--pos")),
    "100%",
  );
  assert.deepEqual(errors, []);
  console.log("All five scene comparisons loaded. Slider reached 100%.");
} finally {
  await b.close();
}
