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
      const s = await p.evaluate((k) => window.qa("order:" + k), key);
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
