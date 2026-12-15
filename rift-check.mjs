import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("release/rifts", { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text().slice(0, 140));
  });
  p.setDefaultTimeout(120000);
  await p.addInitScript(() =>
    localStorage.setItem("sporefall-prefs", JSON.stringify({ Quality: 0 })),
  );
  await p.goto((process.env.BASE || "http://127.0.0.1:5182") + "/?qa#capture");
  const qa = (c) => p.evaluate((c) => window.qa(c), c);
  const step = (n) => qa("cut:" + n);
  const click = (name) => p.getByRole("button", { name }).first().click();
  const shot = async (name) => {
    await qa("still");
    await p.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    await p.screenshot({ path: "release/rifts/" + name + ".jpg", quality: 94 });
  };
  await click("Start contract");
  await click("Skip tutorial");
  await click("Begin descent");
  await p.locator("main.off").waitFor({ state: "attached" });
  assert.deepEqual((await qa("riftPack")).strains, [0, 3, 4]);
  await shot("pack");
  await qa("wardBreak");
  await qa("riftPack");
  await qa("fundShop");
  await click("Thorn Choir");
  await click("Rift Loom");
  await click("Resume");
  await p.locator("main.off").waitFor({ state: "attached" });
  await p.keyboard.press("4");
  const group = await qa("bloomTargets");
  assert.equal(group.gun, 3);
  await p.mouse.down();
  const thorns = await step(12);
  assert.equal(thorns.foes[0][1], 2);
  assert.equal(thorns.foes[1][0], group.foes[1][0]);
  const bloom = await step(9);
  await p.mouse.up();
  console.log("Bloom", thorns.foes, bloom.foes);
  assert.equal(bloom.foes[0][1], 0);
  assert(bloom.foes[1][0] < group.foes[1][0]);
  await p.keyboard.press("5");
  await step(16);
  await p.mouse.down();
  const loom = await step(1);
  await p.mouse.up();
  assert.equal(loom.gun, 4);
  assert.equal(loom.pods, 2);
  assert.equal(loom.rifts.length, 1);
  assert.equal((await step(26)).rifts[0][1], true);
  console.log("PASS station, Thorn Choir stacks and burst, Rift Loom");
  const first = await qa("riftPack");
  assert.equal(first.pods, 2);
  await p.keyboard.press("g");
  const start = await step(18);
  console.log("Start", start.rifts, start.distances);
  assert.equal(start.pods, 1);
  await p.keyboard.press("g");
  assert.equal((await step(1)).pods, 1);
  await shot("cast");
  const midway = await step(32);
  console.log("Pull", midway.rifts, midway.distances);
  assert(midway.distances[2] < start.distances[2]);
  await shot("pull");
  await step(17);
  await shot("fold");
  const burst = await step(14);
  console.log("Collapse", burst.alive, burst.rifts, burst.shield);
  assert(burst.rifts[0][1] && burst.alive < first.alive);
  await shot("collapse");
  assert.equal((await step(36)).rifts.length, 0);
  await p.keyboard.press("g");
  assert.equal((await step(50)).pods, 0);
  await p.keyboard.press("g");
  assert.equal((await step(1)).rifts.length, 1);
  assert.equal((await step(825)).pods, 1);
  assert.equal((await step("reset")).pods, 2);
  await p.keyboard.press("g");
  await step(1);
  const flight = await qa("flight");
  assert.equal(flight.rifts.length, 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS wards, ground attack, throw, cooldown, pull, collapse, recharge, restart, flight",
  );
} finally {
  await browser.close();
}
