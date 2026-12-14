import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 896, height: 504 } });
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
  await qa("still");
  await qa("plate:3");
  for (let i = 0; i < 34; i++) {
    const state = await qa("plateFrame");
    await p.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(true)),
          ),
        ),
    );
    await p.screenshot({
      path: "release/armour/" + String(i).padStart(3, "0") + ".jpg",
      quality: 95,
    });
    console.log(i, state.chips, state.shots);
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
