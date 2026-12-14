import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 840, height: 540 } });
  p.setDefaultTimeout(90000);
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
  await qa("contact");
  if (!process.env.REDUCED) await snap("strike");
  const kill = await qa("finish");
  assert.equal(kill.kills[0], 1);
  const split = await qa("split");
  console.log("Collapse", split.effects);
  if (!process.env.REDUCED) await snap("shatter");
  const after = await qa("settle");
  assert.equal(after.kills[0], 1);
  console.log("Cleanup", after.effects);
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
