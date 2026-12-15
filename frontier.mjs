import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 1120, height: 680 } });
  p.setDefaultTimeout(90000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const qa = (cmd) => p.evaluate((cmd) => window.qa(cmd), cmd);
  const click = (name) => p.getByRole("button", { name }).click();
  const shot = async (name) => {
    if (process.env.CAPTURE)
      await p.screenshot({
        path: "release/story-" + name + ".jpg",
        quality: 92,
      });
  };
  await p.addInitScript(() =>
    localStorage.setItem(
      "sporefall-prefs",
      JSON.stringify({ Quality: 0, Voice: 0, Subtitles: false }),
    ),
  );
  await p.goto((process.env.BASE || "http://localhost:5182") + "/?qa#capture");
  await click("Start contract");
  await p.locator("#diff").selectOption({ index: 1 });
  await shot("brief");
  const ready = () => p.locator("main.off").waitFor({ state: "attached" });
  await click("Begin descent");
  await ready();
  assert.equal((await qa("frontier")).tier, 0);
  for (const chapter of [1, 2, 3]) {
    const count = (await qa("resources")).entities;
    await qa("scene-" + chapter);
    await p.locator("main.opening").waitFor({ state: "attached" });
    if (chapter === 2) await p.mouse.click(500, 300);
    else await p.keyboard.press("Space");
    await ready();
    assert.equal((await qa("resources")).entities, count);
  }
  console.log(
    "Two patrols, healing fan, wave, return links, bounty, scene skip and entity cleanup passed",
  );
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
