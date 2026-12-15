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
    g.tube(at(0, -0.1), at(0, 0.78), h * 0.13, h * 0.09, 0x703219, 0.04, 9);
    const width = far ? 1 : 2;
    for (let x = -width; x <= width; x++)
      for (let y = -width; y <= width; y++) {
        if (Math.abs(x + y) > width) continue;
        const a = x * 0.117,
          b = 0.68 + (y + x * 0.5) * 0.136;
        const depth = 0.14 + 0.055 * Math.sin(x * 7 + y * 2 + base.x);
        const p = (t: number) => at(a, b, t);
        g.tube(p(-0.115), p(depth), h * 0.087, h * 0.079, 0xd37824, 0.13, 6);
        g.tube(
          p(depth),
          p(depth + 0.012),
          h * 0.079,
          h * 0.071,
          0xffde6c,
          0.41,
          6,
        );
        g.tube(
          p(depth + 0.012),
          p(depth + 0.014),
          h * 0.056,
          h * 0.056,
          (x + y) % 3 ? 0x883119 : 0xffb211,
          (x + y) % 3 ? 0.04 : 0.97,
          6,
        );
        if (!far && y === -width && x >= 0) {
          g.tube(
            p(depth),
            at(a, b - 0.19, depth),
            h * 0.012,
            h * 0.005,
            0xf8951e,
            0.44,
            6,
          );
          g.orb(at(a, b - 0.19, depth), h * 0.017, h * 0.03, c, 0.68, 7);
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
