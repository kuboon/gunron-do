/**
 * The map: the hypercube's eight rooms unfolded into the player's space, as a cube unfolds into a
 * cross of squares.
 *
 * The room the player is in is in the middle, and each of the six through its windows is laid
 * against the wall it is behind. The eighth has no wall here, and hangs under the one below. Nobody
 * drew this arrangement: every room is put where `cross` turns it, so each is also the way up it
 * will be on arrival. A gate that stands upright on the map is one that can be walked through, and
 * one that lies on its side is not — which is the whole of what a stage asks.
 *
 * A move folds one net into the next. A room is an affine picture of itself — a middle, and what
 * its three directions have become — and those ease towards where they ought to be, whether it was a
 * window that moved them or a turn of the head.
 */

import {
  behind,
  CEILING,
  cross,
  FLOOR,
  type Frame,
  opposite,
  type Room,
  ROOMS,
  type Side,
  SIDES,
} from "./hypercube.ts";
import { css, look } from "./rooms.ts";
import { type Face, shut, unlocked } from "./rules.ts";
import { type Camera, HALF, type Scene, type Vec } from "./view.ts";

/** Half a cube's edge is 1; this is from the middle of one to the middle of the next. */
const STEP = 4.1;
/** The map is seen from behind the player's left shoulder, and from above. */
const ASIDE = (30 * Math.PI) / 180;
const ABOVE = (33 * Math.PI) / 180;

/** The map's own size, in the units it is laid out in: the page scales it. */
export const WIDE = 176;
export const HIGH = 232;
const UNIT = 16.6;
/** Where the middle room is. */
const AT = [WIDE / 2 + 1, 87] as const;

const INK = "#1d2230";
const PAPER = "#fbf8ef";
const RED = "#d63e28";
const GOLD = "#ffce4a";
const FONT =
  '900 13px "Hiragino Sans", "Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", system-ui, sans-serif';

/** The six windows, by where they are from whoever is looking. */
export type Slot = "上" | "下" | "前" | "後" | "左" | "右";

/** A room of the map: where its middle is, and where one step along each axis goes from there. */
interface Cell {
  middle: Vec;
  /** By axis, 1 to 4; its own is nothing. */
  steps: readonly [Vec, Vec, Vec, Vec, Vec];
}

const NOWHERE: Vec = [0, 0, 0];

/** The side to the right of another, of the four around. */
export function rightOf({ axis, sign }: Side): Side {
  return axis === 0 ? { axis: 2, sign } : { axis: 0, sign: -sign as 1 | -1 };
}

/** The walls by name, for somebody facing `ahead`. */
export function slots(ahead: Side): Record<Slot, Side> {
  const right = rightOf(ahead);
  const back = (side: Side): Side => ({
    axis: side.axis,
    sign: -side.sign as 1 | -1,
  });
  return {
    上: CEILING,
    下: FLOOR,
    前: ahead,
    後: back(ahead),
    左: back(right),
    右: right,
  };
}

/** The same frame, turned so that `ahead` is straight ahead. */
export function squared(frame: Frame, ahead: Side): Frame {
  return {
    dirs: [
      behind(frame, rightOf(ahead)),
      frame.dirs[1],
      opposite(behind(frame, ahead)),
    ],
    room: frame.room,
  };
}

/** Where each of the eight rooms goes, and which way round, about a frame looking along -z. */
export function unfold(
  frame: Frame,
): Map<Room, { frame: Frame; middle: Vec }> {
  const net = new Map([[frame.room, { frame, middle: NOWHERE }]]);
  for (const side of SIDES) {
    const middle: [number, number, number] = [0, 0, 0];
    middle[side.axis] = side.sign * STEP;
    const next = cross(frame, side);
    net.set(next.room, { frame: next, middle });
  }
  const last = cross(cross(frame, FLOOR), FLOOR);
  net.set(last.room, { frame: last, middle: [0, -2 * STEP, 0] });
  return net;
}

function cell(frame: Frame, middle: Vec): Cell {
  const steps: Vec[] = [NOWHERE, NOWHERE, NOWHERE, NOWHERE, NOWHERE];
  frame.dirs.forEach((dir, i) => {
    const step: [number, number, number] = [0, 0, 0];
    step[i] = Math.sign(dir);
    steps[Math.abs(dir)] = step;
  });
  return { middle, steps: steps as unknown as Cell["steps"] };
}

/** Right and down on the map, and how near the eye. */
function flat([x, y, z]: Vec): Vec {
  const [s, c] = [Math.sin(ASIDE), Math.cos(ASIDE)];
  const [t, k] = [Math.sin(ABOVE), Math.cos(ABOVE)];
  const away = -z * c - x * s;
  return [
    AT[0] + (x * c - z * s) * UNIT,
    AT[1] - (y * k + away * t) * UNIT,
    y * t - away * k,
  ];
}

/** Where a room's middle is on the map at rest, for what is pressed there: `null` for this one's. */
export function spot(side: Side | null): readonly [number, number] {
  const middle: [number, number, number] = [0, 0, 0];
  if (side !== null) middle[side.axis] = side.sign * STEP;
  const [x, y] = flat(middle);
  return [x, y];
}

function mix(a: Vec, b: Vec, t: number): Vec {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export class Net {
  #cells = new Map<Room, Cell>();
  #stage: unknown = null;

  /** Moves the map on by `dt` seconds and draws it, on a pen scaled to `WIDE` by `HIGH`. */
  draw(
    pen: CanvasRenderingContext2D,
    scene: Scene,
    ahead: Side,
    dt: number,
  ): void {
    // A new stage is laid out at once.
    const fresh = this.#stage !== scene.stage;
    this.#stage = scene.stage;
    const k = fresh ? 1 : 1 - Math.exp(-dt * 9);
    for (const [room, to] of unfold(squared(scene.frame, ahead))) {
      const goal = cell(to.frame, to.middle);
      const now = this.#cells.get(room) ?? goal;
      this.#cells.set(room, {
        middle: mix(now.middle, goal.middle, k),
        steps: now.steps.map((step, i) =>
          mix(step, goal.steps[i], k)
        ) as unknown as Cell["steps"],
      });
    }

    pen.clearRect(0, 0, WIDE, HIGH);
    pen.lineJoin = pen.lineCap = "round";
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    this.#links(pen, scene);
    const near = (room: Room) => flat(this.#cells.get(room)!.middle)[2];
    for (const room of [...ROOMS].sort((a, b) => near(a) - near(b))) {
      this.#room(pen, scene, room);
    }
    this.#player(pen, scene.frame, scene.camera);
    for (const room of ROOMS) this.#name(pen, room);
    this.#watchman(pen, scene);
  }

  /** A point of a face — along it both ways, and out into the room — on the map. */
  #on(face: Face): (u: number, v: number, h: number) => Vec {
    const { middle, steps } = this.#cells.get(face.room)!;
    const [a, b] = [1, 2, 3, 4].filter((axis) =>
      axis !== Math.abs(face.room) && axis !== Math.abs(face.beyond)
    );
    const out = Math.sign(face.beyond);
    const over = steps[Math.abs(face.beyond)];
    return (u, v, h) =>
      flat([0, 1, 2].map((i) =>
        middle[i] + steps[a][i] * u + steps[b][i] * v +
        over[i] * out * (1 - h)
      ) as unknown as Vec);
  }

  /** The windows between the rooms that are side by side here. */
  #links(pen: CanvasRenderingContext2D, scene: Scene): void {
    const { stage, state, frame, hint, time } = scene;
    const down = behind(frame, FLOOR);
    const pairs = [
      ...SIDES.map((side) => [frame.room, behind(frame, side)] as const),
      [down, opposite(frame.room)] as const,
    ];
    for (const [a, b] of pairs) {
      const p = this.#on({ room: a, beyond: b })(0, 0, 0);
      const q = this.#on({ room: b, beyond: a })(0, 0, 0);
      // While the map is folding over, a window is nowhere in particular.
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) > STEP * UNIT * 0.7) continue;
      const by = shut(stage, state, a, b);
      const lit = hint === b && a === frame.room;
      stroke(pen, [p, q], INK, 8);
      stroke(
        pen,
        [p, q],
        lit ? GOLD : by === null ? PAPER : INK,
        lit ? 5 + 2 * Math.sin(time * 6) : 4.5,
      );
      if (by === null) continue;
      const [x, y] = mix(p, q, 0.5);
      pen.beginPath();
      pen.arc(x, y, 6, 0, Math.PI * 2);
      pen.fillStyle = RED;
      pen.fill();
      pen.strokeStyle = INK;
      pen.lineWidth = 1.6;
      pen.stroke();
      for (const s of [2.4, -2.4]) {
        stroke(pen, [[x - 2.4, y - s, 0], [x + 2.4, y + s, 0]], PAPER, 2);
      }
    }
  }

  #room(pen: CanvasRenderingContext2D, scene: Scene, room: Room): void {
    const { stage, state, frame, hint, time } = scene;
    const { color } = look(room);
    const here = room === frame.room;
    const walls = ROOMS.filter((beyond) => Math.abs(beyond) !== Math.abs(room))
      .map((beyond) => {
        const at = this.#on({ room, beyond });
        const [p, q] = [at(0, 0, 0), at(0, 0, 1)];
        return { beyond, at, near: p[2] - q[2] };
      });
    const outline = (at: (u: number, v: number, h: number) => Vec) => [
      at(-1, -1, 0),
      at(1, -1, 0),
      at(1, 1, 0),
      at(-1, 1, 0),
    ];

    // Open towards us: the three far walls, what stands on any of the six, and then the edges.
    for (const { at, near } of walls) {
      if (near >= 0) continue;
      const lit = 1.02 + near * 0.28;
      fill(
        pen,
        outline(at),
        `rgb(${
          color.map((c) => Math.round(Math.min(255, c * lit))).join(" ")
        })`,
      );
      stroke(pen, outline(at), INK, 1, true);
    }

    // Gold underfoot, where something stands that is the right way up from here.
    const wanted = [
      stage.gate,
      ...stage.plates,
      ...stage.keys.filter((_, i) => (state.keys >> i & 1) === 0),
    ];
    const { steps } = this.#cells.get(room)!;
    for (const face of wanted) {
      const down = steps[Math.abs(face.beyond)][1] * Math.sign(face.beyond);
      if (face.room !== room || down > -0.9) continue;
      fill(pen, outline(this.#on(face)), "#ffe28f");
      stroke(pen, outline(this.#on(face)), INK, 1, true);
    }

    if (stage.gate.room === room) {
      this.#gate(pen, stage.gate, unlocked(stage, state));
    }
    for (const face of stage.plates) {
      if (face.room === room) this.#plate(pen, face, state.flipped);
    }
    stage.keys.forEach((face, i) => {
      if (face.room === room && (state.keys >> i & 1) === 0) {
        this.#key(pen, face);
      }
    });
    const lit = hint === room;
    for (const { at, near } of walls) {
      if (near < 0) continue;
      if (lit) stroke(pen, outline(at), GOLD, 5 + 2 * Math.sin(time * 6), true);
      stroke(pen, outline(at), here ? RED : INK, here ? 2.6 : 1.3, true);
    }
  }

  /** The room's name, on the same chip as in the list of what the stage asks for. */
  #name(pen: CanvasRenderingContext2D, room: Room): void {
    const { name, ink } = look(room);
    const [x, y] = flat(this.#cells.get(room)!.middle);
    const [left, top, wide] = [x - 26, y - 22, 18];
    pen.beginPath();
    pen.roundRect(left, top, wide, wide, 4);
    pen.fillStyle = css(room);
    pen.fill();
    pen.strokeStyle = INK;
    pen.lineWidth = 1.5;
    pen.stroke();
    pen.font = FONT;
    pen.fillStyle = ink;
    pen.fillText(name, left + wide / 2, top + wide / 2 + 0.5);
  }

  #gate(pen: CanvasRenderingContext2D, face: Face, open: boolean): void {
    const at = this.#on(face);
    const w = 0.52;
    fill(
      pen,
      [at(-w, 0, 0), at(w, 0, 0), at(w, 0, 1.1), at(-w, 0, 1.1)],
      open ? "rgba(255,250,214,.8)" : "rgba(60,62,80,.55)",
    );
    const bars = [
      [at(-w, 0, 0), at(-w, 0, 1.2)],
      [at(w, 0, 0), at(w, 0, 1.2)],
      [at(-0.8, 0, 1.25), at(0.8, 0, 1.25)],
      [at(-0.62, 0, 0.9), at(0.62, 0, 0.9)],
    ];
    for (const bar of bars) stroke(pen, bar, INK, 5);
    for (const bar of bars) stroke(pen, bar, RED, 2.8);
  }

  #key(pen: CanvasRenderingContext2D, face: Face): void {
    const at = this.#on(face);
    const ring = Array.from({ length: 14 }, (_, i) => {
      const t = (i / 14) * Math.PI * 2;
      return at(Math.cos(t) * 0.26, 0, 0.98 + Math.sin(t) * 0.26);
    });
    const lines = [
      [at(0, 0, 0.1), at(0, 0, 0.72)],
      [at(0, 0, 0.14), at(0.28, 0, 0.14)],
      [at(0, 0, 0.36), at(0.22, 0, 0.36)],
    ];
    for (const [ink, wide] of [[INK, 5], [GOLD, 2.6]] as const) {
      for (const line of lines) stroke(pen, line, ink, wide);
      stroke(pen, ring, ink, wide, true);
    }
  }

  #plate(pen: CanvasRenderingContext2D, face: Face, down: boolean): void {
    const at = this.#on(face);
    const r = 0.5;
    const tile = [
      at(-r, -r, 0.08),
      at(r, -r, 0.08),
      at(r, r, 0.08),
      at(-r, r, 0.08),
    ];
    fill(pen, tile, down ? "#24968c" : RED);
    stroke(pen, tile, INK, 1.8, true);
  }

  /** An arrow on the floor, where the player is and the way they look. */
  #player(
    pen: CanvasRenderingContext2D,
    frame: Frame,
    { eye, yaw }: Camera,
  ): void {
    const { middle, steps } = this.#cells.get(frame.room)!;
    const at = (x: number, z: number): Vec => {
      const p = [x, eye[1] / HALF - 0.6, z];
      return flat([0, 1, 2].map((i) =>
        middle[i] + p.reduce((sum, c, n) => {
          const dir = frame.dirs[n];
          return sum + steps[Math.abs(dir)][i] * Math.sign(dir) * c;
        }, 0)
      ) as unknown as Vec);
    };
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const from = (ahead: number, aside: number) =>
      at(
        eye[0] / HALF * 0.8 + s * ahead + c * aside,
        eye[2] / HALF * 0.8 - c * ahead + s * aside,
      );
    const arrow = [
      from(0.62, 0),
      from(-0.4, 0.42),
      from(-0.16, 0),
      from(-0.4, -0.42),
    ];
    stroke(pen, arrow, INK, 4.6, true);
    stroke(pen, arrow, PAPER, 2.2, true);
    fill(pen, arrow, RED);
  }

  /** Where the watchman is, and, ringed, where it goes next. */
  #watchman(pen: CanvasRenderingContext2D, { watch }: Scene): void {
    if (watch === null) return;
    const middle = (room: Room) => this.#cells.get(room)!.middle;
    const next = flat(middle(watch.to));
    pen.setLineDash([3, 4]);
    pen.lineWidth = 2.4;
    pen.strokeStyle = "#ee702c";
    pen.beginPath();
    pen.arc(next[0], next[1], 13, 0, Math.PI * 2);
    pen.stroke();
    pen.setLineDash([]);
    const [x, y] = flat(mix(middle(watch.from), middle(watch.to), watch.part));
    for (
      const [r, ink] of [[9, INK], [7.4, "#ee702c"], [4.4, "#fff"], [2, INK]]
    ) {
      pen.fillStyle = ink as string;
      pen.beginPath();
      pen.arc(x, y, r as number, 0, Math.PI * 2);
      pen.fill();
    }
  }
}

function trace(
  pen: CanvasRenderingContext2D,
  points: readonly Vec[],
  closed: boolean,
): void {
  pen.beginPath();
  points.forEach(([x, y], i) => i === 0 ? pen.moveTo(x, y) : pen.lineTo(x, y));
  if (closed) pen.closePath();
}

function fill(
  pen: CanvasRenderingContext2D,
  points: readonly Vec[],
  ink: string,
): void {
  trace(pen, points, true);
  pen.fillStyle = ink;
  pen.fill();
}

function stroke(
  pen: CanvasRenderingContext2D,
  points: readonly Vec[],
  ink: string,
  wide: number,
  closed = false,
): void {
  trace(pen, points, closed);
  pen.strokeStyle = ink;
  pen.lineWidth = wide;
  pen.stroke();
}
