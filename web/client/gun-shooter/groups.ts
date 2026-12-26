/**
 * The three courses, as groups — and the six keys, as operators on them.
 *
 * Each course is a solid seen from one fixed side, and the rotations that land that solid on itself
 * are a group: D₄ for the square tile, A₄ for the tetrahedron, S₄ for the cube. A pose is one
 * element of the group — the rotation that takes the resting pose to it — so "the solid looks like
 * this" and "the element is `g`" are the same statement, and two solids that look alike are at the
 * same element.
 *
 * An operator is a turn about an axis fixed to the *screen*, not to the solid: → always carries the
 * front to the right, whatever the solid is showing at the time. So pressing `s` in pose `g` is a
 * multiplication on the left, `s · g`, and pressing `s` and then `t` is `t · s · g`. All three
 * courses are played with the same six keys, and what a key does on each is the turn of that solid
 * which goes the way the key points:
 *
 * |      | tile (D₄)                | tetrahedron (A₄)                         | cube (S₄)    |
 * | ---- | ------------------------ | ---------------------------------------- | ------------ |
 * | ← →  | half turn, over sideways | third of a turn, about the top corner    | quarter turn |
 * | ↑ ↓  | half turn, over endways  | half turn: front corner ⇄ top            | quarter turn |
 * | ↺ ↻  | quarter turn, flat       | third of a turn, about the front corner  | quarter turn |
 *
 * The tetrahedron's ← and → were half turns too, swapping the front corner with the left or the
 * right one. Those are about slanted axes, so nothing rolled the way the key pointed, and it played
 * harder than the cube. About the top corner, the front one goes where the key says, and the two
 * keys undo each other.
 *
 * Everything the rules need — the elements, what each key does to each element, and how many
 * presses lie between any two poses — is worked out here once, at load.
 */

import {
  axisAngle,
  conjugate,
  cross,
  dot,
  IDENTITY,
  mul,
  normalize,
  type Quat,
  sameRotation,
  sub,
  type Vec3,
} from "./quat.ts";

/** The six keys: four ways to roll the solid, and two to twist it flat. */
export type Op = "left" | "right" | "up" | "down" | "ccw" | "cw";

/** In the order the pad lays them out: `↺ ↑ ↻` over `← ↓ →`. */
export const OPS: readonly Op[] = ["ccw", "up", "cw", "left", "down", "right"];

export type CourseId = "D4" | "A4" | "S4";

/** The courses, easiest first. */
export const COURSE_IDS: readonly CourseId[] = ["D4", "S4", "A4"];

/** One face of a solid. */
export interface Face {
  /** Its corners, counter-clockwise seen from outside, in the resting pose. */
  points: readonly Vec3[];
  normal: Vec3;
  /** Which of the course's colours it is painted, or `null` for the tile's plain edge. */
  color: number | null;
}

/** A turn, as an axis on the screen and an angle — kept apart so it can be animated. */
export interface Turn {
  axis: Vec3;
  angle: number;
}

/** One course. */
export interface Course {
  id: CourseId;
  /** The group's name as it is written — `D₄`. */
  group: string;
  /** What the solid is called. */
  shape: string;
  faces: readonly Face[];
  turns: Readonly<Record<Op, Turn>>;
  /** The elements, as rotations. Element 0 is `e`, the resting pose. */
  elements: readonly Quat[];
  /** `next[op][g]`: the pose that `op` takes pose `g` to. */
  next: Readonly<Record<Op, readonly number[]>>;
  /** `distance[g][h]`: the fewest presses from pose `g` to pose `h`. */
  distance: readonly (readonly number[])[];
  /** The largest of those. */
  diameter: number;
}

const TAU = Math.PI * 2;
const X: Vec3 = [1, 0, 0];
const Y: Vec3 = [0, 1, 0];
const Z: Vec3 = [0, 0, 1];

/** A convex face from its corners, turned to go counter-clockwise from outside. */
function face(points: readonly Vec3[], color: number | null): Face {
  const n = normalize(
    cross(sub(points[1], points[0]), sub(points[2], points[1])),
  );
  // The solids are all centred on the origin, so outwards is away from it.
  return dot(n, points[0]) > 0 ? { points, normal: n, color } : {
    points: [...points].reverse(),
    normal: [-n[0], -n[1], -n[2]],
    color,
  };
}

/** The square tile: a front, a back, and a plain edge. */
function tile(): Face[] {
  const a = 0.78;
  const t = 0.13;
  const ring: readonly (readonly [number, number])[] = [
    [-a, -a],
    [a, -a],
    [a, a],
    [-a, a],
  ];
  return [
    face(ring.map(([x, y]): Vec3 => [x, y, t]), 0),
    face(ring.map(([x, y]): Vec3 => [x, y, -t]), 1),
    ...ring.map(([x, y], i) => {
      const [u, v] = ring[(i + 1) % 4];
      return face([[x, y, -t], [u, v, -t], [u, v, t], [x, y, t]], null);
    }),
  ];
}

/** The tetrahedron's corners: one at the viewer, then the top, the lower left, the lower right. */
const CORNERS: readonly Vec3[] = [
  [0, 0, 1],
  [0, (2 * Math.SQRT2) / 3, -1 / 3],
  [-Math.sqrt(2 / 3), -Math.SQRT2 / 3, -1 / 3],
  [Math.sqrt(2 / 3), -Math.SQRT2 / 3, -1 / 3],
];

/** The tetrahedron. Face `i` is the one without corner `i`. */
function tetrahedron(): Face[] {
  return CORNERS.map((_, i) => face(CORNERS.filter((_, j) => j !== i), i));
}

/**
 * The cube, as a die: a face's colour is one less than its pips.
 *
 * Opposite faces add up to seven, and 1, 2, 3 go round anticlockwise about the corner they share —
 * which is the corner at the viewer in the resting pose, so that is what the resting die shows.
 */
function cube(): Face[] {
  const a = 0.62;
  const side = (n: Vec3, u: Vec3, color: number): Face => {
    const v = cross(n, u);
    const at = (s: number, t: number): Vec3 => [
      a * (n[0] + s * u[0] + t * v[0]),
      a * (n[1] + s * u[1] + t * v[1]),
      a * (n[2] + s * u[2] + t * v[2]),
    ];
    return face([at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], color);
  };
  return [
    side(Z, X, 1),
    side([0, 0, -1], X, 4),
    side(Y, X, 0),
    side([0, -1, 0], X, 5),
    side(X, Y, 2),
    side([-1, 0, 0], Y, 3),
  ];
}

/** The middle of the edge between the front corner and the top: half a turn about it swaps them. */
const FRONT_TOP: Vec3 = normalize([
  CORNERS[0][0] + CORNERS[1][0],
  CORNERS[0][1] + CORNERS[1][1],
  CORNERS[0][2] + CORNERS[1][2],
]);

/**
 * Closes a course's operators into a group, and tabulates it.
 *
 * @param id The course's code
 * @param group The group's written name
 * @param shape What the solid is called
 * @param faces The solid, in its resting pose
 * @param turns What each key does to it
 */
function course(
  id: CourseId,
  group: string,
  shape: string,
  faces: readonly Face[],
  turns: Readonly<Record<Op, Turn>>,
): Course {
  const step = (op: Op) => axisAngle(turns[op].axis, turns[op].angle);
  const elements: Quat[] = [IDENTITY];
  const find = (q: Quat) => elements.findIndex((e) => sameRotation(e, q));

  // Everything the keys reach from rest. It closes because the solid has finitely many poses; if a
  // turn were not one of the solid's own, it would run away, and that is a mistake to hear about.
  for (let i = 0; i < elements.length; i++) {
    for (const op of OPS) {
      const q = mul(step(op), elements[i]);
      if (find(q) === -1) elements.push(q);
    }
    if (elements.length > 60) throw new Error(`${id}: the turns do not close`);
  }

  const next = Object.fromEntries(
    OPS.map((op) => [op, elements.map((g) => find(mul(step(op), g)))]),
  ) as Record<Op, number[]>;

  // Breadth first from every pose. The keys act on the left, so the word from `g` to `h` is the
  // word from `e` to `h · g⁻¹`: one table would do, but the full one is at most 24 by 24.
  const distance = elements.map((_, start) => {
    const row = elements.map(() => -1);
    row[start] = 0;
    const queue = [start];
    for (const g of queue) {
      for (const op of OPS) {
        const h = next[op][g];
        if (row[h] === -1) {
          row[h] = row[g] + 1;
          queue.push(h);
        }
      }
    }
    return row;
  });

  return {
    id,
    group,
    shape,
    faces,
    turns,
    elements,
    next,
    distance,
    diameter: Math.max(...distance[0]),
  };
}

const flat = (steps: number): Pick<Record<Op, Turn>, "ccw" | "cw"> => ({
  ccw: { axis: Z, angle: TAU / steps },
  cw: { axis: Z, angle: -TAU / steps },
});

/** The three courses, built once. */
export const COURSES: Readonly<Record<CourseId, Course>> = {
  D4: course("D4", "D₄", "四角", tile(), {
    left: { axis: Y, angle: -Math.PI },
    right: { axis: Y, angle: Math.PI },
    up: { axis: X, angle: -Math.PI },
    down: { axis: X, angle: Math.PI },
    ...flat(4),
  }),
  A4: course("A4", "A₄", "三角すい", tetrahedron(), {
    left: { axis: CORNERS[1], angle: -TAU / 3 },
    right: { axis: CORNERS[1], angle: TAU / 3 },
    up: { axis: FRONT_TOP, angle: Math.PI },
    down: { axis: FRONT_TOP, angle: -Math.PI },
    ...flat(3),
  }),
  S4: course("S4", "S₄", "さいころ", cube(), {
    left: { axis: Y, angle: -TAU / 4 },
    right: { axis: Y, angle: TAU / 4 },
    up: { axis: X, angle: -TAU / 4 },
    down: { axis: X, angle: TAU / 4 },
    ...flat(4),
  }),
};

/**
 * Where a word leads.
 *
 * @param c The course
 * @param from The pose it starts in
 * @param word The operators, first pressed first
 * @returns The pose it ends in
 */
export function run(c: Course, from: number, word: readonly Op[]): number {
  return word.reduce((g, op) => c.next[op][g], from);
}

/**
 * An operator that goes the shortest way from one pose to another.
 *
 * @param c The course
 * @param from The pose now
 * @param to The pose wanted
 * @returns The first press of a shortest word, or `null` when already there
 */
export function towards(c: Course, from: number, to: number): Op | null {
  const left = c.distance[from][to];
  if (left === 0) return null;
  return OPS.find((op) => c.distance[c.next[op][from]][to] === left - 1) ??
    null;
}

/**
 * How many presses it takes to do an operator until nothing has changed: its order.
 *
 * @param c The course
 * @param op The operator
 */
export function orderOf(c: Course, op: Op): number {
  let g = c.next[op][0];
  let n = 1;
  while (g !== 0) {
    g = c.next[op][g];
    n += 1;
  }
  return n;
}

/**
 * The element that carries one pose to another, whatever word spells it: `h · g⁻¹`.
 *
 * @param c The course
 * @param g The pose it starts from
 * @param h The pose it ends in
 * @returns An index into `c.elements`
 */
export function difference(c: Course, g: number, h: number): number {
  const q = mul(c.elements[h], conjugate(c.elements[g]));
  return c.elements.findIndex((e) => sameRotation(e, q));
}
