import type { Shape } from "./art";
import { v, up, X, Z, tau, add, type Vec } from "./vectors";
import { oddities } from "./collection.ts";
const dark = 0x151a30,
  pearl = 0xffedcf,
  brass = 0xd99744;
function hoop(
  g: Shape,
  c: Vec,
  u: Vec,
  b: Vec,
  r: number,
  th: number,
  color: number,
  lit = 0,
  count = 20,
) {
  const at = (j: number) =>
    add(
      add(c, u, r * Math.cos((tau * j) / count)),
      b,
      r * Math.sin((tau * j) / count),
    );
  for (let j = 0; j < count; j++)
    g.tube(at(j), at(j + 1), th, th, color, lit, 7);
}
// A tiny version of the mechanism leaves the tool and lives in the level.
export function mascot(g: Shape, i: number) {
  const { glow: l, body: c } = oddities[i - 5],
    o = v();
  const at = (a: number, r: number, y = 0) =>
    v(r * Math.cos(a), y, r * Math.sin(a));
  if (i === 5) {
    g.orb(o, 0.34, 0.066, c, 0, 14);
    hoop(g, o, X, Z, 0.335, 0.025, l, 1);
    for (let j = 0; j < 5; j++)
      g.sweep(
        [
          at(j * 1.257, 0.11, 0.052),
          at(j * 1.257 + 0.3, 0.23, 0.054),
          at(j * 1.257 + 0.7, 0.34, 0.022),
        ],
        [0.022, 0.035, 0.006],
        [pearl, l],
        0.55,
      );
  } else if (i === 6) {
    for (let j = 0; j < 8; j++)
      g.tube(
        at(j * 0.785, 0.45, -0.28),
        at(j * 0.785, 0.68, 0.4 + (j % 3) * 0.2),
        0.109,
        0.004,
        l,
        0.65,
        5,
      );
  } else if (i === 7) {
    g.sweep(
      [v(0, -0.68), v(0.1, -0.24), o],
      [0.17, 0.067, 0.1],
      [0x316535, 0x8acc36],
    );
    for (let j = 0; j < 9; j++)
      g.orb(at((j * tau) / 9, 0.32, 0.08), 0.15, 0.22, j % 2 ? l : c, 0.48);
    g.orb(v(0, 0.12), 0.26, 0.22, brass, 0.3);
    for (const s of [-1, 1])
      g.orb(v(s * 0.105, 0.17, 0.212), 0.04, 0.065, dark, 0);
  } else if (i === 8) {
    g.orb(o, 0.36, 0.27, c, 0.27);
    hoop(g, o, X, Z, 0.35, 0.028, l, 1);
    for (let j = 0; j < 6; j++)
      g.orb(at((j * tau) / 6, 0.3, 0.14), 0.078, 0.09, l, 0.88);
    g.tube(v(0, 0.185), v(0, 0.28), 0.23, 0.25, brass);
  } else if (i === 9) {
    hoop(g, o, X, Z, 1, 0.014, l, 0.95, 32);
  } else if (i === 10) {
    hoop(g, o, X, Z, 0.34, 0.022, brass, 0.78);
    for (let j = 0; j < 12; j++)
      g.tube(
        at((j * tau) / 12, 0.26),
        at((j * tau) / 12, 0.32),
        0.014,
        0.012,
        l,
        1,
      );
    g.tube(o, v(0.22, 0, 0.01), 0.025, 0.016, l, 1);
  } else if (i === 12) {
    g.tube(v(0, -0.78), v(0, 0.17), 0.045, 0.091, c, 0, 9);
    g.orb(o, 0.12, 0.13, l, 1);
    hoop(g, v(0, 0.12), X, Z, 0.139, 0.022, pearl, 0.5);
  } else if (i === 13) {
    g.orb(o, 0.124, 0.098, l, 0.92);
    for (const s of [-1, 1]) {
      g.orb(v(0.145 * s, 0.082), 0.103, 0.027, pearl, 0.55);
      g.orb(v(0.038 * s, 0.024, 0.109), 0.023, 0.032, dark, 0);
    }
  } else if (i === 14) {
    g.orb(o, 0.53, 0.48, c, 0.25, 14);
    for (let j = 0; j < 7; j++)
      g.orb(at((j * tau) / 7, 0.42), 0.23, 0.25, j % 2 ? l : 0xff8ac4, 0.45);
    for (const s of [-1, 1])
      g.orb(v(0.135 * s, 0.24, 0.419), 0.062, 0.077, dark, 0);
    g.tube(v(0, -0.41), v(0, -0.55), 0.04, 0.099, l, 0.82);
  }
}
export function curiosity(g: Shape, i: number) {
  const { glow: l, body: c } = oddities[i - 5];
  const axial = (z: number) => v(0, 0.025, z);
  // The mechanism continues past the readout, on the side facing the eye.
  const pod = v(-0.119, 0.111, -0.104);
  g.sweep(
    [v(-0.077, 0.078, 0.043), pod, v(-0.118, 0.069, -0.267)],
    [0.027, 0.046, 0.036],
    [dark, c, brass],
    0,
    12,
  );
  g.kind = -22;
  if (i === 5) {
    for (let j = 0; j < 3; j++) {
      const o = add(pod, up, 0.019 * j);
      g.orb(o, 0.063, 0.012, c, 0, 16);
      hoop(g, o, X, Z, 0.062, 0.006, l, 0.77, 16);
    }
  } else if (i === 6) {
    for (let j = 0; j < 4; j++) {
      const b = add(pod, Z, 0.04 - 0.042 * j);
      g.tube(
        b,
        add(b, v(-0.038, 0.054 + 0.012 * j, -0.03)),
        0.023,
        0.002,
        j % 2 ? l : 0x518cf7,
        0.45,
        5,
      );
    }
  } else if (i === 7) {
    for (let j = 0; j < 8; j++) {
      const a = (j * tau) / 8;
      g.orb(
        add(pod, v(0.049 * Math.cos(a), 0.035 + 0.049 * Math.sin(a), 0)),
        0.022,
        0.023,
        l,
        0.42,
      );
    }
    g.orb(add(pod, v(0, 0.035, 0.018)), 0.035, 0.036, brass, 0.22);
    g.orb(add(pod, v(-0.012, 0.038, 0.047)), 0.014, 0.018, dark);
  } else if (i === 8) {
    g.orb(pod, 0.055, 0.069, c, 0.24);
    for (let j = 0; j < 3; j++)
      hoop(g, add(pod, up, j * 0.022 - 0.02), X, Z, 0.056, 0.005, l, 0.87);
    g.tube(add(pod, up, 0.055), add(pod, up, 0.073), 0.042, 0.044, brass);
  } else if (i === 9) {
    for (let j = 0; j < 3; j++) {
      const a = add(pod, Z, 0.058 - j * 0.047);
      g.tube(a, add(a, Z, -0.044), 0.044, 0.056, dark, 0, 14);
      hoop(g, a, X, up, 0.046, 0.008, j === 1 ? pearl : l, 0.68);
    }
  } else if (i === 10) {
    const o = add(pod, v(0.001, 0.02, 0.031));
    g.tube(o, add(o, Z, -0.063), 0.051, 0.048, dark, 0, 18);
    hoop(g, o, X, up, 0.052, 0.007, l, 0.48);
    for (let j = 0; j < 8; j++) {
      const a = (j * tau) / 8;
      g.orb(
        add(o, v(0.04 * Math.cos(a), 0.04 * Math.sin(a), 0.003)),
        0.004,
        0.005,
        pearl,
        0.52,
      );
    }
    for (const a of [0.8, 2.91])
      g.tube(
        add(o, Z, 0.003),
        add(o, v(0.031 * Math.cos(a), 0.031 * Math.sin(a), 0.004)),
        0.004,
        0.002,
        l,
        0.95,
      );
  } else if (i === 11) {
    for (let j = 0; j < 3; j++) {
      const a = add(pod, Z, 0.053 - 0.032 * j);
      g.sweep(
        [
          v(-0.08, 0.084, 0.065 - j * 0.023),
          add(a, v(-0.042, 0.023, 0)),
          add(a, v(-0.023, 0.061, -0.061)),
          v(-0.1, 0.085, -0.238),
        ],
        [0.011, 0.014, 0.013, 0.02],
        [c, l, brass],
        0.49,
        8,
      );
    }
  } else if (i === 12) {
    for (let j = 0; j < 10; j++)
      hoop(
        g,
        add(pod, up, j * 0.01 - 0.024),
        X,
        Z,
        j % 9 ? 0.036 : 0.05,
        0.005,
        j % 9 ? l : brass,
        j % 9 ? 0.62 : 0,
        14,
      );
  } else if (i === 13) {
    for (let j = 0; j < 3; j++) {
      const a = add(pod, v(-0.038 * (j % 2), 0.023 * j, -0.036 * j));
      g.orb(a, 0.032, 0.031, l, 0.87);
      for (const s of [-1, 1]) {
        g.orb(add(a, v(0.012 * s, 0.011, 0.027)), 0.005, 0.009, dark);
        g.orb(add(a, v(0.03 * s, 0.032, -0.01)), 0.024, 0.009, pearl, 0.32);
      }
    }
  } else {
    g.orb(pod, 0.055, 0.06, l, 0.47, 16);
    for (const s of [-1, 1]) {
      g.orb(add(pod, v(0.019 * s, 0.014, 0.05)), 0.009, 0.014, dark);
      g.tube(
        add(pod, v(0.023 * s, 0.045, 0)),
        add(pod, v(0.04 * s, 0.092, -0.02)),
        0.011,
        0.002,
        brass,
      );
    }
  }
  g.kind = 3;
  // Ribbed ceramic cradle holds each mechanism clear of the common display.
  g.tube(axial(-0.18), axial(-0.71), 0.111, 0.074, dark, 0, 16);
  for (let j = 0; j < 6; j++) {
    const z = -0.207 - 0.073 * j;
    g.tube(
      axial(z),
      axial(z - 0.055),
      0.12 - j * 0.006,
      0.111 - j * 0.006,
      j % 2 ? c : dark,
      0,
      16,
    );
    g.tube(axial(z - 0.055), axial(z - 0.068), 0.099, 0.099, l, 0.8, 16);
  }
  for (const s of [-1, 1]) {
    g.sweep(
      [
        v(0.089 * s, 0.04, -0.13),
        v(0.121 * s, 0.066, -0.23),
        v(0.096 * s, 0.067, -0.59),
        axial(-0.8),
      ],
      [0.028, 0.038, 0.03, 0.016],
      [c, brass, c],
      0.02,
      9,
    );
    for (let j = 0; j < 5; j++)
      g.orb(
        v(0.148 * s, 0.076, -0.24 - 0.052 * j),
        0.009,
        0.01,
        j % 2 ? brass : l,
        j % 2 ? 0 : 0.84,
      );
  }
  g.kind = -23;
  const side = (s: number, y: number, z: number) => v(s * 0.144, y, z);
  if (i === 5) {
    for (let j = 0; j < 3; j++) {
      const h = v(0, 0.104 + j * 0.034, -0.54);
      g.orb(h, 0.214, 0.027, j === 1 ? dark : c, 0, 20);
      hoop(g, h, X, Z, 0.212, 0.011, j === 1 ? pearl : l, 0.85);
      for (let k = 0; k < 9; k++) {
        const a = (k * tau) / 9;
        g.orb(
          add(h, v(Math.cos(a) * 0.158, 0.016, Math.sin(a) * 0.158)),
          0.026,
          0.009,
          brass,
          0.2,
        );
      }
    }
    g.tube(v(0, 0.17, -0.54), v(0, 0.209, -0.54), 0.054, 0.039, l, 0.68, 14);
  } else if (i === 6) {
    g.kind = -21;
    for (const s of [-1, 1])
      for (let j = 0; j < 6; j++) {
        const p = v(s * (0.117 + j * 0.008), 0.078, -0.26 - j * 0.075),
          t = add(p, v(s * 0.04, 0.11 + 0.064 * Math.sin(0.6 * j), -0.076));
        g.tube(p, t, 0.045, 0.018, j % 2 ? l : 0x6a99ff, 0.48, 5);
        g.tube(t, add(t, v(0, 0.025, -0.017)), 0.018, 0.001, pearl, 0.9, 5);
        g.orb(p, 0.055, 0.054, c, 0);
      }
  } else if (i === 7) {
    g.kind = -22;
    for (const s of [-1, 1])
      for (let j = 0; j < 3; j++) {
        const b = side(s, 0.079, -0.32 - j * 0.137),
          a = add(b, v(s * 0.032, 0.132 - 0.027 * j, -0.044));
        g.tube(b, a, 0.034, 0.053, 0x4f943d);
        for (let k = 0; k < 7; k++) {
          const h = (k * tau) / 7;
          g.orb(
            add(a, v(0.058 * Math.cos(h), 0.049 * Math.sin(h), 0)),
            0.031,
            0.038,
            k % 2 ? l : c,
            0.37,
          );
        }
        g.orb(add(a, Z, 0.02), 0.044, 0.045, brass, 0.36);
        g.orb(add(a, Z, 0.054), 0.026, 0.027, dark, 0);
      }
  } else if (i === 8) {
    g.kind = -22;
    for (const s of [-1, 1]) {
      const b = side(s, -0.048, -0.386);
      g.tube(b, add(b, up, 0.244), 0.089, 0.079, c, 0.18, 18);
      for (let k = 0; k < 5; k++)
        hoop(
          g,
          add(b, up, k * 0.049),
          X,
          Z,
          0.085,
          0.009,
          k % 4 ? l : brass,
          k % 4 ? 0.73 : 0,
        );
      g.tube(add(b, up, 0.2), add(b, up, 0.236), 0.091, 0.09, brass, 0, 16);
      for (let j = 0; j < 12; j++) {
        const a = (tau * j) / 12;
        g.orb(
          add(b, v(0.091 * Math.cos(a), 0.213, 0.091 * Math.sin(a))),
          0.009,
          0.019,
          dark,
          0,
        );
      }
      for (let j = 0; j < 3; j++)
        g.orb(
          add(b, v(0.032 * Math.sin(2 * j), 0.019 + j * 0.066, 0.081)),
          0.022,
          0.025,
          pearl,
          0.55,
        );
    }
  } else if (i === 9) {
    for (let j = 0; j < 5; j++) {
      const r = 0.105 + 0.026 * j,
        z = -0.37 - 0.092 * j;
      g.tube(axial(z), axial(z - 0.09), r, r + 0.025, j % 2 ? c : dark, 0, 24);
      hoop(g, axial(z), X, up, r + 0.005, 0.017, j % 2 ? pearl : l, 0.5);
    }
    hoop(g, axial(-0.834), X, up, 0.237, 0.027, c);
    for (let j = 0; j < 14; j++) {
      const a = (tau * j) / 14;
      g.orb(
        v(0.236 * Math.cos(a), 0.025 + 0.236 * Math.sin(a), -0.807),
        0.016,
        0.016,
        l,
        0.91,
      );
    }
  } else if (i === 10) {
    g.kind = -22;
    const o = v(-0.112, 0.144, -0.424);
    g.tube(o, add(o, Z, -0.067), 0.121, 0.123, dark, 0, 28);
    hoop(g, o, X, up, 0.12, 0.014, brass);
    for (let j = 0; j < 12; j++) {
      const h = (j * tau) / 12;
      g.orb(
        add(o, v(0.095 * Math.cos(h), 0.095 * Math.sin(h), 0.004)),
        0.008,
        0.01,
        l,
        1,
      );
    }
    for (const h of [0.92, 3.46])
      g.tube(
        add(o, Z, 0.012),
        add(o, v(0.076 * Math.cos(h), 0.076 * Math.sin(h), 0.014)),
        0.01,
        0.006,
        l,
        0.83,
      );
    for (let k = 0; k < 5; k++)
      hoop(
        g,
        v(0.12, 0.088, -0.283 - 0.068 * k),
        X,
        up,
        0.081,
        0.014,
        k % 2 ? brass : l,
        0.46,
        10,
      );
  } else if (i === 11) {
    g.kind = -21;
    for (const s of [-1, 1]) {
      const h = side(s, 0.108, -0.44);
      g.orb(h, 0.117, 0.118, c, 0.12, 16);
      for (let j = 0; j < 10; j++) {
        const a = (tau * j) / 10,
          d = v(Math.cos(a), Math.sin(a));
        g.sweep(
          [
            add(h, Z, 0.117),
            add(add(h, d, 0.093), Z, 0.079),
            add(h, d, 0.122),
            add(add(h, d, 0.093), Z, -0.08),
            add(h, Z, -0.115),
          ],
          [0.007, 0.011, 0.012, 0.01, 0.005],
          [pearl, l, brass],
          0.64,
        );
      }
      g.sweep(
        [
          add(h, Z, 0.122),
          side(s, 0.125, -0.255),
          side(s, 0.08, -0.18),
          v(s * 0.076, 0.053, -0.14),
        ],
        [0.025, 0.019, 0.014, 0.021],
        [dark, l, c],
        0.29,
      );
    }
  } else if (i === 12) {
    g.kind = -21;
    for (const s of [-1, 1]) {
      const h = side(s, 0.056, -0.299);
      g.tube(h, add(h, up, 0.151), 0.054, 0.054, c);
      for (let j = 0; j < 10; j++)
        hoop(
          g,
          add(h, up, j * 0.016),
          X,
          Z,
          j % 9 ? 0.051 : 0.072,
          0.009,
          j % 9 ? l : brass,
          j % 9 ? 0.68 : 0,
          12,
        );
      g.sweep(
        [
          add(h, up, 0.12),
          v(s * 0.192, 0.148, -0.497),
          v(s * 0.132, 0.162, -0.767),
          v(s * 0.081, 0.141, -0.88),
        ],
        [0.008, 0.007, 0.008, 0.005],
        [l],
        1,
      );
      g.tube(
        side(s, 0.049, -0.58),
        v(s * 0.081, 0.141, -0.88),
        0.034,
        0.013,
        pearl,
      );
    }
  } else if (i === 13) {
    g.kind = -22;
    for (const s of [-1, 1])
      for (let j = 0; j < 4; j++) {
        const h = v(
          s * (0.119 + 0.079 * (j % 2)),
          0.13 + 0.067 * Math.floor(j / 2),
          -0.364 - (j % 2) * 0.024,
        );
        g.tube(h, add(h, Z, -0.254), 0.052, 0.064, c, 0, 6);
        hoop(g, h, X, up, 0.052, 0.009, brass, 0.17, 6);
        g.orb(add(h, Z, 0.01), 0.032, 0.034, l, 0.93);
        for (const k of [-1, 1])
          g.orb(add(h, v(k * 0.014, 0.005, 0.04)), 0.007, 0.009, dark, 0);
      }
  } else {
    for (const s of [-1, 1])
      for (let j = 0; j < 4; j++) {
        const h = side(s, 0.128 + 0.033 * Math.cos(j * 2), -0.3 - j * 0.106);
        g.orb(h, 0.079, 0.097, j % 2 ? c : l, j % 2 ? 0.05 : 0.42, 12);
        for (const k of [-1, 1])
          g.orb(add(h, v(0.024 * k, 0.023, 0.075)), 0.012, 0.019, dark, 0);
        g.tube(
          add(h, up, 0.077),
          add(h, v(s * 0.021, 0.126, -0.032)),
          0.024,
          0.002,
          brass,
          0.16,
        );
      }
  }
  g.kind = 3;
  g.tube(axial(-0.66), axial(-0.902), 0.064, 0.043, dark, 0, 14);
  for (let j = 0; j < 3; j++)
    hoop(
      g,
      axial(-0.727 - 0.079 * j),
      X,
      up,
      0.063,
      0.012,
      j === 1 ? l : brass,
      j === 1 ? 0.95 : 0,
      14,
    );
}
