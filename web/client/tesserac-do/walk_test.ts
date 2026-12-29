/// <reference lib="deno.ns" />

import { equal, ok } from "node:assert/strict";

import { CEILING, up } from "./hypercube.ts";
import { STAGES } from "./stages.ts";
import { draw, HALF, intersect, onFace, ray, SPOT } from "./view.ts";
import { type News, Walk } from "./walk.ts";

const FRAME = 1 / 60;

/** Lets a walk run until nothing is going on. */
function settle(walk: Walk, least = 0.2): void {
  for (let t = 0; (t < least || walk.riding) && t < 8; t += FRAME) {
    walk.advance(FRAME);
  }
}

/** Does what the hint says, on foot, until the stage is over. */
function follow(walk: Walk): void {
  for (let i = 0; i < 60 && !walk.done; i += 1) {
    const deed = walk.ask();
    ok(deed !== null, "no way on");
    if (deed === "gate") walk.walkTo(0, 0);
    else if (deed.do === "pass") walk.goTo(deed.to);
    else {
      const { keys, plates } = walk.stage;
      const [face, s] = deed.do === "take"
        ? [keys[deed.key], 1]
        : [plates[deed.plate], -1];
      const p = onFace(walk.frame, face)([-s * SPOT, s * SPOT, 0]);
      walk.walkTo(p[0], p[2]);
    }
    settle(walk, 2);
  }
}

Deno.test("every stage can be walked to its end by its own hints, in the fewest windows", () => {
  for (const stage of STAGES) {
    const walk = new Walk(stage);
    follow(walk);
    ok(walk.done, stage.name);
    equal(walk.windows, walk.par, stage.name);
  }
});

Deno.test("nobody ever leaves the room but by a window", () => {
  const walk = new Walk(STAGES[2]);
  for (let i = 0; i < 6000; i += 1) {
    walk.advance(FRAME, {
      ahead: Math.sin(i / 37),
      aside: Math.sin(i / 53),
      turn: Math.sin(i / 91),
    });
    ok(walk.camera.eye.every((c) => Math.abs(c) <= HALF + 1e-6));
  }
  ok(walk.windows > 0, "walking into a window goes through it");
});

Deno.test("a tap on what stands in the middle of the view walks up to it", () => {
  const size = { width: 1000, height: 640 };
  for (const stage of STAGES) {
    const walk = new Walk(stage);
    for (let i = 0; i < 60 && !walk.done; i += 1) {
      const deed = walk.ask();
      ok(deed !== null);
      if (deed !== "gate" && deed.do === "pass") walk.goTo(deed.to);
      else if (deed === "gate" || deed.do === "take") {
        // Arriving turns the view towards it, so it is where the eye rests.
        walk.point(ray(walk.camera, size, size.width / 2, size.height / 2));
        settle(walk, 2);
        if (deed === "gate") ok(walk.done, stage.name);
        else ok((walk.state.keys >> deed.key & 1) === 1, stage.name);
      } else {
        const p = onFace(walk.frame, stage.plates[deed.plate])([
          SPOT,
          -SPOT,
          0,
        ]);
        walk.walkTo(p[0], p[2]);
      }
      settle(walk, 2);
    }
    ok(walk.done, stage.name);
  }
});

Deno.test("back takes a window, a key and a plate back with it", () => {
  const walk = new Walk(STAGES[0]);
  const [room, overhead] = [walk.frame.room, up(walk.frame)];
  walk.go(CEILING);
  settle(walk);
  equal(walk.windows, 1);
  equal(walk.frame.room, overhead);
  walk.undo();
  equal(walk.windows, 0);
  equal(walk.frame.room, room);
  equal(up(walk.frame), overhead);
});

Deno.test("walking into the watchman puts the player back where they were", () => {
  const heard: News["kind"][] = [];
  const walk = new Walk(STAGES[4], (news) => heard.push(news.kind));
  const next = STAGES[4].watch[1];
  walk.goTo(next);
  settle(walk);
  ok(heard.includes("caught"));
  equal(walk.frame.room, STAGES[4].start.room);
  equal(walk.windows, 0);
});

Deno.test("the picture fills the screen, from anywhere", () => {
  const size = { width: 320, height: 200 };
  for (const stage of STAGES) {
    const walk = new Walk(stage);
    for (let i = 0; i < 40; i += 1) {
      const scene = {
        ...walk.scene,
        camera: {
          eye: [
            Math.sin(i) * 2,
            Math.cos(i * 3) * 1.2,
            Math.cos(i) * 2,
          ] as const,
          yaw: i * 0.7,
          pitch: Math.sin(i * 1.7) * 1.4,
        },
      };
      draw(scene, size, (outline) => ok(outline.every(Number.isFinite)));
      // The walls alone are a closed box, so their outlines add up to the whole screen.
      const walls: number[] = [];
      draw(
        {
          ...scene,
          stage: { ...stage, keys: [], plates: [], bars: [], watch: [] },
          watch: null,
        },
        size,
        (outline) => walls.push(area(outline)),
      );
      ok(walls.reduce((a, b) => a + b, 0) >= size.width * size.height * 0.999);
    }
  }
});

Deno.test("an outline cut to another keeps to both", () => {
  const square = [0, 0, 10, 0, 10, 10, 0, 10];
  const across = [5, -5, 15, 5, 5, 15, -5, 5];
  const both = intersect(across, square);
  equal(Math.round(area(both)), 100);
  equal(Math.round(area(intersect(square, [...across].reverse()))), 100);
  equal(intersect([20, 20, 30, 20, 30, 30], square).length, 0);
});

function area(outline: readonly number[]): number {
  let sum = 0;
  const n = outline.length;
  for (let i = 0; i < n; i += 2) {
    sum += outline[i] * outline[(i + 3) % n] -
      outline[(i + 2) % n] * outline[i + 1];
  }
  return Math.abs(sum) / 2;
}
