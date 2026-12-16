import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
mkdirSync("release/playtest", { recursive: true });
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(150000);
  await page.addInitScript(() =>
    localStorage.setItem(
      "sporefall-prefs",
      JSON.stringify({ Quality: 0, "Story scenes": false }),
    ),
  );
  await page.goto(
    (process.env.BASE || "http://127.0.0.1:5182") + "/?qa#capture",
  );
  const qa = (cmd) => page.evaluate((c) => window.qa(c), cmd);
  const shot = async (name) => {
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        ),
    );
    await page.screenshot({
      path: "release/playtest/" + name + ".jpg",
      quality: 91,
    });
  };
  await page.getByText("Start contract").tap();
  await page.getByText("Begin descent").tap();
  await page.locator("main.off").waitFor({ state: "attached" });
  await qa("cut:reset");
  let s = await qa("contact");
  console.log("First shot", s.burstTargets, s.bounty);
  const cdp = await page.context().newCDPSession(page);
  const { x, y, width, height } = await page
    .locator('[data-code="Fire"]')
    .boundingBox();
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: x + width / 2, y: y + height / 2 }],
  });
  for (let i = 0; i < 75 && !s.bounty; i++) s = await qa("cut:2");
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  console.log("After fire", s.burstTargets, s.bounty);
  assert.equal(s.bounty, 1);
  await page.locator('[data-code="KeyF"]').tap();
  s = await qa("cut:1");
  await shot("touch-route");
  console.log(s.lesson, s.bounty, s.routeName, s.alive);
  assert.equal(s.bounty, 1);
  assert.equal(s.routeName, "Skitter");
  assert.equal(s.alive, 1);
  assert.deepEqual(errors, []);
  console.log("Touch route passed");
} finally {
  await browser.close();
}
