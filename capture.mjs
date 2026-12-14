import { chromium } from "@playwright/test";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const p = await b.newPage({
    viewport: {
      width: +process.env.W || 960,
      height: ((+process.env.W || 960) * 9) / 16,
    },
  });
  p.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning")
      console.log(m.text().slice(0, 900));
  });
  p.on("pageerror", console.error);
  p.setDefaultTimeout(60000);
  await p.goto((process.env.BASE || "http://localhost:5173") + "/?qa#capture");
  const qa = (cmd) => p.evaluate((s) => window.qa(s), cmd);
  async function snap(name) {
    await qa("still");
    await p.waitForTimeout(700);
    await p.screenshot({ path: "evidence/" + name + ".jpg", quality: 96 });
    console.log("captured", name);
  }
  await p.getByText("Start contract").waitFor();
  if (process.env.ALL) await snap("title");
  await p.getByText("Start contract").click();
  await p.locator("#diff").selectOption({ index: 0 });
  await p.getByText("Begin descent").click();
  await p.locator("main.off, main.pause").waitFor({ state: "attached" });
  if (await p.locator("main.pause").count())
    await p.getByText("Resume").click();
  await p.locator("main.off").waitFor({ state: "attached" });
  await snap("start");
  if (process.env.ALL) {
    for (let cmd of ["contact", "station", "flight", "arena", "defenders"]) {
      await qa(cmd);
      await snap(cmd);
      if (cmd == "station") {
        await p.getByText("Resume").click();
        await p.locator("main.off").waitFor({ state: "attached" });
      }
    }
  }
} finally {
  await b.close();
}
