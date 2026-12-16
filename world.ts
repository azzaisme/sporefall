import { realm } from "./outer.ts";
import { formation } from "./biomes";
import {Mantle,type Bundle} from "./mycelium.ts"
import {Deposit} from "./shards.ts"
import {Grove} from "./grove"
import {shadowAtlas} from "./strata"
import { canopy } from "./canopy.ts";
import { behindPlanet } from "./visibility.ts";
import * as pc from "playcanvas";
import {
  cluster,ink,cyan,gold,lodMaterial,Shape,
  contactMap,
  entity,
  model,
  mushroom,
  up,
  X,
  Z,
  v,
  rotation,
  mul,
  add,
  unit,
  cross,
  colors,
  caps,
  pink,
  tau,
  type Vec,
} from "./art";
import { belt, random } from "./rules.ts";
const cache = new Map<string, pc.Mesh>();
export function make(t: string, i = 0, parent?: pc.Entity) {
  const e=entity(cachedMesh(t,i),parent,t)
  if(t==="ship")make("exhaust",0,e)
  return e
}
export function cachedMesh(t: string, i: number) {
  let key = t + i;
  if (!cache.has(key)) {
    let m = model(t, i);
    if(t==="wing"||t==="remoteEnemy"||t==="enemy"&&i>=100)m.aabb.halfExtents.add(v(.47,.64,.42))
    m.incRefCount();
    cache.set(key, m);
  }
  return cache.get(key)!;
}
export class Item {
  furious=false;
  marks:Vec[]=[];
  bloomTime=0; bloomCount=0;
  strain=0; expedition=false;
  owner?: Item;
  returned = false;
  attempted = false;
  buds: Item[] = [];
  distantBody=false;
  wing?:pc.Entity;
  feet = new Float32Array(8);
  gait = new Float32Array(4);
  pose = new Float32Array(4);
  reactionSide = 0;
  recoil = 0;
  broken = 0;
  wear = [0, 0];
  trailHP = 0;
  lastDamage = -1;
  recovery = 0;
  stun = 0;
  flank = 1;
  volley = 0;
  follow = 0;
  exposed = 0;
  interrupted = false;
  heading = v();
  connected = false;
  opening = false;
  slot = "";
  e: pc.Entity;
  pos: Vec;
  hp: number;
  max: number;
  rad: number;
  stemHeight = 0;
  detour = 0;
  age = 0;
  timer = 0;
  wind = 0;
  turn = 0;
  pattern = 0;
  script = false;
  goal = v();
  vel = v();
  stage = 0;
  scale = 1;
  deposit?: Deposit
  inReach = false
  groundedAt = -1
  magnet = false;
  mult = 1;
  last = v();
  stuck = 0;
  constructor(
    public w: World,
    public t: string,
    public n: Vec,
    public i = 0,
  ) {
    this.hp = this.max =
      t == "ore"
        ? [40, 72, 110][i]
        : t == "tendril"
          ? 90
          : t == "node"
            ? 60
            : t == "pod"
              ? 22
              : Infinity;
    this.rad =
      t == "enemy"
        ? [0.65, 0.79, 0.74, 1.07, 1.52][i]
        : t == "rock"
          ? 1.54
          : t == "ore"
            ? 0.84
            : 0.7;
    this.e = make(
      t == "pool" ? "ring" : t,
      t == "pool"
        ? 0xb0ff37
        : ["enemy", "ore", "orb", "shot", "ring", "spike","part"].includes(t)
          ? i
          : 0,
      w.actors,
    );
    if(t==="ore"){
      this.deposit=new Deposit(i)
      this.e.render!.meshInstances[0].setParameter("mineralWear[0]",this.deposit.wear)
    }
    if(t==="rock")this.e.render!.meshInstances[0].setParameter("bakedCenter",[w.c.x,w.c.y,w.c.z,1])
    if (t === "enemy") {
      const mesh = this.e.render!.meshInstances[0];
      mesh.setParameter("gait", this.gait);mesh.setParameter("feet[0]",this.feet);
      mesh.setParameter("pose", this.pose);
    }
    this.pos = v();
    this.place();
    w.items.push(this);
  }
  place(y = 0) {
    let base = this.w.point(this.n, y);
    this.e.setPosition(base);
    this.e.setRotation(rotation(this.n));
    this.pos = add(
      base,
      this.n,
      this.t == "enemy"
        ? [0.52, 1, 0.68, 0.85, 1.33][this.i]
        : this.t == "rock"
          ? 0.62
          : this.t == "loot" || this.t == "heal"
            ? 0
            : 1,
    );
  }
  kill() {
    for (const bud of this.buds) if (bud.hp > 0) bud.kill();
    this.hp = 0;
    this.e.destroy();
  }
}
// Reuse the same vertex streams and transforms that draw the instanced stone.
const stoneMeshes=new WeakMap<pc.Mesh,{p:number[],indices:number[],uv:number[]}>()
function stone(mesh:pc.Mesh){
  let shape=stoneMeshes.get(mesh)
  if(!shape){
    shape={p:[],indices:[],uv:[]}
    mesh.getPositions(shape.p); mesh.getIndices(shape.indices); mesh.getUvs(0,shape.uv)
    stoneMeshes.set(mesh,shape)
  }
  return shape
}
export class World {
  private hyphae:{bundle:Bundle,mi?:pc.MeshInstance,lastVisible:number}[]=[]
  // All streamed cords share the planet transform. A change in camera
  // distance only changes mesh residency, never the scene hierarchy.
  private readonly surfaceLayer=pc.Application.getApplication()!.scene.layers.getLayerById(pc.LAYERID_WORLD)!
  private readonly resident:pc.MeshInstance[]=[]
  private unloadHyphae(){
    if(!this.resident.length)return
    this.surfaceLayer.removeMeshInstances(this.resident,true)
    for(const mi of this.resident)mi.destroy()
    this.resident.length=0
    for(const cell of this.hyphae)cell.mi=undefined
  }
  private batches: pc.MeshInstance[] = [];
  private shelves:pc.MeshInstance[]=[]
  private grove=new Grove()
  private transitioning=false
  private shadow!:pc.Texture
  private terrain!:pc.MeshInstance
  private fine!:pc.Mesh
  private medium!:pc.Mesh
  show(camera: Vec,quality:number,view:pc.Entity) {
    const distance=camera.distance(this.c)
    const coverage=Math.min(1,Math.max(0,(distance-58)/18))
    const overlap=coverage>0&&coverage<1
    if(overlap||this.transitioning){
      this.far.render!.meshInstances[0].setParameter("lodFade",overlap?-coverage:0)
      for(const mi of this.batches){
        if(overlap!==this.transitioning)mi.material=lodMaterial(overlap)
        mi.setParameter("lodFade",overlap?coverage:0)
      }
    }
    this.transitioning=overlap
    this.root.enabled=coverage<1
    this.far.enabled=coverage>0
    if(!this.root.enabled)return this.unloadHyphae()
    const near=distance-this.r<[4,9,15,24][quality]+(this.terrain.mesh===this.fine?2:0)
    this.terrain.mesh=near?this.fine:this.medium
    this.grove.show(camera,quality,this.c,this.r,view.forward,view.right,view.up,view.camera!.fov,view.camera!.aspectRatio)
    const now=performance.now()
    for(const cell of this.hyphae){
      const {center,extent}=cell.bundle
      const visible=center.distance(camera)<[5,9,14,19][quality]+extent.length()+(cell.mi?.visible?.7:0)&&!behindPlanet(camera,this.c,this.r-.72,center,extent)
      if(visible)cell.lastVisible=now
      // Keep recently seen mesh buffers for turns, then release them even
      // when the player stays on one planet for the entire run.
      if(!visible&&cell.mi&&now-cell.lastVisible>5000){
        this.surfaceLayer.removeMeshInstances([cell.mi],true)
        this.resident.splice(this.resident.indexOf(cell.mi),1)
        cell.mi.destroy()
        cell.mi=undefined
      }
      if(visible&&!cell.mi){
        const patch=cell.bundle.mesh(this.c)
        if(!patch.indices.length)continue
        const mesh=Object.assign(new Shape(),patch).mesh()
        const mi=new pc.MeshInstance(mesh,lodMaterial(false),this.root)
        mi.castShadows=false
        mi.setParameter("shadowTile",this.shadow)
        mi.setParameter("bakedCenter",[this.c.x,this.c.y,this.c.z,1])
        this.surfaceLayer.addMeshInstances([mi],true)
        this.resident.push(mi)
        cell.mi=mi
      }
      if(cell.mi)cell.mi.visible=visible
    }
    for(const shelf of this.shelves){
      const b=shelf.aabb
      shelf.visible=b.center.distance(camera)<[4,8,13,18][quality]+b.halfExtents.length()+(shelf.visible?.8:0)&&!behindPlanet(camera,this.c,this.r-.72,b.center,b.halfExtents)
    }
    for (const batch of this.batches) {
      const bounds = batch.aabb;
      batch.visible = !behindPlanet(
        camera,
        this.c,
        this.r - 0.72,
        bounds.center,
        bounds.halfExtents,
      );
    }
  }
  actors = new pc.Entity();
  private readonly initial: {
    t: string;
    n: Vec;
    i: number;
    rad: number;
    stemHeight: number;
  }[];
  private readonly initialAlarm: number;
  private readonly restartRandom: () => () => number;
  // Keep the procedural scenery, contact textures and far meshes for a retry.
  // Replace the entire actor subtree, including any transient encounter objects.
  restart() {
    this.actors.destroy();
    this.actors = new pc.Entity();
    this.root.addChild(this.actors);
    this.items = [];
    this.paid.clear();
    this.severed = [];
    this.guardianDelay=0;
    this.cleared=this.done = this.visited = false;
    this.alarm = this.initialAlarm;
    this.budget = this.quiet = 0;
    this.wait = 2;
    this.rng = this.restartRandom();
    for (const { t, n, i, rad, stemHeight } of this.initial) {
      const item = new Item(this, t, n.clone(), i);
      if(t==="rock")item.e.render!.meshInstances[0].setParameter("shadowTile",this.shadow)
      item.rad = rad;
      item.stemHeight = stemHeight;
      if (t === "trunk") item.e.enabled = false;
    }
  }
  paid = new Set<string>();
  severed: number[] = [];
  far: pc.Entity;
  root = new pc.Entity();
  items: Item[] = [];
  guardianDelay=0;
  cleared=false;
  visited = false;
  done = false;
  alarm: number;
  budget = 0;
  quiet = 0;
  wait = 2;
  rng: () => number;
  phase: number;
  links: number[];
  c: Vec;
  r: number;
  constructor(
    public id: number,
    data: ReturnType<typeof belt>[number],
    seed: string,
    parent: pc.Entity,
    shadowSize=1024,
  ) {
    parent.addChild(this.root);
    this.root.addChild(this.actors);
    this.c = v(data.x, data.y, data.z);
    this.r = data.r;
    this.links = data.links;
    const rand = random(seed + "world" + id);
    this.phase = rand() * 6;
    this.alarm = !id ? 0 : this.heart ? 20 : 10;
    const low = new Shape(),
      g = new Shape(this.c),
      pt = (j: number, k: number) => {
        let a = (tau * (j + (k % 2) * 0.5)) / 72,
          b = (k * Math.PI) / 38;
        return v(
          Math.cos(a) * Math.sin(b),
          Math.cos(b),
          Math.sin(a) * Math.sin(b),
        );
      };
    const normal=(n:Vec)=>{
      const x=unit(cross(n,Math.abs(n.y)>.9?X:up)),z=cross(n,x)
      const tangent=(d:Vec)=>this.point(unit(add(n,d,.003))).sub(this.point(unit(add(n,d,-.003))))
      return unit(cross(tangent(x),tangent(z)))
    }
    // Retain the original shadow proxy and seeded placement stream.
    const proxy=new Shape()
    proxy.kind=8
    low.kind = 1;
    for (let k = 0; k < 38; k++)
      for (let j = 0; j < 72; j++) {
        let a = pt(j, k),
          b = pt(j + 1, k),
          c = pt(j + 1, k + 1),
          d = pt(j, k + 1);
        for (let [x, y, z] of [
          [a, b, c],
          [c, d, a],
        ])
          proxy.tri(
            this.point(x),
            this.point(y),
            this.point(z),
            x,
            colors[id],
            0,
            0.93 + rand() * 0.06,
            [normal(x),normal(y),normal(z)],
            true,
          );
      }
    for (let k = 0; k < 38; k += 2)
      for (let j = 0; j < 72; j += 3) {
        let a = pt(j, k),
          b = pt(j + 3, k),
          c = pt(j + 3, k + 2),
          d = pt(j, k + 2);
        for (let [x, y, z] of [
          [a, b, c],
          [c, d, a],
        ])
          low.tri(
            this.point(x),
            this.point(y),
            this.point(z),
            x,
            colors[id],
            0,
            0.8 + Math.abs(x.z) * 0.18,
            undefined,
            true,
          );
      }
    g.kind = 1;
    const shade = new Uint8Array(256 * 256 * 4);
    const footprint = (q: Vec, radius: number) => {
      const p = this.point(q).sub(this.c),
        cx = 128 + (p.x * 256) / 24,
        cz = 128 + (p.z * 256) / 24,
        span = radius * 16;
      for (
        let z = Math.max(0, Math.floor(cz - span));
        z <= Math.min(255, cz + span);
        z++
      )
        for (
          let x = Math.max(0, Math.floor(cx - span));
          x <= Math.min(255, cx + span);
          x++
        ) {
          const d = ((x + 0.5 - cx) ** 2 + (z + 0.5 - cz) ** 2) / (span * span);
          if (d >= 1) continue;
          const i = (z * 256 + x) * 4;
          shade[i] = Math.min(205, shade[i] + 198 * (1 - d) ** 2);
        }
    };
    const local = (x: number, z: number) => unit(v(x, this.r, z));
    new Item(this, "pad", local(5, -6));
    if (!this.heart) new Item(this, "terminal", local(-5, -1));
    if (id == 6) new Item(this, "beacon", local(0, -8));
    if (this.heart) {
      let n = local(0, -10);
      new Item(this, "heart", n);
      for (let s of [-1, 1]) {
        let q = local(4 * s, -9);
        new Item(this, "tendril", q);
        g.tube(
          this.point(n, 0.24),
          this.point(q, 0.68),
          0.18,
          0.1,
          0x491534,
          0.05,
        );
      }
    }
    new Item(this, "ore", local(id>=9?-3.2:this.heart ? -3.55 : id===7? -1.63:id===8? 2.6:-0.29, id>=9?-3.1:id>=7?-5.32:-3.74));
    new Item(this, "ore", local(id===8?-4.9:3.36, id>=7?-9.8:-4.62));
    const sphere = () => {
      let z = rand() * 2 - 1,
        a = tau * rand(),
        b = Math.sqrt(1 - z * z);
      return v(b * Math.cos(a), z, b * Math.sin(a));
    };
    const spot = (gap: number) => {
      for (let i = 0; i < 200; i++) {
        let n = sphere();
        if (
          n.y < 0.82 &&
          this.items.every((t) => t.n.distance(n) * this.r > gap + t.rad)
        )
          return n;
      }
      return sphere();
    };
    let counts = !id
      ? [6, 2, 0]
      : id == 6
        ? [4, 2, 0]
        : this.heart
          ? [6, 3, 1]
          : [8, 4, 1];
    counts.forEach((m, i) => {
      for (let j = i ? 0 : 2; j < m; j++) new Item(this, "ore", spot(2), i);
    });
    for (let [t, count] of [
      ["rock", id && id != 6 ? 12 : 8],
      ["node", this.heart ? 3 : id ? 2 : 0],
      ["pod", id == 0 ? 2 : id == 6 ? 3 : 5],
    ] as const)
      for (let j = 0; j < count; j++) new Item(this, t, spot(2.4));
    const zone=realm(id);
    if(id===7||id===8){
      const salt=id===7
      for(const rock of this.list("rock")){
        const at=(h:number)=>this.point(rock.n,h)
        const count=salt?9:5
        for(let j=0;j<count;j++){
          const y=.66+j*(salt?.14:.25),r=(salt?.88:.72)-.034*j
          g.tube(at(y),at(y+.13),r,r*.77,salt?0xc6dfdb:0x3e2731,.02,6)
          g.tube(at(y+.13),at(y+.25),r*.69,r*.63,salt?0x409786:0xff521a,salt?.14:1.12,6)
        }
      }
    }
    if(id===7||id===8){
      // A pair of salt spires or a broken line of vents frames the distant horizon.
      for(let j=-2;j<=2;j++){
        const salt=id===7
        const q=local(j*3.37+(salt?1:-1),-16.3+Math.abs(j)*.71)
        if(this.items.some(a=>a.n.distance(q)*this.r<a.rad+1.55))continue
        const h=salt?6.4+2.5*Math.sin(3.5*j):4.4-1.26*Math.cos(j*4)
        const trunk=new Item(this,"trunk",q)
        trunk.stemHeight=h;trunk.rad=.69;trunk.e.enabled=false
        const at=(u:number)=>this.point(q,u*h)
        for(let k=0;k<10;k++){
          const width=salt?.79-.053*k:1.07-.062*k
          g.tube(at(k/10-.02),at(k/10+.08),width,width*.86,salt?0xa1c7ba:0x38202c,.025,6)
          g.tube(at(k/10+.08),at(k/10+.1),width*.84,width*.85,salt?0x35dcaa:0xff6021,.52+k*.049,6)
        }
        if(!salt)for(let k=0;k<4;k++)g.orb(add(at(1.05+k*.045),v(Math.sin(k+j)*.2,0)),.063,.112,0xff912b,1.28,6)
      }
    }
    let garden = random(seed + "garden" + id);
    for (let [x, z, h] of (zone?.grove as readonly (readonly number[])[]|undefined) ?? [
      [-3.57, -5.38, id === 0 ? 4.52 : 4.11],
      [-5.8, -8, 3.2],
      [-2.8, -7.2, id === 0 ? 2.65 : 3.07],
      [this.heart ? -2.2 : -3.01, -3.62, 2.1],
      [7.4, -8, 3.3],
      [3.6, 13, 5],
      [-3, 14, 3.8],
    ]) {
      if(id===7){h*=.61;z-=1.5}
      if(id===8){x=-x;h*=1.21;z-=2.3}
      let n = local(x, z);
      footprint(n, 0.18 * h);
      const base = this.point(n);
      canopy(shade, base.x - this.c.x, base.z - this.c.z, h);
      if(zone){
        formation(g,base,n,h,id);
        formation(low,base,n,h,id,true);
      }else this.grove.plant(base,n,h,id);
      let trunk = new Item(this, "trunk", n);
      trunk.stemHeight = h;
      trunk.rad = (zone?.13:.09) * h;
      trunk.e.enabled = false;
    }
    // Light-catching scree, fissures and layered shelves framing the approach.
    g.kind = 1;
    for (let j = 0; j < 58; j++) {
      let side = j % 2 ? 1 : -1,
        z = -1.1 - garden() * 11,
        xx = side * (1.82 + garden() * 2.9 + Math.abs(z) * 0.27);
      let q = local(xx, z),
        r = 0.14 + garden() ** 2 * (side < 0 ? 0.98 : 0.62);
      footprint(q, r);
      g.boulder(
        this.point(q, -0.075),
        r,
        r * (0.52 + garden() * 0.9),
        j % 3 ? 0x49384f : 0x352b43,
        j * 0.93,
      );
    }
    for (let j = 0; j < 215; j++) {
      let q = local((garden() - 0.5) * 15, -garden() * 11),
        r = 0.019 + garden() ** 3 * 0.11;
      footprint(q, r + 0.04);
      g.orb(
        this.point(q, 0.026),
        r,
        r * 0.63,
        j % 2 ? 0x4b3744 : 0x29253a,
        0,
        4,
      );
    }
    // Surface growth no longer consumes positions in the garden stream.
    for(let k=0;k<20;k++)garden()
    g.kind=2
    // Scatter luminous ferns and tiny fruiting bodies in rosettes.
    for (let j = 0; j < 34; j++) {
      let side = j % 2 ? 1 : -1,
        z = -1.6 - garden() * 8.6,
        xx = side * (1.54 + garden() * 2.8 + 0.14 * Math.abs(z)),
        q = local(xx, z);
      for (let k = 0; k < 14; k++) {
        let base = this.point(q, 0.025),
          ang = k * 2.4,
          tangent = v(Math.sin(ang), 0, Math.cos(ang)),
          len = 0.11 + garden() * 0.39;
        base.addScaled(tangent, garden() * 0.22);
        let tip = add(add(base, q, len), tangent, len * garden() * 0.97),
          mid = add(v().lerp(base, tip, 0.46), q, 0.058);
        let color = zone ? zone.hue : side > 0 ? 0x2effea : 0xfa37b6;
        if (k % 4 == 1) {
          g.tube(base, tip, 0.009, 0.007, color, 0.68, 3);
          g.orb(
            tip,
            0.016 + 0.023 * garden(),
            0.018,
            side > 0 ? 0xb0fffd : 0xff99e0,
            0.99,
            6,
          );
        } else {
          let across = unit(cross(q, tangent));
          for (let s of [-1, 1])
            g.tri(
              base,
              add(mid, across, s * 0.034),
              tip,
              q,
              color,
              0.37 + 0.35 * garden(),
            );
        }
      }
    }
    g.kind=1
    for (let j = 0; j < 130; j++) {
      let x = garden() * 18 - 9,
        z = -garden() * 13,
        n = local(x, z),
        r = (0.035 + garden() ** 3 * 0.59) * (Math.abs(x) < 2 ? 0.22 : 1);
      g.orb(
        this.point(n, -r * 0.21),
        r,
        r * (0.45 + garden()),
        garden() > 0.5 ? 0x403143 : 0x655267,
        0,
        5,
      );
      if (j % 4 == 0 && Math.abs(x) > 2)
        for (let l = 0; l < 11; l++) {
          let p = this.point(n),
            tip = add(
              add(p, n, 0.13 + garden() * 0.34),
              v(garden() - 0.5, 0, garden() - 0.5),
              0.65,
            ),
            c = x > 0 ? 0x25ffee : 0xff45ba;
          g.kind=2
          g.tube(p, tip, 0.026, 0.009, c, 0.75, 3);
          if (l % 3 == 0) g.orb(tip, 0.036, 0.032, c, 1, 4);
          g.kind=1
        }
    }
    if (this.heart) {
      for (let j = 0; j <= 18; j++) {
        let t = (Math.PI * j) / 18,
          a = local(6.4 * Math.cos(t), -14);
        g.orb(this.point(a, 6.5 * Math.sin(t)), 1.1, 1.34, 0x453145, 0, 7);
      }
    }
    // A fractured basalt crown carries the heart's vascular network.
    if (this.heart) {
      g.kind=-9
      const arc = (t: number, h: number, z: number) =>
        this.point(local(6.4 * Math.cos(t), -14 + z), 6.5 * Math.sin(t) + h);
      for (let k = 0; k < 6; k++) {
        const nodes = Array.from({ length: 49 }, (_, j) =>
          arc(
            (j * Math.PI) / 48,
            0.91 * Math.cos(j * 0.48 + k) + 0.27 * Math.sin(j * 0.61),
            0.92 + 0.25 * Math.sin(j * 0.73 + k),
          ),
        );
        g.sweep(
          nodes,
          nodes.map(
            (_, i) => 0.028 + 0.11 * (0.5 + 0.5 * Math.sin(i * 0.43 + k)),
          ),
          [0x871745, 0xb82c65, 0x721142],
          0.19,
          6,
        );
        if (k % 2 == 0)
          g.sweep(
            nodes.map((p) => add(p, Z, 0.085)),
            nodes.map(() => 0.025),
            [0xff3984],
            0.83,
            4,
          );
      }
      for (let k = -2; k <= 2; k++) {
        const base = this.point(local(0, -10), 3.26);
        let route = [
          base,
          add(base, v(0.29 * k, 0.94, -0.31)),
          add(base, v(0.53 * k + 0.35 * Math.sin(k), 1.62, -1.1)),
          arc(Math.PI / 2 - k * 0.123, -0.56, 0.65),
          arc(Math.PI / 2 - k * 0.31, 0.85, 1),
        ];
        route = Array.from({ length: 17 }, (_, j) => {
          const u = j / 16,
            m = 1 - u;
          return v()
            .addScaled(route[0], m ** 4)
            .addScaled(route[1], 4 * m ** 3 * u)
            .addScaled(route[2], 6 * m * m * u * u)
            .addScaled(route[3], 4 * m * u ** 3)
            .addScaled(route[4], u ** 4);
        });
        g.sweep(
          route,
          route.map((_, j) => 0.122 + 0.047 * Math.sin(j * 0.61 + k)),
          [0x851454, 0xad225c, 0x6c1042],
          0.19,
          7,
        );
        g.sweep(
          route.map((p) => add(p, Z, 0.122)),
          route.map(() => 0.023),
          [0xff2f8f],
          0.92,
          5,
        );
      }
    }
    // Dots live in the same depth buffer as the plants and rock.
    g.kind = 6;
    for (let j = 0; j < 340; j++) {
      const q = local((garden() - 0.5) * 22, -garden() * 14);
      const loc = this.point(q, 0.22 + garden() ** 2 * 4);
      const r = 0.004 + garden() ** 3 * 0.019;
      g.tri(
        add(loc, X, -r),
        add(loc, X, r),
        add(loc, up, 2 * r),
        Z,
        zone?zone.hue:j % 3 ? 0xff84b1 : 0xffc051,
        0.98,
      );
    }
    g.kind = 1;
    // Silhouette boulders, cascading veins and crystal seams on the orbital side.
    const rimRand = random("orbit" + seed + id);
    for (let k = 0; k < 13; k++) {
      let t = (tau * k) / 13,
        base = unit(
          v(0.32 + 0.78 * Math.sin(t), 0.55 + 0.64 * Math.cos(t), 0.87),
        );
      for (let j = 0; j < 6; j++) {
        const q = unit(
          add(base, v(rimRand() - 0.5, rimRand() - 0.5, rimRand() - 0.5), 0.25),
        );
        const r = 0.34 + rimRand() ** 2 * 1.84;
        g.orb(
          this.point(q, -0.36 * r),
          r,
          r * 0.94,
          k % 2 ? 0x3b273b : 0x3a3254,
          0,
          6,
        );
      }
      let z = unit(add(base, Z, 0.15));
      for (let j = 0; j < 4; j++) {
        let q = unit(add(z, X, j * 0.036)),
          pt = this.point(q, -0.16),
          end = add(this.point(q, 0.91 + rimRand() * 2.4), X, (j - 1.5) * 0.43);
        if (k % 3 === 0) {
          g.kind=-4
          g.tube(pt, end, 0.315, 0.22, 0x00bbe5, 0.77, 5).tube(
            end,
            add(end, q, 0.55),
            0.22,
            0,
            0x44ffff,
            1,
            5,
          );
          g.kind=1
        }
      }
    }
    for (let j = 0; j < 48; j++) {
      let n = zone ? spot(1.65) : j == 0 ? local(-7, -6) : j == 1 ? local(8, -4) : spot(1.3),
        h = 1 + rand() * 3.9;
      // Only the tall primaries have movement blockers. Keep walk-through
      // growth below the standing eye, including the tallest cap profile.
      const canopyHeight = (k:number) => {
        const size = h / (1 + k * .64);
        return k === 0 && h > 2.7 ? h : 1.22 * Math.tanh(size / 1.22);
      };
      if (j%3===0&&!zone) mushroom(low,this.point(n),n,canopyHeight(0),0xaa155e)
      if (h > 2.7) {
        let trunk = new Item(this, "trunk", n);
        trunk.stemHeight = h;
        trunk.rad = h * 0.1;
        trunk.e.enabled = false;
      }
      if(zone&&h>2.7) {
        formation(g,this.point(n),n,h,id);
        formation(low,this.point(n),n,h,id,true);
      }
      for (let k = 0; k < 3; k++) {
        let q = unit(add(n, sphere(), k * 0.067));
        if(!zone || h<=2.7)this.grove.plant(this.point(q),q,canopyHeight(k),id);
      }
    }
    for (let j = 0; j < 110; j++) {
      let n = sphere();
      g.orb(
        this.point(n, -0.045),
        0.09 + rand() * 0.29,
        0.19,
        colors[id],
        0,
        4,
      );
    }
    // Retire chord meshes without changing subsequent encounter rolls.
    for(let k=0;k<2*(21*22+9*16);k++)rand()
    for (let a of this.items)
      if (a.t == "ore" || a.t == "heart")
        for (let k = -1; k <= 1; k++) {
          let d = unit(add(a.n, X, 0.064 * k));
          low.kind=-4;low.tube(
            this.point(d, -0.5),
            this.point(d, k ? 2.6 : 4.4),
            0.88,
            0.1,
            a.t == "ore" ? 0x33ffef : pink,
            1,
            5,
          );
        }
    let scatter = random(seed + "crust" + id);
    for (let k = 0; k < 260; k++) {
      let y = scatter() * 2 - 1,
        ang = scatter() * tau,
        f = Math.sqrt(1 - y * y),
        q = v(Math.cos(ang) * f, y, Math.sin(ang) * f),
        r = 0.34 + scatter() ** 2 * 3.13;
      low.kind=1;low.meteor(
        this.point(q, -0.33 * r),
        r,
        r * 0.87,
        k % 4 ? colors[id] : 0x342437,k,
      );
      if (k % 19 == 0) {
        low.kind=-4;for (let j = 0; j < 5; j++) {
          let n = unit(add(q, X, (j - 2) * 0.044));
          low.tube(
            this.point(n),
            this.point(n, 1.75 + scatter() * 3.2),
            0.73,
            0.09,
            0x12e9ff,
            0.87,
            5,
          );
        }
      }
    }
    low.kind=3
    for(const item of this.items){
      const n=item.n,at=(h:number)=>this.point(n,h)
      if(item.t==="terminal"||item.t==="beacon"){
        low.tube(at(-.18),at(2.1),1.12,.79,ink,0,8)
        low.tube(at(.67),at(1.6),1,.94,item.t==="terminal"?cyan:gold,.78,8)
      }
      if(item.t==="pad")low.tube(at(-.25),at(.22),2.32,2.1,0xe99a3a,.44,9)
    }
    low.kind=2
    // An asymmetric garden on each distant silhouette.
    for (let k = 0; k < 3; k++) {
      const n = unit(v(0.42 + 0.085 * k, 1, 0.12 * Math.cos(k + id)));
      if(!zone)mushroom(low, this.point(n), n, [3, 5.2, 2.7][k], caps[id]);
    }
    // Independent stream. Keep authored placements and the simulation RNG intact.
    const stones=random(seed+"shelves"+id),groups=new Map<number,{data:number[],box:pc.BoundingBox,variant:number}>()
    for(let j=0;j<425;j++){
      const y=stones()*2-1,angle=stones()*tau,f=Math.sqrt(1-y*y)
      const anchor=j<91?local((stones()-.5)*12,4-stones()*13):v(f*Math.cos(angle),y,f*Math.sin(angle))
      const x=unit(cross(anchor,Math.abs(anchor.y)>.96?X:up)),z=cross(anchor,x)
      for(let k=0;k<4;k++){
        const q=unit(add(add(anchor,x,(stones()-.5)*.12),z,(stones()-.5)*.08))
        const r=(.34+.62*stones())/(1+k*.72)
        if(this.items.some(o=>o.n.distance(q)*this.r<r*.62+o.rad))continue
        const pos=this.point(q,-r*.013),cell=Math.round(q.x*2)+7*Math.round(q.y*2)+49*Math.round(q.z*2),variant=Math.abs(cell*5+j%2)%9,group=2*cell+j%2
        const b=new pc.BoundingBox(pos.clone(),v(r*1.65,r*1.65,r*1.65))
        let row=groups.get(group)
        if(!row){row={data:[],box:b,variant};groups.set(group,row)}else row.box.add(b)
        const rot=rotation(normal(q)).mul(new pc.Quat().setFromAxisAngle(up,angle*57+k*9))
        row.data.push(...new pc.Mat4().setTRS(pos,rot,v(r,r,r)).data)
        if(q.y>.6)footprint(q,r*.86)
      }
    }
    for(const row of groups.values())this.shelves.push(cluster(cachedMesh("shelf",row.variant),this.root,row.data,row.box))
    for(const shelf of this.shelves)shelf.setParameter("bakedCenter",[this.c.x,this.c.y,this.c.z,1])
    this.initial = this.items.map(({ t, n, i, rad, stemHeight }) => ({
      t,
      n: n.clone(),
      i,
      rad,
      stemHeight,
    }));
    this.initialAlarm = this.alarm;
    this.restartRandom = rand.checkpoint();
    this.rng = rand;
    const fine=this.ground(288,152)
    const mantle=new Mantle(this,seed)
    mantle.skin.paint(fine)
    for(const part of g.chunks.values())mantle.skin.paint(part)
    for(const rock of this.list("rock"))mantle.skin.paint(stone(rock.e.render!.meshInstances[0].mesh!),rock.e.getWorldTransform().data)
    for(const row of groups.values()){
      const shape=stone(cachedMesh("shelf",row.variant))
      for(let i=0;i<row.data.length;i+=16)mantle.skin.paint(shape,row.data,i)
    }
    const patches=mantle.bake(low)
    this.far = entity(low.mesh(), parent, "distant");
    this.far.render!.meshInstances[0].setParameter("bakedCenter",[this.c.x,this.c.y,this.c.z,1])
    const atlas=shadowAtlas(pc.Application.getApplication()!.graphicsDevice,this.c,[...g.chunks.values(),proxy,this.grove.shadow(),patches.shadow],shadowSize)
    this.shadow=atlas
    for(const rock of this.list("rock"))rock.e.render!.meshInstances[0].setParameter("shadowTile",atlas)
    for(const shelf of this.shelves)shelf.setParameter("shadowTile",atlas)
    this.grove.bind(this.root,atlas,this.c)
    this.root.once("destroy",()=>atlas.destroy())
    const shadow = contactMap(shade);
    this.root.once("destroy", () => shadow.destroy());
    this.hyphae=patches.cells.map(bundle=>({bundle,lastVisible:0}))
    this.root.once("destroy",()=>this.unloadHyphae())
    this.fine=fine.mesh()
    this.medium=this.ground(144,76).mesh()
    this.root.once("destroy",()=>{
      for(const m of [this.fine,this.medium])if(m.vertexBuffer)m.destroy()
    })
    for (const part of [null,...g.chunks.values()]) {
      const batch = entity(part?part.mesh():this.medium, this.root).render!.meshInstances[0];
      if(!part)this.terrain=batch
      batch.setParameter("contacts", shadow);
      batch.setParameter("shadowTile",atlas);batch.setParameter("bakedCenter",[this.c.x,this.c.y,this.c.z,1]);
      this.batches.push(batch);
    }
  }
  get heart() {
    return this.id >= 3 && this.id <= 5;
  }
  // One indexed draw per near world. Wrap longitude and weld both poles.
  private ground(cols:number,rows:number){
    const mesh=new Shape(),col=colors[this.id]
    const at=(x:number,y:number)=>y===0?0:y===rows?1+cols*(rows-1):1+cols*(y-1)+(x+cols)%cols
    for(let y=0;y<=rows;y++){
      const latitude=Math.PI*y/rows,f=Math.sin(latitude)
      for(let x=0;x<(y===0||y===rows?1:cols);x++){
        const a=tau*x/cols,n=v(Math.cos(a)*f,Math.cos(latitude),Math.sin(a)*f)
        const u=n.x*this.r,b=n.y*this.r,z=n.z*this.r
        const h=.027*Math.sin(4*u+2*b+this.phase)*Math.sin(5*z-3*b)+.014*Math.sin(7*b-5*z+4*u)
        const p=this.point(n,h)
        mesh.p.push(p.x,p.y,p.z)
        const stratum=this.id===9?.72+.28*Math.sin(3*u+z):this.id===10?.8+.2*Math.cos(z*2+Math.sin(u*3)):this.id===11?.72+.28*Math.cos(4*b+2*u+Math.sin(z)):1;
        mesh.c.push((col>>16)*stratum,((col>>8)&255)*stratum,(col&255)*stratum,0)
        mesh.uv.push(this.id>=9?this.id+32:8,0)
        if(y<rows){
          const i=at(x,y),j=at(x+1,y),k=at(x,y+1),l=at(x+1,y+1)
          if(y)mesh.indices.push(i,j,k)
          if(y&&y<rows-1)mesh.indices.push(j,l,k)
        }
      }
    }
    for(let x=0;x<cols;x++)mesh.indices.push(0,at(x+1,1),at(x,1))
    mesh.n=pc.calculateNormals(mesh.p,mesh.indices)
    return mesh
  }
  height(n: Vec) {
    return (
      this.r +
      0.38 *
        Math.sin(n.x * 9 + this.phase) *
        Math.sin(n.z * 8) *
        Math.cos(n.y * 9) +
      0.13 * Math.cos(n.y * 16 + n.x * 11)
    );
  }
  point(n: Vec, y = 0) {
    return add(this.c, n, this.height(n) + y);
  }
  list(t: string) {
    return this.items.filter((o) => o.t == t && o.hp > 0);
  }
}
export function universe(seed: string, root: pc.Entity,quality=1) {
  const steps = buildBelt(seed, root, quality);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

// Gameplay yields between worlds to let the browser paint and process input.
// Fixed-step replays drain the same generator synchronously.
export function* buildBelt(seed: string, root: pc.Entity, quality: number) {
  const worlds: World[] = [];
  for (const [id, data] of belt(seed).entries()) {
    worlds.push(new World(id, data, seed, root, quality >= 2 ? 2048 : 1024));
    yield worlds.length;
  }
  const g = new Shape(v(), 140);
  for (let w of worlds)
    for (let i of w.links)
      if (i > w.id) {
        let b = worlds[i];
        const phase=2+((w.id*7+i*3)%13)/13
        const raw=(t:number,j:number)=>{
          const q=v().lerp(w.c,b.c,t),rise=Math.sin(t*Math.PI)
          q.y+=rise*(8+1.35*Math.cos(t*11+i)+j*(1.9*Math.sin(t*13+w.id)+.42*Math.sin(30*t+i)))
          q.x+=rise*(1.6*Math.sin(t*8)+j*1.9*Math.sin(17*t+i))
          q.z+=rise*j*1.28*Math.cos(t*18+w.id)
          return q
        }
        // Trim each arc at both terrain contacts instead of burying its ends.
        const boundary=(body:World,j:number,sign:number)=>{
          let lo=0,hi=.5
          for(let k=0;k<14;k++){
            const t=(lo+hi)*.5,d=raw(sign>0?t:1-t,j).sub(body.c)
            if(d.length()>body.height(unit(d))+.045)hi=t
            else lo=t
          }
          return sign>0?hi:1-hi
        }
        const arcs=new Map([0,1,-.47].map(j=>[j,[boundary(w,j,1),boundary(b,j,-1)]]))
        const curve=(t:number,j:number)=>{
          const [start,end]=arcs.get(j)!
          return raw(start+(end-start)*t,j)
        }
        g.kind=0
        for(const j of [0,1,-.47]){
          const pts=Array.from({length:43},(_,k)=>curve(k/42,j))
          const arc=[0]
          for(let k=1;k<pts.length;k++)arc.push(arc[k-1]+pts[k-1].distance(pts[k]))
          const width=(k:number)=>(j?.083:.221)*(.84+.26*Math.cos(k*.79+i)+.41*Math.cos(k*.34)**6)
          for(let k=1;k<pts.length;k++){
            const p=pts[k-1],q=pts[k],r=width(k-1),s=width(k)
            g.link={a:p,b:q,start:phase+arc[k-1]/arc[42],end:phase+arc[k]/arc[42]}
            g.tube(p,q,r,s,j?0xd34393:0x72134f,j?.56:.21,j?3:6)
            if(!j){
              g.tube(add(p,up,r*.91),add(q,up,s*.91),.063,.053,0xff449a,.91,4)
              if(k%7===2)g.orb(q,.42,.37,0xe33780,.52,6)
              if(k%6===0)g.tube(q,curve((k+2)/42,1),.096,.016,0xe83594,.48,3)
            }
          }
        }
        g.link=undefined
      }
  g.kind=1
  let rng = random(seed + "dust");
  for (let i = 0; i < 470; i++) {
    let r = 0.15 + rng() ** 4 * 2.11;
    g.meteor(
      v(rng() * 380 - 190, 36 + rng() * 36, rng() * 400 - 200),
      r,
      r * 0.77,
      0x423448,i,
    );
  }
  // Fragments caught along the sunward side of the belt.
  const debris = random(seed + "ejecta");
  for (let i = 0; i < 43; i++) {
    const u = debris(),
      distance = 76 + debris() * 83;
    const r = 0.165 + debris() ** 4 * 1.57;
    const p = add(
      worlds[0].c,
      v(0.25 + 0.68 * u, 0.19 + 0.21 * (u - 0.5) + 0.24 * (debris() - 0.5), -1),
      distance,
    );
    p.y += worlds[0].r;
    g.meteor(p, r, r * (0.52 + debris()), i % 3 ? 0x342736 : 0x483448,i);
  }
  for (const part of g.chunks.values()) entity(part.mesh(), root);
  return worlds;
}
