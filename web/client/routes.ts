/**
 * Every URL this site answers, in one place.
 *
 * `router.ts` maps these to the controllers that render them, and everything that links reads
 * `routes.tetraDo.href()` rather than rebuilding `${base}/tetra-do` at each call site — so a path
 * is written once and a rename is one edit.
 *
 * The map is built with the deploy prefix as its base, which is what makes the hrefs correct under
 * a repo sub-path or a PR preview URL without anyone remembering to prepend anything —
 * `route('', …)` gives `/tetra-do` and `route('/repo/preview', …)` gives `/repo/preview/tetra-do`.
 * It is also why `home` needs no special case: the base alone is the home path, trailing slash and
 * all.
 *
 * A game gets two routes: the game itself, and the page that explains it. The first is named one
 * game at a time, because a game is a screen someone wrote rather than a row in a table — while
 * the second is `:game`, because every game's rules are the same page with a different Markdown
 * file behind it. `games.ts` is the list both of them are kept honest against.
 */

import { get, route } from "@remix-run/fetch-router/routes";

import { base } from "./base.ts";

export const routes = route(base, {
  home: get("/"),
  /** テトラ道, full screen. One line per game, as each one arrives. */
  tetraDo: get("/tetra-do"),
  /**
   * The template og.kbn.one fills in for a shared round — see `server/tetra-do/share.ts`.
   *
   * A route rather than a file under `client/static/`, because what it says is built from the
   * game's own colours, score names and address. It sits beside the game it is about, and the
   * share URL names it from here, so a rename is one edit like every other path.
   */
  tetraDoOg: get("/tetra-do/og.json"),
  /**
   * The replay on its own, for the inline player X shows in a post — see `tetra-do/player.tsx`.
   *
   * Not linked from anywhere on the site: the template og.kbn.one fills in names it as the
   * card's `twitter:player`, and it is the page X puts in an iframe.
   */
  tetraDoPlayer: get("/tetra-do/player"),
  /** 群シューター, full screen. */
  gunShooter: get("/gun-shooter"),
  /** The template og.kbn.one fills in for a posted score — see `server/gun-shooter/share.ts`. */
  gunShooterOg: get("/gun-shooter/og.json"),
  /** A posted round played back, for X's player and for whoever follows the post's link. */
  gunShooterPlayer: get("/gun-shooter/player"),
  /** M₁₂, M₂₄ and Dotto, the three puzzles from Scientific American (2008), on one page. */
  sciAmerican2008: get("/sci-american-2008"),
  /** テセラク道, full screen. */
  tesseracDo: get("/tesserac-do"),
  /** Any game's rules, from `rules.md` in its directory under `server/`. */
  rules: get("/:game/rules"),
});
