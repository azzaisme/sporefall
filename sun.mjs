import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  p.setDefaultTimeout(90000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error" || m.text().includes("shader failed"))
      errors.push(m.text().slice(0, 700));
  });
  await p.addInitScript(
    (q) =>
      localStorage.getItem("sporefall-prefs") ||
      localStorage.setItem(
        "sporefall-prefs",
        JSON.stringify({
          Quality: q === 3 ? 2 : q,
          "Adaptive resolution": false,
        }),
      ),
    +(process.env.Q || 2),
  );
  await p.goto((process.env.BASE || "http://localhost:5182") + "/?qa#capture");
  const button = (name) => p.getByRole("button", { name });
  await button("Settings").click();
  const ultra = process.env.Q === "3";
  const quality = p.getByRole("combobox", { name: "Quality" });
  if (ultra) await quality.selectOption({ label: "Ultra High" });
  const toggle = p.getByRole("checkbox", { name: "Sun shafts" });
  assert.equal(await toggle.isChecked(), true);
  await toggle.uncheck();
  await p.reload();
  await button("Settings").click();
  assert.equal(await toggle.isChecked(), false);
  if (ultra) assert.equal(await quality.inputValue(), "Ultra High");
  await toggle.check();
  await button("Done").click();
  for (const name of ["Start contract", "Begin descent"])
    await button(name).click();
  await p.locator("main.off").waitFor({ state: "attached" });
  const frame = async (mode, on) => {
    const stats = await p.evaluate(async (mode) => {
      window.qa("sun:" + mode);
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
      const { width, height } = document.querySelector("#game");
      return { ...window.qa("sunStats"), w: width, h: height };
    }, mode);
    assert.equal(stats.active, on, mode);
    assert.equal(stats.mask, stats.rays);
    assert.equal(stats.rays, stats.composite);
    if (on) {
      assert.equal(stats.width, Math.ceil(stats.w / (ultra ? 2 : 4)));
      assert.equal(stats.height, Math.ceil(stats.h / (ultra ? 2 : 4)));
    }
    console.log(mode, stats.active, stats.mask, stats.width, stats.height);
    return stats;
  };
  // Probe sky beyond the left and right edges of the moving rock. Compare
  // the same sky pixels so the unscattered corona cancels out.
  const shot = async (mode) => {
    const png = await p.screenshot(
      process.env.CAPTURE ? { path: "release/sun-" + mode + ".png" } : {},
    );
    return p.evaluate(async (encoded) => {
      const bitmap = await createImageBitmap(
        await (await fetch("data:image/png;base64," + encoded)).blob(),
      );
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(bitmap, 0, 0);
      function red(x) {
        const data = ctx.getImageData(x, 181, 18, 32).data;
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) sum += data[i];
        return sum / (18 * 32);
      }
      return { left: red(600), right: red(840), rim: red(680), face: red(715) };
    }, png.toString("base64"));
  };
  const clear = await frame("clear", true);
  assert.equal(clear.sun.strength, 0.52);
  if (ultra) assert.deepEqual([clear.w, clear.h], [1440, 810]);
  if ((process.env.Q || "2") === "2")
    assert.deepEqual([clear.w, clear.h], [1200, 675]);
  const sky = await shot("clear");
  await frame("2", true);
  const edge = await shot("edge");
  await frame("0.65", true);
  const partial = await shot("partial");
  const blocked = await frame("0", true);
  const total = await shot("covered");
  for (const mode of ["0.65:off", "away", "outside"]) {
    const inactive = await frame(mode, false);
    assert.equal(inactive.mask, blocked.mask);
    if (mode === "0.65:off") {
      const off = await shot("disabled");
      console.log({ sky, edge, partial, total, off });
      assert.ok(
        partial.face < 16 && off.face < 16,
        "backlit rock stays near black",
      );
      assert.ok(partial.left > off.left + 35 && partial.rim > off.rim + 5);
      assert.ok(Math.abs(partial.right - off.right) < 5);
    }
  }
  assert.ok(edge.right < sky.right - 20 && Math.abs(edge.left - sky.left) < 5);
  assert.ok(total.left < partial.left - 10);
  const planet = await frame("planet", false);
  assert.equal(planet.mask, blocked.mask);
  await shot("planet");
  await p.setViewportSize({ width: 817, height: 463 });
  const resized = await frame("clear", true);
  assert.ok(resized.mask > blocked.mask && resized.width !== clear.width);
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
