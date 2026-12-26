/**
 * What the game's two screens are both printed with: the paper sheet, its buttons and its figures.
 *
 * The game has the whole of it, and the replay — `gun-replay.tsx`, the screen inside a post — has
 * the same sheet at the size of its frame. Every length is in `rem`, which is what lets it.
 */

import { css, on } from "@remix-run/ui";

import type { Op } from "./groups.ts";
import { numberPath, numberWidth, WEIGHT } from "./lettering.ts";
import { INK, PAPER, YELLOW } from "./palette.ts";
import { sound } from "./sound.ts";

/** What each key is called, for whoever hears the screen rather than sees it. */
export const OP_NAMES: Readonly<Record<Op, string>> = {
  left: "左へ回す",
  right: "右へ回す",
  up: "上へ回す",
  down: "下へ回す",
  ccw: "左にひねる",
  cw: "右にひねる",
};

/** How long the field has to itself after time is called, before the result covers it. */
export const RESULT_AFTER = 1300;

/** The switch for the sound, in words. */
export function soundButton(changed: () => void) {
  return (
    <button
      type="button"
      mix={[
        buttonStyle,
        on("click", () => {
          sound.toggle();
          changed();
        }),
      ]}
    >
      {sound.muted ? "音を出す" : "音を消す"}
    </button>
  );
}

/** The same switch as a sign, for where there is no room for words. */
export function speaker(changed: () => void) {
  return (
    <button
      type="button"
      aria-label={sound.muted ? "音を出す" : "音を消す"}
      mix={[
        signButtonStyle,
        on("click", () => {
          sound.toggle();
          sound.unlock();
          changed();
        }),
      ]}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M2 7H6L11 3V17L6 13H2Z" fill={INK} />
        <path
          d={sound.muted
            ? "M13.5 7.5L18.5 12.5M18.5 7.5L13.5 12.5"
            : "M13.5 7Q15.5 10 13.5 13M16 4.5Q20 10 16 15.5"}
          fill="none"
          stroke={INK}
          stroke-width="2"
        />
      </svg>
    </button>
  );
}

/** A number in the field's own numerals. */
export function figure(text: string, color: string) {
  const width = numberWidth(text, 1);
  return (
    <svg
      viewBox={`-0.1 -0.05 ${(width + 0.2).toFixed(2)} 1.2`}
      aria-hidden="true"
    >
      <path
        d={numberPath(text)}
        fill="none"
        stroke={color}
        stroke-width={WEIGHT}
      />
    </svg>
  );
}

// --- styles -----------------------------------------------------------------

export const font =
  '"Hiragino Sans", "Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", system-ui, sans-serif';

export const FINE = "@media (hover: hover) and (pointer: fine)";

export const rootStyle = css({
  position: "relative",
  width: "100%",
  height: "100%",
  overflow: "hidden",
  background: PAPER,
  color: INK,
  fontFamily: font,
  fontWeight: 800,
  userSelect: "none",
  WebkitUserSelect: "none",
  WebkitTapHighlightColor: "transparent",
});

/** Everything that can be pressed: paper, an ink line, and a hard shadow it is pushed down onto. */
export const press = {
  font: "inherit",
  color: INK,
  background: PAPER,
  border: `3px solid ${INK}`,
  borderRadius: "0.7rem",
  boxShadow: `4px 4px 0 ${INK}`,
  cursor: "pointer",
  "&:focus-visible": { outline: `4px solid ${YELLOW}`, outlineOffset: "2px" },
} as const;

export const coverStyle = css({
  position: "absolute",
  inset: 0,
  display: "grid",
  // `safe`: a sheet taller than the screen keeps its top on it, and scrolls.
  placeItems: "safe center",
  padding: "1rem",
  overflow: "auto",
  background: "rgba(28, 25, 48, 0.45)",
});
export const sheetStyle = css({
  width: "min(100%, 25rem)",
  padding: "1.4rem 1.3rem 1.5rem",
  textAlign: "center",
  background: PAPER,
  border: `4px solid ${INK}`,
  borderRadius: "1rem",
  boxShadow: `8px 8px 0 ${INK}`,
  animation: "gs-sheet .28s cubic-bezier(.2, 1.5, .4, 1)",
  "@keyframes gs-sheet": {
    from: { transform: "translateY(2rem) rotate(-2deg) scale(.9)", opacity: 0 },
    to: { transform: "none", opacity: 1 },
  },
  "@media (prefers-reduced-motion: reduce)": { animation: "none" },
});
export const sheetTitleStyle = css({ margin: "0 0 1rem", fontSize: "1.5rem" });
export const smallStyle = css({
  margin: 0,
  fontSize: "0.8rem",
  lineHeight: 1.6,
});
export const rankStyle = css({
  margin: "0.1rem 0 0.6rem",
  fontSize: "clamp(3rem, 15vw, 4.2rem)",
  lineHeight: 1.1,
  fontWeight: 900,
});
export const totalStyle = css({
  margin: "0 0 0.5rem",
  "& svg": { height: "2.7rem", maxWidth: "100%", display: "inline-block" },
});
export const hiddenStyle = css({
  position: "absolute",
  width: "1px",
  height: "1px",
  overflow: "hidden",
  clipPath: "inset(50%)",
});
export const choicesStyle = css({ display: "grid", gap: "0.7rem" });
export const buttonStyle = css({
  ...press,
  padding: "0.65rem 1rem",
  fontSize: "0.95rem",
  "&:active": {
    transform: "translate(3px, 3px)",
    boxShadow: `1px 1px 0 ${INK}`,
  },
});
/** Two lesser choices side by side, so the sheet is no taller for having both. */
export const pairStyle = css({
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: "0.7rem",
  "& > *": { paddingInline: "0.3rem" },
});
export const mainStyle = css({
  background: YELLOW,
  fontSize: "1.25rem",
  padding: "0.8rem 1rem",
});

export const signButtonStyle = css({
  ...press,
  display: "grid",
  placeItems: "center",
  width: "2.5rem",
  height: "2.5rem",
  padding: 0,
  boxShadow: `2px 2px 0 ${INK}`,
  "& svg": { width: "1.4rem", height: "1.4rem", display: "block" },
});
