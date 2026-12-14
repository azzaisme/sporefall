// Keep the animated parts in phase with the actual attack and recovery timers.
type Actor = {
  i: number;
  stage: number;
  age: number;
  recovery: number;
  volley: number;
  recoil: number;
  reactionSide: number;
  interrupted: boolean;
  exposed: number;
  pose: Float32Array;
};
const weight = [1, 0.72, 0.6, 0.38, 0.27];
export function animateThreat(o: Actor, brace: number, motion: number) {
  const f = Math.min(1, Math.max(0, o.stage - 1));
  const airborne = o.i === 2 ? Math.sin(f * Math.PI) : 0;
  const recovery = Math.min(1, Math.max(0, o.recovery / 0.34));
  const strike = Math.sin(recovery * Math.PI) * recovery;
  const breath = 0.06 + 0.06 * Math.sin(o.age * (o.i === 4 ? 2.8 : 4.5));
  const jaws =
    o.i === 0
      ? brace
      : o.i === 1
        ? Math.max(brace, o.volley ? 0.58 : 0)
        : 0.44 * brace;
  const display =
    o.i === 1
      ? Math.max(brace, o.volley ? 0.68 : 0) - 0.55 * strike
      : o.i === 3
        ? o.stage
          ? 1 - f
          : brace
        : o.i === 4
          ? Math.max(brace, Math.min(1, o.exposed * 2))
          : 0;
  o.pose[0] = motion * (jaws + breath) * (1 - 0.4 * strike);
  o.pose[1] = motion * airborne * (o.interrupted ? 0.13 : 1);
  o.pose[2] = motion * (display + breath);
  o.pose[3] =
    motion *
    weight[o.i] *
    o.reactionSide *
    0.19 *
    Math.sin(o.recoil * Math.PI * 1.22) *
    o.recoil;
  return strike * weight[o.i];
}
