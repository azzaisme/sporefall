import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
mkdirSync("release/access", { recursive: true });
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.setDefaultTimeout(90000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.addInitScript(()=>localStorage.setItem("sporefall-prefs",JSON.stringify({Quality:0})));
  await p.goto((process.env.BASE || "http://localhost:5182") + "/?qa#capture");
  await p.getByText("Start contract").click();
  await p.getByText("Begin descent").click();
  await p.locator("main.off").waitFor({ state: "attached" });
  const qa = (c) => p.evaluate((cmd) => window.qa(cmd), c);
  await qa("still");
  await p.keyboard.press("Tab");
  for (const [width, height] of [
    [1280, 720],
    [880, 560],
    [800, 450],
    [640, 360],
  ]) {
    await p.setViewportSize({ width, height });
    await p.getByText("Belt map").waitFor();
    await p.screenshot({ path: "release/access/map" + height + ".jpg" });
    assert.equal(await p.locator(".here .pin").textContent(),"You are here");
    assert.equal(await p.locator(".orbital .prime .pin").textContent(),"Target");
    const bounds = await p
      .locator("div.map button")
      .evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().toJSON()));
    assert.equal(bounds.length, 12);
    for (const [i, a] of bounds.entries()) {
      assert(a.x >= 0 && a.y >= 0 && a.right <= width && a.bottom <= height);
      for (const b of bounds.slice(i + 1))
        assert(
          Math.min(a.right, b.right) <= Math.max(a.left, b.left) ||
            Math.min(a.bottom, b.bottom) <= Math.max(a.top, b.top),
          "World buttons overlap at " + width,
        );
    }
    console.log(
      width,
      height,
      await p
        .locator("section")
        .evaluate((x) => [x.clientHeight, x.scrollHeight]),
    );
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
