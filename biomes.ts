import {cell} from "./sculpt"
import {mul} from "./vectors"
import { type Shape } from "./art";
import { type Vec, add, unit, cross, X, Z, tau } from "./vectors";
import { realm } from "./outer.ts";

// Radial frame keeps a feature vertical on either side of a world.
// Geometry is batched into the terrain cells and participates in their shadow bake.
export function formation(
  g: Shape,
  base: Vec,
  n: Vec,
  h: number,
  id: number,
  far = false,
) {
  const r = realm(id)!;
  const u = unit(cross(n, Math.abs(n.z) < 0.9 ? Z : X)),
    z = cross(u, n);
  const at = (x: number, y: number, d = 0) =>
    add(add(add(base, n, y * h), u, x * h), z, d * h);
  const c = r.hue,
    old = g.kind;
  g.kind = id + 35;
  if (id === 9) {
    // Irregular spires cleaved on an oblique plane. Each side shares its rim vertices.
    for (let j = 0; j < (far ? 3 : 7); j++) {
      const a = j * 2.4 + base.y,
        tip = j ? 0.54 + 0.21 * Math.cos(j * 4) : 1,
        q = (t: number) =>
          at(
            j ? Math.sin(a) * (0.04 + 0.195 * t) : 0.089 * Math.sin(base.x) * t,
            t * tip,
            j ? Math.cos(a) * (0.045 + 0.17 * t) : 0,
          );
      const radius = h * (j ? 0.038 : 0.103);
      const radial = (i: number) =>
        add(
          u.clone().mulScalar(Math.sin(a + (i * tau) / 6)),
          z,
          Math.cos(a + (i * tau) / 6),
        );
      const edge = (i: number, t: number) =>
        add(q(t), radial(i), radius * (1.2 - 0.49 * t));
      const rim = (i: number) =>
        edge(i, 0.78 + 0.192 * Math.sin(a + (i * tau) / 6));
      for (let k = 0; k < 6; k++) {
        const A = edge(k, -0.08),
          B = edge(k + 1, -0.08),
          C = rim(k + 1),
          D = rim(k);
        const normal = radial(k + 0.5);
        g.tri(A, B, D, normal, 0x245abb, 0.16);
        g.tri(B, C, D, normal, k % 2 ? 0x97e4ff : 0x4ebfea, 0.23);
        g.tri(D, C, add(q(1.05), u, radius * 0.61), n, 0xbdefff, 0.32);
        if (!far && k % 2)
          g.tube(edge(k, 0.21), D, 0.018, 0.005, 0x9bffff, 0.74, 3);
      }
    }
  } else if (id === 10) {
    // Sections of open honeycomb, with alternating wax lips and resin drops.
    g.tube(at(0, -0.1), at(0, 0.78), h * 0.13, h * 0.09, 0x602111, 0.04, 14);
    const width = far ? 1 : 2;
    for (let x = -width; x <= width; x++)
      for (let y = -width; y <= width; y++) {
        if (Math.abs(x + y) > width) continue;
        const a = x * 0.117,
          b = 0.68 + (y + x * 0.5) * 0.136;
        const depth = .082 + .035 * Math.sin(x * 7 + y * 2 + base.x);
        const p = (t: number) => at(a, b, t);
        cell(g,p(-.045),h*.079,h*(depth+.045),0xf68c1a,(x+y)%3?0x722006:0xf9960a,(x+y)%3?.072:.613,z,n,far?0:h*.095)
        if(!far){
          if(!(x%2))g.orb(at(a+.035,b+.019,depth-.009),.006*h,.008*h,c,.49,9)
        }
        if (far) continue;
        const seed=x*41+y*73+base.x;
        // Sculpt a rolled wax edge and a ridge around the back of the shelf.
        const run=(k:number,t:number)=>at(a+.079*Math.cos(t),b+.079*Math.sin(t),k)
        for(let k=0;k<6;k++){
          const angle=k*tau/6
          const arc=[0,.17,.61,1].map(f=>add(run(depth,angle),add(run(depth,angle+tau/6),run(depth,angle),-1),f))
          arc[1]=add(arc[1],z,h*.005*Math.sin(seed+k))
          g.sweep(arc,[.004,.005,.0036,.004].map(v=>v*h),[0xff9135,0xffbd40,0xff921a],.39,5)
        }
        if(y===-width || (x<0&&x+y===-width)){
          const length=.112+.079*(1+Math.sin(seed)),d=depth-.016;
          const path=[0,.1,.31,.73,.81,.93,1,1.07,1.102].map(t=>at(a+.011*Math.sin(seed)*t,b-.058-t*length,d))
          g.sweep(path,[.018,.009,.003,.0021,.006,.013,.015,.011,.0004].map(r=>r*h),[0xff9412,0xffa20a,0xff8e01],.61,12,.009)
          g.orb(add(add(path[6],z,h*.012),u,h*.006),.0027*h,.004*h,0xffefc2,1,6)
        }
      }
    if(!far){
      // Independent deterministic scatter keeps the world's placement RNG stable.
      for(let j=0;j<23;j++){
        const phase=j*2.39996+base.x,r=.123+.076*Math.sin(j*1.7)**2
        const x=r*Math.sin(phase),y=r*Math.cos(phase),height=.052+.089*Math.cos(phase*7)**2
        const tip=at(x*1.14,height,y*1.11)
        g.sweep([at(x,-.056,y),at(x*.99,.026,y),tip],[.005*h,.0021*h,.0011*h],[0xaf1e29,0xff7307],.24,4)
        g.orb(tip,.0044*h,.006*h,j%3?0xffbd2c:0xfd597a,.93,6)
      }
    }
  } else {
    // A pair of curved ribs with knuckles, teeth and a green marrow seam.
    const dir = n.x > 0 ? 1 : -1;
    for (let j = 0; j < (far ? 5 : 10); j++) {
      const pt = (k: number) => {
        const t = k / (far ? 5 : 10);
        return at(
          dir * (0.47 * t * t * t - 0.08 * Math.sin(t * 4)),
          Math.sin(t * 1.45) - 0.035,
        );
      };
      const a = pt(j),
        b = pt(j + 1),
        radius = h * 0.116 * (1 - j / (far ? 5 : 10));
      g.tube(a, b, radius, radius * 0.77, 0xdac1a1, 0.045, 8);
      if (!far) {
        g.orb(a, radius * 1.09, radius * 0.95, 0x99877c, 0.035, 7);
        g.tube(add(a,n,-radius*.23),add(a,n,.41*radius),radius*1.124,radius*.897,0xab886d,.01,11)
        for(let k=0;k<5;k++){
          const angle=k*tau/5, axis=add(mul(z,Math.cos(angle)),u,Math.sin(angle))
          const rim=add(a,axis,radius)
          g.orb(rim,radius*.19,radius*.23,0x42362e,.027,6)
          if(k%2)g.tube(rim,add(add(rim,n,.86*radius),axis,.52*radius),.219*radius,.007,0xd0bc94,.025)
        }
        g.tube(
          add(a, z, radius),
          add(b, z, radius * 0.78),
          h * 0.012,
          h * 0.006,
          c,
          0.68,
          5,
        );
        if (j > 5)
          g.tube(a, add(a, n, -h * 0.13), h * 0.033, 0.002, 0xe6d9bb, 0.08, 6);
      }
    }
  }
  g.kind = old;
}
