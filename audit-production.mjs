import { chromium } from "@playwright/test";
import { readFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  headless:!process.env.MESA,
  args: process.env.MESA?["--use-gl=angle","--use-angle=gl","--ignore-gpu-blocklist","--no-sandbox","--disable-background-timer-throttling","--disable-renderer-backgrounding"]:[
    "--no-sandbox",
    "--enable-unsafe-swiftshader",
    "--autoplay-policy=user-gesture-required",
  ],
});
const url = process.env.URL || "http://127.0.0.1:5182/dist/";
const folder = "release/verification";
mkdirSync(folder, { recursive: true });
try {
  const p = await b.newPage({
    viewport: { width: 1280, height: 720 },
    serviceWorkers: "block",
  });
  p.setDefaultTimeout(180000);
  const cd = await p.context().newCDPSession(p);
  await cd.send("Network.enable");
  await cd.send("Network.setCacheDisabled", { cacheDisabled: true });
  const errors = [],
    bodies = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text().slice(0, 180));
  });
  p.on("response", (res) => {
    if (!res.ok()) errors.push([res.status(), res.url()]);
    if (res.url().startsWith(url))
      bodies.push(
        res
          .body()
          .then((buf) => ({
            name:
              decodeURIComponent(res.url().slice(url.length)) || "index.html",
            buf,
          }))
          .catch((e) => {
            errors.push(e.message);
          }),
      );
  });
  const shot = async (name) =>
    p.screenshot({ path: folder + "/" + name + ".jpg", quality: 91 });
  const click = (name) => p.getByRole("button", { name }).first().click();
  const start = Date.now();
  await p.addInitScript(()=>localStorage.setItem("sporefall-prefs",JSON.stringify({Quality:0,"Adaptive resolution":false})))
  await p.goto(url);
  await click("Start contract");
  console.log("Menu", Date.now() - start);
  await p.evaluate(()=>{
    window.loadSteps=[];
    new MutationObserver(()=>{
      const bar=document.querySelector("main.descent progress");
      if(bar && window.loadSteps.at(-1)!==bar.value)window.loadSteps.push(bar.value);
    }).observe(document.querySelector("main"),{childList:true,subtree:true,attributes:true,attributeFilter:["value"]});
  });
  await click("Begin descent");
  await p.locator("main.opening").waitFor({ state: "attached" });
  const steps=await p.evaluate(()=>window.loadSteps);
  console.log("Descent progress",steps);
  assert.deepEqual(steps,Array.from({length:13},(_,i)=>i));
  await p.keyboard.press("Space");
  await p.locator("main.off").waitFor({ state: "attached" });
  await p.waitForTimeout(1000);
  await shot("play");
  console.log(
    "Control",
    Date.now() - start,
    await p.locator("#hud").innerText(),
  );
  assert.equal(await p.evaluate(() => typeof window.qa), "undefined");
  await p.locator(".tutorial[data-step=crystal]").waitFor();
  const hash = (buf) => createHash("sha256").update(buf).digest("hex");
  const receipt = await Promise.all(bodies);
  const verify = (rows) => {
    assert(rows.length > 4);
    for (const { name, buf } of rows)
      assert.equal(hash(buf), hash(readFileSync("dist/" + name)), name);
  };
  assert.throws(
    () =>
      verify([{ name: "index.html", buf: Buffer.from("stale") }, ...receipt]),
    /index.html/,
  );
  verify(receipt);
  console.log(
    "Received",
    receipt.length,
    "matching files. Stale index rejected.",
    receipt
      .filter((a) => a.name.endsWith(".js"))
      .map((a) => [a.name, hash(a.buf)]),
  );
  // Check compact response prompts against the same running production session.
  await p.setViewportSize({width: 640, height: 360});
  await p.mouse.down();
  await p
    .locator("#hud .br")
    .filter({ hasText: /2[0-3] \/ 24|1\d \/ 24/ })
    .waitFor();
  await p.mouse.up();
  await shot("action");
  await p.keyboard.press("r");
  await p
    .locator("#hud .br")
    .filter({ hasText: /Reloading/i })
    .waitFor();
  await shot("cycle");
  await p
    .locator("#hud .br")
    .filter({ hasText: /24 \/ 24/ })
    .waitFor();
  await p.keyboard.press("p");
  await click("Skip tutorial");
  await p.locator("#hud .obj:not(.tutorial)").waitFor();
  await shot("skip");
  await p.keyboard.press("p");
  await click("Restart");
  console.log("Restart", await p.locator("main").innerText());
  await p.locator("main.confirm button").first().click();
  await p.locator("#hud .obj:not(.tutorial)").waitFor();
  await shot("retry");
  const all=await Promise.all(bodies);
  verify(all);
  console.log("Verified",all.length,"responses through retry");
  assert.deepEqual(errors, []);
  console.log("Production first play, shot, reload, skip and retry passed");
} finally {
  await b.close();
}
