import { chromium } from "@playwright/test";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1024, height: 576 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(90000);
  await page.addInitScript(() => {
    window.draws = 0;
    const gl = WebGL2RenderingContext.prototype;
    for (const fn of ["drawElements", "drawArrays"]) {
      const draw = gl[fn];
      gl[fn] = function (...args) {
        window.draws++;
        return draw.apply(this, args);
      };
    }
    // Exercise the rejection path once, then ask Chromium for a real lock.
    const request = Element.prototype.requestPointerLock;
    Element.prototype.requestPointerLock = function (...args) {
      Element.prototype.requestPointerLock = request;
      return Promise.reject(
        new DOMException("Test rejection", "NotAllowedError"),
      );
    };
  });
  await page.goto((process.env.BASE || "http://localhost:5182") + "/");
  const button = (name) => page.getByRole("button", { name });
  await button("Start contract").waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((r) =>
      requestAnimationFrame(() => requestAnimationFrame(r)),
    );
  });
  if (process.env.CAPTURE)
    await page.screenshot({ path: "release/title23.jpg", quality: 95 });
  assert.equal(await page.evaluate(() => window.draws), 0);
  assert.equal(await page.locator(".ping i").count(), 5);
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await page
      .locator("#orbit")
      .evaluate((e) => e.getAnimations({ subtree: true }).length),
    0,
  );
  await button("Start contract").click();
  assert.equal(await page.locator("#seed").count(), 0);
  await button("Begin descent").click();
  await button("Try again").waitFor();
  assert.equal(await page.evaluate(() => window.draws), 0);
  await button("Try again").click();
  await page.locator("main.opening").waitFor();
  assert.equal(await page.locator("#hud").innerText(), "");
  await page.keyboard.press("Space");
  await page.locator("main.off").waitFor({ state: "attached" });
  await page.waitForFunction(
    () =>
      window.draws > 0 &&
      document.pointerLockElement === document.querySelector("#game"),
  );
  await page.getByText("Safehaven", { exact: false }).first().waitFor();
  await page.keyboard.press("Escape");
  await button("Main menu").click();
  await button("Confirm").click();
  await button("Start contract").waitFor();
  assert.equal(await page.locator("#game").isVisible(), false);
  assert.deepEqual(errors, []);
  console.log(
    "Orbit, reduced motion, denied capture, real retry, landing and return passed",
  );
} finally {
  await browser.close();
}
