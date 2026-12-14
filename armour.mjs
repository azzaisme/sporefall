import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  p.setDefaultTimeout(120000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  if (process.env.REDUCED)
    await p.addInitScript(() =>
      localStorage.setItem(
        "sporefall-prefs",
        JSON.stringify({ "Reduced motion": true }),
      ),
    );
  await p.goto((process.env.BASE || "http://localhost:5173") + "/?qa#capture");
  await p.getByText("Start contract").click();
  await p.getByText("Begin descent").click();
  await p.locator("main.off").waitFor({ state: "attached" });
  const qa = (cmd) => p.evaluate((c) => window.qa(c), cmd);
  const snap = async (name) => {
    await qa("still");
    await p.waitForTimeout(700);
    await p.screenshot({ path: "evidence/" + name + ".jpg", quality: 94 });
  };
  for (const i of [3, 0, 1, 2, 4]) {
    const capture = i === 3 && !process.env.REDUCED && !process.env.FAST;
    await qa("plate:" + i);
    if (capture) await snap("armoured");
    await qa("peel");
    await qa("drift");
    if (capture) await snap("shedding");
    await qa("reveal");
    if (capture) await snap("weakspot");
    await qa("punish");
    console.log("Plate, socket, aim, damage and cleanup passed", i);
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
