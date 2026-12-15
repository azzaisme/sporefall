import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
await mkdir("evidence", { recursive: true });
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const page = await b.newPage({ viewport: { width: 880, height: 560 } });
  const errors = [];
  const base = process.env.URL || "http://localhost:5173/";
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() == "error") errors.push(m.text());
  });
  page.on("response", (r) => {
    if (r.status() >= 400 || new URL(r.url()).origin !== new URL(base).origin)
      errors.push(r.url());
  });
  page.setDefaultTimeout(120000);
  await page.addInitScript(() =>
    localStorage.setItem("sporefall-prefs", JSON.stringify({ Quality: 0 })),
  );
  await page.goto(base);
  const game = process.env.FRAME ? page.frameLocator("iframe") : page;
  const snap = async (s) => {
    await page.waitForTimeout(500);
    if (["map", "mine"].includes(s))
      await page.screenshot({ path: "evidence/" + s + ".jpg", quality: 93 });
    console.log("smoke", s);
    console.log(s, await game.locator("body").innerText());
  };
  await game.getByText("Start contract").waitFor();
  await snap("title");
  await game.getByText("Settings").click();
  await game.getByText("Done").click();
  await game.getByText("Start contract").click();
  await game.getByText("Begin descent").click();
  await game.locator("main.off").waitFor({ state: "attached" });
  await game.locator("#hud .obj").waitFor({ state: "attached" });
  assert.doesNotMatch(await game.locator("#hud").innerText(),/sporefall/i);
  await snap("start");
  await page.mouse.down({ button: "right" });
  await game
    .locator("#hud")
    .filter({ hasText: /Mycelite [1-9]/ })
    .waitFor();
  await page.mouse.up({ button: "right" });
  await snap("mine");
  await page.mouse.down();
  await game
    .locator("#hud")
    .filter({ hasText: /2[0-3] \/ 24|1\d \/ 24/ })
    .waitFor();
  await page.mouse.up();
  await page.keyboard.press("Tab");
  await game.getByText("Belt map", { exact: true }).waitFor();
  await snap("map");
  const worlds=game.locator("div.map button");
  assert.equal(await worlds.count(),12);
  for (const [destination,guardian] of [["Rimefall","Whiteout"],["Honeydeep","Queen Vesper"],["Ossuary","The Sexton"]]){
    const choice=worlds.filter({hasText:destination});
    assert.match(await choice.textContent(),new RegExp(guardian,"i"));
    await choice.click();
    await game.locator("main.map p").filter({hasText:"Choose waypoint"}).filter({hasText:destination}).waitFor();
  }
  console.log("All 3 outer waypoints selected in the served game");
  await game.getByText("Resume").click();
  await game.locator("main.off").waitFor({ state: "attached" });
  await page.keyboard.press("Escape");
  await game.getByText("Paused").waitFor();
  assert.deepEqual(errors, []);
  console.log("PASS", b.version());
} finally {
  await b.close();
}
