import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { oddities, signatures, parts, keyLabel } from "./collection.ts";
import { guns } from "./rules.ts";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const folder = "release/oddities/";
mkdirSync(folder, { recursive: true });
try {
  const p = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message.slice(0, 250));
  });
  p.on("console", (e) => {
    if (e.type() === "error") {
      errors.push(e.text().slice(0, 250));
      console.error(errors.at(-1));
    }
  });
  p.setDefaultTimeout(145000);
  await p.addInitScript(() =>
    localStorage.setItem("sporefall-prefs", JSON.stringify({ Quality: 0 })),
  );
  await p.goto(process.env.BASE + "/?qa#capture");
  const qa = (cmd) => p.evaluate((cmd) => window.qa(cmd), cmd);
  const click = (name) => p.getByRole("button", { name }).first().click();
  const capture = async (name) => {
    if (!process.env.FAST)
      await p.screenshot({ path: folder + name + ".jpg", quality: 92 });
  };
  const resume = async () => {
    await click("Resume");
    await p.locator("main.off").waitFor({ state: "attached" });
  };
  await click("Start contract");
  await click("Skip tutorial");
  await click("Begin descent");
  await p.locator("main.off").waitFor({ state: "attached" });
  await qa("cut:reset");
  assert.equal(
    (await qa("partsCheck")).found.reduce((a, b) => a + b),
    12,
  );
  console.log("12 unique parts collected");
  await qa("catalogue");
  for (const name of guns.slice(1, 5)) await click(name);
  await click("Oddities");
  await capture("shop");
  for (const x of oddities) await click(x.name);
  console.log("all purchased");
  await click("Tune");
  for (let i = 14; i >= 0; i--) {
    const [title] = signatures[i];
    await click(title);
    await click(parts[i % 6][0]);
    const a = await qa("collection");
    assert.equal(a.kit.slots[i], i % 6);
    assert(a.evolved.includes(i));
    if (i === 14) await capture("tune");
    if (i) await click("Prev");
  }
  await resume();
  console.log("All 15 signatures fitted with independent parts");
  const testId = async (i) => {
    const k = keyLabel(i);
    await p.keyboard.press(k);
    if ((await qa("collection")).gun !== i) await p.keyboard.press(k);
    console.log("effect", await qa("odd:" + i));
    await qa("still");
    await p.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    const s = await qa("viewStats");
    assert.deepEqual(s.active, [i]);
    assert.equal(s.clipped, 0);
    assert(s.vertices > 500 && s.near > 0.045);
    assert.equal(await p.locator("#hud .slot.selected").count(), 1);
    assert(
      (await p.locator("#hud .br").innerText())
        .toLowerCase()
        .includes(s.name.toLowerCase()),
    );
    await capture(i + "-" + s.name.replaceAll(" ", "-"));
  };
  for (let i = 5; i < 15; i++)
    try {
      await testId(i);
    } catch (e) {
      errors.push(e.message.slice(0, 220));
      console.log(i, errors.at(-1));
    }
  await qa("cut:reset");
  const fresh = await qa("collection");
  assert.deepEqual(fresh.evolved, []);
  assert.deepEqual(
    fresh.kit,
    await p.evaluate(() => JSON.parse(localStorage.getItem("sporefall-parts"))),
  );
  assert.deepEqual(errors, []);
  console.log("PASS all ten Oddities, collection and contract reset");
} finally {
  await browser.close();
}
