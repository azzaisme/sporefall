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
  await p.getByText("How to play").click();
  await p.getByText("Wildlife and weaknesses").click();
  await p.getByText("Nodekeeper", { exact: true }).waitFor();
  await p.getByRole("button", { name: "Field guide" }).click();
  await p.getByRole("button", { name: "Back" }).click();
  await p.getByText("Start contract").click();
  await p.getByText("Begin descent").click();
  await p.locator("main.off").waitFor({ state: "attached" });
  const qa = (cmd) => p.evaluate((c) => window.qa(c), cmd);
  const snap = async (name) => {
    await qa("still");
    await p.waitForTimeout(700);
    await p.screenshot({ path: "evidence/" + name + ".jpg", quality: 94 });
  };
  console.log(await qa("wildlife"));
  if (!process.env.FAST) await snap("charge");
  assert.equal(await qa("crewAudit"), 2);
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
