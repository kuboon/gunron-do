/**
 * A round on the screen again, with nobody at the keys.
 *
 * What `engine.ts` is to a round being played, this is to one that was: the same scene and the same
 * sounds, driven by a `Playback` instead of a hand. It is shown in a frame inside somebody's
 * timeline — see `player.tsx` — so it never starts by itself, and it stops when the frame has been
 * scrolled away: a post nobody is looking at should not be making a noise.
 */

import { free, voice } from "./engine.ts";
import type { Game } from "./game.ts";
import type { Op } from "./groups.ts";
import { YELLOW } from "./palette.ts";
import { Playback, type Recording } from "./record.ts";
import { Scene } from "./scene.ts";
import { sound } from "./sound.ts";

/** The smallest field a scene is laid out for. A smaller frame shows that one, scaled down. */
const LEAST = 400;

/** The frame at which `rem` is a page's own size, and the smallest it is let shrink to. */
const FULL = 430;
const SMALLEST_REM = 9;

export type ReplayState = "waiting" | "playing" | "paused" | "over";

export interface Replay {
  readonly state: ReplayState;
  /** The round as far as it has been played. */
  readonly game: Game;
  /** Starts it, or goes on with it. */
  play(): void;
  pause(): void;
  /** Plays it from the top. */
  again(): void;
}

/**
 * Puts a recording on the screen.
 *
 * @param host The box the canvas goes in
 * @param root What holds the box, the row of keys (`data-pad`) and each of them (`data-op`)
 * @param recording The round
 * @param changed Told when `state` has changed
 * @param signal Ends everything
 */
export function project(
  host: HTMLElement,
  root: HTMLElement,
  recording: Recording,
  changed: () => void,
  signal: AbortSignal,
): Replay {
  const canvas = document.createElement("canvas");
  canvas.style.cssText =
    "position:absolute;inset:0;width:100%;height:100%;display:block";
  host.append(canvas);
  const ctx = canvas.getContext("2d", { alpha: false })!;

  const playback = new Playback(recording);
  const { game } = playback;
  const scene = new Scene(game, ctx);
  scene.motion = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1;
  scene.cue = voice;
  // The first line on the field is for somebody about to play.
  scene.prompt = false;
  scene.reset();

  let state: ReplayState = "waiting";
  const turn = (next: ReplayState) => {
    if (next === state) return;
    state = next;
    if (state === "playing") sound.play(() => game.tier);
    else sound.stop();
    changed();
  };

  const resize = () => {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    // The sheet's lengths are all in `rem`, so this is the whole of making it fit.
    document.documentElement.style.fontSize = `${
      Math.min(16, Math.max(SMALLEST_REM, 16 * Math.min(w, h) / FULL))
    }px`;
    const density = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(w * density);
    canvas.height = Math.round(h * density);
    const field = free(w, h, root);
    const k = Math.max(1, LEAST / Math.min(w, h));
    scene.resize(w * k, h * k, density / k, {
      x: field.x * k,
      y: field.y * k,
      width: field.width * k,
      height: field.height * k,
    });
    scene.frame(0);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);

  const light = (op: Op) => {
    root.querySelector(`[data-op="${op}"]`)?.animate(
      [
        { background: YELLOW, transform: "translateY(2px)" },
        { background: YELLOW, transform: "translateY(2px)", offset: 0.5 },
        {},
      ],
      { duration: 260, easing: "ease-out" },
    );
  };

  let running = true;
  let last = performance.now();
  const frame = (now: number) => {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (state === "waiting" || state === "paused") return;
    if (state === "playing") playback.advance(dt);
    for (const event of game.drain()) {
      scene.take(event);
      if (event.type === "op") light(event.op);
      if (event.type === "tick") sound.tick(event.left);
      if (event.type === "over") sound.over();
    }
    scene.frame(dt);
    if (game.phase === "over") turn("over");
  };
  requestAnimationFrame(frame);

  const pause = () => {
    if (state === "playing") turn("paused");
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause();
  }, { signal });
  const seen = new IntersectionObserver((entries) => {
    if (entries.at(-1)!.intersectionRatio < 0.3) pause();
  }, { threshold: [0, 0.3] });
  seen.observe(host);

  signal.addEventListener("abort", () => {
    running = false;
    observer.disconnect();
    seen.disconnect();
    sound.stop();
    canvas.remove();
  }, { once: true });

  return {
    get state() {
      return state;
    },
    game,
    play() {
      sound.unlock();
      if (state === "waiting" || state === "paused") turn("playing");
    },
    pause,
    again() {
      sound.unlock();
      playback.rewind();
      game.drain();
      scene.reset();
      // From "playing" too: the beat starts over with the round.
      state = "waiting";
      turn("playing");
    },
  };
}
