/// <reference lib="deno.ns" />

import { equal, notEqual, ok } from "node:assert/strict";

import {
  adjacent,
  cross,
  opposite,
  type Room,
  ROOMS,
  SIDES,
  standing,
  up,
} from "./hypercube.ts";
import {
  begin,
  finished,
  overheadAfter,
  pass,
  press,
  solve,
  type Stage,
  type State,
  take,
  underfoot,
  windowsIn,
} from "./rules.ts";
import { STAGES } from "./stages.ts";

const name = (s: State) =>
  [s.room, s.overhead, s.keys, s.flipped, s.spent, s.beat].join();

/** Every position a stage can be brought to. */
function reachable(stage: Stage): State[] {
  const found = new Map<string, State>();
  const queue = [begin(stage)];
  for (let s; (s = queue.pop()) !== undefined;) {
    if (found.has(name(s))) continue;
    found.set(name(s), s);
    const next = [
      ...stage.keys.map((_, i) => take(stage, s!, i)),
      ...stage.plates.map((_, i) => press(stage, s!, i)),
      ...ROOMS.filter((to) => adjacent(to, s!.room)).map((to) => {
        const passage = pass(stage, s!, to);
        return passage.kind === "through" ? passage.state : null;
      }),
    ];
    queue.push(...next.filter((state) => state !== null));
  }
  return [...found.values()];
}

/** The fewest windows the slow, certain way: ring by ring, with no guessing. */
function widening(stage: Stage): number | null {
  const seen = new Set<string>();
  let ring = [begin(stage)];
  for (let far = 0; ring.length > 0; far += 1) {
    const next: State[] = [];
    for (let i = 0; i < ring.length; i += 1) {
      const s = ring[i];
      if (seen.has(name(s))) continue;
      seen.add(name(s));
      if (finished(stage, s)) return far;
      stage.keys.forEach((_, k) => {
        const taken = take(stage, s, k);
        if (taken !== null) ring.push(taken);
      });
      stage.plates.forEach((_, k) => {
        const pressed = press(stage, s, k);
        if (pressed !== null) ring.push(pressed);
      });
      for (const to of ROOMS) {
        if (!adjacent(to, s.room)) continue;
        const passage = pass(stage, s, to);
        if (passage.kind === "through") next.push(passage.state);
      }
    }
    ring = next;
  }
  return null;
}

const fewest = (stage: Stage, from = begin(stage)) => {
  const deeds = solve(stage, from);
  return deeds === null ? null : windowsIn(deeds);
};

Deno.test("what is overhead after a window is what the geometry says", () => {
  for (const room of ROOMS) {
    for (const overhead of ROOMS.filter((r) => adjacent(r, room))) {
      const frame = standing(room, overhead);
      for (const side of SIDES) {
        const next = cross(frame, side);
        equal(overheadAfter(room, overhead, next.room), up(next));
      }
    }
  }
});

Deno.test("the stages take 3, 6, 9, 11 and 11 windows, and doing what is said gets there", () => {
  const pars = STAGES.map((stage) => {
    const deeds = solve(stage, begin(stage));
    ok(deeds !== null, stage.name);
    let state = begin(stage);
    for (const deed of deeds) {
      if (deed.do === "take") state = take(stage, state, deed.key)!;
      else if (deed.do === "press") state = press(stage, state, deed.plate)!;
      else {
        const passage = pass(stage, state, deed.to);
        ok(passage.kind === "through", stage.name);
        state = passage.state;
      }
    }
    ok(finished(stage, state), stage.name);
    return windowsIn(deeds);
  });
  equal(pars.join(), "3,6,9,11,11");
});

Deno.test("the quick search agrees with the slow one", () => {
  for (const stage of STAGES) {
    // With windows shutting behind, the slow one has too many positions to go through.
    if (!stage.brittle) equal(fewest(stage), widening(stage), stage.name);
  }
});

Deno.test("nobody is ever stuck, but where windows shut for good", () => {
  for (const stage of STAGES) {
    if (stage.brittle) continue;
    for (const state of reachable(stage)) {
      notEqual(fewest(stage, state), null, `${stage.name}: ${name(state)}`);
    }
  }
});

Deno.test("no stage can be done by its new thing being ignored", () => {
  const [one, two, three, four, five] = STAGES;
  // The gate is in the first room, on a face that is not the floor.
  for (const stage of [one, two]) {
    equal(stage.gate.room, stage.start.room);
    ok(!underfoot(begin(stage), stage.gate));
  }
  ok(fewest({ ...two, keys: [] })! < fewest(two)!);
  equal(fewest({ ...three, plates: [] }), null);
  ok(fewest({ ...four, brittle: false })! < fewest(four)!);
  ok(fewest({ ...five, watch: [] })! < fewest(five)!);
  equal(fewest({ ...five, plates: [] }), null);
});

Deno.test("side windows alone never finish a stage", () => {
  for (const stage of STAGES) {
    const { overhead } = stage.start;
    notEqual(overhead, opposite(stage.gate.beyond), stage.name);
  }
});

Deno.test("coming back to stand on a wall takes three windows, and on the ceiling four", () => {
  const [stage] = STAGES;
  const { room, overhead } = stage.start;
  for (const beyond of ROOMS.filter((r) => adjacent(r, room))) {
    const far = beyond === overhead ? 4 : beyond === opposite(overhead) ? 0 : 3;
    equal(fewest({ ...stage, gate: { room, beyond } }), far);
  }
});

Deno.test("the watchman goes straight on through four rooms", () => {
  const { watch } = STAGES[4];
  equal(watch.length, 4);
  watch.forEach((room, i) => {
    ok(adjacent(room, watch[(i + 1) % 4]));
    equal(watch[(i + 2) % 4], opposite(room));
  });
});

Deno.test("the watchman catches whoever arrives with it or meets it in a window", () => {
  const stage: Stage = { ...STAGES[0], watch: [4, -3, -4, 3] };
  const at = (room: Room, beat: number): State => ({
    ...begin(stage),
    room,
    overhead: 2,
    beat,
  });
  // It is on its way from 4 to -3.
  equal(pass(stage, at(1, 0), -3).kind, "caught");
  equal(pass(stage, at(-3, 0), 4).kind, "caught");
  // Into the room it has just left, by another window, is safe.
  equal(pass(stage, at(1, 0), 4).kind, "through");
});
