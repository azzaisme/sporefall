// Each segment belongs to exactly one stage. The same endpoints build the
// attached mesh and its detached pieces, with the pivot at the piece centre.
export const mineralColors = [0x45fff1, 0x6d9aff, 0xffb449];
export const stageAt = (hp: number, max: number) =>
  Math.max(0, Math.min(5, Math.floor((5 * (max - hp)) / max + 1e-7)));
type Point = [number, number, number];
export const segments = Array.from({ length: 11 }, (_, j) => {
  const a = j * 2.4,
    x = j ? 0.44 * Math.sin(a) : 0,
    z = j ? 0.44 * Math.cos(a) : 0;
  const height = j ? 0.37 + j * 0.086 : 1.72;
  const cuts = j ? [0, 0.46 + (j % 3) * 0.06, 1] : [0, 0.29, 0.57, 0.8, 1];
  const point = (t: number): Point => [
    x * (1 + 0.8 * t),
    -0.18 + t * (height + 0.18),
    z * (1 + 0.8 * t),
  ];
  const radius = (t: number) => (j ? 0.17 - 0.02 * t : 0.32 - 0.04 * t);
  return cuts.slice(1).map((t, k) => ({
    shard:j,
    base: point(cuts[k]),
    end: point(t),
    r: radius(cuts[k]),
    s: radius(t),
    tip: t === 1 ? (j ? 0.29 : 0.51) : 0,
    stage: j && t === 1 ? 1 + ((j * 3) % 5) : 5,
  }));
}).flat();
