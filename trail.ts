import { Vec3 } from "playcanvas";

export type Block = { n: Vec3; rad: number };
const angle = (a: Vec3, b: Vec3) =>
  Math.acos(Math.max(-1, Math.min(1, a.dot(b))));

// Check the entire minor arc, including its endpoints. The player's collider
// uses straight chord distances even though movement follows the surface.
export function clearArc(a: Vec3, b: Vec3, r: number, blocks: Block[]) {
  const ab = a.dot(b);
  if (ab < -0.999999) return false;
  for (const block of blocks) {
    const limit = 1 - 0.5 * ((block.rad + 0.42) / r) ** 2;
    const x = a.dot(block.n),
      y = b.dot(block.n);
    if (Math.max(x, y) > limit + 1e-8) return false;
    // An interior maximum occurs when both endpoint derivatives point inward.
    if (y > x * ab && x > y * ab && 1 - ab * ab > 1e-12) {
      if (x * x + y * y - 2 * ab * x * y > limit * limit * (1 - ab * ab))
        return false;
    }
  }
  return true;
}
export function routeSurface(
  start: Vec3,
  end: Vec3,
  r: number,
  blocks: Block[],
) {
  if (clearArc(start, end, r, blocks)) return [start, end];
  const nodes = [start, end];
  // Cardinal waypoints span the ambiguous case of antipodal endpoints.
  for (const axis of [Vec3.UP, Vec3.RIGHT, Vec3.FORWARD]) {
    nodes.push(axis.clone(), axis.clone().mulScalar(-1));
  }
  for (const { n, rad } of blocks) {
    const right = new Vec3()
      .cross(n, Math.abs(n.y) > 0.95 ? Vec3.RIGHT : Vec3.UP)
      .normalize();
    const up = new Vec3().cross(right, n);
    const offset = Math.tan(2 * Math.asin((rad + 0.55) / (2 * r)));
    for (let j = 0; j < 12; j++) {
      const t = (Math.PI * j) / 6;
      nodes.push(
        n
          .clone()
          .addScaled(right, offset * Math.cos(t))
          .addScaled(up, offset * Math.sin(t))
          .normalize(),
      );
    }
  }
  // A* on the visibility graph, built only when the player requests a trail.
  const distance = new Float64Array(nodes.length).fill(Infinity);
  const estimate = nodes.map((q) => angle(q, end));
  const parent = new Int32Array(nodes.length).fill(-1);
  const visited = new Uint8Array(nodes.length);
  distance[0] = 0;
  for (;;) {
    let index = -1,
      best = Infinity;
    for (let j = 0; j < nodes.length; j++) {
      if (!visited[j] && distance[j] + estimate[j] < best) {
        index = j;
        best = distance[j] + estimate[j];
      }
    }
    if (index < 0) return [];
    if (index === 1) {
      const chain = [];
      for (let j = index; j !== -1; j = parent[j]) chain.push(nodes[j]);
      return chain.reverse();
    }
    visited[index] = 1;
    const a = nodes[index];
    for (let j = 1; j < nodes.length; j++) {
      if (visited[j]) continue;
      const cost = distance[index] + angle(a, nodes[j]);
      if (cost >= distance[j] || cost + estimate[j] >= distance[1]) continue;
      if (!clearArc(a, nodes[j], r, blocks)) continue;
      distance[j] = cost;
      parent[j] = index;
    }
  }
}

// Sample at equal arc lengths so arrows retain their spacing across the horizon.
export function sampleTrail(nodes: Vec3[], r: number) {
  const result: Vec3[] = [];
  for (let j = 1; j < nodes.length; j++) {
    const a = nodes[j - 1],
      b = nodes[j],
      arc = angle(a, b);
    if (arc < 1e-6) continue;
    const count = Math.ceil((arc * r) / 0.55),
      sine = Math.sin(arc);
    for (let k = 1; k <= count; k++) {
      const t = k / count;
      result.push(
        a
          .clone()
          .mulScalar(Math.sin((1 - t) * arc) / sine)
          .addScaled(b, Math.sin(t * arc) / sine)
          .normalize(),
      );
    }
  }
  return result;
}
