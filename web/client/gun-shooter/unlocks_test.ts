/// <reference lib="deno.ns" />

import { deepStrictEqual, equal, notEqual, ok } from "node:assert/strict";

import { ACHIEVEMENTS, earnedBy } from "./achievements.ts";
import { ACHIEVEMENTS as TETRA_DO } from "../tetra-do/achievements.ts";
import { Game, GRADES, rankOf, RANKS } from "./game.ts";
import { COURSE_IDS, towards } from "./groups.ts";
import { type Center, Unlocks } from "./unlocks.ts";

const keys = ACHIEVEMENTS.map(({ key }) => key);

/** An SDK with no launch token, which queues everything. */
function queue(): Center & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    unlock(key) {
      asked.push(key);
      return Promise.resolve({ recorded: false, pending: asked.length });
    },
    claimUrl: () => asked.length > 0 ? `claim#${asked}` : null,
    get pending() {
      return asked.map((key) => ({ key, score: null }));
    },
    ready: Promise.resolve(),
  };
}

function shelf(best: Record<string, number> = {}) {
  const kept = new Map(
    Object.entries(best).map(([id, n]) => [`gun-shooter:best:${id}`, `${n}`]),
  );
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  };
}

/** Plays the round that has been started to its end, a kill every so many seconds. */
function finish(game: Game, every: number): void {
  while (game.phase !== "over") {
    const enemy = game.nearest();
    while (enemy !== null && game.pose !== enemy.pose) {
      game.press(towards(game.course, game.pose, enemy.pose)!);
    }
    game.update(every);
  }
}

Deno.test("there is one achievement to a grade, and no key is テトラ道's", () => {
  deepStrictEqual(ACHIEVEMENTS.map(({ title }) => title), [...RANKS]);
  equal(new Set(keys).size, keys.length);
  for (const key of keys) ok(/^[a-z0-9][a-z0-9_-]{0,62}[a-z0-9]$/.test(key));
  deepStrictEqual(
    keys.filter((key) => TETRA_DO.some((other) => other.key === key)),
    [],
  );
});

Deno.test("a score earns the grade the result shows, and those below it", () => {
  for (const id of COURSE_IDS) {
    GRADES[id].forEach((score, i) => {
      equal(rankOf(id, score).name, RANKS[i]);
      deepStrictEqual(earnedBy(id, score), keys.slice(0, i + 1));
      if (i > 0) deepStrictEqual(earnedBy(id, score - 1), keys.slice(0, i));
    });
  }
});

Deno.test("a finished round earns its grade once, and an unfinished one nothing", async () => {
  const game = new Game({ random: () => 0.5 });
  const center = queue();
  const store = shelf();
  const unlocks = new Unlocks(game, store);
  unlocks.start(() => center);

  game.start("D4");
  finish(game, 0.9);
  const first = earnedBy("D4", game.score);
  notEqual(first.length, 0);
  deepStrictEqual(center.asked, first);
  equal(unlocks.pending, first.length);

  game.start("D4");
  finish(game, 0.9);
  deepStrictEqual(center.asked, first);

  game.start("S4");
  for (let i = 0; i < 20; i++) {
    game.press(towards(game.course, game.pose, game.nearest()!.pose)!);
    game.update(0.3);
  }
  game.pause();
  game.leave();
  deepStrictEqual(center.asked, first);

  // The page opened again, by a player who has recorded them all.
  await Promise.resolve();
  const later = queue();
  new Unlocks(game, store).start(() => later);
  game.start("D4");
  finish(game, 0.9);
  deepStrictEqual(later.asked, []);
});

Deno.test("another game's round — a replay's, the title's — earns nothing", () => {
  const center = queue();
  const unlocks = new Unlocks(new Game(), shelf());
  unlocks.start(() => center);
  const other = new Game();
  other.start("D4");
  finish(other, 0.9);
  equal(other.phase, "over");
  deepStrictEqual(center.asked, []);
  equal(unlocks.claimUrl, null);
});

Deno.test("the best scores already kept count from the start", () => {
  const center = queue();
  const store = shelf({ D4: 6000, S4: 35000 });
  new Unlocks(new Game({ store }), store).start(() => center);
  deepStrictEqual(center.asked, earnedBy("S4", 35000));
});
