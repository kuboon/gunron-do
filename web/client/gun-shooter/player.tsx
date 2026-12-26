/**
 * 群シューター — a posted round on its own, for the player X shows inside a post.
 *
 * A Player Card puts this page in a frame under the post: 480 square to begin with, and from about
 * 245 to 500 wide on a phone. A person who follows the post's link comes to it too, with the whole
 * screen. `islands/gun-replay.tsx` is all there is on it.
 *
 * It is not a page to be found, so it asks to be left out of search and names the game's own as the
 * one it stands for.
 */

import { css, type RemixNode } from "@remix-run/ui";

import { findGame } from "../games.ts";
import { GunReplay } from "./islands/gun-replay.tsx";
import { GROUNDS } from "./palette.ts";

const game = findGame("gun-shooter")!;

export const title = `${game.title} — リプレイ`;
export const description = game.description;

/** The island, so the runtime boots. */
export const hydrate = true;

/** The frame is the screen. */
export const chrome = "bare" as const;
export const background: string = GROUNDS[0].ground;
export const viewport =
  "width=device-width, initial-scale=1, viewport-fit=cover";

export const noindex = true;

/** A swipe or a wheel over it has to go on to the timeline it sits in. */
export const framed = true;

export default function GunShooterPlayerPage(): RemixNode {
  return (
    <div mix={screenStyle}>
      <GunReplay />
    </div>
  );
}

const screenStyle = css({
  width: "100vw",
  height: "100svh",
  overflow: "hidden",
  background: GROUNDS[0].ground,
});
