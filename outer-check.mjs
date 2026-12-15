import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
const dir = "release/outer";
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1000, height: 562 } });
  p.setDefaultTimeout(160000);
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  p.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text().slice(0, 130));
  });
  await p.addInitScript(
    (q) =>
      localStorage.setItem("sporefall-prefs", JSON.stringify({ Quality: q })),
    Number(process.env.Q || 0),
  );
  await p.goto(process.env.BASE + "/?qa#capture");
  const click = (name) => p.getByRole("button", { name }).first().click();
  await click("Start contract");
  await click("Skip tutorial");
  await click("Begin descent");
  await p.locator("main.off").waitFor({ state: "attached" });
  const qa = (c) => p.evaluate((c) => window.qa(c), c);
  for (const id of [9, 10, 11]) {
    try {
      assert.deepEqual(await qa("outer:patterns:" + id), { id, phase: true });
      console.log("Specialist, crown, phase and counter passed", id);
      for (const action of ["arrive", "boss", "finish"]) {
        const s = await qa("outer:" + action + ":" + id);
        console.log(
          id,
          action,
          s.id,
          s.state,
          s.hp,
          s.shield,
          s.shots,
          s.boss,
          s.cleared,
        );
        assert.equal(s.id, id);
        assert.equal(s.state, "play");
        if (action === "finish") {
          assert(s.cleared);
          continue;
        }
        if (action === "boss") assert.equal(s.boss, [0, 2, 4][id - 9]);
        if (process.env.FAST) continue;
        await qa("still");
        await p.evaluate(
          () =>
            new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(r)),
            ),
        );
        if (action === "boss")
          assert.match(
            await p.locator(".boss").innerText(),
            [/whiteout/i, /queen vesper/i, /sexton/i][id - 9],
          );
        await p.screenshot({
          path: dir + "/" + id + "-" + action + ".jpg",
          quality: 93,
        });
      }
    } catch (e) {
      errors.push(e.message.slice(0, 600));
      console.error(id, e.message.slice(0, 615));
    }
  }
  assert.deepEqual(errors, []);
  console.log("All 3 outer worlds, guardians and return flights passed");
} finally {
  await browser.close();
}
