/** Typed events on the GameApp bus. Run-local subscribers use a RunSession-owned EventScope. */
import type { DifficultyId } from '../config/difficulty';
import type { GamePhase, Overlay } from './PhaseMachine';

export interface GameEvents {
  phaseChanged: { from: GamePhase; to: GamePhase };
  overlayChanged: { from: Overlay; to: Overlay };
  captureChanged: { captured: boolean };
  runStarted: { sessionId: number; seed: number; seedLabel: string; difficulty: DifficultyId };
  runDisposed: { sessionId: number };
  /** Emitted once per fixed simulation step by the active RunSession. */
  simTick: { sessionId: number; tick: number; activeSeconds: number };
  systemMessage: { text: string };
  /** The player's vitals reached zero (fired once per run; defeat flow arrives in chunk 10). */
  playerDied: { sessionId: number; source: string | null };
  /** The contract requests a phase change: beacon armed → extraction; shuttle boarded → escape. */
  contractPhase: { sessionId: number; phase: 'extraction' | 'escape' };
  /** A deposit was depleted (once). Alarm increment hook for chunk 09 (`alarmGain` per tier). */
  depositDepleted: { sessionId: number; worldId: string; depositId: string; tier: 'standard' | 'rich' | 'rare'; reward: number; orbs: number; alarmGain: number };
}
