import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 1120, height: 680 } });
  p.setDefaultTimeout(90000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const qa = (cmd) => p.evaluate((cmd) => window.qa(cmd), cmd);
  const click = (name) => p.getByRole("button", { name }).click();
  const shot = async (name) => {
    if (process.env.CAPTURE)
      await p.screenshot({
        path: "release/story-" + name + ".jpg",
        quality: 92,
      });
  };
  await p.addInitScript(() =>
    localStorage.setItem(
      "sporefall-prefs",
      JSON.stringify({ Quality: 0, Voice: 0, Subtitles: false }),
    ),
  );
  await p.goto((process.env.BASE || "http://localhost:5182") + "/?qa#capture");
  await click("Start contract");
  await p.locator("#diff").selectOption({ index: 1 });
  await shot("brief");
  const ready = () => p.locator("main.off").waitFor({ state: "attached" });
  await click("Begin descent");
  await ready();
  await qa("winch");
  await shot("winch");
  await click("Step away");
  await ready();
  assert.equal((await qa("info")).lift, null);
  for (const [route, linked, seconds, reply] of [
    ["cut", false, 47, /stays dark/],
    ["bypass", true, 51, /empty ship/],
    ["bypass", false, 59, /holding the door/],
  ]) {
    if (linked) await p.setViewportSize({ width: 844, height: 390 });
    const s = await qa(linked ? "winch:linked" : "winch");
    assert.equal(s.state, "lift");
    assert.equal(s.lift, null);
    if (linked) await shot("linked");
    const btn = p.getByRole("button", {
      name: route === "cut" ? /Cut the roots/ : /Bypass the roots/,
    });
    assert.match(await btn.innerText(), new RegExp(seconds + "s", "i"));
    await btn.click();
    await ready();
    const after = await qa("info");
    assert.equal(after.lift, route);
    assert.equal(after.liftTime, seconds);
    assert.equal(after.calibrated, linked ? 2 : 0);
    const loss = !linked && route === "bypass";
    const end = await qa(loss ? "liftLoss" : "liftEnd");
    assert.equal(end.aboard, 47);
    assert.match(await p.locator("main").innerText(), reply);
    await shot(loss ? "loss" : route);
    console.log(route, seconds, end.aboard, loss ? "lost suit" : "boarded");
    await p.setViewportSize({ width: 1120, height: 680 });
    await click("Retry");
    await ready();
    assert.equal((await qa("info")).lift, null);
  }
  await qa("winch");
  await click("Step away");
  await ready();
  await p.keyboard.press("Escape");
  await click("Radio log");
  const log = await p.locator("main").innerText();
  assert.match(log, /empty ship/);
  assert.match(log, /stays dark/);
  assert.match(log, /Cradle locator/);
  await shot("reports");
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
