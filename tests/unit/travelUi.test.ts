/**
 * Map layout + world-marker placement (spec §11.4): pure parts of the map overlay and markers.
 *  - the 2D map keeps every node inside the box, separated enough for labels, deterministic;
 *  - markers: on-screen targets stay put; off-screen ones clamp to the edge box with an arrow
 *    pointing toward them; targets BEHIND the camera are always clamped (mirrored) — never drawn
 *    in front as if visible.
 */
import { describe, expect, it } from 'vitest';
import { generateBelt } from '../../src/world/BeltGenerator';
import { mapLayout } from '../../src/ui/MapOverlay';
import { layoutMarker, type MarkerLayout } from '../../src/ui/WorldMarkers';

describe('map layout', () => {
  it('seven nodes inside the box, ≥ min spacing apart (labels fit), deterministic, Safehaven left of Last Light', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const belt = generateBelt(seed * 7919);
      const a = mapLayout(belt);
      const b = mapLayout(belt);
      expect(a).toEqual(b);
      expect(a).toHaveLength(7);
      for (const n of a) {
        expect(n.x).toBeGreaterThanOrEqual(0.1 - 1e-9);
        expect(n.x).toBeLessThanOrEqual(0.9 + 1e-9);
        expect(n.y).toBeGreaterThanOrEqual(0.05);
        expect(n.y).toBeLessThanOrEqual(0.95);
      }
      let minD = Infinity;
      for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
        minD = Math.min(minD, Math.hypot(a[i]!.x - a[j]!.x, (a[i]!.y - a[j]!.y) * (620 / 1000)));
      }
      expect(minD).toBeGreaterThan(0.12);
      const S = a.find((n) => n.id === 'S')!;
      const X = a.find((n) => n.id === 'X')!;
      expect(S.x).toBeLessThanOrEqual(X.x);
    }
  });
});

describe('world marker placement', () => {
  const box = { left: 70, right: 1210, top: 96, bottom: 570 };
  const out: MarkerLayout = { x: 0, y: 0, offscreen: false, arrowDeg: 0 };

  it('on-screen targets are placed at their projection', () => {
    layoutMarker(640, 300, 20, 1280, 720, box, out);
    expect(out.offscreen).toBe(false);
    expect(out.x).toBe(640);
    expect(out.y).toBe(300);
  });

  it('off-screen targets clamp to the edge box with an arrow toward them', () => {
    layoutMarker(1800, 360, 20, 1280, 720, box, out);
    expect(out.offscreen).toBe(true);
    expect(out.x).toBeCloseTo(box.right, 6);
    expect(out.arrowDeg).toBeCloseTo(90 + (Math.atan2(360 - 333, 1800 - 640) * 180) / Math.PI, 0);
    layoutMarker(640, -500, 20, 1280, 720, box, out);
    expect(out.y).toBeCloseTo(box.top, 6);
    expect(Math.abs(out.arrowDeg)).toBeLessThan(5); // pointing up
  });

  it('targets behind the camera are always clamped (mirrored the short way round), never shown as visible', () => {
    // Behind and slightly right: projection lands on the left half → mirrored to the right edge.
    layoutMarker(500, 360, -10, 1280, 720, box, out);
    expect(out.offscreen).toBe(true);
    expect(out.x).toBeGreaterThan(640);
    // Even a "centre" projection behind the camera is pushed to an edge.
    layoutMarker(640, 360, -5, 1280, 720, box, out);
    expect(out.offscreen).toBe(true);
    const onEdge = Math.abs(out.x - box.left) < 1e-6 || Math.abs(out.x - box.right) < 1e-6 || Math.abs(out.y - box.top) < 1e-6 || Math.abs(out.y - box.bottom) < 1e-6;
    expect(onEdge).toBe(true);
  });
});
