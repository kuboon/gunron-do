import {
  behind,
  cross,
  handedness,
  opposite,
  ROOMS,
  type Side,
  SIDES,
  standing,
} from "./hypercube.ts";
import { HIGH, slots, spot, squared, unfold, WIDE } from "./net.ts";

function same(a: unknown, b: unknown, what: string): void {
  const [p, q] = [JSON.stringify(a), JSON.stringify(b)];
  if (p !== q) throw new Error(`${what}: ${p} is not ${q}`);
}

const AROUND = SIDES.filter((side) => side.axis !== 1);
const AHEAD: Side = { axis: 2, sign: -1 };

/** Every position, looking each of the four ways. */
function* views() {
  for (const room of ROOMS) {
    for (const overhead of ROOMS) {
      if (Math.abs(room) === Math.abs(overhead)) continue;
      for (const side of AROUND) {
        yield { frame: standing(room, overhead), side };
      }
    }
  }
}

Deno.test("turning the map to face a wall is a turn, and keeps every wall's name", () => {
  for (const { frame, side } of views()) {
    const turned = squared(frame, side);
    same(handedness(turned), handedness(frame), "handedness");
    const [before, after] = [slots(side), slots(AHEAD)];
    for (const name of ["上", "下", "前", "後", "左", "右"] as const) {
      same(behind(turned, after[name]), behind(frame, before[name]), name);
    }
  }
});

Deno.test("the net has all eight rooms, each once and none on another", () => {
  for (const { frame, side } of views()) {
    const net = unfold(squared(frame, side));
    same(net.size, 8, "rooms");
    const places = new Set([...net.values()].map(({ middle }) => `${middle}`));
    same(places.size, 8, "places");
    same(net.get(opposite(frame.room))!.middle[1] < 0, true, "the eighth");
  }
});

Deno.test("a room on the net is the way round it is on arrival", () => {
  for (const { frame, side } of views()) {
    const net = unfold(squared(frame, side));
    for (const way of SIDES) {
      const next = cross(squared(frame, side), way);
      same(net.get(next.room)!.frame, next, "frame");
    }
  }
});

Deno.test("rooms side by side on the net share the wall between them", () => {
  for (const { frame, side } of views()) {
    const net = [...unfold(squared(frame, side))];
    let walls = 0;
    for (const [room, { frame: here, middle }] of net) {
      for (const way of SIDES) {
        const next = net.find(([, cell]) =>
          cell.middle.every((c, i) =>
            i === way.axis
              ? Math.sign(c - middle[i]) === way.sign &&
                Math.abs(c - middle[i]) < 5
              : c === middle[i]
          )
        );
        if (next === undefined) continue;
        walls += 1;
        same(behind(here, way), next[0], `beyond ${room}`);
      }
    }
    same(walls, 14, "walls, from both sides");
  }
});

Deno.test("everything pressed on the map is on it", () => {
  for (const side of [...SIDES, null]) {
    const [x, y] = spot(side);
    same(x > 20 && x < WIDE - 20 && y > 20 && y < HIGH - 20, true, "spot");
  }
});
