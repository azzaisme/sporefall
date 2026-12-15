import * as pc from "playcanvas";
export const V = pc.Vec3,
  v = (x = 0, y = 0, z = 0) => new V(x, y, z),
  up = v(0, 1),
  X = v(1),
  Z = v(0, 0, 1),
  tau = Math.PI * 2;
export type Vec = pc.Vec3;
export const add = (a: Vec, b: Vec, k = 1) => a.clone().addScaled(b, k),
  sub = (a: Vec, b: Vec) => a.clone().sub(b),
  mul = (a: Vec, k: number) => a.clone().mulScalar(k),
  unit = (a: Vec) => a.clone().normalize(),
  cross = (a: Vec, b: Vec) => v().cross(a, b),
  rotation = (a: Vec) => new pc.Quat().setFromDirections(up, a);
