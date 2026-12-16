import test from "node:test";
import assert from "node:assert/strict";
import {
  belt,
  Drive,
  canCounter,
  canSnap,
  path,
  score,
  random,
  channel,
  capacity,
  waves,
  prices,
} from "./rules.ts";
test("seed determinism and variation", () => {
  assert.deepEqual(belt("a"), belt("a"));
  assert.notDeepEqual(belt("a"), belt("b"));
  let a = random("1"),
    b = random("1");
  for (let i = 0; i < 100; i++) assert.equal(a(), b());
});
test("1000 belts • connected, reciprocal, clear and bounded", () => {
  for (let k = 0; k < 1000; k++) {
    let g = belt(String(k));
    assert.equal(g.length, 12);
    for (let [i, a] of g.entries()) {
      assert.ok(path(g, 0, i).length);
      if (i >= 3 && i < 6) assert.ok(path(g, i, 6).length <= 3);
      for (let [j, b] of g.entries())
        if (i != j) {
          let d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
          assert.ok(d - a.r - b.r > 40);
          if (a.links.includes(j)) {
            assert.ok(b.links.includes(i));
            assert.ok(d > 90 && d < 155);
          }
        }
    }
  }
});
test("channel interruption and restart", () => {
  assert.equal(channel(2, 0.1, false), 0);
  assert.equal(channel(0, 0.1, true), 0.1);
});
test("magazine rounds upward, all upgrades priced", () => {
  assert.equal(capacity(1, 1), 8);
  assert.equal(capacity(0, 2), 36);
  assert.equal(prices.length, 26);
  assert.ok(prices.flat().every((p) => p > 0));
});
test("encounters and elite", () => {
  assert.deepEqual(
    waves.map((w) => w.length),
    [2, 3, 3, 4],
  );
  assert.equal(waves[2].join("").split("4").length, 2);
});
test("victory bonus, time cap and defeat", () => {
  assert.equal(score(3, 5, 100, 60.8, true), 6390);
  assert.equal(score(0, 0, 0, 1500, true), 2000);
  assert.equal(score(1, 10, 5, 60, false), 1110);
});
test("three links trigger one bounded boost and a missed window loses progress", () => {
  const d = new Drive();
  d.link();
  d.tick(7);
  assert.equal(d.chain, 0);
  d.link();
  d.tick(6);
  d.link();
  d.tick(6);
  assert.ok(d.link());
  d.tick(3);
  assert.equal(d.link(), false);
  assert.equal(d.active, 3);
  d.tick(3);
  assert.equal(d.active, 0);
  assert.equal(d.chain, 0);
});
test("counter ends on impact and quick reload accepts only the highlighted interval", () => {
  assert.deepEqual([-0.01, 0, 0.02, 0.32, 0.33].map(canCounter), [
    false,
    false,
    true,
    true,
    false,
  ]);
  assert.deepEqual([0, 0.47, 0.48, 0.6, 0.72, 0.73, 1].map(canSnap), [
    false,
    false,
    true,
    true,
    true,
    false,
    false,
  ]);
});

import effects from "./effects.json" with { type: "json" };
import { createHash } from "node:crypto";
test("every playable effect and music state has a distinct encoded clip", () => {
  const names = [
    ...Object.keys(effects).filter((k) => k !== "knock"),
    "orbit",
    "flight",
    "swarm",
    "rescue",
  ];
  const hashes = new Set();
  for (const name of names) {
    const file = readFileSync(
      new URL("./public/sound/" + name + ".mp3", import.meta.url),
    );
    assert.ok(file.length > 1024, name);
    assert.equal(file.subarray(0, 3).toString(), "ID3");
    hashes.add(createHash("sha256").update(file).digest("hex"));
  }
  assert.equal(hashes.size, names.length);
});
import { opening, response, warning } from "./tactics.ts";
test("species have distinct vulnerability windows and the warning matches the cast", () => {
  const o = {
    i: 0,
    wind: 0.2,
    stage: 0,
    turn: 0,
    exposed: 0,
    stun: 0,
    volley: 0,
    interrupted: false,
    hp: 100,
    max: 100,
  };
  assert.equal(response(o, true, false).factor, 2);
  o.wind = 0;
  assert.equal(response(o, true, false).factor, 1);
  o.i = 1;
  o.volley = 2;
  assert.equal(response(o, true, false).interrupt, false);
  assert.equal(response(o, true, true).interrupt, true);
  o.i = 2;
  o.stage = 1.5;
  assert.ok(response(o, true, false).disrupt);
  o.interrupted = true;
  assert.equal(response(o, true, false).disrupt, false);
  o.i = 3;
  o.stage = 0;
  assert.ok(response(o, true, false).factor < 1);
  assert.ok(response(o, false, false).factor > 1);
  o.exposed = 0.5;
  assert.equal(opening(o, true), "Plates broken");
  o.i = 4;
  assert.equal(response(o, true, false).factor, 1.85);
  o.hp = 30;
  assert.deepEqual(
    [0, 1, 2].map((turn) => warning({ ...o, turn })),
    ["DOUBLE WAVE · JUMP", "SPORE FAN", "CALLING SWARM"],
  );
});
import { parseKeys, defaultKeys, logical, bind } from "./bindings.ts";
test("swapping controls preserves every action and rejects corrupted saves", () => {
  const k = defaultKeys();
  assert.ok(bind(k, "KeyQ", "KeyW"));
  assert.equal(logical(k, "KeyW"), "KeyQ");
  assert.equal(logical(k, "KeyQ"), "KeyW");
  assert.ok(bind(k, "KeyQ", "ArrowDown"));
  assert.equal(logical(k, "KeyW"), "");
  assert.equal(logical(k, "ShiftRight"), "ShiftLeft");
  assert.ok(!bind(k, "KeyQ", "Escape"));
  assert.deepEqual(parseKeys(k), k);
  assert.deepEqual(parseKeys({ ...k, Space: "KeyQ" }), defaultKeys());
  assert.deepEqual(parseKeys({ ...k, Space: "<script>" }), defaultKeys());
});
import { stageAt, segments } from "./fracture.ts";
test("all 24 crystal pieces detach once across gradual or instant breaks", () => {
  for (const max of [40, 72, 110]) {
    for (const dmg of [4, 3.5, 55, 90, 200]) {
      const parts = [];
      for (let hp = max; hp > 0; hp -= dmg) {
        const a = stageAt(hp, max),
          b = stageAt(hp - dmg, max);
        parts.push(...segments.filter((p) => p.stage > a && p.stage <= b));
      }
      assert.equal(parts.length, 24);
      assert.equal(new Set(parts).size, segments.length);
    }
  }
});
import { exposed, armourAfter, plateStrength } from "./armour.ts";
test("aimed armour damage persists on one side and never restores a lost plate", () => {
  for (let i = 0; i < 5; i++) {
    const wear = [0, 0],
      power = plateStrength(i, 100);
    let mask = armourAfter(0, wear, 1, power - 1, 96, 100, i);
    assert.equal(mask, 0);
    mask = armourAfter(mask, wear, 1, 1, 90, 100, i);
    assert.ok(exposed(mask, 1) && !exposed(mask, 0) && !exposed(mask, -1));
    assert.equal(armourAfter(mask, wear, -1, 9, 60, 100, i), 2);
    assert.equal(armourAfter(mask, wear, -1, 9, 35, 100, i), 3);
    assert.equal(armourAfter(0, [0, 0], -1, 50, 50, 100, i), 1);
  }
});
test("old keyboard saves keep a custom C binding when slide is added", () => {
  const old = defaultKeys();
  delete old.KeyC;
  old.KeyQ = "KeyC";
  const keys = parseKeys(old);
  assert.equal(logical(keys, "KeyC"), "KeyQ");
  assert.equal(logical(keys, keys.KeyC), "KeyC");
  assert.notEqual(keys.KeyC, "KeyC");
});
import lines from "./dialogue.json" with { type: "json" };
import { readFileSync } from "node:fs";
test("every Pip subtitle has its own bundled recording", () => {
  const ids = Object.keys(lines);
  assert.equal(ids.length, 26);
  const clips = new Set();
  for (const id of ids) {
    const file = readFileSync(
      new URL("./public/pip/" + id + ".mp3", import.meta.url),
    );
    assert.ok(lines[id].length > 20 && file.length > 10000, id);
    assert.equal(file.subarray(0, 3).toString(), "ID3");
    clips.add(file.toString("base64"));
  }
  assert.equal(clips.size, ids.length);
});

import { behindPlanet } from "./visibility.ts";

test("a saved generation cursor produces independent, repeatable encounters", () => {
  const r = random("VANTA-07world3");
  for (let i = 0; i < 20000; i++) r();
  const restart = r.checkpoint();
  const expected = Array.from({ length: 64 }, r);
  assert.deepEqual(Array.from({ length: 64 }, restart()), expected);
  assert.deepEqual(Array.from({ length: 64 }, restart()), expected);
});

test("planet culling retains near, tangent, animated and limb-crossing batches", () => {
  const point = (x, y = 0, z = 0) => ({ x, y, z });
  const planet = point(10);
  const hidden = (x, y = 0, half = 0) =>
    behindPlanet(point(0), planet, 5, point(x, y), point(half, half, half));
  assert.equal(hidden(17, 0, 1), true);
  assert.equal(hidden(4), false);
  assert.equal(hidden(7.5), false);
  assert.equal(hidden(17, 17 / Math.sqrt(3)), false);
  assert.equal(hidden(17, 9.6), false);
  assert.equal(hidden(17, 8, 2), false);
  assert.equal(behindPlanet(point(8), planet, 5, point(17), point(1)), false);
  assert.equal(behindPlanet(point(20), planet, 5, point(3), point(1)), true);
});

import { canopy } from "./canopy.ts";
test("canopy shade falls away from the sun, preserves footprints and clips at map borders", () => {
  const map = new Uint8Array(256 * 256 * 4);
  map[0] = 137;
  const pixel = (x, z, c) =>
    map[
      4 *
        (Math.floor((x * 256) / 24 + 128) +
          256 * Math.floor((z * 256) / 24 + 128)) +
        c
    ];
  canopy(map, 0, 0, 2);
  assert.ok(pixel(-2.9, 5.375, 1) > 190);
  assert.equal(pixel(2.9, -5.375, 1), 0);
  assert.ok(pixel(0, 0, 2) > 200);
  assert.equal(pixel(0, 0, 1), 0);
  const saved = map.slice();
  canopy(map, 100, 100, 2);
  assert.deepEqual(map, saved);
  canopy(map, -12, -12, 3);
  assert.equal(map[0], 137);
  assert.ok(map[2] > 200);
  assert.equal(map[4 * 255 + 2], 0);
});

import { animateThreat } from "./pose.ts";
test("each creature telegraphs its opening and releases the pose on recovery", () => {
  const foe = {
    i: 0,
    stage: 0,
    age: 0,
    recovery: 0,
    volley: 0,
    recoil: 0.65,
    reactionSide: -1,
    interrupted: false,
    exposed: 0,
    pose: new Float32Array(4),
  };
  const sample = (brace = 0, motion = 1) => {
    animateThreat(foe, brace, motion);
    return Array.from(foe.pose);
  };
  const bite = sample(1);
  assert.ok(bite[0] > 1 && bite[3] < 0 && sample()[0] < 0.2);
  foe.i = 1;
  foe.volley = 2;
  assert.ok(sample()[2] > 0.6);
  foe.i = 2;
  foe.stage = 1.5;
  assert.equal(sample()[1], 1);
  foe.interrupted = true;
  assert.ok(sample()[1] < 0.2);
  foe.i = 3;
  foe.stage = 1;
  assert.ok(sample()[2] > 1);
  foe.stage = 0;
  foe.i = 4;
  foe.exposed = 0.9;
  assert.ok(sample()[2] > 1);
  assert.ok(Math.abs(sample()[3]) < Math.abs(bite[3]));
  assert.ok(
    sample(1, 0.22).every(
      (v, i) => Math.abs(v) <= Math.abs(sample(1)[i]) * 0.23,
    ),
  );
});

import { bossPattern, canCommit } from "./tactics.ts";
test("boss teaches the sequence, adapts after the first cycle and limits summons", () => {
  assert.deepEqual(
    [0, 1, 2].map((i) => bossPattern(i, 8, 0, 0)),
    [0, 1, 2],
  );
  assert.equal(bossPattern(3, 4, 2, 2), 0);
  assert.equal(bossPattern(3, 8, 2, 2), 1);
  assert.equal(bossPattern(4, 8, 1, 2), 0);
  assert.equal(bossPattern(5, 8, 0, 0), 2);
  assert.equal(bossPattern(5, 8, 0, 2), 1);
  assert.equal(canCommit(2, 1, true), false);
  assert.equal(canCommit(3, 1, false), true);
  assert.equal(canCommit(1, 2, true), false);
  assert.equal(canCommit(0, 3, false), false);
});

import { salvage, recover, loadLetters } from "./salvage.ts";
test("seeded side jobs award only once, reset per attempt and preserve archive progress", () => {
  const ids = new Set();
  for (let i = 0; i < 100; i++) {
    const seed = "relay-" + i;
    const jobs = salvage(seed);
    assert.deepEqual(jobs, salvage(seed));
    assert.notEqual(jobs[0].type, jobs[1].type);
    for (const j of jobs) {
      ids.add(j.id);
      assert.equal(recover(j, "pod"), false);
      for (let k = 1; k <= j.goal; k++)
        assert.equal(recover(j, j.type), k === j.goal);
      assert.equal(recover(j, j.type), false);
      assert.equal(j.count, j.goal);
    }
    assert.ok(salvage(seed).every((j) => !j.count));
  }
  assert.equal(ids.size, 6);
  assert.deepEqual([...loadLetters([-1, 1, 3, 1, 6, "2", null])], [1, 3]);
});

import { Direction } from "./direction.ts";
test("Pip waits for a lull and the encounter score bridges separated volleys", () => {
  const d = new Direction();
  d.tick(1, true, false);
  assert.equal(d.score(-1, false), 2);
  d.tick(3, false, false);
  assert.equal(d.score(-1, false), 2);
  assert.equal(d.aside(30, 0), undefined);
  d.tick(1, false, false);
  assert.equal(d.score(-1, false), 0);
  d.tick(2, false, false);
  assert.equal(d.aside(30, 0), "quiet");
  assert.equal(d.aside(140, 1), "dispatch");
  d.tick(0.02, false, true);
  assert.equal(d.aside(140, 1), undefined);
  assert.equal(d.score(-1, true), 1);
  assert.equal(d.score(3, false), 3);
});

import { ResolutionBudget } from "./resolution.ts";
test("adaptive scale ignores hitches, handles uneven 30fps, stays bounded and recovers gradually", () => {
  const scale = new ResolutionBudget();
  assert.equal(scale.update(0.25), false);
  for (let i = 0; i < 120; i++) scale.update(1 / 60);
  assert.equal(scale.scale, 1);
  for (let i = 0; i < 42; i++) scale.update(i % 5 === 0 ? 0.016 : 0.033);
  assert.equal(scale.scale, 0.9);
  for (let i = 0; i < 360; i++) scale.update(0.05);
  assert.equal(scale.scale, 0.7);
  for (let i = 0; i < 60; i++) scale.update(1 / 60);
  assert.equal(scale.scale, 0.7);
  for (let i = 0; i < 1800; i++) scale.update(1 / 60);
  assert.equal(scale.scale, 1);
});

import { takeCut, inSeam } from "./precision.ts";
test("a clean cut requires a damaged seam, includes both edges and gets a single try", () => {
  const ore = { hp: 40, max: 40, attempted: false };
  assert.equal(takeCut(ore), "ignore");
  assert.equal(ore.attempted, false);
  ore.hp = 32;
  assert.equal(takeCut(ore), "miss");
  ore.hp = 20;
  assert.equal(takeCut(ore), "ignore");
  assert.equal(takeCut({ ...ore, attempted: false }), "split");
  for (const n of [40, 72, 110]) {
    assert.ok(inSeam(0.3 * n, n) && inSeam(0.6 * n, n));
    assert.ok(!inSeam(0, n) && !inSeam(0.61 * n, n));
  }
});

import { Vec3 } from "playcanvas";
import { routeSurface, clearArc, sampleTrail } from "./trail.ts";
test("surface guide finds clearance around trunks, across seams and between opposite poles", () => {
  const start = new Vec3(0, 1, 0),
    end = new Vec3(0, 0, -1);
  const blocks = [{ n: new Vec3(0, 1, -1).normalize(), rad: 1.5 }];
  assert.ok(!clearArc(start, end, 18, blocks));
  const route = routeSurface(start, end, 18, blocks);
  assert.ok(route.length >= 3);
  for (const v of sampleTrail(route, 18)) {
    assert.ok(Math.abs(v.length() - 1) < 1e-6);
    assert.ok(v.distance(blocks[0].n) * 18 >= 1.92);
  }
  assert.deepEqual(routeSurface(start, blocks[0].n, 18, blocks), []);
  assert.equal(
    routeSurface(start, start.clone().mulScalar(-1), 18, []).length,
    3,
  );
});

test("route control migration preserves earlier F and C bindings without collisions", () => {
  const old = defaultKeys();
  delete old.KeyF;
  delete old.KeyC;
  old.KeyQ = "KeyF";
  old.KeyW = "KeyC";
  const keys = parseKeys(old);
  assert.equal(keys.KeyQ, "KeyF");
  assert.equal(keys.KeyW, "KeyC");
  assert.equal(logical(keys, keys.KeyF), "KeyF");
  assert.equal(logical(keys, keys.KeyC), "KeyC");
  assert.equal(new Set(Object.values(keys)).size, Object.keys(keys).length);
});

import { DamageLog } from "./debrief.ts";
test("final hits split shields, cap overkill and keep only the last three", () => {
  const log = new DamageLog();
  log.record("bite", 1, 10, 20, 100);
  log.record("volley", 2, 8, 10, 100);
  log.record("charge", 3, 24, 2, 100);
  log.record("pulse", 4, 90, 0, 78);
  log.record("pool", 5, 4, 0, 0);
  assert.deepEqual(log.entries, [
    { cause: "volley", time: 2, shield: 8, hp: 0 },
    { cause: "charge", time: 3, shield: 2, hp: 22 },
    { cause: "pulse", time: 4, shield: 0, hp: 78 },
  ]);
});

import { FrameRate } from "./fps.ts";
test("FPS measures real frame intervals and ignores time spent paused", () => {
  const meter = new FrameRate();
  for (let i = 0; i < 30; i++) assert.equal(meter.sample((i * 1000) / 60), "—");
  assert.equal(meter.sample(500), "60");
  assert.equal(meter.sample(520), "60");
  assert.equal(meter.sample(1000), "4.0");
  meter.reset();
  assert.equal(meter.sample(90000), "—");
  assert.equal(meter.sample(92000), "0.5");
});

import { Benchmark } from "./benchmark.ts";
test("benchmarks use elapsed time, ignore pauses and separate frame costs", () => {
  const log = new Benchmark();
  for (let i = 0; i < 100; i++) log.frame(i * 10, 800, 450, 0);
  log.resume();
  log.frame(100000, 600, 338, 1);
  log.frame(100100, 600, 338, 1);
  const stats = log.report().join("\n");
  assert.match(stats, /Average 91.7 FPS/);
  assert.match(stats, /1% low 10.0 FPS/);
  assert.match(stats, /Combat   10.0 FPS/);
  assert.match(stats, /600 × 338 to 800 × 450/);
  log.clear();
  assert.match(log.report()[0], /No frames/);
});
test("long benchmarks retain only the latest 7200 intervals", () => {
  const log = new Benchmark();
  log.frame(0, 800, 450, 0);
  for (let i = 0; i <= 7200; i++) log.frame(500 + i * 20, 800, 450, 2);
  assert.match(log.report()[1], /Average 50.0 FPS.*1% low 50.0 FPS/);
});

import { planetFor } from "./planet.ts";

test("belt skies repeat on retry, vary by seed and leave the sun clear", () => {
  const home = planetFor("VANTA-07");
  assert.deepEqual(planetFor("VANTA-07"), home);
  for (let i = 0; i < 128; i++) {
    const { direction, bands, tint } = planetFor("belt-" + i);
    assert.notDeepEqual(bands, home.bands);
    assert.notDeepEqual(tint, home.tint);
    assert.ok(tint[1] > Math.max(tint[0], tint[2]));
    assert.ok(Math.abs(Math.hypot(...direction) - 1) < 1e-6);
    const [x, y, z] = direction;
    const separation = Math.acos(
      (0.541 * x + 0.197 * y - z) / Math.hypot(0.541, 0.197, 1),
    );
    assert.ok(separation > Math.asin(bands[0]) + 0.066);
  }
});

test("the green planet enters at the far left of the default 16:9 eclipse view", () => {
  const halfWidth = (Math.tan((65 * Math.PI) / 360) * 16) / 9;
  for (const seed of [
    "VANTA-07",
    ...Array.from({ length: 128 }, (_, i) => "belt-" + i),
  ]) {
    const {
      direction: [x, y, z],
      bands: [r],
    } = planetFor(seed);
    // Horizontal tangent after pitching the camera up by .025 radians.
    const forward = -z * Math.cos(0.025) + y * Math.sin(0.025);
    const angle =
      Math.atan2(x, forward) + Math.asin(r / Math.hypot(x, forward));
    const rightEdge = 0.5 + (0.5 * Math.tan(angle)) / halfWidth;
    assert.ok(rightEdge > 0.065 && rightEdge < 0.13, seed);
  }
});

import { liftSeconds, aboard, outcome, transfer } from "./story.ts";
test("each live relay saves four seconds on the bypass and the lift accounts for every crew member", () => {
  for (const difficulty of [0, 1, 2]) {
    const cut = 35 + 10 * difficulty;
    for (const links of [0, 1, 2]) {
      assert.equal(liftSeconds(difficulty, "cut", links), cut);
      const long = liftSeconds(difficulty, "bypass", links);
      assert.equal(long, cut + 12 - links * 4);
      for (const seconds of [cut, long]) {
        assert.equal(aboard(2, seconds), 0);
        assert.equal(aboard(seconds + 1.99, seconds), 46);
        assert.equal(aboard(seconds + 2, seconds), 47);
        assert.equal(aboard(9999, seconds), 47);
      }
    }
  }
  assert.match(transfer(45), /Mara/);
  assert.notEqual(outcome(true, 3, "cut", 47), outcome(true, 3, "bypass", 47));
  assert.match(outcome(false, 3, "cut", 47), /47 of us made it/);
  assert.match(outcome(false, 3, "bypass", 21), /other 26/);
  assert.equal(
    new Set([0, 1, 2, 3].map((i) => outcome(false, i, null, 0))).size,
    4,
  );
});

import { fruitGeometry, forms } from "./fruit.ts";
test("five continuous canopies retain real membrane geometry at arm’s length", () => {
  const widths=new Set()
  for(let i=0;i<forms.length;i++){
    const mesh=fruitGeometry(i,0)
    assert.ok(mesh.count>=64&&mesh.rings>=16)
    assert.ok(mesh.gills>=100&&mesh.gills<=160)
    assert.ok(mesh.p.every(Number.isFinite))
    assert.ok(mesh.index.every(k=>k>=0&&k<mesh.p.length/3))
    assert.ok(mesh.uv.filter((v,j)=>j%2===0&&v===-6).length>mesh.gills*40)
    widths.add(Math.round(Math.max(...mesh.p.filter((v,j)=>j%3===0))*10000))
    for(let j=0;j<mesh.n.length;j+=3){
      const length=Math.hypot(mesh.n[j],mesh.n[j+1],mesh.n[j+2])
      assert.ok(Math.abs(length-1)<.002,"degenerate normal at "+j)
    }
    const mid=fruitGeometry(i,1),far=fruitGeometry(i,2)
    assert.ok(mesh.index.length>mid.index.length&&mid.index.length>far.index.length)
  }
  assert.equal(widths.size,5)
})

test("veil roots, thinning margin and pendant tips across all five profiles",()=>{
  for(let form=0;form<forms.length;form++){
    const near=fruitGeometry(form,0),mid=fruitGeometry(form,1)
    const roots=(m)=>{
      const starts=[]
      for(let j=0;j<m.uv.length;j+=2){
        if(m.uv[j]===-8&&m.uv[j+1]===0&&(m.uv[j-2]!==-8||m.uv[j-1]!==0))
          starts.push(m.p.slice(3*j/2,3*j/2+3))
      }
      return starts
    }
    const close=roots(near),middle=roots(mid)
    assert.equal(close.length,near.strands)
    assert.ok(close.length>=30&&middle.length>=11)
    assert.equal(fruitGeometry(form,2).strands,0)
    for(const pt of middle)assert.ok(close.some(x=>pt.every((q,j)=>Math.abs(x[j]-q)<1e-6)))
    for(let i=0;i<near.count;i++){
      const light=t=>near.uv[(t*3*near.count+i)*2+1]-2
      assert.ok(light(12)>.65)
      assert.ok(light(12)>light(14)&&light(14)>light(16))
    }
  }
})

import { Skin, Mantle } from "./mycelium.ts";
test("radial fit picks the outermost transformed ledge on every cube face",()=>{
  const center=new Vec3(33,-8,17), skin=new Skin(center)
  for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
    const vector=(x,y,z)=>axis===0?[z,x,y]:axis===1?[x,z,y]:[x,y,z]
    const probe=skin.probe(new Vec3(...vector(0,0,sign)))
    const paint=(z,kind)=>{
      const p=[...vector(-1,-1,z*sign),...vector(1,-1,z*sign),...vector(0,1,z*sign)]
      const matrix=[1,0,0,0,0,1,0,0,0,0,1,0,center.x,center.y,center.z,1]
      skin.paint({p,indices:[2,0,1],uv:[kind,0,kind,0,kind,0]},matrix)
    }
    paint(23,1);paint(20,8);paint(28,2)
    assert.ok(Math.abs(probe.h-23)<1e-5)
  }
})
test("mycelium forms volumetric bundles with closed rings, raised cups and true orbital geometry",()=>{
  const c=new Vec3(),r=18
  const far={p:[],n:[],indices:[],uv:[],c:[]}
  const colony=new Mantle({id:0,c,r,items:[],height:()=>r},"VANTA-07")
  const {cells,shadow}=colony.bake(far)
  assert.ok(far.indices.length>5000&&shadow.indices.length>far.indices.length)
  const octants=new Set()
  let cups=0,cords=0,high=0
  for(const cell of cells){
    const mesh=cell.mesh(c)
    assert.equal(mesh.p.length,mesh.n.length)
    assert.ok(mesh.indices.every(i=>i>=0&&i*3<mesh.p.length))
    assert.ok(mesh.n.every(Number.isFinite))
    for(let i=0;i<mesh.p.length;i+=3){
      const x=mesh.p[i],y=mesh.p[i+1],z=mesh.p[i+2]
      octants.add([x>0,y>0,z>0].join())
      high=Math.max(high,Math.hypot(x,y,z)-r)
      if(Math.round(mesh.uv[i/3*2])===-12)cups++
      else cords++
    }
    // The last edge joins back to the first rail, with faces on both sides.
    const stride=mesh.indices[2]
    assert.equal(mesh.indices[(stride-1)*6+1],0)
    assert.ok(stride>=4)
  }
  assert.equal(octants.size,8)
  assert.ok(cups>500&&cords>20000&&high>.12)
})
import {Deposit} from "./shards.ts"
test("individual crystals retain damage and conserve the graded payout in any order",()=>{
 for(const grade of [0,1,2]){
  for(const direction of [1,-1]){
   const d=new Deposit(grade),total=[16,29,48][grade]
   let lost=0,paid=0
   for(let k=0;k<11;k++){
     const i=(11+direction*k)%11
     const before=d.health.slice()
     assert.equal(d.hit(i,1).broken.length,0)
     assert.ok(d.wear[i]>0&&d.wear[i]<1)
     const hit=d.hit(i,999)
     assert.deepEqual(hit.broken,[i])
     assert.deepEqual(d.hit(i,999),{damage:0,broken:[]})
     before[i]=0
     assert.deepEqual(d.health,before)
     paid+=d.value(i,total)
     lost+=1+hit.damage
   }
   assert.equal(paid,total)
   assert.equal(lost,[40,72,110][grade])
  }
 }
})
test("area damage breaks only remaining crystals after a targeted hit",()=>{
 const d=new Deposit(0)
 d.hit(4,4)
 const hit=d.hit(-1,40)
 assert.equal(hit.damage,38)
 assert.equal(hit.broken.length,10)
 assert.ok(!hit.broken.includes(4))
})

import { axis, controller } from "./gamepad.ts"
test("new pause and clean-view bindings migrate occupied keys and swap",()=>{
  const old=defaultKeys()
  delete old.KeyP
  delete old.KeyH
  old.KeyW="KeyP"
  old.KeyQ="KeyH"
  const keys=parseKeys(old)
  assert.equal(logical(keys,"KeyP"),"KeyW")
  assert.equal(logical(keys,"KeyH"),"KeyQ")
  assert.equal(logical(keys,keys.KeyP),"KeyP")
  assert.equal(logical(keys,keys.KeyH),"KeyH")
  assert(bind(keys,"KeyP","KeyH"))
  assert.equal(logical(keys,"KeyH"),"KeyP")
  assert.deepEqual(parseKeys(keys),keys)
})
test("standard controller has deadzone and safe embedded fallback",()=>{
  assert.equal(axis(.15),0)
  assert.equal(axis(-1),-1)
  assert(axis(.45)>0 && axis(.45)<.45)
  const pad=controller({})
  assert.doesNotThrow(()=>pad.read())
  assert(!pad.active())
})

import { offerTutorial, lessonStep, stationTip } from "./tutorial.ts";
test("Start the guide on fresh and interrupted runs, respect existing players and opt-outs", () => {
  assert.equal(offerTutorial("new", false), true);
  assert.equal(offerTutorial("new", true), false);
  assert.equal(offerTutorial("learning", true), true);
  for (const status of ["skipped","complete"]) assert.equal(offerTutorial(status, true), false);
});
test("Guide tracks full deposits, opening kills and permanent purchases in any order", () => {
  const ranks = Array(14).fill(0);
  assert.equal(lessonStep(0,0,ranks), "crystal");
  assert.equal(lessonStep(1,0,ranks), "fight");
  assert.equal(lessonStep(2,1,ranks), "fight");
  ranks[11] = 1;
  assert.equal(lessonStep(2,2,ranks), "upgrade");
  for (const slot of [0,4,9,12]) {
    ranks[slot] = 1;
    assert.equal(lessonStep(1,1,ranks), "fight");
    assert.equal(lessonStep(1,2,ranks), "launch");
    ranks[slot] = 0;
  }
});
test("Station recommends an affordable upgrade or sends the player back to mine", () => {
  assert.match(stationTip("upgrade", prices[9][0]-1), /Mine more/);
  assert.match(stationTip("upgrade", prices[9][0]), /Magnet Array/);
  assert.match(stationTip("upgrade", prices[3][0]), /Pick an upgrade/);
  assert.match(stationTip("launch", 0), /launch pad/);
});

import {pressureWave, landingPack, podCapacity, rechargeTime, nextSlot} from "./encounters.ts";
test("specialists escalate heart fights and extraction while preserving Easy and the opening", () => {
  const totals = [0, 1, 2].map(difficulty => {
    let count = 0;
    for (const [battle, groups] of waves.entries()) {
      for (const [wave, base] of groups.entries()) {
        const team = pressureWave(base, battle, wave, difficulty);
        if (!difficulty || (!battle && !wave)) assert.equal(team, base);
        assert.match(team.slice(base.length), /^[0256]*$/);
        assert(team.startsWith(base));
        count += team.length;
      }
    }
    return count;
  });
  assert.deepEqual(totals, [50, 55, 67]);
  for (const id of [0, 6, 7, 8]) {
    assert.equal(landingPack(id, false, 2), landingPack(id, false, 0));
  }
  for (let id=1; id<=5; id++) {
    const packs = [0,1,2].map(d => landingPack(id, id>=3, d));
    assert.deepEqual(packs.map(p => p.length-packs[0].length), [0,1,2]);
    assert.match(packs[1], /[56]$/);
  }
});
test("five slots cycle through ownership in either direction", () => {
  const slots=[1,0,1,0,1];
  assert.equal(nextSlot(0,-1,slots),4);
  assert.equal(nextSlot(4,1,slots),0);
  assert.equal(nextSlot(4,-1,slots),2);
  assert.equal(nextSlot(0,1,[1,0,0,0,0]),0);
  assert.deepEqual([capacity(3,0),capacity(4,0)], [18,5]);
  assert.deepEqual(prices.slice(14,16),[[80],[105]]);
});
test("rift input respects a previous keyboard assignment to G", () => {
  const old=defaultKeys();
  delete old.KeyG;
  old.KeyQ="KeyG";
  const migrated=parseKeys(old);
  assert.equal(logical(migrated,"KeyG"),"KeyQ");
  assert.equal(logical(migrated,migrated.KeyG),"KeyG");
  assert.deepEqual([podCapacity,rechargeTime],[2,16]);
});
import { realms,cast,tell,chart } from "./outer.ts";
test("outer links stay reciprocal, distinct and clear of the landing and pad",()=>{
  const g=belt("RIME");
  assert.equal(chart.length,g.length);
  realms.forEach((r,i)=>{
    assert.deepEqual(g[9+i].links,[...r.via]);
    for(const [x,z,h] of r.grove){
      for(const [a,b] of [[0,0],[5,-6],[-5,-1],[0,-3]])assert(Math.hypot(x-a,z-b)>h*.13+1.55);
    }
    for(const rage of [false,true]){
      const cycle=[0,1,2,3].map(k=>cast(i+9,k,rage,0));
      assert(cycle.every(m=>tell[m]));
      assert(new Set(cycle).size>=3);
      assert(!cycle.some((_,k)=>cast(i+9,k,rage,3)===3));
    }
  });
});

import {oddities,keySlot,keyLabel,signatures,album,tuning,parts,level,tint} from "./collection.ts";
import {guns,upgrades,effects as gearText} from "./rules.ts";
test("every tool has an affordable purchase, full UI and one evolution",()=>{
 assert.equal(guns.length,15);
 assert.equal(new Set(guns).size,15);
 assert.equal(new Set(signatures.map(a=>a[0])).size,15);
 assert.equal(upgrades.length,prices.length);
 assert.equal(gearText.length,prices.length);
 for(let i=5;i<15;i++){
   const o=oddities[i-5];
   assert.equal(o.name,upgrades[i+11]);assert.equal(o.hint,gearText[i+11]);
   assert.equal(prices[i+11][0],o.cost);
   assert.ok(o.rate>0&&o.reach>0&&o.load>0&&o.icon.startsWith("M"));
   assert.equal(capacity(i,2),Math.ceil(o.cap*1.5));
   assert.match(tint(i),/^#[0-9a-f]{6}$/);
 }
});
test("the ten experimental slots share five keys without locking out single purchases",()=>{
 for(let i=0;i<15;i++){
   const n=Number(keyLabel(i));
   assert.equal(keySlot(n,0,k=>k===i),i);
   if(i<5)assert.equal(keySlot(n,14,()=>true),i);
   else assert.equal(keySlot(n,i,()=>true),i>=10?i-5:i+5);
   assert.equal(nextSlot(i,1,Array(15).fill(1)),(i+1)%15);
 }
});
test("invalid part saves cannot unlock unavailable effects",()=>{
 for(const broken of [{found:[-1,true,null],slots:[0,5.7,"2"]},null,{},false]){
   const a=album(broken);assert.equal(a.found.reduce((x,y)=>x+y),0);assert(a.slots.every(k=>k===-1));
 }
});
test("all six parts strengthen on the twin find and affect only the chosen tool",()=>{
 for(let i=0;i<parts.length;i++){
    const a=album(),key=["rate","load","power","size","opener","slip"][i];
    const base=tuning(a,1)[key];
    a.found[i]=1;a.slots[1]=i;
    const one=tuning(a,1)[key];
    a.found[i+6]=1;
    const two=tuning(a,1)[key];
    assert.notEqual(one,base);assert(Math.abs((two-base)/(one-base)-1.5)<.00001);
    assert.equal(tuning(a,0)[key],base);assert.equal(level(a,i),2);
    assert.deepEqual(album(JSON.parse(JSON.stringify(a))),a);
 }
});
import {partEffect} from "./collection.ts";
test("twin cards quote the fitted effect",()=>{
 const a=album({found:Array(12).fill(1),slots:[0,1,2,3,4,5]});
 for(const [i,field] of ["rate","load","power","size","opener"].entries()){
   const displayed=Number(partEffect(i,2).match(/[\d.]+/)[0]);
   assert(Math.abs(displayed-Math.abs(tuning(a,i)[field]-1)*100)<1e-6);
   assert.equal(partEffect(i,1),parts[i][1]);
 }
});

import {caption,knocks,filmFrame} from "./intercom.ts";
test("the five knock times and caption boundaries remain in sync",()=>{
  assert.deepEqual(knocks,[1.9,2.1,2.31,2.84,3.06])
  for(const t of knocks)assert.equal(caption(t),"[Three knocks, then two.]")
  assert.equal(caption(5.25),"I’d know that daft little knock anywhere.")
  assert.equal(caption(7.45),"")
  assert.equal(caption(9.06),"")
})
test("film frame fits native and compact landscape surfaces, with and without captions",()=>{
 for(const [width,height] of [[640,360],[1280,720],[1672,941],[812,375],[480,260]]){
   for(const t of [3.18,5.92,9.06]){
     const texts=[],ticks=[]
     const ctx=new Proxy({canvas:{width,height},createLinearGradient:()=>({addColorStop(){}}),measureText:s=>({width:s.length*height*.016}),
       fillText:(...a)=>texts.push(a),fillRect:(...a)=>ticks.push(a)
     },{get:(obj,key)=>obj[key]??(()=>{})})
     filmFrame(ctx,t,caption(t),true)
     assert.equal(ticks.filter(rect=>Math.abs(rect[2]-.012*width)<.01).length,t<4?5:0)
     assert.equal(texts.slice(1).map(row=>row[0]).join(" "),caption(t))
     for(const [,x,y] of texts)assert(x>=0&&x<=width&&y>=0&&y<=height)
   }
 }
})


test("The combat lesson follows the exposed weak spot and resets for an intact target",async()=>{
  const {lessonCard}=await import("./tutorial.ts");
  assert.match(lessonCard("fight",0,0),/Break a shoulder/);
  assert.match(lessonCard("fight",0,0,true),/teal core/);
  assert.doesNotMatch(lessonCard("fight",1,0,true),/Break a shoulder/);
  assert.match(lessonCard("fight",1,0,false),/Break a shoulder/);
});

import {
  Motion,
  ImpactClock,
  spring,
  recoverKick,
  severity,
  travelCm,
} from "./feel.ts";
import { springProperties } from "./.agents/skills/opengame-game-feel/helpers/spring.js";

test("local flinch settles at mixed frame lengths and recoil leaves no offset", () => {
  assert.deepEqual(springProperties(spring), []);
  for (const fps of [30, 60, 144]) {
    const axis = { x: 0, v: -164 };
    let kick = 0.23;
    for (let frame = 0; frame < fps; frame++) {
      const dt = frame === 2 ? 0.1 : 1 / fps;
      spring(axis, 0, 31, dt);
      assert(axis.x <= 0 && axis.x >= -2);
      kick = recoverKick(kick, dt);
    }
    assert.deepEqual(axis, { x: 0, v: 0 });
    assert.equal(kick, 0);
  }
  assert(severity(6, false) < severity(28, false));
  assert.equal(severity(40, true), 1);
  assert(Math.abs(travelCm(1) - 9.068) < 0.01);
});

test("rare impacts preserve the remainder, respect slow time and never chain", () => {
  for (const scale of [1, 0.25])
    for (const hz of [30, 60, 144]) {
      const clock = new ImpactClock();
      clock.accent();
      let elapsed = 0;
      for (let i = 0; i < (hz * 0.5) / scale; i++) {
        clock.accent();
        elapsed += clock.step(scale / hz);
      }
      assert(Math.abs(elapsed - 0.456) < 1e-8);
      assert.equal(clock.remaining, 0);
      clock.step(0.2);
      clock.accent();
      assert.equal(clock.remaining, 0.044);
    }
});

test("stride follows contact and local motion settles even after a hitch", () => {
  const rig = new Motion();
  const dt = 1 / 60;
  for (let i = 0; i < 36000; i++) {
    rig.step(dt, 12.5 * dt, 1, true, false, true, false);
    assert(Math.abs(rig.lateral.x) < 0.005 && Math.abs(rig.rise.x) < 0.005);
  }
  const distance = rig.distance;
  assert(Math.abs(distance - 7500) < 0.001);
  assert(Math.abs(rig.zoom - 6) < 1e-6);
  rig.turn(3, -2);
  rig.strike(1, 1);
  for (let i = 0; i < 120; i++)
    rig.step(i === 1 ? 0.1 : dt, 0, 0, true, false, true, false);
  assert.equal(rig.distance, distance);
  assert(rig.zoom < 1e-6);
  for (const axis of [
    rig.lean,
    rig.lateral,
    rig.rise,
    rig.lag,
    rig.pitch,
    rig.roll,
  ])
    assert(axis.x === 0 && axis.v === 0);
});

test("presentation at 30, 60 and 144 Hz agrees across a 100 ms hitch", () => {
  const tracks = [];
  for (const hz of [30, 60, 144]) {
    const m = new Motion(),
      track = [];
    let tick = 0;
    for (let frame = 1; frame <= hz * 2; frame++) {
      const time = frame / hz + (frame >= hz ? 0.1 : 0);
      while (tick < Math.floor(time * 60 + 1e-8)) {
        const speed = tick < 25 ? 0 : tick < 55 ? 8.5 : tick < 95 ? 12.5 : 0;
        m.step(1 / 60, speed / 60, 0, speed > 10, false, true, false);
        tick++;
      }
      const pose = m.sample(time * 60 - tick);
      if (frame % (hz / 6) === 0) track.push(pose);
    }
    tracks.push(track);
  }
  for (let i = 0; i < tracks[0].length; i++)
    for (const key in tracks[0][i]) {
      const values = tracks.map((t) => t[i][key]);
      assert(Math.max(...values) - Math.min(...values) < 1e-8);
    }
});
