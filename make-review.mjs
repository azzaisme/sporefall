import { cp, mkdir, copyFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
const target = "release/review";
await mkdir(target + "/shots", { recursive: true });
await cp("dist", target + "/game", { recursive: true });
await copyFile("comparison.html", target + "/index.html");
await copyFile("evidence/nodekeeper.jpg", target + "/shots/nodekeeper.jpg");
for (const view of ["start", "title", "contact", "flight", "arena"]) {
  await copyFile(
    "evidence/" + view + ".jpg",
    target + "/shots/" + view + ".jpg",
  );
  await copyFile(
    "evidence/before/" + view + ".jpg",
    target + "/shots/old-" + view + ".jpg",
  );
}
await copyFile("release/sporefall-itch.zip", target + "/sporefall-itch.zip");
execFileSync("zip", [
  "-q",
  "-r",
  "-FS",
  target + "/sporefall-source.zip",
  ".",
  "-x",
  ".env*",
  "*/.env*",
  ".elevenlabs/*",
  "*/.elevenlabs/*",
  "release/*",
  ".agents/*",
  "node_modules/*",
  ".git/*",
  "dist/*",
]);
console.log("Run python3 -m http.server 3000 --directory release/review");
