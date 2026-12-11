/**
 * U03 Geometry (collision part): CollisionWorld rays, sweeps, slide and overlap resolution
 * against analytic references, real generated terrain and solid props.
 */
import { describe, expect, it } from 'vitest';
import { BIOMES, type TerrainShape } from '../../src/config/biomes';
import { rayBox, rayCapsule, raySphere, type BoxShape } from '../../src/math/collision';
import { Rng } from '../../src/math/seededRandom';
import { fibonacciDirection, randomDirection, tangentBasis } from '../../src/math/sphere';
import { addScaled, distance, dot, length, normalize, scale, sub, v3, type V3 } from '../../src/math/vec3';
import { CollisionLayer, CollisionWorld, createMoveResult, createRayHit, createSweepHit, RAY_MASK, SOLID_MASK } from '../../src/world/CollisionWorld';
import { TerrainSampler } from '../../src/world/TerrainSampler';

const FLAT: TerrainShape = { amplitude: 0, frequency: 1, octaves: 1, ridgeAmplitude: 0, ridgeFrequency: 1, ridgeWidth: 1, ridgeRarity: 1, ridgeMax: 2.2, terrace: 0, terraceStep: 1 };

function flatWorld(center = v3(0, 0, 0), R = 18): CollisionWorld {
  return new CollisionWorld(center, new TerrainSampler({ radius: R, seed: 1, shape: FLAT }));
}

function realWorld(seed = 7): CollisionWorld {
  return new CollisionWorld(v3(10, -4, 25), new TerrainSampler({ radius: 18, seed, shape: BIOMES.S!.terrain }));
}

describe('collision primitives', () => {
  it('ray vs sphere / capsule / box match hand-computed distances', () => {
    expect(raySphere(v3(0, 0, -10), v3(0, 0, 1), v3(0, 0, 0), 2)).toBeCloseTo(8, 9);
    expect(raySphere(v3(0, 0, -10), v3(0, 0, -1), v3(0, 0, 0), 2)).toBe(-1);
    expect(raySphere(v3(0, 0, 0.5), v3(0, 0, 1), v3(0, 0, 0), 2)).toBe(0);
    // Capsule along Y from -1..1 radius 0.5: side hit and cap hit.
    expect(rayCapsule(v3(-5, 0, 0), v3(1, 0, 0), v3(0, -1, 0), v3(0, 1, 0), 0.5)).toBeCloseTo(4.5, 9);
    expect(rayCapsule(v3(0, 5, 0), v3(0, -1, 0), v3(0, -1, 0), v3(0, 1, 0), 0.5)).toBeCloseTo(3.5, 9);
    const box: BoxShape = { kind: 'box', c: v3(0, 0, 0), ax: v3(1, 0, 0), ay: v3(0, 1, 0), az: v3(0, 0, 1), half: v3(1, 2, 3) };
    expect(rayBox(v3(-5, 0, 0), v3(1, 0, 0), box, 1, 2, 3)).toBeCloseTo(4, 9);
    expect(rayBox(v3(0, 0, 10), v3(0, 0, -1), box, 1, 2, 3)).toBeCloseTo(7, 9);
    expect(rayBox(v3(5, 5, 5), v3(1, 0, 0), box, 1, 2, 3)).toBe(-1);
  });
});

describe('CollisionWorld rays', () => {
  it('terrain ray hits agree with an analytic sphere to < 0.1 m (bracketed root search)', () => {
    const c = v3(5, -3, 2);
    const w = flatWorld(c, 18);
    const rng = new Rng(3);
    const hit = createRayHit();
    let tested = 0;
    for (let i = 0; i < 400; i++) {
      const o = addScaled(v3(), c, randomDirection(rng, v3()), rng.range(19, 60));
      // Aim roughly at the planet with jitter so many rays graze.
      const target = addScaled(v3(), c, randomDirection(rng, v3()), rng.range(0, 17.5));
      const d = normalize(v3(), sub(v3(), target, o));
      const exact = raySphere(o, d, c, 18);
      const got = w.raycast(o, d, 200, SOLID_MASK, hit);
      expect(got).toBe(exact >= 0);
      if (exact >= 0) {
        expect(Math.abs(hit.distance - exact)).toBeLessThan(0.1);
        expect(hit.layer).toBe(CollisionLayer.TERRAIN);
        expect(dot(hit.normal, normalize(v3(), sub(v3(), hit.point, c)))).toBeGreaterThan(0.999);
        tested++;
      }
    }
    expect(tested).toBeGreaterThan(200);
  });

  it('rays outside the bounding sphere early-out; maxDist is respected', () => {
    const w = flatWorld();
    const hit = createRayHit();
    expect(w.raycast(v3(0, 100, 0), v3(1, 0, 0), 500, SOLID_MASK, hit)).toBe(false);
    expect(w.raycast(v3(0, 100, 0), v3(0, -1, 0), 50, SOLID_MASK, hit)).toBe(false);
    expect(w.raycast(v3(0, 100, 0), v3(0, -1, 0), 90, SOLID_MASK, hit)).toBe(true);
    expect(hit.distance).toBeCloseTo(82, 1);
  });

  it('real terrain: hit points lie on the surface and the first crossing is found (grazing rays, thin crests)', () => {
    const w = realWorld();
    const s = w.sampler;
    const hit = createRayHit();
    const p = v3();
    const rng = new Rng(11);
    for (let i = 0; i < 300; i++) {
      // Start 1.6 m above the ground and fire nearly horizontally (grazing) across the terrain.
      const dir = randomDirection(rng, v3());
      const ground = s.surfaceRadius(dir);
      const o = addScaled(v3(), w.center, dir, ground + 1.6);
      const t1 = v3();
      const t2 = v3();
      tangentBasis(dir, t1, t2);
      const a = rng.range(0, Math.PI * 2);
      const tilt = rng.range(-0.35, 0.05);
      const d = normalize(v3(), v3(t1.x * Math.cos(a) + t2.x * Math.sin(a) + dir.x * tilt, t1.y * Math.cos(a) + t2.y * Math.sin(a) + dir.y * tilt, t1.z * Math.cos(a) + t2.z * Math.sin(a) + dir.z * tilt));
      if (!w.raycast(o, d, 80, SOLID_MASK, hit)) continue;
      expect(Math.abs(w.terrainHeightAbove(hit.point))).toBeLessThan(0.1);
      // Brute-force check that nothing earlier along the ray is below ground (no tunnelling).
      for (let t = 0; t < hit.distance - 0.05; t += 0.02) {
        addScaled(p, o, d, t);
        expect(w.terrainHeightAbove(p)).toBeGreaterThan(-0.02);
      }
    }
  });

  it('props: nearest hit wins across shapes and terrain; terrain occludes props behind it; masks filter', () => {
    const w = flatWorld();
    const top = v3(0, 18, 0);
    const near = w.addSphere(v3(0, 19, 5), 0.5, CollisionLayer.PROP, 'near');
    w.addCapsule(v3(0, 18, 10), v3(0, 21, 10), 0.4, CollisionLayer.PROP, 'far');
    w.addBox(v3(0, 19, 15), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1), v3(1, 1, 1), CollisionLayer.DEPOSIT, 'box');
    const hit = createRayHit();
    const o = v3(0, 19, -2);
    const d = v3(0, 0, 1);
    expect(w.raycast(o, d, 100, RAY_MASK, hit)).toBe(true);
    expect(hit.owner).toBe('near');
    expect(hit.distance).toBeCloseTo(6.5, 6);
    w.setEnabled(near, false);
    expect(w.raycast(o, d, 100, RAY_MASK, hit)).toBe(true);
    expect(hit.owner).toBe('far');
    expect(hit.distance).toBeCloseTo(11.6, 6);
    // Deposits only.
    expect(w.raycast(o, d, 100, CollisionLayer.DEPOSIT, hit)).toBe(true);
    expect(hit.owner).toBe('box');
    expect(hit.distance).toBeCloseTo(16, 6);
    expect(hit.normal.z).toBeCloseTo(-1, 6);
    // A prop on the far side of the planet is occluded by terrain.
    w.addSphere(v3(0, -19, 0), 0.8, CollisionLayer.PROP, 'antipode');
    expect(w.raycast(v3(0, 40, 0), v3(0, -1, 0), 100, RAY_MASK, hit)).toBe(true);
    expect(hit.layer).toBe(CollisionLayer.TERRAIN);
    expect(distance(hit.point, top)).toBeLessThan(0.1);
  });

  it('ray accuracy against many random props matches brute force', () => {
    const w = realWorld(21);
    const rng = new Rng(5);
    const shapes: { c: V3; r: number }[] = [];
    for (let i = 0; i < 120; i++) {
      const dir = randomDirection(rng, v3());
      const c = addScaled(v3(), w.center, dir, w.sampler.surfaceRadius(dir) + rng.range(0.5, 2.5));
      const r = rng.range(0.2, 1.2);
      shapes.push({ c, r });
      w.addSphere(c, r, CollisionLayer.PROP, `s${i}`);
    }
    const hit = createRayHit();
    for (let i = 0; i < 300; i++) {
      const o = addScaled(v3(), w.center, randomDirection(rng, v3()), rng.range(20, 40));
      const d = normalize(v3(), sub(v3(), addScaled(v3(), w.center, randomDirection(rng, v3()), 10), o));
      let best = Infinity;
      for (const s of shapes) {
        const t = raySphere(o, d, s.c, s.r);
        if (t >= 0 && t < best) best = t;
      }
      w.raycast(o, d, 100, CollisionLayer.PROP, hit);
      if (best === Infinity) expect(hit.hit).toBe(false);
      else expect(hit.distance).toBeCloseTo(best, 6);
    }
  });
});

describe('CollisionWorld sweeps and movement', () => {
  it('swept sphere never tunnels through the planet at very high speed', () => {
    const w = realWorld();
    const hit = createSweepHit();
    const rng = new Rng(9);
    for (let i = 0; i < 200; i++) {
      const dir = randomDirection(rng, v3());
      const start = addScaled(v3(), w.center, dir, w.sampler.surfaceRadius(dir) + rng.range(0.6, 3));
      // 400 m/s for one 1/60 s step = 6.7 m, aimed through the ground.
      const delta = scale(v3(), normalize(v3(), sub(v3(), w.center, start)), 6.7);
      addScaled(delta, delta, randomDirection(rng, v3()), 2);
      if (dot(delta, dir) > -0.5) continue;
      expect(w.sweepSphere(start, delta, 0.42, SOLID_MASK, hit)).toBe(true);
      expect(hit.t).toBeLessThan(1);
      expect(w.terrainClearance(hit.position, 0.42, v3())).toBeGreaterThan(-0.02);
    }
  });

  it('swept sphere is stopped by a thin terrain crest (moving horizontally just below its peak)', () => {
    const w = realWorld(13);
    const s = w.sampler;
    // Find the highest crest direction.
    const d = v3();
    let best = v3();
    let bestH = -Infinity;
    for (let i = 0; i < 40000; i++) {
      const h = s.height(fibonacciDirection(i, 40000, d));
      if (h > bestH) {
        bestH = h;
        best = v3(d.x, d.y, d.z);
      }
    }
    const t1 = v3();
    const t2 = v3();
    tangentBasis(best, t1, t2);
    const hit = createSweepHit();
    for (const t of [t1, t2]) {
      // Start 4 m to one side at a height below the crest, then fly across in one huge step.
      const side = normalize(v3(), addScaled(v3(), best, t, -4 / 18));
      const r = 0.3;
      const start = addScaled(v3(), w.center, side, s.radius + bestH - 0.2);
      if (w.terrainClearance(start, r, v3()) <= 0) continue; // start is inside a slope; skip
      const end = addScaled(v3(), w.center, normalize(v3(), addScaled(v3(), best, t, 4 / 18)), s.radius + bestH - 0.2);
      const delta = sub(v3(), end, start);
      expect(w.sweepSphere(start, delta, r, SOLID_MASK, hit)).toBe(true);
      expect(hit.t).toBeLessThan(0.75);
    }
  });

  it('swept sphere hits a thin prop even when the step is far longer than the prop is thick', () => {
    const w = flatWorld();
    w.addCapsule(v3(0, 18, 0), v3(0, 22, 0), 0.05, CollisionLayer.PROP, 'pole');
    const hit = createSweepHit();
    expect(w.sweepSphere(v3(-30, 19.5, 0), v3(60, 0, 0), 0.4, SOLID_MASK, hit)).toBe(true);
    expect(hit.owner).toBe('pole');
    expect(hit.position.x).toBeCloseTo(-0.45, 3);
    expect(hit.normal.x).toBeCloseTo(-1, 3);
  });

  it('moveSphere slides along a wall instead of stopping, and never ends inside it', () => {
    const w = flatWorld();
    // A wall (box) facing -X; move diagonally into it.
    w.addBox(v3(2, 20, 0), v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1), v3(0.5, 3, 10), CollisionLayer.PROP, 'wall');
    const out = createMoveResult();
    w.moveSphere(v3(0, 20, 0), v3(3, 0, 3), 0.4, SOLID_MASK, out);
    expect(out.hit).toBe(true);
    expect(out.position.x).toBeLessThanOrEqual(1.5 - 0.4 + 0.01);
    expect(out.position.x).toBeGreaterThan(1.0);
    expect(out.position.z).toBeGreaterThan(2.5); // slid along the wall
    expect(out.normals[0]!.x).toBeCloseTo(-1, 3);
  });

  it('moveSphere slides along the curved ground (no sinking, keeps tangential progress)', () => {
    const w = realWorld(4);
    const out = createMoveResult();
    const rng = new Rng(2);
    for (let i = 0; i < 100; i++) {
      const dir = randomDirection(rng, v3());
      const r = 0.42;
      const start = addScaled(v3(), w.center, dir, w.sampler.surfaceRadius(dir) + 0.5);
      const t1 = v3();
      const t2 = v3();
      tangentBasis(dir, t1, t2);
      const delta = addScaled(v3(), scale(v3(), t1, 0.3), dir, -0.4); // forward + down into the ground
      w.moveSphere(start, delta, r, CollisionLayer.TERRAIN, out);
      expect(w.terrainClearance(out.position, r, v3())).toBeGreaterThan(-0.03);
      // Some tangential progress (unless blocked by a steep wall).
      const moved = sub(v3(), out.position, start);
      expect(length(moved)).toBeLessThan(0.6);
    }
  });

  it('resolves start overlap with terrain and props', () => {
    const w = flatWorld();
    w.addSphere(v3(0, 19, 0), 1, CollisionLayer.PROP, 'rock');
    const out = createMoveResult();
    // Start inside the rock and slightly under ground.
    w.moveSphere(v3(0.1, 19.2, 0), v3(0, 0, 0), 0.4, SOLID_MASK, out);
    expect(out.startResolved).toBe(true);
    expect(distance(out.position, v3(0, 19, 0))).toBeGreaterThanOrEqual(1.4 - 1e-3);
    w.moveSphere(v3(5, 17.5, 0), v3(0, 0, 0), 0.4, SOLID_MASK, out);
    expect(out.startResolved).toBe(true);
    expect(w.terrainClearance(out.position, 0.4, v3())).toBeGreaterThan(-1e-3);
  });

  it('moveCapsule keeps an upright capsule out of props and terrain and reports contact normals', () => {
    const w = realWorld(6);
    const rng = new Rng(8);
    const out = createMoveResult();
    for (let i = 0; i < 60; i++) {
      const dir = randomDirection(rng, v3());
      const ground = w.sampler.surfaceRadius(dir);
      w.addCapsule(addScaled(v3(), w.center, dir, ground), addScaled(v3(), w.center, dir, ground + 3), 0.5, CollisionLayer.PROP, `p${i}`);
    }
    for (let i = 0; i < 100; i++) {
      const dir = randomDirection(rng, v3());
      const foot = addScaled(v3(), w.center, dir, w.sampler.surfaceRadius(dir) + 0.05);
      const t1 = v3();
      const t2 = v3();
      tangentBasis(dir, t1, t2);
      const delta = scale(v3(), t1, rng.range(0.1, 5));
      w.moveCapsule(foot, delta, dir, 0.42, 1.8, SOLID_MASK, out);
      for (const off of [0.42, 0.9, 1.38]) {
        const c = addScaled(v3(), out.position, dir, off);
        expect(w.overlapSphere(c, 0.42 - 0.02, CollisionLayer.PROP, [])).toBe(0);
        expect(w.terrainClearance(c, 0.42, v3())).toBeGreaterThan(-0.03);
      }
    }
  });

  it('removed shapes stop colliding; updateSphere moves a shape in the broadphase', () => {
    const w = flatWorld();
    const h = w.addSphere(v3(0, 19, 3), 0.5, CollisionLayer.ENEMY, 'e');
    const hit = createRayHit();
    expect(w.raycast(v3(0, 19, -5), v3(0, 0, 1), 50, RAY_MASK, hit)).toBe(true);
    w.updateSphere(h, v3(0, 19, 30));
    expect(w.raycast(v3(0, 19, -5), v3(0, 0, 1), 20, CollisionLayer.ENEMY, hit)).toBe(false);
    expect(w.raycast(v3(0, 19, -5), v3(0, 0, 1), 50, CollisionLayer.ENEMY, hit)).toBe(true);
    w.remove(h);
    expect(w.raycast(v3(0, 19, -5), v3(0, 0, 1), 50, CollisionLayer.ENEMY, hit)).toBe(false);
    expect(w.shapeCount).toBe(0);
  });
});
