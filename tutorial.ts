// The guide observes the live contract. No separate training inventory or objectives.
export type TutorialStatus = "new" | "learning" | "skipped" | "complete";
export type Lesson = "crystal" | "fight" | "upgrade" | "launch";

export function offerTutorial(status: TutorialStatus, played: boolean) {
  return status === "learning" || (status === "new" && !played);
}

export function lessonStep(mined: number, bounty: number, ranks: number[]): Lesson {
  if (!mined) return "crystal";
  if (bounty < 2) return "fight";
  // Emergency Repair is a consumable, not a permanent upgrade.
  return ranks.some((rank, slot) => slot !== 11 && rank > 0) ? "launch" : "upgrade";
}

export function lessonCard(step: Lesson, bounty: number, money: number, exposed = false) {
  const [number, task, detail] = {
    crystal: [1, "Break a blue cluster", "Mine the core and shards"],
    fight: [2, "Clear the Skitters · " + bounty + "/2", exposed ? "Hit the teal core · 2.25×" : "Break a shoulder plate"],
    upgrade: [3, "Buy an upgrade", money < 30 ? "Collect " + (30 - money) + " more Mycelite" : "Find the supply station"],
    launch: [4, "Launch from the pad", "Choose your next world"],
  }[step];
  return `<aside class="obj tutorial" data-step="${step}"><strong>FIELD GUIDE <span>${number} / 4</span></strong><div>${task}</div><div>${detail}</div></aside>`;
}

export function stationTip(step: Lesson, money: number) {
  if (step === "launch") return "Upgrade fitted. Head for the launch pad.";
  if (step !== "upgrade") return "";
  if (money < 30) return "Mine more Mycelite. Upgrades start at 30 M.";
  if (money < 40) return "Open Extraction and pick Magnet Array for 30 M.";
  return "Pick an upgrade you can afford. Repairs only restore health and shields.";
}
