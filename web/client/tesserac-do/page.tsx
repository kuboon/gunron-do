/**
 * テセラク道 — walking about inside a hypercube, with the whole screen.
 *
 * One island: the room is the page, and everything else lies over it. The shell is dropped
 * (`chrome: "bare"`), and `viewport-fit=cover` lets the room run under the notch while what is
 * pressed keeps to the safe area.
 */

import { css, type RemixNode } from "@remix-run/ui";

import { findGame } from "../games.ts";
import { routes } from "../routes.ts";
import { TesseracWalk } from "./islands/tesserac-walk.tsx";

const game = findGame("tesserac-do")!;

export const title = `${game.title} — gunron-do`;
export const ogTitle: string = game.title;
export const description = game.description;

/** The picture on its card. */
export const art = "tesserac-do";

/** The island, so the runtime boots. */
export const hydrate = true;

/** The screen is the game. */
export const chrome = "bare" as const;
export const background = "#c6ccd6";
export const viewport =
  "width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content";

export default function TesseracDoPage(): RemixNode {
  return (
    <div mix={screenStyle}>
      <TesseracWalk />
      <nav mix={navStyle}>
        <a mix={linkStyle} href={game.rulesHref}>ルール</a>
        <a mix={linkStyle} href={routes.home.href()}>gunron-do</a>
      </nav>
    </div>
  );
}

// --- styles -----------------------------------------------------------------

/** Exactly the viewport. `100svh` so the browser's own chrome never sits over the pad. */
const screenStyle = css({
  position: "relative",
  width: "100vw",
  height: "100svh",
  overflow: "hidden",
  background,
  // The links are the title's. `visibility`, because each mixin is a cascade layer of its own and
  // the links' own `display` would win over one set from here.
  '&:has([data-phase]:not([data-phase="title"])) > nav': {
    visibility: "hidden",
  },
});

const navStyle = css({
  position: "absolute",
  left: "50%",
  bottom: "max(0.7rem, env(safe-area-inset-bottom))",
  transform: "translateX(-50%)",
  display: "flex",
  gap: "1.4rem",
  padding: "0.25rem 0.9rem",
  fontSize: "0.85rem",
  fontWeight: 700,
  fontFamily: "system-ui, sans-serif",
  background: "#fbf8ef",
  borderRadius: "0.6rem",
});

const linkStyle = css({
  color: "#1d2230",
  textDecoration: "underline",
  textUnderlineOffset: "0.2em",
});
