import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  let page = await b.newPage({ viewport: { width: 960, height: 600 } });
  page.setDefaultTimeout(120000);
  page.on("pageerror", console.error);
  await page.goto(
    (process.env.BASE || "http://localhost:5173") + "/?qa#capture",
  );
  await page.getByText("Start contract").click();
  await page.locator("#diff").selectOption({ index: 0 });
  await page.getByText("Begin descent").click();
  await page.locator("main.off").waitFor({ state: "attached" });
  const run = async (cmd) =>
    console.log(await page.evaluate((x) => window.qa(x), cmd));
  await run("run");
  await page.getByRole("button", { name: /Bypass the roots/ }).click();
  await page.locator("main.off").waitFor({ state: "attached" });
  await run("defend");
  await page
    .getByText("Contract complete", { exact: true })
    .waitFor({ timeout: 120000 });
  await page.screenshot({ path: "evidence/win.jpg" });
  await page.getByText("Retry").click();
  await page.locator("main.off").waitFor({ state: "attached" });
  await run("loss");
  await page.screenshot({ path: "evidence/loss.jpg" });
} finally {
  await b.close();
}
