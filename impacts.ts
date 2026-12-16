import { shoulder } from "./armour.ts";
import { add, sub, mul, cross, unit, v, tau, type Vec } from "./art";
import { segments, stageAt, mineralColors } from "./fracture.ts";
import { make, type Item } from "./world";
import { playCue, prefs } from "./audio";

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const colors = [0xff6924, 0xb3ff41, 0xff388e, 0xffac4a, 0xff345e];
type Burst = {
  p: Vec;
  n: Vec;
  age: number;
  color: string;
  scale: number;
  vel: Vec[];
  prism?: "strike" | "break";
};
const bursts: Burst[] = [];
const recycled:Vec[][]=[]
function retire(index:number){
 const b=bursts.splice(index,1)[0]
 if(!b.prism&&recycled.length<24)recycled.push(b.vel)
}
let lastImpact = -1;
export function impact(
  p: Vec,
  n: Vec,
  eye: Vec,
  right: Vec,
  weak: boolean,
  stone: boolean,
  electric: boolean,
  time: number,
  fibrous = false,
) {
  const audible = lastImpact !== time;
  lastImpact = time;
  const delta = sub(p, eye);
  if (audible)
    playCue(
      fibrous ? "splinter" : stone ? "stone" : weak ? "weak" : "shell",
      stone ? 0.36 : weak ? 0.8 : 0.6,
      unit(delta).dot(right),
    );
  spray(
    p,
    n,
    fibrous ? "#ff6594" : electric ? "#6cffff" : stone ? "#ffbd82" : weak ? "#ffdc47" : "#ff6839",
    fibrous ? .78 : stone ? 0.58 : weak ? 1.3 : 0.92,
  );
}
function spray(p: Vec, n: Vec, color: string, scale: number) {
  if (bursts.length >= 24) retire(0);
  const vel=recycled.pop()??[]
  const count=prefs["Reduced motion"]?3:Math.ceil([6,9,12,15][prefs.Quality]*scale)
  for(let j=0;j<count;j++){
    const d=vel[j]??v()
    vel[j]=d.set(Math.random()-.5,Math.random()-.5,Math.random()-.5).normalize().mulScalar(scale*(2+Math.random()*5)).addScaled(n,1.5)
  }
  vel.length=count
  bursts.push({ p: p.clone(), n, age: 0, color, scale, vel });
}

type Chip = {
  e: Item["e"];
  world: Item["w"];
  velocity: Vec;
  age: number;
  life: number;
  spin: number;
  bounced: boolean;
};
const chips: Chip[] = [];
export const chipCount = () => chips.length;
export function fractureOre(
  o: Item,
  previous: number,
  contact: Vec,
  eye: Vec,
  right: Vec,
  first: boolean,
  pieces: number[],
) {
  const from = stageAt(previous, o.max),
    to = stageAt(o.hp, o.max);
  const broken = to === 5;
  const color = "#" + mineralColors[o.i].toString(16);
  const split=pieces.length>0
  if (first || split) {
    playCue(
      split ? "fracture" : "crystal",
      broken ? 0.88 : split ? .52 : 0.28,
      unit(sub(o.pos, eye)).dot(right),
      1 + 0.055 * to + 0.065 * o.i,
    );
    if (prefs["Reduced motion"])
      spray(broken ? o.pos : contact, o.n, color, 0.34);
    else {
      const count =
        (broken ? 68 : split ? 24 : from === to ? 10 : 16) / (prefs.Quality === 0 ? 2 : 1);
      const vel = Array.from({ length: count }, (_, i) => {
        const angle = i * 2.4 + Math.random() * 0.35;
        const out = add(
          mul(right, Math.cos(angle)),
          cross(right, unit(sub(o.pos, eye))),
          Math.sin(angle),
        );
        const drift = add(out, unit(sub(eye, o.pos)), Math.random() - 0.45);
        return add(
          mul(drift, (broken ? 10 : 5) * (0.25 + Math.random())),
          o.n,
          broken ? 2.2 : 0.85,
        );
      });
      if (bursts.length >= 24) retire(0);
      bursts.push({
        p: (broken ? o.pos : contact).clone(),
        n: o.n,
        color,
        age: 0,
        scale: broken ? 1.5 : split ? .78 : .38,
        vel,
        prism: broken ? "break" : "strike",
      });
    }
  }
  if (!split || prefs["Reduced motion"]) return;
  const rotation = o.e.getRotation();
  for (const [index, part] of segments.entries()) {
    if (!pieces.includes(part.shard)) continue;
    if (chips.length >= 48) chips.shift()!.e.destroy();
    const e = make("chip", index * 3 + o.i, o.w.root);
    const pivot = rotation.transformVector(
      mul(add(v(...part.base), v(...part.end)), 0.5),
    );
    e.setPosition(add(o.e.getPosition(), pivot));
    e.setRotation(rotation);
    const angle = index * 2.4;
    const outward = unit(
      add(
        add(pivot, o.n, -pivot.dot(o.n)),
        rotation.transformVector(v(Math.cos(angle), 0, Math.sin(angle))),
        0.27,
      ),
    );
    chips.push({
      e,
      world: o.w,
      velocity: add(
        mul(outward, 1.7 + Math.random() * 2.4),
        o.n,
        1.6 + Math.random() * 3.25,
      ),
      age: 0,
      life: 1.17 + Math.random() * 0.11,
      spin: (index % 2 ? -1 : 1) * (200 + Math.random() * 330),
      bounced: false,
    });
  }
}
export function shedPlate(o: Item, slot: number, eye: Vec, right: Vec) {
  const pose = o.e.getWorldTransform();
  const p = pose.transformPoint(v(...shoulder(o.i, slot)));
  const sign = slot ? 1 : -1;
  const out = unit(pose.transformVector(v(sign, 0.32, 0.24)));
  spray(p, o.n, "#36ffdc", 0.82);
  playCue("splinter", 0.76, unit(sub(p, eye)).dot(right), 1.18 - o.i * 0.09);
  if (prefs["Reduced motion"]) return;
  if (chips.length >= 48) chips.shift()!.e.destroy();
  const e = make("carapace", o.i + slot * 5, o.w.root);
  e.setPosition(p);
  e.setRotation(o.e.getRotation());
  chips.push({
    e,
    world: o.w,
    velocity: add(mul(out, 3.9), o.n, 2.65),
    spin: sign * 445,
    age: 0,
    life: 0.94,
    bounced: false,
  });
}
function tickChips(dt: number) {
  for (let i = chips.length - 1; i >= 0; i--) {
    const chip = chips[i],
      { e, velocity, world, spin } = chip;
    chip.age += dt;
    if (chip.age >= chip.life || prefs["Reduced motion"]) {
      e.destroy();
      chips.splice(i, 1);
      continue;
    }
    const p = e.getPosition().clone(),
      delta = sub(p, world.c),
      normal = unit(delta);
    velocity.addScaled(normal, -16 * dt);
    const scale = clamp((chip.life - chip.age) * 3.1);
    const height = delta.length() - world.height(normal) - 0.14 * scale;
    if (height < 0 && velocity.dot(normal) < 0) {
      p.addScaled(normal, -height);
      velocity
        .addScaled(normal, -velocity.dot(normal) * (chip.bounced ? 1 : 1.48))
        .mulScalar(0.68);
      chip.spin *= 0.65;
      chip.bounced = true;
    }
    e.setPosition(add(p, velocity, dt));
    e.rotateLocal(spin * dt, spin * dt * 0.43, dt * 110);
    e.setLocalScale(scale, scale, scale);
  }
}

// Only visual ownership survives the lethal hit. AI, collision, drops and
// encounter completion all see a dead enemy on the original simulation tick.
class Collapse {
  age = 0;
  split = false;
  parts: { e: Item["e"]; velocity: Vec; spin: number }[] = [];
  base: Vec;
  dir: Vec;
  roll: number;
  duration: number;
  constructor(
    public foe: Item,
    eye: Vec,
    right: Vec,
  ) {
    foe.hp = 0;
    this.base = foe.e.getPosition().clone();
    const away = sub(foe.pos, eye);
    this.dir = unit(add(away, foe.n, -away.dot(foe.n)));
    this.roll = away.dot(right) > 0 ? 1 : -1;
    this.duration = [0.54, 0.65, 0.59, 0.78, 1][foe.i];
    playCue(
      foe.i >= 3 ? "heavy" : "shatter",
      0.97 / (1 + away.length() * 0.024),
      unit(away).dot(right),
      [1.1, 1.23, 0.93, 0.88, 0.74][foe.i],
    );
  }
  update(dt: number) {
    const o = this.foe,
      t = (this.age += dt) / this.duration,
      r = o.rad;
    if (t >= 1) {
      this.dispose();
      return false;
    }
    const strength = prefs["Reduced motion"] ? 0.16 : 1;
    const spring = 1 - Math.pow(1 - clamp(t * 3), 3);
    const fall = clamp((t - 0.22) / 0.55);
    const center = add(
      this.base,
      this.dir,
      r * strength * (spring * 0.7 + t * 0.5),
    );
    const lift =
      r * strength * (0.58 * Math.sin(Math.PI * clamp(t * 1.6)) - 0.18 * fall);
    o.e.setPosition(add(center, o.n, lift));
    o.e.lookAt(add(o.e.getPosition(), this.dir), o.n);
    o.e.rotateLocal(
      strength * (spring * 34 - fall * 61),
      0,
      strength * this.roll * fall * 74,
    );
    o.pose.set([spring * strength, 0, 0, 0]);
    o.gait.set([0, 0, spring, (1 - spring) * 0.65 * strength]);
    const scale = 1 + 0.12 * spring - 0.38 * fall;
    o.e.setLocalScale(scale, scale * (1 - 0.6 * fall), scale);
    o.wing?.render!.meshInstances[0].setParameter("rupture",clamp((t-.12)/.65));
    o.e.render!.meshInstances[0].setParameter(
      "rupture",
      clamp((t - 0.16) / 0.75),
    );
    if (t > 0.23 && !this.split) {
      this.split = true;
      const axis = unit(cross(o.n, this.dir));
      const p = add(center, o.n, r + lift);
      spray(p, o.n, "#" + colors[o.i].toString(16), 1.4);
      if (!prefs["Reduced motion"]) {
        const count = o.i >= 3 ? 10 : 6;
        for (let j = 0; j < count; j++) {
          const a = (tau * j) / count;
          const d = add(mul(axis, Math.cos(a)), this.dir, Math.sin(a));
          const e = make("flake", colors[o.i], o.w.root);
          e.setPosition(add(p, d, r * 0.44));
          this.parts.push({
            e,
            velocity: add(
              mul(d, 2 + Math.random() * 2),
              o.n,
              1 + Math.random() * 3,
            ),
            spin: 180 + Math.random() * 460,
          });
        }
      }
    }
    for (const { e, velocity, spin } of this.parts) {
      velocity.addScaled(o.n, -17 * dt);
      e.setPosition(add(e.getPosition(), velocity, dt));
      e.rotateLocal(spin * dt, spin * dt * 0.4, dt * 90);
      const s = r * clamp((1 - t) * 2.7);
      e.setLocalScale(s, s, s);
    }
    return true;
  }
  dispose() {
    this.foe.e.destroy();
    for (const part of this.parts) part.e.destroy();
  }
}
let bodies: Collapse[] = [];
export function collapse(o: Item, eye: Vec, right: Vec) {
  if (bodies.length >= 8) bodies.shift()!.dispose();
  bodies.push(new Collapse(o, eye, right));
}
export function clearImpacts() {
  for (const b of bodies) b.dispose();
  bodies = [];
  for (const chip of chips) chip.e.destroy();
  chips.length = 0;
  bursts.length = 0;
  lastImpact = -1;
}
export const prismCount = () => bursts.filter((b) => b.prism).length;
const lightTime = (b: Burst) => (b.prism === "break" ? 0.39 : 0.13);
export function tickImpacts(dt: number) {
  tickChips(dt);
  bodies = bodies.filter((b) => b.update(dt));
  for (let j = bursts.length - 1; j >= 0; j--)
    if ((bursts[j].age += dt) > (bursts[j].prism === "break" ? 1 : 0.32))
      retire(j);
}
export const impactCounts = () => [
  bodies.length,
  bursts.length,
  bodies.reduce((sum, b) => sum + b.parts.length, 0),
];
export function impactLights() {
  if (prefs["Reduced motion"]||!prefs.Flashes) return [];
  return bursts
    .filter((b) => b.age < lightTime(b))
    .slice(-3)
    .map((b) => {
      const c = parseInt(b.color.slice(1), 16);
      return {
        p: b.p,
        r: b.prism ? 0 : b.scale * (1 - b.age / lightTime(b)) * 1.85,
        c: [c >> 16, (c >> 8) & 255, c & 255].map(
          (x) => ((1 - b.age / lightTime(b)) * x) / 85,
        ),
      };
    });
}
export function drawImpacts(
  ctx: CanvasRenderingContext2D,
  eye: Vec,
  aim: Vec,
  project: (p: Vec) => Vec,
) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const b of bursts) {
    const { p, n, age, color, scale, vel } = b;
    if (b.prism) {
      drawPrism(ctx, b, eye, aim, project);
      continue;
    }
    const delta = sub(p, eye);
    if (delta.dot(aim) < 0.45) continue;
    const point = project(p),
      fade = 1 - age / 0.32;
    const size = Math.min(
      Math.min(96,ctx.canvas.height*.106),
      (ctx.canvas.height * scale * 0.38) / delta.length(),
    );
    if (prefs.Flashes && !prefs["Reduced motion"] && age < 0.13) {
      ctx.globalAlpha = 0.9 * (1 - age / 0.13);
      const g = ctx.createRadialGradient(
        point.x,
        point.y,
        0,
        point.x,
        point.y,
        size,
      );
      g.addColorStop(0, "#ffffeb");
      g.addColorStop(0.26, color);
      g.addColorStop(1, "transparent");
      ctx.fillStyle = g;
      ctx.fillRect(point.x - size, point.y - size, size * 2, size * 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.arc(point.x, point.y, size * (0.22 + age * 6), 0, tau);
      ctx.stroke();
    }
    if(!prefs["Reduced motion"]&&age>.045){
      ctx.save();ctx.globalCompositeOperation="source-over";ctx.globalAlpha=.22*fade*fade
      const drift=project(add(p,n,.69*age)),radius=size*(.32+age*1.86)
      const fog=ctx.createRadialGradient(drift.x,drift.y,0,drift.x,drift.y,radius)
      fog.addColorStop(0,"#c08575");fog.addColorStop(.51,"#914856");fog.addColorStop(1,"transparent")
      ctx.fillStyle=fog;ctx.fillRect(drift.x-radius,drift.y-radius,2*radius,2*radius);ctx.restore()
    }
    ctx.globalAlpha = fade;
    for (const d of vel) {
      const at = (t: number) =>
        add(add(p, d, (1 - Math.exp(-4 * t)) * 0.25), n, -4 * t * t);
      const head = at(age + 0.026);
      if (sub(head, eye).dot(aim) < 0.25) continue;
      const a = project(head),
        b = project(at(Math.max(0, age - 0.03 * fade)));
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1 + fade * 2;
      ctx.stroke();
      ctx.strokeStyle = "#fffbe2";
      ctx.lineWidth = fade;
      ctx.stroke();
    }
  }
  ctx.restore();
}

// World-space flight, screen-space glints. No additional meshes or lights
// per fleck. Older flecks fall back towards the local surface normal.
function drawPrism(
  ctx: CanvasRenderingContext2D,
  b: Burst,
  eye: Vec,
  aim: Vec,
  project: (p: Vec) => Vec,
) {
  const { p, n, age: t, color, vel } = b;
  const depth = sub(p, eye).dot(aim);
  if (depth < 0.35) return;
  const big = b.prism === "break";
  const h = ctx.canvas.height;
  const unitPx = Math.min(0.46, 0.64 / depth) * h;
  const { x, y } = project(p);
  const glow = clamp(1 - t / (big ? 0.5 : 0.14));
  const accent = color === "#ffb449" ? "#ff507a" : "#9872ff";
  if (glow > 0) {
    ctx.save();
    ctx.translate(x, y);
    const r = unitPx * (big ? 0.52 + 1.2 * t : 0.18 + 0.55 * t);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, "#fffdf2");
    g.addColorStop(0.2, color);
    g.addColorStop(0.65, color + "50");
    g.addColorStop(1, accent + "00");
    ctx.fillStyle = g;
    ctx.globalAlpha = 0.84 * glow * glow;
    ctx.fillRect(-r, -r, 2 * r, 2 * r);
    if (big) {
      const wave = unitPx * (0.18 + 1.37 * (1 - glow * glow * glow));
      for (let i = 0; i < 2; i++) {
        ctx.globalAlpha = glow * glow;
        ctx.lineWidth = ((i ? 1 : 3) * h) / 650;
        ctx.strokeStyle = i ? accent : color;
        ctx.beginPath();
        ctx.ellipse(
          0,
          0,
          wave * (1 + 0.04 * i),
          wave * (0.38 + 0.07 * i),
          -0.28,
          0,
          tau,
        );
        ctx.stroke();
      }
    }
    ctx.globalAlpha = glow;
    ctx.scale(2.3, 0.055);
    ctx.fillRect(-r, -r, 2 * r, 2 * r);
    ctx.restore();
  }
  vel.forEach((d, i) => {
    const life = (big ? 1 : 0.32) * (0.54 + (0.46 * ((i * 17) % 23)) / 22);
    if (t >= life) return;
    const fade = 1 - t / life;
    const at = (s: number) =>
      add(add(p, d, (1 - Math.exp(-3 * s)) / 3), n, -4 * s * s);
    const head = at(t + 0.012),
      tail = at(Math.max(0, t - 0.048 * fade));
    if (sub(head, eye).dot(aim) < 0.28 || sub(tail, eye).dot(aim) < 0.28)
      return;
    const a = project(head),
      z = project(tail);
    const twinkle = Math.pow(Math.cos(13 * t + i * 1.7), 8);
    const r = Math.max(
      0.7,
      unitPx * (big ? 0.028 : 0.016) * Math.sqrt(fade) * (0.65 + twinkle),
    );
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(Math.atan2(z.y - a.y, z.x - a.x));
    ctx.globalAlpha = fade * 0.69;
    ctx.fillStyle = i % 4 === 0 ? accent : color;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.65);
    ctx.lineTo(Math.hypot(z.y - a.y, z.x - a.x), 0);
    ctx.lineTo(0, r * 0.65);
    ctx.fill();
    ctx.rotate(t * 8 + i);
    ctx.globalAlpha = Math.sqrt(fade);
    ctx.beginPath();
    ctx.moveTo(-r * 1.8, 0);
    ctx.lineTo(0, -r * 0.7);
    ctx.lineTo(r * 1.8, 0);
    ctx.lineTo(0, r * 0.7);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillRect(-r, -0.22 * r, 2 * r, 0.44 * r);
    if (twinkle > 0.35) {
      ctx.globalAlpha = fade * twinkle;
      ctx.fillRect(-0.5, -3 * r, 1, 6 * r);
      ctx.fillRect(-4 * r, -0.5, 8 * r, 1);
    }
    ctx.restore();
  });
}
