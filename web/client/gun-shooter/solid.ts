/**
 * How a solid is drawn: flat inks, an ink outline, and dots for shade — on a 2D canvas.
 *
 * Every solid here is convex, so a face either looks at the viewer or is hidden, and drawing the
 * ones that look is drawing the solid: no depth buffer, and no 3D library. The player's piece and
 * an enemy go through the same function with the same camera, which is the whole legibility of the
 * game — the same pose is the same picture.
 */

import type { Course, CourseId, Face } from "./groups.ts";
import { FACE_INKS, INK, markInk, PAPER } from "./palette.ts";
import {
  axisAngle,
  cross,
  dot,
  mul,
  normalize,
  type Quat,
  rotate,
  type Vec3,
} from "./quat.ts";

/** Where each course's solid is seen from: enough off square that it reads as solid. */
const CAMERA: Readonly<Record<CourseId, Quat>> = {
  D4: mul(axisAngle([1, 0, 0], 0.3), axisAngle([0, 1, 0], -0.32)),
  A4: [0, 0, 0, 1],
  S4: mul(axisAngle([1, 0, 0], 0.5), axisAngle([0, 1, 0], -0.6)),
};

/** Drawn at the same radius the three do not look the same size; this evens them out. */
const FIT: Readonly<Record<CourseId, number>> = { D4: 1.02, A4: 1.32, S4: 1.1 };

/** Where the light comes from: over the viewer's left shoulder. */
const LIGHT = normalize([-0.3, 0.62, 0.85]);

/** How strongly near things loom. */
const LENS = 0.16;

type Point = readonly [number, number];

const circle = (r: number, x = 0, y = 0, n = 20): Point[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [x + r * Math.cos(a), y + r * Math.sin(a)];
  });
const turned = (points: readonly Point[], a: number): Point[] =>
  points.map(([x, y]) => [
    x * Math.cos(a) - y * Math.sin(a),
    x * Math.sin(a) + y * Math.cos(a),
  ]);
const square = (r: number): Point[] => [[-r, -r], [r, -r], [r, r], [-r, r]];
const triangle = (r: number): Point[] =>
  [0, 1, 2].map((i) => {
    const a = Math.PI / 2 + (i * Math.PI * 2) / 3;
    return [r * Math.cos(a), r * Math.sin(a)];
  });
const plus = (r: number, w: number): Point[] => [
  [-w, -r],
  [w, -r],
  [w, -w],
  [r, -w],
  [r, w],
  [w, w],
  [w, r],
  [-w, r],
  [-w, w],
  [-r, w],
  [-r, -w],
  [-w, -w],
];
const arrow: Point[] = [
  [0, 0.8],
  [0.68, 0.08],
  [0.27, 0.08],
  [0.27, -0.72],
  [-0.27, -0.72],
  [-0.27, 0.08],
  [-0.68, 0.08],
];

/**
 * What is printed on each face, in units of the circle that fits inside it; more than one outline
 * leaves a hole where they overlap.
 *
 * Each mark but the tile's arrow looks the same whichever of its corners the face stands on. They
 * are there for eyes that do not tell the inks apart, and must not say anything the inks do not.
 */
const MARKS: Readonly<Record<CourseId, readonly (readonly Point[][])[]>> = {
  D4: [[arrow], [arrow]],
  A4: [
    [circle(0.42)],
    [triangle(0.62)],
    [circle(0.52), circle(0.27)],
    turnedDots(3),
  ],
  S4: [
    [circle(0.42)],
    [circle(0.5), circle(0.26)],
    [plus(0.5, 0.17)],
    [square(0.36)],
    [turned(plus(0.52, 0.16), Math.PI / 4)],
    turnedDots(4),
  ],
};

function turnedDots(n: number): Point[][] {
  return Array.from({ length: n }, (_, i) => {
    const a = Math.PI / 2 + ((i + (n === 4 ? 0.5 : 0)) * Math.PI * 2) / n;
    return circle(0.17, 0.42 * Math.cos(a), 0.42 * Math.sin(a), 12);
  });
}

/** A face with what drawing it needs worked out: its middle, and a pair of axes lying in it. */
interface Ready {
  points: readonly Vec3[];
  normal: Vec3;
  ink: string;
  /** The mark's outlines, laid on the face in the solid's own space. */
  mark: readonly (readonly Vec3[])[];
}

const kits = new Map<CourseId, readonly Ready[]>();

function kit(course: Course): readonly Ready[] {
  let faces = kits.get(course.id);
  if (faces === undefined) {
    faces = course.faces.map((face) => prepare(course.id, face));
    kits.set(course.id, faces);
  }
  return faces;
}

function prepare(id: CourseId, face: Face): Ready {
  const { points, normal, color } = face;
  if (color === null) return { points, normal, ink: PAPER, mark: [] };
  const n = points.length;
  const middle = points.reduce<Vec3>(
    (s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n],
    [0, 0, 0],
  );
  // "Up" on the tile is the solid's own up, so the arrows on its two sides agree. On the others it
  // is towards a corner of the face — or an edge of the square — and which one does not matter.
  const to = id === "D4" ? [0, 1, 0] as Vec3 : normalize(
    id === "A4" ? minus(points[0], middle) : minus(
      points[1],
      points[0],
    ),
  );
  const right = cross(to, normal);
  const edge = minus(points[1], points[0]);
  const toEdge = minus(points[0], middle);
  const along = dot(toEdge, normalize(edge));
  const inside = Math.sqrt(Math.max(0, dot(toEdge, toEdge) - along * along));
  return {
    points,
    normal,
    ink: FACE_INKS[id][color],
    mark: MARKS[id][color].map((outline) =>
      outline.map(([a, b]): Vec3 => [
        middle[0] + inside * (a * right[0] + b * to[0]),
        middle[1] + inside * (a * right[1] + b * to[1]),
        middle[2] + inside * (a * right[2] + b * to[2]),
      ])
    ),
  };
}

function minus(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

/** Dots of ink on nothing, at two weights, for shade. Made once for each canvas density. */
export class Halftone {
  readonly #light: CanvasPattern | null;
  readonly #heavy: CanvasPattern | null;

  constructor(ctx: CanvasRenderingContext2D, density: number) {
    this.#light = dots(ctx, density, 4.4, 0.95);
    this.#heavy = dots(ctx, density, 4.4, 1.45);
  }

  /** @param amount 0 for none, 1 for light, 2 for heavy */
  fill(amount: number): CanvasPattern | null {
    return amount <= 0 ? null : amount === 1 ? this.#light : this.#heavy;
  }
}

function dots(
  ctx: CanvasRenderingContext2D,
  density: number,
  cell: number,
  radius: number,
): CanvasPattern | null {
  const size = Math.max(4, Math.round(cell * density));
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const c = canvas.getContext("2d")!;
  c.fillStyle = INK;
  const r = (radius * size) / cell;
  // One in the middle and a quarter at each corner: rows of dots at 45°, as a printer screens them.
  for (
    const [x, y] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]] as const
  ) {
    c.beginPath();
    c.arc(x * size, y * size, r, 0, Math.PI * 2);
    c.fill();
  }
  const pattern = ctx.createPattern(canvas, "repeat");
  const k = 1 / density;
  pattern?.setTransform({ a: k, b: 0, c: 0, d: k, e: 0, f: 0 });
  return pattern;
}

/** A face as it is seen: flat, on the page. */
export interface Panel {
  outline: readonly Point[];
  ink: string;
  mark: readonly (readonly Point[])[];
  markInk: string;
  /** 0 in the light, 2 in the dark. */
  shade: 0 | 1 | 2;
}

/**
 * The faces of a solid that look this way.
 *
 * @param course Which solid
 * @param pose How it is turned — an element, or anything between two while it moves
 * @param x Its middle
 * @param y
 * @param r Its radius
 */
export function panels(
  course: Course,
  pose: Quat,
  x: number,
  y: number,
  r: number,
): Panel[] {
  const view = mul(CAMERA[course.id], pose);
  const at = lens(view, r * FIT[course.id], x, y);
  const out: Panel[] = [];
  for (const face of kit(course)) {
    const outline = face.points.map(at);
    if (!facing(outline)) continue;
    const lit = dot(rotate(view, face.normal), LIGHT);
    out.push({
      outline,
      ink: face.ink,
      mark: face.mark.map((line) => line.map(at)),
      markInk: markInk(face.ink),
      shade: lit > 0.48 ? 0 : lit > 0.3 ? 1 : 2,
    });
  }
  return out;
}

/** From the solid's space to the page. */
function lens(
  view: Quat,
  size: number,
  x: number,
  y: number,
): (p: Vec3) => Point {
  return (p) => {
    const [u, v, w] = rotate(view, p);
    const k = size / (1 - w * LENS);
    return [x + u * k, y - v * k];
  };
}

/** How heavy a solid's outline is, for its radius. */
export const outlineWidth = (r: number) => Math.max(1.5, r * 0.065);

/**
 * Draws a solid. The parameters are `panels`' own.
 *
 * @param ctx What to draw on
 * @param tone The dots its shade is printed in
 */
export function drawSolid(
  ctx: CanvasRenderingContext2D,
  course: Course,
  pose: Quat,
  x: number,
  y: number,
  r: number,
  tone: Halftone,
): void {
  ctx.lineJoin = "round";
  for (const panel of panels(course, pose, x, y, r)) {
    trace(ctx, panel.outline);
    ctx.fillStyle = panel.ink;
    ctx.fill();
    const shade = tone.fill(panel.shade);
    if (shade !== null) {
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = shade;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (panel.mark.length > 0) {
      ctx.beginPath();
      for (const line of panel.mark) subpath(ctx, line);
      ctx.fillStyle = panel.markInk;
      ctx.fill("evenodd");
    }
    trace(ctx, panel.outline);
    ctx.strokeStyle = INK;
    ctx.lineWidth = outlineWidth(r);
    ctx.stroke();
  }
}

/** A piece of a solid that has been shot: one face, loose. */
export interface Shard {
  points: Point[];
  ink: string;
  /** Its middle, from the solid's. */
  x: number;
  y: number;
}

/** The faces of a solid as it stands, as loose pieces about their own middles. */
export function shatter(course: Course, pose: Quat, r: number): Shard[] {
  const at = lens(mul(CAMERA[course.id], pose), r * FIT[course.id], 0, 0);
  return kit(course).filter((f) => f.ink !== PAPER).map((face) => {
    const points = face.points.map(at);
    const x = points.reduce((s, p) => s + p[0], 0) / points.length;
    const y = points.reduce((s, p) => s + p[1], 0) / points.length;
    return {
      points: points.map(([a, b]): Point => [a - x, b - y]),
      ink: face.ink,
      x,
      y,
    };
  });
}

/** Whether a face's outline, as drawn, looks this way: the canvas's `y` goes down, so clockwise. */
function facing(p: readonly Point[]): boolean {
  let area = 0;
  for (let i = 0; i < p.length; i++) {
    const [ax, ay] = p[i];
    const [bx, by] = p[(i + 1) % p.length];
    area += ax * by - bx * ay;
  }
  return area < 0;
}

function subpath(ctx: CanvasRenderingContext2D, p: readonly Point[]): void {
  p.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
  ctx.closePath();
}

/** Makes a closed outline the current path. */
export function trace(
  ctx: CanvasRenderingContext2D,
  p: readonly Point[],
): void {
  ctx.beginPath();
  subpath(ctx, p);
}
