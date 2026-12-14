// Coordinates are local to the animated body. Slots 0 and 1 are independent.
export const sizes = [0.59, 0.57, 0.66, 0.99, 1.26];
export const heights = [0.62, 1, 0.73, 0.87, 1.36];
export const shoulder = (i: number, slot: number): [number, number, number] => {
  const r = sizes[i];
  return [
    (slot ? 1 : -1) * 0.83 * r,
    heights[i] + [0.5, 0.36, 0.54, 0.41, 0.49][i] * r,
    0.86 * r,
  ];
};
export const exposed = (mask: number, slot: number) =>
  slot >= 0 && !!(mask & (1 << slot));
export const plateStrength = (i: number, max: number) =>
  Math.ceil(max * [0.26, 0.25, 0.23, 0.16, 0.12][i]);
export function armourAfter(
  mask: number,
  wear: number[],
  slot: number,
  power: number,
  hp: number,
  max: number,
  i: number,
) {
  if (slot >= 0 && !exposed(mask, slot)) {
    wear[slot] += power;
    if (wear[slot] >= plateStrength(i, max)) mask |= 1 << slot;
  }
  // Untargeted damage also loosens the most damaged plate first.
  if (hp <= max * 0.38) return 3;
  if (!mask && hp <= max * 0.72) return wear[1] > wear[0] ? 2 : 1;
  return mask;
}
