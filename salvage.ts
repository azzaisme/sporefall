import { random } from "./rules.ts";

// Paired fragments of the same shift, filed at two different relay stations.
export const letters = [
  [
    "Mara · Maintenance",
    "Pip, I’ve wired the galley bell into your spare channel. If you’re going to wake me up every time a filter sticks, you can at least put the kettle on.",
  ],
  [
    "Sol · Night watch",
    "Found Mara asleep under the console. Pip had turned the fans down and was doing the temperature checks herself. I stepped over them.",
  ],
  [
    "Dev · Stores",
    "Forty-six mugs on the drying rack again. I’ve put a note up. If anyone sees the blue one with the crooked handle, I’d like it back.",
  ],
  [
    "Mara · Private draft",
    "I’ve got Dev’s mug. The little crystal in it lights up when I tap the hull. Just tried three knocks and two. Something on the other side did it back.",
  ],
  [
    "Inez · Medical",
    "The growth reached the children’s bunks at 04.10. I went in with shears. Then I saw the oxygen reading climb. I sat on the floor for a bit.",
  ],
  [
    "Sol · Last watch",
    "We voted to switch off the heaters and give the beacon the last of the power. Mara made us do it twice. She wanted Pip’s vote counted.",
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
