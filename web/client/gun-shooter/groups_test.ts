/// <reference lib="deno.ns" />

import { deepStrictEqual, equal, notEqual, ok } from "node:assert/strict";

import {
  COURSE_IDS,
  COURSES,
  difference,
  type Op,
  OPS,
  orderOf,
  run,
  towards,
} from "./groups.ts";
import { mul, rotate, sameRotation, type Vec3 } from "./quat.ts";
import { panels } from "./solid.ts";

const courses = COURSE_IDS.map((id) => COURSES[id]);

Deno.test("the poses are D₄, A₄ and S₄: 8, 12 and 24", () => {
  deepStrictEqual(courses.map((c) => c.elements.length), [8, 12, 24]);
});

Deno.test("the poses are closed under composition, and each has an inverse", () => {
  for (const c of courses) {
    const find = (a: number, b: number) =>
      c.elements.findIndex((e) =>
        sameRotation(e, mul(c.elements[a], c.elements[b]))
      );
    c.elements.forEach((_, a) => {
      const row = c.elements.map((_, b) => find(a, b));
      ok(!row.includes(-1), `${c.id}: a product left the group`);
      equal(
        new Set(row).size,
        c.elements.length,
        `${c.id}: not a Latin square`,
      );
    });
  }
});

Deno.test("elements have the orders their groups say", () => {
  const orders = (c: typeof courses[number]) => {
    const count: Record<number, number> = {};
    for (const q of c.elements) {
      let p = q;
      let n = 1;
      while (!sameRotation(p, c.elements[0])) {
        p = mul(q, p);
        n += 1;
      }
      count[n] = (count[n] ?? 0) + 1;
    }
    return count;
  };
  deepStrictEqual(orders(COURSES.D4), { 1: 1, 2: 5, 4: 2 });
  deepStrictEqual(orders(COURSES.A4), { 1: 1, 2: 3, 3: 8 });
  deepStrictEqual(orders(COURSES.S4), { 1: 1, 2: 9, 3: 8, 4: 6 });
});

Deno.test("every operator lands the solid on itself", () => {
  for (const c of courses) {
    const corners = c.faces.flatMap((f) => f.points);
    const near = (a: Vec3, b: Vec3) =>
      Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-9;
    for (const q of c.elements) {
      for (const p of corners) {
        const moved = rotate(q, p);
        ok(corners.some((v) => near(v, moved)), `${c.id}: a corner came loose`);
      }
    }
  }
});

Deno.test("opposite keys undo each other", () => {
  const pairs: [Op, Op][] = [["left", "right"], ["up", "down"], ["ccw", "cw"]];
  for (const c of courses) {
    for (const [a, b] of pairs) {
      c.elements.forEach((_, g) => equal(run(c, g, [a, b]), g));
    }
  }
  const orders = courses.map((c) => OPS.map((op) => orderOf(c, op)));
  deepStrictEqual(orders, [
    // ↺ ↑ ↻ ← ↓ →
    [4, 2, 4, 2, 2, 2],
    [3, 2, 3, 3, 2, 3],
    [4, 4, 4, 4, 4, 4],
  ]);
});

Deno.test("the front goes the way the key points", () => {
  // What is nearest the viewer at rest: the tile's face, the tetrahedron's corner, the cube's face.
  const front: Vec3 = [0, 0, 1];
  for (const c of [COURSES.A4, COURSES.S4]) {
    const to = (op: Op) => rotate(c.elements[c.next[op][0]], front);
    ok(to("right")[0] > 0.5, `${c.id} →`);
    ok(to("left")[0] < -0.5, `${c.id} ←`);
    ok(to("up")[1] > 0.5, `${c.id} ↑`);
  }
  // And the tetrahedron's top stays put while it goes round.
  const { A4 } = COURSES;
  const top: Vec3 = [0, (2 * Math.SQRT2) / 3, -1 / 3];
  for (const op of ["left", "right"] as const) {
    const [x, y, z] = rotate(A4.elements[A4.next[op][0]], top);
    ok(Math.hypot(x - top[0], y - top[1], z - top[2]) < 1e-9, op);
  }
});

Deno.test("the relations the rules page gives", () => {
  const same = (c: typeof courses[number], a: Op[], b: Op[]) =>
    c.elements.forEach((_, g) => equal(run(c, g, a), run(c, g, b)));
  const { D4, A4, S4 } = COURSES;
  same(D4, ["left"], ["right"]);
  same(D4, ["up"], ["down"]);
  // The tile's two flips and the half twist are, with `e`, Klein's four-group.
  same(D4, ["left", "up"], ["ccw", "ccw"]);
  same(D4, ["up", "left"], ["ccw", "ccw"]);
  same(D4, ["left", "ccw", "ccw"], ["up"]);
  same(A4, ["ccw", "ccw"], ["cw"]);
  same(A4, ["right", "right"], ["left"]);
  same(A4, ["up"], ["down"]);
  same(S4, ["right", "right", "right"], ["left"]);
});

Deno.test("order matters: → then ↻ is not ↻ then →", () => {
  for (const c of courses) {
    notEqual(run(c, 0, ["right", "cw"]), run(c, 0, ["cw", "right"]));
  }
});

Deno.test("how far poses are apart, as the rules page gives it", () => {
  const spread = (c: typeof courses[number]) => {
    const count = Array.from({ length: c.diameter + 1 }, () => 0);
    for (const d of c.distance[0]) count[d] += 1;
    return count;
  };
  deepStrictEqual(courses.map(spread), [
    [1, 4, 3],
    [1, 5, 6],
    [1, 6, 11, 6],
  ]);
});

Deno.test("distance depends only on the element between two poses", () => {
  for (const c of courses) {
    c.elements.forEach((_, g) =>
      c.elements.forEach((_, h) =>
        equal(c.distance[g][h], c.distance[0][difference(c, g, h)])
      )
    );
  }
});

Deno.test("following `towards` arrives in exactly the distance", () => {
  for (const c of courses) {
    c.elements.forEach((_, g) =>
      c.elements.forEach((_, h) => {
        const word: Op[] = [];
        for (let op; (op = towards(c, run(c, g, word), h)) !== null;) {
          word.push(op);
        }
        equal(word.length, c.distance[g][h]);
      })
    );
  }
});

Deno.test("no two poses look alike", () => {
  for (const c of courses) {
    const looks = c.elements.map((q) =>
      // Which ink is seen where, and for the tile which way its arrow points.
      panels(c, q, 0, 0, 100).map((p) => {
        const at = (points: readonly (readonly [number, number])[]) =>
          points[0].map((v) => Math.round(v)).join(",");
        const middle = p.outline.reduce(
          (s, [x, y]) => [s[0] + x, s[1] + y],
          [0, 0],
        ).map((v) => Math.round(v / p.outline.length));
        const tip = c.id === "D4" && p.mark.length > 0 ? at(p.mark[0]) : "";
        return `${p.ink}@${middle}${tip}`;
      }).sort().join(" ")
    );
    equal(new Set(looks).size, c.elements.length, c.id);
  }
});
