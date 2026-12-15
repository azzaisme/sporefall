import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text().slice(0, 200));
  });
  p.setDefaultTimeout(120000);
  await p.addInitScript(() => localStorage.setItem("sporefall-crew", "[0]"));
  await p.goto((process.env.BASE || "http://localhost:5182") + "/?qa#capture");
  await p.getByRole("button", { name: "Crew archive" }).click();
  await p.keyboard.press("Escape");
  await p.getByText("Start contract").click();
  await p.getByText("Begin descent").click();
  await p.locator("main.off").waitFor({ state: "attached" });
  const step = (n) => p.evaluate((t) => window.qa("cut:" + t), n);
  const down = () => p.mouse.down({ button: "right" }),
    up = () => p.mouse.up({ button: "right" });
  const tap = async () => {
    await p.mouse.down();
    await p.mouse.up();
  };
  await step("reset");
  const qa = (cmd) => p.evaluate((c) => window.qa(c), cmd);
  const counts = await qa("routeAudit");
  assert.equal(counts.length, 12);
  console.log("Guided destinations", counts);
  await p.keyboard.press("f");
  assert.equal((await step(1)).route, "ore");
  await p.keyboard.press("f");
  const pad = await step(1);
  assert.equal(pad.route, "pad");
  assert.ok(pad.trail > 5);
  if (process.env.CAPTURE) {
    await qa("faceTrail");
    await p.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    await p.screenshot({ path: "release/route.jpg", quality: 95 });
  }
  await p.keyboard.press("f");
  assert.equal((await step(1)).route, "terminal");
  await p.keyboard.press("Tab");
  await p.getByRole("button", { name: /Marrow Knot/ }).click();
  await p.getByRole("button", { name: "Resume" }).click();
  await p.locator("main.off").waitFor({ state: "attached" });
  const waypoint = await step(1);
  assert.equal(waypoint.route, "pad");
  assert.match(waypoint.routeName, /Launch · /);
  assert.equal((await step(550)).route, undefined);
  await step("reset");
  await down();
  await step(29);
  if (process.env.CAPTURE)
    await p.screenshot({ path: "release/precision.jpg", quality: 95 });
  await tap();
  await up();
  const hit = await step(1);
  console.log(hit.cleanCuts, hit.shield, hit.money, hit.shots, hit.mined);
  assert.equal(hit.cleanCuts, 1);
  assert.equal(hit.shield, 28);
  assert.equal(hit.money, 4);
  assert.equal(hit.mined, 1);
  assert.equal(hit.shots, 0);
  assert.equal(hit.ammo, 24);
  for (const cover of [false, true]) {
    await step("reset");
    await down();
    await step(29);
    await step("ambush");
    if (cover) await step("cover");
    await tap();
    await up();
    const result = await step(1);
    const foes = result.burstTargets;
    console.log("Armour burst", cover, foes);
    assert.equal(result.cleanCuts, 1);
    assert.equal(result.shots, 0);
    assert.equal(foes.length, 5);
    assert.deepEqual(foes.slice(3), [
      [42, 0, false],
      [42, 0, false],
    ]);
    assert.equal(
      foes.filter(
        ([hp, mask, wind]) => hp === 162 && (mask === 1 || mask === 2) && !wind,
      ).length,
      cover ? 1 : 2,
    );
    assert.equal(
      foes.filter(([hp, mask, wind]) => hp === 180 && mask === 0 && wind)
        .length,
      cover ? 2 : 1,
    );
    if (process.env.CAPTURE && !cover) {
      await step(5);
      await p.screenshot({ path: "release/burst.jpg", quality: 95 });
    }
  }
  await step("reset");
  await down();
  await step(3);
  await tap();
  await step(26);
  await up();
  await down();
  await tap();
  const miss = await step(1);
  assert.equal(miss.cleanCuts, 0);
  assert.equal(miss.mined, 0);
  assert.equal(miss.shots, 0);
  const normal = await step(80);
  await up();
  assert.equal(normal.mined, 1);
  assert.equal(normal.cleanCuts, 0);
  assert.deepEqual(errors, []);
  console.log(
    "Timed cut, release, miss, retry lock and ordinary mining passed",
  );
} finally {
  await b.close();
}
