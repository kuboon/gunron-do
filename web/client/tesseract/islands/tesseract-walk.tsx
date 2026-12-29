/**
 * 八胞体めぐり's screen: the room, and what is laid over it.
 *
 * The room itself is `engine.ts`'s, which is handed one box and draws into it. What is here is read
 * or pressed at leisure: the title with its stages, what the stage asks for, the pad of eight rooms,
 * the stick for a thumb, and the sheets. It redraws when something happens and when the player has
 * turned a corner, never by the frame.
 */

import {
  clientEntry,
  css,
  type Handle,
  on,
  ref,
  type RemixNode,
} from "@remix-run/ui";

import { refuseZoomGestures } from "../../gestures.ts";
import { type Engine, start } from "../engine.ts";
import {
  behind,
  CEILING,
  FLOOR,
  opposite,
  type Room,
  type Side,
} from "../hypercube.ts";
import { css as paint, look } from "../rooms.ts";
import { type Face, shut, watchman } from "../rules.ts";
import { session } from "../session.ts";
import { sound } from "../sound.ts";
import { STAGES } from "../stages.ts";

const INK = "#1d2230";
const PAPER = "#fbf8ef";
const RED = "#d63e28";
const GOLD = "#ffce4a";

export const TesseractWalk = clientEntry(
  import.meta.url,
  function TesseractWalk(handle: Handle) {
    let engine: Engine | null = null;

    const unsubscribe = session.subscribe(() => handle.update());
    handle.signal.addEventListener("abort", () => {
      unsubscribe();
      engine?.stop();
      engine = null;
    }, { once: true });

    function attach(node: Element | null): void {
      if (node === null || engine !== null) return;
      const host = node as HTMLElement;
      refuseZoomGestures(host, handle.signal);
      engine = start(host, handle.signal);
      // The bests live in the browser, so the server could not have written them.
      handle.update();
    }

    /** The stick: where the thumb is on it, as a walk. */
    function lean(event: PointerEvent, node: HTMLElement): void {
      const box = node.getBoundingClientRect();
      const reach = box.width / 2;
      let x = (event.clientX - box.left - reach) / (reach * 0.7);
      let y = (event.clientY - box.top - reach) / (reach * 0.7);
      const far = Math.hypot(x, y);
      if (far > 1) [x, y] = [x / far, y / far];
      const knob = node.firstElementChild as HTMLElement;
      knob.style.transform = `translate(${x * reach * 0.55}px, ${
        y * reach * 0.55
      }px)`;
      engine?.lean(far < 0.2 ? 0 : -y, far < 0.2 ? 0 : x);
    }
    function release(node: HTMLElement): void {
      (node.firstElementChild as HTMLElement).style.transform = "";
      engine?.lean(0, 0);
    }

    const stick = () => (
      <div
        mix={[
          stickStyle,
          on<HTMLElement>("pointerdown", (event) => {
            event.preventDefault();
            sound.unlock();
            const node = event.currentTarget as HTMLElement;
            node.setPointerCapture(event.pointerId);
            lean(event, node);
          }),
          on<HTMLElement>("pointermove", (event) => {
            const node = event.currentTarget as HTMLElement;
            if (node.hasPointerCapture(event.pointerId)) lean(event, node);
          }),
          on<HTMLElement>(
            "pointerup",
            (event) => release(event.currentTarget as HTMLElement),
          ),
          on<HTMLElement>(
            "pointercancel",
            (event) => release(event.currentTarget as HTMLElement),
          ),
        ]}
        aria-hidden="true"
      >
        <span mix={knobStyle} />
      </div>
    );

    return () => {
      const { phase, line } = session;
      const playing = phase === "walking";
      // The box has one fixed child, and it matters: a box whose rendered children are none is
      // emptied every time the island redraws, which would take the engine's canvas with it.
      return (
        <div mix={rootStyle} data-phase={phase}>
          <div
            mix={[stageStyle, ref(attach)]}
            data-rmx-preserve-dom
            role="img"
            aria-label="八胞体の部屋の中"
          >
            <span hidden />
          </div>

          {phase === "title" ? title(engine !== null) : null}
          {playing
            ? (
              <>
                {errand()}
                {tools()}
                {pad()}
                {stick()}
              </>
            )
            : null}
          <p mix={lineStyle} role="status" data-on={line !== null || undefined}>
            {line ?? ""}
          </p>
          {phase === "paused" ? menu() : null}
          {phase === "done" ? result() : null}
        </div>
      );
    };
  },
);

/** The name, how it is played, and the stages. */
function title(live: boolean): RemixNode {
  return (
    <div mix={coverStyle}>
      <div mix={titleStyle}>
        <h1 mix={nameStyle}>八胞体めぐり</h1>
        <p mix={leadStyle}>
          4 次元の立方体の中を歩く。床になる面は、来た道で変わる。
        </p>
        <ol mix={stagesStyle}>
          {STAGES.map((stage, i) => {
            const best = live ? session.best[stage.name] : undefined;
            return (
              <li key={stage.name}>
                <button
                  type="button"
                  mix={[
                    stageButtonStyle,
                    on("click", () => {
                      sound.unlock();
                      session.start(i);
                    }),
                  ]}
                >
                  <b>{i + 1}</b>
                  <span>{stage.name}</span>
                  <small>
                    {best === undefined
                      ? ""
                      : best <= session.pars[i]
                      ? `最短 ${best} 枚`
                      : `${best} 枚`}
                  </small>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

/** What the stage asks for: which rooms, and which way up. */
function errand(): RemixNode {
  const { stage, state } = session.walk;
  const row = (name: string, face: Face, over: boolean) => (
    <li key={`${name}${face.room}${face.beyond}`} data-over={over || undefined}>
      <span>{name}</span>
      {chip(face.room, state.room === face.room)}
      <span>床が</span>
      {chip(
        face.beyond,
        state.room === face.room && state.overhead === opposite(face.beyond),
      )}
    </li>
  );
  return (
    <div mix={errandStyle}>
      <p>
        <b>{session.index + 1}</b> {stage.name}
      </p>
      <ul>
        {stage.keys.map((face, i) =>
          row("鍵", face, (state.keys >> i & 1) === 1)
        )}
        {stage.plates.map((face) => row("踏み板", face, false))}
        {row("ゲート", stage.gate, false)}
      </ul>
    </div>
  );
}

/** A room's name on its colour, ringed when it is so right now. */
function chip(room: Room, now: boolean): RemixNode {
  const { name, ink } = look(room);
  return (
    <span
      mix={chipStyle}
      data-now={now || undefined}
      style={{ background: paint(room), color: ink }}
    >
      {name}
    </span>
  );
}

function tools(): RemixNode {
  const tool = (label: string, act: () => void) => (
    <button type="button" mix={[toolStyle, calm(), on("click", act)]}>
      {label}
    </button>
  );
  return (
    <div mix={toolsStyle}>
      {tool("ヒント", () => session.hint())}
      {tool("1つ戻る", () => session.undo())}
      {tool("メニュー", () => session.pause())}
    </div>
  );
}

/** Keeps a press from taking the focus, so that the keys stay the walk's. */
function calm() {
  return on<HTMLElement>("pointerdown", (event) => {
    event.preventDefault();
    sound.unlock();
  });
}

/**
 * The eight rooms as they lie around the player: this one, the six through its windows, and the one
 * across from it, which has no window here. A press goes through.
 */
function pad(): RemixNode {
  const { walk } = session;
  const { stage, state, frame } = walk;
  const ahead = walk.facing;
  // A quarter turn to the right of straight ahead.
  const right: Side = ahead.axis === 0
    ? { axis: 2, sign: ahead.sign }
    : { axis: 0, sign: -ahead.sign as 1 | -1 };
  const back = ({ axis, sign }: Side): Side => ({
    axis,
    sign: -sign as 1 | -1,
  });
  const here = watchman(stage, state);
  const next = watchman(stage, state, 1);
  const { hint } = walk;

  const mark = (room: Room) =>
    room === here ? "now" : room === next ? "next" : undefined;
  const cell = (label: string, side: Side) => {
    const room = behind(frame, side);
    const by = shut(stage, state, frame.room, room);
    const { name, ink } = look(room);
    return (
      <button
        key={label}
        type="button"
        aria-label={`${label}の窓、${name}の間${by === null ? "" : "、閉"}`}
        data-shut={by !== null || undefined}
        data-watch={mark(room)}
        data-hint={(hint?.do === "pass" && hint.to === room) || undefined}
        style={{ background: paint(room), color: ink }}
        mix={[cellStyle, calm(), on("click", () => session.walk.go(side))]}
      >
        <small>{label}</small>
        {name}
      </button>
    );
  };
  const still = (label: string, room: Room, now: boolean) => {
    const { name, ink } = look(room);
    return (
      <div
        key={label}
        data-now={now || undefined}
        data-watch={mark(room)}
        style={{ background: paint(room), color: ink }}
        mix={[cellStyle, stillStyle]}
      >
        <small>{label}</small>
        {name}
      </div>
    );
  };
  return (
    <div mix={padStyle} role="group" aria-label="まわりの部屋">
      {cell("上", CEILING)}
      {cell("前", ahead)}
      <span key="gap" />
      {cell("左", back(right))}
      {still("いま", frame.room, true)}
      {cell("右", right)}
      {cell("下", FLOOR)}
      {cell("後", back(ahead))}
      {still("反対", opposite(frame.room), false)}
    </div>
  );
}

function menu(): RemixNode {
  return (
    <div mix={[coverStyle, dimStyle]}>
      <div mix={sheetStyle} role="dialog" aria-label="メニュー">
        <h2 mix={sheetTitleStyle}>
          {session.index + 1}. {session.walk.stage.name}
        </h2>
        <p mix={smallStyle}>{session.walk.stage.lead}</p>
        <dl mix={helpStyle}>
          <div>
            <dt>くぐる</dt>
            <dd>窓か、右下の部屋の名前を押す</dd>
          </div>
          <div>
            <dt>見まわす</dt>
            <dd>ドラッグ、または ← →</dd>
          </div>
          <div>
            <dt>歩く</dt>
            <dd>床を押す、左下のスティック、W A S D</dd>
          </div>
          <div>
            <dt>上と下</dt>
            <dd>E で天井の窓、Q で床の窓</dd>
          </div>
        </dl>
        <div mix={choicesStyle}>
          {choice("つづける", () => session.resume(), true)}
          {choice("はじめから", () => session.start())}
          {choice("ステージをえらぶ", () => session.leave())}
          {choice(sound.muted ? "音を出す" : "音を消す", () => {
            sound.toggle();
            session.tell();
          })}
        </div>
      </div>
    </div>
  );
}

function result(): RemixNode {
  const { walk, index, fresh } = session;
  const shortest = walk.windows <= walk.par;
  const more = index + 1 < STAGES.length;
  return (
    <div mix={[coverStyle, dimStyle]}>
      <div mix={sheetStyle} role="dialog" aria-label="結果">
        <p mix={smallStyle}>{index + 1}. {walk.stage.name}</p>
        <h2 mix={sheetTitleStyle}>
          {shortest ? "最短でくぐり抜けた！" : "くぐり抜けた！"}
        </h2>
        <dl mix={factsStyle}>
          <div>
            <dt>通った窓</dt>
            <dd>{walk.windows}</dd>
          </div>
          <div>
            <dt>最短</dt>
            <dd>{walk.par}</dd>
          </div>
          <div>
            <dt>ヒント</dt>
            <dd>{walk.helped}</dd>
          </div>
        </dl>
        {fresh ? <p mix={smallStyle}>自己ベスト</p> : null}
        <div mix={choicesStyle}>
          {more
            ? choice("つぎのステージ", () => session.start(index + 1), true)
            : null}
          {choice("もう一回", () => session.start(), !more)}
          {choice("ステージをえらぶ", () => session.leave())}
        </div>
      </div>
    </div>
  );
}

function choice(label: string, act: () => void, main = false): RemixNode {
  return (
    <button
      type="button"
      data-main={main || undefined}
      mix={[choiceStyle, on("click", act)]}
    >
      {label}
    </button>
  );
}

// --- styles -----------------------------------------------------------------

const TOUCH = "@media (pointer: coarse)";
/** A phone on its side. */
const LOW = "@media (max-height: 30rem)";

const press = {
  font: "inherit",
  cursor: "pointer",
  touchAction: "manipulation",
  border: `2px solid ${INK}`,
  "&:focus-visible": { outline: `3px solid ${GOLD}`, outlineOffset: "2px" },
} as const;

const rootStyle = css({
  position: "relative",
  width: "100%",
  height: "100%",
  overflow: "hidden",
  color: INK,
  fontFamily:
    '"Hiragino Sans", "Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", system-ui, sans-serif',
  fontWeight: 700,
  lineHeight: 1.4,
  userSelect: "none",
  WebkitUserSelect: "none",
  WebkitTouchCallout: "none",
  WebkitTapHighlightColor: "transparent",
});

const stageStyle = css({
  position: "absolute",
  inset: 0,
  touchAction: "none",
  cursor: "grab",
  "&:active": { cursor: "grabbing" },
});

const coverStyle = css({
  position: "absolute",
  inset: 0,
  display: "grid",
  // `safe`: a sheet taller than the screen keeps its top on it, and scrolls.
  placeItems: "safe center",
  padding: "1rem",
  paddingBottom: "3rem",
  overflow: "auto",
});
const dimStyle = css({ background: "rgba(20, 22, 36, 0.5)" });

const titleStyle = css({
  width: "min(100%, 24rem)",
  textAlign: "center",
});
const nameStyle = css({
  margin: 0,
  fontSize: "clamp(2.4rem, 12vw, 3.6rem)",
  lineHeight: 1.15,
  fontWeight: 900,
  letterSpacing: "0.02em",
  color: PAPER,
  WebkitTextStroke: `0.18em ${INK}`,
  paintOrder: "stroke fill",
});
const leadStyle = css({
  margin: "0.7rem 0 1.1rem",
  padding: "0.5rem 0.8rem",
  fontSize: "0.92rem",
  background: PAPER,
  borderRadius: "0.6rem",
});
const stagesStyle = css({
  listStyle: "none",
  margin: 0,
  padding: 0,
  display: "grid",
  gap: "0.55rem",
});
const stageButtonStyle = css({
  ...press,
  width: "100%",
  display: "grid",
  gridTemplateColumns: "2rem 1fr auto",
  alignItems: "center",
  gap: "0.6rem",
  padding: "0.65rem 0.9rem 0.65rem 0.6rem",
  textAlign: "left",
  color: INK,
  background: PAPER,
  borderRadius: "0.7rem",
  boxShadow: `0 4px 0 ${INK}`,
  "&:active": { transform: "translateY(3px)", boxShadow: `0 1px 0 ${INK}` },
  "@media (hover: hover)": { "&:hover": { background: GOLD } },
  "& b": {
    display: "grid",
    placeItems: "center",
    height: "2rem",
    borderRadius: "0.4rem",
    background: RED,
    color: "#fff",
    fontSize: "1.1rem",
  },
  "& small": { fontSize: "0.78rem", opacity: 0.8 },
});

const panel = {
  background: "rgba(251, 248, 239, 0.92)",
  border: `2px solid ${INK}`,
  borderRadius: "0.6rem",
} as const;

const errandStyle = css({
  ...panel,
  position: "absolute",
  top: "max(0.6rem, env(safe-area-inset-top))",
  left: "max(0.6rem, env(safe-area-inset-left))",
  padding: "0.35rem 0.6rem 0.45rem",
  fontSize: "0.82rem",
  pointerEvents: "none",
  "& p": { margin: "0 0 0.15rem", fontSize: "0.75rem" },
  "& p b": { color: RED },
  "& ul": {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "grid",
    gap: "0.28rem",
  },
  "& li": { display: "flex", alignItems: "center", gap: "0.3rem" },
  "& li > span:first-child": { minWidth: "3.1em" },
  "& li[data-over]": { opacity: 0.4, textDecoration: "line-through" },
});
const chipStyle = css({
  display: "inline-grid",
  placeItems: "center",
  width: "1.6em",
  height: "1.6em",
  borderRadius: "0.3em",
  border: `1.5px solid ${INK}`,
  lineHeight: 1,
  "&[data-now]": { boxShadow: `0 0 0 2.5px ${RED}` },
});

const toolsStyle = css({
  position: "absolute",
  top: "max(0.6rem, env(safe-area-inset-top))",
  right: "max(0.6rem, env(safe-area-inset-right))",
  display: "grid",
  justifyItems: "end",
  gap: "0.4rem",
});
const toolStyle = css({
  ...press,
  ...panel,
  padding: "0.4rem 0.75rem",
  fontSize: "0.82rem",
  color: INK,
  "&:active": { background: GOLD },
});

const padStyle = css({
  position: "absolute",
  right: "max(0.7rem, env(safe-area-inset-right))",
  bottom: "max(0.7rem, env(safe-area-inset-bottom))",
  display: "grid",
  gridTemplateColumns: "repeat(3, 3.3rem)",
  gridAutoRows: "3.3rem",
  gap: "0.3rem",
  [LOW]: {
    gridTemplateColumns: "repeat(3, 2.9rem)",
    gridAutoRows: "2.9rem",
  },
});
const cellStyle = css({
  ...press,
  position: "relative",
  display: "grid",
  alignContent: "center",
  justifyItems: "center",
  padding: 0,
  fontSize: "1.3rem",
  lineHeight: 1.1,
  fontWeight: 900,
  borderRadius: "0.6rem",
  "& small": { fontSize: "0.62rem", fontWeight: 700, opacity: 0.85 },
  "&:active": { transform: "scale(.94)" },
  "&[data-shut]::before": {
    content: '""',
    position: "absolute",
    inset: 0,
    borderRadius: "0.45rem",
    background:
      "repeating-linear-gradient(90deg, rgba(29,34,48,.72) 0 4px, transparent 4px 11px)",
  },
  "&[data-watch]::after": {
    content: '""',
    position: "absolute",
    top: "-0.3rem",
    right: "-0.3rem",
    width: "1.05rem",
    height: "1.05rem",
    borderRadius: "50%",
    boxSizing: "border-box",
    border: `2px solid ${INK}`,
    background:
      "radial-gradient(circle, #1d2230 0 22%, #fff 24% 48%, #ee702c 50%)",
  },
  "&[data-watch=next]::after": {
    background: "transparent",
    border: "3px dashed #ee702c",
  },
  "&[data-hint]": { animation: "tw-hint .5s ease-in-out infinite alternate" },
  "@keyframes tw-hint": {
    from: { boxShadow: `0 0 0 0 ${GOLD}` },
    to: { boxShadow: `0 0 0 6px ${GOLD}` },
  },
});
const stillStyle = css({
  cursor: "default",
  pointerEvents: "none",
  opacity: 0.6,
  borderStyle: "dashed",
  "&[data-now]": {
    opacity: 1,
    borderStyle: "solid",
    boxShadow: `0 0 0 2px ${PAPER}`,
  },
});

const stickStyle = css({
  display: "none",
  [TOUCH]: {
    display: "grid",
    placeItems: "center",
    position: "absolute",
    left: "max(1rem, env(safe-area-inset-left))",
    bottom: "max(1.2rem, env(safe-area-inset-bottom))",
    width: "7rem",
    height: "7rem",
    borderRadius: "50%",
    background: "rgba(251, 248, 239, 0.4)",
    border: "2px solid rgba(29, 34, 48, 0.65)",
    touchAction: "none",
  },
});
const knobStyle = css({
  width: "2.9rem",
  height: "2.9rem",
  borderRadius: "50%",
  background: PAPER,
  border: `2px solid ${INK}`,
  pointerEvents: "none",
});

/** Under the middle, clear of the pad and the stick. */
const lineStyle = css({
  position: "absolute",
  left: "50%",
  bottom: "max(12.4rem, calc(env(safe-area-inset-bottom) + 12rem))",
  transform: "translate(-50%, 0.5rem)",
  width: "max-content",
  maxWidth: "calc(100% - 2rem)",
  margin: 0,
  padding: "0.5rem 0.9rem",
  color: PAPER,
  background: "rgba(29, 34, 48, 0.88)",
  borderRadius: "0.6rem",
  fontSize: "0.95rem",
  textAlign: "center",
  pointerEvents: "none",
  opacity: 0,
  transition: "opacity .18s, transform .18s",
  "&[data-on]": { opacity: 1, transform: "translate(-50%, 0)" },
  "@media (min-width: 48rem)": { bottom: "2.2rem" },
  [LOW]: { bottom: "1rem", maxWidth: "calc(100% - 26rem)" },
});

const sheetStyle = css({
  width: "min(100%, 23rem)",
  padding: "1.3rem 1.2rem 1.4rem",
  textAlign: "center",
  background: PAPER,
  border: `3px solid ${INK}`,
  borderRadius: "1rem",
});
const sheetTitleStyle = css({
  margin: "0.1rem 0 0.7rem",
  fontSize: "1.45rem",
  lineHeight: 1.3,
});
const smallStyle = css({ margin: "0 0 0.4rem", fontSize: "0.85rem" });
const helpStyle = css({
  margin: "0.8rem 0 1.1rem",
  padding: "0.7rem 0",
  borderBlock: `2px solid ${INK}`,
  display: "grid",
  gap: "0.35rem",
  textAlign: "left",
  fontSize: "0.8rem",
  "& div": { display: "grid", gridTemplateColumns: "4.6rem 1fr" },
  "& dt": { color: RED },
  "& dd": { margin: 0, fontWeight: 500 },
});
const factsStyle = css({
  display: "grid",
  gridTemplateColumns: "repeat(3, 1fr)",
  margin: "0 0 0.9rem",
  padding: "0.5rem 0",
  borderBlock: `2px solid ${INK}`,
  "& dt": { fontSize: "0.75rem" },
  "& dd": { margin: 0, fontSize: "1.7rem", fontWeight: 900 },
});
const choicesStyle = css({ display: "grid", gap: "0.6rem" });
const choiceStyle = css({
  ...press,
  padding: "0.65rem 1rem",
  color: INK,
  background: "#fff",
  borderRadius: "0.7rem",
  boxShadow: `0 3px 0 ${INK}`,
  "&:active": { transform: "translateY(2px)", boxShadow: `0 1px 0 ${INK}` },
  "&[data-main]": { background: GOLD, fontSize: "1.1rem" },
});
