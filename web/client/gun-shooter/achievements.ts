/**
 * 群シューター's achievements: its grades, from 入門 to 名人.
 *
 * One each, whichever course it was reached on. What a grade asks for is already set course by course
 * so that it means the same on all three, so 初段 is one thing to have done and not three.
 *
 * The page puts this list in the GameCenter manifest and `unlocks.ts` reads the same one in a
 * browser. The names and the scores are `game.ts`'s own: only a key and a number of points are added
 * here. A key is what the hub remembers a player by, so a grade may be renamed but its key may not.
 */

import type { Achievement } from "../gamecenter.ts";
import { GRADES, RANKS } from "./game.ts";
import { COURSE_IDS, type CourseId, COURSES } from "./groups.ts";

/** The game's slug on the hub — the same as the site's. */
export const GAMECENTER_ID = "gun-shooter";

/**
 * No key here may be one of テトラ道's. The SDK keeps one launch token for the whole site, so a
 * player who came in for one game and went on to the other sends the second's keys with the first's
 * token. A key the hub does not know waits for the claim link; one it does would be recorded in the
 * wrong game.
 */
const WORTH: Readonly<
  Record<typeof RANKS[number], { key: string; points: number }>
> = {
  入門: { key: "nyumon", points: 10 },
  五級: { key: "kyu_5", points: 10 },
  三級: { key: "kyu_3", points: 20 },
  一級: { key: "kyu_1", points: 30 },
  初段: { key: "dan_1", points: 50 },
  二段: { key: "dan_2", points: 70 },
  三段: { key: "dan_3", points: 100 },
  五段: { key: "dan_5", points: 150 },
  名人: { key: "meijin", points: 200 },
};

/** Every achievement, the lowest grade first. */
export const ACHIEVEMENTS: readonly Achievement[] = RANKS.map((rank, i) => ({
  ...WORTH[rank],
  title: rank,
  description: i === 0
    ? "どれかのコースで、60 秒を最後まで遊ぶ"
    : `どれかのコースで${rank}になる（${
      COURSE_IDS.map((id) =>
        `${COURSES[id].shape} ${GRADES[id][i].toLocaleString("en")} 点`
      ).join("、")
    }）`,
  hidden: false,
}));

/** What a finished round earns: its grade, and every one below it. */
export function earnedBy(id: CourseId, score: number): string[] {
  return ACHIEVEMENTS
    .filter((_, i) => score >= GRADES[id][i])
    .map(({ key }) => key);
}
