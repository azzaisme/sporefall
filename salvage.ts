import { random } from "./rules.ts";

// Paired fragments of the same shift, filed at two different relay stations.
export const letters = [
  [
    "Mara · Maintenance",
    "Pip, the galley bell’s on your spare channel now. Three knocks and two means I’m coming in. Give me time to get my boots off before you start on the filters.",
  ],
  [
    "Sol · Night watch",
    "The bridge called to ask why we’re using the lift circuit to boil water. I told them to come down and tell Mara she can’t have tea. Nobody came.",
  ],
  [
    "Dev · Stores",
    "Forty-six mugs on the drying rack again. I’ve put a note up. If anyone sees the blue one with the crooked handle, I’d like it back.",
  ],
  [
    "Mara · Private draft",
    "Dev, I borrowed your mug. There’s a blue crystal in it. Tap the handle and watch the roots under the sink. They answer a beat late, like they’re learning.",
  ],
  [
    "Inez · Medical",
    "The growth reached the children’s bunks at 04.10. I went in with shears. Then I saw the oxygen reading climb. I sat on the floor for a bit.",
  ],
  [
    "Sol · Last watch",
    "We’ve given the heaters’ last battery to the beacon. Inez asked me to leave a gap in the hatch for the roots. Yesterday she had me welding it shut.",
  ],
] as const;
const work = [
  ["ore", "Mine crystals", 2],
  ["node", "Sever a node", 1],
  ["enemy", "Clear hostiles", 3],
] as const;
export function loadLetters(input: unknown) {
  return new Set<number>(
    Array.isArray(input)
      ? input.filter((n) => Number.isInteger(n) && n >= 0 && n < letters.length)
      : [],
  );
}
export function salvage(seed: string) {
  const next = random("relay/" + seed);
  const pair = 2 * Math.floor(next() * (letters.length / 2));
  const first = Math.floor(next() * work.length);
  return [0, 1].map((k) => {
    const [type, label, goal] = work[(first + k) % work.length];
    return { id: pair + k, world: k + 1, type, label, goal, count: 0 };
  });
}
export type Job = ReturnType<typeof salvage>[number];
export function recover(job: Job | undefined, type: string) {
  if (!job || job.type !== type || job.count >= job.goal) return false;
  return ++job.count === job.goal;
}
