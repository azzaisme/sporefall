import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 1152, height: 648 } });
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
  for (const cmd of ["chip", "fracture", "debris", "shieldHit", "healthHit"]) {
    const s = await qa(cmd);
    console.log(cmd, s.chips, s.mined, s.money, s.shield, s.hp);
    if (cmd === "shieldHit")
      assert.ok(s.recentHit.shield && s.recentHit.loss === 10);
    if (cmd === "healthHit")
      assert.ok(
        !s.recentHit.shield && s.recentHit.depleted && s.recentHit.loss === 35,
      );
    if (cmd !== "debris" && !process.env.REDUCED) await snap(cmd);
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
