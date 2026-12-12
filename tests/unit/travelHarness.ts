/**
 * Headless travel harness: a fully generated belt (cached per seed), the real PlayerController,
 * PlayerVitals, Gameplay and TravelSystem stepped in RunSession's fixed-tick order:
 *   travel.beforePlayer → player.tick → travel.afterPlayer → gameplay.tick.
 * Inputs go through the real InputState (keys / mouse buttons) and intent conversion.
 */
import { Gameplay } from '../../src/app/Gameplay';
import { InputState } from '../../src/app/InputState';
import { TravelSystem } from '../../src/app/TravelSystem';
import { DIFFICULTIES } from '../../src/config/difficulty';
import type { WorldId } from '../../src/config/world';
import { v3 } from '../../src/math/vec3';
import { PlayerController, emptyIntent } from '../../src/player/PlayerController';
import { intentFromInput } from '../../src/player/PlayerInput';
import { PlayerVitals } from '../../src/player/PlayerVitals';
import { generateBelt, type BeltLayout } from '../../src/world/BeltGenerator';
import { BeltBuilder } from '../../src/world/BeltBuilder';
import { Interactables } from '../../src/world/Interactables';
import type { PlanetData } from '../../src/world/Planet';

export const DT = 1 / 60;

const belts = new Map<number, { belt: BeltLayout; planets: Map<WorldId, PlanetData> }>();

/** Fully generated belt (nav included) — cached; do not remove collision shapes from these planets in tests that share them. */
export function fullBelt(seed: number): { belt: BeltLayout; planets: Map<WorldId, PlanetData> } {
  let b = belts.get(seed);
  if (!b) {
    const belt = generateBelt(seed);
    const builder = new BeltBuilder(belt);
    builder.finish();
    b = { belt, planets: builder.planets as Map<WorldId, PlanetData> };
    belts.set(seed, b);
  }
  return b;
}

/** Fresh (uncached) full belt — for tests that deplete deposits (collision shapes are removed). */
export function freshBelt(seed: number): { belt: BeltLayout; planets: Map<WorldId, PlanetData> } {
  const belt = generateBelt(seed);
  const builder = new BeltBuilder(belt);
  builder.finish();
  return { belt, planets: builder.planets as Map<WorldId, PlanetData> };
}

export interface TravelRig {
  belt: BeltLayout;
  planets: Map<WorldId, PlanetData>;
  player: PlayerController;
  vitals: PlayerVitals;
  gameplay: Gameplay;
  travel: TravelSystem;
  input: InputState;
  interactables: Interactables;
  activated: WorldId[];
  prepared: WorldId[];
  time: number;
  step(n?: number, each?: (rig: TravelRig) => void): void;
  /** Optional hook after gameplay.tick (contract systems run here, like RunSession). */
  afterGameplay: ((snap: ReturnType<InputState['consumeTick']>, info: { canAct: boolean; dead: boolean; fired: boolean; damaged: boolean }) => void) | null;
  /** Stand `dist` m from the pad toward `to` (default: first pad of the active world), facing its destination. */
  standAtPad(to?: WorldId, dist?: number): void;
  /** Fly until landed (or `maxTicks`), returns ticks used. */
  flyUntilLanded(maxTicks?: number, each?: (rig: TravelRig) => void): number;
}

export function travelRig(seed: number, opts: { fresh?: boolean; start?: WorldId; difficulty?: keyof typeof DIFFICULTIES } = {}): TravelRig {
  const { belt, planets } = opts.fresh ? freshBelt(seed) : fullBelt(seed);
  const startId = opts.start ?? 'S';
  const start = planets.get(startId) as PlanetData;
  const player = new PlayerController({ id: start.spec.id, collision: start.collision });
  const c = start.spec.center;
  const sp = start.layout.spawn;
  player.spawn(v3(c.x + sp.position.x, c.y + sp.position.y, c.z + sp.position.z), sp.forward);
  const difficulty = DIFFICULTIES[opts.difficulty ?? 'normal'];
  const vitals = PlayerVitals.forDifficulty(difficulty);
  const gameplay = new Gameplay(start, player, vitals, seed, difficulty);
  gameplay.worldStates.initBelt(belt.worlds);
  const interactables = new Interactables();
  const activated: WorldId[] = [];
  const prepared: WorldId[] = [];
  const travel = new TravelSystem(belt, planets, player, gameplay, {
    prepareWorld: (id) => prepared.push(id),
    activateWorld: (id) => activated.push(id),
  }, interactables);
  travel.bindActiveWorld();
  const input = new InputState();
  input.setCaptured(true);
  const intent = emptyIntent();
  let lastHits = vitals.hits;
  const rig: TravelRig = {
    belt, planets, player, vitals, gameplay, travel, input, interactables, activated, prepared, time: 0, afterGameplay: null,
    step(n = 1, each) {
      for (let i = 0; i < n; i++) {
        const snap = input.consumeTick();
        intentFromInput(snap, { sensitivity: 1, invertY: false }, intent);
        const dead = vitals.dead;
        if (dead) {
          // As RunSession.tick: no new player actions once dead (looking only).
          intent.moveX = 0;
          intent.moveY = 0;
          intent.jumpPressed = false;
          intent.dashPressed = false;
        }
        travel.beforePlayer(DT, intent, !dead && snap.pressed.has('interact'), dead);
        player.tick(intent, DT);
        travel.afterPlayer(rig.time);
        const mode = player.mode;
        const inFlight = mode === 'transfer' || mode === 'capture';
        const canAct = !dead && (mode === 'surface' || mode === 'localAir');
        const targetable = canAct || (inFlight && !(travel.transfer?.protected ?? true));
        const shots0 = gameplay.counters.shotsFired;
        gameplay.tick(DT, snap, canAct, inFlight, targetable);
        // Damage since the previous tick (incl. scenario damage applied between steps).
        const damaged = vitals.hits !== lastHits;
        lastHits = vitals.hits;
        rig.afterGameplay?.(snap, { canAct: canAct && !travel.flying, dead: vitals.dead, fired: gameplay.counters.shotsFired !== shots0, damaged });
        vitals.tick(DT);
        rig.time += DT;
        each?.(rig);
      }
    },
    standAtPad(to, dist = 1.2) {
      const pads = travel.pads.pads;
      const pad = (to ? pads.find((p) => p.to === to) : pads[0])!;
      const d = v3(pad.target.x - pad.foot.x, pad.target.y - pad.foot.y, pad.target.z - pad.foot.z);
      const k = d.x * pad.up.x + d.y * pad.up.y + d.z * pad.up.z;
      d.x -= pad.up.x * k; d.y -= pad.up.y * k; d.z -= pad.up.z * k;
      let l = Math.hypot(d.x, d.y, d.z);
      if (l < 1e-3) { d.x = pad.up.y; d.y = -pad.up.x; d.z = 0; l = Math.hypot(d.x, d.y, d.z) || 1; }
      d.x /= l; d.y /= l; d.z /= l;
      const C = (planets.get(travel.worldId) as PlanetData).collision;
      const foot = v3(pad.foot.x - d.x * dist + pad.up.x * 1.5, pad.foot.y - d.y * dist + pad.up.y * 1.5, pad.foot.z - d.z * dist + pad.up.z * 1.5);
      C.surfacePointBelow(foot, foot);
      player.spawn(foot, d);
      player.lookAt(pad.target);
      rig.step(2);
    },
    flyUntilLanded(maxTicks = 600, each) {
      let n = 0;
      const flights = travel.landings;
      while (n < maxTicks && travel.landings === flights) {
        rig.step(1, each);
        n++;
      }
      return n;
    },
  };
  return rig;
}

/** Tap a key code for one tick (press + release delivered as one edge). */
export function tap(rig: TravelRig, code: string): void {
  rig.input.keyDown(code);
  rig.step(1);
  rig.input.keyUp(code);
}
