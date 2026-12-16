import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const dir = "release/playtest";
mkdirSync(dir, { recursive: true });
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
    if (e.type() === "error") errors.push(e.text());
  });
  await page.addInitScript(() =>
    localStorage.setItem(
      "sporefall-prefs",
      JSON.stringify({ Quality: 0, "Story scenes": false }),
    ),
  );
  await page.goto(
    (process.env.BASE || "http://127.0.0.1:5182") + "/?qa#capture",
  );
  const button = (name) => page.getByRole("button", { name }).first().click();
  const key = (k) => page.keyboard.press(k);
  const qa = (cmd) => page.evaluate((c) => window.qa(c), cmd);
  const step = (t) => qa("cut:" + t);
  const shot = async (name) => {
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    await page.screenshot({ path: dir + "/" + name + ".jpg", quality: 92 });
    const s = await qa("viewStats");
    assert.equal(s.state, "play");
    assert.deepEqual(s.active, [s.gun]);
    assert(s.near > 0.045 && !s.clipped);
    console.log(name, s.elapsed, s.near);
  };
  await button("Settings");
  await button("Keyboard controls");
  await button(/Interact/);
  await key("f");
  await button(/Dash/);
  await key("x");
  await button("Back to settings");
  await button("Done");
  await button("Start contract");
  await button("Begin descent");
  await page.locator("main.off").waitFor({ state: "attached" });
  await step("reset");
  await key("e");
  assert.equal((await step(1)).route, "ore");
  await page.mouse.down({ button: "right" });
  await step(15);
  await shot("mining");
  await page.mouse.up({ button: "right" });
  await step("reset");
  await key("x");
  await qa("smash");
  await step(1);
  await shot("smash");
  const after = await step(80);
  assert.equal(after.money, 16);
  assert.equal(after.lesson, "fight");
  await key("e");
  assert.equal((await step(1)).route, "enemy");
  await key("g");
  for (const dt of [12, 10, 10, 10]) {
    const state = await step(dt);
    await shot("rift-" + Math.round(state.elapsed * 60));
  }
  await qa("practiceFight");
  assert.equal((await step(2)).route, "terminal");
  await key("e");
  await key("e");
  const detour = await step(1);
  console.log("Side trip", detour.route);
  assert.equal(detour.route, "part");
  await qa("walkToStation");
  await key("f");
  await page.locator("main.shop").waitFor();
  await page.locator("main .grid button:enabled").first().click();
  await button("Resume");
  await page.locator("main.off").waitFor({ state: "attached" });
  assert.equal((await step(2)).route, "pad");
  await qa("faceTrail");
  await shot("launch");
  await qa("walkToPad");
  await key("f");
  await page.locator("main.routes").waitFor();
  await page.locator("main.routes button").first().click();
  await page.locator("main.off").waitFor({ state: "attached" });
  assert.equal((await step(240)).id, 1);
  assert.deepEqual(errors, []);
  console.log(
    "Remap, pickups, rift, scan override, purchase and launch to Glass Reef passed",
  );
} finally {
  await browser.close();
}
