import * as pc from "playcanvas";
import { add, cross, entity, mul, tau, unit, up, X, type Vec } from "./art";
import type { World } from "./world";

// Keep one dynamic strip per effect. World-space edges follow the same
// uneven radial surface as walking, including at the poles.
const steps = 64;
export class Ripple {
  private ring?: pc.Entity;
  private mesh?: pc.Mesh;
  private positions = new Float32Array(steps * 6);
  constructor(private color: number) {}
  clear() {
    this.ring?.destroy();
    this.ring = undefined;
    this.mesh = undefined;
  }
  update(
    device: pc.GraphicsDevice,
    w: World,
    center: Vec,
    reach: number,
    life: number,
    reduced: boolean,
  ) {
    if (life <= 0) {
      if (this.ring) this.ring.enabled = false;
      return;
    }
    const first = !this.mesh;
    if (!this.mesh) {
      this.mesh = new pc.Mesh(device);
      this.mesh.clear(true, false, steps * 2, steps * 12);
      const indices: number[] = [];
      for (let i = 0; i < steps; i++) {
        const a = i * 2,
          b = (a + 2) % (steps * 2);
        indices.push(
          a,
          b,
          a + 1,
          b,
          b + 1,
          a + 1,
          a + 1,
          b,
          a,
          a + 1,
          b + 1,
          b,
        );
      }
      this.mesh.setIndices(indices);
      const colors: number[] = [],
        uv: number[] = [];
      for (let j = 0; j < steps * 2; j++) {
        colors.push(
          this.color >> 16,
          (this.color >> 8) & 255,
          this.color & 255,
          255,
        );
        uv.push(0, 0);
      }
      this.mesh.setColors32(colors);
      this.mesh.setUvs(0, uv);
    }
    const axis = unit(cross(center, Math.abs(center.y) > 0.95 ? X : up));
    const tangent = cross(center, axis);
    const f = life / 0.42;
    const radius = reduced ? reach : Math.max(0.15, reach * (1 - f ** 3));
    const normals: number[] = [];
    let k = 0;
    for (let j = 0; j < steps; j++) {
      const a = (j * tau) / steps;
      const dir = add(mul(axis, Math.cos(a)), tangent, Math.sin(a));
      for (const r of [radius - 0.09 * f, radius]) {
        const arc = 2 * Math.asin(r / (2 * w.r));
        const normal = add(mul(center, Math.cos(arc)), dir, Math.sin(arc));
        const p = w.point(normal, 0.16);
        this.positions[k++] = p.x;
        this.positions[k++] = p.y;
        this.positions[k++] = p.z;
        if (first) normals.push(center.x, center.y, center.z);
      }
    }
    if (first) this.mesh.setNormals(normals);
    this.mesh.setPositions(this.positions);
    this.mesh.update();
    this.ring ??= entity(this.mesh, w.root, "distant");
    this.ring.enabled = true;
  }
}
