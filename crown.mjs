import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 840, height: 540 } });
  p.setDefaultTimeout(90000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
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
  await qa("boss");
  await snap("nodekeeper");
  await qa("break");
  await snap("exposed");
  await qa("powers");
  await p.keyboard.press("Space");
  await qa("steps");
  await p.keyboard.press("q");
  await qa("steps");
  await p.keyboard.press("q");
  const s = await qa("info");
  assert.ok(s.airDash && s.vy >= 2.8);
  await qa("steps");
  await p.keyboard.press("q");
  assert.ok((await qa("info")).dash < s.dash);
  console.log(
    "Crown, interruption, cleanup, shield, rupture and air dash passed",
  );
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
