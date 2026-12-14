import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const page = await browser.newPage();
  await page.goto((process.env.BASE || "http://localhost:5173") + "/audio.ts");
  const levels = await page.evaluate(async () => {
    const offline = new OfflineAudioContext(1, 44100 * 12, 44100);
    // Keep the game's normal graph, route its output to a deterministic offline buffer.
    window.AudioContext = class {
      constructor() {
        return new Proxy(offline, {
          get(target, name) {
            if (name === "resume") return () => {};
            if (name === "state") return "running"; // The scheduler normally runs between audio frames.
            const value = Reflect.get(target, name);
            return typeof value === "function" ? value.bind(target) : value;
          },
        });
      }
    };
    const music = await import("/audio.ts");
    await music.sound();
    for (let i = 1; i < 120; i++) {
      const second = i / 10;
      offline.suspend(second).then(() => {
        if (second >= 10) music.prefs.Music = 0;
        music.scoreMusic(
          Math.floor(second / 3),
          second >= 8 ? -1 : Math.floor(second / 2),
        );
        if (i === 40) music.flourish();
        if (second >= 10) music.scoreMusic(3, 3);
        offline.resume();
      });
    }
    const samples = (await offline.startRendering()).getChannelData(0);
    return Array.from({ length: 12 }, (_, i) =>
      samples
        .subarray(i * 44100, (i + 1) * 44100)
        .reduce((m, x) => Math.max(m, Math.abs(x)), 0),
    );
  });
  console.log("One-second peaks", levels.map((x) => x.toFixed(4)).join(" "));
  assert.ok(levels.slice(0, 8).every((x) => x > 0.01 && x < 1));
  assert.ok(levels.slice(9).every((x) => x < 0.001));
} finally {
  await browser.close();
}
