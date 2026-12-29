/**
 * The hypercube's boundary: eight rooms, and what a step through a window does to where you are.
 *
 * The hypercube is [-1, 1]⁴ and a room is one of its eight cells, the cube where one coordinate is
 * held at ±1. So a room is named by the direction it faces — a signed axis, ±1 to ±4 — and `-room`
 * is the room across from it. Two rooms share a wall unless they are the same or opposite, which
 * makes six windows a room and twenty-four in all.
 *
 * Whoever stands in a room carries a frame: which signed axis each of the three directions of the
 * screen's space is, and which one points out of the hypercube. Going through the wall ahead turns
 * the frame a quarter in the plane of "ahead" and "out": what was ahead is now out, and what was
 * out is now behind. The other two directions do not notice. That one rule, `cross`, is the whole
 * of the gluing — nothing in the game says which wall leads where except it.
 *
 * What follows from it, and what the tests hold it to: a walk through the four side windows never
 * changes which way is up, so a room is always stood in on the same face until somebody goes
 * through a floor or a ceiling. Then it does.
 */

/** A room, or a direction: axis 1–4 with a sign. */
export type Room = 1 | 2 | 3 | 4 | -1 | -2 | -3 | -4;

export const ROOMS: readonly Room[] = [1, -1, 2, -2, 3, -3, 4, -4];

export function opposite(room: Room): Room {
  return -room as Room;
}

/** Whether two rooms share a wall. */
export function adjacent(a: Room, b: Room): boolean {
  return Math.abs(a) !== Math.abs(b);
}

/** The directions of the room as the player sees it: x to the right, y up, z towards the viewer. */
export type Axis = 0 | 1 | 2;

/** One of the six walls, as the player sees them. */
export interface Side {
  axis: Axis;
  sign: 1 | -1;
}

export const SIDES: readonly Side[] = [
  { axis: 0, sign: 1 },
  { axis: 0, sign: -1 },
  { axis: 1, sign: 1 },
  { axis: 1, sign: -1 },
  { axis: 2, sign: 1 },
  { axis: 2, sign: -1 },
];

export const CEILING: Side = SIDES[2];
export const FLOOR: Side = SIDES[3];

/** Where somebody is and how they stand: four signed axes, a rotation of the hypercube. */
export interface Frame {
  /** The axis along each direction of the player's space. */
  readonly dirs: readonly [Room, Room, Room];
  /** The axis pointing out of the hypercube, which is the room itself. */
  readonly room: Room;
}

/** The room behind a wall. */
export function behind(frame: Frame, side: Side): Room {
  return (side.sign * frame.dirs[side.axis]) as Room;
}

/** Which wall leads to a room, or `null` for this room and the one across from it. */
export function sideOf(frame: Frame, room: Room): Side | null {
  return SIDES.find((side) => behind(frame, side) === room) ?? null;
}

/** The frame on the other side of a window. */
export function cross(frame: Frame, side: Side): Frame {
  const dirs: [Room, Room, Room] = [...frame.dirs];
  dirs[side.axis] = (-side.sign * frame.room) as Room;
  return { dirs, room: behind(frame, side) };
}

/** The room overhead. The one underfoot is across from it. */
export function up(frame: Frame): Room {
  return frame.dirs[1];
}

/**
 * The sign of the frame as a permutation of signed axes: 1 for a rotation, -1 for a mirror image.
 *
 * `cross` keeps it, so nobody ever comes home left-handed.
 */
export function handedness(frame: Frame): 1 | -1 {
  const order = [...frame.dirs, frame.room];
  let sign = 1;
  for (let i = 0; i < 4; i += 1) {
    if (order[i] < 0) sign = -sign;
    for (let j = i + 1; j < 4; j += 1) {
      if (Math.abs(order[i]) > Math.abs(order[j])) sign = -sign;
    }
  }
  return sign as 1 | -1;
}

/**
 * A frame standing in `room` with `overhead` up.
 *
 * Four of them do, a quarter turn apart; this is always the same one, and never a mirror image.
 */
export function standing(room: Room, overhead: Room): Frame {
  const [a, b] = ([1, 2, 3, 4] as Room[]).filter((axis) =>
    adjacent(axis, room) && adjacent(axis, overhead)
  );
  const frame: Frame = { dirs: [a, overhead, b], room };
  return handedness(frame) === 1
    ? frame
    : { dirs: [a, overhead, opposite(b)], room };
}

/** A window, the same from both of its sides: 0 to 23. */
export function windowId(a: Room, b: Room): number {
  const [p, q] = Math.abs(a) < Math.abs(b) ? [a, b] : [b, a];
  const pair = WINDOW_PAIRS.findIndex(([i, j]) =>
    i === Math.abs(p) && j === Math.abs(q)
  );
  return pair * 4 + (p < 0 ? 2 : 0) + (q < 0 ? 1 : 0);
}

const WINDOW_PAIRS = [[1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]] as const;

export const WINDOWS = 24;
