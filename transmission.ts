import * as pc from "playcanvas";
import { Shape, entity, v, add, up, cyan, ink, pink, gold, tau } from "./art";

// Close-up sets outside the playable belt. No collision bodies or simulation clocks.
export class Transmission {
  private rig = new pc.Entity("Last Light signal");
  private prop: pc.Entity;
  private focus = v();
  private origin = v(0, 132, 0);
  private lights: pc.Entity[] = [];
  private staticPose: boolean;
  constructor(
    public chapter: number,
    parent: pc.Entity,
    reduced: boolean,
  ) {
    this.staticPose = reduced;
    parent.addChild(this.rig);
    this.rig.setPosition(this.origin);
    const set = new Shape(),
      prop = new Shape();
    set.kind = prop.kind = 3;
    const brass = 0xb37942,
      ivory = 0xe1d6ba;
    // Ribbed pressure window and console rim, looking out toward the nebula.
    for (let j = 0; j < 28; j++) {
      const angle = (j * tau) / 28;
      const at = (a: number, r: number, z: number) =>
        v(Math.cos(a) * r, 0.64 + Math.sin(a) * r, z);
      for (const r of [1.55, 1.82, 2.1, 2.4])
        set.tube(
          at(angle, r, -1.9),
          at(angle + tau / 28, r, -1.9),
          0.18,
          0.18,
          j % 3 ? ink : 0x434051,
          0,
          7,
        );
      set.tube(
        at(angle, 1.39, -1.81),
        at(angle + 0.19, 1.39, -1.81),
        0.017,
        0.017,
        j % 4 ? cyan : gold,
        0.56,
        5,
      );
    }
    set.tube(v(0, -0.35), v(0, 0), 2.62, 2.55, 0x302c3a, 0, 44);
    for (const r of [0.87, 0.89, 1.07])
      set.ring(v(0, 0.008), r, 0.012, brass, 42);
    if (chapter === 1) {
      set.tube(v(0, 0.006), v(0, 0.061), 0.61, 0.67, ivory, 0, 44);
      set.tube(v(0, 0.05), v(0, 0.72), 0.34, 0.405, ivory, 0, 44);
      set.ring(v(0, 0.72), 0.4, 0.023, brass, 48);
      set.tube(v(0, 0.721), v(0, 0.726), 0.38, 0.38, 0x36160a, 0, 44);
      set.ring(v(0, 0.18), 0.352, 0.016, 0x199ea8, 44);
      set.sweep(
        [
          v(0.33, 0.57),
          v(0.6, 0.65),
          v(0.72, 0.45),
          v(0.63, 0.22),
          v(0.33, 0.18),
        ],
        [0.053, 0.067, 0.064, 0.059, 0.046],
        [ivory],
        0,
        10,
      );
      // The crystal Dev keeps by the window.
      set.tube(
        v(-0.9, 0.03, -0.64),
        v(-0.99, 0.47, -0.71),
        0.19,
        0.135,
        0x1288ae,
        0.47,
        6,
      );
      set.tube(
        v(-0.99, 0.47, -0.71),
        v(-1.03, 0.71, -0.75),
        0.135,
        0,
        cyan,
        0.86,
        6,
      );
      prop.tube(v(), v(-0.16, 0.64, 0.08), 0.021, 0.031, 0xc9c0b8, 0, 10);
      prop.orb(v(-0.16, 0.65, 0.08), 0.047, 0.083, brass, 0, 12);
      this.focus = v(0, 0.63, 0);
    } else if (chapter === 2) {
      // One amber light per occupied berth. The membrane feeds a shared air line.
      for (let i = 0; i < 47; i++) {
        const a = (tau * i) / 47;
        const pin = v(Math.cos(a) * 0.78, 0.04, Math.sin(a) * 0.78);
        set.tube(pin, add(pin, up, 0.09), 0.035, 0.034, gold, 0.86, 7);
      }
      for (const side of [-1, 1]) {
        const x = 0.27 * side;
        prop.kind = 2;
        prop.sweep(
          [v(x, 0.17), v(x, 0.29), v(x, 0.64), v(x, 0.97), v(x, 1.08)],
          [0.058, 0.21, 0.259, 0.153, 0.018],
          [0x691445, 0xb7316a, 0xf3476c, 0xff864b],
          0.36,
          18,
          0.16,
        );
        for (let j = 0; j < 9; j++) {
          const a = (j * tau) / 9;
          const at = (y: number, r: number) =>
            v(x + r * Math.cos(a), y, r * Math.sin(a));
          prop.sweep(
            [
              at(0.05, 0.32),
              at(0.34, 0.23),
              at(0.65, 0.267),
              at(0.99, 0.14),
              v(0, 1.16),
            ],
            [0.029, 0.016, 0.012, 0.019, 0.024],
            [cyan, 0x88164f, pink],
            0.49,
            6,
          );
        }
      }
      set.tube(v(0, 1.15), v(0, 1.86), 0.078, 0.097, ink, 0, 12);
      for (let j = 0; j < 8; j++)
        set.ring(v(0, 1.18 + 0.08 * j), 0.091, 0.011, cyan, 14);
      this.focus = v(0, 0.58);
    } else {
      // Winch. The moving drum strains against living strands fixed to the deck.
      for (let j = 0; j < 16; j++) {
        const a = (j * tau) / 16;
        const q = v(0, Math.cos(a) * 0.38, Math.sin(a) * 0.38);
        prop.tube(
          add(q, v(-0.57)),
          add(q, v(0.57)),
          0.081,
          0.081,
          j % 4 ? 0x474355 : gold,
          0.04,
          7,
        );
      }
      for (const side of [-1, 1]) {
        const x = side * 0.6;
        prop.tube(v(x), v(x * 1.18), 0.51, 0.47, brass, 0, 28);
        set.tube(v(x * 1.24), v(x * 1.24, 0.76), 0.136, 0.126, ink, 0, 10);
      }
      for (let j = -3; j <= 3; j++) {
        const x = j * 0.137;
        const vine = [
          v(1.68 * x, 0.01, 0.95),
          v(x + 0.17 * Math.sin(j * 4), 0.14, 0.59),
          v(x + 0.13 * Math.sin(j), 0.44, 0.54),
          v(x - 0.09, 0.72, 0.52),
          v(x - 0.16 * Math.cos(j), 1, 0.45),
          v(x, 1.24, 0.17),
          v(x + 0.1 * Math.sin(j), 1.23, -0.22),
          v(x * 1.4, 0.86, -0.56),
          v(x * 1.4, 0.03, -0.99),
        ];
        set.sweep(
          vine,
          [0.014, 0.074, 0.047, 0.062, 0.064, 0.095, 0.065, 0.048, 0.025].map(
            (r) => r * (j % 2 ? 0.55 : 1),
          ),
          [0x631445, pink, 0xad2056, 0x661438],
          0.28,
          9,
        );
        if (j % 2)
          set.sweep(
            [
              vine[2],
              v(x - 0.14, 0.57, 0.59),
              v(x - 0.23, 0.84, 0.55),
              vine[5],
            ],
            [0.012, 0.021, 0.008, 0.004],
            [0xff9c58, pink],
            0.9,
            6,
          );
      }
      this.focus = v(0, 0.72, 0.12);
    }
    entity(set.mesh(), this.rig);
    this.prop = entity(prop.mesh(), this.rig);
    for (let i = 0; i < 3; i++) {
      const wave = new Shape();
      wave.ring(v(), 1, 0.014, chapter === 1 ? gold : cyan, 42);
      this.lights.push(entity(wave.mesh(), this.rig));
    }
  }
  draw(
    seconds: number,
    cam: pc.Entity,
    ctx: CanvasRenderingContext2D,
    subtitles: boolean,
  ) {
    const chapter = this.chapter,
      t = this.staticPose ? 2.7 : seconds;
    const u = Math.min(1, t / 6.6),
      pan = u * u * (3 - 2 * u);
    const tap = Math.max(
      0,
      ...[0.64, 0.91, 1.18, 1.86, 2.13].map((k) => 1 - Math.abs(t - k) / 0.14),
    );
    const breath = 0.5 - 0.5 * Math.cos(t * 1.88);
    if (chapter === 1) {
      this.prop.setLocalPosition(-0.24, 0.72, 0.08);
      this.prop.setLocalEulerAngles(0, 0, 10 + tap * 15);
    } else if (chapter === 2) {
      this.prop.setLocalScale(
        0.9 + breath * 0.13,
        0.94 + breath * 0.06,
        0.86 + breath * 0.19,
      );
    } else {
      this.prop.setLocalPosition(0, 0.72, 0);
      this.prop.setLocalEulerAngles(
        Math.sin(t * 4) * 6 - 11 * Math.sin(t * 1.4),
        0,
        0,
      );
    }
    this.lights.forEach((e, j) => {
      const phase = (t * 0.8 + j / 3) % 1,
        r = chapter === 1 ? 0.1 + phase * 0.26 : 0.09;
      e.enabled = chapter !== 3;
      e.setLocalPosition(0, chapter === 1 ? 0.731 : 1.17 + 0.58 * phase, 0);
      e.setLocalScale(r, r * (1 - phase), r);
    });
    const from =
      chapter === 2
        ? v(-1.14 + pan * 1.96, 2.71 - pan * 1.75, 2.3)
        : v(-1.31 + pan * 1.95, 1.69 - 0.38 * pan, 3.22 - 0.83 * pan);
    cam.setPosition(add(this.origin, from));
    cam.lookAt(add(this.origin, this.focus), up);
    cam.camera!.fov = chapter === 1 ? 36 : 43;
    const W = ctx.canvas.width,
      H = ctx.canvas.height,
      h = H * 0.108;
    ctx.save();
    ctx.fillStyle = "#060617";
    ctx.fillRect(0, 0, W, h);
    ctx.fillRect(0, H - h, W, h);
    ctx.fillStyle = "#8ffef0";
    ctx.textBaseline = "middle";
    ctx.font = "800 " + Math.max(13, H * 0.033) + "px Barlow Condensed";
    ctx.fillText(
      [
        "",
        "LAST LIGHT    /    GALLEY",
        "LAST LIGHT    /    47 BERTHS OCCUPIED",
        "LAST LIGHT    /    CRADLE WINCH",
      ][chapter],
      0.045 * W,
      h * 0.5,
      W * 0.7,
    );
    ctx.fillStyle = "white";
    if (subtitles)
      ctx.fillText(
        [
          "",
          "MARA   ·   Leave the kettle on.",
          "INEZ   ·   They’re breathing for us.",
          "SOL   ·   That’s the cable. See what’s wrapped round it?",
        ][chapter],
        0.045 * W,
        H - h * 0.5,
        W * 0.9,
      );
    ctx.restore();
  }
  destroy() {
    this.rig.destroy();
  }
}
