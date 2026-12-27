/**
 * 群シューター — the game, with the whole screen.
 *
 * One island, because the game is one picture: the field, and the keys under it. Nothing is decided
 * here; the modules beside this file hold the rules and the island reads them.
 *
 * The shell is dropped (`chrome: "bare"`) and the page is exactly the viewport. `viewport-fit=cover`
 * lets the field run under the notch while the keys keep to the safe area.
 */

import { css, type RemixNode } from "@remix-run/ui";

import { GAMECENTER_AUTHOR, type GameCenterManifest } from "../gamecenter.ts";
import { findGame } from "../games.ts";
import { routes } from "../routes.ts";
import { ACHIEVEMENTS, GAMECENTER_ID } from "./achievements.ts";
import { GunArena } from "./islands/gun-arena.tsx";
import { GROUNDS, INK } from "./palette.ts";

const game = findGame("gun-shooter")!;

export const title = `${game.title} — gunron-do`;
export const ogTitle: string = game.title;
export const description = game.description;

/** The picture on its card. */
export const art = "gun-shooter";

/** The island, so the runtime boots. */
export const hydrate = true;

/** The screen is the game. */
export const chrome = "bare" as const;
export const background: string = GROUNDS[0].ground;

/**
 * The game as GameCenter reads it. The icon is named relative to this page, which is how the hub
 * resolves it, so a preview deploy shows its own copy.
 */
export const gamecenter: GameCenterManifest = {
  $schema: "https://ga-cen.kbn.one/schema/gamecenter.json",
  id: GAMECENTER_ID,
  author: GAMECENTER_AUTHOR,
  title: game.title,
  description: game.tagline,
  icon: "static/gun-shooter.svg",
  achievements: ACHIEVEMENTS,
};

/** What makes `env(safe-area-inset-*)` report anything other than zero. */
export const viewport =
  "width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content";

export default function GunShooterPage(): RemixNode {
  return (
    <div mix={screenStyle}>
      <GunArena />
      <nav mix={navStyle}>
        <a mix={linkStyle} href={game.rulesHref}>ルール</a>
        <a mix={linkStyle} href={routes.home.href()}>gunron-do</a>
      </nav>
    </div>
  );
}

// --- styles -----------------------------------------------------------------

/** Exactly the viewport. `100svh` so the browser's own chrome never sits over the keys. */
const screenStyle = css({
  position: "relative",
  width: "100vw",
  height: "100svh",
  overflow: "hidden",
  background: GROUNDS[0].ground,
  // The links are the title's. Once the island has put the keys up, a link beside them is a round
  // lost to a stray thumb. `visibility`, because each mixin is a cascade layer of its own: the
  // links' `display` would win over one set from here, however specific.
  "&:has([data-op]) > nav": { visibility: "hidden" },
});

/** Along the bottom of the title, under the courses. */
const navStyle = css({
  position: "absolute",
  left: 0,
  right: 0,
  bottom: "max(0.8rem, env(safe-area-inset-bottom))",
  display: "flex",
  justifyContent: "center",
  gap: "1.5rem",
  fontSize: "0.85rem",
  fontWeight: 700,
  fontFamily: "system-ui, sans-serif",
});

const linkStyle = css({
  color: INK,
  textDecoration: "underline",
  textUnderlineOffset: "0.2em",
});
