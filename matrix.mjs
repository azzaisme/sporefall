import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 840, height: 540 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.setDefaultTimeout(120000);
  await p.goto((process.env.BASE || "http://localhost:5173") + "/?qa#capture");
  await p.getByText("Start contract").click();
  await p.getByText("Begin descent").click();
  await p.locator("main.off").waitFor({ state: "attached" });
  const cases = process.argv.slice(2);
  if (!cases.length)
    cases.push(
      ...["345", "354", "435", "453", "534", "543"].map(
        (x) => x + ":0:VANTA-07",
      ),
      "345:1:VANTA-07",
      "345:2:VANTA-07",
    );
  for (const key of cases) {
    try {
      const decision = await p.evaluate((k) => window.qa("order:" + k), key);
      assert.equal(decision.state, "lift");
      assert.equal(decision.picked.join(""), key.split(":")[0]);
      const bypass = key.startsWith("543");
      await p
        .getByRole("button", {
          name: bypass ? /Bypass the roots/ : /Cut the roots/,
        })
        .click();
      await p.locator("main.off").waitFor({ state: "attached" });
      const s = await p.evaluate(() => window.qa("defend"));
      assert.equal(s.aboard, 47);
      assert.equal(s.lift, bypass ? "bypass" : "cut");
      assert.equal(s.wave, bypass && s.calibrated < 2 ? 5 : 4);
      assert.equal(s.state, "ending");
      assert.equal(s.tier, 3);
      console.log(
        key,
        s.state,
        Math.round(s.elapsed),
        s.shots,
        Math.ceil(s.hp),
      );
    } catch (e) {
      errors.push(key + " " + e.message.split("\n")[0]);
      console.log(errors.at(-1));
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
