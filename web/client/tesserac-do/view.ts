/**
 * The rooms, drawn from inside.
 *
 * There is no WebGL here and no depth buffer, because the picture does not need one. A room is
 * convex, so from inside it no wall hides another; and what is through a window is the next room,
 * seen only as far as the window's edges. So drawing is a recursion: the walls, then through each
 * window the room behind it, clipped to the window's outline on the screen, and last of all the few
 * things that stand in the room, far ones first. Every outline stays convex the whole way, which
 * makes the clipping a handful of lines.
 *
 * The neighbouring room is drawn where it would be if the wall were simply a wall between two
 * cubes, five metres over. `cross` says which faces it turns towards us there. Nothing curves and
 * nothing is faked: the hypercube only shows in which room turns up where.
 *
 * It paints through a function that is handed one outline and one colour at a time, so the game's
 * canvas and the social card are drawn by the same code.
 */

import {
  behind,
  cross,
  type Frame,
  type Room,
  type Side,
  SIDES,
} from "./hypercube.ts";
import { look } from "./rooms.ts";
import {
  barsOn,
  type Face,
  shut,
  type Stage,
  type State,
  underfoot,
  unlocked,
} from "./rules.ts";

export type Vec = readonly [number, number, number];

/** Half a room's edge. A room is five metres across. */
export const HALF = 2.5;
/** Half a window's edge. */
export const PANE = 0.7;
/** How far off the middle of a face a key or a plate is, both ways. */
export const SPOT = 1.5;

/** Paints one convex outline: x, y, x, y, … */
export type Paint = (outline: readonly number[], ink: string) => void;

export interface Camera {
  /** In the room's own metres, from its middle. */
  eye: Vec;
  /** To the right of straight ahead (-z), in radians. */
  yaw: number;
  /** Upwards. */
  pitch: number;
}

export interface Scene {
  stage: Stage;
  state: State;
  frame: Frame;
  camera: Camera;
  /** Seconds, for what moves by itself. */
  time: number;
  /** The watchman's way between two rooms, 0 to 1, when it is on one. */
  watch: { from: Room; to: Room; part: number } | null;
  /** The window the hint points at. */
  hint: Room | null;
}

export interface Size {
  width: number;
  height: number;
}

/** How many windows deep the picture goes. */
const DEEP = 3;
const NEAR = 1e-4;
/** Half the angle the longer side of the screen takes in. */
const SPREAD = Math.tan((51 * Math.PI) / 180);

/** Screen lengths per unit of slope. */
export function focal(size: Size): number {
  return Math.max(size.width, size.height) / 2 / SPREAD;
}

/** Where a point of the screen looks: a direction in the room, not of unit length. */
export function ray(camera: Camera, size: Size, x: number, y: number): Vec {
  const f = focal(size);
  const { right, up, ahead } = basis(camera);
  const a = (x - size.width / 2) / f;
  const b = (size.height / 2 - y) / f;
  return [0, 1, 2].map((i) =>
    ahead[i] + a * right[i] + b * up[i]
  ) as unknown as Vec;
}

function basis({ yaw, pitch }: Camera) {
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  const [t, k] = [Math.sin(pitch), Math.cos(pitch)];
  return {
    right: [c, 0, s] as Vec,
    up: [-s * t, k, c * t] as Vec,
    ahead: [s * k, t, -c * k] as Vec,
  };
}

/** A point of a face — along its two edges, and out into the room — in the room's space. */
export function onFace(frame: Frame, face: Face): (p: Vec) => Vec {
  const along = ([1, 2, 3, 4] as Room[]).filter((axis) =>
    axis !== Math.abs(face.room) && axis !== Math.abs(face.beyond)
  );
  const [a, b, out] = [...along, face.beyond].map((axis) => {
    const i = frame.dirs.findIndex((dir) => Math.abs(dir) === Math.abs(axis));
    return { i, sign: frame.dirs[i] === axis ? 1 : -1 };
  });
  return ([u, v, h]) => {
    const p: [number, number, number] = [0, 0, 0];
    p[a.i] = a.sign * u;
    p[b.i] = b.sign * v;
    p[out.i] = out.sign * (HALF - h);
    return p;
  };
}

/** A box in the room's space. */
export interface Box {
  min: Vec;
  max: Vec;
}

/** Something standing on a face, as boxes and flat pieces measured from the face. */
interface Thing {
  boxes: { from: Vec; to: Vec; ink: Ink }[];
  /** Each a set of flat pieces painted one over the other. */
  sheets: Sheet[][];
}

interface Sheet {
  points: Vec[];
  ink: Ink;
  alpha?: number;
}

type Ink = readonly [number, number, number];

const VERMILION: Ink = [214, 62, 40];
const COAL: Ink = [44, 40, 52];
const GOLD: Ink = [255, 206, 74];
const STONE: Ink = [122, 126, 142];
const IRON: Ink = [52, 58, 76];
const PALE: Ink = [246, 240, 226];
const TEAL: Ink = [36, 150, 140];

function box(from: Vec, to: Vec, ink: Ink) {
  return { from, to, ink };
}

/** The gate: a torii, because that is what one walks through on the way in. */
function gate(open: boolean, time: number): Thing {
  const w = 0.72;
  const glow = open ? 0.5 + 0.18 * Math.sin(time * 3) : 0.55;
  return {
    boxes: [
      box([-w - 0.08, -0.08, 0], [-w + 0.08, 0.08, 1.5], VERMILION),
      box([w - 0.08, -0.08, 0], [w + 0.08, 0.08, 1.5], VERMILION),
      box([-w - 0.1, -0.1, 0], [-w + 0.1, 0.1, 0.18], COAL),
      box([w - 0.1, -0.1, 0], [w + 0.1, 0.1, 0.18], COAL),
      box([-0.95, -0.06, 1.16], [0.95, 0.06, 1.3], VERMILION),
      box([-1.12, -0.1, 1.5], [1.12, 0.1, 1.64], VERMILION),
      box([-1.2, -0.13, 1.64], [1.2, 0.13, 1.72], COAL),
    ],
    sheets: [[{
      points: [
        [-w + 0.08, 0, 0.01],
        [w - 0.08, 0, 0.01],
        [w - 0.08, 0, 1.16],
        [-w + 0.08, 0, 1.16],
      ],
      ink: open ? [255, 250, 214] : STONE,
      alpha: glow,
    }]],
  };
}

/** A key turning over its stand; and only the stand, once it is taken. */
function key(taken: boolean, upright: boolean, time: number): Thing {
  const [x, y] = [-SPOT, SPOT];
  const stand: Thing = {
    boxes: [
      box([x - 0.22, y - 0.22, 0], [x + 0.22, y + 0.22, 0.1], COAL),
      box([x - 0.14, y - 0.14, 0.1], [x + 0.14, y + 0.14, 0.7], PALE),
      box([x - 0.2, y - 0.2, 0.7], [x + 0.2, y + 0.2, 0.78], COAL),
    ],
    sheets: [],
  };
  if (taken) return stand;
  // Off its face's floor the key hangs still: nothing to be had from here.
  const turn = upright ? time * 1.6 : 0.6;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const at = (u: number, h: number): Vec => [x + u * c, y + u * s, 1.22 + h];
  // Twice over: a dark one a little fatter, and the gold on it, to be seen in a yellow room too.
  const shape = (fat: number, ink: Ink): Sheet[] => {
    const piece = (points: [number, number][]): Sheet => ({
      points: points.map(([u, h]) => at(u, h)),
      ink,
    });
    const bar = (a: number, b: number, c: number, d: number) =>
      piece([
        [a - fat, b - fat],
        [c + fat, b - fat],
        [c + fat, d + fat],
        [a - fat, d + fat],
      ]);
    const rim = (t: number, r: number): [number, number] => [
      Math.cos(t) * r,
      0.16 + Math.sin(t) * r,
    ];
    return [
      ...Array.from({ length: 12 }, (_, i) => {
        const [p, q] = [i, i + 1].map((k) => (k / 12) * Math.PI * 2);
        return piece([
          rim(p, 0.18 + fat),
          rim(q, 0.18 + fat),
          rim(q, 0.09 - fat),
          rim(p, 0.09 - fat),
        ]);
      }),
      bar(-0.035, -0.32, 0.035, 0.03),
      bar(0.03, -0.32, 0.15, -0.25),
      bar(0.03, -0.2, 0.12, -0.13),
    ];
  };
  stand.sheets.push([...shape(0.03, COAL), ...shape(0, GOLD)]);
  return stand;
}

/** A plate, down and lit when it has been stepped on. */
function plate(flipped: boolean): Thing {
  const [x, y] = [SPOT, -SPOT];
  const h = flipped ? 0.05 : 0.12;
  return {
    boxes: [
      box([x - 0.5, y - 0.5, 0], [x + 0.5, y + 0.5, 0.03], COAL),
      box(
        [x - 0.4, y - 0.4, 0.03],
        [x + 0.4, y + 0.4, 0.03 + h],
        flipped ? TEAL : VERMILION,
      ),
    ],
    sheets: [],
  };
}

/** Everything standing in a room, whichever way up it is. */
function things(scene: Scene, room: Room): { face: Face; thing: Thing }[] {
  const { stage, state, time } = scene;
  const found: { face: Face; thing: Thing }[] = [];
  if (stage.gate.room === room) {
    found.push({
      face: stage.gate,
      thing: gate(unlocked(stage, state), time),
    });
  }
  stage.keys.forEach((face, i) => {
    if (face.room === room) {
      const taken = (state.keys >> i & 1) === 1;
      found.push({ face, thing: key(taken, underfoot(state, face), time) });
    }
  });
  for (const face of stage.plates) {
    if (face.room === room) found.push({ face, thing: plate(state.flipped) });
  }
  return found;
}

/** The boxes in the room the player is in, for walking into. */
export function obstacles(scene: Scene): Box[] {
  return things(scene, scene.frame.room).flatMap(({ face, thing }) => {
    const place = onFace(scene.frame, face);
    return thing.boxes.filter((b) => b.to[2] > 0.3).map((b) =>
      span(place(b.from), place(b.to))
    );
  });
}

function span(p: Vec, q: Vec): Box {
  return {
    min: [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.min(p[2], q[2])],
    max: [Math.max(p[0], q[0]), Math.max(p[1], q[1]), Math.max(p[2], q[2])],
  };
}

/** The lines the tiles are laid along: the window is exactly the middle one. */
const JOINTS = [-HALF, -1.6, -PANE, PANE, 1.6, HALF];
const GAP = 0.018;

/** How much light each way of facing gets: from below, from above, and the two pairs of walls. */
function light(side: Side): number {
  if (side.axis === 1) return side.sign === 1 ? 0.7 : 1;
  return side.axis === 0 ? 0.88 : 0.8;
}

const inks = new Map<number, string>();
/** A colour at some brightness, faded with distance; as few strings as will do. */
function shade(ink: Ink, bright: number, far = 0, alpha = 1): string {
  const fade = 0.86 ** far;
  const [r, g, b] = ink.map((c, i) =>
    Math.max(
      0,
      Math.min(255, Math.round(c * bright * fade + NIGHT[i] * (1 - fade))),
    )
  );
  const a = Math.round(alpha * 100);
  const name = ((r << 16 | g << 8 | b) * 101) + a;
  let text = inks.get(name);
  if (text === undefined) {
    if (inks.size > 6000) inks.clear();
    text = a === 100
      ? `rgb(${r},${g},${b})`
      : `rgba(${r},${g},${b},${a / 100})`;
    inks.set(name, text);
  }
  return text;
}
const NIGHT: Ink = [30, 32, 48];

/** Draws what the camera sees. */
export function draw(scene: Scene, size: Size, paint: Paint): void {
  new Painter(scene, size, paint).start();
}

class Painter {
  readonly #scene: Scene;
  readonly #paint: Paint;
  readonly #size: Size;
  readonly #f: number;
  readonly #right: Vec;
  readonly #up: Vec;
  readonly #ahead: Vec;

  constructor(scene: Scene, size: Size, paint: Paint) {
    this.#scene = scene;
    this.#paint = paint;
    this.#size = size;
    this.#f = focal(size);
    const { right, up, ahead } = basis(scene.camera);
    this.#right = right;
    this.#up = up;
    this.#ahead = ahead;
  }

  start(): void {
    const { width, height } = this.#size;
    this.#room(
      this.#scene.frame,
      [0, 0, 0],
      [0, 0, width, 0, width, height, 0, height],
      0,
      0,
    );
  }

  /** An outline in the space around the player, on the screen, cut to `clip`; empty if unseen. */
  #seen(points: readonly Vec[], clip: readonly number[]): number[] {
    const { eye } = this.#scene.camera;
    const flat: number[] = [];
    let previous: Vec | null = null;
    const { width, height } = this.#size;
    const put = ([x, y, z]: Vec) =>
      flat.push(
        width / 2 + (this.#f * x) / z,
        height / 2 - (this.#f * y) / z,
      );
    const cut = (p: Vec, q: Vec) => {
      const t = (NEAR - p[2]) / (q[2] - p[2]);
      put([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, NEAR]);
    };
    const local = points.map((p): Vec => {
      const d: Vec = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
      return [dot(d, this.#right), dot(d, this.#up), dot(d, this.#ahead)];
    });
    previous = local[local.length - 1];
    for (const p of local) {
      if (p[2] > NEAR !== previous[2] > NEAR) cut(previous, p);
      if (p[2] > NEAR) put(p);
      previous = p;
    }
    return flat.length < 6 ? [] : intersect(flat, clip);
  }

  #fill(points: readonly Vec[], clip: readonly number[], ink: string): void {
    const outline = this.#seen(points, clip);
    if (outline.length >= 6) this.#paint(outline, ink);
  }

  /**
   * One room, `deep` windows from the player's.
   *
   * `far` is the same but for the window the player is nearly in, which counts for less and less:
   * so the light in a room comes up on the way into it, instead of all at once on the sill.
   */
  #room(
    frame: Frame,
    middle: Vec,
    clip: readonly number[],
    deep: number,
    far: number,
  ): void {
    const { eye } = this.#scene.camera;
    for (const side of SIDES) {
      // Only the walls whose inner side is towards us.
      const reach = middle[side.axis] + side.sign * HALF - eye[side.axis];
      if (reach * side.sign <= 0) continue;
      this.#wall(frame, middle, side, clip, deep, far);
    }
    this.#contents(frame, middle, clip, far);
  }

  #wall(
    frame: Frame,
    middle: Vec,
    side: Side,
    clip: readonly number[],
    deep: number,
    far: number,
  ): void {
    const { stage, state, hint, time } = this.#scene;
    const { room } = frame;
    const beyond = behind(frame, side);
    const lit = light(side);
    const { color } = look(room);
    const place = onFace(frame, { room, beyond });
    const at = (u: number, v: number, h = 0): Vec => {
      const p = place([u, v, h]);
      return [p[0] + middle[0], p[1] + middle[1], p[2] + middle[2]];
    };
    const quad = (a: number, b: number, c: number, d: number): Vec[] => [
      at(a, b),
      at(c, b),
      at(c, d),
      at(a, d),
    ];

    const whole = this.#seen(quad(-HALF, -HALF, HALF, HALF), clip);
    if (whole.length < 6) return;
    this.#paint(whole, shade(color, lit * (deep < 2 ? 0.74 : 0.92), far));

    if (deep < 2) {
      for (let i = 0; i < 5; i += 1) {
        for (let j = 0; j < 5; j += 1) {
          if (i === 2 && j === 2) continue;
          const [a, b, c, d] = [
            JOINTS[i] + GAP,
            JOINTS[j] + GAP,
            JOINTS[i + 1] - GAP,
            JOINTS[j + 1] - GAP,
          ];
          // Darker into the corners, and never two alike side by side.
          const off = Math.hypot((a + c) / 2, (b + d) / 2) / 3;
          const tone = 1.03 - 0.16 * off * off + ((i + j) % 2) * 0.035;
          this.#fill(quad(a, b, c, d), clip, shade(color, lit * tone, far));
        }
      }
      // Rungs from the window to all four edges, so whichever edge is the floor there is a way up.
      for (const [p, q] of [[1.05, 1.13], [1.5, 1.58], [1.95, 2.03]]) {
        const rung = shade(color, lit * 0.52, far);
        for (const s of [1, -1]) {
          this.#fill(quad(-0.42, s * p, 0.42, s * q), clip, rung);
          this.#fill(quad(s * p, -0.42, s * q, 0.42), clip, rung);
        }
      }
      this.#sign(beyond, at, clip, lit, far);
    }

    // The frame, in the colour of the room it leads to.
    const pulse = hint === beyond && deep === 0
      ? 0.5 + 0.5 * Math.sin(time * 6)
      : 0;
    const rim = PANE + 0.15 + pulse * 0.1;
    this.#fill(
      quad(-rim - 0.03, -rim - 0.03, rim + 0.03, rim + 0.03),
      clip,
      pulse > 0 ? shade(GOLD, 0.8 + pulse * 0.25, far) : shade(COAL, lit, far),
    );
    this.#fill(
      quad(-PANE - 0.13, -PANE - 0.13, PANE + 0.13, PANE + 0.13),
      clip,
      shade(look(beyond).color, 0.6 + 0.45 * lit, far),
    );
    const pane = this.#seen(quad(-PANE, -PANE, PANE, PANE), clip);
    if (pane.length < 6) return;

    const by = shut(stage, state, room, beyond);
    if (by === "gate" || by === "spent") {
      this.#paint(pane, shade(by === "gate" ? COAL : STONE, lit * 0.8, far));
      if (by === "gate") {
        this.#fill(
          quad(-0.5, -0.5, 0.5, 0.5),
          clip,
          shade(GOLD, lit * 0.85, far),
        );
        this.#fill(quad(-0.4, -0.4, 0.4, 0.4), clip, shade(COAL, lit, far));
      } else {
        // Boarded up.
        for (const v of [-0.46, 0, 0.46]) {
          this.#fill(
            quad(-PANE, v - 0.19, PANE, v + 0.19),
            clip,
            shade([150, 116, 84], lit, far),
          );
        }
        for (const s of [1, -1]) {
          this.#fill(
            [
              at(-0.62, s * -0.7),
              at(-0.42, s * -0.7),
              at(0.62, s * 0.7),
              at(0.42, s * 0.7),
            ],
            clip,
            shade([112, 82, 58], lit, far),
          );
        }
      }
      return;
    }

    // How much of a window this still is: 1 from across the room, 0 with one's head in it.
    const off = Math.abs(
      middle[side.axis] + side.sign * HALF - this.#scene.camera.eye[side.axis],
    );
    const close = deep === 0 ? Math.min(1, off / 1.4) : 1;
    if (deep < DEEP) {
      const step: [number, number, number] = [...middle];
      step[side.axis] += side.sign * HALF * 2;
      this.#room(cross(frame, side), step, pane, deep + 1, far + close);
    } else {
      this.#paint(pane, shade(look(beyond).color, 0.8, far + 1));
    }
    // Glass, where it has to carry somebody.
    if (side.axis === 1) {
      const glass = (side.sign === -1 ? 0.2 : 0.1) * close;
      this.#paint(pane, shade([255, 255, 255], 1, 0, glass));
      this.#fill(
        [at(-0.6, 0.1), at(-0.1, 0.6), at(0.05, 0.6), at(-0.6, -0.05)],
        clip,
        shade([255, 255, 255], 1, 0, glass),
      );
    }

    const bars = barsOn(stage, room, beyond);
    if (bars !== null) {
      // Drawn back into the frame when open, so that what a plate will do can be read off it.
      const down = by === "bars";
      const ink = shade(bars.shut ? VERMILION : TEAL, 0.72 + 0.2 * lit, far);
      const dark = shade(IRON, lit, far);
      for (const u of [-0.5, -0.17, 0.17, 0.5]) {
        for (const s of [1, -1]) {
          const end = down ? 0 : 0.5;
          this.#fill(quad(u - 0.075, s * PANE, u + 0.075, s * end), clip, dark);
          this.#fill(quad(u - 0.05, s * PANE, u + 0.05, s * end), clip, ink);
        }
      }
      if (down) {
        this.#fill(quad(-PANE, -0.1, PANE, 0.1), clip, dark);
        this.#fill(quad(-PANE, -0.07, PANE, 0.07), clip, ink);
      }
    }
  }

  /** The trigram of the room behind a window, on a plaque beside it. */
  #sign(
    beyond: Room,
    at: (u: number, v: number) => Vec,
    clip: readonly number[],
    lit: number,
    deep: number,
  ): void {
    const { color, lines } = look(beyond);
    const quad = (a: number, b: number, c: number, d: number): Vec[] =>
      [[a, b], [c, b], [c, d], [a, d]].map(([u, v]) => at(SPOT + u, SPOT + v));
    this.#fill(quad(-0.44, -0.44, 0.44, 0.44), clip, shade(COAL, lit, deep));
    lines.forEach((whole, i) => {
      const v = (i - 1) * 0.25;
      const ink = shade(color, 0.6 + 0.45 * lit, deep);
      const bars = whole ? [[-0.33, 0.33]] : [[-0.33, -0.06], [0.06, 0.33]];
      for (const [a, b] of bars) {
        this.#fill(quad(a, v - 0.075, b, v + 0.075), clip, ink);
      }
    });
  }

  #contents(
    frame: Frame,
    middle: Vec,
    clip: readonly number[],
    deep: number,
  ): void {
    const { eye } = this.#scene.camera;
    const jobs: { far: number; draw: () => void }[] = [];
    const away = (p: Vec) => Math.hypot(...p.map((c, i) => c - eye[i]));

    for (const { face, thing } of things(this.#scene, frame.room)) {
      const place = onFace(frame, face);
      const at = (p: Vec): Vec => {
        const q = place(p);
        return [q[0] + middle[0], q[1] + middle[1], q[2] + middle[2]];
      };
      for (const { from, to, ink } of thing.boxes) {
        const { min, max } = span(at(from), at(to));
        jobs.push({
          far: away(mid(min, max)),
          draw: () => this.#box(min, max, ink, clip, deep),
        });
      }
      for (const pieces of thing.sheets) {
        const placed = pieces.map(({ points }) => points.map(at));
        const [first] = placed;
        jobs.push({
          far: away(mid(first[0], first[Math.floor(first.length / 2)])),
          draw: () =>
            pieces.forEach(({ ink, alpha }, i) =>
              this.#fill(placed[i], clip, shade(ink, 1, deep, alpha))
            ),
        });
      }
    }

    const spot = this.#watchman(frame);
    if (spot !== null) {
      const p: Vec = [
        spot[0] + middle[0],
        spot[1] + middle[1],
        spot[2] + middle[2],
      ];
      jobs.push({ far: away(p), draw: () => this.#eyeball(p, clip, deep) });
    }

    jobs.sort((a, b) => b.far - a.far);
    for (const job of jobs) job.draw();
  }

  #box(
    min: Vec,
    max: Vec,
    ink: Ink,
    clip: readonly number[],
    deep: number,
  ): void {
    const { eye } = this.#scene.camera;
    for (const { axis, sign } of SIDES) {
      const plane = sign === 1 ? max[axis] : min[axis];
      if ((eye[axis] - plane) * sign <= 0) continue;
      const [i, j] = [(axis + 1) % 3, (axis + 2) % 3];
      const corner = (a: number, b: number): Vec => {
        const p: [number, number, number] = [0, 0, 0];
        p[axis] = plane;
        p[i] = a;
        p[j] = b;
        return p;
      };
      // Its top catches the light, unlike the wall that faces the same way.
      const lit = axis === 1
        ? (sign === 1 ? 1.08 : 0.62)
        : axis === 0
        ? 0.92
        : 0.78;
      this.#fill(
        [
          corner(min[i], min[j]),
          corner(max[i], min[j]),
          corner(max[i], max[j]),
          corner(min[i], max[j]),
        ],
        clip,
        shade(ink, lit, deep),
      );
    }
  }

  /** Where in this room the watchman floats, or `null` when it is somewhere else. */
  #watchman(frame: Frame): Vec | null {
    const { watch, time } = this.#scene;
    if (watch === null) return null;
    const { from, to, part } = watch;
    const bob = Math.sin(time * 2.2) * 0.08;
    const toward = (room: Room, reach: number): Vec => {
      const p: [number, number, number] = [0, bob, 0];
      const side = SIDES.find((side) => behind(frame, side) === room);
      if (side !== undefined) p[side.axis] += side.sign * HALF * reach;
      return p;
    };
    if (frame.room === from && part < 0.5) return toward(to, part * 2);
    if (frame.room === to && part >= 0.5) return toward(from, 2 - part * 2);
    return null;
  }

  /** The watchman: a lantern with one eye, which is always on you. */
  #eyeball(p: Vec, clip: readonly number[], deep: number): void {
    const disc = (r: number, dx: number, dy: number, ink: string, k = 1) => {
      const points = Array.from({ length: 20 }, (_, i): Vec => {
        const t = (i / 20) * Math.PI * 2;
        const [a, b] = [dx + Math.cos(t) * r, dy + Math.sin(t) * r * k];
        return [0, 1, 2].map((n) =>
          p[n] + this.#right[n] * a + this.#up[n] * b
        ) as unknown as Vec;
      });
      this.#fill(points, clip, ink);
    };
    const { time } = this.#scene;
    disc(0.62, 0, 0, shade([255, 150, 60], 1, 0, 0.18));
    disc(0.47, 0, 0, shade(COAL, 1, deep));
    disc(0.43, 0, 0, shade([238, 112, 44], 1, deep));
    disc(0.36, -0.03, 0.04, shade([255, 146, 66], 1, deep));
    const blink = time % 3.4 < 0.12 ? 0.12 : 1;
    disc(0.22, 0, 0.02, shade([255, 255, 255], 1, deep), blink);
    disc(0.1, 0, 0.02, shade(COAL, 0.7, deep), blink);
  }
}

function dot(a: Vec, b: Vec): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function mid(a: Vec, b: Vec): Vec {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
}

/** One convex outline cut to another, turning either way round. */
export function intersect(
  outline: readonly number[],
  clip: readonly number[],
): number[] {
  const turn = area(clip) < 0 ? -1 : 1;
  let points = outline as number[];
  const n = clip.length;
  for (let i = 0; i < n && points.length >= 6; i += 2) {
    const [ax, ay] = [clip[i], clip[i + 1]];
    const [dx, dy] = [clip[(i + 2) % n] - ax, clip[(i + 3) % n] - ay];
    if (dx === 0 && dy === 0) continue;
    const kept: number[] = [];
    let px = points[points.length - 2];
    let py = points[points.length - 1];
    let ps = turn * (dx * (py - ay) - dy * (px - ax));
    for (let k = 0; k < points.length; k += 2) {
      const qx = points[k];
      const qy = points[k + 1];
      const qs = turn * (dx * (qy - ay) - dy * (qx - ax));
      if (ps >= 0 !== qs >= 0) {
        const t = ps / (ps - qs);
        kept.push(px + (qx - px) * t, py + (qy - py) * t);
      }
      if (qs >= 0) kept.push(qx, qy);
      px = qx;
      py = qy;
      ps = qs;
    }
    points = kept;
  }
  return points.length >= 6 ? points : [];
}

function area(outline: readonly number[]): number {
  let sum = 0;
  const n = outline.length;
  for (let i = 0; i < n; i += 2) {
    sum += outline[i] * outline[(i + 3) % n] -
      outline[(i + 2) % n] * outline[i + 1];
  }
  return sum;
}
