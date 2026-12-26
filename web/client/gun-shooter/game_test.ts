/// <reference lib="deno.ns" />

import { deepStrictEqual, equal, ok } from "node:assert/strict";

import {
  BASE,
  BREACH_COST,
  Game,
  type GameEvent,
  type Kill,
  rankOf,
  ROUND,
  seeded,
  SPEED_MAX,
  speedAt,
  tierOf,
} from "./game.ts";
import { COURSE_IDS, type CourseId, type Op, OPS, towards } from "./groups.ts";

/** Shoots the nearest enemy by a shortest word, and returns what that was worth. */
function shoot(game: Game, wait = 0): Kill {
  const enemy = game.nearest()!;
  for (;;) {
    game.press(towards(game.course, game.pose, enemy.pose)!);
    game.update(wait);
    const kill = game.drain().find((e) => e.type === "kill");
    if (kill?.type === "kill") return kill.kills[0];
  }
}

/** Plays a whole round: so long to look, so long for each operator, and how often a wrong one. */
function play(
  id: CourseId,
  think: number,
  each: number,
  slip: number,
  seed: number,
): Game {
  const random = seeded(seed);
  const game = new Game({ random: seeded(seed + 1) });
  game.start(id);
  let next = 0;
  for (let t = 0; game.phase !== "over"; t += 1 / 30) {
    game.update(1 / 30);
    const enemy = game.nearest();
    if (t < next || enemy === null) continue;
    const kills = game.tally.kills;
    game.press(
      random() < slip
        ? OPS[Math.floor(random() * OPS.length)]
        : towards(game.course, game.pose, enemy.pose)!,
    );
    next = t + (game.tally.kills > kills ? think : each);
  }
  return game;
}

const mean = (f: (seed: number) => number) =>
  Array.from({ length: 12 }, (_, i) => f(i * 31 + 5))
    .reduce((a, b) => a + b, 0) / 12;

Deno.test("the clock waits for the first operator", () => {
  const game = new Game({ random: seeded(1) });
  game.start("D4");
  game.update(5);
  equal(game.left, ROUND);
  equal(game.enemies.length, 1);
  game.press("up");
  game.update(1);
  equal(game.left, ROUND - 1);
});

Deno.test("an enemy goes the moment the poses match, and not before", () => {
  const game = new Game({ random: seeded(2) });
  game.start("S4");
  while (game.tally.kills < 20) {
    const enemy = game.nearest()!;
    game.press(towards(game.course, game.pose, enemy.pose)!);
    equal(game.enemies.includes(enemy), game.pose !== enemy.pose);
    ok(game.enemies.every((e) => e.pose !== game.pose));
    game.update(0.3);
  }
});

Deno.test("an empty lane is filled, and never with the pose the player is in", () => {
  const game = new Game({ random: seeded(3) });
  game.start("D4");
  for (let i = 0; i < 60; i++) {
    shoot(game);
    game.update(0.3);
    equal(game.enemies.length, game.crowd);
    deepStrictEqual(
      game.enemies.map((e) => e.lane).sort(),
      Array.from({ length: game.crowd }, (_, lane) => lane),
    );
    ok(game.enemies.every((e) => e.pose !== game.pose));
  }
});

Deno.test("points are the base for the word, times speed, times the chain", () => {
  const game = new Game({ random: seeded(4) });
  game.start("S4");
  for (let i = 0; i < 40; i++) {
    const kill = shoot(game, 0.05);
    equal(kill.clean, true);
    equal(
      kill.points,
      Math.round(
        BASE[kill.par] * kill.speed * kill.chainTimes * kill.together / 10,
      ) * 10,
    );
    equal(kill.chainTimes, tierOf(i + 1) + 1);
    game.update(0.25);
  }
});

Deno.test("speed is worth ×5 at once, falls the whole way, and stops at ×1", () => {
  equal(speedAt(0), SPEED_MAX);
  equal(speedAt(0.4), SPEED_MAX);
  equal(speedAt(4), 1);
  equal(speedAt(100), 1);
  for (let t = 0.4; t < 3.9; t += 0.1) ok(speedAt(t) > speedAt(t + 0.1));
});

Deno.test("the same word is worth more the sooner it is done", () => {
  const worth = (wait: number) => {
    const game = new Game({ random: seeded(5) });
    game.start("A4");
    game.press("cw");
    game.press("ccw");
    game.update(wait);
    return shoot(game).points;
  };
  // Those two presses cancelled out, so these are detours; a clean pair is taken from a kill on.
  equal(worth(0.1), worth(3));
  const after = (wait: number) => {
    const game = new Game({ random: seeded(5) });
    game.start("A4");
    shoot(game);
    game.update(wait);
    return shoot(game).points;
  };
  ok(after(0.3) > after(1.5));
  ok(after(1.5) > after(3));
});

Deno.test("a detour ends the chain and earns nothing for speed", () => {
  const game = new Game({ random: seeded(6) });
  game.start("D4");
  for (let i = 0; i < 6; i++) {
    shoot(game);
    game.update(0.3);
  }
  equal(game.tier, 1);
  // There and back again changes nothing but the count — if nothing was in the way.
  const back: Record<Op, Op> = {
    left: "right",
    right: "left",
    up: "down",
    down: "up",
    ccw: "cw",
    cw: "ccw",
  };
  const op = OPS.find((o) =>
    game.enemies.every((e) => e.pose !== game.course.next[o][game.pose])
  )!;
  game.press(op);
  game.press(back[op]);
  const kill = shoot(game);
  equal(kill.clean, false);
  equal(kill.speed, 1);
  equal(game.chain, 0);
});

Deno.test("an enemy that appears mid-word is judged from where it appeared", () => {
  const game = new Game({ random: seeded(7) });
  game.start("S4");
  for (let i = 0; i < 200; i++) {
    for (const e of game.enemies) {
      ok(game.tally.ops - e.since >= game.course.distance[e.from][game.pose]);
    }
    game.press(OPS[(i * 5 + (i >> 2)) % 6]);
    game.update(0.05);
  }
});

/** Shoots `kills` enemies, each so long after the last. */
function pace(game: Game, kills: number, wait: number): void {
  for (let i = 0; i < kills; i++) {
    game.update(wait);
    shoot(game);
  }
}

Deno.test("enemies come one at a time, until the player is quick enough for more", () => {
  for (const id of COURSE_IDS) {
    // Someone who takes their time never has a second one to look at.
    const slow = new Game({ random: seeded(11) });
    slow.start(id);
    pace(slow, 15, 2.6);
    equal(slow.crowd, 1);
    // Three running at ×3 or better bring a second; only ×4 or better, a third.
    const quick = new Game({ random: seeded(11) });
    quick.start(id);
    pace(quick, 2, 1.8);
    equal(quick.crowd, 1);
    pace(quick, 1, 1.8);
    equal(quick.crowd, 2);
    pace(quick, 6, 1.8);
    equal(quick.crowd, 2);
    pace(quick, 3, 0.8);
    equal(quick.crowd, 3);
    pace(quick, 10, 0.8);
    equal(quick.crowd, 3);
  }
});

Deno.test("an enemy that arrives takes its place with it, down to one", () => {
  const game = new Game({ random: seeded(12) });
  game.start("D4");
  pace(game, 8, 0.5);
  equal(game.crowd, 3);
  const sizes: number[] = [];
  while (game.phase !== "over") {
    game.update(0.1);
    for (const e of game.drain()) if (e.type === "crowd") sizes.push(e.size);
    ok(game.enemies.every((e) => e.lane < game.crowd));
    equal(new Set(game.enemies.map((e) => e.lane)).size, game.enemies.length);
  }
  deepStrictEqual(sizes, [2, 1]);
});

Deno.test("an enemy that arrives costs time and the chain", () => {
  const game = new Game({ random: seeded(8) });
  game.start("D4");
  shoot(game);
  equal(game.chain, 1);
  const events: GameEvent[] = [];
  let before = game.left;
  while (!events.some((e) => e.type === "breach")) {
    before = game.left;
    game.update(0.1);
    events.push(...game.drain());
  }
  ok(before - game.left >= BREACH_COST);
  equal(game.chain, 0);
});

Deno.test("the best score is kept for each course on its own", () => {
  const kept = new Map<string, string>();
  const store = {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
  };
  const game = new Game({ random: seeded(9), store });
  game.start("D4");
  shoot(game);
  while (game.phase !== "over") game.update(0.1);
  equal(game.bestOf("D4"), game.score);
  equal(game.bestOf("S4"), 0);
  const { score } = game;
  game.start("D4");
  equal(game.best, score);
  game.press("up");
  while (game.phase !== "over") game.update(0.1);
  equal(game.bestOf("D4"), Math.max(score, game.score));
});

Deno.test("someone new is shown a key that helps, and it always does", () => {
  const game = new Game({ random: seeded(10) });
  game.start("S4");
  for (let i = 0; game.tally.kills < 4; i++) {
    ok(i < 20);
    const hint = game.hint!;
    const { distance, next } = game.course;
    equal(
      distance[next[hint.op][game.pose]][hint.enemy.pose],
      distance[game.pose][hint.enemy.pose] - 1,
    );
    game.press(hint.op);
    game.update(0.3);
  }
  equal(game.hint, null);
  game.update(5.1);
  ok(game.hint !== null);
});

Deno.test("faster hands score higher on every course", () => {
  for (const id of COURSE_IDS) {
    const scores = [[2, 1], [1, 0.5], [0.5, 0.3]].map(([think, each]) =>
      mean((seed) => play(id, think, each, 0.05, seed).score)
    );
    ok(scores[1] > scores[0] * 2, `${id}: ${scores}`);
    ok(scores[2] > scores[1] * 1.8, `${id}: ${scores}`);
  }
});

Deno.test("hammering keys at random loses to half its speed with a plan", () => {
  for (const id of COURSE_IDS) {
    const hammered = mean((seed) => play(id, 0.15, 0.15, 1, seed).score);
    const composed = mean((seed) => play(id, 0.7, 0.35, 0.05, seed).score);
    ok(composed > hammered * 1.7, `${id}: ${hammered} against ${composed}`);
  }
});

Deno.test("grades rise with the score and say what the next one needs", () => {
  deepStrictEqual(rankOf("D4", 0), {
    name: "入門",
    next: { name: "五級", short: 5000 },
  });
  equal(rankOf("D4", 80_000).name, "初段");
  equal(rankOf("S4", 10_000_000).next, null);
});
