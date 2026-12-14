import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const page = await b.newPage({ viewport: { width: 880, height: 560 } });
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (name) => page.getByRole("button", { name }).click();
  const toggle = page.getByRole("checkbox", { name: "FPS overlay" });
  const fps = page.locator("#hud .tr .fps b");
  await page.goto(process.env.BASE || "http://localhost:5182");
  await click("Settings");
  assert.equal(await toggle.isChecked(), false);
  await toggle.check();
  await page.reload();
  await click("Settings");
  assert.equal(await toggle.isChecked(), true);
  await click("Done");
  await click("Start contract");
  await click("Begin descent");
  await fps.filter({ hasText: /^\d+(\.\d+)?$/ }).waitFor();
  console.log("Displayed FPS", await fps.innerText());
  if (process.env.CAPTURE)
    await page.screenshot({ path: "release/fps.jpg", quality: 92 });
  await page.keyboard.press("Escape");
  await click("Settings");
  assert.equal(await fps.count(), 0);
  await toggle.uncheck();
  await click("Done");
  await click("Resume");
  await page.locator("#hud .tr").waitFor();
  assert.equal(await fps.count(), 0);
  assert.deepEqual(errors, []);
  console.log("FPS toggle, persistence and resume passed");
} finally {
  await b.close();
}
