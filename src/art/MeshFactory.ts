/**
 * MeshFactory — uploads pure `MeshData` through the verified PlayCanvas Mesh API
 * (`Mesh#setPositions/setNormals/setColors32/setIndices/update`) and builds hardware-instanced
 * mesh instances (`MeshInstance#setInstancing` with `VertexFormat.getDefaultInstancingFormat`).
 * Every GPU resource is registered on the owning ResourceScope for teardown.
 */
import {
  BoundingBox,
  BUFFER_STATIC,
  Mesh,
  MeshInstance,
  PRIMITIVE_TRIANGLES,
  Vec3,
  VertexBuffer,
  VertexFormat,
  type GraphicsDevice,
  type Material,
} from 'playcanvas';
import type { ResourceScope } from '../app/ResourceScope';
import type { MeshData } from '../world/PlanetGeometry';

export function createMesh(device: GraphicsDevice, data: MeshData, scope: ResourceScope): Mesh {
  const mesh = new Mesh(device);
  mesh.setPositions(data.positions);
  mesh.setNormals(data.normals);
  mesh.setColors32(data.colors);
  mesh.setIndices(data.indices);
  mesh.update(PRIMITIVE_TRIANGLES);
  scope.own(mesh);
  return mesh;
}

/**
 * Create an instanced mesh instance drawing `mesh` once per 4×4 matrix in `matrices`
 * (column-major, 16 floats each). The owning render component must set `customAabb` to enclose
 * all instances (culling and shadow-caster selection use it).
 */
export function createInstanced(device: GraphicsDevice, mesh: Mesh, material: Material, matrices: Float32Array, scope: ResourceScope): MeshInstance {
  const count = matrices.length / 16;
  const format = VertexFormat.getDefaultInstancingFormat(device);
  const vb = new VertexBuffer(device, format, count, { usage: BUFFER_STATIC, data: matrices });
  scope.own(vb);
  const mi = new MeshInstance(mesh, material);
  mi.setInstancing(vb);
  return mi;
}

export function sphereBounds(cx: number, cy: number, cz: number, r: number): BoundingBox {
  return new BoundingBox(new Vec3(cx, cy, cz), new Vec3(r, r, r));
}

/** Like `createMesh` but with a UV0 stream (soft additive sprites sampling the glow texture). */
export function createMeshWithUvs(device: GraphicsDevice, data: MeshData, uvs: Float32Array, scope: ResourceScope): Mesh {
  const mesh = new Mesh(device);
  mesh.setPositions(data.positions);
  mesh.setNormals(data.normals);
  mesh.setColors32(data.colors);
  mesh.setUvs(0, uvs);
  mesh.setIndices(data.indices);
  mesh.update(PRIMITIVE_TRIANGLES);
  scope.own(mesh);
  return mesh;
}
