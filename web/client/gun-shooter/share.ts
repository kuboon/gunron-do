/**
 * The link that posts a round's score to X.
 *
 * The post says the score in words, and the link in it shows the score as a picture. This site is
 * static and has one card per page, so the link goes through [og.kbn.one](https://og.kbn.one/), as
 * テトラ道's does: it is handed this game's template — `server/gun-shooter/share.ts`, published
 * beside the page as `og.json` — and the values to fill it with. A crawler gets a card with the
 * score on it, X gets the round to play inside the post, and a person is sent on to the replay.
 */

/** What a post says about a round. */
export interface Round {
  /** The course's solid, as the title names it. */
  course: string;
  rank: string;
  score: number;
  kills: number;
  /** The longest chain. */
  chain: number;
  /** The round itself, as `record.ts` writes it. */
  rec: string;
}

/** The part of `location` that says where the game is. */
export type Place = Pick<Location, "host" | "pathname">;

/** The service that fills the template in. */
const SERVICE = "https://og.kbn.one/share";

/** X's own composer, opened with the words and the link already in it. */
const COMPOSER = "https://x.com/intent/post";

/**
 * The link that carries a round's card.
 *
 * The template is named from the page's own address, so a preview deploy posts its own template; an
 * island cannot be handed `routes.ts`, which is built on the server's router.
 *
 * @param round What the round came to
 * @param page Where the game is running
 */
export function cardUrl(round: Round, page: Place): string {
  const path = page.pathname.replace(/\/+$/, "").replace(/\.html$/, "");
  const url = new URL(SERVICE);
  url.searchParams.set("tmpl", `${page.host}${path}/og.json`);
  url.searchParams.set("course", round.course);
  url.searchParams.set("rank", round.rank);
  url.searchParams.set("score", round.score.toLocaleString("en"));
  url.searchParams.set("kills", String(round.kills));
  url.searchParams.set("chain", String(round.chain));
  url.searchParams.set("rec", round.rec);
  return url.href;
}

/**
 * Where the result's button goes.
 *
 * @param round What the round came to
 * @param page Where the game is running
 */
export function postUrl(round: Round, page: Place): string {
  const url = new URL(COMPOSER);
  url.searchParams.set(
    "text",
    `群シューターの${round.course}で ${
      round.score.toLocaleString("en")
    } 点、${round.rank}!`,
  );
  url.searchParams.set("url", cardUrl(round, page));
  return url.href;
}
