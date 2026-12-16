import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const dir = "release/feel";
mkdirSync(dir, { recursive: true });
try {
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  p.setDefaultTimeout(130000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 240));
  });
  await p.addInitScript(() =>
    localStorage.setItem(
      "sporefall-prefs",
      JSON.stringify({ Quality: 0, "Story scenes": false }),
    ),
  );
  await p.goto((process.env.BASE || "http://127.0.0.1:5182") + "/?qa#capture");
  await p.getByText("Start contract").click();
  await p.getByText("Begin descent").click();
  await p.locator("main.off").waitFor({ state: "attached" });
  assert(await p.evaluate(() => document.pointerLockElement?.id === "game"));
  const qa = (c) => p.evaluate((c) => window.qa(c), c),
    step = (n) => qa("cut:" + n),
    reset = () => step("reset"),
    tap = async () => {
      await p.mouse.down();
      await p.mouse.up();
    };
  async function shot(name) {
    await p.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    await p.screenshot({ path: dir + "/" + name + ".jpg", quality: 91 });
  }
  const measurements = [];
  for (let i = 0; i < 12; i++) {
    await reset();
    await tap();
    assert.equal((await step(1)).shots, 1);
    await p.keyboard.press("r");
    let s = await step(64);
    assert(s.reload > 0 && s.reload < 0.12);
    await tap();
    s = await step(10);
    measurements.push([i, s.shots, s.ammo]);
    assert.equal(s.shots, 2);
    assert.equal((await step(35)).feel.kick, 0);
  }
  console.log("Queued reload taps", measurements);
  await reset();
  await tap();
  await step(1);
  await p.keyboard.press("r");
  await step(20);
  await tap();
  assert.equal((await step(66)).shots, 1, "early tap persisted too long");
  await reset();
  await p.keyboard.press("Space");
  const fall = await step(42);
  assert(fall.alt > 0 && fall.vy < 0);
  await p.keyboard.press("Space");
  const jumped = await step(7);
  assert(jumped.vy > 0 && jumped.alt > 0);
  console.log("Jump buffered", jumped.vy);
  await reset();
  await qa("feelWall");
  await p.keyboard.down("w");
  const stopped = await step(20);
  const later = await step(24);
  await p.keyboard.up("w");
  console.log("Blocked movement", later.feel.distance - stopped.feel.distance);
  assert(later.feel.distance - stopped.feel.distance < 0.002);
  await reset();
  await qa("feelChannel");
  await p.keyboard.down("e");
  const start = await step(10);
  await p.mouse.down();
  const firing = await step(9);
  await p.mouse.up();
  await p.keyboard.up("e");
  console.log("Channel", start.hold, firing.hold, firing.shots);
  assert(start.hold > 0 && firing.hold > start.hold && firing.shots > 0);
  assert.equal((await step(1)).hold, 0);
  await reset();
  const tips = [];
  for (const fov of [50, 85, 65]) {
    await qa("feelFov:" + fov);
    await step(1);
    await shot("fov" + fov);
    const s = await qa("viewStats");
    assert.equal(s.lens, 65);
    assert.equal(s.worldFov, fov);
    tips.push(s.tip);
  }
  assert(
    tips.every((a) => Math.hypot(a[0] - tips[0][0], a[1] - tips[0][1]) < 0.05),
  );
  console.log("FOV sweep", tips);
  const session = await p.context().newCDPSession(p);
  for (const hz of [60, 30, 15, 8]) {
    await p.mouse.move(310, 180);
    const a = await reset();
    const travel = await p.evaluate(() => {
      window.dx = 0;
      window.onbench = (e) => (window.dx += e.movementX);
      window.addEventListener("mousemove", window.onbench);
      return document.pointerLockElement?.id;
    });
    assert.equal(travel, "game");
    for (let i = 0; i < 4; i++) {
      await session.send("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x: 330 + i * 20,
        y: 180,
      });
      await step(Math.round(60 / hz));
    }
    const dx = await p.evaluate(() => {
      window.removeEventListener("mousemove", window.onbench);
      return window.dx;
    });
    const s = await step(0);
    const yaw = ({
      feel: {
        direction: [x, , z],
      },
    }) => Math.atan2(x, -z);
    console.log("Pointer", hz, dx, yaw(s) - yaw(a));
    assert(dx === 80 && Math.abs(yaw(s) - yaw(a) - dx * 0.0022) < 0.0001);
  }
  for (const side of [-1, 1])
    for (const loss of [6, 32]) {
      await reset();
      await qa("feelHit:" + side + ":" + loss);
      for (let i = 0; i < 6; i++) {
        const s = await step(1);
        assert.equal(s.recentHit.loss, loss);
        assert(s.feel.roll * side < 0);
        await shot("hit" + side + "-" + loss + "-" + i);
      }
      assert.equal((await step(56)).feel.roll, 0);
    }
  await reset();
  const one = await qa("contact");
  assert(one.feel.hit > 0 && one.feel.pop.length === 1);
  await p.mouse.down();
  const two = await step(8);
  await p.mouse.up();
  console.log("Burst", one.feel.pop, two.feel.pop);
  assert.equal(two.feel.pop.length, 1);
  assert(+two.feel.pop[0] > +one.feel.pop[0]);
  writeFileSync(dir + "/inputs.json", JSON.stringify({ tips, measurements }));
  await reset();
  await qa("feelReduced");
  await qa("feelHit:-1:32");
  const reduced = await step(2);
  assert.equal(reduced.feel.roll, 0);
  assert.equal(reduced.recentHit.loss, 32);
  await shot("reduced");
  assert.deepEqual(errors, []);
  console.log("PASS");
} finally {
  await b.close();
}
