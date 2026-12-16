import {inspectGeometry} from "./audit-geometry.mjs";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const helper = process.argv.includes("--opengame")
  ? await import("./.agents/skills/opengame-scene-audit/helpers/scene-audit.js")
  : null;
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
});
try {
  const p = await b.newPage({ viewport: { width: 840, height: 540 } });
  const errors = [];
  // Keep the geometry walk independent of the machine's default preset.
  await p.addInitScript(()=>localStorage.setItem("sporefall-prefs",JSON.stringify({Quality:0})));
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto((process.env.BASE || "http://localhost:5182") + "/?qa#capture", {
    timeout: 90000,
  });
  for (const seed of ["VANTA-07", "MICA", "FOXGLOVE"]) {
  if(seed!=="VANTA-07")await p.evaluate(k=>window.qa("auditSeed:"+k),seed)
  const worlds = await p.evaluate(() => window.qa("sceneAudit"));
  assert.equal(worlds.length, 12);
  const geometry=await p.evaluate(inspectGeometry);
  console.log("Mesh inspection",geometry);
  assert.deepEqual(geometry.issues,[]);
  assert.equal(geometry.counts.missing,0);
  assert.equal(geometry.counts.unblockedTall,0);
  console.log(
    "Retry times (ms)",
    await p.evaluate(() => window.qa("retryAudit")),
  );
  assert.deepEqual(await p.evaluate(() => window.qa("sceneAudit")), worlds);
  const routes=await p.evaluate(()=>window.qa("routeAudit"))
  assert.deepEqual(routes,worlds.map(w=>w.anchors.length))
  console.log("Seed",seed,"solids",worlds.reduce((sum,w)=>sum+w.solids.length,0),"routes",routes.reduce((a,b)=>a+b,0))
  let ok = true;
  for (const { id, r, solids, anchors } of worlds) {
    const distance = (a, b) => r * Math.hypot(...a.map((x, i) => x - b[i]));
    assert.ok(solids.length >= 15 && anchors.length >= 5);
    const problems = [];
    const parts = solids.map(
      ({ kind, n, radius, height, offset, blocked }, i) => {
        if (
          !Number.isFinite(blocked) ||
          blocked < radius + 0.37 ||
          Math.abs(offset) > 0.12
        )
          problems.push(["blocked", i, blocked]);
        if (distance(n, [0, 1, 0]) < radius + 1) problems.push(["landing", i]);
        for (const other of solids.slice(i + 1))
          if (distance(n, other.n) < radius + other.radius - 0.05)
            problems.push(["overlap", i, solids.indexOf(other)]);
        for (const a of anchors)
          if (distance(n, a.n) < radius + 0.4) problems.push([a.kind, i]);
        // Local tangent-plane proxies for roots and rocks. Check curved distances separately.
        const x = Math.atan2(n[0], n[2]) * r,
          z = Math.asin(n[1]) * r;
        return {
          id: kind + i,
          min: [x - radius, offset, z - radius],
          max: [x + radius, offset + height, z + radius],
          solid: true,
          collider: true,
          prop: kind === "trunk",
        };
      },
    );
    console.log(id, solids.length, anchors.length, problems);
    ok &&= !problems.length;
    if (!helper) continue;
    const report = helper.runSceneAudit(
      { parts, groundY: 0 },
      {
        notApplicable: {
          stairs: "radial ground without stairs",
          interpenetration: "checked by spherical chord distance above",
        },
      },
    );
    if (!report.ok || !id) console.log(helper.formatReport(report));
    ok &&= report.ok && !problems.length;
  }
  assert.deepEqual(errors, []);
  assert.ok(ok);
  }
} finally {
  await b.close();
}
