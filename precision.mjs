import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text().slice(0, 200));
  });
  p.setDefaultTimeout(120000);
  await p.goto((process.env.BASE || "http://localhost:5182") + "/?qa#capture");
  await p.getByText("Start contract").click();
  await p.getByText("Begin descent").click();
  await p.locator("main.off").waitFor({ state: "attached" });
  const step = (n) => p.evaluate((t) => window.qa("cut:" + t), n);
  const down = () => p.mouse.down({ button: "right" }),
    up = () => p.mouse.up({ button: "right" });
  const tap = async () => {
    await p.mouse.down();
    await p.mouse.up();
  };
  await step("reset");
  await down();
  await step(29);
  if (process.env.CAPTURE)
    await p.screenshot({ path: "release/precision.jpg", quality: 95 });
  await tap();
  await up();
  const hit = await step(1);
  console.log(hit.cleanCuts, hit.shield, hit.money, hit.shots, hit.mined);
  assert.equal(hit.cleanCuts, 1);
  assert.equal(hit.shield, 28);
  assert.equal(hit.money, 4);
  assert.equal(hit.mined, 1);
  assert.equal(hit.shots, 0);
  assert.equal(hit.ammo, 24);
  await step("reset");
  await down();
  await step(3);
  await tap();
  await step(26);
  await up();
  await down();
  await tap();
  const miss = await step(1);
  assert.equal(miss.cleanCuts, 0);
  assert.equal(miss.mined, 0);
  assert.equal(miss.shots, 0);
  const normal = await step(80);
  await up();
  assert.equal(normal.mined, 1);
  assert.equal(normal.cleanCuts, 0);
  assert.deepEqual(errors, []);
  console.log(
    "Timed cut, release, miss, retry lock and ordinary mining passed",
  );
} finally {
  await b.close();
}
