/// <reference lib="deno.ns" />

import { deepStrictEqual, equal, ok } from "node:assert/strict";

import { Game, RULES, seeded } from "./game.ts";
import { COURSE_IDS, type CourseId, OPS, towards } from "./groups.ts";
import { decode, encode, outcome, Playback, record } from "./record.ts";

/** Plays a round on frames of uneven length, as a screen would. */
function play(id: CourseId, seed: number, each: number, slip: number): Game {
  const random = seeded(seed);
  const game = new Game({ random: seeded(seed + 1) });
  game.start(id);
  let next = 0;
  for (let t = 0; game.phase !== "over";) {
    const dt = 0.004 + random() * 0.04;
    t += dt;
    if (t >= next) {
      const enemy = game.nearest();
      game.press(
        enemy === null || random() < slip
          ? OPS[Math.floor(random() * OPS.length)]
          : towards(game.course, game.pose, enemy.pose)!,
      );
      next = t + each * (0.5 + random());
    }
    game.advance(dt);
    game.drain();
  }
  return game;
}

const what = (game: Game) => ({
  score: game.score,
  tally: { ...game.tally, finest: game.tally.finest?.points },
  pose: game.pose,
  chain: game.chain,
  crowd: game.crowd,
});

Deno.test("a round played again from its link comes out the same", () => {
  for (const id of COURSE_IDS) {
    for (
      const [each, slip] of [[0.15, 0], [0.4, 0.1], [1.2, 0.2], [6, 0.1]]
    ) {
      for (let seed = 0; seed < 4; seed++) {
        const game = play(id, seed * 7 + 1, each, slip);
        const recording = decode(record(game))!;
        deepStrictEqual(recording.presses, game.log);
        deepStrictEqual(what(outcome(recording)), what(game));
      }
    }
  }
});

Deno.test("it does not matter how a playback's frames fall", () => {
  const game = play("S4", 3, 0.5, 0.1);
  const recording = decode(record(game))!;
  for (const dt of [1 / 144, 1 / 60, 1 / 24, 0.31]) {
    const playback = new Playback(recording);
    while (playback.game.phase !== "over") playback.advance(dt);
    deepStrictEqual(what(playback.game), what(game));
    playback.rewind();
    equal(playback.game.score, 0);
    equal(playback.game.phase, "ready");
  }
});

Deno.test("a link is short, and made of what a URL carries as it is", () => {
  const quick = record(play("D4", 5, 0.15, 0));
  ok(quick.length < 1200, `${quick.length}`);
  const usual = record(play("S4", 5, 0.6, 0.1));
  ok(usual.length < 260, `${usual.length}`);
  equal(encodeURIComponent(quick), quick);
});

Deno.test("what is not a recording is refused", () => {
  const good = record(play("A4", 9, 0.8, 0.1));
  ok(decode(good) !== null);
  equal(decode(""), null);
  equal(decode("B"), null);
  equal(decode(good.slice(0, 8)), null);
  equal(decode(`${good}!`), null);
  equal(decode("A".repeat(5000)), null);
  // Cut in the middle of a press.
  equal(decode(`${good}_`), null);
  // A round nobody started would never end.
  equal(
    decode(
      encode({ course: "D4", seed: 1, presses: [{ tick: 9, op: "up" }] }),
    ),
    null,
  );
  // Played by other rules.
  const other = "ABCDEFGH"[RULES + 1] + good.slice(1);
  equal(decode(other), null);
  // An unknown course.
  equal(decode(good[0] + "_" + good.slice(2)), null);
});

Deno.test("every seed and every gap survives being written", () => {
  for (const seed of [0, 1, 63, 64, 2 ** 31, 2 ** 32 - 1]) {
    const presses = [0, 0, 5, 6, 170, 171, 1024, 3500].map((tick, i) => ({
      tick,
      op: OPS[i % OPS.length],
    }));
    const recording = { course: "S4", seed, presses } as const;
    deepStrictEqual(decode(encode(recording)), recording);
  }
});
