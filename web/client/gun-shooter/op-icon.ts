/**
 * The six operators' signs, as one outline each.
 *
 * Drawn rather than typed, since `↺` is a different shape in every font and missing from some. The
 * pad's keys use them as SVG paths and the field draws the same points on the canvas.
 */

import type { Op } from "./groups.ts";

type Point = readonly [number, number];

/** Pointing up, in a square from -1 to 1, `y` down. */
const ARROW: readonly Point[] = [
  [0, -0.8],
  [0.76, 0],
  [0.29, 0],
  [0.29, 0.78],
  [-0.29, 0.78],
  [-0.29, 0],
  [-0.76, 0],
];

/** Most of a ring, going clockwise, with a head on its end. */
const CURL: readonly Point[] = (() => {
  const start = -Math.PI * 1.02;
  const end = Math.PI * 0.42;
  const arc = (r: number, from: number, to: number): Point[] =>
    Array.from({ length: 15 }, (_, i) => {
      const a = from + ((to - from) * i) / 14;
      return [Math.cos(a) * r, Math.sin(a) * r];
    });
  const at = (r: number, a: number): Point => [
    Math.cos(a) * r,
    Math.sin(a) * r,
  ];
  return [
    ...arc(0.86, start, end),
    at(1.2, end),
    at(0.66, end + 0.95),
    at(0.12, end),
    ...arc(0.44, end, start),
  ];
})();

const spun = (points: readonly Point[], quarter: number): Point[] =>
  points.map(([x, y]) =>
    quarter === 1 ? [-y, x] : quarter === 2 ? [-x, -y] : [y, -x]
  );

/** Each sign's outline. */
export const OP_SHAPES: Readonly<Record<Op, readonly Point[]>> = {
  up: ARROW,
  right: spun(ARROW, 1),
  down: spun(ARROW, 2),
  left: spun(ARROW, 3),
  cw: CURL,
  ccw: CURL.map(([x, y]) => [-x, y]),
};

/** The same as SVG path data, for a view box of `-1.2 -1.2 2.4 2.4`. */
export const OP_PATHS: Readonly<Record<Op, string>> = Object.fromEntries(
  Object.entries(OP_SHAPES).map(([op, points]) => [
    op,
    `M${points.map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`).join("L")}Z`,
  ]),
) as Record<Op, string>;
