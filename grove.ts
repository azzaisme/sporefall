import * as pc from "playcanvas";
import { rotation, up, add, v, entity, fruitMaterial, type Vec } from "./art";
import { fruitMesh, fruitGeometry } from "./fruit";
import { behindPlanet } from "./visibility";

type Plant = {
  form: number;
  matrix: pc.Mat4;
  center: Vec;
  h: number;
  bounds: Vec;
  lod: number;
};
type Batch = {
  count: number;
  transforms: Float32Array;
  mi: pc.MeshInstance;
  vb: pc.VertexBuffer;
};
const profiles = Array.from({ length: 5 }, (_, i) => fruitGeometry(i, 2));

// A world keeps its static anchors. Only a change of visibility or tier rewrites
// instance buffers. All nine worlds use the same fifteen indexed mesh resources.
export class Grove {
  private plants: Plant[] = [];
  private groups: Batch[] = [];
  private dirty = true;
  plant(base: Vec, normal: Vec, h: number, id: number) {
    const k = this.plants.length;
    const form = (id * 3 + k * 7) % 5;
    const rot = rotation(normal).mul(
      new pc.Quat().setFromAxisAngle(up, 137.508 * k + id * 31),
    );
    const matrix = new pc.Mat4().setTRS(base, rot, v(h, h, h));
    this.plants.push({
      form,
      matrix,
      center: add(base, normal, h * 0.61),
      h,
      bounds: v(0.76 * h, 0.76 * h, 0.76 * h),
      lod: -1,
    });
  }
  // Project a decimated version of exactly the same canopy into the static bake.
  shadow() {
    const p: number[] = [],
      uv: number[] = [],
      q = v();
    for (const a of this.plants) {
      if (a.h < 1.3) continue;
      const shape = profiles[a.form];
      for (const i of shape.index) {
        const j = i * 3;
        a.matrix.transformPoint(
          q.set(shape.p[j], shape.p[j + 1], shape.p[j + 2]),
          q,
        );
        p.push(q.x, q.y, q.z);
        uv.push(0, 0);
      }
    }
    return { p, uv };
  }
  bind(root: pc.Entity, atlas: pc.Texture, center: Vec) {
    const d = pc.Application.getApplication()!.graphicsDevice;
    for (let i = 0; i < 15; i++) {
      const form = Math.floor(i / 3),
        lod = i % 3;
      const e = entity(fruitMesh(d, form, lod), root);
      const mi = e.render!.meshInstances[0];
      mi.material = fruitMaterial();
      const transforms = new Float32Array(
        16 * this.plants.filter((a) => a.form === form).length,
      );
      const vb = new pc.VertexBuffer(
        d,
        pc.VertexFormat.getDefaultInstancingFormat(d),
        transforms.length / 16,
        { usage: pc.BUFFER_DYNAMIC },
      );
      mi.setInstancing(vb, false);
      mi.setParameter("shadowTile", atlas);
      mi.setParameter("bakedCenter", [center.x, center.y, center.z, 1]);
      mi.visible = false;
      e.once("destroy", () => vb.destroy());
      this.groups.push({ count: 0, mi, vb, transforms });
    }
  }
  show(
    eye: Vec,
    quality: number,
    center: Vec,
    r: number,
    forward: Vec,
    right: Vec,
    vertical: Vec,
    fov: number,
    aspect: number,
  ) {
    const y = Math.tan((fov * Math.PI) / 360),
      x = y * aspect,
      radX = Math.sqrt(1 + x * x),
      radY = Math.sqrt(1 + y * y);
    const near = [1.18, 1.75, 2.45, 3.2][quality];
    const middle = [3.2, 4.4, 6, 7.8][quality];
    for (const a of this.plants) {
      const d = eye.distance(a.center),
        scale = d / a.h;
      const ahead =
        (a.center.x - eye.x) * forward.x +
        (a.center.y - eye.y) * forward.y +
        (a.center.z - eye.z) * forward.z;
      const dx = a.center.x - eye.x,
        dy = a.center.y - eye.y,
        dz = a.center.z - eye.z;
      const outsideX =
        Math.abs(dx * right.x + dy * right.y + dz * right.z) >
        Math.max(0, ahead) * x + a.h * 0.92 * radX;
      const outsideY =
        Math.abs(dx * vertical.x + dy * vertical.y + dz * vertical.z) >
        Math.max(0, ahead) * y + a.h * 0.92 * radY;
      let lod = -1;
      if (
        !outsideX &&
        !outsideY &&
        ahead > -a.h * 0.87 &&
        scale < 26 &&
        !behindPlanet(eye, center, r - 0.72, a.center, a.bounds)
      ) {
        lod =
          scale < near + (a.lod === 0 ? 0.23 : 0) && a.h > 1.55
            ? 0
            : scale < middle + (a.lod === 1 ? 0.5 : 0)
              ? 1
              : 2;
      }
      if (lod !== a.lod) {
        a.lod = lod;
        this.dirty = true;
      }
    }
    if (!this.dirty) return;
    this.dirty = false;
    for (const row of this.groups) row.count = 0;
    for (const a of this.plants)
      if (a.lod >= 0) {
        const row = this.groups[a.form * 3 + a.lod];
        row.transforms.set(a.matrix.data, 16 * row.count++);
      }
    for (const row of this.groups) {
      row.mi.visible = row.count > 0;
      if (!row.count) continue;
      row.vb.setData(row.transforms);
      row.mi.instancingCount = row.count;
    }
  }
}
