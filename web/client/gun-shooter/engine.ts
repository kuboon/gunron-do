/**
 * The screen's motor: the frame, the keys, and the two games it runs.
 *
 * Loaded by the arena island once it is in a browser. It owns the canvas and the clock: every frame
 * it moves the rules on, hands what happened to the scene, and turns the scene's cues into sound.
 * Presses come from three places — the pad's keys, the keyboard, and a flick anywhere on the field —
 * and all of them end in the same `press`.
 *
 * On the title it runs a second game, played by nobody in particular: it presses the operators
 * `towards` gives it, at the pace of someone who knows how. Watching it for five seconds is the
 * explanation the title does not otherwise give.
 */

import { type Game, Game as Rules, game } from "./game.ts";
import { COURSE_IDS, type CourseId, type Op, towards } from "./groups.ts";
import { GROUNDS } from "./palette.ts";
import { type Cue, type Region, Scene } from "./scene.ts";
import { sound } from "./sound.ts";

/** What the island can ask of the engine. */
export interface Engine {
  press(op: Op): void;
  /** Shows a course on the title. */
  show(id: CourseId): void;
  stop(): void;
}

/** How far a finger has to go before it is a flick, in pixels. */
const FLICK = 26;

/** By where the key is rather than what it types, so other layouts keep the pad's shape. */
const KEYS: Readonly<Record<string, Op>> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
  KeyA: "left",
  KeyD: "right",
  KeyW: "up",
  KeyS: "down",
  KeyQ: "ccw",
  KeyE: "cw",
  KeyZ: "ccw",
  KeyX: "cw",
};

/**
 * Starts the screen.
 *
 * @param host The box the canvas goes in. It covers the whole screen
 * @param root What holds the box, the pad (`data-pad`) and its keys (`data-op`)
 * @param signal Ends everything
 */
export function start(
  host: HTMLElement,
  root: HTMLElement,
  signal: AbortSignal,
): Engine {
  const canvas = document.createElement("canvas");
  canvas.style.cssText =
    "position:absolute;inset:0;width:100%;height:100%;display:block";
  host.append(canvas);
  const ctx = canvas.getContext("2d", { alpha: false })!;

  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scene = new Scene(game, ctx);
  scene.motion = calm ? 0 : 1;

  // The title's game, and who plays it.
  const demo = new Rules();
  const stage = new Scene(demo, ctx);
  stage.motion = scene.motion;
  // The name and the links are printed on it in ink, which the last ground would swallow.
  stage.darkest = GROUNDS.length - 2;
  let demoAt = 0;
  let demoClock = 0;
  const show = (id: CourseId) => {
    demo.start(id);
    stage.reset();
    demoAt = demoClock + 0.8;
  };

  // --- sizing ------------------------------------------------------------------------------------

  const resize = () => {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    const density = Math.min(2, devicePixelRatio || 1);
    const across = Math.round(w * density);
    const down = Math.round(h * density);
    const cleared = canvas.width !== across || canvas.height !== down;
    if (cleared) {
      canvas.width = across;
      canvas.height = down;
    }
    const field = free(w, h, root);
    scene.resize(w, h, density, field);
    stage.resize(w, h, density, field);
    // A canvas goes blank when its size is set, and this can run after the frame has been drawn.
    if (cleared) draw(0);
  };
  const draw = (dt: number) => {
    if (game.phase === "title") stage.frame(dt, true);
    else scene.frame(game.phase === "paused" ? 0 : dt);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);

  // --- presses -----------------------------------------------------------------------------------

  const flash = (op: Op) => {
    root.querySelector(`[data-op="${op}"]`)?.animate(
      [
        { transform: "translate(3px, 3px)", filter: "brightness(1.18)" },
        { transform: "none", filter: "none" },
      ],
      { duration: 130, easing: "ease-out" },
    );
  };

  const press = (op: Op) => {
    sound.unlock();
    if (!game.press(op)) return;
    flash(op);
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.code === "KeyM" && !event.repeat) {
      sound.toggle();
      return;
    }
    if (event.code === "Escape" || event.code === "KeyP") {
      if (event.repeat) return;
      if (game.phase === "playing") game.pause();
      else if (game.phase === "paused") game.resume();
      else if (game.phase === "ready") game.leave();
      return;
    }
    // Not while a round is on: R is beside E.
    if (game.phase === "paused" || game.phase === "over") {
      if (event.code === "KeyR" && !event.repeat) game.start();
      return;
    }
    if (game.phase === "title") {
      // The courses, by number, from left to right.
      const id =
        COURSE_IDS[Number(event.code.match(/^(?:Digit|Numpad)(\d)$/)?.[1]) - 1];
      if (id === undefined) return;
      sound.unlock();
      game.start(id);
      return;
    }
    const op = KEYS[event.code];
    if (op === undefined) return;
    if (game.phase !== "ready" && game.phase !== "playing") return;
    event.preventDefault();
    if (!event.repeat) press(op);
  };

  let finger: { id: number; x: number; y: number } | null = null;
  const onDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    finger = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const onMove = (event: PointerEvent) => {
    if (finger === null || event.pointerId !== finger.id) return;
    const dx = event.clientX - finger.x;
    const dy = event.clientY - finger.y;
    if (Math.hypot(dx, dy) < FLICK) return;
    finger = null; // One flick, one operator.
    press(
      Math.abs(dx) > Math.abs(dy)
        ? dx > 0 ? "right" : "left"
        : dy > 0
        ? "down"
        : "up",
    );
  };
  const onUp = () => {
    finger = null;
  };
  const onHidden = () => {
    if (document.hidden) game.pause();
  };

  document.addEventListener("keydown", onKey, { signal });
  document.addEventListener("visibilitychange", onHidden, { signal });
  globalThis.addEventListener("blur", () => game.pause(), { signal });
  host.addEventListener("pointerdown", onDown, { signal });
  globalThis.addEventListener("pointermove", onMove, { signal });
  globalThis.addEventListener("pointerup", onUp, { signal });
  globalThis.addEventListener("pointercancel", onUp, { signal });

  // --- sound ---------------------------------------------------------------------------------------

  scene.cue = voice;

  let phase = game.phase;
  const unsubscribe = game.subscribe(() => {
    const was = phase;
    phase = game.phase;
    if (phase === "ready") scene.reset();
    if (phase === "playing") sound.play(() => game.tier);
    else sound.stop();
    if (phase === "ready") sound.button(true);
    if (phase === "paused") sound.button(false);
    if (phase === "playing" && was === "paused") sound.button(true);
    // The pad comes and goes with the phase, and the field is what it leaves.
    if (was !== phase) requestAnimationFrame(resize);
  });

  // --- the frame -----------------------------------------------------------------------------------

  const feed = (rules: Game, view: Scene) => {
    for (const event of rules.drain()) {
      view.take(event);
      if (rules !== game) continue;
      if (event.type === "tick") sound.tick(event.left);
      if (event.type === "over") sound.over();
    }
  };

  let running = true;
  let hinted: Op | null = null;
  let last = performance.now();
  const frame = (now: number) => {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;

    if (game.phase === "title") {
      demoClock += dt;
      // It plays for as long as anyone watches: its clock is wound back.
      demo.left = Math.max(demo.left, 40);
      if (demoClock > demoAt) {
        const enemy = demo.nearest();
        const op = enemy === null
          ? null
          : towards(demo.course, demo.pose, enemy.pose);
        if (op !== null) demo.press(op);
        demoAt = demoClock + (demo.word.length === 0 ? 0.95 : 0.4);
      }
      demo.update(dt);
      feed(demo, stage);
    } else {
      if (game.phase === "playing") game.advance(dt);
      feed(game, scene);
    }
    draw(dt);

    const hint = game.phase === "ready" || game.phase === "playing"
      ? game.hint?.op ?? null
      : null;
    if (hint !== hinted) {
      root.querySelector("[data-hint]")?.removeAttribute("data-hint");
      if (hint !== null) {
        root.querySelector(`[data-op="${hint}"]`)
          ?.setAttribute("data-hint", "");
      }
      hinted = hint;
    }
  };

  show(COURSE_IDS[0]);
  resize();
  requestAnimationFrame(frame);

  return {
    press,
    show,
    stop() {
      running = false;
      observer.disconnect();
      unsubscribe();
      sound.stop();
      canvas.remove();
    },
  };
}

/** What each thing the scene shows sounds like. */
export function voice(cue: Cue): void {
  switch (cue.type) {
    case "op":
      return sound.op(cue.op);
    case "spawn":
      return sound.spawn(cue.steps, cue.pan);
    case "kill": {
      // Of those that went together, the longest word is the one to hear.
      const kill = cue.kills.reduce((a, b) => b.par > a.par ? b : a);
      return sound.kill({
        word: kill.word,
        par: kill.par,
        clean: kill.clean,
        speed: kill.speed,
        together: kill.together,
        tier: cue.tier,
        stepped: cue.stepped,
        pan: cue.pan,
      });
    }
    case "break":
      return sound.break();
    case "late":
      return sound.late(cue.pan);
    case "breach":
      return sound.breach(cue.pan);
    case "crowd":
      return sound.crowd();
  }
}

/** What the pad, or whatever else is marked `data-pad`, leaves of the screen. */
export function free(w: number, h: number, root: HTMLElement): Region {
  const box = root.getBoundingClientRect();
  const field = { x: 0, y: 0, width: w, height: h };
  for (const pad of root.querySelectorAll("[data-pad]")) {
    const r = pad.getBoundingClientRect();
    if (r.width === 0) continue;
    const top = pad.getAttribute("data-pad") === "top";
    if (r.width < w * 0.6 && r.height > h * 0.45) {
      // A wide, low screen, with the pad down its right side.
      field.width = Math.min(field.width, r.left - box.left);
    } else if (top) {
      const y = r.bottom - box.top;
      field.height -= y - field.y;
      field.y = y;
    } else field.height = Math.min(field.height, r.top - box.top - field.y);
  }
  return field;
}
