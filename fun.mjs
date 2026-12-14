import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 840, height: 540 } });
  p.setDefaultTimeout(90000);
  await p.goto((process.env.BASE || "http://localhost:5173") + "/?qa#capture");
  await p.getByText("Start contract").click();
  await p.getByText("Begin descent").click();
  await p.locator("main.off").waitFor({ state: "attached" });
  for (let c of ["contact", "station"]) {
    console.log(await p.evaluate((c) => window.qa(c), c));
  }
  const choices = await p.locator("main .grid button:enabled").count();
  console.log("Affordable options", choices);
  assert.ok(choices >= 3);
  await p.getByText("Weapon Power", { exact: false }).first().click();
  assert.equal((await p.evaluate(() => window.qa("info"))).rank[0], 1);
  await p.getByText("Resume").click();
  await p.locator("main.off").waitFor({ state: "attached" });
  console.log(await p.evaluate(() => window.qa("perfect")));
  await p.reload();
  await p.getByText("Start contract").click();
  await p.getByText("Begin descent").click();
  await p.locator("main.off").waitFor({ state: "attached" });
  await p.keyboard.press("q");
  console.log(await p.evaluate(() => window.qa("smash")));
} finally {
  await b.close();
}
