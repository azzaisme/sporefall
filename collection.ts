// Prices are in Mycelite. The key and miniature use the same order as the station.
export const oddities = [
  {
    name: "Skipjack",
    hint: "Move to steer the returning disc",
    cost: 55,
    cap: 7,
    rate: 1.9,
    load: 1.14,
    kick: 0.11,
    reach: 16,
    body: 0x127876,
    glow: 0x42ffd7,
    cue: "dash",
    tone: 1.29,
    icon: "M2 21Q12 9 37 9T78 21Q60 34 38 34T2 21M14 21Q42 30 67 21Q44 25 14 21",
  },
  {
    name: "Snow Day",
    hint: "Chill first. Hit again to shatter",
    cost: 65,
    cap: 10,
    rate: 2.65,
    load: 1.38,
    kick: 0.09,
    reach: 28,
    body: 0x3981c9,
    glow: 0x9beaff,
    cue: "crystal",
    tone: 1.32,
    icon: "M36 1H44V14L59 5L64 12L49 20L64 28L59 35L44 26V39H36V26L21 35L16 28L31 20L16 12L21 5L36 14Z",
  },
  {
    name: "Pit Band",
    hint: "Plant a flower that plays six stinging notes",
    cost: 90,
    cap: 3,
    rate: 0.68,
    load: 1.77,
    kick: 0.15,
    reach: 17,
    body: 0x88407a,
    glow: 0xff83db,
    cue: "vine",
    tone: 1.46,
    icon: "M38 37V25Q8 33 20 17Q6 6 33 9Q40 -7 47 9Q74 6 60 17Q72 33 42 25V37ZM36 16A4 4 0 1 0 44 16A4 4 0 1 0 36 16",
  },
  {
    name: "Jam Jar",
    hint: "Plant sticky traps. Lure a pack close",
    cost: 60,
    cap: 4,
    rate: 1.45,
    load: 1.53,
    kick: 0.16,
    reach: 20,
    body: 0x98284b,
    glow: 0xff4167,
    cue: "spit",
    tone: 0.7,
    icon: "M23 3H57V9H23ZM25 11H55L61 19V33L54 38H26L19 33V19ZM40 14Q25 31 40 32Q55 31 40 14",
  },
  {
    name: "Backchat",
    hint: "Blast a cone and return hostile spores",
    cost: 70,
    cap: 6,
    rate: 1.65,
    load: 1.16,
    kick: 0.22,
    reach: 10,
    body: 0x4246ac,
    glow: 0x99f562,
    cue: "pulse",
    tone: 1.48,
    icon: "M4 16H19L43 5V35L19 24H4ZM46 14Q55 20 46 26L51 29Q64 20 51 11ZM57 8Q74 20 57 32L62 36Q83 20 62 4Z",
  },
  {
    name: "Second Hand",
    hint: "Three delayed echoes jump after a kill",
    cost: 80,
    cap: 5,
    rate: 1.08,
    load: 1.25,
    kick: 0.12,
    reach: 36,
    body: 0x967035,
    glow: 0xffda77,
    cue: "chain",
    tone: 0.76,
    icon: "M21 20A19 19 0 1 0 59 20A19 19 0 1 0 21 20M26 20A14 14 0 1 1 54 20A14 14 0 1 1 26 20M38 9H42V19L50 25L47 29L38 22Z",
  },
  {
    name: "Blood Orange",
    hint: "Hold close on one foe to siphon shield",
    cost: 85,
    cap: 30,
    rate: 10,
    load: 1.68,
    kick: 0.043,
    reach: 9,
    body: 0xe05b23,
    glow: 0xff9b42,
    cue: "mine",
    tone: 1.4,
    icon: "M40 0C33 10 23 17 23 25A17 14 0 0 0 57 25C57 17 47 10 40 0M30 22Q32 31 40 32Q28 37 30 22",
  },
  {
    name: "Trip Stitch",
    hint: "Join two pins to electrify a path",
    cost: 65,
    cap: 8,
    rate: 3.6,
    load: 1.11,
    kick: 0.077,
    reach: 19,
    body: 0x196787,
    glow: 0x25f4ff,
    cue: "splinter",
    tone: 1.35,
    icon: "M7 6H19L15 37H11ZM61 6H73L69 37H65ZM17 17H34L43 7L40 17H63V22H45L35 33L38 22H17Z",
  },
  {
    name: "Glowbug Hotel",
    hint: "Loose three bugs that hunt in your sights",
    cost: 95,
    cap: 5,
    rate: 1.32,
    load: 1.61,
    kick: 0.095,
    reach: 24,
    body: 0x638232,
    glow: 0xe5ff4d,
    cue: "volley",
    tone: 1.33,
    icon: "M34 19Q3 -10 8 14Q10 23 34 22Q2 33 22 37L34 26ZM46 19Q77 -10 72 14Q70 23 46 22Q78 33 58 37L46 26ZM40 5Q28 20 40 39Q52 20 40 5",
  },
  {
    name: "Puff Parade",
    hint: "Balloon a foe, then pop it for splash damage",
    cost: 85,
    cap: 6,
    rate: 1.96,
    load: 1.47,
    kick: 0.14,
    reach: 22,
    body: 0x6846af,
    glow: 0xe79aff,
    cue: "jump",
    tone: 0.74,
    icon: "M39 30C11 11 27 1 40 1C53 1 69 11 41 30L45 34H41V40H38V34H35ZM30 15Q32 8 40 6Q30 4 30 15",
  },
] as const;
export function keySlot(
  digit: number,
  current: number,
  owned: (slot: number) => boolean,
) {
  const first = (digit + 9) % 10,
    second = first + 5;
  if (first < 5) return first;
  return owned(second) && (first === current || !owned(first)) ? second : first;
}
export const keyLabel = (i: number) =>
  String(i < 5 ? i + 1 : ((i % 5) + 6) % 10);
export const tint = (i: number) =>
  "#" + oddities[i - 5].glow.toString(16).padStart(6, "0");

// A signature evolution is bought once per contract. Parts are reusable across tools.
export const signatures = [
  ["Encore", "Every fourth shot strikes twice"],
  ["Hot centre", "Double the centre pellet and tighten the spread"],
  ["Long fuse", "Chain to four targets instead of two"],
  ["Double bloom", "Burst every second hit"],
  ["Event horizon", "A wider, stronger collapse"],
  ["Double take", "Return at twice the damage"],
  ["Avalanche", "Shattering chills nearby enemies"],
  ["Big band", "Keep two flowers alive at once"],
  ["Preserves", "Each trap bursts a second time"],
  ["Heckler", "Returned spores replenish shield"],
  ["Overtime", "Two additional echoes"],
  ["Blood donor", "Siphon health when shield is full"],
  ["Cross stitch", "Pins pulse while waiting for a partner"],
  ["Queen cell", "Two extra bugs per swarm"],
  ["Confetti", "A pop staggers nearby creatures"],
] as const;
export const parts = [
  ["Firefly", "Fire 12% faster", 0xffd144],
  ["Shedskin", "Reload 20% faster", 0x6bfaff],
  ["Stinger", "Deal 10% more damage", 0xff778c],
  ["Honey sac", "Carry 20% more rounds", 0xffac55],
  ["First light", "Full magazines open with +35% damage", 0xbb94ff],
  ["Slipstream", "Firing helps recharge dash", 0x75ff94],
] as const;
export type Album = { found: number[]; slots: number[] };
export function album(raw?: Partial<Album> | null): Album {
  const found = Array.from({ length: 12 }, (_, i) =>
    Number(raw?.found?.[i] === 1),
  );
  const slots = Array.from({ length: 15 }, (_, i) => {
    const p = raw?.slots?.[i] ?? -1;
    return Number.isInteger(p) &&
      p >= 0 &&
      p < parts.length &&
      (found[p] || found[p + 6])
      ? p
      : -1;
  });
  return { found, slots };
}
export function level(a: Album, p: number) {
  return a.found[p] + a.found[p + 6];
}
export function tuning(a: Album, i: number) {
  const p = a.slots[i],
    scale = p < 0 ? 0 : level(a, p) === 2 ? 1.5 : 1;
  return {
    rate: p === 0 ? 1 + 0.12 * scale : 1,
    load: p === 1 ? 1 - 0.2 * scale : 1,
    power: p === 2 ? 1 + 0.1 * scale : 1,
    size: p === 3 ? 1 + 0.2 * scale : 1,
    opener: p === 4 ? 1 + 0.35 * scale : 1,
    slip: p === 5 ? 0.1 * scale : 0,
  };
}

export function partEffect(index: number, rank: number) {
  const desc = parts[index][1];
  return rank === 2
    ? desc.replace(/(\d+)%/, (_, percent) => Number(percent) * 1.5 + "%")
    : desc;
}
