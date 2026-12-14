// Fractions of crystal integrity remaining. A tap is optional and never
// interrupts the normal beam. Leaving and returning preserves the attempt.
export const lowEdge = 0.3,
  highEdge = 0.6;
export function inSeam(hp: number, max: number) {
  return max > 0 && hp >= max * lowEdge && hp <= max * highEdge;
}
export function takeCut(crystal: {
  hp: number;
  max: number;
  attempted: boolean;
}) {
  if (crystal.attempted || crystal.hp <= 0 || crystal.hp >= crystal.max)
    return "ignore";
  crystal.attempted = true;
  return inSeam(crystal.hp, crystal.max) ? "split" : "miss";
}
