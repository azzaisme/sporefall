import * as pc from "playcanvas";
import { v, sub, add, mul, unit, cross, tau, type Vec } from "./vectors.ts";

// Radius, dome depth, lip drop, crown tilt, bend, scallop count and throat height.
// Dimensions are fractions of the original placement height.
export const forms = [
  [0.446, 0.274, 0.07, 0.031, 0.044, 7, 0.748],
  [0.371, 0.325, 0.103, -0.056, -0.068, 5, 0.71],
  [0.515, 0.217, 0.045, 0.065, 0.06, 9, 0.78],
  [0.398, 0.282, 0.121, -0.036, 0.021, 6, 0.765],
  [0.477, 0.235, 0.081, 0.018, -0.05, 11, 0.745],
];
type Grid = (angle: number, t: number) => Vec;
const { sin, cos, PI, pow } = Math;
const saturate = (x: number) => Math.max(0, Math.min(1, x));
const palette = [0xa61354, 0x851541, 0xba206c, 0x931644, 0xab175f];
const cache = new Map<number, pc.Mesh>();
export function fruitMesh(device: pc.GraphicsDevice, variant: number, lod = 0) {
  const key = variant * 3 + lod;
  let mesh = cache.get(key);
  if (!mesh || !mesh.vertexBuffer) {
    const { p, n, c, uv, index } = fruitGeometry(variant, lod);
    mesh = new pc.Mesh(device);
    mesh.setPositions(p);
    mesh.setNormals(n);
    mesh.setColors32(c);
    mesh.setUvs(0, uv);
    mesh.setIndices(index);
    mesh.update();
    mesh.incRefCount();
    cache.set(key, mesh);
  }
  return mesh;
}
export function fruitGeometry(form: number, lod: number) {
  const [R, dome, fall, tilt, bend, flutes, H] = forms[form],
    phase = form * 1.277;
  const p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    index: number[] = [],
    c: number[] = [];
  function vertex(
    pos: Vec,
    normal: Vec,
    kind: number,
    param: number,
    col: number,
    k = 1,
  ) {
    p.push(pos.x, pos.y, pos.z);
    n.push(normal.x, normal.y, normal.z);
    uv.push(kind, param);
    for (const channel of [col >> 16, (col >> 8) & 255, col & 255])
      c.push(Math.min(255, Math.round(channel * k)));
    c.push(0);
  }
  function join(a: number, b: number, c: number, d: number) {
    index.push(a, c, b, b, c, d);
  }
  const spine = (t: number) =>
    v(
      bend * (0.83 * sin(t * 2.3) + 0.21 * sin(t * 5)),
      H * t,
      0.037 * (sin(t * 3.1 + phase) - sin(phase)) * t,
    );
  const origin = spine(1);
  const axis = (a: number) => v(cos(a), 0, sin(a));
  const fold = (a: number) =>
    0.049 * sin(a * 3 + phase) +
    0.027 * cos(a * flutes) +
    0.013 * sin(a * 13 + phase) +
    0.008 * cos(a * 17);
  // Uniform Catmull-Rom interpolation through the collar, recessed hymenium,
  // rolled margin and pileus. Sharing one profile keeps gills attached.
  const knots = [
    [0, 0.153],
    [0.074, 0.133],
    [0.23, 0.091],
    [0.5, 0.061],
    [0.76, 0.053],
    [0.91, 0.061],
    [1, 0.079],
    [1 + 0.056 / H, 0.132],
    [1 + 0.097 / H, R * 0.52],
    [1 + 0.104 / H, R * 0.76],
    [1 + (0.104 - fall * 0.55) / H, R * 0.934],
    [1 + (0.106 - fall) / H, R * 0.994],
    [1 + (0.124 - fall) / H, R * 1.007],
    [1 + (0.156 - fall) / H, R * 0.975],
    [1 + (0.137 - fall * 0.42 + dome * 0.29) / H, R * 0.842],
    [1 + (0.109 + dome * 0.75) / H, R * 0.56],
    [1 + (0.106 + dome * 0.949) / H, R * 0.28],
    [1 + (0.108 + dome) / H, 0],
  ];
  knots[0][0] = -0.105;
  function coord(t: number, k: number) {
    const j = Math.min(16, Math.floor(t)),
      f = t - j;
    const a = knots[Math.max(0, j - 1)][k],
      b = knots[j][k],
      d = knots[j + 1][k];
    const e = j === 16 ? (k === 1 ? -b : d) : knots[j + 2][k];
    return (
      b +
      0.5 *
        f *
        (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)))
    );
  }
  const skin: Grid = (a, t) => {
    const y = coord(t, 0),
      r = coord(t, 1),
      f = saturate((t - 4.8) / 2.4),
      s = r / R;
    const center = y < 1 ? spine(y) : origin.clone();
    center.y = y * H;
    const flute =
      sin(a * 12 + sin(y * 4 + phase) * 1.7) + 0.36 * cos(21 * a - y * 4);
    const base = pow(1 - saturate(y * 3.4), 2) * 0.23 * cos(6 * a + phase);
    const radius = r * (1 + (0.074 * flute + base) * (1 - f) + fold(a) * s * f);
    center.y +=
      f *
      s *
      (tilt * cos(a + phase) +
        0.024 * sin(3 * a + phase) +
        s * (0.011 * sin(a * flutes) + 0.006 * cos(13 * a + phase)));
    return add(center, axis(a), radius);
  };
  // Trace a local vertical chord through the dome. Store the unpigmented
  // transmittance in the existing profile channel so it survives instancing.
  const marginLight = (a: number, t: number, pt: Vec) => {
    if (t < 12) return 0.93;
    const radius = coord(t, 1);
    let low = 6,
      high = 12;
    for (let i = 0; i < 8; i++) {
      const mid = (low + high) * 0.5;
      if (coord(mid, 1) < radius) low = mid;
      else high = mid;
    }
    const thickness = Math.max(0.008, pt.y - skin(a, (low + high) * 0.5).y);
    return Math.exp(-thickness * (12.5 + 1.7 * sin(7 * a + phase)));
  };
  const count = [80, 36, 16, 10][lod];
  const samples = [3, 2, 1, 1][lod];
  // Continuous tangents and wrapped indices, including the seam.
  for (let j = 0; j <= 17 * samples; j++) {
    const t = j / samples;
    for (let i = 0; i < count; i++) {
      const a = (i * tau) / count,
        pt = skin(a, t);
      const dy = sub(
        skin(a, Math.min(17, t + 0.016)),
        skin(a, Math.max(0, t - 0.016)),
      );
      const da = sub(skin(a + 0.009, t), skin(a - 0.009, t));
      const normal = t === 17 ? v(0, 1, 0) : unit(cross(dy, da));
      const vein = pow(
        0.5 + 0.5 * sin(12 * a + 1.7 * sin(phase + (pt.y * 4) / H)),
        9,
      );
      const k =
        0.94 + 0.08 * sin(7 * a + phase + t * 0.27) + 0.05 * cos(a * 4 + t);
      if (t <= 6)
        vertex(
          pt,
          normal,
          -7,
          vein * saturate(t / 2),
          0x601934,
          k + 0.26 * vein,
        );
      else if (t <= 11)
        vertex(pt, normal, -7, lod === 2 ? -2 : -1, 0x631023, k);
      else
        vertex(
          pt,
          normal,
          -7,
          2 + marginLight(a, t, pt),
          t < 12.7 ? 0xe4326a : palette[form],
          k,
        );
      const b = j * count + i,
        d = j * count + ((i + 1) % count);
      if (j) join(b - count, d - count, b, d);
    }
  }
  // Each primary or intercalary lamella has two sides and a rolled lower edge.
  // More tissue at the throat. The lip tapers away into the cap.
  const gills = [128, 56, 0, 0][lod],
    steps = lod === 0 ? 14 : 7,
    across = lod === 0 ? 5 : 3;
  for (let i = 0; i < gills; i++) {
    const short = i % 2 === 1;
    const from = short
      ? 7.96 + 0.81 * sin(i * 2.38 + phase)
      : 5.93 + 0.13 * cos(i * 4.7);
    const to = 11.23 + 0.18 * cos(i * 1.81 + phase);
    const theta = ((i + 0.09 * sin(i * 4.11 + phase)) * tau) / gills;
    const width = (0.89 + 0.16 * cos(i * 4.25 + phase)) * (short ? 0.78 : 1);
    const depth = (0.91 + 0.18 * sin(i * 1.31 + phase)) * (short ? 0.58 : 1);
    const first = p.length / 3;
    for (let j = 0; j <= steps; j++) {
      const f = j / steps,
        t = from + (to - from) * f;
      const a =
        theta +
        0.19 * (1 - (t - 6) / 5.4) ** 2 * sin(phase + 0.67) +
        0.008 * sin(i * 1.34 + f * 6) * sin(PI * f) +
        0.029 * sin(5 * theta + 2 * t) * sin((t - 6) * 0.59);
      const root = skin(a, t),
        tangent = axis(a + PI / 2);
      const outward = unit(
        cross(sub(skin(a, t + 0.025), skin(a, t - 0.025)), tangent),
      );
      const thickness = ((coord(t, 1) * tau) / gills) * 0.245 * width;
      const height =
        depth *
        pow(Math.max(0, sin(f * PI)), 0.68) *
        (0.043 + 0.021 * cos(f * 2.8) + 0.005 * sin(i + f * 12));
      for (let u = 0; u < across; u++) {
        const z = (2 * u) / (across - 1) - 1;
        const drop = 1 - Math.pow(Math.abs(z), 3);
        const pt = add(
          add(root, outward, height * drop - 0.0032),
          tangent,
          thickness * (z + 0.17 * drop * sin(i * 3 + f * 9)),
        );
        const normal = unit(
          add(mul(outward, 1 - Math.abs(z)), tangent, z * 2.7),
        );
        vertex(
          pt,
          normal,
          -6,
          drop,
          short ? 0xe85a21 : 0xff982c,
          (0.86 + 0.14 * cos(i * 1.71)) *
            (0.8 + 0.2 * sin(f * 6 + i * 1.31 + phase)) *
            (0.55 + 0.45 * drop),
        );
        const b = first + j * across + u;
        if (u && j) join(b - across - 1, b - across, b - 1, b);
      }
    }
  }
  // Jewel-like veil remnants grow in uneven groups along the margin.
  if (lod === 0) {
    for (let i = 0; i < 84; i++) {
      const a = tau * i * 0.618034 + phase;
      const t = 12.8 + 2.94 * pow(0.5 + 0.5 * cos(2.27 * i), 2);
      const spot = skin(a, t);
      const outward = unit(
        cross(
          sub(skin(a, t + 0.01), skin(a, t - 0.01)),
          sub(skin(a + 0.01, t), skin(a - 0.01, t)),
        ),
      );
      const bitangent = unit(cross(axis(a + PI / 2), outward)),
        tangent = unit(cross(outward, bitangent));
      const size = 0.004 + 0.012 * pow(0.5 + 0.5 * cos(5 * a + phase), 3);
      const first = p.length / 3;
      for (let j = 0; j <= 3; j++)
        for (let k = 0; k < 7; k++) {
          const z = (tau * k) / 7,
            angle = (j * PI) / 6;
          const delta = add(mul(tangent, cos(z)), bitangent, sin(z));
          const normal = unit(add(mul(outward, sin(angle)), delta, cos(angle)));
          const pos = add(
            add(spot, delta, cos(angle) * size),
            outward,
            (sin(angle) * 0.87 - 0.31) * size,
          );
          vertex(
            pos,
            normal,
            -7,
            2.31 + 0.56 * sin(angle),
            i % 4 === 0 ? 0xff9e66 : 0xe65079,
          );
          const b = first + j * 7 + k,
            d = first + j * 7 + ((k + 1) % 7);
          if (j) join(b - 7, d - 7, b, d);
        }
    }
  }
  // Hanging veil fragments form loose groups with a longer central strand.
  // Both levels start at the same rim coordinates. Local -Y follows gravity.
  const clusters = lod < 2 ? 11 + form : 0;
  let strands = 0;
  for (let i = 0; i < clusters; i++) {
    const center = (tau * (i + 0.26 * sin(i * 7.8 + phase))) / clusters + phase;
    const length = 0.053 + 0.131 * pow(0.5 + 0.5 * sin(i * 4.2 + phase), 2);
    const members = lod === 0 ? 2 + (i % 3) : 1;
    for (let j = 0; j < members; j++) {
      strands++;
      const angle = center + (j % 2 ? 1 : -1) * j * 0.035;
      const root = skin(angle, 11.61);
      const h = length / (1 + j * 0.73);
      const curl = 0.13 * sin(phase + i * 2.9 + j);
      const tangent = axis(angle + PI / 2),
        out = axis(angle);
      const sides = lod === 0 ? 5 : 4,
        segments = lod === 0 ? 8 : 4;
      const first = p.length / 3;
      const pendant = j === 0 && i % 3 !== 1;
      const rows = segments + (pendant ? 3 : 0);
      for (let k = 0; k <= rows; k++) {
        const u = Math.min(1, k / segments),
          tip = k - segments;
        const pos = add(
          add(root, out, h * u * (0.14 + 0.093 * sin(5 * u + angle))),
          tangent,
          h * u * (curl + 0.093 * sin(6 * u + i + j)),
        );
        pos.y += 0.0025 - h * u - Math.max(0, tip) * 0.005;
        const radius =
          tip > 0
            ? [0, 0.0044, 0.005, 0.00038][tip]
            : (0.00175 + 0.0036 * pow(1 - u, 5) - 0.00083 * u) / (1 + 0.25 * j);
        for (let side = 0; side < sides; side++) {
          const a = (tau * side) / sides;
          const normal = unit(
            v(cos(a), tip > 0 ? (tip - 1.5) * 0.8 : 0, sin(a)),
          );
          const point = add(pos, axis(a), radius);
          vertex(
            point,
            normal,
            -8,
            u,
            tip > 0 ? 0xffbf77 : j ? 0xea4872 : 0xff6d44,
          );
          const b = first + k * sides + side,
            d = first + k * sides + ((side + 1) % sides);
          if (k) join(d - sides, b - sides, d, b);
        }
      }
    }
  }
  return { strands, p, n, c, uv, index, gills, count, rings: 17 * samples + 1 };
}
