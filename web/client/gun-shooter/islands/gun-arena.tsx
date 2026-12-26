/**
 * 群シューター's screen: the field, the pad under it, and what is printed over it between rounds.
 *
 * The field is not this island's to draw. It renders one box, keeps it (`data-rmx-preserve-dom`)
 * and hands it to `engine.ts`, which draws every frame and every number of a round. What is here is
 * what is pressed or read at leisure: the title with its three courses, the six keys, the pause, and
 * the result. It redraws when the game changes phase and at nothing smaller, so a round costs the
 * component tree nothing.
 *
 * What takes room from the field says so with `data-pad`; the engine lays the field out in the rest.
 */

import { clientEntry, css, type Handle, on, ref } from "@remix-run/ui";

import { refuseZoomGestures } from "../../gestures.ts";
import { type Engine, start } from "../engine.ts";
import { game, rankOf } from "../game.ts";
import {
  type Course,
  COURSE_IDS,
  type CourseId,
  COURSES,
  type Op,
  OPS,
} from "../groups.ts";
import { LOGO, numberPath, numberWidth, WEIGHT } from "../lettering.ts";
import { OP_PATHS } from "../op-icon.ts";
import { BLUE, INK, PAPER, RED, WHITE, YELLOW } from "../palette.ts";
import { outlineWidth, panels } from "../solid.ts";
import { postUrl } from "../share.ts";
import { sound } from "../sound.ts";

/** How each course is introduced. */
const LEVELS: Readonly<Record<CourseId, string>> = {
  D4: "やさしい",
  S4: "ふつう",
  A4: "むずかしい",
};

/** What each key is called, for whoever hears the screen rather than sees it. */
const OP_NAMES: Readonly<Record<Op, string>> = {
  left: "左へ回す",
  right: "右へ回す",
  up: "上へ回す",
  down: "下へ回す",
  ccw: "左にひねる",
  cw: "右にひねる",
};

/** The letter each key answers to, beside the arrows. */
const LETTERS: Readonly<Record<Op, string>> = {
  ccw: "Q",
  up: "W",
  cw: "E",
  left: "A",
  down: "S",
  right: "D",
};

/** How long the field has to itself after time is called, before the result covers it. */
const RESULT_AFTER = 1300;

export const GunArena = clientEntry(
  import.meta.url,
  function GunArena(handle: Handle) {
    let root: HTMLElement | null = null;
    let engine: Engine | null = null;
    let settled = false;

    const unsubscribe = game.subscribe(() => {
      settled = false;
      if (game.phase === "over") {
        setTimeout(() => {
          if (game.phase !== "over" || handle.signal.aborted) return;
          settled = true;
          handle.update();
        }, RESULT_AFTER);
      }
      handle.update();
    });
    handle.signal.addEventListener("abort", () => {
      unsubscribe();
      engine?.stop();
      engine = null;
    }, { once: true });

    function attach(node: Element | null): void {
      if (node === null || engine !== null) return;
      const host = node as HTMLElement;
      root = host.parentElement!;
      refuseZoomGestures(host, handle.signal);
      engine = start(host, root, handle.signal);
      // The best scores live in the browser, so the server could not have written them.
      handle.update();
    }

    function begin(id: CourseId): void {
      sound.unlock();
      game.start(id);
    }

    const key = (op: Op) => (
      <button
        key={op}
        type="button"
        data-op={op}
        aria-label={OP_NAMES[op]}
        mix={[
          keyStyle,
          on<HTMLElement>("pointerdown", (event) => {
            // Before the click, and without taking the focus or starting a gesture.
            event.preventDefault();
            engine?.press(op);
          }),
          on<HTMLElement>("click", (event) => {
            // Only a press that had no pointer: Enter, or a screen reader's own click.
            if ((event as unknown as MouseEvent).detail === 0) {
              engine?.press(op);
            }
          }),
        ]}
      >
        <svg viewBox="-1.05 -1.05 2.1 2.1" aria-hidden="true" mix={signStyle}>
          <path
            d={OP_PATHS[op]}
            fill={op === "cw" || op === "ccw" ? RED : BLUE}
            stroke={INK}
            stroke-width="0.12"
            stroke-linejoin="round"
          />
        </svg>
        <kbd mix={letterStyle}>{LETTERS[op]}</kbd>
      </button>
    );

    return () => {
      const { phase } = game;
      return (
        <div mix={rootStyle}>
          <div
            mix={[stageStyle, ref(attach)]}
            data-rmx-preserve-dom
            aria-label="群シューターの盤面"
            role="img"
          >
            {
              /*
              One fixed child, and it matters: a box whose rendered children are none is emptied
              every time the island redraws, which would take the engine's canvas with it.
            */
            }
            <span hidden />
          </div>

          {phase === "title"
            ? title(engine, begin)
            : (
              <div mix={padStyle} data-pad="bottom">
                {OPS.map(key)}
              </div>
            )}

          {phase === "ready" || phase === "playing"
            ? (
              <button
                type="button"
                aria-label={phase === "ready" ? "コース選びに戻る" : "一時停止"}
                mix={[
                  cornerStyle,
                  on(
                    "click",
                    () => phase === "ready" ? game.leave() : game.pause(),
                  ),
                ]}
              >
                <svg viewBox="0 0 10 10" aria-hidden="true" mix={cornerSign}>
                  <path
                    d={phase === "ready" ? "M7 1 L3 5 L7 9" : "M3 1V9M7 1V9"}
                    fill="none"
                    stroke={INK}
                    stroke-width="2"
                  />
                </svg>
              </button>
            )
            : null}

          {phase === "paused"
            ? (
              <div mix={coverStyle}>
                <div mix={sheetStyle}>
                  <h2 mix={sheetTitleStyle}>ひとやすみ</h2>
                  <div mix={choicesStyle}>
                    <button
                      type="button"
                      mix={[
                        buttonStyle,
                        mainStyle,
                        on("click", () => game.resume()),
                      ]}
                    >
                      つづける
                    </button>
                    <button
                      type="button"
                      mix={[buttonStyle, on("click", () => game.start())]}
                    >
                      はじめから
                    </button>
                    <button
                      type="button"
                      mix={[buttonStyle, on("click", () => game.leave())]}
                    >
                      コースをえらぶ
                    </button>
                    {soundButton(() => handle.update())}
                  </div>
                </div>
              </div>
            )
            : null}

          {phase === "over" && settled ? result() : null}
        </div>
      );
    };
  },
);

/** The title: the name, one line, and the three courses. The field between them plays itself. */
function title(engine: Engine | null, begin: (id: CourseId) => void) {
  return (
    <>
      <div mix={bannerStyle} data-pad="top">
        <h1 mix={nameStyle}>
          <svg
            viewBox={LOGO.viewBox}
            role="img"
            aria-label="群シューター"
            mix={logoStyle}
          >
            <path
              d={LOGO.d}
              fill="none"
              stroke={INK}
              stroke-width={LOGO.stroke}
            />
          </svg>
        </h1>
        <p mix={leadStyle}>敵とおなじ向きに回せ。60 秒、速いほど高得点。</p>
      </div>
      <div mix={chooserStyle} data-pad="bottom">
        {COURSE_IDS.map((id) => {
          const course = COURSES[id];
          // Nothing kept is known until the engine is up, which is only ever in a browser.
          const best = engine === null ? 0 : game.bestOf(id);
          return (
            <button
              key={id}
              type="button"
              mix={[
                courseStyle,
                on("click", () => begin(id)),
                on<HTMLElement>("pointerenter", (event) => {
                  if ((event as PointerEvent).pointerType === "mouse") {
                    engine?.show(id);
                  }
                }),
              ]}
            >
              {picture(course)}
              <span mix={levelStyle}>{LEVELS[id]}</span>
              <span mix={shapeStyle}>{course.shape}</span>
              <span mix={groupStyle}>
                {best > 0
                  ? `${rankOf(id, best).name} ${best.toLocaleString("en")}`
                  : `${course.group}・${course.elements.length} 通り`}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}

/** What the round came to. */
function result() {
  const { score, tally, course } = game;
  const rank = rankOf(course.id, score);
  const fresh = score > game.best;
  const pace = tally.ops > 0 ? 60 / tally.ops : 0;
  return (
    <div mix={coverStyle}>
      <div mix={sheetStyle} role="dialog" aria-label="結果">
        <p mix={smallStyle}>
          {course.group} {course.shape}
        </p>
        <p mix={rankStyle}>{rank.name}</p>
        <p mix={totalStyle}>
          {figure(score.toLocaleString("en"), fresh ? RED : INK)}
          <span mix={hiddenStyle}>{score} 点</span>
        </p>
        <p mix={smallStyle}>
          {fresh
            ? "自己ベスト更新!"
            : `自己ベスト ${game.best.toLocaleString("en")}`}
          {rank.next !== null
            ? `・${rank.next.name}まであと ${
              rank.next.short.toLocaleString("en")
            }`
            : ""}
        </p>
        <dl mix={factsStyle}>
          <div>
            <dt>撃破</dt>
            <dd>{tally.kills}</dd>
          </div>
          <div>
            <dt>最長コンボ</dt>
            <dd>{tally.longest}</dd>
          </div>
          <div>
            <dt>1 手あたり</dt>
            <dd>{pace > 0 ? `${pace.toFixed(2)}秒` : "-"}</dd>
          </div>
        </dl>
        {tally.finest !== null
          ? (
            <div mix={finestStyle}>
              <span>会心の合成</span>
              <span mix={wordStyle}>
                {tally.finest.word.slice(-6).map((op, i) => (
                  <svg
                    key={i}
                    viewBox="-1.3 -1.3 2.6 2.6"
                    role="img"
                    aria-label={OP_NAMES[op]}
                    style={{
                      background: op === "cw" || op === "ccw" ? RED : BLUE,
                    }}
                  >
                    <path d={OP_PATHS[op]} fill={WHITE} />
                  </svg>
                ))}
              </span>
              <b>+{tally.finest.points.toLocaleString("en")}</b>
            </div>
          )
          : null}
        <div mix={choicesStyle}>
          <button
            type="button"
            mix={[buttonStyle, mainStyle, on("click", () => game.start())]}
          >
            もう一回
          </button>
          <div mix={pairStyle}>
            <a
              mix={[buttonStyle, postStyle]}
              href={postUrl(
                {
                  course: course.shape,
                  rank: rank.name,
                  score,
                  kills: tally.kills,
                  chain: tally.longest,
                },
                globalThis.location,
              )}
              target="_blank"
              rel="noopener noreferrer"
            >
              X に投稿
            </a>
            <button
              type="button"
              mix={[buttonStyle, on("click", () => game.leave())]}
            >
              コースをえらぶ
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function soundButton(changed: () => void) {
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

/** A number in the field's own numerals. */
function figure(text: string, color: string) {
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

/** A course's solid at rest, as it is drawn on the field but for the dots. */
function picture(course: Course) {
  const outline = (points: readonly (readonly [number, number])[]) =>
    `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`;
  return (
    <svg viewBox="-58 -58 116 116" aria-hidden="true" mix={pictureStyle}>
      {panels(course, course.elements[0], 0, 0, 46).map((panel, i) => (
        <g key={i}>
          <path
            d={outline(panel.outline)}
            fill={panel.ink}
            stroke={INK}
            stroke-width={outlineWidth(46)}
            stroke-linejoin="round"
          />
          <path
            d={panel.mark.map(outline).join("")}
            fill={panel.markInk}
            fill-rule="evenodd"
          />
        </g>
      ))}
    </svg>
  );
}

// --- styles -----------------------------------------------------------------

const font =
  '"Hiragino Sans", "Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", system-ui, sans-serif';

/** A low, wide screen — a phone on its side — has no room under the field, so the keys go beside. */
const LOW = "@media (orientation: landscape) and (max-height: 32rem)";
const FINE = "@media (hover: hover) and (pointer: fine)";

const rootStyle = css({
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

const stageStyle = css({ position: "absolute", inset: 0, touchAction: "none" });

/** Everything that can be pressed: paper, an ink line, and a hard shadow it is pushed down onto. */
const press = {
  font: "inherit",
  color: INK,
  background: PAPER,
  border: `3px solid ${INK}`,
  borderRadius: "0.7rem",
  boxShadow: `4px 4px 0 ${INK}`,
  cursor: "pointer",
  "&:focus-visible": { outline: `4px solid ${YELLOW}`, outlineOffset: "2px" },
} as const;

const padStyle = css({
  position: "absolute",
  left: "50%",
  bottom: "max(0.9rem, env(safe-area-inset-bottom))",
  transform: "translateX(-50%)",
  display: "grid",
  gridTemplateColumns: "repeat(3, 1fr)",
  gap: "0.5rem",
  width: "min(100vw - 1.4rem, 27rem)",
  height: "min(27svh, 14.5rem)",
  touchAction: "none",
  [FINE]: { width: "18rem", height: "min(21svh, 9.6rem)" },
  [LOW]: {
    left: "auto",
    right: "max(0.9rem, env(safe-area-inset-right))",
    transform: "none",
    width: "min(44vw, 20rem)",
    height: "min(70svh, 13rem)",
  },
});

const keyStyle = css({
  ...press,
  position: "relative",
  display: "grid",
  placeItems: "center",
  padding: 0,
  minHeight: 0,
  touchAction: "none",
  "&[data-hint]": {
    background: YELLOW,
    animation: "gs-hint .55s ease-in-out infinite alternate",
  },
  "@keyframes gs-hint": {
    from: { boxShadow: `4px 4px 0 ${INK}, 0 0 0 0 ${RED}` },
    to: { boxShadow: `4px 4px 0 ${INK}, 0 0 0 5px ${RED}` },
  },
});

const signStyle = css({
  display: "block",
  width: "min(3.9rem, 60%)",
  maxHeight: "86%",
  pointerEvents: "none",
  overflow: "visible",
  [FINE]: { width: "2.7rem" },
});

const letterStyle = css({
  position: "absolute",
  left: "0.4rem",
  top: "0.2rem",
  fontFamily: "inherit",
  fontSize: "0.75rem",
  opacity: 0.55,
  display: "none",
  [FINE]: { display: "block" },
});

/** Beside the seconds, which are two numerals wide at the most. */
const cornerStyle = css({
  ...press,
  position: "absolute",
  top: "1.45rem",
  right: "calc(max((100vw - 45rem) / 2, 0rem) + 5rem)",
  width: "2.5rem",
  height: "2.5rem",
  padding: 0,
  display: "grid",
  placeItems: "center",
  boxShadow: `2px 2px 0 ${INK}`,
  [LOW]: {
    right: "max(0.9rem, env(safe-area-inset-right))",
    top: "0.9rem",
  },
});
const cornerSign = css({ width: "1.2rem", height: "1.2rem", display: "block" });

const bannerStyle = css({
  position: "absolute",
  top: 0,
  left: 0,
  right: 0,
  padding: "max(4.5svh, env(safe-area-inset-top)) 1rem 0.5rem",
  textAlign: "center",
  pointerEvents: "none",
  [LOW]: { right: "52vw", paddingTop: "0.6rem" },
});
const nameStyle = css({ margin: 0, lineHeight: 0 });
const logoStyle = css({
  width: "min(88vw, 34rem, 78svh)",
  [LOW]: { width: "40vw" },
});
const leadStyle = css({
  margin: "0.7rem 0 0",
  fontSize: "clamp(0.85rem, 3.7vw, 1.15rem)",
  lineHeight: 1.5,
});

const chooserStyle = css({
  position: "absolute",
  left: "50%",
  bottom: "max(3rem, calc(env(safe-area-inset-bottom) + 2.4rem))",
  transform: "translateX(-50%)",
  display: "grid",
  gridTemplateColumns: "repeat(3, 1fr)",
  gap: "0.7rem",
  width: "min(100vw - 1.6rem, 34rem)",
  [LOW]: {
    left: "auto",
    right: "max(0.9rem, env(safe-area-inset-right))",
    transform: "none",
    width: "50vw",
    minHeight: "60svh",
  },
});
const courseStyle = css({
  ...press,
  display: "grid",
  justifyItems: "center",
  alignContent: "center",
  gap: "0.15rem",
  padding: "0.6rem 0.2rem 0.7rem",
  lineHeight: 1.25,
  "&:active": {
    transform: "translate(3px, 3px)",
    boxShadow: `1px 1px 0 ${INK}`,
  },
  [FINE]: { "&:hover": { background: YELLOW } },
});
const pictureStyle = css({ width: "min(5rem, 19vw)", display: "block" });
const levelStyle = css({ fontSize: "0.72rem", color: RED });
const shapeStyle = css({ fontSize: "clamp(0.95rem, 4.2vw, 1.15rem)" });
const groupStyle = css({
  fontSize: "0.68rem",
  opacity: 0.75,
  fontVariantNumeric: "tabular-nums",
});

const coverStyle = css({
  position: "absolute",
  inset: 0,
  display: "grid",
  // `safe`: a sheet taller than the screen keeps its top on it, and scrolls.
  placeItems: "safe center",
  padding: "1rem",
  overflow: "auto",
  background: "rgba(28, 25, 48, 0.45)",
});
const sheetStyle = css({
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
const sheetTitleStyle = css({ margin: "0 0 1rem", fontSize: "1.5rem" });
const smallStyle = css({ margin: 0, fontSize: "0.8rem", lineHeight: 1.6 });
const rankStyle = css({
  margin: "0.1rem 0 0.6rem",
  fontSize: "clamp(3rem, 15vw, 4.2rem)",
  lineHeight: 1.1,
  fontWeight: 900,
});
const totalStyle = css({
  margin: "0 0 0.5rem",
  "& svg": { height: "2.7rem", maxWidth: "100%", display: "inline-block" },
});
const hiddenStyle = css({
  position: "absolute",
  width: "1px",
  height: "1px",
  overflow: "hidden",
  clipPath: "inset(50%)",
});
const factsStyle = css({
  display: "grid",
  gridTemplateColumns: "repeat(3, 1fr)",
  margin: "0.9rem 0",
  padding: "0.6rem 0",
  borderBlock: `3px solid ${INK}`,
  "& dt": { fontSize: "0.7rem", opacity: 0.75 },
  "& dd": {
    margin: 0,
    fontSize: "1.35rem",
    fontWeight: 900,
    fontVariantNumeric: "tabular-nums",
  },
});
const finestStyle = css({
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexWrap: "wrap",
  gap: "0.5rem",
  margin: "0 0 1.1rem",
  fontSize: "0.8rem",
});
const wordStyle = css({
  display: "inline-flex",
  gap: "0.2rem",
  "& svg": { width: "1.6rem", height: "1.6rem", display: "block" },
});
const choicesStyle = css({ display: "grid", gap: "0.7rem" });
const buttonStyle = css({
  ...press,
  padding: "0.65rem 1rem",
  fontSize: "0.95rem",
  "&:active": {
    transform: "translate(3px, 3px)",
    boxShadow: `1px 1px 0 ${INK}`,
  },
});
/** Two lesser choices side by side, so the sheet is no taller for having both. */
const pairStyle = css({
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: "0.7rem",
  "& > *": { paddingInline: "0.3rem" },
});
const postStyle = css({
  background: INK,
  color: PAPER,
  textDecoration: "none",
});
const mainStyle = css({
  background: YELLOW,
  fontSize: "1.25rem",
  padding: "0.8rem 1rem",
});
