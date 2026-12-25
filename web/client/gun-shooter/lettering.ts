/**
 * The game's own lettering: its numerals and its name, as strokes on a grid.
 *
 * The site loads no web font and a phone has no heavy Japanese face to count on, so the two things
 * this screen says loudest — a number, and what the game is called — are drawn rather than set. A
 * glyph is a few centre lines given one even, square-ended stroke. The numerals are drawn on the
 * canvas; the name is handed to the page as the `d` of an SVG path.
 */

/** A drawing instruction: a move, a line, or part of a circle, `[cx, cy, r, from, to]`. */
type Mark =
  | readonly ["M", number, number]
  | readonly ["L", number, number]
  | readonly ["O", number, number, number, number, number];

const { PI } = Math;

/** Each glyph 1 tall, its strokes centred on these lines, and how far to the next one. */
const GLYPHS: Readonly<Record<string, readonly [number, readonly Mark[]]>> = {
  "0": [0.72, [
    ["O", 0.31, 0.31, 0.21, PI, 2 * PI],
    ["L", 0.52, 0.69],
    ["O", 0.31, 0.69, 0.21, 0, PI],
    ["L", 0.1, 0.31],
    ["L", 0.1, 0.29],
  ]],
  "1": [0.5, [["M", 0.03, 0.27], ["L", 0.28, 0.12], ["L", 0.28, 1]]],
  "2": [0.7, [
    ["O", 0.3, 0.31, 0.2, PI, 2 * PI],
    ["L", 0.5, 0.38],
    ["L", 0.14, 0.9],
    ["L", 0.62, 0.9],
  ]],
  "3": [0.7, [
    ["O", 0.29, 0.295, 0.195, 1.05 * PI, 2.5 * PI],
    ["M", 0.29, 0.49],
    ["O", 0.29, 0.695, 0.205, 1.5 * PI, 2.95 * PI],
  ]],
  "4": [0.72, [
    ["M", 0.44, 1],
    ["L", 0.44, 0.13],
    ["L", 0.1, 0.7],
    ["L", 0.67, 0.7],
  ]],
  "5": [0.7, [
    ["M", 0.56, 0.1],
    ["L", 0.15, 0.1],
    ["L", 0.13, 0.48],
    ["O", 0.29, 0.66, 0.24, 1.27 * PI, 2.8 * PI],
  ]],
  "6": [0.72, [
    ["M", 0.47, 0.06],
    ["L", 0.13, 0.57],
    ["O", 0.31, 0.68, 0.22, 1.17 * PI, 3.2 * PI],
  ]],
  "7": [0.66, [["M", 0, 0.1], ["L", 0.5, 0.1], ["L", 0.18, 1]]],
  "8": [0.72, [
    ["M", 0.49, 0.28],
    ["O", 0.31, 0.28, 0.18, 0, 2.05 * PI],
    ["M", 0.52, 0.69],
    ["O", 0.31, 0.69, 0.21, 0, 2.05 * PI],
  ]],
  "9": [0.72, [
    ["M", 0.15, 0.94],
    ["L", 0.49, 0.43],
    ["O", 0.31, 0.32, 0.22, 0.17 * PI, 2.2 * PI],
  ]],
  ",": [0.3, [["M", 0.14, 0.86], ["L", 0.05, 1.12]]],
  ".": [0.28, [["M", 0.1, 0.8], ["L", 0.1, 1]]],
  "×": [0.62, [
    ["M", 0.05, 0.4],
    ["L", 0.47, 0.88],
    ["M", 0.47, 0.4],
    ["L", 0.05, 0.88],
  ]],
  "+": [0.64, [
    ["M", 0.04, 0.6],
    ["L", 0.52, 0.6],
    ["M", 0.28, 0.36],
    ["L", 0.28, 0.84],
  ]],
  "-": [0.58, [["M", 0.05, 0.6], ["L", 0.45, 0.6]]],
};

/** How thick a numeral's stroke is, against its height. */
export const WEIGHT = 0.2;

type Point = readonly [number, number];

/** Each glyph's strokes as plain points, its arcs sampled: the canvas and SVG both take those. */
const STROKES: Readonly<Record<string, readonly (readonly Point[])[]>> = Object
  .fromEntries(
    Object.entries(GLYPHS).map(([ch, [, marks]]) => {
      const strokes: Point[][] = [];
      for (const m of marks) {
        if (m[0] === "M") strokes.push([[m[1], m[2]]]);
        else if (m[0] === "L") strokes.at(-1)!.push([m[1], m[2]]);
        else {
          // A glyph that opens on an arc starts there.
          if (strokes.length === 0) strokes.push([]);
          const [, cx, cy, r, from, to] = m;
          const n = Math.ceil(Math.abs(to - from) * 6);
          for (let i = 0; i <= n; i++) {
            const a = from + ((to - from) * i) / n;
            strokes.at(-1)!.push([
              cx + r * Math.cos(a),
              cy + r * Math.sin(a),
            ]);
          }
        }
      }
      return [ch, strokes];
    }),
  );

/** How wide a number is, `size` tall. */
export function numberWidth(text: string, size: number): number {
  let w = 0;
  for (const ch of text) w += (GLYPHS[ch]?.[0] ?? 0.4) * size;
  return w - 0.1 * size;
}

/**
 * Draws a number.
 *
 * @param ctx What to draw on
 * @param text Digits, and `, . × + -`
 * @param x Where it goes: its left, middle or right, by `align`
 * @param y Its top
 * @param size How tall
 * @param ink Its colour
 * @param align Which part of it is at `x`
 * @param halo An outline behind it, for a number over a busy field
 */
export function drawNumber(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  ink: string,
  align: "left" | "center" | "right" = "left",
  halo?: string,
): void {
  const width = numberWidth(text, size);
  const left = align === "left" ? x : align === "right" ? x - width : x -
    width / 2;
  ctx.save();
  ctx.translate(left, y);
  ctx.scale(size, size);
  ctx.beginPath();
  let at = 0;
  for (const ch of text) {
    for (const stroke of STROKES[ch] ?? []) {
      stroke.forEach(([px, py], i) =>
        i === 0 ? ctx.moveTo(at + px, py) : ctx.lineTo(at + px, py)
      );
    }
    at += GLYPHS[ch]?.[0] ?? 0.4;
  }
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
  ctx.miterLimit = 3;
  if (halo !== undefined) {
    ctx.strokeStyle = halo;
    ctx.lineWidth = WEIGHT + 0.2;
    ctx.lineCap = "square";
    ctx.lineJoin = "round";
    ctx.stroke();
    ctx.lineCap = "butt";
    ctx.lineJoin = "miter";
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = WEIGHT;
  ctx.stroke();
  ctx.restore();
}

/**
 * A number as SVG path data, one unit tall, to be stroked `WEIGHT` wide.
 *
 * @param text Digits, and `, . × + -`
 */
export function numberPath(text: string): string {
  let at = 0;
  let d = "";
  for (const ch of text) {
    for (const stroke of STROKES[ch] ?? []) {
      d += stroke.map(([x, y], i) =>
        `${i === 0 ? "M" : "L"}${(at + x).toFixed(3)} ${y.toFixed(3)}`
      ).join("");
    }
    at += GLYPHS[ch]?.[0] ?? 0.4;
  }
  return d;
}

/** 群シューター, a glyph to a 10-unit square, one polyline to a stroke. */
const NAME: readonly (readonly (readonly (readonly [number, number])[])[])[] = [
  // 群, taller than the rest: it has thirteen strokes to fit, and it is the point.
  [
    [[0.6, -1.7], [5, -1.7], [5, 2.2], [0.6, 2.2]],
    [[-0.5, 0.25], [6.2, 0.25]],
    [[2.7, -1.7], [2.5, 2.2], [1.8, 4.6], [-0.2, 7.8]],
    [[2.2, 4.8], [5.3, 4.8], [5.3, 9.4], [2.2, 9.4], [2.2, 4.2]],
    [[7.9, -2.6], [8.8, -0.8]],
    [[12, -2.6], [11.1, -0.8]],
    [[7.2, 0.1], [12.7, 0.1]],
    [[7.4, 2.8], [12.5, 2.8]],
    [[6.8, 5.6], [13.1, 5.6]],
    [[9.95, 0.1], [9.95, 10]],
  ],
  // シ
  [
    [[1, 1.1], [3.7, 2.5]],
    [[0.3, 4], [3, 5.4]],
    [[0.7, 8.9], [4.6, 8.1], [7.4, 5.9], [9.2, 2.6]],
  ],
  // ュ
  [[[1.6, 5.2], [6, 5.2], [5.6, 9.1]], [[0.3, 9.1], [7.9, 9.1]]],
  // ー
  [[[0.3, 5.1], [9.2, 5.1]]],
  // タ
  [
    [[4.2, 0.2], [3, 2.6], [0.5, 5.2]],
    [[3.2, 2], [8.7, 2], [7.6, 5.6], [5.2, 8.2], [1.8, 9.9]],
    [[3.2, 4.4], [7.2, 7]],
  ],
  // ー
  [[[0.3, 5.1], [9.2, 5.1]]],
];

/** How wide each glyph of the name is set. */
const NAME_WIDTHS = [14.4, 10.2, 8.8, 10.2, 9.7, 9.4];

/** The name as an SVG path to be stroked, and the view box it sits in. */
export const LOGO = ((): { d: string; viewBox: string; stroke: number } => {
  let at = 0;
  let d = "";
  NAME.forEach((glyph, i) => {
    for (const stroke of glyph) {
      d += stroke.map(([x, y], j) =>
        `${j === 0 ? "M" : "L"}${(at + x).toFixed(2)} ${y}`
      ).join("");
    }
    at += NAME_WIDTHS[i];
  });
  return { d, viewBox: `-1 -3.2 ${(at + 1).toFixed(1)} 14`, stroke: 1.25 };
})();
