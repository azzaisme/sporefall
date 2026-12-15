import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
mkdirSync("release/access", { recursive: true });
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  p.setDefaultTimeout(90000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text().slice(0, 160));
  });
  await p.addInitScript(() =>
    localStorage.setItem("sporefall-prefs", JSON.stringify({ Quality: 0 })),
  );
  await p.goto((process.env.BASE || "http://localhost:5182") + "/?qa#capture");
  await p.getByText("Start contract").click();
  await p.getByText("Begin descent").click();
  await p.locator("main.off").waitFor({ state: "attached" });
  await p.evaluate(() => {
    window.qa("still");
    window.testExt = document
      .querySelector("#game")
      .getContext("webgl2")
      .getExtension("WEBGL_lose_context");
    window.testExt.loseContext();
  });
  await p.locator("main.pause").waitFor();
  const resume = p.getByRole("button", { name: "Resume" });
  console.log(await p.locator("main").innerText(), await resume.isDisabled());
  assert(await resume.isDisabled());
  await p.keyboard.press("p");
  assert(await resume.isDisabled());
  await p.evaluate(() => window.testExt.restoreContext());
  await p.getByText(/Display restored/).waitFor();
  await resume.click();
  await p.locator("main.off").waitFor({ state: "attached" });
  await p.evaluate(() => window.qa("still"));
  await p.screenshot({ path: "release/access/restored.jpg" });
  console.log("Resumed", errors.slice(0, 4));
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
