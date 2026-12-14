// An inner sphere is guaranteed to fit below the lowest point of the
// triangulated surface. Reject a batch only when every corner is past the
// tangent plane AND inside the shadow cone. Both regions are convex.
type Point = { x: number; y: number; z: number };
export function behindPlanet(
  camera: Point,
  planet: Point,
  radius: number,
  box: Point,
  half: Point,
) {
  const dx = planet.x - camera.x,
    dy = planet.y - camera.y,
    dz = planet.z - camera.z;
  const length2 = dx * dx + dy * dy + dz * dz;
  const r2 = radius * radius,
    plane = length2 - r2;
  if (plane <= 0) return false;
  const x = box.x - camera.x,
    y = box.y - camera.y,
    z = box.z - camera.z;
  // Loose leaves and drifting spores can leave the CPU mesh bounds.
  const hx = half.x + 0.35,
    hy = half.y + 0.35,
    hz = half.z + 0.35;
  if (
    x * dx +
      y * dy +
      z * dz -
      Math.abs(dx) * hx -
      Math.abs(dy) * hy -
      Math.abs(dz) * hz <=
    plane
  )
    return false;
  for (let i = 0; i < 8; i++) {
    const a = x + (i & 1 ? hx : -hx),
      b = y + (i & 2 ? hy : -hy),
      c = z + (i & 4 ? hz : -hz);
    const dot = a * dx + b * dy + c * dz;
    if (dot * dot <= plane * (a * a + b * b + c * c)) return false;
  }
  return true;
}
