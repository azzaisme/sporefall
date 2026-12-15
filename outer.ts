// Positions in belt spacings. Landing features are tangent-plane metres.
export const realms = [
  {
    name: "Rimefall",
    x: -1.732,
    z: 1,
    via: [1, 7],
    native: "Rimewing",
    kind: 1,
    boss: "Whiteout",
    hp: 660,
    perk: "+20 shield",
    hue: 0x8defff,
    ground: 0x75a5c0,
    grove: [
      [-6, -6, 5.4],
      [-8, -10, 7.8],
      [-4.9, -13, 5],
      [7, -4, 4.9],
      [8, -9, 8.4],
      [4, -14, 4.8],
      [-3, 7, 6],
    ],
    description:
      "Ice spires. Rimewings split their spit around you. Step out of Whiteout’s frost and jump the waves.",
  },
  {
    name: "Honeydeep",
    x: 1.732,
    z: 1,
    via: [2, 8],
    native: "Stingbud",
    kind: 0,
    boss: "Queen Vesper",
    hp: 720,
    perk: "12s rifts",
    hue: 0xffb733,
    ground: 0xb66a26,
    grove: [
      [-4, -5, 4.4],
      [-6, -8, 6.3],
      [-8, -11, 5.2],
      [6, -11, 5.6],
      [8, -4, 6.2],
      [5, 4, 4.7],
      [-5, 6, 6],
    ],
    description:
      "Amber combs. Stingbuds leave a pool when they lunge. Dash through Vesper’s fans and cull her brood.",
  },
  {
    name: "Ossuary",
    x: -1.732,
    z: -1,
    via: [3, 7],
    native: "Rattleback",
    kind: 2,
    boss: "The Sexton",
    hp: 770,
    perk: "Faster dash",
    hue: 0xc4ff7c,
    ground: 0x637456,
    grove: [
      [-7, -4, 6],
      [-7, -8, 7.8],
      [-7, -12, 6.2],
      [7, -3, 5.2],
      [7, -9, 7.6],
      [7, -13, 6.8],
      [-3, 6, 5],
    ],
    description:
      "Fossil vaults. Rattlebacks send out a ring when they land. Shoot them mid-leap. Move sideways when the Sexton lines up a fissure.",
  },
] as const;
export const realm = (id: number): (typeof realms)[number] | undefined =>
  realms[id - 9];
export const tell = [
  "Icefall · move",
  "Shockwave · jump",
  "Spore fan · dash",
  "Brood hatching",
  "Fissure · sidestep",
  "Twin waves · jump",
];
const rotations = [
  [
    [0, 1, 0, 2],
    [0, 5, 2, 0],
  ],
  [
    [2, 3, 2, 1],
    [3, 2, 2, 5],
  ],
  [
    [4, 1, 4, 3],
    [5, 4, 0, 4],
  ],
];
export function cast(
  id: number,
  turn: number,
  enraged: boolean,
  allies: number,
) {
  const table = rotations[id - 9][Number(enraged)];
  const move = table[turn % table.length];
  return move === 3 && allies >= 3 ? 2 : move;
}
export const chart = [
  [350, 306],
  [210, 241],
  [490, 241],
  [210, 109],
  [350, 175],
  [490, 109],
  [350, 44],
  [70, 175],
  [630, 175],
  [70, 306],
  [630, 306],
  [70, 44],
];
