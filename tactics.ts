// One shared description of openings for damage resolution and the target HUD.
export type Threat = {
  i: number;
  wind: number;
  stage: number;
  turn: number;
  pattern?: number;
  exposed: number;
  stun: number;
  volley: number;
  interrupted: boolean;
  hp: number;
  max: number;
};
export const guide = [
  "Circles in pairs, then bites and darts away. Hit it as its jaws open for double damage.",
  "The third spore leads your movement. Reverse direction or dash into it. A hit high on its cap during the wind-up or volley silences it.",
  "Springs onto a marked patch of ground. Hit it in midair for double damage and a harmless landing.",
  "Locks its charge direction. Dodge sideways and hit its flank or catch it recovering from a miss. Front plates absorb damage.",
  "Opens with a shockwave, a fan and reinforcements. Then it favours waves up close and spores at range. Break either gold crown to cancel an attack. Hit the exposed core after a break or a cast. Below half health, expect a second wave and a wider fan.",
];
export const tips = [
  "Hit while biting",
  "Hit cap to interrupt",
  "Shoot in midair",
  "Sidestep the charge",
  "Wait for core",
];
export function warning(o: Threat) {
  if (o.i !== 4)
    return ["BITE", "TRIPLE SPIT", "LEAP · MOVE", "CHARGE · SIDESTEP"][o.i];
  return [
    o.hp < o.max / 2 ? "DOUBLE WAVE · JUMP" : "WAVE · JUMP",
    "SPORE FAN",
    "CALLING SWARM",
  ][o.pattern ?? o.turn % 3];
}
export function opening(o: Threat, front = true) {
  switch (o.i) {
    case 0:
      return o.wind > 0 ? "Jaws open" : "";
    case 1:
      return o.stun > 0 ? "Silenced" : "";
    case 2:
      return o.stage > 0 && !o.interrupted
        ? "Airborne"
        : o.exposed > 0
          ? "Grounded"
          : "";
    case 3:
      return o.exposed > 0 || o.stun > 0
        ? "Plates broken"
        : !front
          ? "Flank"
          : "";
    case 4:
      return o.exposed > 0 ? "Core open" : "";
    default:
      return "";
  }
}
export function response(o: Threat, front: boolean, high: boolean) {
  const weak = opening(o, front);
  const interrupt = o.i === 1 && high && (o.wind > 0 || o.volley > 0);
  const disrupt = o.i === 2 && o.stage > 0 && !o.interrupted;
  const armour = o.i === 3 && front && !weak;
  const factor =
    interrupt || disrupt || weak === "Jaws open"
      ? 2
      : weak === "Core open"
        ? 1.85
        : weak
          ? 1.6
          : armour
            ? 0.45
            : 1;
  return { factor, interrupt, disrupt };
}

// Decide once, before the tell. Crossing a threshold mid-cast must never
// change the attack after the player has committed to a dodge.
export function bossPattern(
  turn: number,
  range: number,
  last: number,
  allies: number,
) {
  if (turn < 3) return turn;
  if (turn % 3 === 2 && allies < 2 && last !== 2) return 2;
  const preferred = range < 5.4 ? 0 : 1;
  return preferred === last ? 1 - preferred : preferred;
}
export function canCommit(kind: number, active: number, heavy: boolean) {
  if (kind === 4) return true;
  if (kind === 2 || kind === 3) return !heavy && active < 2;
  return active < (heavy ? 2 : 3);
}
