/**
 * The frame, the keys and the fingers.
 *
 * It owns the canvas and the clock: every frame it moves the walk on and draws what it sees. A drag
 * turns the view so that the point under the finger stays under it; a tap is handed to the walk,
 * which knows whether it was a window or a piece of floor. The stick and what is pressed on the map are the island's,
 * and call `lean` and the session.
 */

import { CEILING, FLOOR, SIDES } from "./hypercube.ts";
import { HIGH, Net, WIDE } from "./net.ts";
import { session } from "./session.ts";
import { sound } from "./sound.ts";
import { draw, focal, ray, type Size } from "./view.ts";

export interface Engine {
  /** Where the on-screen stick is held: ahead and aside, each -1 to 1. */
  lean(ahead: number, aside: number): void;
  /** Where the map goes, or `null` when there is none on the screen. */
  chart(host: HTMLElement | null): void;
  stop(): void;
}

/** What a held key asks for. */
const HELD: Readonly<Record<string, readonly [number, number, number]>> = {
  KeyW: [1, 0, 0],
  ArrowUp: [1, 0, 0],
  KeyS: [-1, 0, 0],
  ArrowDown: [-1, 0, 0],
  KeyA: [0, -1, 0],
  KeyD: [0, 1, 0],
  ArrowLeft: [0, 0, -1],
  ArrowRight: [0, 0, 1],
};

/** A press this short that moved this little is a tap. */
const TAP_TIME = 400;
const TAP_SLIP = 9;

export function start(host: HTMLElement, signal: AbortSignal): Engine {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "display:block;width:100%;height:100%";
  host.append(canvas);
  const pen = canvas.getContext("2d", { alpha: false })!;
  const size: Size = { width: 1, height: 1 };
  /** Canvas pixels to one of the page's. Comes down when a device cannot keep up. */
  let sharp = Math.min(2, globalThis.devicePixelRatio || 1);
  let slow = 0;

  const fit = () => {
    const box = host.getBoundingClientRect();
    size.width = Math.max(1, box.width);
    size.height = Math.max(1, box.height);
    canvas.width = Math.round(size.width * sharp);
    canvas.height = Math.round(size.height * sharp);
  };
  const watcher = new ResizeObserver(fit);
  watcher.observe(host);
  fit();

  const held = new Set<string>();
  let stick: [number, number] = [0, 0];
  let finger:
    | { id: number; x: number; y: number; at: number; far: number }
    | null = null;

  // --- the loop ----------------------------------------------------------------------------------

  let last = performance.now();
  let frame = 0;
  let shown = "";
  const net = new Net();
  let map: CanvasRenderingContext2D | null = null;
  let wander = 1.5;
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    const passed = (now - last) / 1000;
    last = now;
    const dt = Math.min(0.05, passed);
    const { walk, phase } = session;

    if (phase === "title") {
      // Nobody is playing: look slowly around, and go through a window now and then.
      if (!walk.riding) {
        walk.look(dt * 0.22, (0.05 - walk.camera.pitch) * dt);
        if ((wander -= dt) < 0) {
          wander = 3.2;
          walk.go(SIDES[Math.floor(Math.random() * SIDES.length)]);
        }
      }
      walk.advance(dt);
    } else if (phase === "walking") {
      let [ahead, aside, turn] = [stick[0], stick[1], 0];
      for (const code of held) {
        const [a, b, c] = HELD[code];
        ahead += a;
        aside += b;
        turn += c;
      }
      walk.held = finger !== null;
      walk.advance(dt, { ahead, aside, turn });
      // The map's buttons say which room is ahead, so it follows the head round.
      const { axis, sign } = walk.facing;
      const seen = `${axis}${sign}${walk.riding}${walk.frame.room}`;
      if (seen !== shown) {
        shown = seen;
        session.tell();
      }
    }

    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    draw(walk.scene, size, (outline, ink) => {
      pen.fillStyle = ink;
      pen.beginPath();
      pen.moveTo(outline[0], outline[1]);
      for (let i = 2; i < outline.length; i += 2) {
        pen.lineTo(outline[i], outline[i + 1]);
      }
      pen.fill();
    });

    if (map !== null) {
      const { width, height } = map.canvas;
      map.setTransform(width / WIDE, 0, 0, height / HIGH, 0, 0);
      net.draw(map, walk.scene, walk.facing, dt);
    }

    // Half a second of slow frames, and it is drawn a little coarser.
    slow = passed > 0.024 && passed < 0.2
      ? slow + passed
      : Math.max(0, slow - passed);
    if (slow > 0.6 && sharp > 1) {
      sharp = Math.max(1, sharp - 0.5);
      slow = 0;
      fit();
    }
  };
  frame = requestAnimationFrame(tick);

  // --- fingers -----------------------------------------------------------------------------------

  const listen = { signal } as const;
  host.addEventListener("pointerdown", (event) => {
    if (session.phase !== "walking" || finger !== null || event.button !== 0) {
      return;
    }
    sound.unlock();
    host.setPointerCapture(event.pointerId);
    finger = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      at: event.timeStamp,
      far: 0,
    };
  }, listen);
  host.addEventListener("pointermove", (event) => {
    if (finger === null || finger.id !== event.pointerId) return;
    const [dx, dy] = [event.clientX - finger.x, event.clientY - finger.y];
    finger.x = event.clientX;
    finger.y = event.clientY;
    finger.far += Math.hypot(dx, dy);
    if (finger.far < TAP_SLIP) return;
    const reach = focal(size);
    session.walk.look(-dx / reach * 1.15, dy / reach * 1.15);
  }, listen);
  host.addEventListener("pointerup", (event) => {
    if (finger === null || finger.id !== event.pointerId) return;
    const tap = finger.far < TAP_SLIP && event.timeStamp - finger.at < TAP_TIME;
    finger = null;
    if (!tap || session.phase !== "walking") return;
    const box = host.getBoundingClientRect();
    const { walk } = session;
    walk.point(
      ray(walk.camera, size, event.clientX - box.left, event.clientY - box.top),
    );
  }, listen);
  host.addEventListener("pointercancel", () => finger = null, listen);

  // --- keys --------------------------------------------------------------------------------------

  globalThis.addEventListener("keydown", (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.code === "Escape" && !event.repeat) {
      if (session.phase === "paused") session.resume();
      else session.pause();
      return;
    }
    if (session.phase !== "walking") return;
    sound.unlock();
    if (event.code in HELD) {
      held.add(event.code);
      event.preventDefault();
      return;
    }
    if (event.repeat) return;
    const { walk } = session;
    switch (event.code) {
      case "Space":
        // A button with the focus has its own use for it.
        if (document.activeElement instanceof HTMLButtonElement) return;
        walk.go(CEILING);
        break;
      case "KeyE":
        walk.go(CEILING);
        break;
      case "KeyQ":
      case "KeyC":
        walk.go(FLOOR);
        break;
      case "KeyZ":
        session.undo();
        break;
      case "KeyH":
        session.hint();
        break;
      default:
        return;
    }
    event.preventDefault();
  }, listen);
  globalThis.addEventListener(
    "keyup",
    (event) => held.delete(event.code),
    listen,
  );
  globalThis.addEventListener("blur", () => {
    held.clear();
    stick = [0, 0];
  }, listen);

  return {
    lean(ahead, aside) {
      stick = [ahead, aside];
    },
    chart(host) {
      map?.canvas.remove();
      map = null;
      if (host === null) return;
      const canvas = document.createElement("canvas");
      canvas.width = WIDE * 3;
      canvas.height = HIGH * 3;
      canvas.style.cssText = "display:block;width:100%;height:100%";
      host.append(canvas);
      map = canvas.getContext("2d");
    },
    stop() {
      cancelAnimationFrame(frame);
      watcher.disconnect();
      canvas.remove();
    },
  };
}
