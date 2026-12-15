import { v, add, sub, mul, unit, rotation, type Vec } from "./vectors";
import { make, cachedMesh, type World, type Item } from "./world";
import { tint, oddities } from "./collection.ts";
import { playCue } from "./audio";
type Point = { obj?: Item; p: Vec; dist: number; slot: number; shard: number };
type Tools = {
  damage: (
    o: Item,
    d: number,
    crit?: boolean,
    contact?: Vec,
    counter?: boolean,
    slot?: number,
    shard?: number,
  ) => void;
  spark: (a: Vec, b: Vec, c: string, s?: string, t?: number) => void;
  puff: (a: Vec, c: string) => void;
  visible: (a: Vec, b: Vec) => boolean;
  ray: (a: Vec, b: Vec, d: number, cover?: boolean) => Point;
  heal: (n: number, hp: boolean) => void;
};
type Actor = {
  id: number;
  mesh: ReturnType<typeof make>;
  age: number;
  life: number;
  at: Vec;
  goal: Vec;
  from: Vec;
  target?: Item;
  offset: number;
  timer: number;
  rank: boolean;
  power: number;
  seen: Set<Item>;
  pair?: Actor;
};
function distance(p: Vec, a: Vec, b: Vec) {
  const d = sub(b, a),
    t = Math.max(
      0,
      Math.min(1, sub(p, a).dot(d) / Math.max(0.00001, d.lengthSq())),
    );
  return p.distance(add(a, d, t));
}
export function createTricks({
  damage,
  spark,
  puff,
  visible,
  ray,
  heal,
}: Tools) {
  const active: Actor[] = [];
  let siphon: Item | undefined,
    streak = 0,
    gap = 0;
  function clear() {
    for (const a of active) a.mesh.destroy();
    active.length = 0;
    siphon = undefined;
    streak = gap = 0;
  }
  function addActor(
    id: number,
    at: Vec,
    life: number,
    power: number,
    rank: boolean,
    target?: Item,
  ) {
    const mesh = make("odd", id);
    const a: Actor = {
      id,
      mesh,
      age: 0,
      at: at.clone(),
      from: at.clone(),
      goal: at.clone(),
      life,
      power,
      rank,
      target,
      offset: 0,
      timer: 0,
      seen: new Set(),
    };
    mesh.setPosition(at);
    active.push(a);
    return a;
  }
  function burst(
    w: World,
    p: Vec,
    r: number,
    d: number,
    c: string,
    stagger = false,
  ) {
    puff(p, c);
    playCue("shatter", 0.51, 0, 0.89);
    for (const o of w.list("enemy")) {
      if (o.age < 1 || o.pos.distance(p) > r + o.rad || !visible(p, o.pos))
        continue;
      spark(p, o.pos, c, "", 0.2);
      if (stagger && o.i !== 4 && !o.stage) {
        o.stun = 0.54;
        o.wind = o.volley = 0;
      }
      damage(o, d, false, o.pos, true);
    }
  }
  function chill(o: Item, power: number, rank: boolean) {
    if (
      o.hp <= 0 ||
      active.some((a) => a.id === 6 && a.target === o && a.life > 0)
    )
      return;
    if (o.i !== 4 && !o.stage) o.stun = Math.max(o.stun, 0.48);
    addActor(6, o.pos, 2.2, power, rank, o);
  }
  function shoot(
    id: number,
    w: World,
    eye: Vec,
    aim: Vec,
    right: Vec,
    muzzle: Vec,
    power: number,
    rank: boolean,
  ) {
    const c = tint(id),
      spec = oddities[id - 5],
      reach = spec.reach;
    const { obj, p, slot, shard } = ray(eye, aim, reach);
    const target = obj?.t === "enemy" ? obj : undefined;
    const candidates = w.list("enemy").filter((o) => o.age >= 1);
    const inCone = (p: Vec, cos: number) =>
      p.distance(eye) <= reach &&
      unit(sub(p, eye)).dot(aim) > cos &&
      visible(eye, p);
    const strike = (d: number) => {
      if (obj)
        damage(
          obj,
          d * power * (obj.t === "ore" ? 0.25 : 1),
          !!target && slot < 0 && sub(p, obj.pos).dot(obj.n) > 0.44 * obj.rad,
          p,
          false,
          slot,
          shard,
        );
    };
    if (id !== 5 && id !== 13) spark(muzzle, p, c, "", 0.116);
    if (obj && !target) strike([27, 32, 45, 43, 34, 58, 9, 28, 44, 39][id - 5]);
    if (id === 5) {
      const len = ray(eye, aim, reach, true).dist;
      const a = addActor(id, muzzle, 0.95, power, rank);
      a.goal = add(eye, aim, Math.max(0.55, len - 0.14));
      a.timer = Math.max(0.12, len / 36);
      a.life = 2 * a.timer;
    } else if (id === 6 && target) {
      const frozen = active.find(
        (a) => a.id === 6 && a.life > 0 && a.target === target,
      );
      if (frozen) {
        frozen.life = 0;
        const center = target.pos.clone();
        strike(56);
        burst(w, center, 3.5, 24 * power, c);
        if (rank)
          for (const o of candidates)
            if (
              o !== target &&
              o.pos.distance(center) < 4 &&
              visible(center, o.pos)
            )
              chill(o, power, rank);
      } else {
        strike(18);
        chill(target, power, rank);
      }
    } else if (id === 7 || id === 8 || id === 12) {
      const count = id === 7 ? (rank ? 2 : 1) : id === 8 ? 4 : 6;
      const prior = active.filter((a) => a.id === id && a.life > 0);
      if (prior.length >= count) {
        prior[0].life = 0;
        if (prior[0].pair) prior[0].pair.life = 0;
      }
      const direct = target?.pos ?? add(p, aim, -0.36);
      const q = unit(sub(direct, w.c));
      const anchor = w.point(q, id === 8 ? 0.26 : 0.73);
      const a = addActor(
        id,
        visible(eye, anchor) ? anchor : add(p, aim, -0.45),
        id === 7 ? 7 : 12,
        power,
        rank,
      );
      if (id === 12) {
        const first = prior.find((b) => !b.pair && b.life > 0);
        if (first && visible(first.at, a.at)) {
          a.pair = first;
          first.pair = a;
          first.life = a.life = 7;
          first.offset = 1;
          playCue("arc", 0.47);
        }
        if (target) strike(14);
      }
    } else if (id === 9) {
      const a = addActor(id, muzzle, 0.28, power, rank);
      a.goal = aim.clone();
      let any = false;
      for (const o of w.list("shot"))
        if (!o.returned && o.owner?.hp && inCone(o.pos, 0.45)) {
          o.returned = true;
          o.age = 0;
          o.e.render!.meshInstances[0].mesh = cachedMesh("shot", 0x99f562);
          spark(o.pos, o.owner.pos, c);
          if (rank) heal(6, false);
          any = true;
        }
      for (const o of candidates)
        if (inCone(o.pos, 0.816)) {
          spark(muzzle, o.pos, c);
          damage(o, power * (62 - 3 * eye.distance(o.pos)), false, o.pos);
          any = true;
        }
      return any;
    } else if (id === 10 && target) {
      const a = addActor(
        id,
        target.pos,
        rank ? 1.86 : 1.16,
        power,
        rank,
        target,
      );
      a.offset = rank ? 5 : 3;
      a.timer = 0.34;
      strike(20);
    } else if (id === 11) {
      streak =
        target && siphon === target && gap > 0 ? Math.min(5, streak + 1) : 0;
      gap = 0.22;
      siphon = target;
      if (target) {
        strike(6 + streak);
        if (streak > 1) heal(1.25, rank);
        spark(p, add(eye, right, 0.3), c, "•", 0.23);
      }
    } else if (id === 13) {
      const choices = candidates
        .filter((o) => inCone(o.pos, 0.8))
        .sort((a, b) => a.pos.distance(eye) - b.pos.distance(eye));
      if (!choices.length) {
        puff(p, c);
        return false;
      }
      for (let j = 0; j < (rank ? 5 : 3); j++) {
        const a = addActor(
          id,
          muzzle,
          1.65,
          power,
          rank,
          choices[j % choices.length],
        );
        a.offset = j;
        a.goal = add(aim, right, ((j % 3) - 1) * 1.2);
      }
      return true;
    } else if (id === 14 && target) {
      const balloon = active.find(
        (a) => a.id === id && a.target === target && a.life > 0,
      );
      if (balloon) {
        balloon.life = 0;
        const center = target.pos.clone();
        strike(47);
        burst(w, center, 5, 57 * power, c, rank);
      } else {
        addActor(id, target.pos, 1.64, power, rank, target);
        if (target.i !== 4 && !target.stage) {
          target.stun = 0.55;
          target.volley = target.wind = 0;
        }
        strike(16);
      }
    }
    return !!target;
  }
  function tick(dt: number, w: World, eye: Vec, slow: boolean) {
    gap -= dt;
    if (!active.length) return;
    const foes = w.list("enemy").filter((o) => o.age >= 1);
    for (let index = active.length - 1; index >= 0; index--) {
      const a = active[index],
        { id, mesh, rank, power } = a,
        c = tint(id);
      if (a.life <= 0) {
        mesh.destroy();
        active.splice(index, 1);
        continue;
      }
      a.life -= dt;
      a.age += dt;
      let scale = 1,
        axis = unit(sub(a.at, w.c));
      const old = a.at;
      const pick = (r: number) =>
        foes
          .filter(
            (o) => o.hp > 0 && o.pos.distance(a.at) < r && visible(a.at, o.pos),
          )
          .sort((x, y) => x.pos.distance(a.at) - y.pos.distance(a.at))[0];
      if (id === 5) {
        const returning = a.age >= a.timer;
        if (returning && !a.offset) {
          a.offset = 1;
          a.seen.clear();
        }
        a.at = returning
          ? v().lerp(a.goal, eye, Math.min(1, a.age / a.timer - 1))
          : v().lerp(a.from, a.goal, a.age / a.timer);
        if (!visible(old, a.at)) a.life = 0;
        else
          for (const o of foes)
            if (
              !a.seen.has(o) &&
              distance(o.pos, old, a.at) < o.rad + 0.35 &&
              visible(a.at, o.pos)
            ) {
              damage(o, power * (returning && rank ? 60 : 30), false, o.pos);
              a.seen.add(o);
            }
        if (a.at.distance(eye) < 0.72) a.life = 0;
        if (!slow) spark(old, a.at, c, "", 0.062);
      } else if (id === 6 || id === 14) {
        const o = a.target!;
        if (o.hp <= 0) {
          if (id === 14) burst(w, a.at, 4, 34 * power, c, rank);
          a.life = 0;
        } else if (id === 6) {
          a.at = o.pos.clone();
          scale = o.rad * 1.46;
        } else {
          a.at = add(
            o.pos,
            o.n,
            o.rad + 0.61 + (slow ? 0 : 0.1 * Math.sin(a.age * 8)),
          );
          if ((a.timer -= dt) <= 0) {
            spark(o.pos, a.at, c, "", 0.15);
            a.timer = 0.086;
          }
          scale = 0.4 + 0.8 * Math.min(1, a.age * 3);
          if (a.life <= 0) burst(w, o.pos, 3, 25 * power, c, rank);
        }
      } else if (id === 7) {
        a.timer -= dt;
        if (a.timer <= 0) {
          const o = pick(11);
          a.timer = o ? 0.62 : 0.12;
          if (o) {
            spark(a.at, o.pos, c, "", 0.2);
            playCue("spit", 0.43, 0, 1 + a.offset * 0.12);
            damage(o, 21 * power, false, o.pos);
            if (++a.offset >= 6) a.life = 0;
          }
        }
        scale = 0.93 + 0.18 * Math.max(0, a.timer * 4 - 1.5);
      } else if (id === 8) {
        scale = a.age < 0.32 ? 0.63 : 1;
        if (a.age > 0.32 && (a.offset ? a.age > a.timer : !!pick(2.55))) {
          burst(w, a.at, 4.4, (a.offset ? 43 : 78) * power, c);
          if (rank && !a.offset) {
            a.offset = 1;
            a.timer = a.age + 0.48;
          } else a.life = 0;
        }
      } else if (id === 9) {
        axis = a.goal;
        a.at = add(a.from, axis, a.age * 28);
        scale = 0.4 + a.age * 13;
        if (!visible(old, a.at)) a.life = 0;
      } else if (id === 10) {
        a.timer -= dt;
        if (!a.target?.hp) a.target = pick(7);
        if (a.target) {
          a.at = add(a.target.pos, a.target.n, a.target.rad + 0.15);
          if (a.timer <= 0) {
            damage(a.target, 22 * power, false, a.target.pos);
            spark(a.at, a.target.pos, c);
            playCue("click", 0.45);
            a.timer += 0.34;
            if (--a.offset <= 0) a.life = 0;
          }
        } else a.life = 0;
      } else if (id === 12) {
        a.timer -= dt;
        if (a.pair && a.offset && a.pair.life > 0 && a.timer <= 0) {
          a.timer = 0.18;
          const b = a.pair.at;
          spark(a.at, b, c, "", 0.23);
          for (const o of foes)
            if (distance(o.pos, a.at, b) < o.rad + 0.45 && visible(a.at, o.pos))
              damage(o, 13 * power, false, o.pos);
        } else if (!a.pair && rank && a.timer <= 0) {
          a.timer = 0.85;
          const o = pick(4);
          if (o) {
            spark(a.at, o.pos, c);
            damage(o, 20 * power, false, o.pos);
          }
        }
      } else if (id === 13) {
        if (!a.target?.hp) a.target = pick(12);
        const o = a.target;
        if (!o) a.life = 0;
        else {
          const dir =
            a.age < 0.109
              ? unit(add(a.goal, axis, 0.6 + (a.offset % 2) * 0.43))
              : unit(sub(o.pos, a.at));
          const d = Math.min(dt * 26, a.at.distance(o.pos));
          a.at = add(a.at, dir, d);
          if (!visible(old, a.at)) a.life = 0;
          else if (a.at.distance(o.pos) < o.rad + 0.2) {
            damage(o, 22 * power, false, o.pos);
            a.life = 0;
          }
          if (!slow) spark(old, a.at, c, "", 0.071);
        }
      }
      mesh.setPosition(a.at);
      mesh.setRotation(rotation(axis));
      if (!slow)
        mesh.rotateLocal(0, a.age * (id === 5 ? 720 : id === 10 ? 210 : 65), 0);
      mesh.setLocalScale(scale, scale, scale);
      if (a.life <= 0) {
        mesh.destroy();
        active.splice(index, 1);
      }
    }
  }
  return { active, shoot, tick, clear };
}
