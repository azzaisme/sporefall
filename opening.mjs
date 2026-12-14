import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(90000);
  await page.addInitScript(() =>
    localStorage.setItem("sporefall-prefs", JSON.stringify({ Quality: 0 })),
  );
  await page.goto(process.env.BASE || "http://localhost:5182");
  const tap = (name) => page.getByRole("button", { name }).tap();
  await tap("Start contract");
  assert.equal(await page.locator("main input").count(), 0);
  await tap("Begin descent");
  await tap("Skip");
  assert.equal(
    await page.locator("#fx").evaluate((c) => c.width > c.height),
    true,
  );
  await page.locator("#touchpad").waitFor();
  await page.locator("#hud").filter({ hasText: "Safehaven" }).waitFor();
  assert.doesNotMatch(
    await page.locator("#hud").innerText(),
    /knocks, then two/i,
  );
  await tap("Pause");
  await tap("Radio log");
  await page
    .getByText(/Three knocks, then two/i)
    .first()
    .waitFor();
  assert.deepEqual(errors, []);
  console.log("Touch skip, landscape, Safehaven and radio log passed");
} finally {
  await browser.close();
}
