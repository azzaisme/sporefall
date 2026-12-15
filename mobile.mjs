import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  const errors = [];
  p.on("pageerror", (e) => {
    console.error(e);
    errors.push(e.message);
  });
  p.setDefaultTimeout(90000);
  await p.addInitScript(() => {
    localStorage.setItem(
      "sporefall-prefs",
      JSON.stringify({ Quality: 0, "FPS overlay": true }),
    );
    if (screen.orientation)
      Object.defineProperty(screen.orientation, "lock", {
        value: async (mode) => {
          window.requestedMode = mode;
          throw new Error("Orientation locked");
        },
      });
    Element.prototype.requestPointerLock = () => {
      throw Error("Unexpected pointer lock");
    };
  });
  await p.goto((process.env.BASE || "http://localhost:5182") + "/?qa#capture");
  const tap = (name) => p.getByRole("button", { name }).tap();
  const shot = async (name) => {
    if (process.env.CAPTURE)
      await p.screenshot({
        path: "release/mobile-" + name + ".jpg",
        quality: 91,
      });
  };
  await p.getByText("Start contract").waitFor();
  await shot("title");
  await tap("Settings");
  assert.equal(
    await p.getByRole("checkbox", { name: "Sun shafts" }).isChecked(),
    false,
  );
  await tap("Done");
  await tap("Start contract");
  await tap("Begin descent");
  await p.locator("#touchpad").waitFor();
  const step = (n) => p.evaluate((n) => window.qa("cut:" + n), n);
  const client = await p.context().newCDPSession(p);
  const send = (type, ...touchPoints) =>
    client.send("Input.dispatchTouchEvent", { type, touchPoints });
  const center = async (code, id) => {
    const box = await p.locator('[data-code="' + code + '"]').boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, id };
  };
  const action = (code) => p.locator('[data-code="' + code + '"]').tap();
  await step("reset");
  await p.locator(".tutorial[data-step=crystal]").waitFor({state:"attached"});
  assert.match(await p.locator("#hud .hint").innerText(), /Mine/);
  const horizontal = async () =>
    assert.equal(
      await p
        .locator("#fx")
        .evaluate((e) => e.width > e.height && e.clientWidth > e.clientHeight),
      true,
    );
  await horizontal();
  assert.equal(await p.evaluate(() => window.requestedMode), "landscape");
  await shot("fallback");
  await action("KeyG");
  assert.equal((await step(1)).pods,1);
  const initial = await step("reset");
  await send("touchStart", { x: 240, y: 520, id: 1 });
  await send("touchMove", { x: 210, y: 520, id: 1 });
  await send("touchEnd");
  assert.ok((await step(1)).cameraPitch < initial.cameraPitch);
  await action("Escape");
  await tap("Benchmark report");
  await shot("report");
  await tap("Back");
  await tap("Resume");
  await p.locator("#touchpad").waitFor();
  await action("KeyF");
  assert.equal((await step(1)).route, "ore");
  await action("Tab");
  await p.getByText("Belt map", { exact: true }).waitFor();
  await shot("map");
  await tap("Resume");
  await p.locator("#touchpad").waitFor();
  await p.setViewportSize({ width: 844, height: 390 });
  await step("reset");
  await horizontal();
  assert.doesNotMatch(await p.locator("#hud").innerText(),/sporefall/i);
  await shot("landscape");
  const mine = await center("Mine", 1),
    fire = await center("Fire", 2);
  await send("touchStart", mine);
  await step(29);
  await send("touchStart", mine, fire);
  const result = await step(1);
  console.log("Clean cuts", result.cleanCuts);
  assert.equal(result.cleanCuts, 1);
  await send("touchEnd");
  await step("reset");
  await action("Fire");
  assert.equal((await step(1)).shots, 1);
  const start = await step("reset");
  const left = { x: 94, y: 285, id: 1 },
    right = { x: 535, y: 147, id: 2 };
  await send("touchStart", left);
  await send("touchStart", left, right);
  await send("touchMove", { ...left, y: 210 }, { ...right, y: 191 });
  const moving = await step(12);
  console.log("Movement", moving.speed, moving.cameraPitch, start.cameraPitch);
  assert.ok(moving.speed > 0);
  assert.notEqual(moving.cameraPitch, start.cameraPitch);
  await send("touchCancel");
  assert.ok((await step(50)).speed < 0.1);
  await action("Space");
  assert.ok((await step(5)).alt > 0);
  await action("KeyQ");
  assert.ok((await step(1)).dash > 0);
  await action("Escape");
  await tap("Benchmark report");
  await p.getByLabel("Benchmark data").waitFor();
  await tap("Back");
  await tap("Resume");
  await p.locator("#touchpad").waitFor();
  assert.equal(await p.evaluate(() => !!document.pointerLockElement), false);
  assert.deepEqual(errors, []);
  console.log("Mobile input and menus passed");
} finally {
  await b.close();
}
