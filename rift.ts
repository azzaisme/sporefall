import { add, sub, mul, v, tau, type Vec } from "./vectors";

// The field is keyed to simulation time. Off-axis dust and contracting rings
// are projected from world space so their orientation follows the local sky.
export type Rift = {
  source: Vec;
  center: Vec;
  up: Vec;
  age: number;
  travel: number;
  span: number;
  radius: number;
  power: number;
  thrown: boolean;
  resolved: boolean;
};
export function drawRift(
  ctx: CanvasRenderingContext2D,
  field: Rift,
  eye: Vec,
  aim: Vec,
  right: Vec,
  project: (v: Vec) => Vec,
  reduced: boolean,
  flashes: boolean,
  foes: readonly Vec[],
) {
  const { center, source, up, age, travel, span, radius } = field;
  const t = (age - travel) / span,
    tail = age - travel - span;
  const f = travel ? Math.min(1, age / travel) : 1;
  const p =
    f < 1
      ? add(v().lerp(source, center, f), up, Math.sin(f * Math.PI) * 1.35)
      : center;
  if (sub(p, eye).dot(aim) < 0.55) return;
  const q = project(p),
    unit = q.distance(project(add(p, right)));
  if (!Number.isFinite(unit)) return;
  const size = Math.min(unit * radius, ctx.canvas.height * 0.52);
  if (
    q.x < -size ||
    q.y < -size ||
    q.x > ctx.canvas.width + size ||
    q.y > ctx.canvas.height + size
  )
    return;
  const collapse = Math.max(0, Math.min(1, t));
  const fade = Math.max(0, 1 - Math.max(0, tail) / 0.42);
  const count = reduced ? 12 : field.thrown ? 78 : 28;
  const core = Math.max(
    3,
    Math.min(
      size * (t < 0 ? 0.032 : 0.055 + 0.086 * collapse),
      ctx.canvas.height * 0.068,
    ),
  );
  // Compare in screen space so an overlapping silhouette stays visible
  // even if it lies in front of the implosion.
  let opacity = 1;
  for (const foe of foes) {
    if (sub(foe, eye).dot(aim) <= .1) continue;
    const screen = project(foe);
    const separation = Math.hypot(q.x-screen.x,q.y-screen.y);
    const radius = Math.max(2*core, unit*.7);
    opacity = Math.min(opacity, .19 + .81*Math.min(1,Math.max(0,separation/radius-.8)));
  }
  ctx.save();
  ctx.translate(q.x, q.y);
  ctx.globalAlpha = fade * opacity;
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, core * 3.8);
  glow.addColorStop(0, "#92ecff");
  glow.addColorStop(0.26, "#8854ffaf");
  glow.addColorStop(1, "#6217c500");
  ctx.fillStyle = glow;
  ctx.fillRect(-core * 4, -core * 4, core * 8, core * 8);
  const ring = (x: number, y: number, color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.ellipse(0, 0, x, y, -0.34, 0, tau);
    ctx.stroke();
  };
  if (t >= 0 && tail < 0) {
    const pull = reduced ? 0.34 : Math.pow(1 - collapse, 1.65);
    for (let i = 0; i < count; i++) {
      const phase = (i * 0.61803 + (reduced ? 0 : age * 0.91)) % 1;
      const r = core + size * phase * (0.09 + 0.72 * pull);
      const a = i * 2.39996 + (reduced ? 0 : age * 3.3 + phase * 2.5);
      ctx.strokeStyle = i % 3 ? "#b188ff" : "#8effff";
      ctx.lineWidth = i % 5 ? 1 : 2;
      ctx.globalAlpha = (1 - phase * 0.68) * 0.85 * (.4 + .6 * opacity);
      ctx.beginPath();
      ctx.moveTo(r * Math.cos(a), r * Math.sin(a) * 0.82);
      ctx.lineTo(
        r * 0.83 * Math.cos(a + 0.14),
        r * 0.83 * Math.sin(a + 0.14) * 0.82,
      );
      ctx.stroke();
    }
    ctx.globalAlpha = 0.52;
    ring(core + size * pull * 0.64, core + size * pull * 0.21, "#ae88ff", 1.4);
    ctx.globalAlpha = 1;
  }
  if (tail < 0) {
    ctx.globalAlpha = opacity;
    ctx.fillStyle = "#060317";
    ctx.beginPath();
    ctx.arc(0, 0, core, 0, tau);
    ctx.fill();
    ctx.globalAlpha = .4 + opacity*.6;
    ring(core, core, "#f8eaff", 1.7);
    ring(core * 1.92, core * 0.43, "#64faff", 2.4);
  } else {
    const r = core + size * (reduced ? 0.21 : 0.66 * (1 - fade * fade));
    ring(r, r * 0.79, "#60edff", 1 + fade * 3);
    ring(r * 0.85, r * 0.62, "#cd75ff", 2);
    if (flashes && !reduced) ring(r * 0.61, r * 0.42, "#fff6f8", fade * 3);
  }
  ctx.restore();
}
