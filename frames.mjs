import { chromium } from "@playwright/test";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.setDefaultTimeout(120000);
  await page.addInitScript(() =>
    localStorage.setItem("sporefall-prefs", JSON.stringify({ Quality: 0 })),
  );
  await page.goto(
    (process.env.BASE || "http://localhost:5173") + "/?qa#capture",
  );
  await page.getByText("Start contract").click();
  await page.getByText("Begin descent").click();
  await page.locator("main.off").waitFor({ state: "attached" });
  await page.evaluate(() => window.qa("contact"));
  const samples = [];
  for (let k = 0; k < 7; k++) {
    const start = performance.now();
    await page.evaluate(() => window.qa("still"));
    await page.waitForTimeout(250);
    await page.screenshot({
      type: "jpeg",
      quality: 90,
      path: k === 6 ? "../low" + (process.env.TAG || "") + ".jpg" : undefined,
    });
    samples.push(Math.round(performance.now() - start));
  }
  console.log(
    "Capture times in ms",
    samples,
    "steady median",
    samples.slice(2).sort((a, b) => a - b)[2],
  );
} finally {
  await browser.close();
}
