/** Simulation timing constants (spec §14.4). */
export const TIMING = {
  /** Fixed simulation step in seconds. */
  fixedStep: 1 / 60,
  /** Largest real frame delta accepted per engine frame, seconds. */
  maxFrameDelta: 0.1,
  /** Maximum fixed steps run in a single frame; excess time is dropped and counted. */
  maxCatchUpSteps: 5,
  /** Briefing auto-advance after this many real seconds (spec §2.1: max 7 s). */
  briefingSeconds: 7,
} as const;
