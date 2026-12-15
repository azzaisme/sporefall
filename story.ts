export type Lift = "cut" | "bypass";

// Calibration belongs to the live relays. An archived letter can't operate a winch.
export function liftSeconds(difficulty: number, route: Lift, relays: number) {
  return 35 + difficulty * 10 + (route === "bypass" ? 12 - 4 * relays : 0);
}
export function aboard(seconds: number, duration: number) {
  if (seconds >= duration + 2) return 47;
  return Math.max(0, Math.floor((47 * (seconds - 2)) / duration));
}

export const signals = [
  "The hull is carrying a knock. Bring a heart online to hear the rest.",
  "Mara’s on the galley channel. Find out who’s with her.",
  "47 people are breathing through the roots. Find the cradle.",
  "The cradle is under the Last Light beacon. Take the hearts there.",
];
export const readings = [
  "Mara · Maintenance   /   Galley audio",
  "Inez · Medical   /   47 breathing",
  "Sol · Watch   /   Cradle under beacon",
];
// Each heart has a physical job. The order in which the signal clears stays coherent.
export const circuits = [
  "Galley intercom",
  "Medical monitors",
  "Cradle locator",
];
export const dispatches = [
  "A spoon scrapes the inside of a mug. Pip recognises Mara’s voice on the open channel.",
  "Inez has drawn two lines on the monitor. Each time the crew exhales, the roots give back oxygen.",
  "Sol has left the beacon on. The cradle cable runs straight through a bed of living roots.",
];
export const aftercare = {
  cut: "Dev · Stores  /  We’re all here. I put the little blue crystal back in the galley window. When I tap the glass it stays dark.",
  bypass:
    "Inez · Medical  /  I counted 47 off the lift myself. So who’s tapping on the hull of the empty ship?",
};
export function outcome(
  win: boolean,
  tier: number,
  lift: Lift | null,
  count: number,
) {
  if (win && lift) return aftercare[lift];
  if (count === 47)
    return "Mara · Bridge  /  All 47 of us made it. Pip’s still at the airlock, holding the door for you.";
  if (lift)
    return count
      ? count === 46
        ? "Inez · Triage  /  I’ve got everyone except Mara. She’s gone looking for you."
        : "Inez · Triage  /  " +
          count +
          " aboard. I’m going back down for the other " +
          (47 - count) +
          "."
      : "The lift stops before the first harness reaches the hatch.";
  return [
    "Pip keeps the receiver on. After a minute she hears the knock again.",
    "The last sound on your recorder is a spoon scraping round a mug.",
    "Inez still has 47 pulses on her monitor. Pip can’t find yours.",
    "The beacon has power. The crew are still waiting underneath it.",
  ][tier];
}
export function transfer(count: number) {
  if (count >= 47) return "Mara aboard · Board at beacon";
  if (count >= 43) return "Mara’s holding the gate";
  if (count >= 32) return "Sol · Bringing up night watch";
  if (count >= 19) return "Dev · Galley crew clear";
  if (count >= 1) return "Inez · First stretcher aboard";
  return "Opening the lower hatch";
}
