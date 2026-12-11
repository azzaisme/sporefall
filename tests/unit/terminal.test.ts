/**
 * Upgrade terminal (spec §10.1): station sites on Safehaven / resource / extraction worlds (none on
 * heart worlds), solid collision, reach = 2.5 m + line of sight, E raises one open request,
 * interactables registry.
 */
import { describe, expect, it } from 'vitest';
import { TerminalSystem } from '../../src/app/TerminalSystem';
import { UPGRADE_TERMINAL } from '../../src/config/upgrades';
import { addScaled, v3 } from '../../src/math/vec3';
import { emptyIntent, PlayerController } from '../../src/player/PlayerController';
import { CollisionLayer, SOLID_MASK } from '../../src/world/CollisionWorld';
import { Interactables } from '../../src/world/Interactables';
import { generatePlanet, safehavenSpec, type PlanetData } from '../../src/world/Planet';
import { TERMINAL_OWNER } from '../../src/world/TerminalSite';
import { generateBelt } from '../../src/world/BeltGenerator';
import { worldSpec } from '../../src/world/BeltBuilder';

function standAt(pl: PlanetData, d: number): PlayerController {
  const f = pl.terminal!;
  const pc = new PlayerController({ id: pl.spec.id, collision: pl.collision });
  const foot = addScaled(v3(), f.front, f.facing, d);
  addScaled(foot, foot, f.up, 1.5);
  pl.collision.surfacePointBelow(foot, foot);
  pc.spawn(foot, v3(-f.facing.x, -f.facing.y, -f.facing.z));
  pc.lookAt(f.console);
  return pc;
}

describe('VANTA terminal sites', () => {
  it('Safehaven, both resource worlds and Last Light have a station; heart worlds do not', () => {
    const belt = generateBelt(31337);
    for (const w of belt.worlds) {
      if (w.role === 'heart') continue;
      const pl = generatePlanet(worldSpec(w));
      expect(pl.terminal, w.id).not.toBeNull();
      // Station sits on its reserved, flattened site and is solid.
      const hits: number[] = [];
      const mid = addScaled(v3(), pl.terminal!.base, pl.terminal!.up, 0.8);
      pl.collision.overlapSphere(mid, 0.2, CollisionLayer.PROP, hits);
      expect(hits.some((h) => pl.collision.owner(h) === TERMINAL_OWNER)).toBe(true);
      expect(pl.validation.ok, `${w.id}: ${pl.validation.issues.join(', ')}`).toBe(true);
    }
    const heart = belt.worlds.find((w) => w.role === 'heart')!;
    expect(generatePlanet(worldSpec(heart)).terminal).toBeNull();
  });

  it('the player cannot walk through the station', () => {
    const pl = generatePlanet(safehavenSpec(2024));
    const pc = standAt(pl, 3);
    const it = emptyIntent();
    it.moveY = 1;
    for (let i = 0; i < 120; i++) pc.tick(it, 1 / 60);
    const f = pl.terminal!;
    const along = (pc.position.x - f.base.x) * f.facing.x + (pc.position.y - f.base.y) * f.facing.y + (pc.position.z - f.base.z) * f.facing.z;
    const lateral = Math.hypot(pc.position.x - f.base.x - f.facing.x * along, pc.position.y - f.base.y - f.facing.y * along, pc.position.z - f.base.z - f.facing.z * along);
    // Either stopped in front of the cabinet or slid around it — never inside its footprint.
    expect(along > 0.3 || lateral > 0.46).toBe(true);
  });
});

describe('TerminalSystem reach + E', () => {
  it('in reach within 2.5 m with line of sight; out of reach beyond; E raises exactly one request', () => {
    const pl = generatePlanet(safehavenSpec(2025));
    const inter = new Interactables();
    const ts = new TerminalSystem(inter);
    ts.addWorld(pl);
    ts.addWorld(pl); // idempotent
    expect(inter.forWorld('S').filter((i) => i.kind === 'terminal').length).toBe(1);
    const far = standAt(pl, 4);
    ts.update('S', far.position, far.eye, far.frame.viewDir(v3()), pl.collision, true);
    expect(ts.inRange).toBe(false);
    expect(ts.nearby).toBeNull();
    expect(ts.interact()).toBe(false);
    const near = standAt(pl, 1.2);
    ts.update('S', near.position, near.eye, near.frame.viewDir(v3()), pl.collision, true);
    expect(ts.distance).toBeLessThanOrEqual(UPGRADE_TERMINAL.interactRange);
    expect(ts.lineOfSight).toBe(true);
    expect(ts.nearby?.id).toBe('terminal-S');
    // Cannot use while dead / in flight.
    ts.update('S', near.position, near.eye, near.frame.viewDir(v3()), pl.collision, false);
    expect(ts.nearby).toBeNull();
    ts.update('S', near.position, near.eye, near.frame.viewDir(v3()), pl.collision, true);
    // Back turned: no prompt (facing requirement).
    ts.update('S', near.position, near.eye, v3(-near.frame.viewDir(v3()).x, -near.frame.viewDir(v3()).y, -near.frame.viewDir(v3()).z), pl.collision, true);
    expect(ts.facing).toBe(false);
    expect(ts.nearby).toBeNull();
    ts.update('S', near.position, near.eye, near.frame.viewDir(v3()), pl.collision, true);
    expect(ts.interact()).toBe(true);
    expect(ts.takeRequest()?.id).toBe('terminal-S');
    expect(ts.takeRequest()).toBeNull();
    expect(ts.opens).toBe(1);
    // Another world id: no station there in this registry.
    ts.update('G', near.position, near.eye, near.frame.viewDir(v3()), pl.collision, true);
    expect(ts.nearby).toBeNull();
    ts.dispose();
    expect(inter.size).toBe(0);
  });

  it('a wall between the eye and the console blocks the prompt (line of sight)', () => {
    const pl = generatePlanet(safehavenSpec(2026));
    const ts = new TerminalSystem(new Interactables());
    ts.addWorld(pl);
    const pc = standAt(pl, 1.6);
    const f = pl.terminal!;
    ts.update('S', pc.position, pc.eye, pc.frame.viewDir(v3()), pl.collision, true);
    expect(ts.nearby).not.toBeNull();
    const mid = v3((pc.eye.x + f.console.x) / 2, (pc.eye.y + f.console.y) / 2, (pc.eye.z + f.console.z) / 2);
    const side = v3(f.facing.y * f.up.z - f.facing.z * f.up.y, f.facing.z * f.up.x - f.facing.x * f.up.z, f.facing.x * f.up.y - f.facing.y * f.up.x);
    pl.collision.addBox(mid, side, f.up, f.facing, v3(0.6, 0.6, 0.05), CollisionLayer.PROP, 'wall');
    ts.update('S', pc.position, pc.eye, pc.frame.viewDir(v3()), pl.collision, true);
    expect(ts.inRange).toBe(true);
    expect(ts.lineOfSight).toBe(false);
    expect(ts.nearby).toBeNull();
    void SOLID_MASK;
  });
});
