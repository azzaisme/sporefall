import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 960, height: 600 } });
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
  await p.addInitScript(() => {
    const Base = window.Audio;
    window.Audio = class extends Base {
      constructor(...args) {
        super(...args);
        window.pipTrack = this;
      }
    };
  });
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
  const key = (k) => p.keyboard.press(k);
  const move = (n) => qa("move:" + n);
  const photo = async (name) => {
    if (!process.env.FAST) await snap(name);
  };
  await qa("still");
  await p.waitForFunction(() => window.pipTrack?.currentTime > 0);
  await photo("comms");
  await key("Escape");
  await p.getByText("Radio log").click();
  await p.getByText(/Wait. Listen/).waitFor();
  assert.ok(await p.evaluate(() => window.pipTrack.paused));
  await p.getByText("Back", { exact: true }).click();
  await p.getByText("Resume", { exact: true }).click();
  await p.locator("main.off").waitFor({ state: "attached" });
  await p.keyboard.down("w");
  await key("c");
  const s = await move(10);
  assert.ok(s.slide > 0 && s.speed > 13 && s.low > 0.9 && s.mined === 1);
  await photo("slide");
  await key("Space");
  const v = await move(20);
  assert.ok(v.alt > 2 && v.carry && v.speed > 14 && !v.slide);
  await photo("vault");
  await p.keyboard.up("w");
  await qa("slamTargets");
  await key("c");
  assert.ok((await move(2)).dive);
  const hit = await move(10);
  console.log("slam", hit.shock, hit.targets);
  assert.ok(
    hit.shock > 0 &&
      hit.rebound > 0 &&
      hit.targets[0][0] < 100 &&
      hit.targets[0][1] > 0 &&
      hit.targets[1][0] === 100,
  );
  await photo("slam");
  await key("Space");
  const up = await move(10);
  assert.ok(up.vy > 8 && up.alt > 1.6);
  await key("c");
  assert.ok(!(await move(1)).dive);
  await qa("radioDemo");
  await p.waitForFunction(
    () =>
      window.pipTrack.src.endsWith("/first.mp3") &&
      window.pipTrack.currentTime > 0,
  );
  await photo("rebound");
  await key("Escape");
  await p.getByText("Radio log").click();
  await p.getByText(/kettle/).waitFor();
  console.log(
    "Slide, vault, impact radius, rebound, cooldown, voice and log passed",
  );
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
