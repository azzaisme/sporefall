import { Motion, ImpactClock, mouseScale, bufferSeconds, recoverKick, handFov, travelCm, severity } from "./feel.ts";
import {soles} from "./fauna"
import {lobe} from "./sculpt";
import {oddities,keySlot,keyLabel,tint,signatures,album,tuning,parts,level,partEffect} from "./collection.ts";
import {createTricks} from "./tricks";
import {chart,realm,realms,cast,tell} from "./outer.ts";
import {drawRift,type Rift} from "./rift";
import {pressureWave,landingPack,rechargeTime,podCapacity,nextSlot} from "./encounters.ts";
import { controller } from "./gamepad.ts";
import { createLightPool } from "./.agents/skills/opengame-lighting/helpers/light-pool.js";
import {
  type Lift,
  liftSeconds,
  aboard,
  outcome,
  transfer,
  signals,
  readings,
  circuits,
  dispatches,
  aftercare,
} from "./story.ts";
import {clearDust,scatter,drawDust,tickDust,footstep,sparkle,dustCount} from "./motes.ts"
import {tips as shardTips} from "./shards.ts"
import { planetFor } from "./planet.ts";
import { sunDirection } from "./sunlight";
import { touchControls } from "./touch.ts";
import { Benchmark, deviceInfo } from "./benchmark.ts";
import { version } from "./package.json";
import { FrameRate } from "./fps.ts";
import { lessonCard, lessonStep, offerTutorial, stationTip, type TutorialStatus } from "./tutorial.ts";
import { DamageLog, threats, type Threat } from "./debrief.ts";
import { Ripple } from "./ripple.ts";
import { routeSurface, sampleTrail } from "./trail.ts";
import { inSeam, takeCut, lowEdge, highEdge } from "./precision.ts";
import { ResolutionBudget } from "./resolution.ts";
import { Direction } from "./direction.ts";
import { salvage, recover, letters, loadLetters } from "./salvage.ts";
import {
  pip,
  radioTick,
  speaking,
  restored,
  caption,
  logbook,
  conclusion,
  closing,
  resetRadio,
  introTime,
  finishIntro,
} from "./radio.ts";
import {
  shoulder,
  sizes,
  exposed,
  armourAfter,
  plateStrength,
} from "./armour.ts";
import {
  actionsByKey,
  defaultKeys,
  parseKeys,
  bind,
  logical,
  keyName,
} from "./bindings.ts";
import { animateThreat } from "./pose.ts";
import {
  canCommit,
  bossPattern,
  guide,
  tips,
  warning,
  opening,
  response,
} from "./tactics.ts";
import * as pc from "playcanvas";
import "@fontsource/barlow-condensed/latin-800.css";
import "@fontsource/space-grotesk/latin-500.css";
import "./style.css";
import "./circuit.css";
import {rootRail,selectLeaf,wordmark,waveform,mapCorners,strands,destinationArt,heart} from "./circuit.ts";
import {
  Drive,
  windup,
  canCounter,
  canSnap,
  reloadWindow,
  names,
  modes,
  species,
  tiers,
  path,
  waves,
  capacity,
  prices,
  effects,
  upgrades,
  guns,
  channel,
  score,
} from "./rules.ts";
import {
  Shape,
  entity,
  illuminate,
  planetLight,
  init, reviewSurface,
  beat,
  v,
  up,
  X,
  Z,
  add,
  sub,
  mul,
  cross,
  unit,
  rotation,
  cyan,
  gold,
  pink,
  tau,
  type Vec,
} from "./art";
import { cachedMesh, make, universe, buildBelt, Item, World } from "./world";
import { Optics } from "./sky";
import {
  impact,
  collapse,
  clearImpacts,
  tickImpacts,
  drawImpacts,
  impactLights,
  impactCounts,
  shedPlate,
  fractureOre,
  chipCount,
  prismCount,
} from "./impacts";
import {
  qualityNames,
  playCue,
  read,
  save,
  defaults,
  prefs as opt,
  clickSound,
  silenceEffects,
  scoreMusic,
  flourish,
} from "./audio";
const $ = (s: string) => document.querySelector(s) as HTMLElement,
  canvas = $("#game") as HTMLCanvasElement,
  fx = $("#fx") as HTMLCanvasElement,
  ctx = fx.getContext("2d")!,
  menu = $("main"),
  hud = $("#hud");
let touch = matchMedia("(pointer: coarse)").matches;
document.body.classList.toggle("touch", touch);
window.addEventListener(
  "pointerdown",
  (e) => {
    if (
      state === "play" ||
      state === "descent" ||
      state === "opening" ||
      state === "lock"
    )
      return;
    const previous = touch;
    touch =
      e.pointerType !== "mouse" || matchMedia("(pointer: coarse)").matches;
    document.body.classList.toggle("touch", touch);
    if (previous !== touch && app) resize();
  },
  true,
);
let state = "load",
  app!: pc.Application,
  cam: pc.Entity,
  hands: pc.Entity,
  handLayer: pc.Layer,
  root: pc.Entity,
  models: pc.Entity[] = [],
  worlds: World[],
  w: World;
let seed = "VANTA-07",
  difficulty = 1,
  elapsed = 0,
  hp = 100,
  shield = 40,
  since = 0,
  tier = 0,
  money = 0,
  earned = 0,
  spent = 0,
  kills: number[] = [],
  mined = 0,
  dealt = 0,
  taken = 0,
  hits = 0,
  shots = 0,
  bought = 0;
let rank: number[] = [],
  gun = 0,
  ammo: number[] = [],
  reloadLength = 1,
  snapTried = false,
  bonusTime = 0,
  bonus = "",
  tapLife = 0,
  landing = 0,
  finish = 0,
  reload = 0,
  cool = 0,
  laser = 0,
  kick = 0,
  flash = 0,
  hit = 0,
  burst = 0,
  loud = 0,
  healDelay = 0;
let n = up.clone(),
  forward = mul(Z, -1),
  pitch = -0.16,
  alt = 0,
  vy = 0,
  vel = v(),
  dash = 0,
  dashing = 0,
  jump = 0,
  sprint = false,
  eye = v(),
  aim = v(),
  right = v(),
  destination = 3;
let userWaypoint = false;
let movement = new Motion(), accent = new ImpactClock();
function equipment(index: number) {
  const model = make("gun", index, hands);
  model.render!.layers = [handLayer.id];
  return model;
}
const equipmentPose = new Float32Array(4);
let guideStatus: TutorialStatus = read("tutorial", "new");
let teaching = false;
function setTutorial(status: TutorialStatus) {
  teaching = status === "learning";
  if (guideStatus === status) return;
  guideStatus = status;
  save("tutorial", status);
}
function currentLesson() {
  if (!teaching || w.id !== 0 || flight || !opt.Hints || opt["Hide HUD"]) return;
  return lessonStep(mined, bounty, rank);
}
let battle = -1,
  wave = 0,
  delay = 0,
  hold = 0,
  escape = 0,
  ending = 0,
  flight = 0,
  start = v(),
  target = 0,
  steer = v(),
  origin = v(),
  spaceTime = 0;
let message = "",
  messageTime = 0,
  keys = new Set<string>(),
  fire = false,
  mine = false,
  trigger = false;
let cut: { ore: Item; point: Vec } | undefined;
let cleanCuts = 0;
let particles: {
  a: Vec;
  b: Vec;
  t: number;
  max: number;
  c: string;
  s: string;
  deposit?: Item;
  foe?: Item;
  total?: number;
  last?: number;
}[] = [];
const clamp = (x: number, min = 0, max = 1) => Math.min(max, Math.max(min, x)),
  flat = (a: Vec, u = n) => add(a, u, -a.dot(u)),
  clock = (t: number) =>
    Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
const kit=album(read("parts",null));
const evolved=new Set<number>();
const mods=(i:number)=>tuning(kit,i);
const rounds=(i:number)=>Math.ceil(capacity(i,rank[2])*mods(i).size);
const owned=(i:number)=>i===0||!!rank[11+i];
let encore=0;
const tricks=createTricks({damage,spark,puff,visible:clearLine,ray,heal:(amount,donate)=>{
 if(donate&&shield>=maxShield())hp=Math.min(maxHP(),hp+amount*.5);
 else shield=Math.min(maxShield(),shield+amount)
}});
const maxHP = () => 100 + rank[4] * 25 + (difficulty == 0 ? 20 : 0),
  maxShield = () => 40 + rank[5] * 20 + (worlds?.[9]?.cleared ? 20 : 0),
  cap = () => rounds(gun),
  duration = () => liftSeconds(difficulty, lift ?? "cut", calibrated);
let lift: Lift | null = null,
  calibrated = 0;
const reports = new Set<Lift>(
  ["cut", "bypass"].filter(
    (r) => read("report-" + r, false) === true,
  ) as Lift[],
);
const picked: number[] = [];
const relays = () => jobs.filter((j) => j.count === j.goal).length;
const crewCount = () => aboard(escape, duration());
function say(text: string, t = 3) {
  message = text;
  messageTime = t;
}
function spark(a: Vec, b: Vec, c: string, s = "", t = 0.12) {
  if (particles.length < 180)
    particles.push({ a: a.clone(), b: b.clone(), t, max: t, c, s });
}
function puff(p: Vec, c: string) {
  for (let i = 0; i < 14; i++)
    spark(
      p,
      add(
        p,
        v(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5),
        2,
      ),
      c,
      "•",
      0.43,
    );
}
const powers = [
  { name: "Graft", detail: "Kills restore 4 shield", color: "#70ffb2" },
  { name: "Slipstream", detail: "Dash again in midair", color: "#78deff" },
  {
    name: "Rupture",
    detail: "Kills burst for 24 damage within 5 m",
    color: "#ffae64",
  },
];
let airDash = false,
  nova = false;
const archive = loadLetters(read("crew", []));
let jobs = salvage(seed);
let direction = new Direction();
function jobFor(id: number) {
  return jobs.find((j) => j.world === id);
}
function relayLabel(id: number) {
  const j = jobFor(id);
  return !j
    ? ""
    : j.count === j.goal
      ? "✓ Relay online · " + letters[j.id][0].split(" ·")[0]
      : j.label + " " + j.count + "/" + j.goal + " · +35 M · −4s lift";
}
let builtSeed = "";
let drive = new Drive(),
  bounty = 0,
  collected = 0,
  payoutTime = 0;
const struck = new Set<Item>();
function activate(perfect = false) {
  drive.boost();
  pip(perfect ? "perfect" : "overdrive");
  ammo[gun] = cap();
  reload = cool = dash = 0;
  playCue("drive", 0.72);
  puff(add(eye, aim, 2), "#ffdc56");
}
function link() {
  if (drive.active) {
    dash = 0;
    return;
  }
  if (drive.link()) activate();
  else playCue("chain", 0.55, 0, 1 + (drive.chain - 1) * 0.12);
}
import {fruitMesh} from "./fruit"
let rootView=""
let specimen:pc.Entity|undefined, specimenView="",sampleForm=0
import {Transmission} from "./transmission"
let transmission:Transmission|undefined
let shotTime:number|undefined
function reset(prepared?: { root: pc.Entity, worlds: World[] }) {
  tricks.clear(); evolved.clear(); encore=0;
  lighting=undefined;litWorld=undefined;
  transmission?.destroy();transmission=undefined;shotTime=undefined
  benchmark.clear();
  resetRadio();

  clearDust()
  slamRing.clear();
  cutRing.clear();
  cut = undefined;
  cleanCuts = 0;
  hitLog = new DamageLog();
  clearGuide();
  lessonDestination = undefined;
  pendingMineLine = false;
  jobs = salvage(seed);
  lift = null;
  calibrated = 0;
  picked.length = 0;
  direction = new Direction();
  acc = 0;
  airDash = nova = false;
  warningArcs.length = 0;
  bonus = "";
  weakHit = 0;
  impactsThisTick.clear();
  clearImpacts();
  drive = new Drive();
  bonusTime = tapLife = landing = finish = acc = 0;
  snapTried = false;
  bounty = collected = payoutTime = 0;
  struck.clear();
  for (const gate of gates) gate.hoop.destroy();
  gates = [];
  rings = 0;
  if (!root || builtSeed !== seed) {
    if (!prepared) root?.destroy();
    root = prepared?.root ?? new pc.Entity();
    if (!prepared) app.root.addChild(root);
    optics.planet = planetFor(seed);
    planetLight(optics.planet.direction, optics.planet.tint);
    worlds = prepared?.worlds ?? universe(seed, root,opt.Quality);
    optics.sunlight.worlds = worlds;
    builtSeed = seed;
  } else {
    for (const world of worlds) world.restart();
  }
  w = worlds[0];
  for(const world of worlds)placePart(world);
  w.visited = true;
  rank = Array(prices.length).fill(0);
  pods=podCapacity;charge=throwDelay=0;rifts.length=0;
  kills = Array(5).fill(0);
  ammo = guns.map((_,i)=>rounds(i));
  hp = maxHP();
  shield = maxShield();
  elapsed =
    since =
    tier =
    money =
    earned =
    spent =
    mined =
    dealt =
    taken =
    hits =
    shots =
    bought =
    gun =
    reload =
    cool =
    laser =
    kick =
    flash =
    hit =
    burst =
    loud =
    healDelay =
      0;
  alt =
    vy =
    dash =
    dashing =
    jump =
    wave =
    delay =
    hold =
    escape =
    ending =
    flight =
    messageTime =
    spaceTime =
      0;
  battle = -1;
  destination = 3;
  userWaypoint = false;
  particles = [];
  sprint = false;
  land();
}
// Search a spiral around the landing site without advancing the encounter RNG.
function placePart(w:World){
  if(kit.found[w.id]||w.list("part").length)return;
  let best=up,space=-Infinity;
  for(let j=0;j<88;j++){
    const a=w.id*2.13+j*2.4,r=(w.id?11:7)+j*.074;
    const q=unit(v(r*Math.sin(a),w.r,-r*Math.cos(a)));
    const clearance=w.items.reduce((m,o)=>Math.min(m,q.distance(o.n)*w.r-o.rad),Infinity);
    if(clearance>space){best=q;space=clearance}
    if(space>2.3)break;
  }
  new Item(w,"part",best,parts[w.id%6][2]);
}
function land() {
  n = up.clone();
  forward = mul(Z, -1);
  pitch = -0.253;
  airDash = false;
  resetMoves();
  alt = vy = dashing = 0;
  vel = v();
  view();
}
function view() {
  eye = w.point(n, alt + 1.63 - 0.71 * low);
  right = unit(cross(forward, n));
  aim = add(mul(forward, Math.cos(pitch)), n, Math.sin(pitch));
}
function earn(m: number) {
  money += m;
  earned += m;
  if (!payoutTime) playCue("cash", 0.46);
  collected += m;
  payoutTime = 0.85;
}
function drop(o: Item, m: number, heal = false, origin=o.pos) {
  const count=heal?1:Math.min(m,m>10?4:2)
  const axis=unit(cross(o.n,Math.abs(o.n.y)>.94?Z:up)),side=cross(o.n,axis)
  for(let j=0;j<count;j++){
    const a=new Item(w,heal?"heal":"loot",o.n.clone(),Math.floor(m/count)+(j<m%count?1:0))
    // Keep pickup scatter independent of director and encounter rolls.
    const angle=j*tau/count+o.n.x*52+elapsed*12
    const dir=add(mul(axis,Math.cos(angle)),side,Math.sin(angle))
    const slow=opt["Reduced motion"]
    // A dash has already crossed the cluster even if its fragments land
    // out of reach. Keep the normal ballistic arc, bounce and pickup delay.
    if (!heal && o.t === "ore" && struck.has(o) && dashing > 0) a.inReach = true;
    a.last.copy(o.pos)
    a.pos=add(origin,dir,.055)
    a.vel=add(mul(dir,slow?.75:1.65+.55*Math.sin(angle*3)),o.n,slow?2:4.45+.82*Math.cos(angle))
    a.e.setPosition(a.pos)
    if(!heal)a.e.setLocalScale(.133,.179,.133)
  }
}
function tickPickup(o:Item,dt:number){
  const heal=o.t==="heal",slow=opt["Reduced motion"]
  const range=drive.active&&!heal?17:4.5+2*rank[9]
  if(!o.magnet){
    o.vel.addScaled(o.n,-25*dt)
    o.pos.addScaled(o.vel,dt)
    const radial=sub(o.pos,w.c)
    o.n=unit(radial)
    const floor=w.height(o.n)+(heal?.33:.21)
    if(radial.length()<floor){
      o.pos=add(w.c,o.n,floor)
      const speed=o.vel.dot(o.n)
      const bounce=o.groundedAt<0&&!slow
      o.vel.addScaled(o.n,-speed).mulScalar(.46).addScaled(o.n,bounce?-speed*.22:0)
      if(o.groundedAt<0){
        o.groundedAt=o.age
        if(!slow)pulseDust(o.pos,o.n,"tap")
      }
    }
    // A fast slide can carry the player away before the first bounce.
    if(!heal||hp<maxHP()){
      if(o.pos.distance(eye)<range||o.last.distance(eye)<range)o.inReach=true
    }else o.inReach=false
    if(o.inReach&&o.groundedAt>=0&&o.age-o.groundedAt>.18&&o.age>.54){
      o.magnet=true
      o.timer=0
      o.goal.copy(o.pos)
    }
  }
  if(o.magnet){
    o.timer+=dt
    const t=clamp(o.timer/.29)
    const target=add(add(eye,aim,.16),n,-.31)
    o.pos.lerp(o.goal,target,t*t).addScaled(o.n,(slow?.14:.58)*Math.sin(t*Math.PI))
    if(!slow&&t<.91)spark(o.pos,add(o.pos,o.n,.1),"#7ddaff","•",.135)
    const size=1-.86*t*t
    o.e.setLocalScale((heal?1:.133)*size,(heal?1:.179)*size,(heal?1:.133)*size)
    if(t>=1){
      if(heal)hp=Math.min(maxHP(),hp+20)
      else earn(o.i)
      o.kill()
      return
    }
  }
  if(!slow)o.e.rotateLocal(0,dt*(o.magnet?600:122),0)
  o.e.setPosition(o.pos)
}
const warningArcs: {
  dir: Vec;
  life: number;
  shield: boolean;
  loss: number;
  depleted: boolean;
  weight: number;
}[] = [];
let hitLog = new DamageLog();
function hurt(d: number, source: Vec, cause: Threat) {
  if (flight || dashing > 0 || since < 0.29 || ending) return;
  hitLog.record(cause, elapsed, d, shield, hp);
  const weight = severity(Math.min(d, hp + shield), shield > 0 && shield <= d);
  if (source) {
    const dir = unit(flat(sub(source, eye)));
    if (opt.Shake && !opt["Reduced motion"]) movement.strike(dir.dot(right), weight);
    if (warningArcs.length >= 4) warningArcs.shift();
    warningArcs.push({
      dir, weight,
      life: 0.84,
      shield: shield >= d,
      loss: Math.ceil(Math.min(d, hp + shield)),
      depleted: shield > 0 && shield <= d,
    });
  }
  if (shield > 0 && shield <= d) pip("shield");
  since = hold = 0;
  flash = 0.15 + 0.35 * weight;
  taken += Math.min(d, hp + shield);
  hp = Math.max(0, hp - Math.max(0, d - shield));
  shield = Math.max(0, shield - d);
  playCue("shield", 0.56 + weight * 0.38, source ? unit(sub(source,eye)).dot(right)*0.68 : 0, 1.14 - weight*.24);
}
let weakHit = 0;
// A scatter volley generates one readable total for each creature it hits.
const impactsThisTick = new Map<
  Item,
  { sum: number; label?: (typeof particles)[number] }
>();
function frontal(o: Item) {
  return (
    !o.heading.lengthSq() ||
    o.heading.dot(unit(flat(sub(eye, o.pos), o.n))) > 0.48
  );
}
function trail(o: Item) {
  return (
    o.hp +
    (o.trailHP - o.hp) * clamp(1 - (elapsed - o.lastDamage - 0.14) / 0.32)
  );
}
// Two intact crowns protect the first enraged cast. A single break or
// waiting out the warning removes protection, even after a cancelled cast.
function crownGuard(o:Item){
  return o.strain>=8&&o.hp<=o.max*.5&&(!o.furious||(o.turn===0&&o.wind>0))&&
    o.buds.filter(a=>a.hp>0).length===2;
}
function damage(
  o: Item,
  d: number,
  crit = false,
  contact?: Vec,
  counter = false,
  slot = -1,
  shard = -1,
) {
  if (!isFinite(o.hp) || o.hp <= 0 || !(d>0)) return;
  if(o.t==="enemy"&&!counter&&keeperFor(o))d*=.53;
  const power = d,
    breach = exposed(o.broken, slot);
  if (o.t == "enemy") {
    const reaction = response(o, frontal(o), crit);
    if(crownGuard(o))d*=.25;
    if (!counter) {
      if (breach) {
        d *= 2.25;
        crit = true;
      } else d *= reaction.factor * (crit && reaction.factor <= 1 ? 1.5 : 1);
      crit ||= reaction.factor > 1;
      if (reaction.interrupt) {
        o.wind = o.volley = 0;
        o.stun = 0.56;
        o.timer = 1.95;
        reward("CAP BURST   /   VOLLEY STOPPED");
        puff(o.pos, "#b6ff55");
      } else if (reaction.disrupt) {
        o.interrupted = true;
        reward("LEAP BROKEN");
        puff(o.pos, "#ff57c6");
      }
    }
    if (crit) weakHit = .165;
    else if (!impactsThisTick.has(o)) weakHit = 0;
    if (!impactsThisTick.has(o))
      impact(
        contact ?? o.pos,
        o.n,
        eye,
        right,
        crit,
        false,
        gun === 2,
        elapsed,
      );
    dealt += Math.min(d, o.hp);
    o.reactionSide =
      slot >= 0
        ? slot
          ? -1
          : 1
        : contact
          ? clamp(sub(o.pos, contact).dot(o.e.right) / o.rad, -1, 1)
          : 0;
    o.recoil = 1;
    hit = weakHit > 0 ? .165 : .13;
    d = Math.min(d, o.hp);
  }
  const previous = o.hp;
  const strike=o.deposit?.hit(shard,d)
  if(strike){
    if(!strike.damage)return
    d=strike.damage
  }
  o.trailHP = trail(o);
  o.lastDamage = elapsed;
  o.hp -= d;
  if(o.t==="enemy"&&o.strain>=8&&o.hp>0&&previous>o.max*.5&&o.hp<=o.max*.5){
    playCue("warning",.75,0,.8);
    if(crownGuard(o))say("Crown guard   /   Break either gold crown",1.55);
  }
  const prior = impactsThisTick.get(o);
  if(strike&&o.deposit){
    if(o.hp<1e-6)o.hp=0
    fractureOre(o,previous,contact??o.pos,eye,right,!prior,strike.broken)
    const total=o.deposit.payout??=Math.round([16,29,48][o.i]*(1+rank[10]*.15))
    for(const id of strike.broken){
      const origin=o.e.getWorldTransform().transformPoint(shardTips[id])
      drop(o,o.deposit.value(id,total),false,origin)
    }
  }
  if (prior) {
    prior.sum += d;
    if (prior.label) {
      prior.label.s = String(Math.round(prior.sum));
      prior.label.total = prior.sum;
      if (crit) prior.label.c = "#ffd377";
    }
  } else {
    const index = particles.length;
    // A continuous beam keeps one running total until the readout fades.
    const beam = particles.find(p => o.t === "ore" ? p.deposit === o :
      o.t === "enemy" && p.foe === o && elapsed - (p.last ?? 0) < .2);
    const sum = d + (beam ? beam.total ?? Number(beam.s) : 0);
    if (beam) {
      beam.s = String(Math.round(sum));
      beam.last = elapsed;
      beam.total = sum;
      if (crit) beam.c = "#ffd377";
      // Re-anchor a burst to its moving target without restarting the rise.
      if (beam.foe) {
        beam.a.copy(o.pos);
        beam.b.copy(add(o.pos,o.n,1.45));
      }
      if (beam.foe) beam.t = Math.max(beam.t,.28);
      else beam.t = beam.max;
    } else if (opt["Damage numbers"])
      spark(
        o.pos,
        add(o.pos, o.n, 1.45),
        crit ? "#ffd377" : o.t === "ore" ? "#80fff9" : "white",
        String(Math.round(d)),
        0.46,
      );
    if (o.t === "ore" && particles[index]) particles[index].deposit = o;
    if (o.t === "enemy" && particles[index]) {
      Object.assign(particles[index],{foe:o,last:elapsed,total:d});
    }
    impactsThisTick.set(o, {
      sum,
      label: beam || particles[index],
    });
  }
  if (o.t === "enemy" && o.hp > 0) {
    const before = o.broken;
    o.broken = armourAfter(before, o.wear, slot, power, o.hp, o.max, o.i);
    const hpPerPlate = plateStrength(o.i, o.max);
    o.e.render!.meshInstances[0].setParameter(
      "plateWear",
      o.wear.map((d) => Math.min(1, d / hpPerPlate)),
    );
    if (o.broken !== before) {
      pip("armour");
      o.e.render!.meshInstances[0].mesh = cachedMesh(
        o.distantBody?"remoteEnemy":"enemy",
        o.i + 5 * o.broken+20*o.strain,
      );
      for (const side of [0, 1])
        if (exposed(before ^ o.broken, side)) shedPlate(o, side, eye, right);
      if (opt.Hints && bonusTime < 0.5) {
        bonus = "PLATE BROKEN";
        bonusTime = 0.84;
      }
    }
  }
  if (o.hp > 0) return;
  const job = jobFor(o.w.id);
  if (job && recover(job, o.t)) {
    earn(35);
    archive.add(job.id);
    if (!(import.meta.env.DEV && location.search === "?qa"))
      save("crew", [...archive]);
    playCue("unlock", 0.62);
    pip("relay");
    say(
      letters[job.id][0].split(" ·")[0] + "’s log   /   +35 M   /   Bypass −4s",
      4,
    );
  }
  if (o.t === "enemy") {
    for (const bud of o.buds) if (bud.hp > 0) bud.kill();
    collapse(o, eye, right);
  } else {
    o.kill();
    if (o.t !== "ore") {
      puff(o.pos, "#ff6f80");
      playCue("break", 0.72);
    }
  }
  if (o.t === "crown" && o.owner && o.owner.hp > 0) {
    const boss = o.owner;
    boss.wind = boss.follow = 0;
    boss.timer = 2.2;
    boss.exposed = 1.8;
    reward("CROWN BROKEN");
    damage(boss, Math.round(boss.max * 0.13), false, undefined, true);
  } else if (o.t == "ore") {
    mined++;
    if (mined === 1 && !slide) {
      if (dashing > 0) pip("dash");
      else if (w.id === 0) pendingMineLine = true;
      else pip("mine");
    }
    link();
    w.alarm += [6, 9, 14][o.i];

    if (mined == 1 && w.id == 0) {
      spawn("00", false, true);
      if (!currentLesson()) say(
        touch
          ? "Fire or dash through enemies"
          : keyText("LMB fire   /   Q dash through enemies"),
        4,
      );
    }
  } else if (o.t == "enemy") {
    finish = 0.24;
    if ((crit || counter || o.strain >= 8) && !opt["Reduced motion"] && !flight) accent.accent();
    kills[o.i]++;
    if(o.strain>=8&&!w.cleared){
      w.cleared=true;
      const zone=realm(w.id)!;
      if(w.id===9)shield=maxShield();
      if(w.id===10)charge=Math.min(12,charge);
      if(w.id===11)dash=Math.min(1.5,dash);
      earn(90);playCue("heart",.9);
      say(zone.boss+" fell   /   +90 M   /   "+zone.perk,5);
      for(const a of w.items)if(a.hp>0&&["ring","spike","shot","pool"].includes(a.t))a.kill();
    }
    if(w.id<9&&o.expedition&&!w.cleared&&!w.list("enemy").some(a=>a!==o&&a.expedition)){
      w.cleared=true;earn(60);say("Patrol cleared   /   +60 M")
    }
    if (!o.script || !w.paid.has(o.slot)) {
      link();
      if (o.opening && ++bounty === 2) {
        if (pendingMineLine) {
          pip("mine");
          pendingMineLine = false;
        }
        earn(30);
        say(currentLesson() === "launch" ? "First clearance   +30 M" :
          "First clearance   +30 M   /   Visit the supply station", 3);
      }
      drop(o, [5, 8, 10, 12, 25][o.i]);
      if (o.script) w.paid.add(o.slot);
      if (worlds[3].done) shield = Math.min(maxShield(), shield + 4);
      if (worlds[5].done && !nova) {
        nova = true;
        for (const a of w.list("enemy")) {
          const delta = sub(a.pos, o.pos),
            dist = delta.length();
          if (dist > 5 || ray(o.pos, unit(delta), dist, true).dist < dist)
            continue;
          spark(o.pos, a.pos, "#ffb447", "", 0.22);
          damage(a, 24, false, undefined, true);
        }
        nova = false;
      }
    }
    if (o.i == 4 || (hp < 70 && kills.reduce((a, b) => a + b) % 8 == 0))
      drop(o, 0, true);
  } else if (o.t == "node" || o.t == "tendril") {
    w.alarm = Math.max(0, w.alarm - 12);
    if (o.t == "node") w.severed.push(elapsed + 45);
    else {
      const connected = w.list("tendril").length;
      say(
        connected ? "One tendril left" : circuits[tier] + " · Heart ready",
        2.5,
      );
      playCue(connected ? "vine" : "unlock", 0.72);
    }
    drop(o, o.t == "node" ? 12 : 10);
  } else if (o.t == "pod") {
    if (eye.distance(o.pos) < 2.5) hurt(12, o.pos, "pod");
    for (let e of w.list("enemy"))
      if (e.pos.distance(o.pos) < 4)
        damage(e, 45 * (1 - e.pos.distance(o.pos) / 6));
    for (let a of w.list("pod"))
      if (a.pos.distance(o.pos) < 4 && !a.timer) a.timer = 0.12;
    if (w.list("pool").length < 6) {
      let a = new Item(w, "pool", o.n);
      a.place(0.14);
      a.e.setLocalScale(2, 1, 2);
    }
  }
}
function sphere(a: Vec, d: Vec, b: Vec, r: number) {
  let off = sub(b, a),
    p = off.dot(d),
    s = r * r - off.lengthSq() + p * p;
  return s >= 0 && p + Math.sqrt(s) > 0
    ? Math.max(0, p - Math.sqrt(s))
    : Infinity;
}
function capCenter(o: Item) {
  return o.e
    .getWorldTransform()
    .transformPoint(v(0, 2.44 + o.pose[2] * 0.08, 0.11));
}
function ray(a: Vec, d: Vec, range: number, coverOnly = false) {
  let slot = -1,
    dist = range,
    shard=-1,
    obj: Item | undefined;
  for (let o of w.items) {
    if (
      o.hp <= 0 ||
      (o.t === "crown" && !o.e.enabled) ||
      !(
        o.t == "rock" ||
        o.t == "trunk" ||
        (!coverOnly &&
          ["enemy", "crown", "ore", "tendril", "node", "pod"].includes(o.t))
      )
    )
      continue;
    let t = sphere(a, d, o.pos, o.rad);
    let facet=-1
    if(o.deposit){
      if(sphere(a,d,o.pos,1.67)>=dist)continue
      const inv=new pc.Mat4().invert(o.e.getWorldTransform())
      const hit=o.deposit.trace(inv.transformPoint(a),inv.transformVector(d))
      t=hit.distance
      facet=hit.index
    }
    if (o.t === "trunk") {
      // Intersect the finite stem along the local surface normal.
      const rel = sub(a, o.e.getPosition()),
        h = rel.dot(o.n),
        s = d.dot(o.n);
      const A = 1 - s * s,
        B = rel.dot(d) - h * s,
        C = rel.lengthSq() - h * h - o.rad * o.rad;
      const disc = B * B - A * C;
      t = Infinity;
      if (A <= 1e-8 && C <= 0) {
        const y0 = -h / s,
          y1 = (o.stemHeight * 0.86 - h) / s;
        if (Math.max(y0, y1) >= 0) t = Math.max(0, Math.min(y0, y1));
      } else if (disc >= 0 && A > 1e-8) {
        const enter = (-B - Math.sqrt(disc)) / A,
          exit = (-B + Math.sqrt(disc)) / A;
        const top = o.stemHeight * 0.86;
        if (Math.abs(s) < 1e-6) {
          if (h >= 0 && h <= top && exit >= 0) t = Math.max(0, enter);
        } else {
          const y0 = -h / s,
            y1 = (top - h) / s,
            near = Math.max(0, enter, Math.min(y0, y1));
          if (near <= Math.min(exit, Math.max(y0, y1))) t = near;
        }
      }
    }
    // The moving cap extends above the body. Test it in its animated pose.
    if (o.t === "enemy" && o.i === 1)
      t = Math.min(t, sphere(a, d, capCenter(o), 0.57));
    let plate = -1;
    if (o.t === "enemy") {
      // Transform the ray into the same pose as the plates, including squash and recoil.
      const inverse = new pc.Mat4().invert(o.e.getWorldTransform());
      const start = inverse.transformPoint(a),
        dir = inverse.transformVector(d);
      const scale = dir.length();
      dir.normalize();
      for (const side of [0, 1]) {
        const r = sizes[o.i] * (exposed(o.broken, side) ? 0.28 : 0.405);
        const distance =
          sphere(start, dir, v(...shoulder(o.i, side)), r) / scale;
        if (distance < t) {
          plate = side;
          t = distance;
        }
      }
    }
    if (t < dist) {
      shard=facet
      slot = plate;
      dist = t;
      obj = o;
    }
  }
  if (sphere(a, d, w.c, w.r + 0.55) < dist)
    for (let t = 0.15; t < dist; t += 0.2) {
      let q = sub(add(a, d, t), w.c);
      if (q.length() < w.height(unit(q)) - 0.04) {
        dist = t;
        obj = undefined;
        break;
      }
    }
  return { obj, p: add(a, d, dist), dist, slot: obj ? slot : -1,shard:obj?shard:-1 };
}
let pods = podCapacity, charge = 0, throwDelay = 0;
const rifts:Rift[] = [];
function newRift(center:Vec, thrown:boolean,boost=1) {
  const up=unit(sub(center,w.c));
  rifts.push({
    source:thrown?add(add(eye,aim,.83),right,-.26):center.clone(),center:center.clone(),
    up,age:0,travel:thrown?.38:0,span:thrown?.88:.42,
    radius:thrown?6.6:evolved.has(4)?4.9:3.6,power:thrown?92*(1+rank[0]*.2):(evolved.has(4)?52:39)*boost,
    thrown,resolved:false
  });
  playCue(thrown?"plunge":"chain",.52,0,thrown?.88:1.27);
}
function tossPod(){
  if(flight || throwDelay>0 || !pods)return;
  const hit=ray(eye,aim,13);
  const at=hit.dist<13?add(hit.p,aim,-.32):add(eye,aim,10);
  const q=unit(sub(at,w.c));
  newRift(w.point(q,.92),true);
  if(pods===podCapacity)charge=worlds[10].cleared?12:rechargeTime;
  pods--;throwDelay=.68;
}
function clearLine(a:Vec,b:Vec) {
  const delta=sub(b,a),len=delta.length();
  return len<.01 || ray(a,unit(delta),len,true).dist>=len-.03;
}
function tickRifts(dt:number) {
  throwDelay=Math.max(0,throwDelay-dt);
  if(pods<podCapacity&&(charge-=dt)<=0){
    pods++;
    charge=pods===podCapacity?0:worlds[10].cleared?12:rechargeTime;
  }
  for(let i=rifts.length-1;i>=0;i--){
    const field=rifts[i];
    field.age+=dt;
    const t=(field.age-field.travel)/field.span;
    if(field.resolved){
      if(field.age>field.travel+field.span+.42)rifts.splice(i,1);
      continue;
    }
    if(t<0)continue;
    const {center,radius,power,thrown}=field;
    if(t-dt/field.span<0)playCue("drive",.47,0,.72);
    for(const target of w.items){
      if(target.hp<=0||!(target.t==="enemy"||target.t==="shot"||target.t==="loot"))continue;
      const delta=sub(center,target.pos),d=delta.length();
      if(d>radius||!clearLine(center,target.pos))continue;
      if(target.t==="shot"){
        if(!target.returned) {spark(target.pos,center,"#87faff");target.kill()}
        continue;
      }
      if(target.t==="loot"){target.magnet=true;continue}
      if(target.age<1)continue;
      if(!target.stage && target.i!==4 && d>target.rad){
        const speed=(thrown?9.5:6)*(target.i===3?.42:1);
        target.n=move(target.n,unit(flat(delta,target.n)),Math.min(d-target.rad,dt*speed*(.36+t)),target.rad);
      }
      if(t>=1){
        if(thrown && target.i!==4 && !target.stage){
          target.wind=target.volley=0;
          target.stun=.53;
        }
        damage(target,Math.round(power*(1-.48*d/radius)),false,target.pos,true);
      }
    }
    if(t>=1){
      field.resolved=true;
      puff(center,"#b68aff");
      playCue("heavy",thrown?.91:.54,0,thrown?.74:1.14);
      playCue("shatter",.42,0,1.31);
    }
  }
}
function keeperFor(ally:Item){
  if(ally.strain===4||ally.i===4)return;
  return w.items.find(a=>a.t==="enemy"&&a.strain===4&&a.hp>0&&a.age>=1&&!a.broken&&
    !a.stun&&!a.wind&&a.pos.distance(ally.pos)<6&&clearLine(a.pos,ally.pos));
}
function drawCast(o:Item){
  ctx.save();
  ctx.strokeStyle=o.pattern===4?"#d3ff77":"#86faff";
  ctx.lineWidth=2.6;
  const radius=castRadius(o);
  for(const center of o.marks){
    const u=unit(cross(center,Math.abs(center.z)>.95?X:Z)),vAxis=cross(center,u);
    ctx.beginPath();
    let pen=false;
    for(let j=0;j<=32;j++){
      const t=tau*j/32;
      const pos=w.point(unit(add(add(center,u,Math.cos(t)*radius/w.r),vAxis,Math.sin(t)*radius/w.r)),.11);
      if(sub(pos,eye).dot(aim)<.4){pen=false;continue}
      const q=project(pos);
      if(pen)ctx.lineTo(q.x,q.y);else ctx.moveTo(q.x,q.y);
      pen=true;
    }
    ctx.stroke();
  }
  if(o.marks.some(p=>p.distance(n)*w.r<radius)&&alt<1.1)
    label(o.pattern===4?"SIDESTEP":"MOVE",fx.width/2,fx.height*.58,ctx.strokeStyle);
  ctx.restore();
}
function drawPowers(){
  const foes = rifts.length ? w.list("enemy").map(o=>o.pos) : [];
  for(const field of rifts) {
    if(clearLine(eye,field.center))drawRift(ctx,field,eye,aim,right,project,opt["Reduced motion"],opt.Flashes,foes);
  }
  for(const a of w.items){
    if(a.hp<=0||a.t!=="enemy"||a.age<1)continue;
    if(a.strain>=8&&a.wind>0&&a.marks.length)drawCast(a);
    if(a.strain===3&&a.wind>0){
      dangerZone(a);
      if(n.distance(a.goal)*w.r<2.45&&alt<1.2)
        label("ROOTS  ·  MOVE",fx.width/2,fx.height*.36,"#ffbe68");
    }
    const guard=keeperFor(a);
    if(!guard && a.bloomTime<=0)continue;
    if(sub(a.pos,eye).dot(aim)<.6||!clearLine(eye,a.pos))continue;
    if(guard&&sub(guard.pos,eye).dot(aim)>.6&&clearLine(eye,guard.pos)){
      const from=project(guard.pos),to=project(a.pos);
      ctx.save();ctx.strokeStyle="#74f7ff";ctx.lineWidth=2;ctx.globalAlpha=.78;
      ctx.setLineDash([7,6]);ctx.lineDashOffset=opt["Reduced motion"]?0:-elapsed*24;
      ctx.beginPath();ctx.moveTo(from.x,from.y);ctx.quadraticCurveTo((from.x+to.x)*.5,Math.min(from.y,to.y)-30,to.x,to.y);ctx.stroke();ctx.restore();
      halo(a.pos,.69,"#35b0f961");
    }
    if(a.bloomTime>0)halo(a.pos,.65,"#ff669566");
  }
}

function loadGun() {
  if (!drive.active && !reload && ammo[gun] < cap()) {
    trigger = false;
    tapLife = 0;
    snapTried = false;
    reloadLength = reload = (oddities[gun-5]?.load??[1.15, 1.35, 1.5, 1.28, 1.68][gun])*mods(gun).load * (1 - rank[3] * 0.18);
    playCue("load", 0.33);
  }
}
function reward(text: string) {
  bonus = text;
  bonusTime = 0.88;
  playCue("reward", 0.72);
}
function reloadPressed() {
  if (!reload) {
    loadGun();
    return;
  }
  if (snapTried) return;
  snapTried = true;
  if (canSnap(1 - reload / reloadLength)) {
    reload = 0;
    ammo[gun] = cap();
    reward("QUICK RELOAD");
  }
}
function equip(i: number) {
  if (owned(i)) {
    if(!models[i]){models[i]=equipment(i);models[i].enabled=false}
    trigger = false;
    tapLife = 0;
    gun = i;
    reload = 0;
    kick = 0.17;
    playCue("equip", 0.72);
  }
}
// A seam flashes gold while a nearby plate is in range. The preview and
// the burst share the same occlusion test so a trunk protects both sides.
const burstRadius = 6;
function cutTargets(ore: Item) {
  return w.list("enemy").filter((foe) => {
    if (foe.i === 4 || foe.age < 1 || foe.stage) return false;
    const delta = sub(foe.pos, ore.pos);
    const d = delta.length();
    return d <= burstRadius && ray(ore.pos, unit(delta), d, true).dist >= d;
  });
}
function shatterPulse(ore: Item, targets: Item[]) {
  if (!targets.length) return 0;
  pulseLife = 0.42;
  pulseCenter = ore.n.clone();
  playCue("impact", 0.7, 0, 1.18);
  let caught = 0;
  for (const foe of targets) {
    if (foe.hp <= 0) continue;
    caught++;
    const transform = foe.e.getWorldTransform();
    const plate = (side: number) =>
      transform.transformPoint(v(...shoulder(foe.i, side)));
    const nearest =
      plate(0).distance(ore.pos) <= plate(1).distance(ore.pos) ? 0 : 1;
    const slot = exposed(foe.broken, nearest) ? 1 - nearest : nearest;
    const contact = plate(slot);
    if (!opt["Reduced motion"]) spark(ore.pos, contact, "#ffda72", "", 0.18);
    foe.wind = foe.volley = foe.follow = 0;
    foe.stun = Math.max(foe.stun, 0.55);
    foe.timer = Math.max(foe.timer, 0.9);
    const power = 18;
    // Split one intact plate regardless of difficulty without scaling health damage.
    foe.wear[slot] = Math.max(
      foe.wear[slot],
      plateStrength(foe.i, foe.max) - power,
    );
    damage(foe, power, false, contact, true, slot);
  }
  return caught;
}
// A beam aimed through a gap may resume the closest visible face of
// that deposit. Ordinary shots use only exact triangle intersections.
function beamRay(range=9){
  const direct=ray(eye,aim,range)
  if(!mine||direct.obj?.deposit)return direct
  let o:Item|undefined,limit=Math.min(9,direct.dist)
  for(const candidate of w.items){
    if(!candidate.deposit||candidate.hp<=0)continue
    const t=sphere(eye,aim,candidate.pos,.9)
    if(t<limit){limit=t;o=candidate}
  }
  if(!o?.deposit)return direct
  const matrix=o.e.getWorldTransform()
  let best=direct,alignment=-1
  for(let i=0;i<shardTips.length;i++){
    if(!o.deposit.health[i])continue
    const direction=unit(sub(matrix.transformPoint(shardTips[i]),eye))
    if(aim.dot(direction)<=alignment)continue
    const candidate=ray(eye,direction,9)
    if(candidate.obj===o){best=candidate;alignment=aim.dot(direction)}
  }
  return best
}
function shoot() {
  const tap = cut;
  cut = undefined;
  if (flight || (hold && mine)) return;
  if (tap && tap.ore.w === w) {
    const { ore, point } = tap;
    const outcome = takeCut(ore);
    if (outcome === "split") {
      const gain = Math.min(maxShield() - shield, 8);
      shield += gain;
      cleanCuts++;
      earn(4);
      const targets = cutTargets(ore);
      damage(ore, ore.hp, false, point);
      const caught = shatterPulse(ore, targets);
      puff(point, "#ffcf50");
      playCue("ring", 0.68, 0, 1.26);
      reward(
        "CLEAN CUT   +4 M" +
          (gain > 0 ? "   +" + Math.ceil(gain) + " SHIELD" : "") +
          (caught ? "   /   " + caught + " STAGGERED" : ""),
      );
      return;
    }
    if (outcome === "miss") reward("OFF BEAT   /   KEEP MINING");
  }
  let muzzle = add(
    add(add(eye, aim, 1.31), right, 0.142),
    cross(right, aim),
    -0.235,
  );
  if (mine) {
    if (laser <= 0) {
      laser = drive.active ? 0.05 : 0.1;
      const {obj,p,slot,shard}=beamRay()

      spark(muzzle, p, "#43ffee");
      playCue("mine", 0.21);
      if (obj)
        damage(
          obj,
          4 * (1 + 0.35 * rank[8]) * (obj.t == "enemy" ? 0.2 : 1),
          false,
          p,
          false,
          slot,shard,
        );
    }
    return;
  }
  if (!drive.active && !ammo[gun]) loadGun();
  if (reload || cool > 0 || !(trigger || (fire && (gun === 0 || gun === 3 || gun===11)))) return;
  trigger = false;
  tapLife = 0;
  const mod=mods(gun),power=(1+rank[0]*.2)*mod.power*(ammo[gun]===cap()&&!drive.active?mod.opener:1),special=evolved.has(gun);
  if (!drive.active) ammo[gun]--;
  dash=Math.max(0,dash-mod.slip/Math.max(1,(oddities[gun-5]?.rate??[8,1.45,2.5,7.4,1.25][gun])*.4));
  shots++;
  const strange=oddities[gun-5];
  cool = (drive.active ? 0.66 : 1) / (strange?.rate??[8, 1.45, 2.5, 7.4, 1.25][gun]) / (1 + rank[1] * 0.15)/mod.rate;
  if(strange){
    kick=strange.kick;burst=.07;
    playCue(strange.cue,gun===11?.35:.78,.04,strange.tone);
    if(tricks.shoot(gun,w,eye,aim,right,muzzle,power,special))hits++;
    return;
  }
  const doubleShot=gun===0&&special&&++encore%4===0;
  kick = [0.08, 0.23, 0.14, 0.09, 0.18][gun];
  burst = 0.07;
  playCue(
    (["rivet","scatter","arc","spit","pulse"] as const)[gun],
    gun === 1 ? 1.08 : 0.86,
    0.055,
    drive.active ? 1.1 : 1,
  );
  let good = false;
  for (let i = 0; i < (gun == 1 ? 8 : 1); i++) {
    let a = i * 2.4 + shots * 0.73,
      s = gun == 1 ? (special?.022:.033) * Math.sqrt(i) : gun ? 0 : 0.006;
    let d = unit(
      add(add(aim, right, s * Math.sin(a)), cross(right, aim), s * Math.cos(a)),
    );
    let { obj, p, dist, slot, shard } = ray(eye, d, [45, 20, 28, 32, 23][gun]);
    spark(
      muzzle,
      p,
      gun === 4 ? "#c894ff" : gun === 3 ? "#ff739e" : gun == 2 ? "#86eaff" : "#ffc663",
      "",
      gun == 2 ? 0.16 : 0.066,
    );
    if (
      i === 0 &&
      dist < [45, 20, 28, 32, 23][gun] &&
      obj?.t !== "enemy" &&
      obj?.t !== "ore"
    )
      impact(p, obj?.n ?? n, eye, right, false, true, gun === 2, elapsed,
        obj?.t==="trunk" || obj?.t==="tendril" || obj?.t==="pod");
    if(doubleShot){spark(add(muzzle,right,-.12),p,"#60faff","",.13);playCue("weak",.38,0,1.4)}
    if(gun===4) newRift(obj?.t==="enemy" ? obj.pos : add(p,d,-.18),false,power);
    if (!obj) continue;
    let base = [14, 9, 35, 11, 21][gun] * power * (doubleShot||(special&&gun===1&&i===0)?2:1);
    if (obj.t == "enemy") good = true;
    damage(
      obj,
      base *
        (obj.t == "ore" ? 0.25 : 1) *
        (gun == 1
          ? 1 - 0.55 * clamp((dist - 8) / 12)
          : gun
            ? 1
            : 1 - 0.25 * clamp((dist - 30) / 15)),
      obj.t == "enemy" &&
        slot < 0 &&
        sub(p, obj.pos).dot(obj.n) > 0.44 * obj.rad,
      p,
      false,
      slot,shard,
    );
    if (gun===3 && obj.t==="enemy" && obj.hp>0) {
      obj.bloomCount=obj.bloomTime>0?obj.bloomCount+1:1;
      obj.bloomTime=2;
      if(obj.bloomCount>=(special?2:3)){
        obj.bloomTime=obj.bloomCount=0;
        const at=obj.pos.clone();
        puff(at,"#ff749c");playCue("fracture",.62,0,1.18);
        for(const other of w.list("enemy")){
          if(other.pos.distance(at)>4.2||!clearLine(at,other.pos))continue;
          spark(at,other.pos,"#ff77bb","",.24);
          damage(other,Math.round((other===obj?36:23)*power),false,other.pos,true);
        }
      }
    }
    if (gun == 2 && obj.t == "enemy") {
      let left = special?4:2;
      for (let e of w.list("enemy"))
        if (
          e != obj &&
          e.pos.distance(obj.pos) < 5 &&
          left &&
          ray(obj.pos, unit(sub(e.pos, obj.pos)), e.pos.distance(obj.pos), true)
            .dist >= e.pos.distance(obj.pos)
        ) {
          left--;
          damage(e, 16 * power);
          spark(obj.pos, e.pos, "#66faff", "", 0.16);
        }
    }
  }
  if (good) hits++;
}
function spawn(group: string, script = false, opening = false) {
  let k = 0;
  let slot = 0;
  for (let char of group) {
    if (w.list("enemy").length >= 24) break;
    const zone=realm(w.id);
    let i = char==="N"?zone!.kind:char==="B"?4:char==="5"?1:char==="6"?0:+char,
      q = n;
    for (let j = 0; j < 16; j++) {
      let a = opening
        ? (slot ? 1 : -1) * (0.22 + w.rng() * 0.25)
        : ((k++ % 9) - 4) * 0.42 + w.rng() * 0.27;
      q = unit(
        add(
          n,
          add(mul(forward, Math.cos(a)), right, Math.sin(a)),
          (9 + w.rng() * 7) / w.r,
        ),
      );
      if (
        w.items.every(
          (o) =>
            o.t==="part" || o.hp <= 0 || o.n.distance(q) * w.r > o.rad + (i === 4 ? 1.58 : 1.1),
        )
      )
        break;
    }
    // Sample a wider arc if the preferred approach is blocked.
    const clearance = [0.65, 0.79, 0.74, 1.07, 1.52][i];
    for (
      let j = 0;
      j < 48 &&
      w.items.some(
        (o) => o.t!=="part" && o.hp > 0 && o.n.distance(q) * w.r < o.rad + clearance,
      );
      j++
    ) {
      const a = j * 2.39996;
      q = unit(
        add(
          n,
          add(mul(forward, Math.cos(a)), right, Math.sin(a)),
          (10 + (j % 8)) / w.r,
        ),
      );
    }
    // Arrivals get a clear lane onto the landing apron. Search around the
    // actual player so the guardian can emerge anywhere around the sphere.
    if(zone){
      for(let j=0;j<24;j++){
        const theta=(slot-(group.length-1)*.5)*.44+Math.ceil(j/2)*(j%2?1:-1)*.31;
        const trial=unit(add(n,add(mul(forward,Math.cos(theta)),right,Math.sin(theta)),(9.4+j%3)/w.r));
        if(w.items.some(a=>a.t!=="part"&&a.hp>0&&a.n.distance(trial)*w.r<a.rad+clearance+.28))continue;
        if(!clearLine(eye,w.point(trial,1)))continue;
        q=trial;break;
      }
    }
    let o = new Item(w, "enemy", q, i);
    if(zone&&(char==="N"||char==="B")){
      o.strain=w.id-9+(char==="B"?8:5);
      o.expedition=true;
      o.e.render!.meshInstances[0].mesh=cachedMesh("enemy",i+20*o.strain);
      if(o.strain===6||o.strain===9){
        const wing=make("wing",o.strain,o.e)
        wing.render!.meshInstances[0].setParameter("gait",o.gait)
        o.wing=wing
      }
    }else if(!opening && slot===group.indexOf(char)){
      if(i===1&&(w.id===7||script&&tier>=1&&difficulty>0))o.strain=1
      if(i===0&&(w.id===8||script&&tier>=2&&difficulty>0))o.strain=2
      if(char==="5")o.strain=3;
      if(char==="6")o.strain=4;
      if(o.strain)o.e.render!.meshInstances[0].mesh=cachedMesh("enemy",o.i+20*o.strain)
    }
    o.opening = opening;
    o.flank = slot % 2 ? -1 : 1;
    o.hp = o.max = Math.round(
      (o.strain>=8?zone!.hp:o.strain===4?76:[42, 65, 78, 180, 450][i]) * (0.8 + 0.2 * difficulty) * (1 + 0.1 * tier),
    );
    o.mult = [0.65, 1, 1.25][difficulty] * [1, 1.08, 1.16, 1.25][tier];
    o.timer = 1.2 + w.rng();
    o.script = script;
    o.slot = wave + ":" + group + ":" + slot++;
    o.last = q.clone();
    o.place(-1);
    if (i === 4) {
      if(!zone)pip("boss");
      for (const sign of [-1, 1]) {
        const bud = new Item(w, "crown", q, sign);
        bud.owner = o;
        bud.hp = bud.max = 36;
        bud.rad = 0.49;
        bud.e.enabled = false;
        o.buds.push(bud);
      }
    }
  }
  playCue("spawn", 0.72);
}
function move(
  q: Vec,
  dir: Vec,
  amount: number,
  radius: number,
  world = w,
  clearance = 0,
) {
  const count = Math.max(
    1,
    Math.ceil((dir.length() * Math.abs(amount)) / 0.32),
  );
  let next = q;
  for (let i = 0; i < count; i++) {
    const previous = next;
    next = unit(add(next, flat(dir, next), amount / (count * world.r)));
    for (let o of world.items)
      if (
        o.hp > 0 &&
        ((o.t == "rock" && clearance < 2.6) ||
          (o.t == "trunk" && clearance < o.stemHeight))
      ) {
        let gap = (radius + o.rad) / world.r;
        if (next.distance(o.n) < gap) {
          let out = unit(
            flat(next.distance(o.n) < 1e-6 ? previous : next, o.n),
          );
          if (!out.lengthSq())
            out = unit(cross(o.n, Math.abs(o.n.x) > 0.9 ? Z : X));
          next = unit(add(o.n, out, Math.tan(2 * Math.asin(gap / 2))));
        }
      }
  }
  return next;
}
function spit(o: Item, target: Vec, spread = 0) {
  const d = unit(sub(target, o.pos));
  const lateral = unit(cross(d, o.n));
  const shot = new Item(w, "shot", o.n, o.strain>=5?realm(w.id)!.hue:o.i === 1 ? 0xb9ff38 : 0xff6950);
  shot.owner = o;
  shot.pos = o.pos.clone();
  shot.vel = mul(unit(add(d, lateral, spread)), o.i === 1 ? 12 : 11);
  shot.mult = o.mult * (o.i === 1 ? 0.66 : 1);
  shot.e.setPosition(shot.pos);
  shot.e.setLocalScale(0.21, 0.21, 0.21);
}
function pulse(o: Item) {
  const a = new Item(w, "ring", o.n, realm(w.id)?.hue??pink);
  a.strain = o.strain;
  a.mult = o.mult;
  a.place(0.21);
  playCue("pulse", 0.72);
}
const windTime=(o:Item)=>o.strain>=8?(o.pattern===4||o.pattern===0?1.42:1.08):o.strain===6?.7:o.strain===3?1.25:o.strain===2?.89:o.strain===1?1.05:windup[o.i]
const foeName=(o:Item)=>o.strain>=8?realm(o.w.id)!.boss:o.strain>=5?realm(o.w.id)!.native:o.strain===3?"Rootcaller":o.strain===4?"Veilkeeper":o.strain===1?"Choirmouth":o.strain===2?"Bellback":species[o.i]
// Lock both the tell and its exact ground footprint at cast start.
function prepareCast(o:Item){
  // The first enraged move is always the world's signature attack.
  if(!o.furious&&o.hp<=o.max*.5){o.turn=0;o.furious=true;}
  o.pattern=cast(w.id,o.turn,o.furious,w.list("enemy").length-1);
  o.marks=[];
  if(o.pattern===0){
    o.marks.push(n.clone());
    if(o.furious)for(const s of [-1,1])o.marks.push(unit(add(n,right,s*4/w.r)));
  }else if(o.pattern===4){
    const axis=unit(flat(o.n,n));
    for(let j=-3;j<=3;j++)o.marks.push(unit(add(n,axis,j*2.05/w.r)));
  }
}
function castRadius(o:Item){ return o.pattern===4?1.43:2.36 }
function guardianAttack(o:Item){
  switch(o.pattern){
    case 0: case 4:{
      const fault=o.pattern===4;
      if(alt<1.1 && o.marks.some(p=>p.distance(n)*w.r<castRadius(o)))
        hurt((fault?25:19)*o.mult,o.pos,fault?"fault":"frost");
      for(const p of o.marks){
        const spike=new Item(w,"spike",p,realm(w.id)!.hue);
        spike.place(-.1);puff(spike.pos,fault?"#d1ff7d":"#91eaff");
      }
      playCue("shatter",.86);break;
    }
    case 1: case 5:
      pulse(o);
      if(o.pattern===5)o.follow=.95;
      break;
    case 2:{
      const count=o.furious?4:2;
      for(let j=-count;j<=count;j++)spit(o,o.goal,j*.165);
      playCue("volley",.8);break;
    }
    case 3:
      spawn(o.furious?"NNN":"NN");playCue("vine",.7);break;
  }
  o.exposed=o.furious?.79:1.22;
}
function attack(o: Item) {
  const i = o.i;
  if(o.strain>=8)guardianAttack(o);
  else if(o.strain===5){
    for(const s of [-1,1])spit(o,o.goal,s*.068);
    o.flank*=-1;playCue("spit",.7);
  }else if(o.strain===6){
    if(o.n.distance(n)*w.r<2&&alt<1)hurt(11*o.mult,o.pos,"venom");
    if(w.list("pool").length<5){
      const pool=new Item(w,"pool",o.n);
      pool.strain=6;pool.place(.11);pool.e.setLocalScale(2,1,2);
    }
    o.flank*=-1;
  }else if(o.strain===3){
    const ground=w.point(o.goal,.08);
    if(n.distance(o.goal)*w.r<2.45&&alt<1.2)hurt(18*o.mult,o.pos,"roots");
    for(let j=0;j<14;j++){
      const a=j*tau/14;
      const foot=add(ground,flat(v(Math.sin(a),0,Math.cos(a)),o.goal),1.62);
      spark(foot,add(foot,o.goal,1.35),"#ff9535","",.34);
    }
    puff(ground,"#ff9543");playCue("vine",.78);
    o.exposed=.48;
  }else if(o.strain===1){
    const ally=w.list("enemy").find(a=>a!==o&&a.hp<a.max&&a.pos.distance(o.pos)<9)
    if(ally){
      ally.hp=Math.min(ally.max,ally.hp+16)
      spark(o.pos,ally.pos,"#64ffda","+16",.46)
    }
    for(const spread of [-.26,0,.26])spit(o,o.goal,spread)
    playCue("volley",.65)
  }else if(o.strain===2){
    pulse(o);o.flank*=-1
  }else if (i === 1) {
    spit(o, o.goal);
    o.volley = 2;
    o.follow = 0.26;
    playCue("spit", 0.48, unit(sub(o.pos, eye)).dot(right));
  } else if (i === 4) {
    const rage = o.hp < o.max / 2;
    if (o.pattern === 2) spawn("00", o.script);
    else if (o.pattern === 1) {
      const count = rage ? 3 : 2;
      for (let j = -count; j <= count; j++) spit(o, o.goal, j * 0.21);
      playCue("volley", 0.72);
    } else {
      pulse(o);
      if (rage) o.follow = 0.88;
    }
    o.exposed = rage ? 1.15 : 1.55;
  } else if (i === 0) {
    if (o.n.distance(n) * w.r < 2 && alt < 1) hurt(10 * o.mult, o.pos, "bite");
    o.flank *= -1;
  } else {
    o.stage = 1;
    o.vel = o.n.clone();
    o.interrupted = o.connected = false;
    playCue(i === 2 ? "leap" : "charge", 0.72);
  }
  o.recovery = 0.34;
  o.turn++;
  o.timer =
    o.strain>=8?(o.furious?1.63:2.28):o.strain===5?1.95:o.strain?3.25:[1.2, 2.4, 3.5, 4, 3.8][i] * (i == 4 && o.hp < o.max / 2 ? 0.85 : 1);
}
function attackWindow(o: Item) {
  let active = 0,
    heavy = false;
  for (const other of w.items) {
    if (
      other === o ||
      other.t !== "enemy" ||
      other.hp <= 0 ||
      !(other.wind > 0 || other.stage || other.volley)
    )
      continue;
    active++;
    if (other.i >= 2) heavy = true;
  }
  return canCommit(o.i, active, heavy);
}
function enemy(o: Item, dt: number) {
  let i = o.i,
    d = o.n.distance(n) * w.r,
    dir = unit(flat(n, o.n)),
    r = o.rad;
  if(o.strain>=5){
    // Hysteresis in metres along the surface. All rig channels and damage
    // sockets remain on the same entity when swapping the shared mesh.
    const distance=[8,11,16,21][opt.Quality]*(o.i===4?1.37:1)
    const far=d>(o.distantBody?distance*.83:distance)
    if(far!==o.distantBody){
      o.distantBody=far
      o.e.render!.meshInstances[0].mesh=cachedMesh(far?"remoteEnemy":"enemy",i+5*o.broken+20*o.strain)
      if(o.wing)o.wing.render!.meshInstances[0].mesh=cachedMesh("wing",o.strain+(far?20:0))
    }
  }
  o.bloomTime=Math.max(0,o.bloomTime-dt);
  o.timer -= dt;
  if(crownGuard(o)&&!o.furious&&!o.wind){
    o.timer=Math.min(o.timer,.12);
    o.exposed=Math.min(o.exposed,.28);
  }
  o.exposed = Math.max(0, o.exposed - dt);
  if (o.follow > 0 && (o.follow -= dt) <= 0) {
    if (i === 1 && o.volley > 0) {
      const target = add(eye, n, -0.48);
      if (o.volley === 1)
        target.addScaled(
          vel,
          Math.min(0.22, d / 32, 1.6 / Math.max(0.1, vel.length())),
        );
      spit(o, target);
      o.volley--;
      o.recovery = 0.34;
      if (o.volley) o.follow = 0.26;
      playCue("spit", 0.48, unit(sub(o.pos, eye)).dot(right));
    } else if (i === 4) pulse(o);
  }
  if (o.age < 1) {
    o.place((o.age - 1) * r * 2);
    return;
  }
  const before = o.n;
  o.recoil = Math.max(0, o.recoil - dt * 6);
  o.recovery = Math.max(0, o.recovery - dt);
  o.stun = Math.max(0, o.stun - dt);
  let y = 0;
  if (o.stage) {
    o.stage += dt * (i === 2 ? 1.32 : 2.05);
    const f = clamp(o.stage - 1);
    const q = unit(v().lerp(o.vel, o.goal, f));
    o.n = move(q, v(), 0, r);
    const crash = i === 3 && q.distance(o.n) * w.r > 0.19;
    if (i === 2) y = Math.sin(f * Math.PI) * 2.65;
    else if (
      !crash &&
      !o.connected &&
      o.n.distance(n) * w.r < 1.52 &&
      alt < 1.4
    ) {
      o.connected = true;
      hurt(24 * o.mult, o.pos, "charge");
    }
    if (f >= 1 || crash) {
      o.stage = 0;
      o.recovery = 0.34;
      if (i === 2) {
        if (!o.interrupted && o.n.distance(n) * w.r < 2.45 && alt < 1.4)
          hurt(18 * o.mult, o.pos, "leap");
        if(o.strain===7&&!o.interrupted)pulse(o);
        if (o.interrupted) o.exposed = 0.92;
      } else if (crash || !o.connected) o.exposed = crash ? 1.85 : 1.3;
      puff(o.pos, o.exposed ? "#ffdc51" : "#ff8960");
    }
  } else if (o.wind > 0) {
    o.wind -= dt;

    if (o.wind <= 0) attack(o);
  } else if (
    !o.stun &&
    !o.exposed &&
    !o.volley &&
    d < (o.strain>=8?12:o.strain===2?5.6:[1.63, 15, 8, 7, 10][i]) &&
    o.timer <= 0 &&
    attackWindow(o) &&
    (!(i == 1 || i == 4) ||
      ray(o.pos, unit(sub(eye, o.pos)), eye.distance(o.pos), true).dist >=
        eye.distance(o.pos))
  ) {
    o.heading = dir.clone();
    o.goal = o.strain===3 ? n.clone() :
      i === 3
        ? unit(add(o.n, dir, 9 / w.r))
        : i === 1 || i === 4
          ? add(eye, n, -0.48)
          : n.clone();
    if(o.strain>=8)prepareCast(o);
    else if (i === 4)
      o.pattern = bossPattern(o.turn, d, o.pattern, w.list("enemy").length - 1);
    o.wind = windTime(o);
    playCue(
      "warning",
      0.72 / (1 + 0.038 * d),
      unit(sub(o.pos, eye)).dot(right),
      1 + i * 0.12,
    );
  } else {
    if (o.stun > 0.58)
      o.n = move(o.n, o.vel, (dt * 15 * (o.stun - 0.58)) / 0.2, r);
    let speed = o.stun ? 0 : [5.8, 3.7, 6.5, 2.9, 3.4][i],
      walk = mul(dir, i == 1 && d < 6 ? -1 : d < (i == 1 ? 11 : 1.16) ? 0 : 1);
    const side = cross(o.n, dir);
    if(o.strain===5&&d<13){
      walk=add(mul(side,o.flank),dir,d<6?-.82:.12);
    }else if(o.strain===6&&o.timer>1.3&&o.turn){
      walk=add(mul(dir,-.8),side,o.flank*.78);
    }else if(o.strain===4&&!o.broken){
      const ally=w.items.find(a=>a!==o&&a.t==="enemy"&&a.hp>0&&a.i!==4&&a.strain!==4);
      if(ally){
        const anchor=unit(add(ally.n,dir,-2.1/w.r));
        walk=anchor.distance(o.n)*w.r>.7?unit(flat(anchor,o.n)):mul(side,o.flank*.45);
      }
    }else if (i === 0) {
      if (o.turn && o.timer > 0.65)
        walk = add(mul(dir, -0.8), side, o.flank * 0.85);
      else if (d > 2.4 && d < 9) walk.addScaled(side, o.flank * 0.62);
    } else if (i === 1) {
      walk.addScaled(side, o.flank * (o.turn % 2 ? -1 : 1) * 0.8);
      if (o.volley) speed *= 0.26;
    } else if (i === 2 && d < 5 && o.timer > 0.6) walk = mul(dir, -0.74);
    else if (i === 4 && d < 9)
      walk = add(mul(dir, d < 4 ? -0.36 : 0), side, o.flank * 0.42);
    if (o.exposed) speed = 0;
    for (let a of w.items)
      if (a != o && a.hp > 0 && ["enemy", "rock", "trunk"].includes(a.t)) {
        let delta = sub(o.n, a.n),
          gap = delta.length() * w.r,
          limit = r + a.rad;
        if (gap < limit + 0.45)
          walk.addScaled(unit(delta), clamp((limit + 0.45 - gap) * 1.4, 0, 2));
        if (a.t != "enemy" && gap < limit + 1.2)
          walk.addScaled(cross(o.n, dir), 1.2);
      }
    if (o.detour > 0) {
      o.detour -= dt;
      walk = add(mul(side, o.flank), dir, 0.38);
    }
    o.n = move(o.n, walk, (speed * dt) / Math.max(1, walk.length()), r);
    if (speed > 0 && d > (i === 1 ? 12 : i === 4 ? 10 : 2)) o.stuck += dt;
    else {
      o.last.copy(o.n);
      o.stuck = 0;
    }
    if (
      o.stuck > 1.25 &&
      o.stuck <= 1.25 + dt &&
      o.last.distance(o.n) * w.r < 0.85
    ) {
      o.detour = 0.85;
      o.flank *= -1;
    }
    if (o.stuck > 6) {
      if (d > 15 && o.last.distance(o.n) * w.r < 1 && dir.dot(forward) > 0) {
        o.age = 0;
        o.n = move(unit(add(n, forward, -0.63)), right, o.flank * 2, r);
      }
      o.last = o.n.clone();
      o.stuck = 0;
    }
  }
  // A tripod gait follows distance travelled. Brace before the strike, then spring back.
  const motion = opt["Reduced motion"] ? 0.22 : 1;
  const travel = o.stage ? 0 : Math.min(0.2, before.distance(o.n) * w.r);
  const gait = o.gait;
  gait[0] += travel * 3.4 * (i === 1 && d < 6 ? -1 : 1);
  gait[1] += (clamp(travel / (dt * 4)) * motion - gait[1]) * 0.28;
  const brace =
    o.wind > 0 ? Math.sin(((1 - o.wind / windTime(o)) * Math.PI) / 2) : 0;
  const strike = animateThreat(o, brace, motion);
  gait[2] = (brace + 0.3 * o.recoil) * motion;
  gait[3] = o.recoil * motion * 0.39;
  const bob =
    (Math.sin(o.age * 3.5) * 0.023 + Math.sin(gait[0] * 2) * 0.05 * gait[1]) *
    motion;
  o.place(y);
  // Preserve the anchor used by collision and the venom pool.
  const floatHeight = o.strain===6 ? (.075+.043*motion*Math.sin(o.age*4.4))*(1-brace)*(1-strike) : 0
  o.e.translateLocal(0, bob+floatHeight, 0);
  if (!o.heading.lengthSq()) o.heading = dir.clone();
  if (!o.wind && !o.stage && !o.exposed && !o.stun) {
    if (i === 3) {
      const tangent = unit(flat(o.heading, o.n));
      const angle = Math.atan2(cross(tangent, dir).dot(o.n), tangent.dot(dir));
      const step = clamp(angle, -dt * 1.8, dt * 1.8);
      o.heading = add(
        mul(tangent, Math.cos(step)),
        cross(o.n, tangent),
        Math.sin(step),
      );
    } else o.heading = dir.clone();
  }
  const facing = unit(flat(o.heading, o.n));
  if (facing.lengthSq()) o.e.lookAt(sub(o.e.getPosition(), facing), o.n);
  o.e.rotateLocal(
    (o.recoil * 13 + brace * 10 - strike * 29) * motion,
    0,
    (Math.sin(gait[0]) * 4 * gait[1] + o.stun * 19) * motion - o.pose[3] * 66,
  );
  const stretch =
    1 +
    motion *
      (strike * 0.17 -
        brace * (i === 2 ? 0.31 : i === 3 ? 0.17 : 0.22) -
        o.stun * 0.18);
  o.e.setLocalScale(1 / Math.sqrt(stretch), stretch, 1);
  const anchors=soles(o.strain)
  if(anchors&&d<25){
    const frame=o.e.getWorldTransform()
    let k=0
    for(const [x,z] of anchors)for(const s of [-1,1]){
      const sole=frame.transformPoint(v(s*x,0,z))
      const beneath=w.point(unit(sub(sole,w.c)))
      const delta=Math.max(-.52,Math.min(.48,sub(beneath,sole).dot(o.n)/stretch))
      o.feet[k]+=(delta-o.feet[k])*.48;k++
    }
  }
  const tell =
    o.i === 1 && (o.wind > 0 || o.volley > 0)
      ? 2
      : opening(o, frontal(o))
        ? 1
        : 0;
  o.e.render!.meshInstances[0].setParameter("vulnerable", tell);
  o.e.translateLocal(
    0,
    0,
    (strike * 0.62 - brace * 0.13 - o.recoil * 0.16) * r * motion,
  );
}
function orbitBud(b: Item) {
  const host = b.owner!;
  if (host.hp <= 0) {
    b.kill();
    return;
  }
  b.e.enabled = host.age >= 1;
  if (host.age<1) return;
  const sway = opt["Reduced motion"] ? 0 : Math.sin(host.age * 2.4) * 0.22;
  b.n = host.n;
  b.pos = host.e
    .getWorldTransform()
    .transformPoint(v(b.i * (2.12 + sway), 2.62 + b.i * sway, 0.73));
  b.e.setPosition(b.pos);
  b.e.render!.meshInstances[0].setParameter("unfurl",host.wind>0?.79:Math.abs(sway)*.42);
  b.e.setRotation(rotation(b.n));
  if (!opt["Reduced motion"]) b.e.rotateLocal(0, host.age * 85 * b.i, 0);
}
// A returned spore belongs to the player until it hits cover or the caster.
// Sweep over the step so close volleys cannot tunnel through the dash.
function advanceSpore(o: Item, dt: number) {
  const caster = o.owner;
  if (o.age > 3 || (o.returned && (!caster || caster.hp <= 0))) {
    o.kill();
    return;
  }
  if (o.returned && caster) o.vel = mul(unit(sub(caster.pos, o.pos)), 24);
  const axis = unit(o.vel),
    step = o.vel.length() * dt,
    cover = ray(o.pos, axis, step, true).dist;
  const body = o.returned && caster ? caster.pos : add(eye, n, -0.56);
  const t = sphere(o.pos, axis, body, o.returned && caster ? caster.rad : 0.79);
  if (t <= step && t <= cover) {
    const contact = add(o.pos, axis, t);
    if (o.returned && caster) {
      damage(caster, 36, false, contact, true);
      puff(contact, "#64ffed");
    } else if (dashing > 0 && caster && caster.hp > 0 && vel.dot(axis) < 0) {
      o.returned = true;
      o.age = 0;
      o.pos = contact;
      o.e.setPosition(contact);
      o.e.render!.meshInstances[0].mesh = cachedMesh("shot", 0x43ffef);
      o.e.setLocalScale(0.29, 0.29, 0.29);
      dash = 0;
      playCue("chain", 0.7, 0, 1.26);
      puff(contact, "#63fff0");
      reward("RETURN TO SENDER   /   DASH READY");
      return;
    } else
      hurt(
        12 * o.mult,
        sub(o.pos, o.vel),
        caster&&caster.strain>=8?"fan":caster?.strain===5?"wing":caster?.strain === 1 ? "choir" : caster?.i === 4 ? "spores" : "volley",
      );
    o.kill();
  } else if (cover < step) o.kill();
  else {
    if (o.returned && !opt["Reduced motion"])
      spark(o.pos, add(o.pos, o.vel, dt), "#65ffe3", "", 0.09);
    o.pos.addScaled(o.vel, dt);
    o.e.setPosition(o.pos);
  }
}
function updateItems(dt: number) {
  for (let o of w.items) {
    if (o.hp <= 0) continue;
    o.age += dt;
    if(o.t==="part"){
      if(!opt["Reduced motion"])o.e.rotateLocal(0,67*dt,0);
      if(o.pos.distance(eye)<2.16&&clearLine(eye,o.pos)){
        const index=w.id%6;
        kit.found[w.id]=1;save("parts",kit);
        puff(o.pos,"#"+parts[index][2].toString(16));
        playCue("unlock",.78);
        say(parts[index][0]+" "+(level(kit,index)===2?"II":"I")+"   /   Fit at station → Tune",3.5);
        o.kill();
      }
      continue;
    }
    if (o.t == "pod" && o.timer > 0) {
      o.timer -= dt;
      if (o.timer <= 0) damage(o, 22);
    }
    if(o.t==="spike"){
      const height=Math.min(1,o.age*10,(.68-o.age)*4);
      if(height<=0)o.kill();
      else o.e.setLocalScale(1,height,1);
    }
    if (o.t == "pool") {
      if (o.age > 5) o.kill();
      else if (o.n.distance(n) * w.r < 2 && alt < 0.45 && since > 0.49)
        hurt(4, o.pos, o.strain===6?"venom":"pool");
    }
    if (o.t == "enemy") enemy(o, dt);
    if (o.t === "crown") orbitBud(o);
    if (o.t == "shot") advanceSpore(o, dt);
    if (o.t == "ring") {
      let r = o.age * 8;
      o.e.setLocalScale(r, 1, r);
      if (
        !o.stage &&
        Math.abs(n.distance(o.n) * w.r - r) < 0.54 &&
        alt < 0.55
      ) {
        hurt(19 * o.mult, o.pos, o.strain>=8?"guardian":o.strain===7?"rattle":o.strain === 2 ? "bell" : "pulse");
        o.stage = 1;
      }
      if (r > 11) o.kill();
    }
    if(o.t==="loot"||o.t==="heal")tickPickup(o,dt)
    if (o.t == "heart") {
      let s = 1 + 0.064 * Math.sin(elapsed * 4);
      o.e.setLocalScale(s, s, s);
    }
  }
  w.items = w.items.filter((o) => o.hp > 0);
}
function director(dt: number) {
  for (let a of worlds) {
    a.quiet += dt;
    if (a == w && (fire || mine || battle >= 0)) a.quiet = 0;
    if (a.quiet > 8 && a.alarm > tier * 8)
      a.alarm = Math.max(tier * 8, a.alarm - dt * 2);
    a.alarm = clamp(a.alarm, a == w && battle >= 0 ? 35 : 0, 100);
  }
  let enemies = w.list("enemy");
  const zone=realm(w.id);
  if(zone){
    if(!w.cleared&&w.visited&&!enemies.length){
      if(!w.guardianDelay){
        w.guardianDelay=2.4;
        say(zone.boss+" is stirring   /   Break the gold crowns",2.35);
        playCue("warning",.78);
      }else if((w.guardianDelay-=dt)<=0){
        w.guardianDelay=0;
        spawn("B");
      }
    }
    return;
  }
  if (battle == 3) {
    escape += dt;
    const base = liftSeconds(difficulty, "cut", 0);
    if (wave < 4 && escape >= 2 + ([0, 12, 25, 38][wave] * base) / 45) {
      spawn(pressureWave(waves[3][wave],3,wave,difficulty), true);
      wave++;
    }
    if (
      lift === "bypass" &&
      calibrated < 2 &&
      wave === 4 &&
      escape >= base + 2
    ) {
      wave++;
      spawn("001", true);
    }
    if (escape < duration() + 2) return;
  } else if (battle >= 0) {
    if (enemies.some((o) => o.script)) return;
    if (wave < waves[battle].length) {
      delay -= dt;
      if (delay <= 0) {
        if (battle == 2 && wave == 2 && hp < maxHP())
          drop(w.list("heart")[0], 0, true);
        spawn(pressureWave(waves[battle][wave],battle,wave,difficulty), true);
        wave++;
        delay = [2.35,1.72,1.32][difficulty];
      }
    }
    return;
  }
  if (!w.id && !mined && !tier) return;
  w.wait -= dt;
  healDelay -= dt;
  if (hp < 25 && healDelay <= 0 && !w.list("heal").length) {
    w.wait += 6;
    healDelay = 45;
  }
  w.budget = Math.min(
    12,
    w.budget +
      dt *
        (1 - Math.min(2, w.severed.filter((t) => t > elapsed).length) * 0.25) *
        (0.12 + w.alarm * 0.0042 + tier * 0.13) *
        (tier?[.75,1.16,1.48][difficulty]:[0.75, 1, 1.25][difficulty]),
  );
  if (
    w.wait <= 0 &&
    enemies.length < Math.min(18, 6 + tier * 3 + Math.floor(w.alarm / 35))
  ) {
    let max =
      tier == 3 && !enemies.some((o) => o.i == 4)
        ? 4
        : tier >= 2
          ? 3
          : tier
            ? 2
            : w.alarm >= 25 || w.heart
              ? 1
              : 0;
    let i = Math.floor(w.rng() * (max + 1)),
      cost = [1, 2, 3, 4, 8][i];
    w.wait = 1.55;
    if (w.budget >= cost) {
      spawn(String(i));
      w.budget -= cost;
    }
  }
}
function near(t: string, r = 2.8) {
  return w.list(t).find((o) => n.distance(o.n) * w.r < r && alt < 1.45);
}
function ready() {
  return (
    battle >= 0 &&
    battle < 3 &&
    wave == waves[battle].length &&
    !w.list("enemy").some((a) => a.script)
  );
}
function interact() {
  if (flight) return;
  if (near("terminal", 2.5) && battle < 0) {
    shop(0);
    return;
  }
  if (near("pad") && battle < 0) {
    routes();
    return;
  }
  if (near("heart") && !w.list("tendril").length) {
    if (battle < 0) {
      battle = tier;
      wave = 0;
      delay = 2;
      w.alarm += 8;
      say("Protect the heart   /   Wave incoming");
      playCue("harvest", 0.72);
    } else if (!ready())
      confirmAction("Abort harvest?", () => {
        battle = -1;
        for (let a of w.list("enemy")) if (a.script) a.kill();
        resume();
      });
  }
  if (near("beacon", 2.5) && tier == 3 && battle < 0) chooseLift();
}
function chooseLift() {
  const live = relays();
  const seconds = (route: Lift) => liftSeconds(difficulty, route, live) + 2;
  function start(choice: Lift) {
    beginLift(choice);
    resume();
  }
  screen(
    "lift",
    "The cable’s caught",
    () =>
      "<p><strong>INEZ &nbsp; / &nbsp; MEDICAL</strong><br>“All 47 of us are on suit air now. The roots grew through the winch while we slept. They kept us breathing for eleven days.”</p>" +
      '<div class="liftStatus">HEARTS &nbsp; 3/3 &nbsp; · &nbsp; RELAYS &nbsp; ' +
      live +
      "/2</div>" +
      '<div class="grid">' +
      btn(
        "Cut the roots <b>" +
          seconds("cut") +
          "s</b><small>Lift everyone now. The colony dies when you cut its main stem.</small>",
        () => start("cut"),
      ) +
      btn(
        "Bypass the roots <b>" +
          seconds("bypass") +
          "s</b><small>Keep the colony alive. " +
          (live === 2
            ? "Both relays online. No extra wave."
            : "Hold off one extra wave.") +
          "</small>",
        () => start("bypass"),
      ) +
      "</div><p>" +
      (live === 2
        ? "Mara’s relays shave eight seconds off the bypass."
        : "Each crew log you recover brings a relay online and saves four seconds on the bypass. You can still fly back.") +
      "</p>" +
      btn("Step away", resume),
    true,
  );
}
function beginLift(choice: Lift) {
  lift = choice;
  calibrated = relays();
  battle = 3;
  wave = escape = hold = 0;
  pip(choice);
  say(
    choice === "cut"
      ? "Roots severed · Defend the lift"
      : "Bypass running · Defend the lift",
  );
  playCue("beacon", 0.72);
  const ship = new Item(w, "ship", w.list("beacon")[0].n);
  ship.place(14);
}
function complete() {
  let a = w.list("heart")[0];
  a.kill();
  new Item(w, "husk", a.n);
  picked.push(w.id);
  tier++;
  flourish();
  w.done = true;
  const power = powers[w.id - 3];
  reward(power.name.toUpperCase() + "   /   " + power.detail);
  bonusTime = 4.6;
  for (let j = 0; j < 18; j++) {
    const angle = (tau * j) / 18;
    spark(
      a.pos,
      add(
        add(a.pos, n, 2 + Math.sin(angle * 3)),
        add(mul(right, Math.cos(angle)), forward, Math.sin(angle)),
        3,
      ),
      power.color,
      "•",
      0.75,
    );
  }
  w.wait = 3;
  w.budget = 0;
  earn(80);
  hp = Math.min(maxHP(), hp + 25);
  battle = -1;
  hold = 0;
  userWaypoint = false;
  destination = worlds.find((q) => q.heart && !q.done)?.id ?? 6;
  pip(tier === 1 ? "first" : tier === 2 ? "second" : "third");
  say(readings[tier - 1], 5);
  playCue("heart", 0.72);
  puff(a.pos, "#ff4e94");
  if(opt["Story scenes"]&&!captureMode)beginTransmission(tier);
}
function launch(i: number) {
  if (!w.links.includes(i) || battle >= 0) return;
  if (teaching && w.id === 0)
    setTutorial(lessonStep(mined, bounty, rank) === "launch" ? "complete" : "skipped");
  clearImpacts();
  warningArcs.length = 0;
  particles = [];
  bonusTime = 0;
  for (let a of w.items)
    if (a.hp > 0 && (a.magnet||a.inReach)) {
      if (a.t == "loot") earn(a.i);
      else hp = Math.min(maxHP(), hp + 20);
      a.kill();
    }
  resetMoves();
  clearGuide();
  tricks.clear();rifts.length=0;
  flight = 0.001;
  target = i;
  start = eye.clone();
  origin = w.c.clone();
  steer = v();
  hold = 0;
  rings = 0;
  pickup = 0;
  messageTime = 0;
  const dir = unit(flat(sub(worlds[target].c, origin), up));
  lateral = cross(dir, up);
  gates = [0.34, 0.58, 0.81].map((at, i) => {
    const lane = (w.id + target + i) % 2 ? 1 : -1;
    const hoop = make("ring", gold, root);
    hoop.setPosition(
      add(arc(at), lateral, lane * 4.6 * Math.sin(at * Math.PI)),
    );
    hoop.setRotation(rotation(unit(sub(arc(at + 0.01), arc(at - 0.01)))));
    hoop.setLocalScale(1.95, 1.95, 1.95);
    return { at, lane, hoop };
  });
  playCue("launch", 0.72);
  resume();
}
let gates: { at: number; lane: number; hoop: pc.Entity }[] = [],
  pickup = 0,
  rings = 0,
  lateral = v();
function arc(t: number) {
  return v()
    .lerp(start, worlds[target].point(up, 1.63), t * t * (3 - 2 * t))
    .addScaled(up, 36 * Math.sin(t * Math.PI));
}
function transit(dt: number, x: number, z: number) {
  const b = worlds[target];
  pickup = Math.max(0, pickup - dt);
  flight += dt / 3.65;
  const t = clamp(flight);
  steer.lerp(
    steer,
    add(mul(lateral, x * 4.6), cross(up, lateral), z * 1.25),
    1 - Math.exp(-10 * dt),
  );
  eye = arc(t).addScaled(steer, Math.sin(t * Math.PI));
  if (gates.length && t >= gates[0].at) {
    const gate = gates.shift()!;
    if (eye.distance(gate.hoop.getPosition()) <= 1.95) {
      rings++;
      pickup = 0.42;
      playCue("ring", 0.75, 0, [1, 1.26, 1.498][rings - 1]);
      shield = Math.min(maxShield(), shield + 8);
    } else playCue("miss", 0.43);
    gate.hoop.destroy();
  }
  if (t >= 1) {
    flight = 0;
    w = b;
    land();
    if (w.id === destination) userWaypoint = false;
    if (userWaypoint) guideToPad();
    if(!w.visited){
      spawn(realm(w.id)?["NN","NNN","NNNN"][difficulty]:landingPack(w.id,!!w.heart,difficulty))
      if(w.id>=7)for(const a of w.list("enemy"))a.expedition=true
    }
    w.visited = true;
    w.wait = 3;
    if (rings === 3) activate(true);
    if (w.id === 6 && tier === 3) pip("beacon");
    say(
      names[w.id] + (realm(w.id)&&!w.cleared?"   /   Hunt the "+realm(w.id)!.native+" pack":"") +
        (rings === 3
          ? "   /   Perfect flight   •   Overdrive"
          : "   /   Touchdown"),
    );
    playCue("land", 0.72);
  }
}
let slide = 0,
  low = 0,
  slideWait = 0,
  dive = false,
  slamWait = 0,
  rebound = 0,
  carry = false,
  shock = 0,
  shockCenter = up.clone(),
  pulseLife = 0,
  pulseCenter = up.clone();
const slamRing = new Ripple(0x48fff0),
  cutRing = new Ripple(0xffbc3d);
function pulseDust(pos:Vec,normal:Vec,kind:Parameters<typeof scatter>[2]){
  if(!opt["Reduced motion"])scatter(pos,normal,kind,forward,right,vel,opt.Quality)
}
function resetMoves() {
  slamRing.clear();
  cutRing.clear();
  movement = new Motion();
  accent = new ImpactClock();
  slide = low = slideWait = slamWait = rebound = shock = pulseLife = jump = 0;
  dive = carry = false;
}
function trick() {
  if (flight || hold || dive) return;
  if (alt > 0.04) {
    if (slamWait > 0) return;
    dive = true;
    carry = false;
    dashing = 0;
    slide = jump = 0;
    vel.mulScalar(0.38);
    vy = -17;
    playCue("plunge", 0.65);
    return;
  }
  if (slideWait > 0 || alt) return;
  const axis = add(
    mul(forward, Number(keys.has("KeyW")) - Number(keys.has("KeyS"))),
    right,
    Number(keys.has("KeyD")) - Number(keys.has("KeyA")),
  );
  const direction = axis.lengthSq()
    ? unit(axis)
    : vel.length() > 3
      ? unit(vel)
      : forward;
  vel = mul(direction, Math.max(vel.length(), 15.6 * (1 + 0.1 * rank[6])));
  slide = 0.68;
  pulseDust(w.point(n),n,"slide")
  slideWait = 1.12;
  dashing = 0;
  rebound = 0;
  playCue("skid", 0.65);
  pip("slide");
}
function touchdown() {
  dive = false;
  slamWait = 2.6;
  shock = 0.42;
  shockCenter = n.clone();
  rebound = 0.26;
  playCue("impact", 0.93);
  const center = w.point(n, 0.83);
  let hits = 0;
  for (const o of w.list("enemy")) {
    const delta = sub(o.pos, center),
      distance = delta.length();
    if (
      distance > 4.5 ||
      ray(center, unit(delta), distance, true).dist < distance
    )
      continue;
    if (o.i < 4 && !o.stage) {
      o.wind = o.volley = o.follow = 0;
      o.stun = 0.62;
      o.timer = Math.max(o.timer, 0.92);
      o.n = move(
        o.n,
        unit(flat(sub(o.n, n), o.n)),
        1.25 * (1 - distance / 6),
        o.rad,
      );
      o.place();
    }
    damage(o, Math.round(40 - 5 * distance), false, undefined, true);
    hits++;
  }
  if (hits) pip("slam");
  if (!opt["Reduced motion"])
    for (let j = 0; j < 24; j++) {
      const angle = (tau * j) / 24,
        u = add(mul(forward, Math.cos(angle)), right, Math.sin(angle));
      spark(
        w.point(n, 0.16),
        w.point(unit(add(n, u, 4.5 / w.r)), 0.35 + (j % 4) * 0.2),
        "#8affff",
        "•",
        0.33,
      );
    }
}
type TrailTarget = { item: Item; name: string; tutorial?: boolean };
type TrailState = TrailTarget & {
  points: Vec[];
  arrows?: pc.Entity;
  expires: number;
  phase: number;
  goal: Vec;
  nextUpdate: number;
};
let guidePath: TrailState | undefined;
let lessonDestination: "terminal" | "pad" | undefined;
let pendingMineLine = false;
function clearGuide() {
  guidePath?.arrows?.destroy();
  guidePath = undefined;
}
function routeMesh(points: Vec[]) {
  if (points.length < 2) return;
  const mesh = new Shape();
  for (let i = 0; i < points.length - 1; i++) {
    const q = points[i],
      dir = unit(flat(points[i + 1], q)),
      across = cross(q, dir);
    const center = w.point(q, 0.21);
    const tip = add(center, dir, 0.17),
      notch = add(center, dir, 0.038);
    mesh.kind = 100 + i;
    for (const s of [-1, 1]) {
      const wing = add(add(center, dir, -0.05), across, 0.23 * s);
      const edge = add(wing, dir, -0.125);
      mesh.tri(tip, wing, notch, q, 0x39ffef, 1);
      mesh.tri(notch, wing, edge, q, 0x68fff4, 1);
    }
  }
  return entity(mesh.mesh(), w.root, "distant");
}
function launchName() {
  const next = path(worlds, w.id, destination)[1];
  return next === undefined ? "Launch" : "Launch · " + names[next];
}
function guideToPad() {
  const item = w.list("pad")[0];
  if (item) chartRoute({ item, name: launchName() }, elapsed + 9);
}
function routeTargets() {
  const options: TrailTarget[] = [];
  const offer = (type: string, name: string) => {
    const item = w
      .list(type)
      .sort((a, b) => a.n.distance(n) - b.n.distance(n))[0];
    if (item && !options.some((x) => x.item === item))
      options.push({ item, name });
  };
  if (battle >= 0) {
    if (battle === 3) offer("beacon", "Beacon");
    else if (ready()) offer("heart", "Heart");
    else offer("enemy", "Defender");
    return options;
  }
  if (currentLesson() === "fight") {
    const targets = w.list("enemy").filter(o=>o.opening)
      .sort((a,b)=>a.pos.distance(eye)-b.pos.distance(eye));
    for (const item of targets) options.push({item,name:"Skitter"});
    if (options.length) return options;
  }
  if (userWaypoint) offer("pad", launchName());
  if (w.heart && !w.done) {
    if (w.list("tendril").length) offer("tendril", "Tendril");
    else offer("heart", "Heart");
  }
  if (tier === 3) offer("beacon", "Rescue beacon");
  if (!w.id && !mined) offer("ore", "Mycelite");
  const job = jobFor(w.id);
  if (job && job.count < job.goal) offer(job.type, "Crew log · " + job.label);
  if (!bought && money >= 30) offer("terminal", "Upgrade");
  offer("pad", launchName());
  offer("terminal", "Upgrade");
  offer("part",parts[w.id%6][0]+" part");
  offer("ore", "Mycelite");
  return options;
}
function chartRoute(target: TrailTarget, expires: number) {
  const blocks = w.items.filter(
    (o) => o.hp > 0 && (o.t === "trunk" || o.t === "rock"),
  );
  const goal = target.item.n.clone();
  const nodes = routeSurface(n, goal, w.r, blocks);
  const points = sampleTrail(nodes, w.r);
  clearGuide();
  guidePath = {
    item: target.item,
    name: target.name,
    tutorial: target.tutorial,
    points,
    arrows: routeMesh(points),
    goal,
    expires,
    phase: battle,
    nextUpdate: elapsed + 0.5,
  };
}
function scanRoute() {
  const options = routeTargets();
  if (!options.length) return;
  const index = options.findIndex((t) => t.item === guidePath?.item);
  chartRoute(options[(index + 1) % options.length], elapsed + 9);
  playCue("ring", 0.45, 0, 1.1 + index * 0.09);
}
// Map waypoints persist. Scans override a lesson until the next objective.
function guideLesson() {
  const step = currentLesson();
  const goal = userWaypoint ? undefined :
    step === "upgrade" && money >= 30 ? "terminal" :
    step === "launch" ? "pad" : undefined;
  const changed = goal !== lessonDestination;
  lessonDestination = goal;
  if (!goal) {
    if (guidePath?.tutorial) clearGuide();
    return;
  }
  if (!changed && guidePath && (!guidePath.tutorial || guidePath.item.t === goal)) return;
  const item = w.list(goal)[0];
  if (item) chartRoute({ item, name: goal === "pad" ? "Launch" : "Upgrade", tutorial: true }, Infinity);
}
function trackRoute() {
  const path = guidePath;
  if (!path) return;
  if (
    path.item.hp <= 0 ||
    path.item.w !== w ||
    path.expires <= elapsed ||
    battle !== path.phase ||
    flight
  ) {
    clearGuide();
    return;
  }
  if (elapsed < path.nextUpdate) return;
  path.nextUpdate = elapsed + 0.5;
  if (
    path.goal.distance(path.item.n) * w.r > 1.2 ||
    !path.points.some((q) => q.distance(n) * w.r < 1.65)
  )
    chartRoute(path, path.expires);
}
function drawRoute(compact: boolean) {
  const path = guidePath;
  if (!path) return;
  let nearest = 0,
    min = Infinity;
  path.points.forEach((p, i) => {
    const d = n.distance(p);
    if (d < min) {
      nearest = i;
      min = d;
    }
  });
  let lead =
    path.points[Math.min(nearest + 3, path.points.length - 1)] ?? path.goal;
  if (min * w.r > 2.5) lead = path.points[nearest] ?? path.goal;
  const dir = unit(flat(lead)),
    side = dir.dot(right),
    front = dir.dot(forward);
  const dist = Math.round(n.distance(path.item.n) * w.r);
  ctx.save();
  ctx.globalAlpha = Math.min(1, (path.expires - elapsed) * 3);
  const title = (compact && path.item.t !== "enemy" ? "" : path.name.toUpperCase() + "   ") + dist + " M";
  ctx.font = "bold 13px Space Grotesk";
  const width = ctx.measureText(title).width + 51;
  ctx.translate(compact ? fx.width - width / 2 - 16 : fx.width / 2,
    compact ? Math.max(105, fx.height * (touch ? .42 : .33)) : fx.height * .32);
  ctx.fillStyle = "#041326eb";
  ctx.strokeStyle = "#86ffed";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(-width / 2, -14, width, 28, 7);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#abfff1";
  ctx.textAlign = "center";
  ctx.fillText(title, 10, 5);
  ctx.translate(-width / 2 + 17, 0);
  ctx.rotate(Math.atan2(side, front));
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(6, 6);
  ctx.lineTo(0, 3);
  ctx.lineTo(-6, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
function tick(dt: number) {
  elapsed += dt;
  trackRoute();
  guideLesson();
  const pressure =
    battle >= 0 ||
    (taken > 0 && since < 0.5) ||
    w.items.some(
      (o) =>
        o.hp > 0 &&
        (o.t === "shot" ||
          o.t === "ring" ||
          (o.t === "enemy" &&
            (o.wind > 0 || o.stage || o.volley || o.pos.distance(eye) < 7))),
    );
  direction.tick(dt, pressure, !!flight);
  const aside = direction.aside(elapsed, tier);
  if (aside) pip(aside);
  if (!flight) drive.tick(dt);
  if (payoutTime > 0 && (payoutTime = Math.max(0, payoutTime - dt)) === 0)
    collected = 0;
  since += dt;
  for (let j = warningArcs.length - 1; j >= 0; j--)
    if ((warningArcs[j].life -= dt) <= 0) warningArcs.splice(j, 1);
  landing = Math.max(0, landing - dt);
  finish -= dt;
  bonusTime -= dt;
  dash -= dt;
  dashing -= dt;
  jump -= dt;
  impactsThisTick.clear();
  tickImpacts(dt);
  if(opt["Reduced motion"])clearDust()
  else tickDust(dt)
  weakHit -= dt;
  hit -= dt;
  burst -= dt;
  flash -= dt;
  messageTime -= dt;
  // End the animation deterministically instead of accumulating subpixel drift.
  kick = recoverKick(kick,dt);
  laser = Math.max(-0.001, laser - dt);
  cool = Math.max(-0.001, cool - dt);
  if (reload > 0) {
    reload = Math.max(0, reload - dt);
    if (!reload) {
      ammo[gun] = cap();
      playCue("ready", 0.72);
    }
  }
  if (since > [3, 5, 6][difficulty])
    shield = Math.min(maxShield(), shield + 12 * dt);
  if (shield >= maxShield()) restored();
  for (let a of particles) a.t -= dt;
  particles = particles.filter((a) => a.t > 0);
  let key = (s: string) => Number(keys.has(s)),
    x = key("KeyD") - key("KeyA"),
    z = key("KeyW") - key("KeyS");
  if (flight) {
    transit(dt, x, z);
    return;
  }
  let dir = unit(add(mul(forward, z), right, x)),
    running =
      !touch && opt["Toggle sprint"]
        ? sprint
        : keys.has("ShiftLeft") || keys.has("ShiftRight");
  slide = Math.max(0, slide - dt);
  slideWait = Math.max(0, slideWait - dt);
  slamWait = Math.max(0, slamWait - dt);
  rebound = Math.max(0, rebound - dt);
  shock = Math.max(0, shock - dt);
  pulseLife = Math.max(0, pulseLife - dt);
  if (jump > 0 && !alt) {
    const vault = slide > 0 || dashing > 0;
    carry = vault || rebound > 0;
    vy = rebound ? 12.7 : vault ? 10.9 : 8.5;
    if (rebound) {
      reward("REBOUND");
      pip("bounce");
    }
    if (vault) {
      vel = mul(unit(vel), Math.min(22, Math.max(16, vel.length() * 1.14)));
      slide = 0;
    }
    rebound = jump = 0;
    pulseDust(w.point(n),n,"jump")
    playCue("jump", 0.6, 0, carry ? 1.35 : 1);
  }
  low += clamp((slide ? 1 : 0) - low, -dt * 8, dt * 9);
  if (slide || carry) {
    const speed = vel.length();
    const steering = dir.lengthSq() ? dir : unit(vel);
    const heading = unit(
      v().lerp(unit(vel), steering, dt * (slide ? 3.6 : 4.8)),
    );
    const braking = dir.dot(vel) < 0 ? 23 : slide ? 8 : 2.3;
    vel = mul(heading, Math.max(0, speed - braking * dt));
    if (speed < 5) {
      slide = 0;
      carry = false;
    }
  } else if (dashing <= 0 && !dive) {
    const diff = sub(
      mul(dir, (running ? 12.5 : 8.5) * (1 + 0.1 * rank[6])),
      vel,
    );
    vel.addScaled(unit(diff), Math.min(diff.length(), (alt ? 16 : 52) * dt));
  }
  vy -= 22 * dt;
  alt = Math.max(0, alt + vy * dt);
  const slammed = !alt && dive;
  if (!alt) {
    carry = false;
    airDash = false;
    if (vy < -4){
      movement.land = clamp(-vy / 12, .32, 1.1);
      landing=.26
      pulseDust(w.point(n),n,slammed?"slam":"land")
    }
    vy = 0;
  }
  let next = move(n, vel, dt, 0.42, w, alt),
    rot = new pc.Quat().setFromDirections(n, next);
  // Count ground actually crossed. Blocked velocity must not drive the rig or throw dust.
  const travel = next.distance(n) * w.r;
  const side = travel > .001 ? sub(next,n).dot(right)*w.r/travel : 0;
  movement.step(dt, travel, side, running, slide>0, !alt && dashing<=0, carry);
  if (!alt && dashing<=0 && travel > 6*dt && footstep(travel,slide>0)) {
    pulseDust(w.point(next),next,slide?"slide":"run");
    if (!slide) playCue("land",.075, Math.cos(movement.phase)*.15, running?1.34:1.16);
  }
  forward = unit(flat(rot.transformVector(forward), next));
  vel = rot.transformVector(vel);
  n = next;
  view();
  if (slammed) touchdown();
  if (slide > 0 && vel.length() >= 10) {
    const center = w.point(n, 0.95);
    for (const ore of w.list("ore")) {
      const delta = sub(ore.pos, center),
        distance = delta.length();
      if (
        distance <= ore.rad + 0.59 &&
        ray(center, unit(delta), distance, true).dist >= distance
      )
        damage(ore, ore.hp);
    }
  }
  if (dashing > 0) {
    const center = add(eye, n, -0.7);
    for (const o of w.items) {
      if (o.hp <= 0 || struck.has(o) || (o.t !== "enemy" && o.t !== "ore"))
        continue;
      const d = sub(o.pos, center),
        r = d.length();
      if (r > o.rad + 0.76 || ray(center, unit(d), r, true).dist < r) continue;
      struck.add(o);
      if (o.t === "enemy" && canCounter(o.wind)) {
        o.wind = 0;
        o.timer = 1.35;
        o.stun = 0.78;
        o.vel = unit(flat(vel, o.n));
        dash = 0;
        const gain = Math.min(12, maxShield() - shield);
        shield += gain;
        pip("counter");
        reward(
          "COUNTER" +
            (gain > 0 ? "   +" + Math.round(gain) + " SHIELD" : "") +
            "   /   DASH READY",
        );
        puff(o.pos, "#65fff0");
        damage(o, drive.active ? 150 : 100, false, undefined, true);
      } else damage(o, drive.active ? 90 : 55);
      playCue("smash", 0.82);
    }
  }
  if (
    !carry &&
    !dive &&
    !rebound &&
    keys.has("Space") &&
    near("pad") &&
    battle < 0
  ) {
    spaceTime += dt;
    if (spaceTime >= 0.25) {
      routes();
      return;
    }
  } else spaceTime = 0;
  if (fire) {
    loud += dt;
    if (loud >= 5) {
      w.alarm += 3;
      loud = 0;
    }
  }
  shoot();
  if (tapLife > 0 && (tapLife -= dt) <= 0) trigger = false;
  tickRifts(dt);
  tricks.tick(dt,w,eye,opt["Reduced motion"]);
  updateItems(dt);
  director(dt);
  if (hp <= 0) {
    results(false);
    return;
  }
  let board = battle == 3 && escape >= duration() + 2;
  if (battle == 3)
    w.list("ship")[0].place(Math.max(0.12, (duration() + 2 - escape) * 0.35));
  hold = channel(
    hold,
    dt,
    !!(
      keys.has("KeyE") &&
      !mine &&
      since > 0.15 &&
      (board ? near("beacon", 2.5) : ready() && near("heart"))
    ),
  );
  if (board && hold < 1) pip("board");
  if (board && hold >= 1) {
    clearGuide();
    ending = 0.001;
    clear();
    document.body.classList.remove("touch-play");
    state = "ending";
    hud.innerHTML = "";
    playCue("escape", 0.72);
  } else if (ready() && hold >= 2.2) complete();
}
function safeBest() {
  const values = read("best", null);
  return [0, 1, 2].map((i) =>
    Number.isSafeInteger(values?.[i]) && values[i] >= 0 ? values[i] : 0,
  );
}
let actions: (() => void)[] = [],
  paused = false,
  record = Array.isArray(read("history", [])) ? read("history", []) : [],
  best = safeBest();
function clear() {
  pad.clear();
  keys.clear();

  fire = mine = trigger = false;
  jump = tapLife = 0;
  cut = undefined;
  spaceTime = 0;
}
let keyboardMenu=false
window.addEventListener("pointerdown",()=>{
  keyboardMenu=false
  if(state!=="play"&&state!=="opening")gamepad.reset()
},true)
const menuControls="button:enabled:not([hidden]),input:enabled,select:enabled"
function screen(id: string, title: string, body: () => string, wide = false) {
  clear();
  if (id !== "results") radioTick(0, false);
  if (state === "play" && id !== "results") silenceEffects();
  app.renderNextFrame = true;
  state = id;
  document.body.classList.remove("touch-play");
  actions = [];
  document.exitPointerLock?.();
  hud.innerHTML = "";
  menu.className = id + (wide ? " wide" : "");
  menu.innerHTML =
    "<section><header><i></i> VANTA &nbsp; / &nbsp; EXTRACTION &nbsp; <em>07</em></header>" +
    (title ? "<h2>" + title + "</h2>" : "") +
    body() +
    "</section>";
  if (id === "help") {
    const section = menu.querySelector("section")!;
    const nav = section.querySelector(".guide-nav")!;
    section.insertBefore(nav, section.firstChild);
    section.tabIndex = 0;
  }
  menu.setAttribute("aria-label", title || "SPOREFALL");
  if (keyboardMenu && id === "help") menu.querySelector("section")!.focus();
  else if (keyboardMenu && id !== "map") {
    menu.querySelector<HTMLElement>(id === "brief" ? "button.prime" : menuControls)?.focus();
  }
  menu.querySelectorAll("button").forEach(
    (b, i) =>
      (b.onclick = () => {
        clickSound();
        actions[i]();
      }),
  );
}
function btn(
  label: string,
  action: () => void,
  main = false,
  disabled = false,
) {
  actions.push(action);
  return (
    "<button " +
    (main ? 'class="prime" ' : "") +
    (disabled ? "disabled" : "") +
    ">" +
    label +
    "</button>"
  );
}
function title() {
  tricks.clear();
  starting = false;
  document.body.classList.remove("acquiring");
  document.body.classList.add("orbit");
  const receiver=$(".receiver");
  if(!receiver.querySelector("svg"))receiver.querySelector(".signal")!.outerHTML=waveform;
  clearGuide();
  resetRadio();
  clearImpacts();
  paused = false;
  screen(
    "title",
    "",
    () =>
      '<h1 aria-label="SPOREFALL">'+wordmark+'</h1><h3>Last Light is calling</h3><div class="branches">'+rootRail+
      btn(selectLeaf+'<span>Start contract</span>', brief, true) +
      btn("Settings", settings) +
      btn("How to play", help) +
      (archive.size || reports.size ? btn("Crew archive", comms) : "") +
      btn("Credits", credits) +
      "</div><footer>PERSONAL BEST &nbsp; " +
      String(Math.max(...best)).padStart(6, "0") +
      " &nbsp; / &nbsp; V " +
      version +
      "</footer>",
  );
}
function newSeed() {
  return Math.random().toString(36).slice(2, 10).toUpperCase();
}
function brief() {
  const available = opt.Hints && !opt["Hide HUD"];
  let guided = available && offerTutorial(guideStatus, !!read("played", 0));
  const toggleText = () => guided ? "Skip tutorial" : guideStatus === "complete" ? "Replay tutorial" : "Play tutorial";
  screen(
    "brief",
    "Contract 07",
    () =>
      '<div class="brief-copy"><p><strong>VANTA &nbsp; / &nbsp; SALVAGE ORDER</strong><br>Last Light. Survey vessel. Eleven days overdue. Assume all 47 hands lost. Bring back three fungal hearts.</p><p><strong>PIP &nbsp; / &nbsp; PRIVATE CHANNEL</strong><br>“They’ve stopped paying Mara’s wages. I was about to delete her alarm for the morning shift when this came through. Listen.”</p><p>Bring each heart online to trace the signal. Start with any one.</p></div><div class="brief-actions"><label>Difficulty<select id="diff">' +
      modes
        .map(
          (m, i) =>
            "<option " +
            (difficulty == i ? "selected" : "") +
            ">" +
            m +
            " • " +
            ["Easy", "Normal", "Hard"][i] +
            "</option>",
        )
        .join("") +
      "</select></label><p>" +
      (gamepad.active()?"Use the D-pad to change difficulty. Press Start to descend.":touch
        ? "Hold sideways. Drag on the left to move and on the right to aim. Push farther to sprint."
        : "Enter to descend · Esc to pause. Your mouse controls the view.") +
      "</p>" +
      (available
        ? '<div class="lesson-choice"><span>Safehaven tutorial <em>' + (guided ? "On" : "Off") + '</em><small>Mine · Fight · Upgrade · Launch</small></span>' +
          btn(toggleText(), () => {
            guided = !guided;
            menu.querySelector(".lesson-choice em")!.textContent = guided ? "On" : "Off";
            menu.querySelector(".lesson-choice button")!.textContent = toggleText();
          }) + "</div>"
        : "<p>Enable Hints and show the HUD in Settings for the Safehaven tutorial.</p>") +
      btn(
        "Begin descent <b>→</b>",
        () => {
          difficulty = ($("#diff") as HTMLSelectElement).selectedIndex;
          teaching = guided;
          seed = read("played", 0) || runs ? newSeed() : "VANTA-07";
          startRun();
        },
        true,
      ) +
      btn("Back", title) + "</div>",
  );
}
let starting = false,
  runs = 0,
  lockAttempt = 0;
async function requestLandscape() {
  const orientation = window.screen.orientation as
    | (ScreenOrientation & { lock?: (mode: "landscape") => Promise<void> })
    | undefined;
  try {
    await orientation?.lock?.("landscape");
  } catch {
    /* The rotated layout handles locked screens and embedded browsers. */
  }
}
function startRun() {
  if (touch) void requestLandscape();
  starting = true;
  resume();
}
let graphicsLost=false
function resume() {
  if(graphicsLost)return
  if (touch || gamepad.active() || document.pointerLockElement === canvas) {
    play();
    return;
  }
  state = "lock";
  const attempt = ++lockAttempt;
  setTimeout(() => {
    if (state === "lock" && lockAttempt === attempt) {
      if (document.pointerLockElement === canvas) play();
      else denied();
    }
  }, 4000);
  menu.innerHTML = "<section>Capturing pointer…</section>";
  try {
    canvas.requestPointerLock()?.catch(() => {
      if (lockAttempt === attempt) denied();
    });
  } catch {
    denied();
  }
}
function denied() {
  if (state !== "lock") return;
  if (starting) {
    screen(
      "blocked",
      "Mouse capture paused",
      () =>
        "<p>Allow this game to capture your mouse, then try again. Press Escape during play to release it.</p>" +
        btn("Try again", resume, true) +
        btn("Main menu", title),
    );
    return;
  }

  pause(
    "Enable mouse capture and click Resume. If embedded, allow pointer lock.",
  );
}
const nextPaint = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
async function prepareDescent() {
  if (root && builtSeed === seed) return reset();
  root?.destroy();
  builtSeed = "";
  const pending = new pc.Entity();
  app.root.addChild(pending);
  const steps = buildBelt(seed, pending, opt.Quality);
  const bar = menu.querySelector("progress")!;
  const label = menu.querySelector("output")!;
  let applied = false;
  try {
    for (;;) {
      if (state !== "descent") return;
      if (document.hidden || (!touch && !gamepad.active() && document.pointerLockElement !== canvas)) {
        state = "lock";
        denied();
        return;
      }
      const step = steps.next();
      if (step.done) {
        reset({root: pending, worlds: step.value});
        applied = true;
        return;
      }
      bar.value = step.value;
      label.textContent = step.value === names.length ? "Linking launch pads…" :
        "Mapped " + names[step.value - 1] + "  ·  " + step.value + " / " + names.length;
      await nextPaint();
    }
  } finally {
    if (!applied) pending.destroy();
  }
}
function play() {
  if (starting) {
    // Resolve capture before world construction. Give the
    // browser a paint opportunity with the descent notice still visible.
    state = "descent";
    menu.className = "descent";
    menu.innerHTML =
      '<section role="status"><header>LAST LIGHT &nbsp; / &nbsp; 07</header><h2>Descending to Safehaven</h2><progress aria-label="Worlds mapped" max="' + names.length + '" value="0"></progress><output>Charting the belt…</output></section>';
    requestAnimationFrame(() =>
      requestAnimationFrame(async () => {
        if (state !== "descent") return;
        if (
          (!touch && !gamepad.active() && document.pointerLockElement !== canvas) ||
          document.hidden
        ) {
          state = "lock";
          denied();
          return;
        }
        try {
          await prepareDescent();
          if (state !== "descent") return;
          starting = false;
          paused = true;
          // Keep the orbital art underneath the canvas through shader
          // compilation. A slow first frame should never reveal a blank sky.
          document.body.classList.add("acquiring");
          document.body.classList.remove("orbit");
          app.once("postrender",()=>requestAnimationFrame(()=>
            document.body.classList.remove("acquiring")
          ));
          if (teaching) setTutorial("learning");
          else if (guideStatus !== "complete") setTutorial("skipped");
          save("played", 1);
          const retry = runs++ > 0;
          pip(retry ? "retry" : "intro");
          if (!retry && !captureMode && opt["Story scenes"]) beginOpening();
          else enterPlay();
        } catch (e) {
          console.error(e);
          document.exitPointerLock?.();
          error();
        }
      }),
    );
    return;
  }
  enterPlay();
}
const frameRate = new FrameRate();
const benchmark = new Benchmark();
function enterPlay() {
  frameRate.reset();
  benchmark.resume();
  app.renderNextFrame = true;
  state = "play";
  document.body.classList.toggle("touch-play", touch);
  menu.innerHTML = "";
  menu.className = "off";
  clear();
}
document.onpointerlockchange = () => {
  if (touch) return;
  if (document.pointerLockElement === canvas && state == "lock") play();
  else if (!document.pointerLockElement && state === "opening")
    endOpening(true);
  else if (!document.pointerLockElement && state == "play") pause();
  else if (document.pointerLockElement === canvas && state === "blocked")
    document.exitPointerLock();
};
document.onpointerlockerror = denied;
function back() {
  paused ? pause() : title();
}
function confirmAction(text: string, fn: () => void) {
  screen(
    "confirm",
    text,
    () => btn("Confirm", fn, true) + btn("Cancel", pause),
  );
}
function flightLog() {
  return (
    "<h3>This flight · " +
    tier +
    "/3 hearts</h3><p>" +
    (lift
      ? (lift === "cut" ? "Stem severed" : "Bypass active") +
        " · " +
        crewCount() +
        "/47 aboard"
      : signals[tier]) +
    "</p>" +
    picked
      .map(
        (id, i) =>
          "<article><strong>" +
          names[id] +
          " · " +
          circuits[i] +
          "</strong><p>" +
          dispatches[i] +
          "</p></article>",
      )
      .join("") +
    "<p>Winch relays online · " +
    relays() +
    "/2. Each saves four seconds if you bypass the roots.</p>"
  );
}
function comms() {
  screen(
    "comms",
    "Radio log",
    () =>
      (paused ? flightLog() : "") +
      [...reports]
        .map(
          (r) =>
            "<article><strong>After the rescue · " +
            (r === "cut" ? "Cut" : "Bypass") +
            "</strong><p>" +
            aftercare[r] +
            "</p></article>",
        )
        .join("") +
      "<h3>Last Light · Crew archive " +
      archive.size +
      "/" +
      letters.length +
      "</h3>" +
      (archive.size
        ? letters
            .map(([who, text], id) =>
              archive.has(id)
                ? "<article><strong>" +
                  who +
                  "</strong><p>" +
                  text +
                  "</p></article>"
                : "",
            )
            .join("")
        : "<p>Complete optional jobs on Glass Reef and Cinder Bloom to retrieve crew messages. Take a new contract to find another pair.</p>") +
      (paused ? "<h3>Pip · Comms</h3>" + logbook() : "") +
      btn("Back", back, true),
    true,
  );
}
function showBenchmark() {
  const report = [
    "SPOREFALL " + version + "   /   Gameplay benchmark",
    ...benchmark.report(),
    "",
    "Quality   " +
      qualityNames[opt.Quality] +
      "  ·  Adaptive resolution " +
      (opt["Adaptive resolution"] ? "on" : "off") +
      "  ·  Sun shafts " +
      (opt["Sun shafts"] ? "on" : "off") +
      "  ·  FOV " +
      opt.FOV,
    "Last location   " + names[w.id] + "  ·  " + modes[difficulty],
    ...deviceInfo(canvas),
  ].join("\n");
  const dialog = document.createElement("dialog");
  dialog.className = "benchmark";
  dialog.setAttribute("aria-labelledby", "report-heading");
  dialog.innerHTML =
    '<header id="report-heading">BENCHMARK REPORT</header><textarea readonly aria-label="Benchmark data"></textarea><p role="status">Browser estimates only. Review before sharing.</p><div class="grid"><button class="prime">Copy report</button><button>Download .txt</button><button>Reset sample</button><button>Back</button></div>';
  const box = dialog.querySelector("textarea")!;
  box.value = report;
  box.setSelectionRange(0, 0);
  const [copy, download, resetSample, close] =
    dialog.querySelectorAll("button");
  const status = dialog.querySelector("p")!;
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(report);
      status.textContent = "Report copied.";
    } catch {
      box.focus();
      box.select();
      status.textContent = "Report selected. Press Ctrl+C or ⌘C to copy.";
    }
  };
  download.onclick = () => {
    const url = URL.createObjectURL(
      new Blob([report], { type: "text/plain;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "sporefall-" + version + "-benchmark.txt";
    if (window.self !== window.top)
      status.textContent = "If downloads are blocked, use Copy report.";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  resetSample.hidden = state === "results";
  resetSample.onclick = () => {
    benchmark.clear();
    dialog.close();
  };
  close.onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  copy.focus();
  box.scrollTop = 0;
}
function pause(reason = "") {
  screen(
    "pause",
    "Paused",
    () =>
      "<p>" +
      reason +
      "</p>" +
      btn("Resume", resume, true) +
      (teaching ? btn("Skip tutorial", () => {
        setTutorial("skipped");
        if (guidePath?.tutorial) clearGuide();
        resume();
      }) : "") +
      (opt["FPS overlay"] ? btn("Benchmark report", showBenchmark) : "") +
      btn("Settings", settings) +
      btn("How to play", help) +
      btn("Radio log", comms) +
      btn("Restart", () => confirmAction("Restart belt?", startRun)) +
      btn("Main menu", () => confirmAction("Leave contract?", title)),
  );
}
let bindings = parseKeys(read("keys", null)),
  capture = "";
const touchLabels: Record<string, string> = {
  WASD: "Stick",
  Space: "Jump",
  Shift: "Full stick",
  LMB: "Fire",
  RMB: "Mine",
  Q: "Dash",
  E: "Use",
  F: "Route",
  G: "Rift",
  C: "Slide",
  R: "Reload",
  Tab: "Map",
  Esc: "Pause",
  A: "Left",
  D: "Right",
};
const controllerLabels:Record<string,string>={WASD:"Left stick",Shift:"LS",Space:"A",LMB:"RT",RMB:"LT",Q:"LB",E:"RB",G:"D↑",F:"RS",C:"B",R:"X",Tab:"View",Esc:"Start",A:"Left",D:"Right"}
function keyText(text: string) {
  if(gamepad.active())return text.replace(/\b(WASD|Shift|Space|LMB|RMB|Tab|Esc|[CQERADFG])\b/g,k=>controllerLabels[k])
  if (touch)
    return text.replace(
      /\b(WASD|Shift|Space|LMB|RMB|Tab|Esc|[CQERADFG])\b/g,
      (k) => touchLabels[k],
    );
  return text.replace(/\b(WASD|Shift|Space|[CQERADFG])\b/g, (k) => {
    if (k === "WASD")
      return ["KeyW", "KeyA", "KeyS", "KeyD"]
        .map((code) => keyName(bindings[code]))
        .join(" ");
    return keyName(
      bindings[k === "Shift" ? "ShiftLeft" : k === "Space" ? k : "Key" + k],
    );
  });
}
function controls(selected = "") {
  screen(
    "controls",
    "Keyboard",
    () =>
      "<p>" +
      (capture
        ? "Press a letter, arrow, Shift or Space. Esc cancels."
        : "Choose an action to rebind. Keys already in use will swap.") +
      '</p><div class="grid">' +
      Object.entries(actionsByKey)
        .map(([code, title]) =>
          btn(
            title +
              " <b>" +
              (capture === code ? "…" : keyName(bindings[code])) +
              "</b>",
            () => {
              capture = code;
              controls(code);
            },
            capture === code,
          ),
        )
        .join("") +
      "</div>" +
      btn(
        "Back to settings",
        () => {
          capture = "";
          settings();
        },
        true,
      ) +
      btn("Restore keyboard defaults", () => {
        capture = "";
        bindings = defaultKeys();
        save("keys", bindings);
        controls();
      }),
    true,
  );
  if(selected){
    const index=Object.keys(actionsByKey).indexOf(selected)
    menu.querySelectorAll<HTMLButtonElement>(".grid button")[index]?.focus()
  }
}
function settings() {
  screen(
    "settings",
    "Settings",
    () =>
      '<div class="grid">' +
      Object.entries(opt)
        .map(([k, val]) => {
          let [lo, hi, step] =
            k == "Sensitivity"
              ? [0.2, 3, 0.1]
              : k == "FOV"
                ? [50, 85, 1]
                : [0, 100, 1];
          return (
            "<label>" +
            k +
            (typeof val == "boolean"
              ? '<input type="checkbox" ' + (val ? "checked" : "") + ">"
              : k == "Quality"
                ? "<select>" +
                  qualityNames
                    .map(
                      (s, i) =>
                        "<option " +
                        (val == i ? "selected" : "") +
                        ">" +
                        s +
                        "</option>",
                    )
                    .join("") +
                  "</select>"
                : '<input type="range" min="' +
                  lo +
                  '" max="' +
                  hi +
                  '" step="' +
                  step +
                  '" value="' +
                  val +
                  '"><output>' +
                  val +
                  "</output>") +
            "</label>"
          );
        })
        .join("") +
      '</div><nav class="settings-actions">' +
      btn("Keyboard controls", () => controls()) +
      btn("Done", back, true) +
      btn("Reset defaults", () => {
        Object.assign(opt, defaults);
        apply();
        settings();
      }) + "</nav>",
    true,
  );
  const options = menu.querySelector<HTMLElement>(".grid")!;
  const more = document.createElement("button");
  more.className = "settings-scroll";
  menu.querySelector("h2")!.append(more);
  const scrollCue = () => {
    more.hidden = options.scrollHeight <= options.clientHeight + 1;
    const end = options.scrollTop + options.clientHeight >= options.scrollHeight - 2;
    more.textContent = end ? "↑ Back to top" : "↓ More settings";
    more.onclick = () => options.scrollTo(0, end ? 0 : options.scrollTop + options.clientHeight * .8);
  };
  const sensitivity = (value:number) => value.toFixed(1) + "× · " + travelCm(value).toFixed(1) + " cm/360° @800 CPI";
  const scale = options.querySelectorAll("label")[Object.keys(opt).indexOf("Sensitivity")];
  scale.classList.add("sensitivity");
  scale.querySelector("input")!.setAttribute("aria-label", "Sensitivity");
  scale.querySelector("output")!.textContent = sensitivity(opt.Sensitivity);
  const syncMotion = () => {
    const reduced = opt["Reduced motion"];
    const labels = options.querySelectorAll("label");
    for (const name of ["Shake", "Bob"] as const) {
      const row = labels[Object.keys(opt).indexOf(name)];
      const input = row.querySelector("input")!;
      input.disabled = reduced;
      input.checked = !reduced && opt[name];
      row.classList.toggle("suppressed", reduced);
      const reason = row.querySelector("small");
      if (reduced && !reason) {
        const note = document.createElement("small");
        note.textContent = "Off while motion is reduced";
        note.id = "motion-" + name;
        input.setAttribute("aria-describedby",note.id);
        input.setAttribute("aria-label",name);
        row.insertBefore(note, input);
      } else if (!reduced) {
        input.removeAttribute("aria-describedby");
        reason?.remove();
      }
    }
  };
  syncMotion();
  options.onscroll = scrollCue;
  scrollCue();
  menu
    .querySelectorAll<HTMLInputElement | HTMLSelectElement>("input,select")
    .forEach(
      (e, i) =>
        (e.oninput = () => {
          let k = Object.keys(opt)[i];
          Object.assign(opt, {
            [k]:
              e instanceof HTMLSelectElement
                ? e.selectedIndex
                : e.type == "checkbox"
                  ? e.checked
                  : +e.value,
          });
          if (k === "Reduced motion") syncMotion();
          if (e.nextElementSibling) e.nextElementSibling.textContent = k==="Sensitivity" ? sensitivity(+e.value) : e.value;
          apply();
        }),
    );
}
let samplingSettings = "";
function apply() {
  const config = [
    opt.Quality,
    opt.FOV,
    opt["Adaptive resolution"],
    opt["Sun shafts"],
    opt.Bloom,opt.Flashes,opt["FPS overlay"],
  ].join("/");
  if (config !== samplingSettings) benchmark.clear();
  samplingSettings = config;
  save("prefs", opt);
  if (!opt["Adaptive resolution"]) budget = new ResolutionBudget();
  document.body.classList.toggle("contrast", opt.Contrast);
  document.body.classList.toggle("still", opt["Reduced motion"]);
  resize();
}
function bestiary() {
  screen(
    "help",
    "Wildlife",
    () =>
      "<p>Focus on either shoulder plate to knock it off. Hit the exposed teal spot for 2.25× damage, even through Bulwark armour.</p>" +
      species
        .map(
          (name, i) =>
            "<p><strong>" + name + "</strong> &nbsp; " + guide[i] + "</p>",
        )
        .join("") +
      "<p><strong>Choirmouth</strong> · Watch the mint pipes. Interrupt the call to stop a heal and a spread of spores.</p><p><strong>Bellback</strong> · The amber bells send a ring along the ground. Jump it or dash in during the windup.</p>"+
      "<p><strong>Rootcaller</strong> · Leave the orange circle or interrupt its call. <strong>Veilkeeper</strong> · Break either shoulder to cut the cyan ward protecting its pack.</p>" +
      '<nav class="guide-nav">' + btn("Field guide", help, true) + "</nav>",
    true,
  );
}
function help() {
  screen(
    "help",
    "Field guide",
    () =>
      "<p><strong>Your contract</strong> · Harvest three hearts and reach Last Light. Start by breaking a blue crystal on Safehaven.</p>" +
      (gamepad.active() ? "<p><strong>Left stick</strong> move · Right stick aim · Hold LT to mine · RT fire · RB use · View map</p>" :
        touch ? "<p><strong>Drag</strong> to move and aim · Hold Mine on blue · Fire at enemies · Use to interact</p>" :
        keyText("<p><strong>WASD</strong> move · Mouse aim · Hold RMB to mine · LMB fire · E use · Tab map</p>")) +
      (touch && !gamepad.active()
        ? "<p>Drag on the left to move. Push farther to sprint. Drag on the right or slide your finger on Fire or Mine to aim. Use two fingers to move and aim together.</p><p>Hold Mine and tap Fire when the white mark crosses gold. Press Swap to cycle owned equipment. Find a floating diamond on each world. At a station, open Oddities to buy tools and Tune to fit parts or buy a signature upgrade. Tap Reload again in the cyan band for a fast refill.</p><p>Dash into enemies or incoming spores. Slide on the ground or slam in the air. Jump during a slide to vault. Tap Route for guidance or Map for a waypoint.</p><p>Tap Use near stations and launch pads. Destroy both tendrils at each heart. Tap Use to begin, then hold Use after the waves to harvest. Collect all three hearts and board at Last Light.</p>"
        : keyText(
            "<p><strong>Movement</strong> · Shift sprint · Space jump · Q dash through ore or enemies · F shows a route for nine seconds. Tap F again to cycle destinations.</p><p>Tap C to slide through crystals. Jump during a slide or dash to vault. Tap C in the air to slam enemies within 4.5 m. Tap Space as you land to rebound.</p><p><strong>Combat</strong> · Dash into an incoming spore to send it back and refresh your dash. Red arrows warn of attacks from behind. Dash into a cyan Q warning to interrupt an attack, recover up to 12 shield and refresh your dash. Tap R again in the cyan reload zone for an instant refill.</p><p>Chain three breaks or kills within 7 seconds of each other. Overdrive grants six seconds of rapid fire, free ammo and faster mining. Breaks and kills refresh your dash while powered.</p><p><strong>Mining</strong> · Hold RMB on crystals within 9 m. Tap LMB once as the white mark enters gold to split the crystal instantly, gain 4 extra Mycelite and restore up to 8 shield. The burst strips armour and staggers nearby enemies in sight within 6 m. Bosses and enemies mid-charge or mid-leap resist it. A miss leaves the beam running. Approach the shards to collect Mycelite. Press E by a cyan supply station to upgrade. Oddities sells experimental gear. Cycle F to find the floating part on each world. Tune fits one reusable part and one signature upgrade per weapon.</p><p><strong>Equipment</strong> · R reload · 1–5 equipment · 6–0 Oddities (tap again for the paired tool) · Wheel cycles owned gear · G gravity grenade · Tab map · Esc or "+keyName(bindings.KeyP)+" pause · "+keyName(bindings.KeyH)+" toggle HUD</p><p><strong>Travel</strong> · Press E at a gold springcap to travel. Follow the pink links from a heart and shoot both tendrils. Check the map to choose which power to earn first. Start the harvest with E, clear the waves and hold E at the core. Each heart clears a piece of the signal. At Last Light, inspect the winch. Cutting the roots kills the colony. Bypassing them takes longer. Each relay job saves four seconds on the bypass. Complete both to avoid the extra wave. Defend the lift and hold E at the beacon to board.</p>",
          ) + "<p><strong>Controller</strong> · Left stick moves, right stick aims. A jumps, B slides, X reloads and Y swaps. LT mines, RT fires, LB dashes and RB interacts. Click the left stick to sprint or the right to scan. View opens the map. Start pauses. D-pad down hides the HUD.</p>") +
      "<p><strong>Outer belt</strong> · Defeat the local pack to draw out its guardian. Break either gold crown during a warning to cancel it. If both survive to half health, they guard the next cast. Each victory earns 90 M and a bonus for this run.</p>"+realms.map(a=>"<p class='region'><strong>"+a.name+" · "+a.boss+"</strong>"+a.description+" <em>Reward · "+a.perk+"</em></p>").join("")+
      "<p><strong>Gravity grenades</strong> · "+keyText("G")+" casts a rift. It pulls enemies in, eats incoming spores and collapses. Carry two. One returns every 16 seconds. Thorn Choir blooms on three quick hits. Rift Loom opens smaller wells.</p>" +
      '<nav class="guide-nav">' + btn("Wildlife and weaknesses", bestiary) +
      btn("Back", back, true) + "</nav>",
    true,
  );
}
function credits() {
  screen(
    "credits",
    "Credits",
    () =>
      "<p>SPOREFALL • Contract 07<br>Original procedural geometry and graphics created with OpenAI Codex.<br>ElevenLabs generated the music, effects and Pip’s voice (Lily).</p><p>PlayCanvas Engine · MIT<br>Barlow Condensed & Space Grotesk · SIL OFL<br>License files included in the build.</p>" +
      btn("Back", title, true),
  );
}
function tunePane(i:number){
  const switchTo=(d:number)=>shop(4,nextSlot(i,d,guns.map((_,j)=>Number(owned(j)))));
  const cost=60;
  const [name,hint]=signatures[i];
  const fitted=kit.slots[i];
  return '<div class="bench"><nav>'+btn("‹ Prev",()=>switchTo(-1))+
    btn(guns[i]+(gun===i?" · Equipped":" · Equip"),()=>{equip(i);shop(4,i)},true,gun===i)+btn("Next ›",()=>switchTo(1))+'</nav>'+
    btn('★ '+name+' <b>'+(evolved.has(i)?"Fitted":cost+" M")+'</b><small>'+hint+' · This contract</small>',()=>{
      if(money<cost||evolved.has(i))return;
      money-=cost;spent+=cost;bought++;evolved.add(i);playCue("upgrade",.8);shop(4,i);
    },false,evolved.has(i)||money<cost)+
    '<p>Parts · '+kit.found.reduce((a,b)=>a+b,0)+'/12 · Fit one per weapon. Find its twin for +50% effect. Tap again to remove.</p><div class="grid">'+
    parts.map(([label,,color],k)=>{
      const l=level(kit,k);
      const sources=[k,k+6].filter(j=>!kit.found[j]).map(j=>names[j]).join(" / ");
      return btn('<em style="color:#'+color.toString(16)+'">◆</em> '+label+(l===2?" II":"")+(k===fitted?" <b>Fitted</b>":"")+
        '<small>'+partEffect(k,l)+(sources?" · "+sources:"")+'</small>',()=>{
        if(!l)return;
        kit.slots[i]=fitted===k?-1:k;
        ammo[i]=Math.min(ammo[i],rounds(i));save("parts",kit);
        playCue("equip",.72);shop(4,i);
      },fitted===k,!l)
    }).join("")+'</div></div>'
}
function shop(tab: number,selected=gun) {
  const lesson = currentLesson();
  const tip = lesson && stationTip(lesson, money);
  screen(
    "shop",
    "Supply station",
    () =>
      "<p>" +
      money +
      " M available &nbsp; • &nbsp; " +
      Math.ceil(hp) +
      " HP &nbsp; / &nbsp; " +
      Math.ceil(shield) +
      " shield</p>" +
      (tip ? '<p class="lesson-tip">' + tip + '</p>' : "") + "<nav>" +
      ["Weapons", "Suit", "Extraction", "Oddities", "Tune"]
        .map((s, i) => btn(s, () => shop(i), i == tab))
        .join("") +
      '</nav>' + (tab===4?tunePane(selected):'<div class="grid'+(tab===3?' experimental':'')+'">' +
      [
        [0, 1, 2, 3, 12, 13, 14, 15],
        [4, 5, 6, 7, 11],
        [8, 9, 10],
        oddities.map((_,i)=>i+16),
      ][tab]
        .map((i) => {
          let p = prices[i][i == 11 ? 0 : rank[i]],
            full = i == 11 && hp == maxHP() && shield == maxShield(),
            acquired=i>=12&&!p,
            lock = acquired?gun===i-11:!p||p>money||full;
          return btn(
            (i>=16?'<svg viewBox="0 0 80 40" fill="'+tint(i-11)+'"><path fill-rule="evenodd" d="'+oddities[i-16].icon+'"/></svg>':"")+
            upgrades[i] +
              " <b>" +
              (acquired?(lock?"Equipped":"Equip"):full ? "Full" : !p ? "Max" : p + " M") +
              "</b><small>" +
              effects[i] +
              (i >= 11 ? "" : " • " + rank[i] + "/" + prices[i].length) +
              "</small>",
            () => {
              if(acquired){equip(i-11);shop(tab);return}
              if (lock || money < p) return;
              money -= p;
              spent += p;
              bought++;
              rank[i]++;
              if (i == 4) hp += 25;
              if (i == 5) shield += 20;
              if (i == 11) {
                hp = Math.min(maxHP(), hp + 40);
                shield = maxShield();
              }
              if (i >= 12) equip(i - 11);
              if (lesson === "upgrade" && currentLesson() === "launch")
                say("Upgrade fitted   /   Head to the launch pad", 2);
              playCue("upgrade", 0.72);
              shop(tab);
            },
            false,
            lock,
          );
        })
        .join("") +
      "</div>") +
      btn("Resume", resume, true),
    true,
  );
}
function routes() {
  let route = path(worlds, w.id, destination);
  screen(
    "routes",
    "Springcap",
    () =>
      "<p>" +
      (route.length > 1
        ? "Next stop <strong>" +
          names[route[1]] +
          "</strong>" +
          (route.length > 2 ? " for " + names[destination] : "")
        : "Select a flight from " + names[w.id]) +
      keyText(
        ". Steer with A / D through all three rings to land in Overdrive.</p>",
      ) +
      w.links
        .map((i) =>
          btn(
            names[i] +
              " <b>" +
              Math.round(w.c.distance(worlds[i].c)) +
              " m</b><small>" +
              role(i) + (realm(i)&&!worlds[i].cleared?" · "+realm(i)!.perk+" · 90 M":"") +
              (worlds[i].heart && !worlds[i].done
                ? "  ·  " + powers[i - 3].detail
                : "") +
              "</small>",
            () => launch(i),
            i == route[1],
          ),
        )
        .join("") +
      btn("Belt map", map) +
      btn("Cancel", resume),
  );
}
function role(i: number) {
  const zone=realm(i);
  if(zone)return worlds[i].cleared?"✓ "+zone.perk:zone.boss;
  if(i>=7)return worlds[i].cleared?"Cleared · Station":(i===7?"Choirmouth":"Bellback")+" · 60 M"
  return worlds[i].heart
    ? worlds[i].done
      ? "Harvested"
      : "Heart • " + powers[i - 3].name
    : i == 6
      ? "Beacon • Station"
      : jobFor(i)
        ? "Station · " + relayLabel(i)
        : "Supply station";
}
function map() {
  const route=path(worlds,w.id,destination);
  const goal=realm(destination);
  const motion=!opt["Reduced motion"]&&!matchMedia("(prefers-reduced-motion: reduce)").matches;
  const summary=goal&&!worlds[destination].cleared?
    "Optional boss · "+goal.boss+" · 90 M + "+goal.perk :
    destination>=7 || jobFor(destination) ? role(destination) : signals[tier];
  screen("map","Belt map",()=>
    mapCorners+'<div class="map">'+strands(worlds,route,motion)+
    worlds.map((a,i)=>{
      const [x,y]=chart[i];
      return `<div style="left:${x/10}%;top:${y/5}%" class="orbital ${w===a?"here":a.visited?"visited":""}">`+
        btn(destinationArt(i,w===a,a.done||a.cleared)+
          '<span class="planet-label">'+names[i]+'</span>'+
          (a===w || i===destination ? '<span class="pin">'+(a===w?"You are here":"Target")+'</span>' : "")+'<small>' + (w===a?"Current world · ":a.visited?"Visited · ":"")+role(i)+'</small>',()=>{
          destination=i;
          userWaypoint=w.id!==i;
          clearGuide();
          if(userWaypoint&&!flight&&battle<0)guideToPad();
          map();
          if(keyboardMenu)menu.querySelector<HTMLButtonElement>(".orbital .prime")?.focus({preventScroll:true});
        },i===destination)+'</div>';
    }).join("")+
    '</div><div class="chart-footer"><div class="voyage"><p class="path"><span>Choose waypoint</span>'+
    route.map(i=>names[i]).join(" <b>→</b> ")+'</p><p class="report">'+summary+'</p></div>'+
    powerGuide()+btn("Resume",resume,true)+'</div>',true);
  const note=menu.querySelector(".report")!;
  menu.querySelectorAll<HTMLButtonElement>(".orbital button").forEach((button,i)=>{
    button.setAttribute("aria-pressed",String(i===destination));
    const preview=()=>note.textContent=names[i]+" · "+role(i);
    const restore=()=>note.textContent=summary;
    button.onmouseenter=button.onfocus=()=>{if(i!==destination)preview()};
    button.onmouseleave=button.onblur=restore;
  });
}
function powerGuide(){
  return '<div class="powers">'+powers.map((p,i)=>
    `<div style="--heart:${p.color}" class="${worlds[i+3].done?"earned":""}">${heart(true)}<div><strong>${worlds[i+3].done?"✓ ":""}${names[i+3]}</strong>${p.detail}</div></div>`
  ).join("")+"</div>";
}
function lastHits() {
  const end = hitLog.entries.at(-1);
  if (!end) return "";
  const trail = hitLog.entries
    .map((hit) => {
      const split = [
        hit.shield > 0 ? Math.ceil(hit.shield) + " shield" : "",
        hit.hp > 0 ? Math.ceil(hit.hp) + " HP" : "",
      ].filter(Boolean);
      return (
        "<div><small>" +
        clock(hit.time) +
        "</small> " +
        threats[hit.cause][0] +
        "<strong>−" +
        split.join(" · −") +
        "</strong></div>"
      );
    })
    .join("");
  return (
    '<div class="debrief"><header>FINAL HITS &nbsp; / &nbsp; ' +
    names[w.id] +
    "</header>" +
    trail +
    "<p>" +
    threats[end.cause][1] +
    "</p></div>"
  );
}
function results(win: boolean) {
  tricks.clear();
  if (win && lift) {
    reports.add(lift);
    if (!(import.meta.env.DEV && location.search === "?qa"))
      save("report-" + lift, true);
  }
  let total = kills.reduce((s, k) => s + k),
    points = score(tier, total, earned, elapsed, win);
  if (!(import.meta.env.DEV && location.search == "?qa")) {
    best[difficulty] = Math.max(best[difficulty], points);
    save("best", best);
    record = [
      { seed, difficulty, win, points, lift, aboard: crewCount() },
      ...record,
    ].slice(0, 5);
    save("history", record);
  }
  conclusion(win);
  playCue(win ? "win" : "loss", 0.72);
  screen(
    "results",
    win ? "Contract complete" : "Suit offline",
    () =>
      "<p>" +
      (win
        ? "47 crew rescued · Mara is on the bridge"
        : lift
          ? crewCount() + "/47 aboard · Suit signal lost"
          : tier === 3
            ? "Cradle waiting at Last Light"
            : "Search interrupted") +
      " &nbsp; / &nbsp; " +
      modes[difficulty] +
      " &nbsp; / &nbsp; " +
      clock(elapsed) +
      "</p><p><strong>PIP</strong> &nbsp; " +
      closing(win) +
      "</p><p class='dispatch'>" +
      outcome(win, tier, lift, crewCount()) +
      "</p>" +
      (win ? "" : lastHits()) +
      "<h3>" +
      points +
      " PTS • BEST " +
      best[difficulty] +
      "</h3><p>" +
      tier +
      "/3 hearts · " +
      worlds.filter((a) => a.visited).length +
      " worlds · " +
      mined +
      " crystals · " +
      cleanCuts +
      " clean cuts · " +
      earned +
      " M earned · " +
      spent +
      " spent · " +
      bought +
      " purchases<br>Crew logs " +
      jobs.filter((j) => j.count === j.goal).length +
      "/2 · Archive " +
      archive.size +
      "/" +
      letters.length +
      "</p><p>" +
      species.map((s, i) => s + " " + kills[i]).join(" · ") +
      "<br>Damage " +
      Math.round(dealt) +
      " dealt / " +
      Math.round(taken) +
      " taken · Accuracy " +
      (shots ? Math.round((hits / shots) * 100) + "%" : "—") +
      '</p><div class="grid">' +
      btn("Retry", startRun, true) +
      btn("Main menu", title) +
      "</div>" +
      (opt["FPS overlay"] ? btn("Benchmark report", showBenchmark) : ""),
    true,
  );
}
window.onblur = () => {
  if (state === "opening") endOpening(true);
  clear();
  if (state == "play") pause();
};
document.onvisibilitychange = () => {
  if (!document.hidden && app) app.renderNextFrame = true;
  if (document.hidden) {
    if (state === "opening") endOpening(true);
    silenceEffects();
    scoreMusic(0, -1);
    radioTick(0, false);
  }
  if (document.hidden && state == "play") pause();
};
window.onkeydown = (e) => {
  if (document.querySelector("dialog.benchmark[open]")) return;
  let k = e.code;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  keyboardMenu=true
  if (e.repeat && !(state === "help" && ["ArrowUp","ArrowDown"].includes(k))) {
    if(state==="play" && (k==="Tab"||k==="Space"||k.startsWith("Arrow")))e.preventDefault()
    return
  }
  if (state === "opening") {
    if (k === "Escape") {
      endOpening(true);
      return;
    }
    if (k === "Space" || k === "Enter") {
      e.preventDefault();
      endOpening();
    }
    return;
  }
  if (state === "help" && ["ArrowUp","ArrowDown","PageUp","PageDown"].includes(k)) {
    const section = menu.querySelector("section")!;
    const amount = k.startsWith("Page") ? section.clientHeight * .7 : 56;
    section.scrollBy(0, k.endsWith("Up") ? -amount : amount);
    e.preventDefault();
    return;
  }
  if (state === "controls") {
    if (capture) {
      e.preventDefault();
      if (
        k === "Escape" ||
        bind(bindings, capture, k === "ShiftRight" ? "ShiftLeft" : k)
      ) {
        const selected=capture
        capture = "";
        save("keys", bindings);
        controls(selected);
      }
      return
    } else if (k === "Escape") {
      settings();
      menu.querySelector<HTMLButtonElement>(".settings-actions button")?.focus()
      return
    }
  }
  if (
    state !== "play" &&
    state !== "ending" &&
    ["ArrowUp", "ArrowDown"].includes(k) &&
    !(
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLSelectElement
    )
  ) {
    const controls = Array.from(
      menu.querySelectorAll<HTMLElement>(menuControls),
    );
    const index = controls.indexOf(document.activeElement as HTMLElement);
    const next =
      k === "ArrowDown"
        ? index + 1
        : index < 0
          ? controls.length - 1
          : index - 1;
    controls[(next + controls.length) % controls.length]?.focus();
    e.preventDefault();
    return;
  }
  if (k === "Enter" && (state === "title" || state === "brief") &&
      document.activeElement === document.body) {
    e.preventDefault();
    menu.querySelector<HTMLButtonElement>("button.prime")?.click();
    return;
  }
  if (state == "ending" && ending > 1) {
    results(true);
    return;
  }
  if (state != "play") {
    if (
      state == "map" &&
      k == "Tab" &&
      !e.shiftKey &&
      document.activeElement == document.body
    ) {
      e.preventDefault();
      resume();
    }
    if ((k === "Escape" || k===bindings.KeyP) && state === "pause") {
      resume();
      return;
    }
    if (k === "Escape" && state === "lock") {
      denied();
      return;
    }
    if (k == "Escape") {
      if (state === "lift") resume();
      else if (state === "blocked") title();
      else if (
        ["brief", "credits", "help", "settings", "comms"].includes(state)
      )
        back();
      else if (["map", "shop", "routes", "confirm"].includes(state)) pause();
    }
    return;
  }
  k = logical(bindings, k);
  if (!k) return;
  if (k === "Tab" || k === "Space" || e.code.startsWith("Arrow"))
    e.preventDefault();
  pressKey(k);
};
function pressKey(k: string) {
  if (state !== "play") return;
  keys.add(k);
  if (k == "Tab") {
    map();
    return;
  }
  if (k == "Escape" || k==="KeyP") {
    pause();
    return;
  }
  if (k==="KeyH") {
    opt["Hide HUD"]=!opt["Hide HUD"]
    save("prefs",opt)
    app.renderNextFrame=true
  }
  if (k == "KeyR" && !flight) reloadPressed();
  if (k==="KeyG") tossPod();
  if (/^Digit[0-9]$/.test(k)) equip(keySlot(Number(k.slice(-1)),gun,owned));
  if (k == "KeyE" && !dive) interact();
  if (k.startsWith("Shift")) sprint = !sprint;
  if (k == "Space" && !flight) jump = dive ? 0.23 : 0.16;
  if (k === "KeyF" && !flight) scanRoute();
  if (k === "KeyC") trick();
  const extra =
    worlds[4].done && alt > 0.05 && !airDash && dash > 0 && dashing <= 0;
  if (k == "KeyQ" && (dash <= 0 || extra) && !flight) {
    if (extra) {
      airDash = true;
      vy = Math.max(vy, 2.8);
      reward("SLIPSTREAM");
    }
    dash = 2 * (1 - 0.2 * rank[7]) * (worlds[11].cleared?.75:1);
    dive = carry = false;
    slide = rebound = 0;
    if (vy < -11) vy = 0;
    dashing = 0.19;
    struck.clear();
    const dir = add(
      mul(forward, +keys.has("KeyW") - +keys.has("KeyS")),
      right,
      +keys.has("KeyD") - +keys.has("KeyA"),
    );
    vel = mul(dir.lengthSq() ? unit(dir) : forward, 19);
    playCue("dash", 0.72);
  }
}
window.onkeyup = (e) => keys.delete(logical(bindings, e.code));
canvas.oncontextmenu = (e) => e.preventDefault();
canvas.onmousedown = (e) => {
  if (state === "opening" && !touch && e.button === 0) {
    endOpening();
    return;
  }
  if (!touch) mouseDown(e.button);
};
function mouseDown(button: number) {
  if (state == "play") {
    if (button == 0) {
      if (mine) {
        if (!hold && !flight && !cut) {
          const { obj, p } = beamRay();
          if (obj?.t === "ore") cut = { ore: obj, point: p };
        }
        return;
      }
      fire = true;
      trigger = !flight && Math.max(reload,cool) <= bufferSeconds;
      tapLife = trigger ? bufferSeconds : 0;
    }
    if (button == 2) {
      trigger = false;
      mine = true;
    }
  }
}
window.onmouseup = (e) => {
  if (!touch) mouseUp(e.button);
};
function mouseUp(button: number) {
  if (!button) {
    fire = false;
    if (mine || flight) trigger = false;
  }
  if (button == 2){mine=false}
}
window.addEventListener("pointercancel", () => { if(!touch) clear(); });
canvas.onwheel = (e) => {
  if (state == "play") {
    e.preventDefault();
    cycle(e.deltaY > 0 ? 1 : -1);
  }
};
function cycle(direction: number) {
  equip(nextSlot(gun,direction,guns.map((_,i)=>i===0?1:rank[i+11])));
}
window.onmousemove = (e) => {
  if (!touch) look(e.movementX, e.movementY);
};
function look(dx: number, dy: number) {
  if (state == "play") {
    const s = mouseScale * opt.Sensitivity;
    if (!flight && !opt["Reduced motion"]) movement.turn(dx*s,dy*s*(opt["Invert Y"]?-1:1));
    forward = unit(
      add(mul(forward, Math.cos(dx * s)), cross(forward, n), Math.sin(dx * s)),
    );
    pitch = clamp(pitch - dy * s * (opt["Invert Y"] ? -1 : 1), -1.48, 1.48);
    if (!flight) view();
  }
}
const pad = touchControls({
  press: pressKey,
  release: (code) => keys.delete(code),
  aim: look,
  mouse: (button, down) => (down ? mouseDown(button) : mouseUp(button)),
  cycle: () => cycle(1),
});
const gamepad=controller({
  state:()=>state,press:pressKey,release:code=>keys.delete(code),
  mouse:(button,down)=>down?mouseDown(button):mouseUp(button),
  swap:()=>cycle(1),turn:look,
  activate:()=>{keyboardMenu=true},
  lost:()=>{
    clear()
    if(state==="opening")endOpening(true)
    if(state==="play")pause("Controller disconnected. Reconnect or resume with the mouse.")
  },
  navigate(action){
    if(state==="opening"){
      if(["accept","back","start"].includes(action))endOpening()
      return
    }
    if(state==="ending"){if(ending>1)results(true);return}
    const dialog=document.querySelector<HTMLDialogElement>("dialog[open]")
    if(action==="back"){
      if(dialog)dialog.close()
      else if(state==="map")resume()
      else if(state!=="title")window.dispatchEvent(new KeyboardEvent("keydown",{code:"Escape"}))
      return
    }
    if(action==="start"&&state==="pause")return resume()
    if(action==="start"&&state==="brief")return menu.querySelector<HTMLButtonElement>("button.prime")?.click()
    const list=Array.from((dialog||menu).querySelectorAll<HTMLElement>(menuControls)).filter(n=>!n.hidden)
    if(!list.length)return
    const i=list.indexOf(document.activeElement as HTMLElement)
    const current=list[i]||list[0]
    if(action==="accept"||action==="start"){
      if(current instanceof HTMLSelectElement)current.selectedIndex=(current.selectedIndex+1)%current.length
      else return current.click()
      current.dispatchEvent(new Event("change"))
      current.dispatchEvent(new Event("input"))
      return
    }
    const sign=action==="up"||action==="left"?-1:1
    if (state === "help" && (action === "up" || action === "down")) {
      const section = menu.querySelector("section")!;
      section.scrollBy(0, sign * section.clientHeight * .55);
      return;
    }
    if(i>=0&&(action==="left"||action==="right")){
      if(current instanceof HTMLInputElement){
        if(current.type==="checkbox")current.checked=sign===1
        else if(sign===1)current.stepUp()
        else current.stepDown()
        current.dispatchEvent(new Event("input"))
        return
      }
      if(current instanceof HTMLSelectElement){
        current.selectedIndex=Math.max(0,Math.min(current.length-1,current.selectedIndex+sign))
        current.dispatchEvent(new Event("change"))
        current.dispatchEvent(new Event("input"))
        return
      }
    }
    list[i<0?(sign>0?0:list.length-1):(i+sign+list.length)%list.length].focus()
  }
})
let budget = new ResolutionBudget();
function adjustResolution(dt: number) {
  if (opt["Adaptive resolution"] && !captureMode && budget.update(dt)) resize();
}
function resize() {
  const rotated = touch && innerHeight > innerWidth;
  const width = rotated ? innerHeight : innerWidth,
    height = rotated ? innerWidth : innerHeight;
  optics.quality = opt.Quality;
  optics.sunlight.ultra = opt.Quality === 3;
  app.renderNextFrame = true;
  const s =
    (opt["Adaptive resolution"] ? budget.scale : 1) *
    Math.min(
      [0.6, 0.8, touch ? 1 : 1.25, 1.5][opt.Quality],
      Math.sqrt(
        [921600, 1620000, touch ? 3686400 : 5760000, 8294400][opt.Quality] /
          Math.max(1, width * height),
      ),
    );
  if (
    fx.width === width &&
    fx.height === height &&
    canvas.width === Math.round(width * s) &&
    canvas.height === Math.round(height * s)
  )
    return;
  app.setCanvasResolution(
    pc.RESOLUTION_FIXED,
    Math.round(width * s),
    Math.round(height * s),
  );
  canvas.style.width = canvas.style.height = "100%";
  fx.width = width;
  fx.height = height;
}
function muzzlePixel() {
  const tip=hands.camera!.worldToScreen(models[gun].getWorldTransform().transformPoint(v(0,.016,-.923)));
  tip.x *= fx.width/canvas.clientWidth;
  tip.y *= fx.height/canvas.clientHeight;
  return tip;
}
function project(p: Vec) {
  let a = cam.camera!.worldToScreen(p, undefined, fx.width, fx.height);
  a.x *= fx.width / canvas.clientWidth;
  a.y *= fx.height / canvas.clientHeight;
  return a;
}
function label(s: string, x: number, y: number, c = "white") {
  ctx.font = "bold 14px Space Grotesk";
  ctx.textAlign = "center";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#080e20";
  ctx.strokeText(s, x, y);
  ctx.fillStyle = c;
  ctx.fillText(s, x, y);
}
function marker(a: Item, s: string, c: string) {
  let p = add(a.pos, a.n, 1.95),
    d = sub(p, eye),
    dist = Math.round(n.distance(a.n) * w.r);
  if (dist < 3 || guidePath?.item === a) return;
  let q = project(p),
    x = q.x,
    y = q.y;
  if (
    d.dot(aim) < 0 ||
    (a.t === "pad" && hud.classList.contains("engaged")) ||
    x < 85 ||
    x > fx.width - 85 ||
    y < 90 ||
    y > fx.height - 105
  ) {
    let left = d.dot(right) < 0;
    x = left ? 100 : fx.width - 100;
    y = fx.height * (a.t == "pad" ? 0.54 : a.t === "enemy" ? 0.34 : 0.4);
    if (a.t==="pad" && hud.classList.contains("engaged")) {
      y = Math.max(106, fx.height * (touch ? .42 : .33));
      x = left ? 72 : fx.width - 72;
      if (d.dot(aim)>0) s = "↑ " + s;
    }
    s = left ? "‹ " + s : s + " ›";
  }
  // Keep a projected marker clear of the active route strip.
  if (guidePath && !hud.classList.contains("engaged") &&
      Math.abs(x-fx.width*.5)<200 && Math.abs(y-fx.height*.32)<32)
    x = x < fx.width*.5 ? 98 : fx.width-98;
  const text = s.toUpperCase() + "   " + dist + " M";
  ctx.save();
  ctx.translate(x, y);
  ctx.font = "600 12px Space Grotesk";
  ctx.textAlign = "center";
  let width = ctx.measureText(text).width / 2 + 10;
  ctx.fillStyle = "rgba(7,6,19,.76)";
  ctx.beginPath();
  ctx.roundRect(-width, -14, width * 2, 21, 5);
  ctx.fill();
  ctx.fillStyle = c;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
function prompt() {
  if (flight)
    return (
      (gates.length
        ? gates[0].lane > 0
          ? "D   ▸   Hold right"
          : "◂   A   Hold left"
        : names[target]) +
      " &nbsp; / &nbsp; " +
      rings +
      " of 3 rings"
    );
  if (opt.Hints) {
    if (rebound || dive) return "Space   /   Rebound";
    if (slide) return "Space   /   Vault";
    if (alt > 0.4 && !slamWait) return "C   /   Ground slam";
  }
  if (near("pad"))
    return battle >= 0
      ? "Flight locked during encounter"
      : "E   /   Launch springcap";
  const lesson = currentLesson();
  if (near("terminal", 2.5) && battle < 0 && lesson !== "launch") return "E   /   Upgrade station";
  if (near("heart"))
    return w.list("tendril").length
      ? w.list("tendril").length === 1
        ? "Destroy the last tendril"
        : "Destroy both glowing tendrils"
      : battle < 0
        ? "E   /   Connect " + circuits[tier]
        : ready()
          ? "Hold E   /   Harvest " + Math.floor((hold / 2.2) * 100) + "%"
          : "E   /   Abort harvest";
  if (near("beacon", 2.5))
    return tier < 3
      ? "Lift offline   /   Find three hearts"
      : battle < 0
        ? "E   /   Inspect the winch"
        : escape >= duration() + 2
          ? "Hold E   /   Board " + Math.floor(hold * 100) + "%"
          : "";
  if (!opt.Hints || reload) return "";
  if (
    dash <= 0 &&
    w.items.some(
      (a) =>
        a.t === "shot" &&
        a.hp > 0 &&
        !a.returned &&
        a.pos.distance(eye) < 9 &&
        sub(eye, a.pos).dot(a.vel) > 0,
    )
  )
    return "Q into a spore to return it";
  if (lesson === "crystal" || (lesson === "upgrade" && money < 30)) {
    if (!mine && w.items.some(o=>o.t==="loot" && o.hp>0 && !o.inReach && !o.magnet && o.pos.distance(eye)<13))
      return "Move near the blue shards to collect";
    if (lesson==="crystal" && w.items.some(o=>o.deposit && o.hp>0 && !o.deposit.health[0]))
      return "Hold RMB on the remaining shards";
    if (mine) return "Stay on blue · Tap LMB in gold";
    return touch && !gamepad.active() ? "Hold Mine on blue" : "WASD move · Hold RMB to mine";
  }
  if (lesson === "fight") {
    if (reload) return "Reloading · Q to dash";
    if (w.list("enemy").some(a => a.opening && a.broken)) return "Aim for teal · 2.25× damage";
    return touch && !gamepad.active() ? "Fire or Dash" : "LMB fire · Q dash";
  }
  if (lesson && guidePath?.tutorial)
    return lesson === "upgrade" ? "Follow the trail to the station" : "Follow the trail to the launch pad";
  if (guidePath && !mine && battle < 0 && !w.items.some(o=>o.t==="enemy"&&o.hp>0&&o.pos.distance(eye)<8))
    return "F   /   Cycle route";
  if (!mined && !w.id && !w.list("enemy").length)
    return touch
      ? mine
        ? "Tap Fire in gold"
        : "Hold Mine on a crystal"
      : mine
        ? "Hold RMB   •   Tap LMB in gold for a clean cut"
        : "Hold RMB to mine   •   Q to smash   •   WASD to move";
  if (!w.id && !bought && money >= 30)
    return "F to find the station   /   E to upgrade";
  if (w.heart && !w.done && battle < 0)
    return w.list("tendril").length
      ? w.list("tendril").length === 1
        ? "Shoot the last pink tendril"
        : "Shoot the two pink tendrils"
      : "Approach the exposed heart";
  if (!w.id && mined && money < 30 && !bought && !w.list("enemy").length)
    return "Mine another crystal for an upgrade   •   Or launch now";
  if (battle < 0 && !w.list("enemy").length)
    return "F for a route   •   Tab for belt map";
  return "";
}
let lastHud = "";
function halo(p: Vec, r: number, c: string) {
  let delta = sub(p, eye),
    d = delta.length();
  if (delta.dot(aim) < 0.24 || d > 27) return;
  let u = project(p),
    size = (fx.height * r) / d;
  if (
    u.x < -size ||
    u.x > fx.width + size ||
    u.y < -size ||
    u.y > fx.height + size
  )
    return;
  let g = ctx.createRadialGradient(u.x, u.y, 0, u.x, u.y, size);
  g.addColorStop(0, c);
  g.addColorStop(1, "transparent");
  ctx.fillStyle = g;
  ctx.globalCompositeOperation = "lighter";
  ctx.fillRect(u.x - size, u.y - size, 2 * size, 2 * size);
  ctx.globalCompositeOperation = "source-over";
}
function dangerZone(o: Item) {
  // Project each point on the curved terrain so the warning stays on the surface.
  const axis = unit(cross(o.n, o.heading)),
    leap = o.i === 2 || o.strain===3;
  ctx.save();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = o.strain===3 ? "#ff963d" : leap ? "#ff61c6" : "#ffb03b";
  ctx.shadowColor = ctx.strokeStyle;
  ctx.shadowBlur = 6;
  ctx.beginPath();
  let pen = false;
  function point(q: Vec) {
    const p = w.point(unit(q), 0.09);
    if (sub(p, eye).dot(aim) < 0.45) {
      pen = false;
      return;
    }
    const u = project(p);
    if (pen) ctx.lineTo(u.x, u.y);
    else ctx.moveTo(u.x, u.y);
    pen = true;
  }
  if (leap) {
    for (let j = 0; j <= 40; j++) {
      const angle = (tau * j) / 40;
      point(
        add(
          o.goal,
          add(
            mul(axis, Math.cos(angle)),
            unit(cross(axis, o.goal)),
            Math.sin(angle),
          ),
          2.45 / w.r,
        ),
      );
    }
  } else
    for (const sign of [-1, 1]) {
      pen = false;
      for (let j = 0; j <= 18; j++)
        point(add(v().lerp(o.n, o.goal, j / 18), axis, (sign * 1.52) / w.r));
    }
  ctx.stroke();
  ctx.restore();
}
function drawBearing(c: CanvasRenderingContext2D, x: number, y: number) {
  c.save();
  c.translate(x, y);
  const radius = Math.min(x, y) * 0.39;
  for (const a of warningArcs) {
    const bearing =
      Math.atan2(a.dir.dot(right), a.dir.dot(forward)) - Math.PI / 2;
    c.strokeStyle = a.shield ? "#36dcff" : "#ff4564";
    c.globalAlpha = Math.min(1, a.life * 2);
    const spread = .16 + a.weight * .31;
    c.lineWidth = (3 + a.weight*6) * Math.max(.8,y/360);
    c.beginPath();
    c.arc(0, 0, radius, bearing - spread, bearing + spread);
    c.stroke();
    c.save();
    c.rotate(bearing);
    c.fillStyle = c.strokeStyle;
    c.beginPath();
    c.moveTo(radius+13,0);
    c.lineTo(radius, -9); c.lineTo(radius,9); c.fill();
    // Short torn bands on the attacked edge. The centre stays unobstructed.
    const edge = Math.min(x/Math.max(.001,Math.abs(Math.cos(bearing))),y/Math.max(.001,Math.abs(Math.sin(bearing))));
    c.globalAlpha *= .68;
    for (let i=0;i<Math.ceil(a.weight*3);i++) {
      const offset=(i-1)*13;
      const depth=(.045 + a.weight*.16)*y*(1-i*.16);
      c.beginPath();c.moveTo(edge+30,offset-9);
      c.lineTo(edge-depth*.56,offset-4);c.lineTo(edge-depth,offset+6);
      c.lineTo(edge-depth*.48,offset+2);c.lineTo(edge+30,offset+7);c.fill();
    }
    c.restore();
    if (a === warningArcs.at(-1) && (opt["Damage numbers"] || a.depleted)) {
      const text =
        (a.depleted ? "SHIELD DOWN  " : "") +
        (opt["Damage numbers"] ? "−" + a.loss : "");
      label(
        text,
        (radius + 28) * Math.cos(bearing),
        a.depleted && Math.abs(Math.cos(bearing))>.72
          ? -Math.max(54, radius*.82)
          : (radius + 28) * Math.sin(bearing) + 5,
        a.shield ? "#5beaff" : "#ff7386",
      );
    }
  }
  c.restore();
}
function drawTethers() {
  if (!w.heart || w.done) return;
  const heart = w.list("heart")[0];
  if (!heart || n.dot(heart.n) < 0.85) return;
  const links = w.list("tendril");
  if (!links.length) {
    halo(heart.pos, 2.3, "#ffb83466");
    return;
  }
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (const link of links) {
    const start = link.pos,
      end = add(heart.pos, heart.n, 0.68);
    if (sub(start, eye).dot(aim) < 0.45 || sub(end, eye).dot(aim) < 0.45)
      continue;
    const phase = opt["Reduced motion"] ? 0.5 : (elapsed * 1.25 + link.n.x) % 1;
    const arc = (u: number) =>
      project(
        add(
          add(start, sub(end, start), u),
          heart.n,
          Math.sin(Math.PI * u) *
            (0.85 + 0.09 * Math.sin(phase * 6.283 + u * 6)),
        ),
      );
    ctx.beginPath();
    for (let j = 0; j <= 24; j++) {
      const p = arc(j / 24);
      if (j) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
    }
    for (const [width, c] of [
      [10, "#ff00562a"],
      [4, "#ff155451"],
      [1.3, "#ff90b9"],
    ] as const) {
      ctx.lineWidth = width;
      ctx.strokeStyle = c;
      ctx.stroke();
    }
    const p = arc(phase);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.3, 0, 2 * Math.PI);
    ctx.fillStyle = "#ffe5cb";
    ctx.fill();
  }
  ctx.restore();
}
function draw() {
  const sampleTime = opt["FPS overlay"] ? performance.now() : 0;
  if (opt["FPS overlay"])
    benchmark.frame(
      sampleTime,
      canvas.width,
      canvas.height,
      flight ? 2 : battle >= 0 || direction.tension > 0 ? 1 : 0,
    );
  let W = fx.width,
    H = fx.height,
    x = W / 2,
    y = H / 2;
  if (flight) {
    ctx.save();
    if (!opt["Reduced motion"]) {
      ctx.translate(x, y);
      ctx.scale(W / H, 1);
      for (let j = 0; j < 48; j++) {
        const phase = (flight * 4 + j * 0.618) % 1,
          r = H * (0.27 + 0.45 * phase ** 2);
        ctx.rotate(2.4);
        ctx.strokeStyle = "rgba(148,242,255," + 0.42 * phase + ")";
        ctx.beginPath();
        ctx.moveTo(r, 0);
        ctx.lineTo(r + H * 0.075 * phase, 0);
        ctx.stroke();
      }
      ctx.restore();
      ctx.save();
    }
    if (pickup) {
      ctx.globalAlpha = Math.min(1, pickup * 6);
      label(
        rings === 3 ? "PERFECT FLIGHT" : "RING  +1",
        x,
        H * 0.29,
        "#ffe178",
      );
      if (!opt["Reduced motion"]) {
        const glow = ctx.createRadialGradient(x, y, H * 0.26, x, y, W * 0.56);
        glow.addColorStop(0, "transparent");
        glow.addColorStop(1, "rgba(255,184,60," + pickup + ")");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, W, H);
      }
    }
    ctx.restore();
  }
  if (hp/maxHP() < .3 && !flight) {
    const danger = 1-hp/(.3*maxHP());
    const beat = opt["Reduced motion"] || !opt.Flashes ? .5 : Math.pow(Math.max(0,Math.cos(elapsed*8)),4);
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(x,y);
    const edge = ctx.createRadialGradient(0,0,.7,0,0,1.1);
    edge.addColorStop(0,"transparent");
    edge.addColorStop(1,"rgba(159,8,53,"+(.08+danger*(.14+.1*beat))+")");
    ctx.fillStyle=edge;
    ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  }
  if (flash > 0 && opt.Flashes && !opt["Reduced motion"]) {
    let g = ctx.createRadialGradient(x, y, H * 0.28, x, y, W * 0.58);
    g.addColorStop(0, "transparent");
    g.addColorStop(
      1,
      (warningArcs.at(-1)?.shield ? "rgba(10,170,255," : "rgba(255,20,50,") +
        flash * (warningArcs.at(-1)?.weight ?? 1) +
        ")",
    );
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  if (!flight) {
    const close = w.items.some(o=>o.t==="enemy" && o.hp>0 && o.pos.distance(eye)<8);
    hud.classList.toggle("engaged", close || warningArcs.length > 0);
    drawPowers();
  }
  if(!flight)drawDust(ctx,eye,aim,project)
  if (!flight) drawImpacts(ctx, eye, aim, project);
  for (let a of particles) {
    if (sub(a.a, eye).dot(aim) < 0) continue;
    let u = project(a.a),
      q = project(a.b),
      f = a.t / a.max;
    ctx.globalAlpha = Math.min(1, f * 2);
    if (a.s) {
      let x0 = q.x + (u.x - q.x) * f,
        y0 = q.y + (u.y - q.y) * f;
      if (/^\d+$/.test(a.s)) {
        ctx.save();
        ctx.textAlign = "center";
        ctx.font =
          "italic 800 " + Math.round(21 + f * 8) + "px Barlow Condensed";
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#230b1e";
        if (guidePath && !hud.classList.contains("engaged") &&
            Math.abs(x0+26-W*.5)<146 && Math.abs(y0-28-H*.32)<34)
          x0 = W*.5 + (x0+26<W*.5 ? -1 : 1)*153 - 26;
        ctx.strokeText(a.s, x0 + 26, y0 - 28);
        ctx.fillStyle = a.c;
        ctx.fillText(a.s, x0 + 26, y0 - 28);
        ctx.restore();
      } else if (a.s == "•") {
        ctx.fillStyle = a.c;
        ctx.beginPath();
        ctx.arc(x0, y0, 1 + 2 * f, 0, tau);
        ctx.fill();
      } else label(a.s, x0, y0, a.c);
    } else {
      ctx.strokeStyle = ctx.shadowColor = a.c;
      ctx.shadowBlur = 9;
      ctx.lineWidth = Math.max(2,H*.003);
      ctx.beginPath();
      ctx.moveTo(u.x, u.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
  }
  if (!flight) {
    for (let a of w.items) {
      if (a.n.dot(n) < 0.83 || a.pos.distance(eye) < 1.2) continue;
      if (a.t == "trunk") halo(w.point(a.n, a.rad * 9), a.rad * 4, "#ff471961");
      if(a.deposit||a.t==="heal"||a.t==="loot"||a.t==="part"){
        const delta=sub(a.pos,eye),d=delta.length()
        if(delta.dot(aim)>0&&d<18&&ray(eye,unit(delta),d,true).dist>=d-.08){
          halo(a.pos,a.deposit?1.36:.54,a.deposit?"#266cff45":a.t==="part"?"#"+a.i.toString(16)+"66":"#247aff77")
          if(!opt["Reduced motion"])sparkle(ctx,a.pos,a.n,a.deposit?1:.27,elapsed,project)
        }
      }
      if (a.t == "heart" || a.t == "tendril") halo(a.pos, 2, "#ff174559");
      if (a.t === "crown" && a.e.enabled) halo(a.pos, 0.94, "#ffad3090");
      if (a.t == "enemy" && a.wind > 0) halo(a.pos, 1, "#ff300063");
    }
    for(const a of tricks.active)if(a.at.distance(eye)>1.3&&clearLine(eye,a.at))halo(a.at,a.id===13?.37:.7,tint(a.id)+"55");
    drawTethers();
    if (hold > 0) {
      ctx.save();
      ctx.lineCap = "round";
      for (const [progress, color, width] of [
        [1, "#130a24cb", 6],
        [hold / (battle === 3 ? 1 : 2.2), "#64fff2", 3.5],
      ] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.arc(x, y, 21, -Math.PI / 2, Math.PI * (2 * progress - 0.5));
        ctx.stroke();
      }
      ctx.restore();
    }
    drawBearing(ctx, x, y);
    for (let a of w.list("enemy")) {
      let d = sub(a.pos, eye);
      if (d.dot(aim) < 0) {
        if (d.length() < 10 && (a.wind > 0 || a.stage || a.volley)) {
          const bearing = Math.atan2(d.dot(right), d.dot(forward));
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(bearing);
          ctx.translate(0, -H * 0.22);
          ctx.beginPath();
          ctx.moveTo(0, -11);
          ctx.lineTo(9, 5);
          ctx.lineTo(0, 1);
          ctx.lineTo(-9, 5);
          ctx.closePath();
          ctx.fillStyle = "#ff6452";
          ctx.strokeStyle = "#260919";
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fill();
          ctx.restore();
        }
        continue;
      }
      if (
        d.length() > 28 ||
        ray(eye, unit(d), d.length(), true).dist < d.length()
      )
        continue;
      if ((a.wind > 0 || a.stage) && !a.interrupted && (a.i === 2 || a.i === 3))
        dangerZone(a);
      let q = project(add(a.pos, a.n, a.rad + 0.35));
      if (a.wind > 0 || a.stun > 0) {
        q.y = Math.max(q.y, H * 0.27);
        // Radio and touch controls are DOM overlays above the canvas.
        // Reserve their columns for critical cues, even in rotated layouts.
        const withRadio = !!hud.querySelector(".radio");
        const left = withRadio && q.y > H*.31 ? W*(touch ? .27 : .33)+63 : 97;
        const right = hud.classList.contains("engaged") && q.y < H*.53 ? W-169 : W-97;
        const cue = clamp(q.x, Math.min(left,W*.49), Math.max(right,W*.51));
        if (Math.abs(q.x-cue)>24 && q.x>0 && q.x<W) {
          ctx.strokeStyle = "#c9ffff80";
          ctx.beginPath();
          ctx.moveTo(q.x,q.y+13);
          ctx.lineTo(cue,q.y+3);
          ctx.stroke();
        }
        q.x = cue;
      }
      ctx.fillStyle = "#250b26";
      ctx.fillRect(q.x - 21, q.y, 42, 4);
      ctx.fillStyle = "#ff5569";
      ctx.fillRect(q.x - 21, q.y, (42 * a.hp) / a.max, 4);
      if (a.wind > 0) {
        const ready = canCounter(a.wind) && dash <= 0 && d.length() < 5;
        const color = ready ? "#67ffef" : "#ffb341";
        ctx.fillStyle = color;
        ctx.fillRect(q.x - 21, q.y + 6, 42 * (1 - a.wind / windTime(a)), 3);
        if(a.strain<8||ready)label(ready ? keyText("Q  COUNTER") : a.strain===5?"SPLIT SPIT":a.strain===6?"STING · MOVE":a.strain===7?"LEAP + WAVE":a.strain===3?"ROOTCALLER":a.strain===2?"JUMP · RING":a.strain===1?"HEAL + FAN":warning(a), q.x, q.y - 7, color);
      } else if (
        a.stun > 0 ||
        (a.exposed && a.i !== 4) ||
        (a.interrupted && a.stage)
      )
        label(
          a.stun
            ? "STUNNED"
            : a.stage
              ? "INTERRUPTED"
              : opening(a).toUpperCase(),
          q.x,
          Math.max(q.y - 7, H * 0.25),
          "#ffe070",
        );
      else if (a.volley) label("SPIT ×" + a.volley, q.x, q.y - 7, "#c6ff62");
    }
    let a = w.list("heart")[0] ?? w.list("beacon")[0];
    if(realm(w.id)&&!w.cleared){
      const pack=w.list("enemy");
      if(pack.length===1&&pack[0].pos.distance(eye)>13)marker(pack[0],foeName(pack[0]),"#ffdf75");
    }
    if (battle >= 0 && battle < 3) {
      const left = w.items.filter(
        (o) => o.hp > 0 && o.t === "enemy" && o.script,
      );
      if (left.length === 1 && left[0].pos.distance(eye) > 7)
        marker(left[0], "Last " + foeName(left[0]), "#ffb578");
    }
    if (a && (battle < 0 || ready() || battle === 3))
      marker(a, a.t == "heart" ? " Core" : "Beacon", "#ffa3c0");
    const danger = w.items.some(o=>o.t==="enemy" && o.hp>0 && o.pos.distance(eye)<6);
    if (danger && !w.id && !guidePath && !flight && currentLesson() !== "fight") {
      const pad = w.list("pad")[0];
      if (pad) marker(pad,"Launch","#ffd081");
    }
    if (battle < 0 && !danger && currentLesson() !== "fight") {
      marker(w.list("pad")[0], "Launch", "#ffd081");
      const find=w.list("part")[0];
      if(find&&opt.Hints&&sub(find.pos,eye).dot(aim)>2&&clearLine(eye,find.pos))
        marker(find,parts[w.id%6][0]+" ◆","#ffdb8a");
      if (!a && w.list("terminal")[0])
        marker(w.list("terminal")[0], "Station", "#62fff9");
    }
    let { obj, dist, slot, shard } = beamRay(45);
    if (obj && isFinite(obj.hp) && (!reload || obj.t !== "ore" || mine)) {
      let enemy = obj.t === "enemy",
        ore = obj.t === "ore",
        t =
          enemy &&
          obj.broken &&
          elapsed - obj.lastDamage < 0.86 &&
          slot < 0 &&
          opt.Hints
            ? foeName(obj) + "  ·  Aim for exposed core"
            : slot >= 0
              ? foeName(obj) +
                (exposed(obj.broken, slot)
                  ? "  ·  WEAK SPOT  ×2.25"
                  : "  ·  Plate " +
                    Math.ceil(plateStrength(obj.i, obj.max) - obj.wear[slot]))
              : ore
                ? ["Mycelite", "Rich Mycelite", "Rare Mycelite"][obj.i]
                : obj.t === "crown"
                  ? "Crown   ·   Break to interrupt"
                  : enemy
                    ? foeName(obj) +
                      (opt.Hints && !(obj.i === 4 && obj.exposed)
                        ? "   ·   " +
                          (opening(obj, frontal(obj)) ||
                            (obj.i === 4 && obj.buds.some((b) => b.hp > 0)
                              ? "Break gold crown"
                              : obj.strain===5?"Hit the cap":obj.strain===6?"Avoid the pool":obj.strain===7?"Interrupt the leap":obj.strain===3 ? "Leave orange roots" : obj.strain===4 ? (obj.broken?"Ward broken":"Break plate to cut ward") : keeperFor(obj)?"Warded": obj.strain === 2 ? "Jump the ring"
                              : obj.strain === 1 ? "Hit cap to stop heal"
                              : tips[obj.i]))
                        : "")
                    : obj.t,
        accent = exposed(obj.broken, slot)
          ? "#36ffe1"
          : slot >= 0
            ? "#ffbc74"
            : ore
              ? "#51faff"
              : "#ff6487";
      let value = (obj.bloomTime>0?("✦".repeat(obj.bloomCount)+"  "):"") + Math.ceil(obj.hp) + " / " + obj.max;
      if(shard>=0&&obj.deposit){
        const remaining=Math.ceil(obj.deposit.health[shard])
        value=(shard?"Shard ":"Core ")+remaining+"/"+obj.deposit.maximum[shard]+
          "   ·   Cluster "+Math.ceil(obj.hp)+"/"+obj.max
      }
      ctx.save();
      ctx.font = "500 13px Space Grotesk";
      ctx.textAlign = "left";
      const caption =
        (ore
          ? dist <= 9
            ? touch
              ? "Mine "
              : keyText("RMB   Mine ")
            : "Move closer  •  "
          : "") + (ore && shard>=0 ? "" : t);
      if (
        ore &&
        mine &&
        dist <= 9 &&
        obj.hp < obj.max &&
        !obj.attempted &&
        !reload
      ) {
        const ready = inSeam(obj.hp, obj.max);
        const arc = (lo: number, hi: number, color: string, stroke: number) => {
          ctx.beginPath();
          ctx.arc(
            x,
            y,
            28,
            Math.PI * (0.82 + lo * 1.36),
            Math.PI * (0.82 + hi * 1.36),
          );
          ctx.strokeStyle = color;
          ctx.lineWidth = stroke;
          ctx.stroke();
        };
        arc(0, 1, "#080e20", 10);
        arc(0, 1, "#446176", 5);
        arc(1 - highEdge, 1 - lowEdge, ready ? "#ffe886" : "#ffaa23", 7);
        const f = 1 - obj.hp / obj.max;
        arc(f - 0.012, f + 0.012, "white", 13);
        if (opt.Hints)
          label(
            ready
              ? cutTargets(obj).length
                ? keyText("LMB NOW · ARMOUR BURST")
                : keyText("LMB NOW")
              : keyText("LMB in gold"),
            x,
            y + 48,
            ready ? "#fff6ab" : "#fff",
          );
        ctx.font = "500 13px Space Grotesk";
        ctx.textAlign = "left";
      }
      const width = ctx.measureText(caption + "     " + value).width + 26;
      const labelScale = Math.min(touch && W < 660 ? .84 : 1, W*(ore ? .48 : .4)/width);
      ctx.translate(
        x - (width * labelScale) / 2,
        y + Math.max(58, H * (enemy ? 0.17 : 0.103)),
      );
      ctx.scale(labelScale, labelScale);
      ctx.fillStyle = "#070713db";
      ctx.beginPath();
      ctx.roundRect(0, 0, width, 33, 6);
      ctx.fill();
      ctx.fillStyle = "#41364a";
      ctx.fillRect(5, 30, width - 10, 4);
      ctx.fillStyle = "#ffe6af";
      ctx.fillRect(5, 30, ((width - 10) * trail(obj)) / obj.max, 4);
      ctx.fillStyle = accent;
      ctx.fillRect(5, 30, ((width - 10) * obj.hp) / obj.max, 4);
      ctx.fillStyle = "white";
      ctx.fillText(caption, 11, 21);
      ctx.textAlign = "right";
      ctx.fillStyle = accent;
      ctx.fillText(value, width - 11, 21);
      ctx.restore();
    }
    if (reload) {
      const f = 1 - reload / reloadLength;
      ctx.fillStyle = "#08091ddd";
      ctx.fillRect(x - 65, y + 31, 130, 10);
      if (!snapTried) {
        ctx.fillStyle = "#4fffe0";
        ctx.fillRect(
          x - 65 + 130 * reloadWindow[0],
          y + 33,
          130 * (reloadWindow[1] - reloadWindow[0]),
          6,
        );
        label(
          keyText(canSnap(f) ? "R NOW" : "R in cyan"),
          x,
          y + 57,
          "#74ffef",
        );
      }
      ctx.fillStyle = "white";
      ctx.fillRect(x - 67 + 130 * f, y + 28, 4, 16);
    }
    if (bonusTime > 0 && !bonus.startsWith("PLATE") && bonus !== "CROWN BROKEN")
      label(bonus, x, H * 0.26, "#67ffef");
    if (finish > 0 || hit > 0) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle =
        finish > 0 ? "#fff3de" : weakHit > 0 ? "#ffcf47" : "#5affe6";
      const gap = opt["Reduced motion"]
        ? 14
        : finish > 0
          ? 13 + (1 - finish / 0.24) * 11
          : 6 + hit * 55;
      for (let j = 0; j < 4; j++) {
        ctx.fillRect(gap, -1, finish > 0 ? 10 : 5, finish > 0 ? 3 : 2);
        if (finish > 0 || weakHit > 0) ctx.fillRect(gap+2, -4, 2, 8);
        ctx.rotate(Math.PI / 2);
      }
      ctx.restore();
    }
    ctx.fillStyle = "white";
    for (let i of [-1, 1]) {
      ctx.fillRect(x + i * 10 - 3, y - 1, 6, 2);
      ctx.fillRect(x - 1, y + i * 10 - 3, 2, 6);
    }
    ctx.fillRect(x - 1, y - 1, 2, 2);
    if (burst > 0 && opt.Flashes && !opt["Reduced motion"]) {
      const tip = muzzlePixel();
      let u = tip.x,
        b = tip.y;
      ctx.save();
      ctx.translate(u, b);
      const flare = Math.min(1,H/760) * (.4 + .6*clamp(burst/.07)) * ([1, 1.34, 0.85, .71, .84][gun]??.73);
      ctx.scale(flare, flare);
      let g = ctx.createRadialGradient(0, 0, 1, 0, 0, 87);
      g.addColorStop(0, "#fffde1");
      g.addColorStop(0.32, gun>=5?tint(gun):gun===3?"#ff5189":gun===4?"#bb71ff":gun === 2 ? "#36faff" : "#ffa62b");
      g.addColorStop(1, "transparent");
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = g;
      ctx.fillRect(-87, -87, 174, 174);
      ctx.beginPath();
      // One silhouette per shot. Refreshing random spokes at monitor rate strobes.
      let sequence = shots + 17;
      const noise = () => ((sequence = Math.imul(1664525,sequence)+1013904223 >>> 0) / 4294967296);
      for (let j = 0; j < 24; j++) {
        let a = (j * tau) / 24,
          r = j % 2 ? 12 : 22 + 37 * noise();
        ctx.lineTo(r * Math.cos(a), r * Math.sin(a));
      }
      ctx.fill();
      for (let j = 0; j < 19; j++) {
        let a = noise() * tau,
          r = 25 + noise() * 70;
        ctx.strokeStyle = gun === 2 ? "#68faff" : j % 3 ? "#ff822b" : "#ffe5b5";
        ctx.lineWidth = 1 + noise() * 2;
        ctx.beginPath();
        ctx.moveTo(r * Math.cos(a), r * Math.sin(a));
        ctx.lineTo(r * 1.14 * Math.cos(a), r * 1.14 * Math.sin(a));
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  let objective =
    battle == 3
      ? escape < 2
        ? "Raising rescue cradle"
        : escape >= duration() + 2
          ? "Board at beacon"
          : transfer(crewCount()) +
            " · " +
            Math.ceil(duration() + 2 - escape) +
            "s"
      : battle >= 0
        ? ready()
          ? keyText("Hold E at heart")
          : "Wave " +
            Math.min(
              waves[tier].length,
              wave + Number(!w.list("enemy").some((a) => a.script)),
            ) +
            " / " +
            waves[tier].length +
            " • " +
            w.list("enemy").filter((o) => o.script).length +
            " alive"
        : tier == 3
          ? "Reach Last Light"
          : (tier ? "Fungal hearts" : "Recover cores") + "   " + tier + " / 3";
  let alarm = Math.floor(w.alarm),
    bar = (v: number, max: number, c: string) =>
      '<div class="bar"><div style="width:' +
      (v / max) * 100 +
      "%;background:" +
      c +
      '"></div></div>';
  // Composite navigation after floating damage. Nearby attacks still get
  // centre stage, with the bearing parked under the resource counter.
  if (!flight) drawRoute(hud.classList.contains("engaged"));
  const incoming = w.items.reduce((sum,o)=>sum+
    (o.hp>0 && o.t==="loot" && (o.inReach || o.magnet) ? o.i : 0),0);
  const gem =
    '<svg viewBox="0 0 32 32"><path d="M16 1L28 10V23L16 31L4 23V10Z" fill="#0cc4ea" stroke="white"/><path d="M16 2L11 14L16 29L22 14Z" fill="#7fffff"/><path d="M4 10L11 14L4 22M28 10L22 14L28 22" fill="#1493b8"/></svg>';
  const spore =
    '<svg viewBox="0 0 40 40">' +
    Array.from(
      { length: 7 },
      (_, i) =>
        '<g transform="rotate(' +
        i * 51.43 +
        ' 20 20)"><path d="M20 20Q14 14 20 6" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="20" cy="5" r="4.5" fill="currentColor"/></g>',
    ).join("") +
    '<circle cx="20" cy="20" r="7" fill="currentColor"/></svg>';
  const slot = (i: number) =>
    '<div class="slot ' +
    (gun == i ? "selected" : "") +
    '">' +
    keyLabel(i) +
    '<svg viewBox="0 0 80 40"><path fill-rule="evenodd" fill="'+(i>=5&&owned(i)?tint(i):"currentColor")+'" d="' +
    [
      "M3 20L14 16H20L22 11H34V8H45V11H56V15H76V19H55L50 23H43L46 33H38L34 23H28L22 35H15L18 23L3 29Z",
      "M2 18H22L27 10H64L76 9V15H41V17H72V23H42L33 26H27L24 35H16L19 25L3 31Z",
      "M6 14H16L21 8H44L54 12H68L77 6L74 17H55L44 19L55 21H75L78 30L68 26H53L44 29H32L29 23L22 36H13L16 23H6Z",
      "M5 18L28 10L43 15L63 4L57 16L76 20L57 24L63 36L43 25L28 30Z",
      "M4 16H28L41 7H57L74 17H57L50 13L42 20L50 27L57 23H74L57 33H41L27 24H4Z",
      ...oddities.map(x=>x.icon)
    ][i] +
    '"/></svg>'  +
    (i && !rank[11 + i] ? "<small>LOCKED</small>" : "") +
    "</div>";
  const boss = flight ? undefined : w.list("enemy").find((o) => o.i === 4);
  const bossBar = boss
    ? '<div class="boss"><strong>'+foeName(boss).toUpperCase()+'</strong> <span>' +
      (boss.strain>=8 && boss.wind>0?tell[boss.pattern]:crownGuard(boss)?"GUARDED":boss.exposed
        ? "CORE OPEN"
        : boss.hp < boss.max / 2
          ? "ENRAGED"
          : "CROWN") +
      " &nbsp; " +
      (boss.strain>=8&&boss.wind>0?"":boss.buds.filter((b) => b.hp > 0).length+"/2") +
      "</span>" +
      bar(
        boss.hp,
        boss.max,
        boss.exposed ? "#ffde52" : "linear-gradient(90deg,#e21a5d,#ff8024)",
      ) +
      "</div>"
    : "";
  const lesson = currentLesson();
  let html =
    caption() +
    bossBar +
    (lesson ? lessonCard(lesson, bounty, money, lesson === "fight" && w.items.some(o => o.opening && o.broken && o.hp>0)) :
    '<aside class="obj"><strong>◎ &nbsp; OBJECTIVES</strong><div>' +
    (tier == 3 ? "✓" : "□") +
    " &nbsp; Fungal hearts &nbsp; (" +
    tier +
    "/3)</div><div>" +
    ((realm(w.id)&&w.cleared) || battle === 3 && crewCount() === 47 ? "✓" : "□") +
    " &nbsp; " +
    (realm(w.id)?(w.cleared?realm(w.id)!.perk:boss?"Defeat "+foeName(boss):w.guardianDelay?"Guardian incoming":realm(w.id)!.native+" pack · "+w.list("enemy").length):battle === 3
      ? (lift === "bypass" ? "Bypass" : "Cut") +
        " · Crew aboard &nbsp; " +
        crewCount() +
        "/47"
      : tier === 3
        ? "Reach Last Light · Inspect winch"
        : tier === 2
          ? "47 alive · Find the cradle"
          : tier === 1
            ? "Mara alive · Check life signs"
            : "Trace the knocking") +
    "</div>" +
    (jobFor(w.id)
      ? '<div class="relay">◇ ' + relayLabel(w.id) + "</div>"
      : "") +
    "</aside>") +
    '<div class="threat" data-tier="'+tier+'">' +
    spore +
    "<div>FUNGAL HOSTILITY" +
    bar(
      Math.max(2, (tier * 100 + alarm) / 4),
      100,
      "linear-gradient(90deg,#ff4e70,#fb27af)",
    ) +
    "<small>" +
    (boss ? objective : tiers[tier]) +
    (boss ? "" : " &nbsp; / &nbsp; Local alarm " + alarm + "%") +
    "</small></div></div>" +
    '<aside class="tr"><div>' +
    gem +
    " Mycelite <b>" +
    money +
    (incoming ? '<span class="incoming" aria-label="Incoming Mycelite"> +' + incoming + '</span>' : "") +
    "</b></div><div><span>◈</span> " +
    names[w.id] +
    " <b>" +
    clock(elapsed) +
    "</b></div>" +
    (opt["FPS overlay"]
      ? '<div class="fps">FPS <b>' + frameRate.sample(sampleTime) + "</b></div>"
      : "") +
    "</aside>" +
    '<aside class="bl"><div>✚ &nbsp; ' +
    Math.ceil(hp) +
    " <small>/ " +
    maxHP() +
    "</small></div>" +
    bar(hp, maxHP(), "linear-gradient(90deg,#aeff54,#0bffbd)") +
    "<div><span>SH</span> &nbsp; " +
    Math.ceil(shield) +
    " &nbsp; " +
    bar(shield, maxShield(), "#12d9fe") +
    (touch
      ? "</div><small>Dash &nbsp; "
      : keyText("</div><small>Q &nbsp; Smash &nbsp; ")) +
    (dash > 0
      ? worlds[4].done && alt > 0.05 && !airDash && dashing <= 0
        ? "Air ready"
        : dash.toFixed(1)
      : "Ready") +
    "</small><small class=trick>" +
    (touch ? "" : keyText("C &nbsp; ")) +
    (dive
      ? "Diving"
      : rebound
        ? "Rebound"
        : alt
          ? "Slam " + (slamWait ? slamWait.toFixed(1) : "ready")
          : slide
            ? "Sliding"
            : slideWait
              ? "Slide " + slideWait.toFixed(1)
              : "Slide ready") +
    "</small></aside>" +
    '<div class="slots">' +
    Array.from({length:5},(_,j)=>{
      const i=Math.floor(gun/5)*5+j;
      const other=i>=10?i-5:i+5;
      return slot(i>=5&&!owned(i)&&owned(other)?other:i);
    }).join("") +
    '</div><aside class="br"><div>' +
    guns[gun] + (evolved.has(gun)?" ★":"") + (kit.slots[gun]>=0?' <span style="color:#'+parts[kit.slots[gun]][2].toString(16)+'">◆</span>':"") +
    " &nbsp; <span>" +
    (drive.active
      ? "∞ AMMO"
      : reload
        ? "Reloading"
        : ammo[gun] + " / " + cap()) +
    '</span></div><small class="pods">' + (touch&&!gamepad.active()?"":keyText("G")+" · ") + "Rift " + pods + "/2" + (pods<2?" · "+Math.ceil(charge)+"s":"") + "</small></aside>" +
    '<div class="hint">'  +
    keyText(prompt()) +
    "</div>" +
    (collected ? '<div class="payout">+' + collected + " M</div>" : "") +
    (!flight && (drive.active || drive.chain)
      ? '<div class="combo ' +
        (drive.active ? "boost" : "") +
        '">' +
        (drive.active
          ? "OVERDRIVE &nbsp; " + drive.active.toFixed(1) + " s"
          : "CHAIN &nbsp; " +
            drive.chain +
            "/3 &nbsp; · &nbsp; BREAK OR KILL") +
        '<div style="width:' +
        Math.ceil(100 * (drive.active / 6 || drive.window / 7)) +
        '%"></div></div>'
      : "") +
    (!boss && (messageTime > 0 || battle >= 0 || tier == 3)
      ? '<div class="notice">' +
        (messageTime > 0 ? message : objective) +
        "</div>"
      : "");
  if (html !== lastHud || !hud.firstChild) {
    lastHud = html;
    hud.innerHTML = html;
  }
}
// The five impulses in pip/intro.mp3 also drive the visible distress signal.
import {knocks,caption as filmCaption,filmFrame} from "./intercom";
import "@fontsource/barlow-condensed/latin-500.css";
let lockedLens:{at:number[],rot:number[],fov:number}|undefined
let reviewAngle=0
let reviewHits=false
let portrait:{at:Vec,target:Vec,up:Vec}|undefined;
let filmTime = 0,
  filmStart = 0,
  cradle: pc.Entity | undefined,
  dropStarted = false;
function beginTransmission(chapter:number){
  transmission=new Transmission(chapter,root,opt["Reduced motion"]||matchMedia("(prefers-reduced-motion: reduce)").matches)
  filmTime=0;filmStart=performance.now()
  clear();state="opening";hud.innerHTML=""
  document.body.classList.remove("touch-play")
  menu.className="opening";menu.setAttribute("aria-label","Last Light intercom")
  menu.innerHTML='<button type="button">'+(gamepad.active()?"A  /  Skip":touch?"Skip":"Space  /  Skip")+"</button>"
  menu.querySelector("button")!.onclick=()=>endOpening()
  app.renderNextFrame=true
}
function beginOpening() {
  state = "opening";
  filmTime = 0;
  filmStart = performance.now();
  dropStarted = false;
  clear();
  cradle = make("ship", 0, root);
  cradle.enabled = false;
  menu.className = "opening";
  menu.setAttribute("aria-label", "Last Light distress signal");
  menu.innerHTML =
    '<button type="button">' +
    (gamepad.active()?"A  /  Skip":touch ? "Skip" : "Space  /  Skip") +
    "</button>";
  menu.querySelector("button")!.onclick = () => endOpening();
  radioTick(0, true);
  app.renderNextFrame = true;
}
function endOpening(interrupted = false) {
  if (state !== "opening") return;
  if(cradle)worlds[6].list("beacon")[0].e.render!.meshInstances[0].setParameter("signal",0)
  cradle?.destroy();
  cradle = undefined;shotTime=undefined;reviewAngle=0;
  if(transmission){
    transmission.destroy();transmission=undefined;shotTime=undefined;hud.innerHTML=""
    menu.removeAttribute("aria-label")
  }else finishIntro();
  ctx.clearRect(0, 0, fx.width, fx.height);
  acc = 0;
  enterPlay();
  if (interrupted) pause();
  else playCue("land", 0.5);
}
function filmOpening() {
  if(transmission){
    filmTime=shotTime??(performance.now()-filmStart)/1000
    transmission.draw(filmTime,cam,ctx,opt.Subtitles)
    const captionHTML=caption()
    if(hud.innerHTML!==captionHTML)hud.innerHTML=captionHTML
    if(filmTime>=6.6)endOpening()
    return
  }
  const reduced =
    opt["Reduced motion"] ||
    matchMedia("(prefers-reduced-motion: reduce)").matches;
  const t = (filmTime = import.meta.env.DEV && shotTime !== undefined ? shotTime : introTime((performance.now() - filmStart) / 1000));
  const W = fx.width,
    H = fx.height;

  const ease = (x: number) => x * x * (3 - 2 * x);
  const count = knocks.filter((k) => k <= t).length;
  const pulse = count ? clamp(1 - (t - knocks[count - 1]) / 0.38) : 0;
  worlds[6].list("beacon")[0].e.render!.meshInstances[0].setParameter("signal",t<4&&!reduced&&opt.Flashes?pulse:0)
  cradle!.enabled = t >= 4 && t < 7.45;
  if (t < 4) {
    const beacon = worlds[6].list("beacon")[0];
    const focus = add(beacon.e.getPosition(), beacon.n, .853);
    const progress = reduced ? 0.68 : ease(t / 4);
    const tangent = cross(X, beacon.n);
    cam.setPosition(
      add(
        add(add(focus, tangent, 13.55 - 6.26 * progress), X, -5 + 7.25 * progress),
        beacon.n,
        4.75 - 2.97 * progress,
      ),
    );
    cam.lookAt(focus, beacon.n);
    cam.camera!.fov = 48;
  } else if (t < 7.45) {
    const u = reduced ? 0.45 : ease((t - 4) / 3.45);
    const pos = add(add(eye, up, 18.51 - 9.34 * u), Z, 5.6 - 4.43 * u);
    const drive=cradle!.children[0] as pc.Entity
    drive.render!.meshInstances[0].setParameter("thrust",reduced?.85:.73+.27*Math.sin(u*Math.PI))
    cradle!.setLocalScale(1,.882,1);
    cradle!.setPosition(pos);
    cradle!.setEulerAngles(0, 18 * u - 4, 0);
    const focus = add(pos, up, 1.6);
    cam.setPosition(
      add(add(add(focus, X, 7.58 - 17 * u), Z, 23.4 + 3 * u), up, 10.921 + 2 * u),
    );
    cam.lookAt(add(focus, up, -2.68), up);
    cam.camera!.fov = 31;
  } else {
    if (!dropStarted) {
      dropStarted = true;
      playCue("plunge", 0.42);
    }
    const u = reduced ? 1 : ease(clamp((t - 7.45) / 2.65));
    cam.setPosition(add(add(eye,up,14.81*(1-u)),right,.12*Math.sin(u*Math.PI)));
    cam.lookAt(add(add(eye, aim, 5),right,.25*Math.sin(u*Math.PI)), up);
    cam.camera!.fov = 55 + (opt.FOV - 55) * u - 4.3*Math.sin(u*Math.PI);
  }
  if(import.meta.env.DEV&&shotTime!==undefined&&reviewAngle){
    const beacon=worlds[6].list("beacon")[0]
    const axis=t<4?beacon.n:up
    const target=t<4?add(beacon.e.getPosition(),axis,1.16):t<7.45?add(cradle!.getPosition(),up,1.03):add(eye,aim,5)
    const orbit=new pc.Quat().setFromAxisAngle(axis,reviewAngle*180/Math.PI)
    cam.setPosition(add(target,orbit.transformVector(sub(cam.getPosition(),target))))
    cam.lookAt(target,axis)
  }
  ctx.save();
  const fade = clamp(
    Math.min(t / 0.65, Math.abs(t - 4) / 0.24, Math.abs(t - 7.45) / 0.24),
  );
  ctx.fillStyle = "rgba(1,3,12," + (1 - fade) + ")";
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = clamp((10.1 - t) / 0.55);
  filmFrame(ctx,t,opt.Subtitles?filmCaption(t):"",reduced);
  ctx.restore();
  if (t >= 10.1) endOpening();
}

let optics: Optics;
let acc = 0;
// Keep transient impact lights separate so a burst cannot evict a nearby
// source or its contact shadow. Fade between candidates only during play.
const localColors: Record<string, number[]> = {
  rock:[0,0,0], beacon:[2.1,.47,.012], trunk:[2.22,.29,.065], ore:[.01,.93,1.61],
  terminal:[.01,.93,1.61], loot:[.01,.16,.72], heal:[.01,.16,.72],
  heart:[5,.1,.53], enemy:[1.3,.07,.12], tendril:[1.3,.07,.12], pad:[1.3,.07,.12],
}
let lighting:ReturnType<typeof createLightPool>|undefined
let litWorld:World|undefined
const previousView=v()
function localLights(center:Vec,dt:number,w:World){
  const size=[4,7,10,10][opt.Quality]
  const sources=[]
  for(const a of w.items){
    const color=w.id>=9&&(a.t==="trunk"||a.t==="enemy"||a.t==="spike")?[[.06,.51,1.23],[1.36,.46,.043],[.41,.76,.08]][w.id-9]:localColors[a.t]
    if(!color||a.hp<=0||a.pos.distance(center)>=24)continue
    const p=a.t==="trunk"?w.point(a.n,a.rad*7):a.pos
    sources.push({id:a,x:p.x,y:p.y,z:p.z,range:24,color,intensity:1})
  }
  if(!lighting||litWorld!==w||lighting.size!==size||previousView.distance(center)>6||captureMode){
    lighting=createLightPool({size,hysteresis:1.32,fadeSeconds:.16})
    litWorld=w
    lighting.update(0,sources,center)
    dt=.16
  }
  previousView.copy(center)
  return lighting.update(Math.min(.16,dt),sources,center).map(slot=>{
    const a=slot.sourceId
    const radius=!a||a.t==="loot"||a.t==="heal"?0:a.rad*(a.t==="trunk"?2.7:.84)
    return {p:v(slot.x,slot.y,slot.z),r:radius*slot.intensity,c:(slot.color||localColors.rock).map(x=>x*slot.intensity)}
  })
}
function render(dt: number) {
  if(graphicsLost)return
  gamepad.read()
  optics.sunlight.enabled = paused && opt["Sun shafts"] && state !== "descent";
  optics.bloom=opt.Bloom;
  optics.time = opt["Reduced motion"] ? 0 : elapsed;
  let active = state == "play",
    intro = state === "opening",
    cinema = state == "ending";
  if (intro && !document.hidden) adjustResolution(dt);
  if (active && !document.hidden) {
    adjustResolution(dt);
    const frame = Math.min(.15,dt);
    const advance = opt["Reduced motion"] || flight ? frame : accent.step(frame);
    const held = frame - advance;
    if (held > 0) {
      tickImpacts(held);
      tickDust(held);
      burst -= held;
      for (const a of particles) if(!a.s) a.t = Math.max(0,a.t-held);
    }
    acc += advance;
    while (acc >= 1 / 60 && state == "play") {
      tick(1 / 60);
      acc -= 1 / 60;
    }
  }
  if(transmission){active=false;intro=true}
  radioTick(
    dt,
    !document.hidden && (intro || active || cinema || state === "results"),
  );
  scoreMusic(
    active ? tier : 0,
    document.hidden
      ? -1
      : intro
        ? 0
        : cinema
          ? 3
          : active
            ? direction.score(battle, !!flight)
            : paused
              ? -1
              : 0,
    speaking() ? 0.42 : 1,
  );
  // The orbital menu is composited separately and requires no world draw.
  if (!paused || state === "descent") {
    app.renderNextFrame = false;
    return;
  }
  if (!captureMode) {
    if (intro || active || cinema) app.renderNextFrame = true;
    if (document.hidden) {
      app.renderNextFrame = false;
      return;
    }
    if (!app.renderNextFrame) return;
  }
  ctx.clearRect(0, 0, fx.width, fx.height);
  models.forEach((m, i) => (m.enabled = active && !flight && gun == i));
  hands.camera!.enabled = active && !flight;
  // Interpolate only the local presentation between simulation samples. Look
  // input still drives the world camera immediately, including during a hold.
  const blend = captureMode ? 1 : clamp(acc*60);
  const pose = movement.sample(blend);
  cam.camera!.fov =
    opt.FOV +
    (opt["Reduced motion"] ? 0 : pose.zoom) +
    (!opt["Reduced motion"] && dashing > 0
      ? 6 * Math.sin((Math.PI * dashing) / 0.19)
      : 0);
  beat(
    opt["Reduced motion"]
      ? 0.1
      : Math.sin(elapsed * (1.5 + tier * 0.7)) * 0.56 + tier * 0.18,
  );
  if(import.meta.env.DEV&&rootView){
    const junction=unit(v(-1.16,w.r,-2.38))
    const center=w.point(junction,.3)
    const angle=rootView==="roots"||rootView==="roots-plain"?v(-.65,.68,2.32):rootView==="roots-side"?v(2.28,.51,.36):v(0,3.5,.58)
    cam.setPosition(add(center,angle))
    cam.lookAt(center,junction)
    cam.camera!.fov=58
    hud.innerHTML=""
    models.forEach(m=>m.enabled=false)
  }else if(import.meta.env.DEV&&specimen){
    const fp=specimenView==="player"
    const front=specimenView==="side"
    const top=specimenView==="top"
    const pos=specimen.getPosition()
    cam.setPosition(add(pos,top?v(.6,10.55,2.3):fp?v(.62,1.63,.84):front?v(.24,2.16,8.43):v(1.04,.62,3.96)))
    cam.lookAt(add(pos,top?v(0,4.71,0):fp?v(.12,3.6,-.28):front?v(0,2.45,0):v(0,3.34,0)),up)
    cam.camera!.fov=top?48:fp?82:front?43:52
    hud.innerHTML=""
    models.forEach((m,i)=>m.enabled=fp&&i===gun)
    if(fp){models[gun].setLocalPosition(.294,-.259,-.439);models[gun].setLocalEulerAngles(0,10,0)}
  }else if (intro) {
    filmOpening();
  } else if (cinema) {
    ending += dt;
    let o = w.list("ship")[0];
    // Keep the camera inside the detailed planet while following the ascent.
    const t = clamp(ending / 5),
      ease = t * t * (3 - 2 * t);
    w.list("beacon")[0].e.enabled = false;
    o.place(0.12 + 26 * t * t);
    const focus = add(o.e.getPosition(), o.n, 2.23);
    const azimuth = opt["Reduced motion"] ? 0.56 : 0.18 + ease * 0.91;
    const distance =
      (opt["Reduced motion"] ? 12 : 9.7 + ease * 6.3) *
      Math.max(1, (1.15 * fx.height) / fx.width);
    const radial = add(
      mul(X, Math.sin(azimuth)),
      cross(X, o.n),
      Math.cos(azimuth),
    );
    cam.camera!.fov = 52;
    cam.setPosition(
      add(
        add(focus, radial, distance),
        o.n,
        opt["Reduced motion"] ? 1.8 : 3.8 - 6.5 * ease,
      ),
    );
    cam.lookAt(add(focus, o.n, -distance * 0.063), o.n);
    const W = fx.width,
      H = fx.height;
    ctx.save();
    const shade = ctx.createLinearGradient(0, H * 0.67, 0, H * 0.925);
    shade.addColorStop(0, "#03051200");
    shade.addColorStop(1, "#030512d9");
    ctx.fillStyle = shade;
    ctx.fillRect(0, H * 0.67, W, H * 0.26);
    ctx.fillStyle = "#030512";
    ctx.fillRect(0, 0, W, H * 0.075);
    ctx.fillRect(0, H * 0.925, W, H * 0.075);
    ctx.textAlign = "center";
    ctx.shadowColor = "#030512";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#83ffed";
    ctx.font = "700 " + Math.max(12, H * 0.023) + "px Space Grotesk";
    ctx.fillText(
      lift === null
        ? "L A S T   L I G H T"
        : lift === "cut"
          ? "LAST LIGHT   /   ROOT PULSE LOST"
          : "LAST LIGHT   /   ROOT PULSE STEADY",
      W * 0.5,
      H * 0.79,
      W * 0.86,
    );
    ctx.fillStyle = "white";
    ctx.font = "800 " + Math.max(22, H * 0.052) + "px Barlow Condensed";
    ctx.fillText("47 SURVIVORS ABOARD", W * 0.5, H * 0.855);
    // The receiver from the opening is still listening to the empty hull.
    if (lift) {
      const cell = Math.min(22, W * 0.023);
      const reply =
        lift === "bypass" ? knocks.filter((t) => ending >= t).length : 0;
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i < reply ? "#ffd07c" : "#425161";
        ctx.fillRect(
          W * 0.5 + (i - 2.65 + (i > 2 ? 0.65 : 0)) * cell,
          H * 0.89,
          cell * 0.65,
          Math.max(3, H * 0.008),
        );
      }
    }
    ctx.restore();
    if (ending > 1) label("Press any key to skip", W * 0.5, H * 0.97);
    if (ending > 5) results(true);
  } else if (flight) {
    cam.setPosition(eye);
    const f = clamp(flight);
    const tangent = unit(
      sub(arc(Math.min(1, f + 0.16)), arc(Math.min(f, 0.99))),
    );
    const lead = unit(add(tangent, up, -0.36 * clamp((0.81 - f) * 3)));
    const dir = unit(v().lerp(aim, lead, clamp(f * 6)));
    cam.lookAt(
      add(eye, unit(v().lerp(dir, v(0, -0.25, -1), clamp((f - 0.81) / 0.19)))),
      up,
    );
  } else {
    const motion = opt["Reduced motion"] ? 0 : 1;
    const step = opt.Bob ? motion : 0;
    const turn = motion * Math.tanh(pose.lag*2.4);
    const pitchLag = motion * Math.tanh(pose.pitch*3.2);
    const dip = Math.sin((Math.PI * landing) / 0.26) * motion * movement.land;
    const rush =
      dashing > 0 ? Math.sin((Math.PI * dashing) / 0.19) * motion : 0;
    const tilt = reload
      ? Math.sin(Math.PI * (reload / reloadLength)) ** 0.7 *
        (motion ? 0.99 : 0.2)
      : 0;
    cam.setPosition(eye);
    cam.lookAt(add(eye, aim), n);
    cam.rotateLocal(0, 0, motion * (low * 2.3 + (opt.Shake ? movement.roll.x : 0)));
    let m = models[gun];
    const progress = reload ? 1 - reload / reloadLength : 0;
    equipmentPose[0] = motion * Math.sin(Math.PI * progress) ** 2;
    m.render!.meshInstances[0].setParameter("pose", equipmentPose);
    m.setLocalPosition(
      0.294 + pose.lateral * step - turn*.014 - 0.075 * tilt,
      -0.259 + pose.rise * step - pitchLag*.012 - 0.062 * tilt - 0.029 * dip - 0.085 * rush,
      -0.439 + kick * 0.37 * motion - 0.085 * tilt,
    );
    m.setLocalEulerAngles(
      (opt.Shake && !opt["Reduced motion"] ? kick * 36 : 0) -
        (dip * 3 + rush * 11 + tilt * 8 + pitchLag*3),
      10 + tilt * 11 + turn*3.1,
      -motion * (low * 24 + (dive ? 18 : 0)) -
        tilt * 32 -
        rush * 15 -
        pose.lean * step,
    );
  }
  slamRing.update(
    app.graphicsDevice,
    w,
    shockCenter,
    4.5,
    shock,
    opt["Reduced motion"],
  );
  cutRing.update(
    app.graphicsDevice,
    w,
    pulseCenter,
    burstRadius,
    pulseLife,
    opt["Reduced motion"],
  );
  if(import.meta.env.DEV && portrait&&active){
    models.forEach(m=>m.enabled=false);
    cam.setPosition(portrait.at);
    cam.lookAt(portrait.target,portrait.up);
    cam.camera!.fov=43;
    if(specimen){ctx.fillStyle="#fff";ctx.fillRect(8,8,24,24)}
  }
  const center = cam.getPosition();
  for (const world of worlds) world.show(center,opt.Quality,cam);
  illuminate(
    [...rifts.slice(-2).map(f=>({p:f.center,r:0,c:[.3,.14,.94].map(x=>x*clamp((f.age-f.travel)*5)*clamp(1-(f.age-f.travel-f.span)*2.5))})), ...localLights(center, dt,intro&&filmTime<4?worlds[6]:w), ...impactLights()],
    add(add(eye, aim, 1.12), right, 0.16),
    active && burst > 0 && opt.Flashes && !opt["Reduced motion"] ? 0.69 : 0,
    opt["Reduced motion"] ? 0 : elapsed,
    ammo[gun],
    intro && filmTime < 4 ? worlds[6].c : w.c,
    opt.Quality,tier,
  );
  if(import.meta.env.DEV&&lockedLens){
    const {at,rot,fov}=lockedLens
    cam.setPosition(at[0],at[1],at[2])
    cam.setRotation(rot[0],rot[1],rot[2],rot[3])
    cam.camera!.fov=fov
  }
  if(import.meta.env.DEV&&portrait&&reviewHits){
    ctx.save()
    // Apparent contour of each sphere from the eye, in the collider's own space.
    function outline(o:Vec,r:number,color:string,m?:pc.Mat4){
      const localEye=m?new pc.Mat4().invert(m).transformPoint(center):center
      const ray=sub(localEye,o),d=ray.length()
      if(r>=d)return
      const dir=unit(ray),u=unit(cross(dir,Math.abs(dir.y)>.95?X:up)),l=cross(dir,u)
      const pivot=add(o,dir,r*r/d),rim=r*Math.sqrt(1-r*r/(d*d))
      ctx.lineWidth=1.65;ctx.strokeStyle=color;ctx.beginPath()
      for(let j=0;j<=96;j++){
        const t=j*tau/96,p=add(add(pivot,u,rim*Math.cos(t)),l,rim*Math.sin(t))
        const q=project(m?m.transformPoint(p):p)
        if(!j)ctx.moveTo(q.x,q.y);else ctx.lineTo(q.x,q.y)
      }
      ctx.stroke()
    }
    for(const a of w.list("enemy")){
      outline(a.pos,a.rad,"#42ffee")
      if(a.i===1)outline(capCenter(a),.57,"#42ffee")
      for(const side of [0,1])outline(v(...shoulder(a.i,side)),sizes[a.i]*(exposed(a.broken,side)?.28:.405),"#ffd45e",a.e.getWorldTransform())
      for(const b of a.buds)if(b.e.enabled)outline(b.pos,b.rad,"#fff")
    }
    ctx.restore()
  }
  if (state == "play" && !specimen && !rootView) {
    if(opt["Hide HUD"]){if(hud.firstChild)hud.replaceChildren()}
    else draw()
  }
}
const captureMode =
  import.meta.env.DEV &&
  location.search === "?qa" &&
  location.hash === "#capture";
function error() {
  state = "error";
  menu.className = "";
  menu.innerHTML =
    "<section>Rendering failed. Enable WebGL 2 and hardware acceleration, then reload.<button>Retry</button></section>";
  menu.querySelector("button")!.onclick = () => location.reload();
}
try {
  app = new pc.Application(canvas, {
    graphicsDeviceOptions: { alpha: true, antialias: false },
  });
  init(app);
  app.scene.layers.getLayerById(pc.LAYERID_WORLD)!.opaqueSortMode =
    pc.SORTMODE_FRONT2BACK;
  cam = new pc.Entity();
  app.root.addChild(cam);
  cam.addComponent("camera", {
    clearColor: new pc.Color(0, 0, 0, 0),
    nearClip: 0.045,
    farClip: 560,
  });
  cam.camera!.sceneColorMapMipmaps=false
  cam.camera!.renderSceneColorMap=true
  optics = new Optics(app, cam);
  cam.camera!.postEffects.addEffect(optics);
  // Draw equipment on a fresh depth buffer after the world has been composited.
  handLayer = new pc.Layer({name:"Suit equipment"});
  app.scene.layers.pushOpaque(handLayer);
  hands = new pc.Entity("Suit lens");
  cam.addChild(hands);
  hands.addComponent("camera", {priority: 5, layers:[handLayer.id], fov:handFov,
    clearColorBuffer:false, clearDepthBuffer:true, nearClip:.012, farClip:8});
  models = guns.slice(0,5).map((_, i) => equipment(i));
  apply();
  window.onresize = () => {
    if (touch) clear();
    resize();
    if (state === "settings") menu.querySelector(".grid")?.dispatchEvent(new Event("scroll"));
  };
  title();
  app.autoRender = false;
  app.renderNextFrame = true;
  app.on("update", render);
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    graphicsLost=true
    if(state==="opening")endOpening(true)
    clear()
    if (state === "play")
      pause("Graphics interrupted. Waiting for the display to return.");
    if(state==="pause")menu.querySelector<HTMLButtonElement>(".prime")!.disabled=true
    app.renderNextFrame = false;
  });
  canvas.addEventListener("webglcontextrestored", () => {
    graphicsLost=false
    if(state==="pause")pause("Display restored. Resume when ready.")
    app.renderNextFrame = true;
  });
  app.start();
} catch (e) {
  console.error(e);
  error();
}
if (import.meta.env.DEV && location.search == "?qa") {
  // Synchronous fixed-step driver. The bot controls movement and aim, and uses
  // the actual interaction, raycast, reload, enemy and encounter systems.
  if (location.hash === "#capture" && typeof app !== "undefined") {
    app.autoRender = false;
    app.renderNextFrame = true;
  }
  let eclipseRock: pc.Entity | undefined;
  Object.assign(window, {
    qa: (cmd: string) => {
      if (!root) reset();
      const check = (x: unknown, msg: string) => {
        if (!x) throw Error(msg + " " + JSON.stringify(info()));
      };
      if (cmd === "riftPack") {
        app.timeScale=0;
        reset();
        for(const a of w.list("ore"))a.kill();
        spawn("056");
        const pack=w.list("enemy");
        pack.forEach((a,i)=>{
          a.age=2;a.timer=8;
          a.n=unit(add(add(n,forward,(6+i*.62)/w.r),right,(i===1?-2.1:i===2?2.1:0)/w.r));
          a.place();
        });
        point(pack[0].pos);
        check(keeperFor(pack[0])===pack[2],"missing ward");
        pack[1].heading=unit(flat(n,pack[1].n));pack[1].goal=n.clone();pack[1].wind=1.25;
        app.renderNextFrame=true;
        return info();
      }
      if(cmd==="bloomTargets"){
        const group=w.list("enemy");
        for(const enemy of group) {enemy.wind=0;enemy.stun=2;}
        group[0].hp=group[0].max=190;
        point(group[0].pos);
        return info();
      }
      if(cmd==="wardBreak"){
        const [target,caller,guard]=w.list("enemy");
        const before=target.hp;
        damage(target,10);
        check(target.hp>before-7,"missing reduction");
        damage(guard,30,false,guard.pos,false,0);
        check(guard.broken>0&&!keeperFor(target),"ward did not break");
        const after=target.hp;
        damage(target,10);
        check(target.hp<=after-10,"lingering protection");
        since=3;
        const shields=shield;
        attack(caller);
        check(shield<shields,"roots missed stationary player");
        const hitShield=shield;
        caller.goal=unit(add(n,right,5/w.r));since=3;
        attack(caller);check(shield===hitShield,"roots followed player");
        return info();
      }
      if(cmd.startsWith("lens:")){
        lockedLens=cmd==="lens:auto"?undefined:JSON.parse(cmd.slice(5))
        app.renderNextFrame=true;return
      }
      if(cmd.startsWith("grade:")){
        const mode=cmd.slice(6);reviewHits=mode==="hits";
        // Bloom and hit overlays must preserve the shaded membrane shader.
        reviewSurface(mode==="ink"||mode==="clay"?2:mode==="unlit"?1:0);
        // Hold the environment at neutral clay while testing the actor alone.
        if(portrait)for(const a of w.list("enemy")){
          for(const e of [a.e,a.wing,...a.buds.map(b=>b.e)]){
            for(const m of e?.render?.meshInstances??[]){
              if(mode==="ink")m.setParameter("debugSurface",3)
              else m.deleteParameter("debugSurface")
            }
          }
        }
        opt.Bloom=mode==="normal"||mode==="noAO"||reviewHits;
        optics.ao=mode!=="noAO";app.renderNextFrame=true;return
      }
      if(cmd.startsWith("lab:")){
        const [,angle,mode]=cmd.split(":");
        opt["Hide HUD"]=true;opt["Sun shafts"]=false;
        root.enabled=false;
        specimen?.destroy();specimen=new pc.Entity();app.root.addChild(specimen)
        const pivot=v(0,132,0),side=unit(cross(up,sunDirection));
        const ray=angle==="front"?sunDirection:angle==="edge"?side:mul(sunDirection,-1);
        const horizontal=unit(cross(up,ray));
        const kit=new Shape()
        const swatches=[[0,0x777777],[3,0x333746],[1,0x302739],[45,0xffab39],[44,0x46dff4],[-6,0xffae42],[46,0xfff3de],[-7,0xa92165]];
        swatches.forEach(([id,c],j)=>{
          const center=add(add(pivot,horizontal,(j%4-1.5)*1.7),up,j<4?.86:-.86);
          kit.kind=id;
          const begin=kit.uv.length;
          lobe(kit,center,.76,.76,.76,c,0,0,40);
          for(let k=begin+1;k<kit.uv.length;k+=2)kit.uv[k]=id===-7?2.63:.89;
        });
        entity(kit.mesh(),specimen)
        portrait={at:add(pivot,ray,5.5),target:pivot,up};
        opt.Bloom=mode!=="noBloom";optics.ao=mode!=="noAO";reviewSurface(mode==="unlit"?1:0)
        app.renderNextFrame=true;return
      }
      if(cmd==="rigAudit"){
        const rows=[]
        app.timeScale=0
        for(const id of [9,10,11]){
          for(const group of ["B","N","N","B"]){
            reset();w=worlds[id];land();spawn(group)
            const a=w.list("enemy")[0]
            const key=a.i+20*a.strain
            const m=a.e.render!.meshInstances[0]
            const check=(b:boolean,msg:string)=>{if(!b)throw Error(id+" "+group+" "+msg)}
            check(a.strain===id-(group==="B"?1:4),"strain")
            check(a.buds.length===(group==="B"?2:0),"bud owner")
            check(!!a.wing===(id===10),"wing owner")
            const near=cachedMesh("enemy",key),far=cachedMesh("remoteEnemy",key)
            const count=(x:pc.Mesh)=>x.primitive[0].count/3
            check(count(near)>count(far),"detail")
            check(m.mesh===near,"reset mesh")
            const at=(angle:number)=>{
              a.n=unit(v(0,Math.cos(angle),-Math.sin(angle)))
              a.age=2; a.timer=3; a.place();enemy(a,1/60)
              check(a.feet.every(Number.isFinite),"radial contacts")
            }
            at(2.7);check(m.mesh===far,"far turn")
            a.broken=1
            at(.174);check(m.mesh===cachedMesh("enemy",key+5),"wear persisted")
            at(2.72);check(m.mesh===cachedMesh("remoteEnemy",key+5),"remote wear persisted")
            rows.push({world:id,group,strain:a.strain,near:count(near),far:count(far),pods:a.buds.length})
          }
        }
        reset();return rows
      }
      if(cmd==="fixture"){
        document.body.classList.remove("orbit");app.timeScale=0;paused=true;enterPlay();app.renderNextFrame=false;return;
      }
      if(cmd==="record"){
        const c=cam.camera!,g=app.graphicsDevice,st=app.stats;
        return {seed,activeWorld:w.id,tick:Math.round(elapsed*60),timeScale:app.timeScale,encounter:{battle,tier,wave},clip:state==="opening"?[filmTime<4?"signal":filmTime<7.45?"search":"descent",filmTime<4?filmTime/4:filmTime<7.45?(filmTime-4)/3.45:(filmTime-7.45)/2.65]:null,vfx:opt["Reduced motion"]?0:elapsed,scale:g.width/innerWidth,world:state==="opening"&&filmTime<4?6:w.id,state,filmTime,elapsed,player:eye.toString(),normal:n.toString(),camera:cam.getPosition().toString(),rotation:cam.getRotation().toString(),fov:c.fov,horizontal:c.horizontalFov,near:c.nearClip,far:c.farClip,projection:c.projection,sky:optics.planet.direction.toString(),exposure:app.scene.exposure,quality:opt.Quality,bloom:opt.Bloom,hud:state==="play"&&!opt["Hide HUD"],width:g.width,height:g.height,dpr:devicePixelRatio,device:g.deviceType,draws:st.drawCalls.total,primitives:st.primitiveCount,shaders:st.shaders.linked,cast:st.drawCalls.shadow,enemies:w.list("enemy").map(a=>[a.i,a.strain,a.age,a.wind,a.buds.length,a.n.toString(),a.e.getPosition().toString(),a.e.getRotation().toString(),a.rad,Array.from(a.pose),Array.from(a.gait),a.wind?1-a.wind/windTime(a):0]),ao:optics.ao,shafts:optics.sunlight.enabled};
      }
      if(cmd.startsWith("stillIntro:")){
        app.timeScale=0;
        if(!cradle){portrait=undefined;beginOpening();hud.innerHTML=""}
        reviewAngle=Number(cmd.split(":")[2]||0);shotTime=Number(cmd.split(":")[1]);app.renderNextFrame=true;return
      }
      if(cmd.startsWith("portrait:")){
        app.timeScale=0;
        if(cradle)endOpening();
        clear();reset();state="play";paused=true;menu.className="off";opt["Hide HUD"]=true;hud.innerHTML="";
        const [,world,tag,pan,range,altitude,focus,ticks="0",yaw="0"]=cmd.split(":");
        const boss=tag==="B";
        w=worlds[+world];land();
        spawn(tag);
        const actor=w.list("enemy")[0];
        const depth=boss?6.8:4.6;
        actor.n=unit(v(0,w.r,-depth));
        w.root.enabled=true;actor.age=2.6;actor.timer=1.8;actor.place();
        for(let j=0;j<8;j++)enemy(actor,1/60);
        if(boss){
          actor.timer=0;
          for(let j=0;j<16;j++)enemy(actor,1/60);
          for(const bud of actor.buds)orbitBud(bud);
        }
        for(let j=0;j<+ticks;j++){enemy(actor,1/60);for(const bud of actor.buds)orbitBud(bud)}
        const front=unit(flat(up,actor.n)),side=unit(cross(actor.n,front));
        const face=add(mul(front,Math.cos(+yaw)),side,Math.sin(+yaw)),perp=unit(cross(actor.n,face));
        const footing=actor.e.getPosition();
        portrait={at:add(add(add(footing,face,+range),perp,+pan),actor.n,+altitude),target:add(footing,actor.n,+focus),up:actor.n};
        elapsed=2.3+Number(ticks)/60;app.renderNextFrame=true;return actor.strain
      }
      if(cmd==="catalogue"){
        app.timeScale=0;earn(5200);shop(0);return info();
      }
      if(cmd==="partsCheck"){
        app.timeScale=0;clear();reset();
        for(const world of worlds){
          w=world;land();const part=w.list("part")[0];
          check(part&&w.list("part").length===1,"missing part "+w.id);
          check(w.items.every(a=>a===part||!["trunk","rock"].includes(a.t)||a.n.distance(part.n)*w.r>a.rad+.45),"blocked part");
          n=part.n.clone();view();step();
          check(!w.list("part").length&&kit.found[w.id],"part pickup");
          land();check(!w.list("part").length,"duplicate part");
        }
        reset();check(!w.list("part").length&&evolved.size===0,"new contract");
        return kit;
      }
      if(cmd==="collection")return {kit,evolved:[...evolved],money,gun,mods:mods(gun),cap:cap()};
      if(cmd.startsWith("odd:")){
        app.timeScale=0;
        const id=Number(cmd.slice(4));
        check(owned(id)&&id===gun,"switch failed "+id);
        tricks.clear();clear();rifts.length=0;particles=[];kick=reload=cool=burst=0;
        for(const o of w.items)if(["ore","enemy","shot"].includes(o.t)&&o.hp>0)o.kill();
        land();const foes=[0,1.84,-1.84].map(offset=>{
          const a=new Item(w,"enemy",unit(v(offset,w.r,-5.8)),0);
          a.age=2;a.hp=a.max=900;a.timer=15;a.place();return a;
        });
        const foe=foes[0];
        const hpSum=()=>foes.reduce((s,o)=>s+o.hp,0);
        shield=12;
        ammo[id]=cap();
        const fireAt=(o:Item)=>{
          point(o.pos);check(ray(eye,aim,20).obj===o,"target not visible");
          cool=0;trigger=true;shoot();
        };
        const run=(steps:number)=>{for(let j=0;j<steps;j++)tricks.tick(1/60,w,eye,false)};
        if(id===9)spit(foe,eye);
        fireAt(foe);run(8);
        if(id===6||id===14){check(tricks.active.some(a=>a.id===id),"missing status");fireAt(foe)}
        if(id===11)for(let j=0;j<4;j++)fireAt(foe);
        if(id===12)fireAt(foes[1]);
        run(48);
        check(hpSum()<2700,"no effect "+id);
        if(id===5)check(foe.hp<=840,"no return strike");
        if(id===6||id===14)check(foes[1].hp<900,"no splash");
        if(id===7)check(tricks.active.some(a=>a.offset>0),"no note");
        if(id===8)check(foes[1].hp<900,"trap missed group");
        if(id===9)check(w.list("shot").some(o=>o.returned),"return failed");
        if(id===10)check(foe.hp<865,"echo missed");
        if(id===11)check(shield>12,"siphon failed");
        if(id===12)check(tricks.active.every(a=>!!a.pair)&&foe.hp<875,"link failed");
        if(id===13)check(hpSum()<2659,"swarm missed");
        const total=2700-hpSum();
        run(760);check(!tricks.active.length,"effect leak "+id);
        for(const o of w.list("shot"))o.kill();
        ammo[id]=cap()-1;loadGun();check(reload>0,"reload failed "+id);
        for(let k=0;k<135;k++){
          for(const o of foes)o.stun=.08;
          step();
        }
        check(ammo[id]===cap()&&reload===0,"reload incomplete");
        clear();point(add(foe.pos,foe.n,1.48));app.renderNextFrame=true;
        return {id,total,shield,ammo:ammo[id]};
      }
      if (cmd === "fundShop") {
        app.timeScale = 0;
        earn(325);
        shop(0);
        return info();
      }
      if (cmd === "viewStats") {
        const m=models[gun], positions:number[]=[];
        m.render!.meshInstances[0].mesh!.getPositions(positions);
        const local=m.getLocalTransform(), pos=v();
        let near=Infinity, clipped=0;
        for(let i=0;i<positions.length;i+=3) {
          pos.set(positions[i],positions[i+1],positions[i+2]);
          local.transformPoint(pos,pos);
          near=Math.min(near,-pos.z);
          if(-pos.z<=hands.camera!.nearClip)clipped++;
        }
        return {state, gun, name:guns[gun], active:models.flatMap((x,i)=>x.enabled?[i]:[]),
          near,clipped,lens:hands.camera!.fov,worldFov:cam.camera!.fov,tip:muzzlePixel().toArray(),vertices:positions.length/3,transform:Array.from(local.data),ambient:opt.Quality,
          hp,ammo:ammo[gun],reload,flight,id:w.id,elapsed};
      }
      if (cmd === "sunStats") return optics.sunlight.stats();
      if (cmd.startsWith("sun:")) {
        app.timeScale = 0;
        const [, position, mode] = cmd.split(":");
        opt["Sun shafts"] = mode !== "off";
        alt = 8;
        forward =
          position === "away"
            ? Z.clone()
            : position === "outside"
              ? unit(v(-1, 0, -0.7))
              : mul(Z, -1);
        if (position === "planet") {
          const [x, , z] = optics.planet.direction;
          forward = unit(v(x, 0, z));
        }
        pitch = 0.025;
        view();
        if (!eclipseRock) eclipseRock = make("rock", 0, root);
        eclipseRock.enabled = Number.isFinite(Number(position));
        if (eclipseRock.enabled) {
          const across = unit(cross(sunDirection, up));
          eclipseRock.setPosition(
            add(
              add(add(eye, sunDirection, 17), across, Number(position)),
              up,
              -0.64,
            ),
          );
          eclipseRock.setLocalScale(1, 1, 1);
        }
        app.renderNextFrame = true;
        return;
      }
      if (cmd === "retryAudit") {
        reset();
        const scenery = worlds.map((x) => x.far);
        const describe = () =>
          JSON.stringify(
            worlds.map((x) => [
              x.visited,
              x.cleared,
              x.guardianDelay,
              x.done,
              x.alarm,
              x.wait,
              x.budget,
              x.quiet,
              x.severed,
              [...x.paid],
              x.actors.children.length,
              x.rng(),
              x.items.map((o) => [
                o.t,
                o.i,
                o.n.toArray(),
                o.rad,
                o.stemHeight,
                o.hp,
                o.e.enabled,
              ]),
            ]),
          );
        const expected = describe();
        const times = [];
        for (let i = 0; i < 5; i++) {
          for (const x of worlds) {
            x.list("ore")[0].kill();
            new Item(x, "enemy", up.clone(), i);
            x.paid.add("test");
            x.severed.push(1);
            x.cleared = x.done = x.visited = true;
            x.guardianDelay=1.5;
            x.alarm = x.budget = x.wait = x.quiet = 99;
            x.rng();
          }
          const start = performance.now();
          reset();
          times.push(performance.now() - start);
          check(
            worlds.every((x, j) => x.far === scenery[j]),
            "scenery rebuilt",
          );
          check(describe() === expected, "retry leaked state");
        }
        return times;
      }
      if (cmd === "routeAudit") {
        return worlds.map((x) => {
          const blocks = x.items.filter(
            (o) => o.t === "rock" || o.t === "trunk",
          );
          let count = 0;
          for (const target of x.items.filter((o) =>
            [
              "part",
              "ore",
              "pad",
              "terminal",
              "beacon",
              "heart",
              "tendril",
              "node",
            ].includes(o.t),
          )) {
            const trail = sampleTrail(
              routeSurface(up, target.n, x.r, blocks),
              x.r,
            );
            check(
              trail.length && trail.at(-1)!.distance(target.n) < 0.001,
              "unreachable " + x.id + " " + target.t,
            );
            for (const p of trail)
              check(
                !blocks.some((o) => o.n.distance(p) * x.r < o.rad + 0.419),
                "blocked trail",
              );
            count++;
          }
          return count;
        });
      }
      if (cmd.startsWith("auditSeed:")) {
        seed=cmd.slice(10)
        reset()
        return
      }
      if (cmd === "geometryAudit") return { worlds, move };
      if (cmd === "sceneAudit")
        return worlds.map((world) => ({
          id: world.id,
          r: world.r,
          solids: world.items
            .filter((o) => o.t === "trunk" || o.t === "rock")
            .map((o) => ({
              kind: o.t,
              n: o.n.toArray(),
              radius: o.rad,
              height: o.t === "rock" ? 2.6 : o.stemHeight,
              offset: o.e.getPosition().distance(world.c) - world.height(o.n),
              blocked: move(o.n, X, 0.05, 0.42, world).distance(o.n) * world.r,
            })),
          anchors: world.items
            .filter((o) =>
              ["ore", "pad", "terminal", "tendril", "heart", "beacon", "node","part"].includes(
                o.t,
              ),
            )
            .map((o) => ({ n: o.n.toArray(), kind: o.t })),
        }));
      function info() {
        return {
          lift,
          calibrated,
          aboard: crewCount(),
          liftTime: duration() + 2,
          picked: [...picked],
          cameraPitch: pitch,
          position: w.point(n,alt).toArray(),
          state,
          hp,
          shield,
          tier,
          elapsed,
          id: w.id,
          battle,
          wave,
          escape,
          hold,
          since,
          flight,
          earned,
          money,
          rank,
          alt,
          slide,
          low,
          slideWait,
          slamWait,
          dive,
          rebound,
          carry,
          shock,
          speed: vel.length(),
          burstTargets: w
            .list("enemy")
            .map((o) => [o.hp, o.broken, o.wind > 0]),
          targets: w.list("enemy").map((o) => [o.hp, o.stun]),
          airDash,
          vy,
          effects: impactCounts(),
          chips: chipCount(),
          dust:dustCount(),
          shards:w.list("ore")[0]?.deposit?.health,
          pickups:w.list("loot").map(o=>[o.i,o.groundedAt,o.magnet,o.age,o.pos.distance(eye)]),
          feel: { direction: aim.toArray(), distance:movement.distance, roll:movement.roll.x,
            zoom:movement.zoom, kick, hit, weakHit, finish, accent:accent.remaining, pop:particles.filter(a=>a.foe).map(a=>a.s) },
          recentHit: warningArcs.at(-1),
          ammo: ammo[gun],
          reload,
          bonus,
          dash,
          boost: drive.active,
          chain: drive.chain,
          rings,
          kills,
          shots,
          mined,
          cleanCuts,
          pods,charge,rifts:rifts.map(f=>[f.age,f.resolved]),gun,
          strains:w.list("enemy").map(a=>a.strain),
          foes:w.list("enemy").map(a=>[a.hp,a.bloomCount]),
          distances:w.list("enemy").map(a=>a.pos.distance(rifts[0]?.center??eye)),
          lesson: currentLesson(),
          bounty,
          route: guidePath?.item.t,
          routeName: guidePath?.name,
          trail: guidePath?.points.length,
          alive: w.list("enemy").length,
        };
      }
      function step() {
        check(state == "play", "stopped");
        tick(1 / 60);
      }
      function point(p: Vec) {
        let d = unit(sub(p, eye));
        forward = unit(flat(d));
        pitch = Math.asin(clamp(d.dot(n), -0.995, 0.995));
        view();
      }
      function fight() {
        let a =
          w
            .list("enemy")
            .filter((a) => a.age > 1)
            .sort((a, b) => a.pos.distance(eye) - b.pos.distance(eye))[0] ??
          w.list("tendril")[0];
        if (a) {
          point(a.pos);
          // Use the same recharging throw as the player when defenders group up.
          if (difficulty && w.id && pods && !throwDelay && a.pos.distance(eye)<12 &&
              w.list("enemy").filter(e=>e.age>=1&&e.pos.distance(a.pos)<5).length>=3)
            tossPod();
        }
        fire = !!a;
        step();
        fire = false;
      }
      function walk(t: string) {
        let o = w.list(t)[0];
        check(o, t);
        for (let j = 0; j < 250 && n.distance(o.n) * w.r > 1.92; j++) {
          point(o.pos);
          keys.add("KeyW");
          step();
        }
        keys.clear();
        for (let j = 0; j < 15; j++) step();
        check(near(t), "walk " + t);
      }
      function travel(id: number) {
        walk("pad");
        check(w.links.includes(id), "edge");
        launch(id);
        for (let k = 0; k < 240 && flight; k++) step();
        check(w.id == id, "travel");
      }
      if(cmd.startsWith("outer:")){
        app.timeScale=0;
        const [,action,number]=cmd.split(":");
        const id=Number(number);
        const zone=realm(id)!;
        if(action==="patterns"){
          // Isolate each mechanic from traversal. Full unmodified runs follow.
          reset();w=worlds[id];land();w.visited=true;
          spawn("N");
          const native=w.list("enemy")[0];
          native.age=2;native.goal=zone.kind===1?eye.clone():n.clone();native.place();
          attack(native);
          if(id===9)check(w.list("shot").length===2,"split volley");
          if(id===10)check(w.list("pool").length===1,"sting pool");
          if(id===11){
            native.stage=1.998;
            enemy(native,1/60);
            check(w.list("ring").length===1,"leap wave");
          }
          for(const a of w.items)if(["enemy","ring","pool","shot"].includes(a.t))a.kill();
          spawn("B");
          const boss=w.list("enemy")[0];
          boss.age=2;boss.place();boss.goal=eye.clone();
          prepareCast(boss);
          const locked=boss.marks.map(p=>p.clone());
          boss.hp=boss.max*.48;
          check(!boss.furious&&crownGuard(boss),"cast changed mid-tell");
          const pre=boss.hp;
          damage(boss,20,false,undefined,true);
          check(boss.hp===pre-5,"guard did not reduce damage");
          boss.wind=.45;
          damage(boss.buds[0],60);
          check(boss.wind===0&&boss.exposed>0&&!crownGuard(boss),"crown did not cancel");
          boss.turn=0;
          prepareCast(boss);
          check(boss.furious,"phase two");
          if(id===9)check(locked.length===1&&boss.marks.length===3,"frost spread");
          if(id===11){
            check(locked.length===7&&boss.pattern===5,"twin waves");
            attack(boss);check(boss.follow>0&&w.list("ring").length===1,"second wave not scheduled");
            prepareCast(boss);
            check(boss.marks.length===7,"fault length");
          }
          if(id!==10){
            const start=n.clone(),previous=shield;
            n=unit(add(n,unit(cross(n,boss.n)),7/w.r));
            since=2;
            attack(boss);
            check(shield===previous,"ground attack tracked dodge");
            n=start;
            attack(boss);
            check(shield<previous,"ground attack missed centre");
          }else{
            attack(boss);
            check(w.list("enemy").length===4,"queen brood");
            boss.turn=0;prepareCast(boss);
            check(boss.pattern===2,"unbounded summons");
            attack(boss);check(w.list("shot").length===9,"enraged fan");
          }
          return {id,phase:boss.furious};
        }
        if(action==="arrive"){
          reset();
          check(worlds.slice(9).every(x=>!x.cleared&&!x.guardianDelay),"outer restart leak");
          for(const hop of path(worlds,0,zone.via[0]).slice(1))travel(hop);
          travel(id);
          const group=w.list("enemy");
          check(group.length===difficulty+2&&group.every(a=>a.strain===id-4),"wrong native pack");
          for(let j=0;j<69;j++)step();
          pitch=-.1;view();
        }else if(action==="boss"){
          for(let j=0;j<1700&&!w.list("enemy").some(a=>a.i===4);j++)fight();
          const boss=w.list("enemy").find(a=>a.i===4);
          check(boss&&boss.strain===id-1&&boss.buds.length===2,"missing guardian");
          for(let j=0;j<700&&!boss!.wind;j++){point(boss!.pos);step()}
          check(boss!.wind>0,"no warning");
          point(boss!.pos);
          for(let j=0;j<18;j++)step();
        }else if(action==="finish"){
          const boss=w.list("enemy").find(a=>a.i===4)!;
          const before=money;
          const phase=boss.pattern;
          while(boss.wind>0)step();
          check(w.list(["spike","ring","shot","enemy","spike","ring"][phase]).length>0,"empty cast");
          let facedEnrage=false;
          for(let j=0;j<2300&&!w.cleared;j++){
            if(boss.hp>0&&(boss.furious||boss.buds.some(a=>a.hp<=0)))facedEnrage=true;
            const foe=w.list("enemy").filter(a=>a.age>1).sort((a,b)=>a.pos.distance(eye)-b.pos.distance(eye))[0];
            if(foe){
              point(foe.pos);
              if(!clearLine(eye,foe.pos))keys.add("KeyA");else keys.delete("KeyA");
              fire=true;
            }
            step();fire=false;
          }
          keys.clear();
          check(w.cleared&&money>=before+90&&boss.hp<=0,"guardian reward");
          check(facedEnrage,"phase transition missing");
          check(shots>0&&gun===0&&tier===0,"unexpected loadout");
          if(id===9)check(maxShield()===60,"shield bonus");
          if(id===10){
            pods=2;throwDelay=0;tossPod();
            check(charge===12,"recharge bonus");
          }
          if(id===11){
            dash=0;pressKey("KeyQ");keys.delete("KeyQ");
            check(dash>0&&dash<=1.5,"dash bonus");
            for(let j=0;j<20;j++)step();
          }
          const payout=money;
          travel(zone.via[1]);travel(id);
          check(w.cleared&&!w.list("enemy").some(a=>a.i===4)&&money<payout+90,"repeat payout");
        }
        app.renderNextFrame=true;
        return {...info(),cleared:w.cleared,boss:w.list("enemy").find(a=>a.i===4)?.pattern};
      }
      if(cmd==="frontier"){
        for(const id of [7,8]){
          reset();travel(id===7?1:2);travel(id)
          const patrol=w.list("enemy").filter(a=>a.expedition)
          check(patrol.length===4,"missing patrol")
          const leader=patrol.find(a=>a.strain===id-6)!
          leader.goal=eye.clone()
          const mate=patrol[1]
          mate.hp-=20;mate.n=leader.n.clone();mate.place()
          attack(leader)
          check(id===7?mate.hp===mate.max-4&&w.list("shot").length===3:w.list("ring").length===1&&w.list("ring")[0].strain===2,"special attack")
          for(const a of patrol)damage(a,9000,true)
          check(w.cleared&&money>=60,"patrol bounty")
          travel(id===7?3:5);travel(id)
          check(w.cleared&&!w.list("enemy").some(a=>a.expedition),"repeat bounty")
        }
        reset()
        return info()
      }
      if(cmd.startsWith("patrol-")){
        reset();const id=Number(cmd.slice(7));travel(id===7?1:2);travel(id)
        const a=w.list("enemy").find(a=>a.strain)!
        a.n=unit(add(n,forward,4.5/w.r));a.place();point(a.pos)
        app.timeScale=0;return
      }
      if(cmd.startsWith("scene-")){
        app.timeScale=0
        if(transmission)endOpening()
        const chapter=Number(cmd.slice(6))
        if(chapter){
          resetRadio()
          pip(chapter===1?"first":chapter===2?"second":"third");radioTick(.1,true)
          beginTransmission(chapter);shotTime=3.4
        }
        return
      }
      if(cmd==="resources")return {entities:root.find(()=>true).length,memory:{...(app.stats as unknown as {vram:Record<string,number>}).vram}}
      if(cmd.startsWith("preset:")){opt.Quality=Number(cmd.slice(7));apply();return}
      if(cmd==="advance"){for(let j=0;j<30;j++)step();return}
      if(cmd.startsWith("specimen-")){
        portrait=undefined;if(cradle)endOpening()
        app.timeScale=0
        const [,name,form]=cmd.split("-")
        specimenView=name;sampleForm=Number(form||0)
        root.enabled=false
        specimen?.destroy()
        specimen=entity(fruitMesh(app.graphicsDevice,sampleForm),app.root)
        specimen.setPosition(0,132,0);specimen.setLocalScale(4.5,4.5,4.5)
        const rock=new Shape()
        rock.kind=1;rock.boulder(v(0,-.082,0),.34,.106,0x40304b,1.52)
        entity(rock.mesh(),specimen)
        opt.Bloom=name!=="plain"
        opt["Sun shafts"]=false
        app.renderNextFrame=true;return
      }
      if(cmd.startsWith("grove-")){
        rootView=""
        app.timeScale=0;reset()
        w=worlds[0];land()
        const trunks=w.list("trunk").slice(7).filter(o=>o.stemHeight>3)
        trunks.sort((a,b)=>Math.abs(a.n.dot(sunDirection)-.48)-Math.abs(b.n.dot(sunDirection)-.48))
        const tree=trunks[Number(cmd.slice(6))]
        const side=unit(cross(tree.n,sunDirection))
        n=unit(add(add(tree.n,unit(flat(sunDirection,tree.n)),-6.8/w.r),side,1.5/w.r))
        forward=unit(flat(sunDirection,n));pitch=Math.asin(n.dot(sunDirection))+.06
        view()
        app.renderNextFrame=true;return
      }
      if(cmd.startsWith("photo-")){
        app.timeScale=0
        const viewName=cmd.slice(6)
        rootView=viewName.startsWith("roots")?viewName:""
        w=worlds[Number(viewName)||0];land()
        if(["surface","plain","neutral"].includes(viewName)){n=unit(v(0,w.r,3.4));forward=unit(cross(n,X));pitch=-.345}
        if(viewName==="vista"){n=unit(v(0,w.r,5.35));forward=unit(cross(n,X));pitch=-.465}
        if(viewName==="grid"){const samples=new Shape();for(let i=0;i<5;i++)for(let j=0;j<3;j++){samples.kind=[1,2,3][j];samples.orb(add(eye,v((i-2)*.52,(j-1)*.48,-2.55)),.22,.22,[0x232323,0x777777,0xbebebe,0xf28543,0x36c4de][i],0,24)}entity(samples.mesh(),root)}
        if(viewName==="canopy"){alt=5;view();point(add(w.list("trunk")[0].pos,w.list("trunk")[0].n,3.5))}
        if(viewName==="terrain")pitch=-1.08
        if(viewName==="near"){pitch=-1.39;alt=-1.05}
        if(viewName==="high"){pitch=-1.21;alt=13}
        if(viewName==="south"){n=mul(up,-1);pitch=-.54}
        if(viewName==="side"){n=X.clone();pitch=-.6}
        if(viewName==="cap")point(add(w.list("trunk")[0].pos,w.list("trunk")[0].n,2.78))
        if(viewName==="gem"){n=unit(v(0,w.r,-2.35));view();point(w.list("ore")[0].pos)}
        if(viewName==="station")point(w.list("terminal")[0].pos)
        if(viewName==="pad")point(w.list("pad")[0].pos)
        if(viewName==="swarm"){w=worlds[6];land();tier=3;for(let j=0;j<14;j++)new Item(w,"enemy",unit(v(5*Math.sin(j*2.4),w.r,-4-j*.55)),j===13?4:j%4)}
        opt["Sun shafts"]=viewName!=="plain"
        opt.Bloom=viewName!=="roots-plain"&&viewName!=="plain"&&viewName!=="nobloom"
        Object.assign(optics,{film:viewName==="neutral"?0:1,ao:viewName!=="noao",bloom:opt.Bloom})
        view();if(viewName==="surface"&&elapsed<1)for(let i=0;i<420;i++){step();radioTick(1/60,true)}
        app.renderNextFrame=true;return
      }
      if (cmd == "still") {
        app.timeScale = 0;
        app.renderNextFrame = true;
      }
      // Controlled timing fixtures use normal key events and fixed simulation steps.
      if (cmd.startsWith("plate:")) {
        app.timeScale = 0;
        for (const a of w.items)
          if (a.hp > 0 && ["enemy", "ore"].includes(a.t)) a.kill();
        const kind = Number(cmd.slice(6));
        const o = new Item(
          w,
          "enemy",
          unit(add(n, forward, (kind >= 3 ? 6 : 4.4) / w.r)),
          kind,
        );
        o.hp = o.max = [42, 65, 78, 180, 450][kind];
        o.age = 2;
        o.timer = 10;
        o.heading = unit(flat(sub(n, o.n), o.n));
        o.e.lookAt(sub(o.e.getPosition(), o.heading), o.n);
        o.e.setLocalScale(1.04, 0.94, 1);
        o.e.rotateLocal(4, 0, 6);
        clearImpacts();
        particles = [];
        bonusTime = 0;
        point(o.e.getWorldTransform().transformPoint(v(...shoulder(kind, 0))));
        check(ray(eye, aim, 20).slot === 0, "plate aim " + kind);
      }
      if (
        cmd === "peel" ||
        cmd === "punish" ||
        cmd === "reveal" ||
        cmd === "drift"
      ) {
        const o = w.list("enemy")[0];
        const target = () =>
          o.e.getWorldTransform().transformPoint(v(...shoulder(o.i, 0)));
        if (cmd === "peel") {
          for (let k = 0; k < 8 && !o.broken; k++) {
            cool = 0;
            impactsThisTick.clear();
            trigger = true;
            shoot();
          }
          check(
            o.broken === 1 && chipCount() === (opt["Reduced motion"] ? 0 : 1),
            "targeted plate " + o.i,
          );
        }
        if (cmd === "reveal") {
          for (let k = 0; k < 26; k++) step();
          point(target());
          check(ray(eye, aim, 20).slot === 0, "moving socket");
          check(
            ray(eye, unit(sub(o.pos, eye)), 20).slot === -1,
            "body separation",
          );
          const far = o.e
            .getWorldTransform()
            .transformPoint(v(...shoulder(o.i, 1)));
          check(
            ray(eye, unit(sub(far, eye)), 20).slot === 1,
            "opposite plate intact",
          );
        }
        if (cmd === "punish") {
          const before = o.hp;
          cool = 0;
          impactsThisTick.clear();
          trigger = true;
          shoot();
          check(
            Math.abs(Math.max(0, before - 31.5) - o.hp) < 0.001,
            "teal multiplier " + o.i,
          );
          for (let k = 0; k < 80; k++) step();
          check(chipCount() === 0, "shell cleanup");
        }
        if (cmd === "drift") for (let k = 0; k < 4; k++) step();
      }
      if (cmd.startsWith("move:")) {
        app.timeScale = 0;
        for (let i = 0; i < Number(cmd.slice(5)); i++) step();
        app.renderNextFrame = true;
      }
      if (cmd === "slamTargets") {
        for (const enemy of w.list("enemy")) enemy.kill();
        for (const offset of [2.5, 8]) {
          const o = new Item(
            w,
            "enemy",
            unit(add(n, forward, offset / w.r)),
            0,
          );
          o.hp = o.max = 100;
          o.timer = 8;
          o.age = 2;
          o.place();
        }
        pitch = -0.42;
        view();
      }
      if (cmd === "radioDemo") {
        pip("first");
        radioTick(15, true);
        radioTick(0.35, true);
        app.renderNextFrame = true;
      }
      if (cmd === "plateFrame") {
        for (let k = 0; k < 3; k++) {
          const o = w.list("enemy")[0];
          if (o)
            point(
              o.e.getWorldTransform().transformPoint(v(...shoulder(o.i, 0))),
            );
          fire =
            (elapsed > 0.15 && elapsed < 0.48) ||
            (elapsed > 1.06 && elapsed < 1.15);
          step();
        }
        fire = false;
        app.renderNextFrame = true;
      }
      if (cmd === "faceTrail" && guidePath) {
        point(guidePath.item.pos);
        app.renderNextFrame = true;
      }
      if (cmd.startsWith("cut:")) {
        app.timeScale = 0;
        const action = cmd.slice(4);
        if (action === "reset") {
          clear();
          reset();
          shield = 20;
          point(w.list("ore")[0].pos);
        } else if (action === "ambush") {
          const ore = w.list("ore")[0];
          for (const offset of [2.5, -2.5, 8]) {
            const foe = new Item(
              w,
              "enemy",
              unit(add(ore.n, right, offset / w.r)),
              3,
            );
            foe.hp = foe.max = 180;
            foe.age = 2;
            foe.wind = 0.48;
          }
          check(cutTargets(ore).length === 2, "burst range");
        } else if (action === "cover") {
          const ore = w.list("ore")[0];
          const wall = new Item(w, "rock", unit(add(ore.n, right, 1.25 / w.r)));
          wall.rad = 0.86;
          check(cutTargets(ore).length === 1, "burst cover");
        } else {
          for (let i = 0; i < Number(action); i++) step();
        }
        app.renderNextFrame = true;
      }
      if(cmd==="dustLane"){
        app.timeScale=0
        forward=right.clone()
        pitch=-.25
        view()
      }
      if(cmd==="pluck"){
        app.timeScale=0
        const ore=w.list("ore")[0]
        const index=shardTips.findIndex((tip,j)=>{
          if(!j)return false
          point(ore.e.getWorldTransform().transformPoint(tip))
          const hit=ray(eye,aim,9)
          return hit.obj===ore&&hit.shard===j
        })
        check(index>0,"visible side shard")
        mine=true
        step()
        mine=false
        check(ore.deposit!.health[index]===0&&ore.hp===38,"targeted shard")
        check(ray(eye,aim,9).shard!==index,"empty space")
        check(ore.deposit!.health.filter(h=>h===0).length===1,"adjacent crystals")
      }
      if(cmd==="drill"){
        app.timeScale=0
        mine=true
        for(let i=0;i<100&&!mined;i++)step()
        mine=false
        check(mined===1,"initial sightline")
      }
      if (cmd === "mineFrame") {
        app.timeScale = 0;
        if (!mined) point(w.list("ore")[0].pos);
        mine = !mined;
        for (let i = 0; i < 3; i++) {
          step();
          if (mined) mine = false;
        }
        app.renderNextFrame = true;
      }
      if (cmd === "chip" || cmd === "fracture") {
        app.timeScale = 0;
        const ore = w.list("ore")[0];
        point(ore.pos);
        mine = true;
        const target = cmd === "chip" ? 16 : 0;
        for (let i = 0; i < 90 && ore.hp > target; i++) step();
        mine = false;
        check(
          opt["Reduced motion"] ? prismCount() === 0 : prismCount() > 0,
          "prismatic burst",
        );
        check(ore.hp === target, "mining damage");
        for (let i = 0; i < (target ? 4 : 11); i++) step();
        check(
          opt["Reduced motion"]
            ? chipCount() === 0
            : chipCount() >= (target ? 6 : 18),
          "detached crystals",
        );
        check(
          target ? trail(ore) > ore.hp : mined === 1,
          "damage trail or payout",
        );
      }
      if (cmd === "debris") {
        for (let i = 0; i < 72; i++) step();
        check(
          prismCount() === 0 &&
            chipCount() === 0 &&
            mined === 1 &&
            money === 16,
          "fragment cleanup and payout",
        );
      }
      if (cmd === "feelReduced") opt["Reduced motion"] = true;
      if (cmd.startsWith("feelHit:")) {
        const [,side,strength] = cmd.split(":");
        since = 2;
        hurt(Number(strength), add(eye,right,Number(side)*4),"bite");
      }
      if (cmd === "feelChannel") {
        w = worlds[3];
        land();
        n = w.list("heart")[0].n.clone();
        forward = unit(flat(X));
        view();
        battle = 0;
        wave = waves[0].length;
        since = 1;
      }
      if (cmd === "feelWall") {
        const block = w.list("rock")[0];
        n = unit(add(block.n, unit(flat(X,block.n)), (block.rad+.52)/w.r));
        forward = unit(flat(block.n));
        view();
      }
      if (cmd.startsWith("feelFov:")) {
        opt.FOV = Number(cmd.slice(8));
        app.renderNextFrame = true;
      }
      if (cmd === "shieldHit" || cmd === "healthHit") {
        for (let i = 0; i < 20; i++) step();
        hurt(cmd === "shieldHit" ? 10 : 35, add(eye, right, 4), "bite");
      }
      if (cmd === "finish") {
        const e = w
          .list("enemy")
          .sort((a, b) => a.pos.distance(eye) - b.pos.distance(eye))[0];
        for (let i = 0; i < 50 && e.hp > 0; i++) {
          point(e.pos);
          fire = true;
          step();
        }
        fire = false;
        check(
          e.hp === 0 && !w.list("enemy").includes(e) && impactCounts()[0] === 1,
          "kill",
        );
      }
      if (cmd === "split") {
        for (let i = 0; i < 12; i++) step();
        check(
          opt["Reduced motion"]
            ? impactCounts()[2] === 0
            : impactCounts()[2] > 0,
          "fragments",
        );
      }
      if (cmd === "settle") {
        for (let i = 0; i < 65; i++) step();
        check(
          impactCounts().every((n) => n === 0),
          "cleanup",
        );
      }
      if (cmd === "ascentState") {
        const ships = w.list("ship");
        check(
          ships.length === 1 && ships[0].e.enabled,
          "rescue ship visibility",
        );
        const position = project(ships[0].e.getPosition());
        check(
          Math.abs(position.x / fx.width - 0.5) < 0.25 &&
            Math.abs(position.y / fx.height - 0.5) < 0.34,
          "rescue framing",
        );
        return info();
      }
      if (cmd === "winch" || cmd === "winch:linked") {
        reset();
        app.timeScale = 0;
        w = worlds[6];
        land();
        tier = 3;
        picked.push(3, 4, 5);
        if (cmd === "winch:linked") for (const j of jobs) j.count = j.goal;
        n = w.list("beacon")[0].n.clone();
        view();
        interact();
        return info();
      }
      if (cmd === "liftEnd" || cmd === "liftLoss") {
        check(battle === 3 && !!lift, "lift not started");
        escape = duration() + 2;
        results(cmd === "liftEnd");
        return info();
      }
      if (cmd.startsWith("rescue:")) {
        app.timeScale = 0;
        w = worlds[6];
        if (!w.list("ship").length) new Item(w, "ship", w.list("beacon")[0].n);
        const [, time, route] = cmd.split(":");
        if (route === "bypass" || route === "cut") lift = route;
        ending = Number(time);
        state = "ending";
        hud.innerHTML = "";
        app.renderNextFrame = true;
        return;
      }
      if (cmd === "crewAudit") {
        app.timeScale = 0;
        seed = "VANTA-07";
        reset();
        for (const job of jobs) {
          w = worlds[job.world];
          land();
          const before = money;
          const targets = w.list(job.type);
          for (const item of targets.slice(0, job.goal + 1))
            damage(item, item.hp);
          check(
            job.count === job.goal &&
              money === before + 35 &&
              archive.has(job.id),
            "relay credit",
          );
        }
        reset();
        check(
          money === 0 && jobs.every((j) => !j.count && archive.has(j.id)),
          "archive persists",
        );
        return archive.size;
      }
      if (cmd === "wildlife") {
        app.timeScale = 0;
        // Isolate one attacker at a time. Keep shots still for exact volley counts.
        const place = (kind: number, range: number) => {
          for (const a of w.items)
            if (a.hp > 0 && ["shot", "ring", "enemy"].includes(a.t)) a.kill();
          const o = new Item(
            w,
            "enemy",
            unit(add(n, forward, range / w.r)),
            kind,
          );
          o.hp = o.max = 200;
          o.age = 2;
          o.timer = 0;
          o.place();
          return o;
        };
        const run = (o: Item, steps: number) => {
          for (let j = 0; j < steps; j++) {
            o.age += 1 / 60;
            enemy(o, 1 / 60);
          }
        };
        for (const ore of w.list("ore")) ore.kill();
        const caster = place(1, 5);
        const chest = add(eye, n, -0.56);
        const incoming = () => {
          spit(caster, chest);
          const shot = w.list("shot")[0];
          shot.pos = add(chest, forward, 0.82);
          shot.vel = mul(forward, -12);
          return shot;
        };
        dashing = 0.15;
        dash = 1;
        vel = mul(forward, 19);
        const returned = incoming();
        advanceSpore(returned, 1 / 60);
        check(returned.returned && dash === 0, "spore return");
        for (let k = 0; k < 24 && returned.hp > 0; k++)
          advanceSpore(returned, 1 / 60);
        check(returned.hp === 0 && caster.hp === 164, "return reaches caster");
        vel = mul(forward, -19);
        const avoided = incoming();
        advanceSpore(avoided, 1 / 60);
        check(
          !avoided.returned && avoided.hp === 0 && caster.hp === 164,
          "retreat only dodges",
        );
        vel = v();
        dashing = 0;
        let foe = place(0, 1.4);
        run(foe, 1);
        damage(foe, 10);
        check(foe.hp === 180, "jaws");
        run(foe, 42);
        check(foe.turn === 1 && foe.n.distance(n) * w.r > 1.7, "bite retreat");
        foe = place(1, 7);
        run(foe, 80);
        check(w.list("shot").length === 3, "triple spit");
        foe = place(1, 7);
        run(foe, 46);
        check(w.list("shot").length === 1, "first spit");
        const capAim = unit(sub(capCenter(foe), eye));
        const contact = ray(eye, capAim, 15);
        check(
          contact.obj === foe &&
            sub(contact.p, foe.pos).dot(foe.n) > 0.44 * foe.rad,
          "cap hitbox",
        );
        damage(foe, 10, true);
        run(foe, 36);
        check(
          w.list("shot").length === 1 && foe.hp === 180 && !foe.volley,
          "cap",
        );
        since = 5;
        shield = maxShield();
        foe = place(2, 5);
        run(foe, 54);
        check(foe.stage > 0, "jump");
        damage(foe, 10);
        run(foe, 38);
        check(
          foe.hp === 180 && foe.exposed > 0 && shield === maxShield(),
          "air interrupt",
        );
        foe = place(2, 5);
        run(foe, 91);
        check(shield === maxShield() - 18, "unopposed leap");
        foe = place(3, 5);
        run(foe, 1);
        damage(foe, 10);
        check(foe.hp === 195.5, "front plate");
        const saved = n;
        n = unit(add(n, right, 4 / w.r));
        view();
        run(foe, 92);
        check(!foe.connected && foe.exposed > 0, "charge miss");
        damage(foe, 10);
        check(foe.hp === 179.5, "broken plate");
        n = saved;
        view();
        foe = place(4, 6);
        foe.hp = 90;
        run(foe, 70);
        damage(foe, 10);
        check(foe.hp === 71.5 && w.list("ring").length === 1, "core");
        run(foe, 61);
        check(w.list("ring").length === 2, "second wave");
        foe.timer = foe.exposed = 0;
        run(foe, 70);
        check(w.list("shot").length === 7, "fan");
        foe.timer = foe.exposed = 0;
        run(foe, 70);
        check(w.list("enemy").length === 3, "summon");
        foe.timer = foe.exposed = 0;
        run(foe, 1);
        check(
          foe.pattern === 1 && warning(foe) === "SPORE FAN",
          "long-range adaptation",
        );
        foe.n = unit(add(n, forward, 3 / w.r));
        run(foe, 69);
        check(w.list("shot").length === 14, "commit to announced fan");
        clearImpacts();
        particles = [];
        hit = bonusTime = flash = 0;
        for (const ore of w.list("ore")) ore.kill();
        foe = place(3, 6);
        run(foe, 24);
        point(foe.pos);
      }
      if (cmd === "boss") {
        app.timeScale = 0;
        for (const ore of w.list("ore")) ore.kill();
        spawn("4");
        const boss = w.list("enemy")[0];
        boss.n = unit(add(n, forward, 8 / w.r));
        boss.timer = 1.35;
        for (let j = 0; j < 95; j++) step();
        point(boss.pos);
        check(boss.wind > 0 && boss.buds.length === 2, "crown");
      }
      if (cmd === "break") {
        const boss = w.list("enemy")[0];
        const bud = boss.buds[0];
        for (let j = 0; j < 34 && bud.hp > 0; j++) {
          point(bud.pos);
          fire = true;
          step();
        }
        fire = false;
        point(boss.pos);
        check(
          !bud.hp && boss.exposed > 0 && boss.wind === 0 && boss.hp < boss.max,
          "interrupt",
        );
      }
      if (cmd === "powers") {
        const boss = w.list("enemy")[0];
        damage(boss, 10000);
        check(!w.list("crown").length, "orphan crown");
        for (const id of [3, 4, 5]) worlds[id].done = true;
        shield = 5;
        spawn("00");
        const [a, b] = w.list("enemy");
        for (const [j, foe] of [a, b].entries()) {
          foe.n = unit(add(add(n, forward, 4 / w.r), right, (j * 2) / w.r));
          foe.age = 2;
          foe.place();
        }
        damage(a, 1000);
        check(shield === 9 && b.hp === b.max - 24, "kill powers");
        b.kill();
      }
      if (cmd === "steps") for (let i = 0; i < 14; i++) step();
      if (cmd === "lap") {
        app.timeScale = 0;
        const start = n.clone();
        let south = false;
        keys.add("KeyW");
        for (let i = 0; i < 36000; i++) {
          if (i % 90 === 0) jump = 0.12;
          if (i < 3600) forward = unit(cross(X, n));
          else if (i % 360 === 0)
            forward = unit(flat(Math.abs(n.x) < 0.92 ? X : Z));
          step();
          if (n.dot(start) < -0.9) south = true;
          check(
            Math.abs(n.length() - 1) < 0.0001 &&
              Math.abs(forward.dot(n)) < 0.0001 &&
              Math.abs(forward.length() - 1) < 0.0001 &&
              alt >= 0,
            "gravity",
          );
        }
        keys.clear();
        check(south, "south");
      }
      if (cmd === "partial") {
        app.timeScale = 0;
        ammo[gun] = 5;
      }
      if (cmd === "mid") for (let j = 0; j < 40; j++) step();
      if (cmd === "threat") {
        bonusTime = 0;
        shield = 10;
        const foe = new Item(w, "enemy", unit(add(n, forward, 3.45 / w.r)), 3);
        foe.age = 2;
        foe.hp = foe.max = 180;
        foe.timer = 0;
        for (let j = 0; j < 42; j++) step();
        point(foe.pos);
        check(canCounter(foe.wind), "counter cue");
      }
      if (cmd === "impact") {
        for (let j = 0; j < 8; j++) step();
        const foe = w.list("enemy")[0];
        check(
          foe.hp === 80 &&
            foe.stun > 0 &&
            !foe.wind &&
            dash <= 0 &&
            shield === 22,
          "counter impact",
        );
      }
      if (cmd === "smash") {
        app.timeScale = 0;
        for (let k = 0; k < 18; k++) step();
        check(mined === 1, "dash failed");
      }
      if (cmd === "perfect") {
        walk("pad");
        launch(1);
        while (flight) {
          keys.clear();
          if (gates.length) keys.add(gates[0].lane === 1 ? "KeyD" : "KeyA");
          step();
        }
        keys.clear();
        check(rings === 3 && drive.active === 6, "flight");
        travel(3);
        check(rings === 0, "idle flight");
      }
      if (cmd == "contact") {
        mine = true;
        for (let k = 0; k < 100; k++) step();
        mine = false;
        for (
          let k = 0;
          k < 220 && !w.list("enemy").some((a) => a.pos.distance(eye) < 4.5);
          k++
        )
          step();
        const e = w
          .list("enemy")
          .sort((a, b) => a.pos.distance(eye) - b.pos.distance(eye))[0];
        point(e.pos);
        fire = true;
        step();
        fire = false;
        app.timeScale = 0;
      }
      if (cmd === "practiceFight") {
        for (let k = 0; k < 270 && bounty < 2; k++) fight();
        step();
      }
      if (cmd === "walkToStation") walk("terminal");
      if (cmd === "walkToPad") walk("pad");
      if (cmd == "station") {
        for (let k = 0; k < 270; k++) fight();
        walk("terminal");
        interact();
        check(state == "shop", "shop");
      }
      if (cmd == "flight") {
        walk("pad");
        launch(1);
        keys.add("KeyD");
        for (let k = 0; k < 94; k++) step();
        keys.clear();
      }
      if (cmd == "arena") {
        while (flight) step();
        travel(3);
        point(w.list("heart")[0].pos);
      }
      if (cmd == "defenders") {
        for (let k = 0; k < 196; k++) {
          step();
          if (w.list("enemy").some((e) => e.pos.distance(eye) < 4.4)) break;
        }
        const e = w
          .list("enemy")
          .sort((a, b) => a.pos.distance(eye) - b.pos.distance(eye))[0];
        point(e.pos);
        fire = true;
        step();
        fire = false;
      }
      if (cmd == "loss") {
        mine = true;
        for (let k = 0; k < 5400 && state == "play"; k++) step();
        check(state == "results" && hp == 0, "loss");
        check(
          !!menu.querySelector(".debrief strong") &&
            hitLog.entries.at(-1)!.hp > 0,
          "missing final hit",
        );
      }
      const scenario = /^order:([345]{3}):([012]):(.+)$/.exec(cmd);
      if (scenario) {
        app.timeScale = 0;
        difficulty = +scenario[2];
        seed = scenario[3];
        state = "play";
        clear();
        reset();
      }
      if (cmd == "run" || scenario) {
        mine = true;
        for (let k = 0; k < 100; k++) step();
        mine = false;
        check(mined == 1, "mine");
        for (let k = 0; k < 310; k++) fight();
        for (const id of [
          ...(scenario ? [...scenario[1]].map(Number) : [3, 4, 5]),
          6,
        ]) {
          for (const hop of path(worlds, w.id, id).slice(1)) travel(hop);
          if (!w.heart) continue;
          for (
            let k = 0;
            k < 900 && (w.list("enemy").length || w.list("tendril").length);
            k++
          )
            fight();
          check(!w.list("tendril").length, "tendril");
          walk("heart");
          interact();
          check(battle >= 0, "start");
          for (let k = 0; k < 5400 && !ready(); k++) fight();
          check(ready(), "wave");
          keys.add("KeyE");
          for (let k = 0; k < 400 && !w.done; k++) step();
          keys.clear();
          check(w.done, "harvest");
        }
        if (scenario && difficulty === 2) {
          // Spend the run's earnings at Last Light, using normal station prices.
          walk("terminal");
          interact();
          check(state==="shop","Last Light station");
          function purchase(name:string) {
            const button=Array.from(menu.querySelectorAll("button")).find(b=>b.textContent?.startsWith(name));
            if(button&&!button.disabled)button.click();
          }
          for (const entry of ["Weapon Power","Weapon Power","Cycle Accelerator","Quick Loader","Suit","Armour Plating","Shield Capacitor","Emergency Repair"])
            purchase(entry);
          check(rank[0]>0,"Last Light upgrades");
          play(); // Fixed-step QA has no interactive pointer capture.
        }
        walk("beacon");
        interact();
        check(state === "lift", "winch decision");
        return info();
      }
      if (cmd === "defend") {
        check(battle === 3 && lift && state === "play", "lift not running");
        for (let k = 0; k < 4800 && escape < duration() + 2; k++) fight();
        keys.add("KeyE");
        for (let k = 0; k < 600 && state == "play"; k++) step();
        keys.clear();
        check(state == "ending", "board");
      }
      return info();
    },
  });
}
