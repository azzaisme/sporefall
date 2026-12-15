import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { assessEvidence } from "./.agents/skills/opengame-verification/helpers/browser-evidence.mjs";

const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const dir = "release/first-person" + (process.env.REDUCED ? "-reduced" : "");
mkdirSync(dir, { recursive: true });
const report = [],
  errors = [];
const check = (data, i) => {
  assert.equal(data.state, "play");
  assert.equal(data.gun, i);
  assert.deepEqual(data.active, [i]);
  assert(
    data.hp > 0 && data.vertices > 500 && data.near > 0.045 && !data.clipped,
  );
};
try {
  const p = await b.newPage({ viewport: { width: 800, height: 450 } });
  p.setDefaultTimeout(150000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text().slice(0, 190));
  });
  await p.addInitScript(
    (reduced) =>
      localStorage.setItem(
        "sporefall-prefs",
        JSON.stringify({ Quality: 0, "Reduced motion": reduced }),
      ),
    !!process.env.REDUCED,
  );
  await p.goto((process.env.BASE || "http://127.0.0.1:5182") + "/?qa#capture");
  const qa = (cmd) => p.evaluate((c) => window.qa(c), cmd),
    key = (k) => p.keyboard.press(k);
  const click = (name) => p.getByRole("button", { name }).first().click();
  const resume = () => p.locator("main.off").waitFor({ state: "attached" });
  const frame = async (i, tag, ticks = 1, snap = true) => {
    const state = await p.evaluate(async (n) => {
      window.qa("cut:" + n);
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
      return window.qa("viewStats");
    }, ticks);
    if (state.clipped) console.error("Clipped", tag, state);
    check(state, i);
    assert.equal(await p.locator("#hud .slot.selected").count(), 1);
    assert(
      (await p.locator("#hud .br").innerText())
        .toLowerCase()
        .includes(state.name.toLowerCase()),
    );
    report.push({ tag, ...state });
    if (snap)
      await p.screenshot({
        path: dir + "/" + i + "-" + tag + ".jpg",
        quality: 91,
      });
    console.log(
      i,
      tag,
      state.vertices,
      state.near.toFixed(3),
      state.ammo,
      state.reload.toFixed(2),
    );
    return state;
  };
  await click("Start contract");
  await click("Skip tutorial");
  await click("Begin descent");
  await resume();
  await qa("cut:reset");
  const first = await frame(0, "start", 0);
  assert.throws(() => check({ ...first, active: [] }, 0));
  assert.throws(() => check({ ...first, active: [0, 1] }, 0));
  assert.throws(() => check({ ...first, clipped: 1 }, 0));
  await key("3");
  assert.equal((await qa("viewStats")).gun, 0);
  const before = await qa("cut:0");
  await p.keyboard.down("w");
  const after = await qa("cut:12");
  await p.keyboard.up("w");
  const times = await p.evaluate(async () => {
    const ms = [];
    let last = performance.now();
    for (let j = 0; j < 5; j++) {
      window.qa("still");
      await new Promise((r) => requestAnimationFrame(r));
      const now = performance.now();
      ms.push(now - last);
      last = now;
    }
    return ms;
  });
  const evidence = {
    before: before.position,
    after: after.position,
    framesMs: times,
    pageErrors: errors,
  };
  const criteria = { movementMin: 0.4, frameP95MsMax: 30000 };
  assert(!assessEvidence({ ...evidence, after: before.position }, criteria).ok);
  assert(!assessEvidence({ ...evidence, framesMs: [32000] }, criteria).ok);
  const movement = assessEvidence(evidence, criteria);
  console.log("Real keyboard movement", movement);
  assert(movement.ok);
  await qa("cut:reset");
  const funded = await qa("fundShop");
  assert.equal(funded.money, 325);
  await click("Scatter Drill");
  await click("Arc Driver");
  await click("Thorn Choir");
  await click("Rift Loom");
  await click("Resume");
  await resume();
  for (const i of [4, 3, 2, 1, 0]) {
    await key(String(i + 1));
    const idle = await frame(i, "idle", 40);
    assert.deepEqual(
      (await frame(i, "rest", 30, false)).transform,
      idle.transform,
    );
    await p.mouse.down();
    const action = await frame(i, "action", 1);
    await p.mouse.up();
    assert.equal(action.ammo, idle.ammo - 1);
    await qa("cut:32");
    await key("r");
    const begin = await frame(i, "begin", 1, false);
    assert(begin.reload > 0);
    const stride = Math.floor((begin.reload * 60) / 4);
    for (const tag of ["early", "middle", "late"])
      assert((await frame(i, tag, stride)).reload > 0);
    const end = await frame(i, "end", stride + 5, false);
    assert.equal(end.ammo, idle.ammo);
    assert.equal(end.reload, 0);
    assert.deepEqual(end.transform, idle.transform);
    await p.setViewportSize({ width: 640, height: 480 });
    await frame(i, "standard");
    await p.setViewportSize({ width: 844, height: 390 });
    await frame(i, "wide");
    await p.setViewportSize({ width: 800, height: 450 });
  }
  await qa("flight");
  await qa("still");
  await p.waitForFunction(() => window.qa("viewStats").active.length === 0);
  assert((await qa("info")).flight > 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS",
    report.length,
    "views, 5 loadouts, 5 negative controls, flight hidden",
  );
} finally {
  writeFileSync(
    dir + "/report.json",
    JSON.stringify({ report, errors }, null, 2),
  );
  await b.close();
}
