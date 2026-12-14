import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 840, height: 540 } });
  p.setDefaultTimeout(90000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto((process.env.BASE || "http://localhost:5173") + "/?qa#capture");
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("Settings");
  await click("Keyboard controls");
  await p.getByRole("button", { name: /^Dash/ }).click();
  await p.keyboard.press("f");
  await p.reload();
  await click("Settings");
  await click("Keyboard controls");
  await p.getByRole("button", { name: /Dash\s+F/ }).waitFor();
  await click("Back to settings");
  await click("Done");
  await p.getByText("Start contract").click();
  await p.getByText("Begin descent").click();
  await p.locator("main.off").waitFor({ state: "attached" });
  const qa = (c) => p.evaluate((cmd) => window.qa(cmd), c);
  await qa("still");
  await qa("lap");
  console.log("36,000 movement ticks passed");
  await p.keyboard.press("q");
  assert.ok((await qa("info")).dash <= 0);
  await p.keyboard.press("f");
  assert.ok((await qa("info")).dash > 0);
  assert.deepEqual(errors, []);
  console.log("Persistent keyboard changes passed");
} finally {
  await b.close();
}
