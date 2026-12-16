// Called inside the running PlayCanvas page. Read back indexed terrain and the
// instancing transforms rather than sampling World.height() or actor origins.
export function inspectGeometry() {
  const { worlds, move } = window.qa("geometryAudit");
  const issues = [],
    counts = {
      plants: 0,
      trunks: 0,
      rocks: 0,
      actors: 0,
      terrain: 0,
      unblockedTall: 0,
      missing: 0,
    };
  let maxGap = 0;
  for (const w of worlds) {
    const v = () => w.c.clone().set(0, 0, 0);
    const positions = [],
      indices = [];
    w.fine.getPositions(positions);
    w.fine.getIndices(indices);
    const cols = 288,
      rows = 152;
    const point = (i) =>
      v()
        .set(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2])
        .sub(w.c);
    const up = v().set(0, 1, 0);
    // Candidate triangles for the actual radial ray. Skip the degenerate
    // longitude at a pole. The north fan is appended after the regular rows.
    function surface(n) {
      const x = Math.floor(
        ((1 + Math.atan2(n.z, n.x) / (Math.PI * 2)) % 1) * cols,
      );
      const band = Math.min(
        rows - 1,
        Math.floor(
          (Math.acos(Math.max(-1, Math.min(1, n.y))) / Math.PI) * rows,
        ),
      );
      // Edges follow great-circle chords, not exact latitude lines.
      for (const y of [band, band - 1, band + 1]) {
        if (y < 0 || y >= rows) continue;
        const first =
          y === 0
            ? indices.length - 3 * cols + 3 * x
            : 6 * cols * (y - 1) + (y === rows - 1 ? 3 : 6) * x;
        for (
          let j = first;
          j < first + (y > 0 && y < rows - 1 ? 6 : 3);
          j += 3
        ) {
          const a = point(indices[j]),
            b = point(indices[j + 1]),
            c = point(indices[j + 2]);
          const normal = v().cross(b.clone().sub(a), c.clone().sub(a));
          if (normal.dot(n) <= 0) continue;
          const t = normal.dot(a) / normal.dot(n);
          if (
            [
              [a, b],
              [b, c],
              [c, a],
            ].every(([i, k]) => v().cross(i, k).dot(n) > -0.00005)
          )
            return t;
        }
      }
      throw Error("Missing terrain under world " + w.id + " band " + band);
    }
    const fail = (message) => issues.push(w.id + " " + message);
    const items = new Set();
    for (const o of w.items) {
      if (items.has(o.e) || o.e.parent !== w.actors)
        fail("duplicate or stale actor " + o.t);
      items.add(o.e);
      counts.actors++;
    }
    const trunks = w.list("trunk");
    counts.trunks += trunks.length;
    counts.terrain += indices.length / 3;
    for (const o of w.list("rock")) {
      counts.rocks++;
      const shape = o.e.render.meshInstances[0].mesh;
      const p = [];
      shape.getPositions(p);
      let low = Infinity,
        high = -Infinity;
      const matrix = o.e.getWorldTransform(),
        q = v();
      for (let i = 0; i < p.length; i += 3) {
        matrix.transformPoint(q.set(p[i], p[i + 1], p[i + 2]), q);
        const h = q.sub(w.c).dot(o.n);
        low = Math.min(h, low);
        high = Math.max(h, high);
      }
      const y = surface(o.n);
      if (!(low <= y + 0.06 && high > y + 1)) fail("detached or buried rock");
    }
    const tops = w.grove.groups.map((g) => {
      const p = [];
      g.mi.mesh.getPositions(p);
      let top = -Infinity;
      for (let i = 1; i < p.length; i += 3) top = Math.max(top, p[i]);
      return top;
    });
    const anchored = new Set();
    for (const plant of w.grove.plants) {
      counts.plants++;
      const base = plant.matrix.getTranslation(v()).sub(w.c),
        n = base.clone().normalize();
      const gap = base.length() - surface(n);
      maxGap = Math.max(maxGap, Math.abs(gap));
      if (Math.abs(gap) > 0.1) fail("floating/sunk root " + gap);
      const root = trunks.find((o) => o.n.distance(n) * w.r < 0.002);
      if (root) anchored.add(root);
      const height =
        gap +
        plant.h * Math.max(...tops.slice(3 * plant.form, 3 * plant.form + 3));
      if (height >= 1.55) {
        const shifted = move(n, up, 0, 0.42, w).distance(n) * w.r;
        if (shifted < 0.001) counts.unblockedTall++;
      }
    }
    // Salt spires, vents and the three outer biomes use hand-built formations.
    if (w.id < 7)
      for (const o of trunks) if (!anchored.has(o)) counts.missing++;
  }
  return { counts, maxGap, issues };
}
