import {
  v,
  add,
  mul,
  cross,
  sub,
  unit,
  up,
  X,
  tau,
  type Vec,
} from "./vectors.ts";
import { random } from "./rules.ts";

// Sparse, radial depth buffer. Only trace rays under the proposed cords.
// Faces crossing a cube edge are rasterised from both sides of that edge.
type Sample = { u: number; v: number; h: number; link?: Sample };
type Surface = {
  p: ArrayLike<number>;
  indices: ArrayLike<number>;
  uv: ArrayLike<number>;
};
const grid = 112;
export class Skin {
  private bins = new Array<Sample | undefined>(6 * grid * grid);
  private xyz = new Float64Array(9);
  private center: Vec;
  constructor(center: Vec) {
    this.center = center;
  }
  probe(n: Vec) {
    const x = Math.abs(n.x),
      y = Math.abs(n.y),
      z = Math.abs(n.z);
    const axis = x >= y && x >= z ? 0 : y >= z ? 1 : 2;
    const depth = axis === 0 ? n.x : axis === 1 ? n.y : n.z;
    const scale = (0.5 * grid) / Math.abs(depth);
    const u = Math.min(
      grid - 1e-8,
      grid * 0.5 + (axis === 0 ? n.y : n.x) * scale,
    );
    const t = Math.min(
      grid - 1e-8,
      grid * 0.5 + (axis === 2 ? n.y : n.z) * scale,
    );
    const id =
      ((axis * 2 + Number(depth < 0)) * grid + Math.floor(t)) * grid +
      Math.floor(u);
    const sample: Sample = { u, v: t, h: 0, link: this.bins[id] };
    this.bins[id] = sample;
    return sample;
  }
  private face(axis: number, sign: number) {
    const pos = this.xyz,
      iu = axis === 0 ? 1 : 0,
      iv = axis === 2 ? 1 : 2;
    const a = sign / pos[axis],
      b = sign / pos[3 + axis],
      c = sign / pos[6 + axis];
    if (a <= 0 || b <= 0 || c <= 0) return;
    const size = grid * 0.5,
      x = (1 + pos[iu] * a) * size,
      y = (1 + pos[iv] * a) * size;
    const x1 = (1 + pos[iu + 3] * b) * size,
      y1 = (1 + pos[iv + 3] * b) * size;
    const x2 = (1 + pos[iu + 6] * c) * size,
      y2 = (1 + pos[iv + 6] * c) * size;
    const u0 = Math.max(0, Math.floor(Math.min(x, x1, x2))),
      u1 = Math.min(grid - 1, Math.floor(Math.max(x, x1, x2)));
    const v0 = Math.max(0, Math.floor(Math.min(y, y1, y2))),
      v1 = Math.min(grid - 1, Math.floor(Math.max(y, y1, y2)));
    const dx = x1 - x,
      dy = y1 - y,
      sx = x2 - x,
      sy = y2 - y,
      det = dx * sy - sx * dy;
    if (Math.abs(det) < 1e-10) return;
    const start = (2 * axis + Number(sign < 0)) * grid;
    for (let j = v0; j <= v1; j++)
      for (let i = u0; i <= u1; i++) {
        for (let p = this.bins[(start + j) * grid + i]; p; p = p.link) {
          const du = p.u - x,
            dv = p.v - y,
            l = (du * sy - dv * sx) / det,
            m = (dv * dx - du * dy) / det;
          if (l < -1e-6 || m < -1e-6 || l + m > 1.000001) continue;
          const h = 1 / (a + l * (b - a) + m * (c - a));
          if (h > p.h) p.h = h;
        }
      }
  }
  paint({ p, indices, uv }: Surface, M?: ArrayLike<number>, offset = 0) {
    const q = this.xyz,
      C = this.center;
    for (let i = 0; i < indices.length; i += 3) {
      const kind = uv[indices[i] * 2];
      if (kind !== 1 && kind !== 8) continue;
      let mask = 0;
      for (let k = 0; k < 3; k++) {
        const j = 3 * indices[i + k],
          x = p[j],
          y = p[j + 1],
          z = p[j + 2];
        const a = (q[3 * k] =
          (M
            ? M[offset] * x +
              M[offset + 4] * y +
              M[offset + 8] * z +
              M[offset + 12]
            : x) - C.x);
        const b = (q[3 * k + 1] =
          (M
            ? M[offset + 1] * x +
              M[offset + 5] * y +
              M[offset + 9] * z +
              M[offset + 13]
            : y) - C.y);
        const c = (q[3 * k + 2] =
          (M
            ? M[offset + 2] * x +
              M[offset + 6] * y +
              M[offset + 10] * z +
              M[offset + 14]
            : z) - C.z);
        const d = Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
        if (Math.abs(a) >= d * 0.95) mask |= a < 0 ? 2 : 1;
        if (Math.abs(b) >= d * 0.95) mask |= b < 0 ? 8 : 4;
        if (Math.abs(c) >= d * 0.95) mask |= c < 0 ? 32 : 16;
      }
      for (let face = 0; mask; mask >>= 1, face++)
        if (mask & 1) this.face(face >> 1, face & 1 ? -1 : 1);
    }
  }
}
type Stone = { n: Vec; t: string; rad: number };
type Ring = {
  n: Vec;
  s: Vec;
  r: number;
  h: number;
  phase: number;
  tests: Sample[];
};
type Cord = { path: Ring[]; sides: number; order: number; root?: Ring };
type Body = {
  id: number;
  c: Vec;
  r: number;
  height: (n: Vec) => number;
  items: Stone[];
};
const clamp = (x: number) => Math.max(0, Math.min(1, x));
export class Mantle {
  readonly skin: Skin;
  private cords: Cord[] = [];
  private rand: () => number;
  private body: Body;
  constructor(body: Body, seed: string) {
    this.body = body;
    const { id, c, r } = body,
      rand = (this.rand = random(seed + ":mycelium:" + id));
    this.skin = new Skin(c);
    const pole = (x: number, z: number) => unit(v(x, r, z));
    // Branches meet beside the landing site and spread over the whole sphere.
    const source = pole(-1.16, -2.38);
    for (let j = 0; j < 6; j++) {
      const a = (j * tau) / 6 + 0.21;
      this.grow(
        source,
        v(Math.sin(a), 0, Math.cos(a)),
        7 + rand() * 5,
        0.085 + rand() * 0.069,
        2,
        true,
      );
    }
    for (let j = 0; j < 5; j++) {
      const a = j * 1.26 + id * 0.48,
        n = pole(Math.cos(a) * 6, Math.sin(a) * 6 - 3);
      this.grow(n, v(Math.sin(a), 0, -Math.cos(a)), 7, 0.078, 2, true);
    }
    const count = Math.ceil(r * r * 0.092);
    for (let i = 0; i < count; i++) {
      const y = 1 - (2 * (i + 0.5)) / count,
        f = Math.sqrt(1 - y * y),
        a = i * 2.399963 + id;
      const n = v(Math.cos(a) * f, y, Math.sin(a) * f);
      const axis = unit(cross(n, up)),
        side = cross(n, axis),
        angle = rand() * tau;
      const d = add(mul(axis, Math.cos(angle)), side, Math.sin(angle));
      for (let j = 0; j < 2; j++)
        this.grow(
          n,
          mul(d, j ? -1 : 1),
          r * (0.33 + rand() * 0.26),
          0.072 + 0.082 * rand(),
          2,
          false,
        );
    }
    // Fine horizontal runners join established colonies across the crown.
    // Generate after the original branches so their placements stay stable.
    for(let j=0;j<5;j++){
      const s=j%2?1:-1
      this.grow(pole(-s*(3.68+.56*rand()),.13-j*1.814),v(s,0,.55*(rand()-.5)),6.67+1.221*rand(),.042+.035*rand(),1,true)
    }
  }
  private grow(
    start: Vec,
    dir: Vec,
    length: number,
    width: number,
    order: number,
    hero: boolean,
    root?: Ring,
  ) {
    const { body, rand, skin } = this,
      path: Ring[] = [];
    const count = Math.ceil(
        length / (hero ? 0.084 : order === 2 ? 0.236 : 0.2),
      ),
      step = length / count;
    let n = start,
      d = unit(add(dir, start, -dir.dot(start))),
      bend = 0;
    const phase = rand() * tau;
    const props = body.items.filter(
      (o) => o.t !== "rock" && o.n.distance(start) * body.r < length + 3.5,
    );
    for (let k = 0; k <= count; k++) {
      const s = unit(cross(n, d)),
        u = k / count,
        t = k * step;
      let clearance = 1;
      for (const o of props) {
        const gap =
          o.n.distance(n) * body.r -
          (o.t === "pad" ? 2.4 : o.t === "trunk" ? o.rad * 0.87 : o.rad + 0.1);
        clearance = Math.min(clearance, clamp(gap / 0.48));
        if (gap < 1.35) bend += Math.sign(sub(n, o.n).dot(s)) * 0.046;
      }
      const taper = clamp((1 - u) * 5 + 0.02);
      const r =
        width *
        (0.84 +
          0.17 * Math.sin(t * 3 + phase) +
          0.065 * Math.cos(t * 11) +
          0.32 * Math.pow(0.5 + 0.5 * Math.cos(t * 5.7), 6)) *
        taper *
        clearance *
        (.57+.151*Math.sin(phase*7.12));
      const tests = [skin.probe(n)];
      for (const sign of [-1, 1]) {
        tests.push(skin.probe(unit(add(n, s, (sign * r * 0.78) / body.r))));
        if (k > 0)
          tests.push(
            skin.probe(unit(add(n, d, (-step * (0.5 + 0.26 * sign)) / body.r))),
          );
      }
      const ring = { n, s, r, h: 0, phase: t + phase, tests };
      path.push(ring);
      bend = Math.max(
        -0.83,
        Math.min(0.83, bend * 0.81 + (rand() - 0.5) * 0.56),
      );
      const turn =
        step *
        (bend + 0.55 * Math.sin(phase + t * 2.41) + 0.23 * Math.cos(t * 6.2)) *
        (order === 2 ? 1 : 1.68);
      d = unit(add(d, s, turn));
      n = unit(add(n, d, step / body.r));
      d = unit(add(d, n, -n.dot(d)));
    }
    this.cords.push({
      path,
      order,
      root,
      sides: hero ? [5, 7, 10][order] : [4, 5, 7][order],
    });
    if (order > 0) {
      const branches = order === 2 ? (hero ? 7 : 3) : hero ? 3 : 1;
      for (let i = 0; i < branches; i++) {
        const k = Math.floor(count * (0.07 + (0.79 * (i + rand())) / branches)),
          o = path[k];
        if (o.r < 0.012) continue;
        const branch = add(
          cross(o.s, o.n),
          o.s,
          (i % 2 ? 1 : -1) * (0.45 + rand() * 1.36),
        );
        this.grow(
          o.n,
          branch,
          length * (0.17 + rand() * 0.22),
          o.r * (0.34 + rand() * 0.28),
          order - 1,
          hero,
          o,
        );
      }
    }
  }
  bake(far?: SurfaceWriter) {
    const { r, c } = this.body;
    const cells = new Map<number, Bundle>();
    const shadow = new Patch();
    for (const cord of this.cords) {
      const { path, root } = cord;
      const center = path[path.length >> 1].n;
      const key =
        Math.round((center.x * r) / 10) +
        16 * Math.round((center.y * r) / 10) +
        256 * Math.round((center.z * r) / 10);
      let patch = cells.get(key);
      if (!patch) {
        patch = new Bundle();
        cells.set(key, patch);
      }
      // Use the outer envelope of the actual triangles. Include both shoulders
      // and intermediate points so a chord cannot cut across a ledge.
      for (const o of path) {
        o.h = this.body.height(o.n) - 0.035;
        for (const hit of o.tests) {
          const u = (hit.u * 2) / grid - 1,
            t = (hit.v * 2) / grid - 1;
          o.h = Math.max(o.h, hit.h * Math.sqrt(1 + u * u + t * t));
        }
        o.h += o.r * 0.57 + 0.012;
      }
      for (let i = 1; i < path.length - 1; i++) {
        const o = path[i],
          a = path[i - 1],
          b = path[i + 1];
        const lift = Math.min(0.098, Math.max(0, (a.h + b.h - 2 * o.h) * 0.32));
        o.h += lift;
      }
      if (root) path[0].h = root.h;
      else if (cord.order === 2 && cord.sides === 10) path[0].r *= 0.09;
      path[path.length - 1].r = 0;
      patch.save(c, cord);
      if (cord.order > 0)
        shadow.cable(c, {
          path: path.filter((_, i) => !(i % 2)),
          sides: 4,
          order: 1,
        });
      if (far && cord.order === 2 && cord.sides === 7) {
        const proxy = new Patch();
        const line = path
          .filter((_, i) => i % 5 === 0)
          .map((o) => ({ ...o, r: o.r * 1.5 }));
        proxy.cable(c, { path: line, sides: 4, order: 1 });
        const offset = far.p.length / 3;
        far.p.push(...proxy.p);
        far.n.push(...proxy.n);
        far.c.push(...proxy.c);
        far.uv.push(...proxy.uv);
        for (const index of proxy.indices) far.indices.push(offset + index);
      }
    }
    return { cells: [...cells.values()], shadow };
  }
}
type SurfaceWriter = {
  p: number[];
  n: number[];
  indices: number[];
  uv: number[];
  c: number[];
};
// Keep fitted centre lines instead of nine worlds of dense geometry.
// Expand a cell when it enters the player's detail radius.
export class Bundle {
  center = v();
  extent = v();
  private lines: Float32Array[] = [];
  private min = v(Infinity, Infinity, Infinity);
  private max = v(-Infinity, -Infinity, -Infinity);
  save(center: Vec, { sides, order, path }: Cord) {
    const data = new Float32Array(2 + path.length * 9);
    data[0] = sides;
    data[1] = order;
    const p = v();
    let i = 2;
    for (const { n, s, r, h, phase } of path) {
      data[i++] = n.x;
      data[i++] = n.y;
      data[i++] = n.z;
      data[i++] = s.x;
      data[i++] = s.y;
      data[i++] = s.z;
      data[i++] = r;
      data[i++] = h;
      data[i++] = phase;
      p.copy(center).addScaled(n, h);
      this.min.min(p);
      this.max.max(p);
    }
    this.center.lerp(this.min, this.max, 0.5);
    this.extent.sub2(this.max, this.center).addScalar(0.62);
    this.lines.push(data);
  }
  mesh(center: Vec) {
    const patch = new Patch();
    for (const a of this.lines) {
      const path: Ring[] = [];
      for (let i = 2; i < a.length; i += 9)
        path.push({
          n: v(a[i], a[i + 1], a[i + 2]),
          s: v(a[i + 3], a[i + 4], a[i + 5]),
          r: a[i + 6],
          h: a[i + 7],
          phase: a[i + 8],
          tests: [],
        });
      patch.cable(center, { path, sides: a[0], order: a[1] });
    }
    return patch;
  }
}
class Patch {
  p: number[] = [];
  n: number[] = [];
  uv: number[] = [];
  c: number[] = [];
  indices: number[] = [];
  private vertex(
    p: Vec,
    n: Vec,
    colour: number,
    k: number,
    t: number,
    kind = -11,
    fiber = 0,
    thickness = 0,
  ) {
    this.p.push(p.x, p.y, p.z);
    this.n.push(n.x, n.y, n.z);
    // Store tissue thickness in metres in the fractional part. Keep
    // integer material IDs intact for both opaque and solar passes.
    this.uv.push(kind + Math.min(0.44, thickness), t);
    this.c.push(
      (colour >> 16) * k,
      ((colour >> 8) & 255) * k,
      (colour & 255) * k,
      255 * fiber,
    );
  }
  private band(sides: number) {
    const start = this.p.length / 3 - sides * 2;
    for (let j = 0; j < sides; j++) {
      const a = start + j,
        b = start + ((j + 1) % sides);
      this.indices.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }
  cable(center: Vec, { path, sides, order }: Cord) {
    // Ease sharp slope transitions while keeping the rock-facing side
    // anchored. Only raise the centre when smoothing across a step.
    if(sides===10){
      // Subdivide the visible runner with a cubic Hermite curve. Preserve
      // terrain crests and original anchors. Limit inward sag at cliff edges.
      const dense:Ring[]=[]
      const pt=path.map(o=>mul(o.n,o.h))
      for(let i=0;i<path.length-1;i++){
        const a=path[i],b=path[i+1]
        dense.push(a)
        const first=pt[Math.max(0,i-1)], last=pt[Math.min(pt.length-1,i+2)]
        const mid=add(add(mul(add(pt[i],pt[i+1]),9/16),first,-1/16),last,-1/16)
        const floor=.5*(a.h+b.h)
        dense.push({n:unit(mid),s:unit(add(a.s,b.s)),r:(a.r+b.r)*.5,
          h:Math.max(floor,Math.min(mid.length(),floor+.05)),phase:(a.phase+b.phase)*.5,tests:[]})
      }
      dense.push(path[path.length-1])
      path=dense
    }
    const at = path.map((o) => add(center, o.n, o.h));
    const strands =
      sides === 10 ? [0, 1, -1, 2] : sides === 7 && order === 1 ? [0, 1] : [0];
    for (const strand of strands) {
      const count = sides===10 ? (strand?7:16) : strand ? 5 : sides;
      for (let i = 0; i < path.length; i++) {
        const { s, n, r, phase } = path[i];
        const axis = unit(
          sub(at[Math.min(i + 1, at.length - 1)], at[Math.max(0, i - 1)]),
        );
        const top = unit(cross(axis, s)),
          side = unit(cross(top, axis));
        // Sweep a ribbed, flattened tube. A thinner pigmented ridge twists
        // along the upper surface, while the underside darkens at the contact.
        const theta =
          strand === 2
            ? 1.45 + 0.8 * Math.sin(phase * 2.9)
            : strand > 0
              ? 0.5 + 0.42 * Math.cos(phase * 4.14)
              : 2.71 + 0.51 * Math.sin(phase * 3.36);
        const core = strand
          ? add(
              add(at[i], side, r * 1.07 * Math.cos(theta)),
              top,
              r * 0.82 * Math.sin(theta),
            )
          : at[i];
        const scale =
          strand === 2
            ? 0.114
            : strand
              ? 0.216 + 0.08 * Math.sin(phase * 7.3 + strand)
              : 1;
        for (let j = 0; j < count; j++) {
          const a = (tau * j) / count + 0.32 * Math.sin(phase * 3.4);
          const x = Math.cos(a),
            y = Math.sin(a);
          const slope=.459*Math.cos(3*a+phase*2.3)/(1+.153*Math.sin(3*a+phase*2.3))
          const norm = unit(add(mul(side, x+slope*y), top, (y-slope*x)/.84));
          const fluting = scale * (1 + 0.153 * Math.sin(3 * a + phase * 2.3));
          const point = add(
            add(core, side, r * x * fluting),
            top,
            r * y * 0.84 * fluting,
          );
          const col =
            strand === 2
              ? 0xffbb84
              : strand === 1
                ? 0xe94873
                : strand === -1
                  ? 0xff8061
                  : order === 2
                    ? j === Math.round(count*.2)
                      ? 0xea4269
                      : 0x852142
                    : order === 1
                      ? 0xbf3756
                      : 0xff7882;
          this.vertex(
            point,
            norm,
            col,
            0.68 + 0.32 * norm.dot(n),
            phase,
            -11,
            0.5 + 0.5 * Math.sin(a),
            1.68 * r * fluting,
          );
        }
        if (i > 0 && (r > 0 || path[i - 1].r > 0)) this.band(count);
      }
    }
    if (order < 2) return;
    // Small clusters of pinheads break the outline of the larger runners.
    // Each stem shares the sampled surface frame of its living host.
    if(sides===10)for(let i=12;i+4<path.length;i+=26){
      const {n,s,r,phase}=path[i]
      if(r<.028)continue
      const d=cross(n,s)
      for(let j=0;j<4;j++){
        const a=j*2.4+phase*2
        const along=add(mul(s,Math.cos(a)),d,Math.sin(a))
        const base=add(add(at[i],along,r*.55),n,r*.42)
        const h=.054+.126*(.5+.5*Math.cos(a*4))
        const width=.005+.008*(.5+.5*Math.sin(phase+j))
        for(const [k,q,size] of [[0,0,.42],[1,.57,.27],[2,.93,.29],[3,.958,1],[4,1.04,.93],[5,1.07,.03]]){
          const center=add(add(base,n,h*q),along,h*.46*q*q)
          for(let m=0;m<6;m++){
            const radial=add(mul(s,Math.cos(m*tau/6)),d,Math.sin(m*tau/6))
            const normal=unit(add(radial,n,k>3?1.12:0))
            this.vertex(add(center,radial,size*width),normal,k<3?0xd22c62:j%3?0xff4a85:0xffbf64,1,phase+q,-12,.46,width*size)
          }
          if(k)this.band(6)
        }
      }
    }
    const stride = sides === 10 ? 38 : 24;
    for (let i = 4; i < path.length - 2; i += stride) {
      const { n, s, r, phase } = path[i];
      if (r < 0.064) continue;
      const d = cross(s, n);
      const count = sides === 10 ? 7 : 3;
      for (let j = 0; j < count; j++) {
        const angle = phase + j * 2.38;
        const axis = unit(
          add(add(n, s, Math.cos(angle) * 0.98), d, Math.sin(angle) * 0.66),
        );
        const pos = add(
          add(at[i], axis, 0.36 * r),
          d,
          (j - count * 0.5) * r * 0.31,
        );
        this.cup(
          pos,
          axis,
          d,
          r * (0.55 + 0.64 * (0.5 + 0.5 * Math.sin(angle * 3))),
          angle,
          j % 4 === 0,
        );
      }
    }
  }
  // Folded shelves with rolled lips and a subset of hollow spore cups.
  private cup(
    p: Vec,
    n: Vec,
    d: Vec,
    r: number,
    phase: number,
    hollow: boolean,
  ) {
    const s = unit(cross(n, d)),
      x = cross(s, n);
    const profile = hollow
      ? [
          [0.05, -0.28],
          [0.7, 0.09],
          [1, 0.84],
          [0.88, 1.04],
          [0.68, 0.94],
          [0.5, 0.45],
          [0.001, 0.26],
        ]
      : [
          [0.04, -0.47],
          [0.67, -0.11],
          [1, 0.14],
          [0.94, 0.28],
          [0.59, 0.44],
          [0.001, 0.52],
        ];
    const sides = 16;
    for (let i = 0; i < profile.length; i++) {
      const [w, h] = profile[i],
        prev = profile[Math.max(0, i - 1)],
        next = profile[Math.min(profile.length - 1, i + 1)];
      for (let j = 0; j < sides; j++) {
        const a = (j * tau) / sides;
        const radial = add(
          mul(x, Math.cos(a)),
          s,
          Math.sin(a) * (hollow ? 1 : 1.49),
        );
        const lip =
          0.11 * Math.sin(a * 3 + phase) + 0.064 * Math.sin(a * 4 - phase);
        const point = add(
          add(p, n, r * (h + lip * w)),
          radial,
          w * r * (1 + lip),
        );
        const normal = unit(
          add(mul(radial, next[1] - prev[1]), n, prev[0] - next[0]),
        );
        const colour = [
          0x370e2d,
          0x853446,
          0xec6152,
          0xff996b,
          0xbf3655,
          hollow ? 0x621032 : 0x9f2157,
          0x300e28,
        ][i];
        this.vertex(
          point,
          normal,
          colour,
          0.91 + 0.08 * Math.cos(phase),
          phase + h,
          -12,
          0,
          r * (i === 2 || i === 3 ? 0.16 : hollow ? 0.33 : 0.73),
        );
      }
      if (i) this.band(sides);
    }
  }
}
