import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.setDefaultTimeout(90000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto((process.env.BASE || "http://localhost:5173") + "/?qa#capture");
  await p.getByText("Start contract").click();
  await p.getByText("Begin descent").click();
  await p.locator("main.off").waitFor({ state: "attached" });
  const qa = (c) => p.evaluate((cmd) => window.qa(cmd), c);
  await qa("still");
  await p.keyboard.press("Tab");
  for (const [width, height] of [
    [1280, 720],
    [880, 560],
  ]) {
    await p.setViewportSize({ width, height });
    await p.getByText("Belt map").waitFor();
    await p.screenshot({ path: "evidence/map" + height + ".jpg" });
    assert.ok(
      await p
        .locator("section")
        .evaluate((x) => x.clientHeight === x.scrollHeight),
    );
    await p.getByText("Marrow Knot", { exact: true }).first().waitFor();
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
