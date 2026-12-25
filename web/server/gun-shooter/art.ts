/**
 * 群シューター's picture on its card: the cube you hold, and the one it is about to match.
 *
 * Drawn from the game's own modules — `panels` for the solids, the palette, the operators' signs —
 * so the card is a moment of the game and not a drawing of one. The word along the bottom is a real
 * answer: `run` is asked where it leads, and that is the pose the enemy is drawn in.
 */

import type { Path } from "canvaskit-wasm";

import { COURSES, type Op, run } from "../../client/gun-shooter/groups.ts";
import { OP_SHAPES } from "../../client/gun-shooter/op-icon.ts";
import {
  BLUE,
  GREEN,
  GROUNDS,
  INK,
  PAPER,
  RED,
  WHITE,
  YELLOW,
} from "../../client/gun-shooter/palette.ts";
import { outlineWidth, panels } from "../../client/gun-shooter/solid.ts";
import type { Art, Pen } from "../og/card.ts";

const course = COURSES.S4;

/** From the piece to the enemy, first pressed first. */
const WORD: readonly Op[] = ["right", "up", "cw"];

type Point = readonly [number, number];

/** The picture — `og/mod.ts` files it under `"gun-shooter"`. */
export const art: Art = {
  background: GROUNDS[1].ground,
  bar: [RED, BLUE, YELLOW, GREEN, INK],
  ink: { eyebrow: INK, title: INK, muted: INK, rule: GROUNDS[1].line },
  draw(pen, box) {
    const s = Math.min(box.width, box.height);
    const enemy: Point = [box.x + box.width * 0.68, box.y + box.height * 0.32];
    const me: Point = [box.x + box.width * 0.33, box.y + box.height * 0.54];

    star(pen, enemy, s * 0.29);
    beam(pen, me, enemy, s * 0.06);
    plated(pen, enemy, s * 0.13, run(course, 0, WORD));
    plated(pen, me, s * 0.19, 0);

    const key = s * 0.125;
    WORD.forEach((op, i) =>
      sign(
        pen,
        op,
        [
          me[0] + (i - (WORD.length - 1) / 2) * key * 1.2,
          box.y + box.height * 0.905,
        ],
        key,
      )
    );
  },
};

/** A solid on its plate. */
function plated(pen: Pen, [x, y]: Point, r: number, pose: number): void {
  const { ck, canvas } = pen;
  const paint = new ck.Paint();
  paint.setAntiAlias(true);
  paint.setColor(ck.parseColorString(INK));
  canvas.drawCircle(x + r * 0.12, y + r * 0.16, r * 1.36, paint);
  canvas.drawCircle(x, y, r * 1.4, paint);
  paint.setColor(ck.parseColorString(PAPER));
  canvas.drawCircle(x, y, r * 1.32, paint);
  paint.delete();
  for (const panel of panels(course, course.elements[pose], x, y, r)) {
    shape(pen, [panel.outline], panel.ink, outlineWidth(r));
    shape(pen, panel.mark, panel.markInk, 0);
  }
}

/** The hit, behind the enemy. */
function star(pen: Pen, [x, y]: Point, r: number): void {
  const points = Array.from({ length: 24 }, (_, i): Point => {
    const a = (i / 24) * Math.PI * 2 + 0.1;
    const k = i % 2 === 0 ? 0.88 + 0.12 * Math.cos(i * 2.3) : 0.6;
    return [x + Math.cos(a) * r * k, y + Math.sin(a) * r * k];
  });
  shape(pen, [points], WHITE, 5);
}

function beam(pen: Pen, a: Point, b: Point, w: number): void {
  const t = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const [nx, ny] = [-Math.sin(t) * w, Math.cos(t) * w];
  shape(
    pen,
    [[
      [a[0] + nx * 0.4, a[1] + ny * 0.4],
      [b[0] + nx, b[1] + ny],
      [b[0] - nx, b[1] - ny],
      [a[0] - nx * 0.4, a[1] - ny * 0.4],
    ]],
    WHITE,
    5,
  );
}

function sign(pen: Pen, op: Op, [x, y]: Point, size: number): void {
  const h = size / 2;
  shape(
    pen,
    [[[x - h, y - h], [x + h, y - h], [x + h, y + h], [x - h, y + h]]],
    op === "cw" || op === "ccw" ? RED : BLUE,
    5,
  );
  shape(
    pen,
    [OP_SHAPES[op].map((
      [a, b],
    ): Point => [x + a * h * 0.66, y + b * h * 0.66])],
    WHITE,
    0,
  );
}

/** Outlines filled together — where two overlap is a hole — and lined in ink if `line` is not 0. */
function shape(
  pen: Pen,
  outlines: readonly (readonly Point[])[],
  color: string,
  line: number,
): void {
  if (outlines.length === 0) return;
  const { ck, canvas } = pen;
  const d = outlines.map((o) =>
    `M${o.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")}Z`
  ).join("");
  const path: Path | null = ck.Path.MakeFromSVGString(d);
  if (path === null) return;
  path.setFillType(ck.FillType.EvenOdd);
  const paint = new ck.Paint();
  paint.setAntiAlias(true);
  paint.setColor(ck.parseColorString(color));
  canvas.drawPath(path, paint);
  if (line > 0) {
    paint.setStyle(ck.PaintStyle.Stroke);
    paint.setStrokeWidth(line);
    paint.setStrokeJoin(ck.StrokeJoin.Round);
    paint.setColor(ck.parseColorString(INK));
    canvas.drawPath(path, paint);
  }
  paint.delete();
  path.delete();
}
