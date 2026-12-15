// Keep Safehaven and Easy intact. Extra defenders are attached only to the
// authored waves, never to ambient packs or a boss's recursive summons.
export function pressureWave(
  base: string,
  battle: number,
  wave: number,
  difficulty: number,
) {
  if (!difficulty || (battle === 0 && wave === 0)) return base;
  const specialist = (battle + wave) % 2 ? "5" : "6";
  if (difficulty === 1)
    return base + (wave === 0 || wave === 2 ? "" : specialist);
  return (
    base +
    specialist +
    (wave > 0 && !base.includes("4") ? (specialist === "5" ? "0" : "2") : "")
  );
}
export function landingPack(id: number, heart: boolean, difficulty: number) {
  if (id === 7 || id === 8) return id === 7 ? "1010" : "0200";
  if (!difficulty || id === 0 || id === 6) return heart ? "001" : "00";
  const type = id % 2 ? "5" : "6";
  return (heart ? "001" : "00") + type + (difficulty === 2 ? "0" : "");
}
export const podCapacity = 2;
export const rechargeTime = 16;
export function nextSlot(current: number, direction: number, owned: number[]) {
  for (let n = 1; n <= owned.length; n++) {
    const i = (current + direction * n + owned.length) % owned.length;
    if (owned[i]) return i;
  }
  return 0;
}
