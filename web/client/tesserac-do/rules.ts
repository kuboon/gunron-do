/**
 * The rules of a stage, without a screen: what a window lets through, what a face does when it is
 * stood on, and when a stage is over.
 *
 * A stage is a puzzle on rooms and floors. Where exactly somebody stands in a room never matters to
 * it, nor which way they look, so a position is a room and what is overhead: forty-eight of them.
 * Everything a face carries — the gate, a key, a plate — works only while that face is the floor.
 *
 * `solve` answers how few windows a stage takes from anywhere in it, and through which. The tests
 * use it to promise that every stage can be finished; the game uses it for the hint.
 */

import { adjacent, opposite, type Room, ROOMS, windowId } from "./hypercube.ts";

/** One face of one room, named by the room and by what is on the other side of the face. */
export interface Face {
  room: Room;
  beyond: Room;
}

/** Bars over a window. A plate opens those that are shut and shuts those that are open. */
export interface Bars {
  between: readonly [Room, Room];
  /** Whether they are shut when the stage begins. */
  shut: boolean;
}

export interface Stage {
  name: string;
  /** What is new in it, in a line. */
  lead: string;
  start: { room: Room; overhead: Room };
  gate: Face;
  keys: readonly Face[];
  plates: readonly Face[];
  bars: readonly Bars[];
  /** Whether a window shuts for good behind whoever goes through it. */
  brittle: boolean;
  /** The rooms the watchman goes round, one for every window the player goes through. */
  watch: readonly Room[];
}

export interface State {
  readonly room: Room;
  readonly overhead: Room;
  /** A bit for each key in hand. */
  readonly keys: number;
  /** Whether the plates have the bars the other way round. */
  readonly flipped: boolean;
  /** A bit for each window that has shut behind the player. */
  readonly spent: number;
  /** Where on its round the watchman is. */
  readonly beat: number;
}

export function begin(stage: Stage): State {
  return { ...stage.start, keys: 0, flipped: false, spent: 0, beat: 0 };
}

/** What keeps a window shut. */
export type Shut = "gate" | "bars" | "spent";

/** Whether a window is shut, and by what. */
export function shut(
  stage: Stage,
  state: State,
  a: Room,
  b: Room,
): Shut | null {
  const id = windowId(a, b);
  if (id === windowId(stage.gate.room, stage.gate.beyond)) return "gate";
  if ((state.spent >> id & 1) === 1) return "spent";
  const bars = barsOn(stage, a, b);
  return bars !== null && bars.shut !== state.flipped ? "bars" : null;
}

export function barsOn(stage: Stage, a: Room, b: Room): Bars | null {
  const id = windowId(a, b);
  return stage.bars.find((bars) => windowId(...bars.between) === id) ?? null;
}

/** Where the watchman is, or will be `ahead` windows from now. */
export function watchman(
  stage: Stage,
  state: State,
  ahead = 0,
): Room | null {
  const { watch } = stage;
  return watch.length === 0 ? null : watch[(state.beat + ahead) % watch.length];
}

/** What is overhead after going from `room` to `to`. */
export function overheadAfter(room: Room, overhead: Room, to: Room): Room {
  if (to === overhead) return opposite(room);
  if (to === opposite(overhead)) return room;
  return overhead;
}

export type Passage =
  | { kind: "through"; state: State }
  | { kind: "caught" }
  | { kind: "shut"; by: Shut };

/** Goes through the window to a neighbouring room, if it can be gone through. */
export function pass(stage: Stage, state: State, to: Room): Passage {
  const by = shut(stage, state, state.room, to);
  if (by !== null) return { kind: "shut", by };
  const from = watchman(stage, state);
  const next = watchman(stage, state, 1);
  // In the room when the player arrives, or met in the window on the way.
  if (next !== null && (next === to || from === to && next === state.room)) {
    return { kind: "caught" };
  }
  return {
    kind: "through",
    state: {
      room: to,
      overhead: overheadAfter(state.room, state.overhead, to),
      keys: state.keys,
      flipped: state.flipped,
      spent: stage.brittle
        ? state.spent | 1 << windowId(state.room, to)
        : state.spent,
      beat: stage.watch.length === 0
        ? 0
        : (state.beat + 1) % stage.watch.length,
    },
  };
}

/** Whether a face is the floor somebody is standing on. */
export function underfoot(state: State, face: Face): boolean {
  return state.room === face.room && state.overhead === opposite(face.beyond);
}

/** Picks up a key, if it stands on the floor here and is not in hand already. */
export function take(stage: Stage, state: State, key: number): State | null {
  return underfoot(state, stage.keys[key]) && (state.keys >> key & 1) === 0
    ? { ...state, keys: state.keys | 1 << key }
    : null;
}

/** Steps on a plate, if it is in the floor here. */
export function press(stage: Stage, state: State, plate: number): State | null {
  return underfoot(state, stage.plates[plate])
    ? { ...state, flipped: !state.flipped }
    : null;
}

export function unlocked(stage: Stage, state: State): boolean {
  return state.keys === (1 << stage.keys.length) - 1;
}

export function finished(stage: Stage, state: State): boolean {
  return unlocked(stage, state) && underfoot(state, stage.gate);
}

/** One thing to do on the way out. */
export type Deed =
  | { do: "pass"; to: Room }
  | { do: "take"; key: number }
  | { do: "press"; plate: number };

/**
 * The shortest way out: fewest windows, and everything to do in between.
 *
 * A* over the states. What is left is guessed from the same stage with every obstacle taken away,
 * which never guesses high, so the first way out found is a shortest one — and it is close enough
 * that a stage whose windows shut behind you is searched in milliseconds.
 *
 * @returns What to do in order, or `null` when there is no way out from here
 */
export function solve(stage: Stage, from: State): Deed[] | null {
  const guess = distances(stage);
  const left = (s: State) =>
    guess.get(place(s.room, s.overhead, s.keys)) ?? Infinity;
  interface Node {
    state: State;
    cost: number;
    parent: Node | null;
    deed: Deed | null;
  }
  // A queue for each total: totals are small whole numbers.
  const queues: Node[][] = [];
  const push = (node: Node) => {
    const total = node.cost + left(node.state);
    if (total !== Infinity) (queues[total] ??= []).push(node);
  };
  const best = new Map<string, number>();
  push({ state: from, cost: 0, parent: null, deed: null });
  for (let total = 0; total < queues.length; total += 1) {
    for (let node; (node = queues[total]?.pop()) !== undefined;) {
      const { state, cost } = node;
      if (finished(stage, state)) {
        const deeds: Deed[] = [];
        for (let at: Node | null = node; at?.deed; at = at.parent) {
          deeds.unshift(at.deed);
        }
        return deeds;
      }
      const name = label(state);
      if ((best.get(name) ?? Infinity) <= cost) continue;
      best.set(name, cost);
      const grow = (next: State | null, deed: Deed, price: number) => {
        if (next !== null) {
          push({ state: next, cost: cost + price, parent: node, deed });
        }
      };
      stage.keys.forEach((_, key) =>
        grow(take(stage, state, key), { do: "take", key }, 0)
      );
      stage.plates.forEach((_, plate) =>
        grow(press(stage, state, plate), { do: "press", plate }, 0)
      );
      for (const to of ROOMS) {
        if (!adjacent(state.room, to)) continue;
        const passage = pass(stage, state, to);
        if (passage.kind === "through") {
          grow(passage.state, { do: "pass", to }, 1);
        }
      }
    }
  }
  return null;
}

/** How many windows a way out goes through. */
export function windowsIn(deeds: readonly Deed[]): number {
  return deeds.filter((deed) => deed.do === "pass").length;
}

function label(s: State): string {
  return `${s.room},${s.overhead},${s.keys},${
    s.flipped ? 1 : 0
  },${s.spent},${s.beat}`;
}

function place(room: Room, overhead: Room, keys: number): string {
  return `${room},${overhead},${keys}`;
}

const known = new WeakMap<Stage, Map<string, number>>();

/** Windows to the gate from every position and every set of keys, with nothing in the way. */
function distances(stage: Stage): Map<string, number> {
  const cached = known.get(stage);
  if (cached !== undefined) return cached;
  const all = (1 << stage.keys.length) - 1;
  const { gate } = stage;
  // Backwards from the gate. Every step can be taken back, so a step's price is the same both ways;
  // a key in hand is put down where it stands.
  const found = new Map<string, number>();
  let ring: [Room, Room, number][] = [[gate.room, opposite(gate.beyond), all]];
  for (let far = 0; ring.length > 0; far += 1) {
    const next: typeof ring = [];
    for (let i = 0; i < ring.length; i += 1) {
      const [room, overhead, keys] = ring[i];
      const name = place(room, overhead, keys);
      if (found.has(name)) continue;
      found.set(name, far);
      stage.keys.forEach((face, key) => {
        if (
          (keys >> key & 1) === 1 && room === face.room &&
          overhead === opposite(face.beyond)
        ) ring.push([room, overhead, keys & ~(1 << key)]);
      });
      for (const to of ROOMS) {
        if (adjacent(room, to)) {
          next.push([to, overheadAfter(room, overhead, to), keys]);
        }
      }
    }
    ring = next;
  }
  known.set(stage, found);
  return found;
}
