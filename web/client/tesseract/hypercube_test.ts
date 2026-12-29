/// <reference lib="deno.ns" />

import { deepStrictEqual, equal, notEqual, ok } from "node:assert/strict";

import {
  adjacent,
  behind,
  CEILING,
  cross,
  FLOOR,
  type Frame,
  handedness,
  opposite,
  type Room,
  ROOMS,
  type Side,
  sideOf,
  SIDES,
  standing,
  up,
  windowId,
  WINDOWS,
} from "./hypercube.ts";

const back = ({ axis, sign }: Side): Side => ({
  axis,
  sign: -sign as 1 | -1,
});
const name = (f: Frame) => `${f.dirs} ${f.room}`;

/** Every frame that can be walked to. */
const frames: Frame[] = (() => {
  const found = new Map<string, Frame>();
  const queue = [standing(1, 2)];
  for (let f; (f = queue.pop()) !== undefined;) {
    if (found.has(name(f))) continue;
    found.set(name(f), f);
    queue.push(...SIDES.map((side) => cross(f!, side)));
  }
  return [...found.values()];
})();

/** The corners of a room's face, in the hypercube's own four coordinates. */
function corners(frame: Frame, side: Side): string[] {
  const [i, j] = [0, 1, 2].filter((axis) => axis !== side.axis);
  const found: string[] = [];
  for (const a of [1, -1]) {
    for (const b of [1, -1]) {
      const p = [0, 0, 0, 0];
      const put = (dir: Room, size: number) =>
        p[Math.abs(dir) - 1] = Math.sign(dir) * size;
      put(frame.room, 1);
      put(frame.dirs[side.axis], side.sign);
      put(frame.dirs[i], a);
      put(frame.dirs[j], b);
      // In the order they are seen from here, so that a flip would show.
      found.push(`${p}`);
    }
  }
  return found;
}

Deno.test("there are 192 frames, the rotations of a hypercube, and no mirror images", () => {
  equal(frames.length, 192);
  ok(frames.every((f) => handedness(f) === 1));
});

Deno.test("the wall between two rooms is one and the same square, seen in the same place", () => {
  for (const f of frames) {
    for (const side of SIDES) {
      const next = cross(f, side);
      deepStrictEqual(corners(f, side), corners(next, back(side)));
    }
  }
});

Deno.test("a room has six neighbours: all but itself and the one across", () => {
  for (const f of frames) {
    const around = SIDES.map((side) => behind(f, side));
    equal(new Set(around).size, 6);
    ok(!around.includes(f.room) && !around.includes(opposite(f.room)));
    for (const room of ROOMS) {
      equal(sideOf(f, room) !== null, adjacent(room, f.room));
    }
  }
});

Deno.test("a window goes back where it came from", () => {
  for (const f of frames) {
    for (const side of SIDES) {
      equal(name(cross(cross(f, side), back(side))), name(f));
    }
  }
});

Deno.test("straight on is home again in four rooms, and not before", () => {
  for (const f of frames) {
    for (const side of SIDES) {
      const rooms = [f.room];
      let at = f;
      for (let i = 0; i < 4; i += 1) rooms.push((at = cross(at, side)).room);
      equal(name(at), name(f));
      equal(new Set(rooms).size, 4);
    }
  }
});

Deno.test("round an upright edge there are three rooms, and a quarter turn", () => {
  for (const f of frames) {
    // Ahead, then the way that was to the right, and so on round the same edge.
    const ahead: Side = { axis: 2, sign: -1 };
    const right: Side = { axis: 0, sign: 1 };
    const left: Side = { axis: 0, sign: -1 };
    const home = cross(cross(cross(f, ahead), right), back(ahead));
    equal(home.room, f.room);
    equal(up(home), up(f));
    notEqual(name(home), name(f));
    // Turned about the upright axis: what was ahead is now to one side.
    ok([left, right].some((side) => behind(home, side) === behind(f, ahead)));
  }
});

Deno.test("only a floor or a ceiling changes which face is the floor", () => {
  for (const f of frames) {
    for (const side of SIDES) {
      const next = cross(f, side);
      if (side.axis !== 1) equal(up(next), up(f));
      else notEqual(up(next), up(f));
    }
    // Up through the ceiling, the floor is the wall just come through; down, the ceiling is.
    equal(behind(cross(f, CEILING), FLOOR), f.room);
    equal(behind(cross(f, FLOOR), CEILING), f.room);
  }
});

Deno.test("there are 24 windows, each with one number from both sides", () => {
  const ids = new Set<number>();
  for (const a of ROOMS) {
    for (const b of ROOMS) {
      if (!adjacent(a, b)) continue;
      equal(windowId(a, b), windowId(b, a));
      ids.add(windowId(a, b));
    }
  }
  deepStrictEqual(
    [...ids].sort((a, b) => a - b),
    Array.from({ length: WINDOWS }, (_, i) => i),
  );
});
