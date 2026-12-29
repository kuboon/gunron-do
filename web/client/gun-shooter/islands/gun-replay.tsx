/**
 * A posted round, played back: the field, the keys as they were pressed, and a sheet before and
 * after it.
 *
 * The link's recording says everything, so the grade and the score on the sheet are worked out by
 * playing it rather than read from the link. The keys along the bottom are there to be watched and
 * not pressed, between the switch for the sound and the one that stops it.
 *
 * It is made for the frame X gives a post, and is also the page a person who follows the link comes
 * to. In a frame the way into the game opens a tab of its own; by itself it is an ordinary link.
 */

import {
  clientEntry,
  css,
  type Handle,
  on,
  ref,
  type RemixNode,
} from "@remix-run/ui";

import { type Game, rankOf } from "../game.ts";
import { OPS } from "../groups.ts";
import {
  buttonStyle,
  choicesStyle,
  coverStyle,
  figure,
  hiddenStyle,
  mainStyle,
  pairStyle,
  rankStyle,
  RESULT_AFTER,
  rootStyle,
  sheetStyle,
  sheetTitleStyle,
  signButtonStyle,
  smallStyle,
  speaker,
  totalStyle,
} from "../kit.tsx";
import { OP_PATHS } from "../op-icon.ts";
import { BLUE, INK, PAPER, RED } from "../palette.ts";
import { decode, outcome } from "../record.ts";
import { project, type Replay } from "../replay.ts";
import { sound } from "../sound.ts";

export const GunReplay = clientEntry(
  import.meta.url,
  function GunReplay(handle: Handle) {
    /** The recording as it ended, `null` when the link holds none, `undefined` before it is read. */
    let end: Game | null | undefined;
    let replay: Replay | null = null;
    let settled = false;

    handle.signal.addEventListener(
      "abort",
      sound.subscribe(() => handle.update()),
      { once: true },
    );

    function attach(node: Element | null): void {
      if (node === null || end !== undefined) return;
      const rec = new URLSearchParams(location.search).get("rec") ?? "";
      const recording = decode(rec);
      end = recording === null ? null : outcome(recording);
      if (recording !== null) {
        const host = node as HTMLElement;
        replay = project(host, host.parentElement!, recording, () => {
          settled = false;
          if (replay?.state === "over") {
            setTimeout(() => {
              if (replay?.state !== "over" || handle.signal.aborted) return;
              settled = true;
              sound.result(false);
              handle.update();
            }, RESULT_AFTER);
          }
          handle.update();
        }, handle.signal);
      }
      handle.update();
    }

    /** The way into the game. The routes are the server's, so it is found from this page's own. */
    const challenge = (label = "挑戦する") => (
      <a
        key="challenge"
        mix={[buttonStyle, linkStyle]}
        href={location.pathname.replace(/\/player(?:\.html)?\/?$/, "")}
        target={self === top ? undefined : "_blank"}
        rel="noopener"
      >
        {label}
      </a>
    );

    const redraw = () => handle.update();

    return () => {
      const state = replay?.state;
      return (
        <div mix={[rootStyle, frameStyle]}>
          <div
            mix={[
              stageStyle,
              ref(attach),
              on("click", () => replay?.pause()),
            ]}
            data-rmx-preserve-dom
            aria-label="群シューターのリプレイ"
            role="img"
          >
            {/* The box needs one child of the island's own: see `gun-arena.tsx`. */}
            <span hidden />
          </div>

          <div mix={barStyle} data-pad="bottom">
            {speaker(redraw)}
            {OPS.map((op) => (
              <span key={op} data-op={op} mix={keyStyle} aria-hidden="true">
                <svg viewBox="-1.05 -1.05 2.1 2.1">
                  <path
                    d={OP_PATHS[op]}
                    fill={op === "cw" || op === "ccw" ? RED : BLUE}
                    stroke={INK}
                    stroke-width="0.12"
                    stroke-linejoin="round"
                  />
                </svg>
              </span>
            ))}
            <button
              type="button"
              aria-label="一時停止"
              disabled={state !== "playing"}
              mix={[signButtonStyle, on("click", () => replay?.pause())]}
            >
              <svg viewBox="0 0 10 10" aria-hidden="true">
                <path
                  d="M3 1V9M7 1V9"
                  fill="none"
                  stroke={INK}
                  stroke-width="2"
                />
              </svg>
            </button>
          </div>

          {end === null
            ? (
              <div mix={[coverStyle, clearStyle]}>
                <div mix={sheetStyle}>
                  <h1 mix={sheetTitleStyle}>再生できません</h1>
                  <p mix={smallStyle}>
                    リンクが途中で切れているか、いまとはちがうルールで遊んだ回です。
                  </p>
                  <div mix={[choicesStyle, spaceStyle]}>{challenge()}</div>
                </div>
              </div>
            )
            : null}

          {end && state === "waiting"
            ? sheet(end, [
              <button
                key="play"
                type="button"
                mix={[buttonStyle, mainStyle, on("click", replay!.play)]}
              >
                ▶ リプレイを見る
              </button>,
              challenge("見ないで挑戦する"),
            ])
            : null}

          {state === "paused"
            ? (
              <div mix={[coverStyle, clearStyle]}>
                <div mix={sheetStyle}>
                  <div mix={choicesStyle}>
                    <button
                      type="button"
                      mix={[buttonStyle, mainStyle, on("click", replay!.play)]}
                    >
                      ▶ つづきを見る
                    </button>
                    <button
                      type="button"
                      mix={[buttonStyle, on("click", replay!.again)]}
                    >
                      最初から
                    </button>
                    {challenge("やめて挑戦する")}
                  </div>
                </div>
              </div>
            )
            : null}

          {end && state === "over" && settled
            ? sheet(end, [
              <div key="next" mix={pairStyle}>
                <button
                  type="button"
                  mix={[buttonStyle, on("click", replay!.again)]}
                >
                  もう一度見る
                </button>
                {challenge()}
              </div>,
            ])
            : null}
        </div>
      );
    };
  },
);

/** What the round came to, and what can be done about it. */
function sheet(end: Game, choices: RemixNode) {
  const { course, score, tally } = end;
  return (
    <div mix={[coverStyle, clearStyle]}>
      <div mix={sheetStyle}>
        <p mix={smallStyle}>群シューター・{course.shape}</p>
        <p mix={rankStyle}>{rankOf(course.id, score).name}</p>
        <p mix={totalStyle}>
          {figure(score.toLocaleString("en"), RED)}
          <span mix={hiddenStyle}>{score} 点</span>
        </p>
        <p mix={smallStyle}>
          撃破 {tally.kills}・最長コンボ {tally.longest}
        </p>
        <div mix={[choicesStyle, spaceStyle]}>{choices}</div>
      </div>
    </div>
  );
}

// --- styles -----------------------------------------------------------------

/** Nothing here is dragged, and a swipe that starts on it is the reader scrolling the timeline. */
const frameStyle = css({ touchAction: "pan-y" });

const stageStyle = css({ position: "absolute", inset: 0, cursor: "pointer" });

const barStyle = css({
  position: "absolute",
  left: "50%",
  bottom: "max(0.5rem, env(safe-area-inset-bottom))",
  transform: "translateX(-50%)",
  display: "grid",
  gridTemplateColumns: "2.5rem repeat(6, 1fr) 2.5rem",
  alignItems: "center",
  gap: "0.35rem",
  width: "min(100vw - 1rem, 28rem)",
  // Over the sheet: the sound can be turned off before there is any.
  zIndex: 1,
  "& button:disabled": { opacity: 0.4, cursor: "default" },
});

/** The sheet keeps off the row along the bottom. */
const clearStyle = css({ paddingBottom: "4rem" });

const keyStyle = css({
  display: "grid",
  placeItems: "center",
  height: "2.3rem",
  background: PAPER,
  border: `2px solid ${INK}`,
  borderRadius: "0.5rem",
  "& svg": { height: "1.5rem", display: "block", overflow: "visible" },
});

const spaceStyle = css({ marginTop: "0.9rem" });

const linkStyle = css({
  background: INK,
  color: PAPER,
  textDecoration: "none",
});
