export const threats = {
  guardian:["Guardian wave", "Jump as the ring arrives. Watch for a second pulse at low health."],
  fan:["Guardian volley", "Move between the spores or dash through one to send it back."],
  frost: ["Icefall", "Run out of the marked circles before the ice breaks through."],
  fault: ["Fissure", "Dash across the line of teeth or break a gold crown to cancel the eruption."],
  wing: ["Rimewing", "Reverse direction when the split volley leaves its wings."],
  venom: ["Stingbud", "Keep moving when the sting lands. Step off the pool."],
  rattle: ["Rattleback", "Disrupt the leap in midair to prevent the landing wave."],
  roots: ["Rootcaller bloom", "Keep moving. Leave the orange patch or jump when the roots break through."],
  bell: [
    "Bellback wave",
    "Jump as the ring reaches your feet. You can also dash into the Bellback while its warning is cyan.",
  ],
  choir: [
    "Choirmouth fan",
    "Hit the cap during the call to stop all three spores and keep it from healing a neighbour.",
  ],
  bite: [
    "Skitter bite",
    "Dash when the warning turns cyan to interrupt the bite and regain shield.",
  ],
  volley: [
    "Sporeling volley",
    "Change direction before the third shot. It leads your movement.",
  ],
  leap: [
    "Leaper landing",
    "Step outside the landing circle or hit the Leaper in flight to spoil its landing.",
  ],
  charge: [
    "Bulwark charge",
    "Sidestep the charge near a rock. A collision leaves the Bulwark exposed.",
  ],
  pulse: [
    "Nodekeeper pulse",
    "Jump over the expanding ring just before it reaches you.",
  ],
  spores: [
    "Nodekeeper spores",
    "Dash into a spore to send it back and refresh your dash.",
  ],
  pod: [
    "Burst pod",
    "Shoot pods from a distance. One burst can set off the next.",
  ],
  pool: [
    "Spore pool",
    "Jump clear of the pool. A burst pod leaves the ground dangerous for five seconds.",
  ],
};
export type Threat = keyof typeof threats;
export class DamageLog {
  entries: { cause: Threat; time: number; shield: number; hp: number }[] = [];
  record(
    cause: Threat,
    time: number,
    power: number,
    shield: number,
    hp: number,
  ) {
    if (hp <= 0 || power <= 0) return;
    this.entries.push({
      cause,
      time,
      shield: Math.min(shield, power),
      hp: Math.min(hp, Math.max(0, power - shield)),
    });
    if (this.entries.length > 3) this.entries.shift();
  }
}
