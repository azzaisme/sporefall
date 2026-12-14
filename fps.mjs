import { readFile } from "node:fs/promises";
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
  await click("Benchmark report");
  const data = page.getByLabel("Benchmark data");
  const report = await data.inputValue();
  assert.equal(await data.evaluate((el) => el.scrollTop), 0);
  console.log(report);
  assert.match(report, /Average [0-9.]+ FPS/);
  assert.match(report, /WebGL 2 renderer/);
  assert.match(report, /Render size/);
  if (process.env.CAPTURE)
    await page.screenshot({ path: "release/report.jpg", quality: 95 });
  await click("Copy report");
  await page.getByText(/Report copied|Report selected/).waitFor();
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", { value: undefined }),
  );
  await click("Copy report");
  await page.getByText(/Report selected/).waitFor();
  assert.equal(
    await data.evaluate((el) =>
      el.value.slice(el.selectionStart, el.selectionEnd),
    ),
    report,
  );
  const saved = page.waitForEvent("download");
  await click("Download .txt");
  const file = await saved;
  assert.equal(await readFile(await file.path(), "utf8"), report);
  await page.keyboard.press("Escape");
  await click("Benchmark report");
  await click("Reset sample");
  await click("Benchmark report");
  assert.match(await data.inputValue(), /No frames yet/);
  await click("Back");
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
