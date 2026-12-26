/**
 * The card a posted score carries — the template, not the picture.
 *
 * The site is static, so a card with somebody's score on it is drawn by og.kbn.one from the SVG
 * here; `server/tetra-do/share.ts` says how that works and why there are two shapes. This one is
 * the result sheet on the game's own ground, with the solids either side of it.
 *
 * The wide card is cut to the square in its middle in some places, so the sheet stays inside that
 * square and only the solids are outside it. The drawing is resvg's: attributes only, and one
 * family at one weight, which the service fetches.
 */

import {
  type Course,
  COURSES,
  type Op,
  run,
} from "../../client/gun-shooter/groups.ts";
import { LOGO } from "../../client/gun-shooter/lettering.ts";
import { GROUNDS, INK, PAPER, RED } from "../../client/gun-shooter/palette.ts";
import { outlineWidth, panels } from "../../client/gun-shooter/solid.ts";
import { findGame } from "../../client/games.ts";
import { routes } from "../../client/routes.ts";
import { SITE_NAME, siteUrl } from "../og/mod.ts";

const FAMILY = "Noto Sans JP";
const WEIGHT = 900;

/** What the `{{…}}` holes are called — `client/gun-shooter/share.ts` fills them — and their defaults. */
const VARS: Readonly<Record<string, string>> = {
  course: COURSES.S4.shape,
  rank: "入門",
  score: "0",
  kills: "0",
  chain: "0",
};

/**
 * The template, as the service reads it.
 *
 * `player` is what X plays in the post, and `url` is where a person is sent: the same replay, so
 * both show the round the picture is of. They have to be absolute; a build that was not told where
 * it deploys leaves them out. `rec` is not among `VARS`, because only those go on to the picture's
 * address and the picture has no use for it.
 *
 * @returns The template JSON
 */
export function shareTemplate(): string {
  const replay = siteUrl
    ? `${
      new URL(routes.gunShooterPlayer.href(), siteUrl.origin).href
    }?rec={{rec}}`
    : null;
  return `${
    JSON.stringify(
      {
        vars: VARS,
        fonts: [`${FAMILY}:${WEIGHT}`],
        ...(replay === null ? {} : {
          url: replay,
          // The size X's own examples use; a larger one can fall back to a plain picture.
          player: { url: replay, width: 480, height: 480 },
        }),
        og: {
          site_name: SITE_NAME,
          type: "website",
          title: "群シューター {{course}} — {{score}} 点、{{rank}}",
          description: findGame("gun-shooter")!.description,
        },
        images: [wideCard(), squareCard()],
      },
      null,
      2,
    )
  }\n`;
}

/** 1200 × 630: the sheet in the middle square, a solid either side. */
function wideCard(): string {
  return card(1200, 630, [
    solid(COURSES.S4, [], 158, 200, 98),
    solid(COURSES.A4, ["cw"], 1042, 200, 98),
    solid(COURSES.D4, ["cw"], 158, 470, 78),
    solid(COURSES.S4, ["right", "up"], 1042, 470, 78),
    sheet(335, 34, 530, 550, 1),
  ]);
}

/** 1200 × 1200: the sheet alone, as large as it goes. */
function squareCard(): string {
  return card(1200, 1200, [sheet(76, 54, 1030, 1070, 1.94)]);
}

function card(width: number, height: number, parts: readonly string[]): string {
  const { ground, line } = GROUNDS[1];
  // The field's own chevrons, coming down.
  const step = 130;
  const chevrons: string[] = [];
  for (let x = 158; x < width; x += 294.67) {
    for (let y = 10; y < height; y += step) {
      chevrons.push(`M${n(x - 62)} ${y}l62 34l62 -34v22l-62 34l-62 -34z`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FAMILY}" font-weight="${WEIGHT}">
  <rect width="${width}" height="${height}" fill="${ground}"/>
  <path d="${chevrons.join("")}" fill="${line}"/>
${parts.join("\n")}
</svg>
`;
}

/**
 * The result: the game's name, the course, the grade, the score.
 *
 * @param x Its left edge
 * @param y Its top edge
 * @param w
 * @param h
 * @param k How large everything on it is
 */
function sheet(x: number, y: number, w: number, h: number, k: number): string {
  const mid = n(x + w / 2);
  const at = (v: number) => n(y + v * k);
  const text = (v: number, size: number, content: string, color = INK) =>
    `    <text x="${mid}" y="${at(v)}" font-size="${
      n(size * k)
    }" fill="${color}">${content}</text>`;
  const [, , lw, lh] = LOGO.viewBox.split(" ").map(Number);
  const scale = (330 * k) / lw;
  const [lx, ly] = [x + (w - lw * scale) / 2, y + 40 * k];
  const [ox, oy] = LOGO.viewBox.split(" ").map(Number);
  const rule = (v: number) => `M${n(x + 45 * k)} ${at(v)}H${n(x + w - 45 * k)}`;
  return `  <rect x="${n(x + 12 * k)}" y="${
    n(y + 12 * k)
  }" width="${w}" height="${h}" rx="${n(24 * k)}" fill="${INK}"/>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${
    n(24 * k)
  }" fill="${PAPER}" stroke="${INK}" stroke-width="${n(6 * k)}"/>
  <path transform="translate(${n(lx)} ${n(ly)}) scale(${
    scale.toFixed(4)
  }) translate(${n(-ox)} ${
    n(-oy)
  })" d="${LOGO.d}" fill="none" stroke="${INK}" stroke-width="${LOGO.stroke}"/>
  <path d="${rule(446)}" stroke="${INK}" stroke-width="${n(4 * k)}"/>
  <g text-anchor="middle">
${text(62 + (lh * scale) / k + 24, 30, "{{course}}")}
${text(295, 112, "{{rank}}")}
${text(412, 100, "{{score}}", RED)}
${text(500, 30, "撃破 {{kills}}・最長コンボ {{chain}}")}
  </g>`;
}

/** A solid on its plate, as the field draws it. */
function solid(
  course: Course,
  word: readonly Op[],
  x: number,
  y: number,
  r: number,
): string {
  const plate = r * 1.3;
  const line = (points: readonly (readonly [number, number])[]) =>
    `M${points.map(([a, b]) => `${n(a)} ${n(b)}`).join("L")}Z`;
  const faces = panels(course, course.elements[run(course, 0, word)], x, y, r)
    .map((panel) =>
      `  <path d="${
        line(panel.outline)
      }" fill="${panel.ink}" stroke="${INK}" stroke-width="${
        n(outlineWidth(r))
      }" stroke-linejoin="round"/>
  <path d="${
        panel.mark.map(line).join("")
      }" fill="${panel.markInk}" fill-rule="evenodd"/>`
    );
  return `  <circle cx="${n(x + 9)}" cy="${n(y + 11)}" r="${
    n(plate)
  }" fill="${INK}"/>
  <circle cx="${x}" cy="${y}" r="${
    n(plate)
  }" fill="${PAPER}" stroke="${INK}" stroke-width="5"/>
${faces.join("\n")}`;
}

/** A coordinate, to one decimal place. */
function n(value: number): string {
  return String(Math.round(value * 10) / 10);
}
