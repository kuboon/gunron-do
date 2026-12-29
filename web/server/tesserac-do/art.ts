/**
 * テセラク道's picture on its card: the room everyone starts in, turned over, with the gate the
 * right way up at last.
 *
 * It is what the game itself would draw from there — the same `draw`, with Skia behind it.
 */

import { standing } from "../../client/tesserac-do/hypercube.ts";
import { room } from "../../client/tesserac-do/rooms.ts";
import { begin } from "../../client/tesserac-do/rules.ts";
import { STAGES } from "../../client/tesserac-do/stages.ts";
import { draw } from "../../client/tesserac-do/view.ts";
import type { Art } from "../og/card.ts";

const INK = "#fbf8ef";

/** The picture — `og/mod.ts` files it under `"tesserac-do"`. */
export const art: Art = {
  background: "#1d2230",
  bar: ["#e2e8f0", "#e25846", "#f6c83e", "#549c52", "#3e74d0", "#b07cd6"],
  ink: { eyebrow: INK, title: INK, muted: INK, rule: "#4a5068" },
  draw({ ck, canvas }, box) {
    const stage = STAGES[1];
    const [here, overhead] = [room("天"), room("水")];
    const paint = new ck.Paint();
    paint.setAntiAlias(true);
    canvas.save();
    canvas.clipRect(
      ck.XYWHRect(box.x, box.y, box.width, box.height),
      ck.ClipOp.Intersect,
      true,
    );
    canvas.translate(box.x, box.y);
    draw(
      {
        stage,
        state: { ...begin(stage), room: here, overhead, keys: 1 },
        frame: standing(here, overhead),
        camera: { eye: [-1.75, -0.8, 1.75], yaw: 0.76, pitch: -0.24 },
        time: 0.5,
        watch: null,
        hint: null,
      },
      box,
      (outline, ink) => {
        let d = "M";
        for (let i = 0; i < outline.length; i += 2) {
          d += `${i === 0 ? "" : "L"}${outline[i].toFixed(2)} ${
            outline[i + 1].toFixed(2)
          }`;
        }
        const path = ck.Path.MakeFromSVGString(`${d}Z`);
        if (path === null) return;
        paint.setColor(ck.parseColorString(ink));
        canvas.drawPath(path, paint);
        path.delete();
      },
    );
    canvas.restore();
    paint.delete();
  },
};
