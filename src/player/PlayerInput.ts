/**
 * Converts one tick of raw action input (`InputSnapshot`) into a `PlayerIntent` (spec §4.1):
 * WASD → move axes, mouse pixels → yaw/pitch radians (sensitivity, invert Y), jump/sprint/dash.
 */
import type { InputSnapshot } from '../app/InputState';
import { PLAYER } from '../config/player';
import type { PlayerIntent } from './PlayerController';

export interface LookSettings {
  sensitivity: number;
  invertY: boolean;
}

export function intentFromInput(input: InputSnapshot, look: LookSettings, out: PlayerIntent): PlayerIntent {
  out.moveY = (input.down('moveForward') ? 1 : 0) - (input.down('moveBack') ? 1 : 0);
  out.moveX = (input.down('moveRight') ? 1 : 0) - (input.down('moveLeft') ? 1 : 0);
  const k = PLAYER.lookRadiansPerPixel * look.sensitivity;
  // Mouse right turns right (negative yaw about up); mouse down looks down unless inverted.
  out.yawDelta = -input.lookX * k;
  out.pitchDelta = -input.lookY * k * (look.invertY ? -1 : 1);
  out.jumpPressed = input.pressed.has('jump');
  out.jumpHeld = input.down('jump');
  out.sprintPressed = input.pressed.has('sprint');
  out.sprintHeld = input.down('sprint');
  out.dashPressed = input.pressed.has('dash');
  return out;
}
