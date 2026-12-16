import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
const dir = "release/front";
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const base = process.env.URL || process.env.BASE || "http://127.0.0.1:5182";
const errors = [];
try {
  for (const touch of [false, true]) {
    const p = await browser.newPage({
      hasTouch: touch,
      isMobile: touch,
      reducedMotion: "reduce",
      viewport: { width: touch ? 844 : 1280, height: touch ? 390 : 720 },
    });
    p.setDefaultTimeout(100000);
    p.on("pageerror", (e) => errors.push(e.message));
    const key = (k) => p.keyboard.press(k);
    await p.goto(base);
    await p.locator("main.title").waitFor();
    await p.evaluate(() => document.fonts.ready);
    const capture = async (tag, w, h) => {
      await p.setViewportSize({ width: w, height: h });
      await p.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          ),
      );
      const data = await p.evaluate(() => {
        const panel = document.querySelector("main section"),
          prime = panel.querySelector(".prime");
        const bounds = (e) => e.getBoundingClientRect();
        if (panel.closest(".title")) {
          const label = prime.querySelector("span");
          const rail = panel.querySelector(".rootrail");
          if (getComputedStyle(label).color !== getComputedStyle(prime).color)
            throw new Error("Start contract label must inherit the dark button ink");
          if (bounds(rail).top < bounds(panel.querySelector("h3")).bottom)
            throw new Error("Menu filaments encroach on the subtitle");
          if (bounds(label).right > bounds(prime).left + bounds(prime).width * 0.7)
            throw new Error("Start contract label extends into the dark leaf tip");
        }
        const out = [...panel.querySelectorAll("button,select")].filter((b) => {
          const r = bounds(b);
          return (
            r.left < 0 ||
            r.right > innerWidth + 1 ||
            r.top < 0 ||
            r.bottom > innerHeight + 1 ||
            b.scrollWidth > b.clientWidth + 1
          );
        });
        return {
          width: panel.scrollWidth - panel.clientWidth,
          height: panel.scrollHeight - panel.clientHeight,
          out: out.map((b) => b.innerText),
          prime: bounds(prime).bottom,
          focus: prime === document.activeElement,
        };
      });
      console.log(tag, touch, w, h, data);
      await p.screenshot({
        path: dir + "/" + tag + "-" + w + (touch ? "-touch" : "") + ".jpg",
        quality: 90,
      });
      if (data.out.length || data.width > 1 || data.prime > h)
        errors.push({ tag, touch, w, h, data });
    };
    const sizes = touch
      ? [
          [844, 390],
          [667, 375],
          [640, 360],
        ]
      : [
          [1280, 720],
          [960, 540],
          [640, 360],
          [1920, 1080],
        ];
    for (const [w, h] of sizes) await capture("title", w, h);
    if (touch) await p.getByText("Start contract").tap();
    else await key("Enter");
    await p.locator("main.brief").waitFor();
    if (!touch)
      assert(
        await p
          .locator("button.prime")
          .evaluate((e) => e === document.activeElement),
      );
    for (const [w, h] of sizes) await capture("brief", w, h);
    const toggle = p.locator(".lesson-choice button");
    await toggle.click();
    assert.equal(
      await p
        .locator(".lesson-choice em")
        .innerText()
        .then((s) => s.toLowerCase()),
      "off",
    );
    await key("Escape");
    await p.locator("main.title").waitFor();
    await p.getByRole("button", { name: "Settings" }).click();
    await p.getByLabel("Bloom").click();
    await p.reload();
    await p.getByRole("button", { name: "Settings" }).click();
    assert(!(await p.getByLabel("Bloom").isChecked()));
    await p.setViewportSize({width:640,height:360});
    const snap = name=>p.screenshot({path:dir+"/"+(touch?"touch-":"desktop-")+name+".jpg",quality:90});
    await p.locator(".settings-scroll").waitFor();
    await snap("options");
    const motion=p.getByLabel("Reduced motion",{exact:true});
    await motion.check();
    for (const name of ["Bob","Shake"]) {
      const input = p.getByLabel(new RegExp("^"+name,"i"));
      assert(await input.isDisabled());
      assert(!await input.isChecked());
    }
    await p.getByLabel("Bob",{exact:true}).scrollIntoViewIfNeeded();
    await snap("motion");
    await motion.uncheck();
    await p.locator("main.settings .grid").evaluate(e=>e.scrollTo(0,0));
    await p.locator(".settings-scroll").click();
    await p.waitForFunction(()=>document.querySelector(".settings .grid").scrollTop>0);
    if(!touch){
      await p.getByText("Keyboard controls",{exact:true}).click();
      const button=p.getByText("Back to settings",{exact:true});
      assert(await button.evaluate(b=>b.getBoundingClientRect().bottom<=innerHeight));
      await snap("bindings");
      await button.click();
    }
    await p.getByText("Done",{exact:true}).click();
    await p.getByText("How to play",{exact:true}).click();
    const content = p.locator("main.help section");
    assert.match(await content.locator("p").nth(1).innerText(),touch?/Hold Mine/:/Hold RMB/);
    const back=p.getByRole("button",{name:"Back",exact:true});
    const visible=()=>back.evaluate(b=>{
      const r=b.getBoundingClientRect();
      return r.top>=0 && r.bottom<=innerHeight && document.elementFromPoint(r.x+10,r.y+10)===b;
    });
    assert(await visible());
    await snap("guide");
    await content.evaluate(s=>s.scrollTo(0,s.scrollHeight));
    assert(await visible());
    assert(await content.locator(".region strong").evaluateAll(rows=>rows.length===3 && rows.every(r=>getComputedStyle(r).display==="block")));
    await snap("regions");
    await back.click();
    await p.locator("main.title").waitFor();
    await p.close();
  }
  assert.deepEqual(errors, []);
  console.log(
    "14 title and briefing layouts, Enter focus, tutorial state and setting persistence passed",
  );
} finally {
  await browser.close();
}
