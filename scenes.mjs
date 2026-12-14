import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  let page = await b.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(120000);
  page.on("pageerror", console.error);
  await page.addInitScript(() =>
    localStorage.setItem("sporefall-prefs", JSON.stringify({ Quality: 1 })),
  );
  await page.goto("http://localhost:5173/?qa");
  await page.getByText("Start contract").click();
  await page.locator("#diff").selectOption({ index: 0 });
  await page.getByText("Begin descent").click();
  await page.locator("main.off, main.pause").waitFor({ state: "attached" });
  if (await page.locator("main.pause").count())
    await page.getByText("Resume").click();
  await page.locator("main.off").waitFor({ state: "attached" });
  const run = async (cmd) =>
    console.log(await page.evaluate((x) => window.qa(x), cmd));
  for (let cmd of ["contact", "station", "flight", "arena"]) {
    await run(cmd);
    await page.waitForTimeout(1300);
    await page.screenshot({ path: "evidence/" + cmd + ".jpg", quality: 92 });
    if (cmd === "station") {
      await page.getByText("Resume").click();
      await page.locator("main.off").waitFor({ state: "attached" });
    }
  }
} finally {
  await b.close();
}
