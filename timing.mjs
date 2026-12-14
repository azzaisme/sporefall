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
  const qa = (cmd) => p.evaluate((c) => window.qa(c), cmd);
  const snap = async (name) => {
    await qa("still");
    await p.waitForTimeout(700);
    await p.screenshot({ path: "evidence/" + name + ".jpg", quality: 94 });
  };
  await qa("partial");
  await p.keyboard.press("r");
  await p.keyboard.press("r");
  await qa("mid");
  await p.keyboard.press("r");
  assert.ok((await qa("info")).reload > 0);
  assert.equal((await qa("mid")).ammo, 24);
  await qa("partial");
  await p.keyboard.press("r");
  await qa("mid");
  await snap("reload");
  await p.keyboard.press("r");
  assert.equal((await qa("info")).ammo, 24);
  assert.equal((await qa("info")).reload, 0);
  console.log("Both reload timings passed");
  await qa("threat");
  await snap("counter");
  await p.keyboard.press("q");
  console.log(await qa("impact"));
  await snap("impact");
} finally {
  await b.close();
}
