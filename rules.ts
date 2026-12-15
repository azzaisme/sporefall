import { realms } from "./outer.ts";
export const names = [
    "Safehaven",
    "Glass Reef",
    "Cinder Bloom",
    "The Graft",
    "Violet Lung",
    "Marrow Knot",
    "Last Light", "Brine Shelf", "Scoria", ...realms.map(r=>r.name),
  ],
  species = ["Skitter", "Sporeling", "Leaper", "Bulwark", "Nodekeeper"],
  modes = ["Surveyor", "Contractor", "Extinction"],
  tiers = ["Dormant", "Aware", "Defensive", "Critical"];
export function random(seed: string) {
  let s = 1779033703;
  for (let c of seed) s = Math.imul(s ^ c.charCodeAt(0), 3432918353);
  return stream(s);
}
function stream(s: number) {
  const next = () => {
    let a = (s += 0x6d2b79f5);
    a = Math.imul(a ^ (a >>> 15), a | 1);
    a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
    return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
  };
  next.checkpoint = () => {
    const saved = s;
    return () => stream(saved);
  };
  return next;
}
export function belt(seed: string) {
  const r = random(seed),
    edges = [
      "01",
      "02",
      "13",
      "14",
      "24",
      "25",
      "34",
      "36",
      "45",
      "46",
      "56","17","37","28","58",
      r() < 0.5 ? "04" : "12",
    ].filter((e) => e != "12");
  const pairs=edges.map(e=>[+e[0],+e[1]]);
  realms.forEach((a,i)=>a.via.forEach(v=>pairs.push([v,9+i])));
  return [
    [0, 1],
    [-0.866, 0.5],
    [0.866, 0.5],
    [-0.866, -0.5],
    [0, 0],
    [0.866, -0.5],
    [0, -1],[-1.732,0],[1.732,0], ...realms.map(a=>[a.x,a.z]),
  ].map(([x, z], i) => ({
    x: x * 119 + r() * 10 - 5,
    y: r() * 24 - 12,
    z: z * 119 + r() * 10 - 5,
    r:
      i == 0 ? 18 : i < 3 ? 19 + r() * 4 : i == 6 ? 18 + r() * 3 : 22 + r() * 3,
    links: pairs.filter(e=>e.includes(i)).map(([a,b])=>a===i?b:a),
  }));
}
export function path(g: { links: number[] }[], a: number, b: number) {
  const q = [[a]],
    seen = new Set<number>();
  for (let p of q) {
    let i = p.at(-1)!;
    if (i == b) return p;
    if (!seen.has(i)) {
      seen.add(i);
      for (let j of g[i].links) q.push([...p, j]);
    }
  }
  return [];
}
export const waves = [
  ["0000", "0011"],
  ["000011", "2200", "31"],
  ["000112", "3322", "400"],
  ["000011", "22300", "411", "000"],
];
import {oddities} from "./collection.ts";
export const guns = ["Rivet Carbine", "Scatter Drill", "Arc Driver", "Thorn Choir", "Rift Loom", ...oddities.map(x=>x.name)];
export const upgrades = [
  "Weapon Power",
  "Cycle Accelerator",
  "Expanded Magazine",
  "Quick Loader",
  "Armour Plating",
  "Shield Capacitor",
  "Sprint Actuator",
  "Dash Capacitor",
  "Extraction Coil",
  "Magnet Array",
  "High-Yield Refining",
  "Emergency Repair",
  ...guns.slice(1),
];
export const effects = [
  "+20% damage",
  "+15% fire rate",
  "+25% capacity",
  "−18% reload time",
  "+25 health",
  "+20 shield",
  "+10% speed",
  "−20% dash delay",
  "+35% mining power",
  "+2 m pickup range",
  "+15% mineral value",
  "+40 HP • full shield",
  "8 pellet burst",
  "Chain to 2 targets",
  "Three hits bloom into a thorn burst",
  "Pull a group into a collapsing rift",
  ...oddities.map(x=>x.hint),
];
export const prices = [
  [45, 80, 125],
  [50, 90],
  [45, 85],
  [40, 75],
  [50, 95],
  [50, 95],
  [45, 80],
  [40, 80],
  [35, 65],
  [30, 55],
  [55, 100],
  [35],
  [70],
  [70],
  [80],
  [105],
  ...oddities.map(x=>[x.cost]),
];
export const score = (h: number, k: number, m: number, t: number, v: boolean) =>
  1000 * h +
  10 * k +
  m * 2 +
  (v ? 2000 + Math.max(0, 1200 - Math.floor(t)) : 0);
export const channel = (old: number, dt: number, valid: boolean) =>
  valid ? old + dt : 0;
export const capacity = (g: number, rank: number) =>
  Math.ceil((oddities[g-5]?.cap ?? [24, 6, 10, 18, 5][g]) * (1 + rank * 0.25));

export class Drive {
  chain = 0;
  window = 0;
  active = 0;
  tick(dt: number) {
    this.active = Math.max(0, this.active - dt);
    this.window = Math.max(0, this.window - dt);
    if (!this.window) this.chain = 0;
  }
  link() {
    if (this.active) return false;
    this.window = 7;
    if (++this.chain < 3) return false;
    this.boost();
    return true;
  }
  boost() {
    this.chain = this.window = 0;
    this.active = 6;
  }
}

export const windup = [0.4, 0.65, 0.65, 0.95, 1.1];
export const canCounter = (seconds: number) => seconds > 0 && seconds <= 0.32;
export const reloadWindow = [0.48, 0.72];
export const canSnap = (progress: number) =>
  progress >= reloadWindow[0] && progress <= reloadWindow[1];
