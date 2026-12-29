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

import {
  createShareButtons,
  type ShareButtonsElement,
} from "@kuboon/share-element";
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
import {
  buttonStyle,
  choicesStyle,
  coverStyle,
  figure,
  FINE,
  hiddenStyle,
  mainStyle,
  OP_NAMES,
  pairStyle,
  press,
  rankStyle,
  RESULT_AFTER,
  rootStyle,
  sheetStyle,
  sheetTitleStyle,
  smallStyle,
  soundButton,
  speaker,
  totalStyle,
} from "../kit.tsx";
import { LOGO } from "../lettering.ts";
import { OP_PATHS } from "../op-icon.ts";
import { BLUE, INK, PAPER, RED, WHITE, YELLOW } from "../palette.ts";
import { outlineWidth, panels } from "../solid.ts";
import { record } from "../record.ts";
import { cardUrl } from "../share.ts";
import { sound } from "../sound.ts";
import { unlocks } from "../unlocks.ts";

/** How each course is introduced. */
const LEVELS: Readonly<Record<CourseId, string>> = {
  D4: "やさしい",
  S4: "ふつう",
  A4: "むずかしい",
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
          sound.result(game.score > game.best);
          handle.update();
        }, RESULT_AFTER);
      }
      handle.update();
    });
    // M turns it on and off without the game having changed.
    const unhear = sound.subscribe(() => handle.update());
    // What came of the grades is only ever shown on the result.
    const unwatch = unlocks.subscribe(() => {
      if (settled) handle.update();
    });
    handle.signal.addEventListener("abort", () => {
      unsubscribe();
      unhear();
      unwatch();
      engine?.stop();
      engine = null;
    }, { once: true });

    function attach(node: Element | null): void {
      if (node === null || engine !== null) return;
      const host = node as HTMLElement;
      root = host.parentElement!;
      refuseZoomGestures(host, handle.signal);
      engine = start(host, root, handle.signal);
      unlocks.start();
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
            ? title(engine, begin, () => handle.update())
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
                    <div mix={pairStyle}>
                      <button
                        type="button"
                        mix={[
                          buttonStyle,
                          tightStyle,
                          on("click", () => game.start()),
                        ]}
                      >
                        はじめから
                      </button>
                      <button
                        type="button"
                        mix={[
                          buttonStyle,
                          tightStyle,
                          on("click", () => game.leave()),
                        ]}
                      >
                        コースをえらぶ
                      </button>
                    </div>
                    {/* Not the last: a pause nobody asked for leaves thumbs over the pad. */}
                    {quit()}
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
function title(
  engine: Engine | null,
  begin: (id: CourseId) => void,
  changed: () => void,
) {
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
      <div mix={switchStyle}>{speaker(changed)}</div>
    </>
  );
}

/**
 * The way out of the game, on the pause and on the result. From the pause it drops the round where
 * it stands: only one played to the end has a score, a grade or a replay.
 *
 * The routes are the server's, so the home page is found from this page's own address. It is a
 * document navigation, because `game` outlives a frame's and would still be paused on the way back.
 */
function quit() {
  return (
    <a
      mix={[buttonStyle, quitStyle]}
      href={location.pathname.replace(/\/gun-shooter(?:\.html)?\/?$/, "/")}
      data-rmx-document
    >
      ゲームをやめる
    </a>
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
          <div mix={nextStyle}>
            <button
              type="button"
              mix={[buttonStyle, mainStyle, on("click", () => game.start())]}
            >
              もう一回
            </button>
            <button
              type="button"
              mix={[buttonStyle, tightStyle, on("click", () => game.leave())]}
            >
              コースをえらぶ
            </button>
          </div>
          {quit()}
          <p mix={smallStyle}>この回のリプレイをシェア</p>
          {shareRow(cardUrl(
            {
              course: course.shape,
              rank: rank.name,
              score,
              kills: tally.kills,
              chain: tally.longest,
              rec: record(game),
            },
            globalThis.location,
          ))}
          {recorded()}
        </div>
      </div>
    </div>
  );
}

/**
 * `@kuboon/share-element`'s row, sharing this round's link rather than the page's address.
 *
 * It is a custom element, which the JSX here has no name for, so it is made and put in by hand. The
 * hidden child is what keeps it: a box with none of the island's own is emptied on a redraw.
 *
 * @param url What the buttons share
 */
function shareRow(url: string) {
  return (
    <div
      mix={[
        shareStyle,
        ref((node) => {
          let row = node.querySelector<ShareButtonsElement>("share-buttons");
          if (row === null) node.append(row = createShareButtons());
          row.url = url;
        }),
      ]}
      data-rmx-preserve-dom
    >
      <span hidden />
    </div>
  );
}

/**
 * What came of the grades on GameCenter: those it has answered that it recorded, and a link for those
 * still waiting. Nothing at all when there is no new grade.
 */
function recorded() {
  const { recorded, failed } = unlocks.news;
  const href = unlocks.claimUrl;
  if (recorded.length === 0 && href === null) return null;
  return (
    <p mix={smallStyle} role="status">
      {recorded.length > 0
        ? (
          <span mix={lineStyle}>
            GameCenter に実績を記録しました（{recorded.join("・")}）
          </span>
        )
        : null}
      {failed && href !== null
        ? <span mix={lineStyle}>GameCenter に自動で記録できませんでした</span>
        : null}
      {href !== null
        ? (
          <a mix={claimStyle} href={href}>
            実績を GameCenter に記録する（{unlocks.pending}件）
          </a>
        )
        : null}
    </p>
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

/** A low, wide screen — a phone on its side — has no room under the field, so the keys go beside. */
const LOW = "@media (orientation: landscape) and (max-height: 32rem)";
const stageStyle = css({ position: "absolute", inset: 0, touchAction: "none" });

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
/** In the corner, on the links' line. */
const switchStyle = css({
  position: "absolute",
  right: "max(0.8rem, env(safe-area-inset-right))",
  bottom: "max(0.5rem, env(safe-area-inset-bottom))",
  // As tall as that line has room for.
  transform: "scale(.8)",
  transformOrigin: "100% 100%",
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
/** The next round, and beside it the way back to the courses. */
const nextStyle = css({
  display: "grid",
  gridTemplateColumns: "1.4fr 1fr",
  gap: "0.7rem",
});
/** A link that is pressed like the buttons above it. */
const quitStyle = css({ display: "block", textDecoration: "none" });
const lineStyle = css({ display: "block" });
const claimStyle = css({
  color: INK,
  textDecoration: "underline",
  textUnderlineOffset: "0.2em",
});
/** Small enough for its words to stay on one line there. */
const tightStyle = css({
  paddingInline: 0,
  fontSize: "clamp(0.78rem, 3.6vw, 0.95rem)",
});
/**
 * The row's buttons, printed like the others.
 *
 * `!important`, because the package's own defaults are in no cascade layer and so outrank every
 * mixin. `display` is left to the package: it is what folds the row into the share sheet on a phone.
 */
const shareStyle = css({
  "& .share-buttons": { gap: "0.6rem !important" },
  "& .share-buttons__button": {
    flex: "1 1 0 !important",
    padding: "0.6rem 0 !important",
    color: `${INK} !important`,
    background: `${PAPER} !important`,
    border: `3px solid ${INK} !important`,
    borderRadius: "0.7rem !important",
    boxShadow: `3px 3px 0 ${INK}`,
  },
  "& .share-buttons__button:active": {
    transform: "translate(2px, 2px)",
    boxShadow: `1px 1px 0 ${INK}`,
  },
  "& .share-buttons__button:focus-visible": {
    outline: `4px solid ${YELLOW}`,
    outlineOffset: "2px",
  },
  [FINE]: {
    "& .share-buttons__button:hover": { background: `${YELLOW} !important` },
  },
});
