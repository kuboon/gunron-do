/**
 * Somebody walking through a stage: where they stand, where they look, and what they have done.
 *
 * `rules.ts` knows rooms and floors; this knows metres and seconds. Walking is free inside a room,
 * and a window is a short ride — up to it, through its middle, and down onto the floor beyond — so
 * that nobody has to aim themselves at a hole in a wall, or work out how to climb to a ceiling. All
 * six windows go the same way: `go`. Walking into the wall under a window asks for the same ride.
 *
 * Nothing here draws or listens, so a stage can be walked from start to finish in a test.
 */

import {
  behind,
  CEILING,
  cross,
  FLOOR,
  type Frame,
  type Room,
  type Side,
  sideOf,
  SIDES,
  standing,
} from "./hypercube.ts";
import {
  begin,
  type Deed,
  type Face,
  finished,
  pass,
  press,
  type Shut,
  shut,
  solve,
  type Stage,
  type State,
  take,
  underfoot,
  watchman,
  windowsIn,
} from "./rules.ts";
import {
  type Camera,
  HALF,
  obstacles,
  onFace,
  PANE,
  type Scene,
  SPOT,
  type Vec,
} from "./view.ts";

/** Where the eyes are while standing: a metre sixty off the floor. */
export const EYES = -HALF + 1.6;
/** How near a wall one gets. */
const MARGIN = 0.4;
const EDGE = HALF - MARGIN;
/** Where the eyes rest: a little down. */
const LEVEL = -0.12;
/** And as far down as they go for something on the floor. */
const LOWEST = -0.5;
/** Metres a second on foot. */
const PACE = 3.4;

/** What the player is asking for this frame, each from -1 to 1. */
export interface Input {
  ahead: number;
  aside: number;
  turn: number;
}

const STILL: Input = { ahead: 0, aside: 0, turn: 0 };

/** Things worth a sound, or a word on the screen. */
export type News =
  | { kind: "through"; vertical: boolean }
  | { kind: "landed" }
  | { kind: "key"; left: number }
  | { kind: "plate"; flipped: boolean }
  | { kind: "shut"; by: Shut }
  | { kind: "sideways" }
  | { kind: "locked"; left: number }
  | { kind: "caught" }
  | { kind: "undone" }
  | { kind: "done" };

interface Ride {
  side: Side;
  /** Points on the way, in this room up to the window and in the next one after it. */
  before: Vec[];
  after: Vec[];
  /** Metres gone, and how many there are before the window and in all. */
  gone: number;
  window: number;
  whole: number;
  crossed: boolean;
  caught: boolean;
  from: { eye: Vec; yaw: number; pitch: number };
  /** Where to look on the way there. */
  face: { yaw: number | null; pitch: number };
  /** And once through, when there is something to look at. */
  then: Look | null;
  watch: { from: Room; to: Room } | null;
}

/** Where to look: a heading, and how far up. */
interface Look {
  yaw: number;
  pitch: number;
}

/** What there is to do on the floor one stands on, and where. */
export interface Errand {
  kind: "key" | "plate" | "gate";
  /** Which of the stage's keys or plates it is. */
  index: number;
  at: Vec;
}

interface Memory {
  state: State;
  frame: Frame;
  yaw: number;
}

export class Walk {
  readonly stage: Stage;
  /** The fewest windows it can be done in. */
  readonly par: number;
  state: State;
  frame: Frame;
  camera: Camera;
  time = 0;
  hint: Deed | null = null;
  /** Whether a hint was ever asked for. */
  helped = 0;
  done = false;
  /** Keeps still while somebody is dragging the view. */
  held = false;

  #ride: Ride | null = null;
  /** Places to walk to, one after another. */
  #goal: { stops: [number, number][]; since: number } | null = null;
  #trail: Memory[] = [];
  #on: number | null = null;
  #told = new Set<string>();
  #tell: (news: News) => void;
  /** Seconds left of the view coming to rest after a ride. */
  #rest = 0;
  #heading: number | null = null;
  #level = LEVEL;
  /** The watchman stepping back to where it was, after it caught somebody. */
  #lag = 0;

  constructor(stage: Stage, tell: (news: News) => void = () => {}) {
    this.stage = stage;
    this.#tell = tell;
    this.state = begin(stage);
    this.par = windowsIn(solve(stage, this.state) ?? []);
    const { room, overhead } = stage.start;
    this.frame = standing(room, overhead);
    this.camera = this.#opening();
  }

  /** How many windows are behind the player. */
  get windows(): number {
    return this.#trail.length;
  }

  get riding(): boolean {
    return this.#ride !== null;
  }

  /** The wall the player is looking at, of the four around. */
  get facing(): Side {
    const { yaw } = this.camera;
    const [x, z] = [Math.sin(yaw), -Math.cos(yaw)];
    return Math.abs(x) > Math.abs(z)
      ? { axis: 0, sign: x > 0 ? 1 : -1 }
      : { axis: 2, sign: z > 0 ? 1 : -1 };
  }

  get scene(): Scene {
    const from = watchman(this.stage, this.state);
    let watch: Scene["watch"] = null;
    const ride = this.#ride;
    if (ride !== null && ride.watch !== null) {
      const part = ease(ride.gone / ride.whole);
      watch = { ...ride.watch, part };
    } else if (from !== null) {
      const to = watchman(this.stage, this.state, 1)!;
      watch = { from, to, part: 0.5 * this.#lag };
    }
    const { hint } = this;
    return {
      stage: this.stage,
      state: this.state,
      frame: this.frame,
      camera: this.camera,
      time: this.time,
      watch,
      hint: hint?.do === "pass" ? hint.to : null,
    };
  }

  /** In a corner, looking across the room at the window the gate is on, or past the middle. */
  #opening(): Camera {
    const { gate } = this.stage;
    const side = gate.room === this.frame.room
      ? sideOf(this.frame, gate.beyond)
      : null;
    if (side === null || side.axis === 1) {
      return aim([-1.7, EYES, 1.7], [0, side?.sign === 1 ? 1.3 : -0.6, 0]);
    }
    const target: [number, number, number] = [0, -0.3, 0];
    target[side.axis] = side.sign * 1.7;
    const eye: [number, number, number] = [1.6, EYES, 1.6];
    eye[side.axis] = -side.sign * 1.6;
    return aim(eye, target);
  }

  /** The window a room's name leads to, whichever wall it is in. */
  goTo(room: Room): void {
    const side = sideOf(this.frame, room);
    if (side !== null) this.go(side);
  }

  /** Sets off through a window. Says why not, if it is shut. */
  go(side: Side): void {
    if (this.#ride !== null || this.done) return;
    this.#goal = null;
    const to = behind(this.frame, side);
    const by = shut(this.stage, this.state, this.frame.room, to);
    if (by !== null) {
      this.#say(`shut ${to}`, { kind: "shut", by });
      return;
    }
    const passage = pass(this.stage, this.state, to);
    const { eye, yaw, pitch } = this.camera;
    const middle = toward(side, HALF, 0);
    const before: Vec[] = [eye];
    if (side.axis !== 1) {
      // From far off, to the foot of the wall first: walking, and then the climb.
      const foot = toward(side, HALF - 1.15, EYES);
      if (length(eye, foot) > 0.5 && inward(side, eye) > 1.2) before.push(foot);
    }
    before.push(middle);
    const after = passage.kind === "through"
      ? this.#landing(side, passage.state)
      : [];
    const window = path(before);
    const from = watchman(this.stage, this.state);
    const next = watchman(this.stage, this.state, 1);
    this.#ride = {
      side,
      before,
      after,
      gone: 0,
      window,
      whole: window + path(after),
      crossed: false,
      caught: passage.kind === "caught",
      from: { eye, yaw, pitch },
      face: side.axis === 1
        ? { yaw: null, pitch: side.sign * 0.95 }
        : { yaw: yawOf(side), pitch: 0 },
      then: passage.kind === "through"
        ? this.#sight(cross(this.frame, side), passage.state, after)
        : null,
      watch: from === null || next === null ? null : { from, to: next },
    };
    this.hint = null;
  }

  /** From the window's middle to the floor of the room beyond, in that room's own space. */
  #landing(side: Side, state: State): Vec[] {
    const enter = toward(side, -HALF, 0);
    if (underfoot(state, this.stage.gate)) {
      // In front of the gate, to one side if that is where the window is, and never on its roof.
      const place = onFace(cross(this.frame, side), this.stage.gate);
      const [across, out] = [[1, 0, 0], [0, 1, 0]].map((p) =>
        place(p as unknown as Vec).map((c, i) => i === 1 ? 0 : c)
      );
      const from = (axis: readonly number[]) =>
        Math.sign(axis[0] * enter[0] + axis[2] * enter[2]);
      const [a, b] = side.axis === 1
        ? [1, 1.6]
        : [from(across) * 1.55, (from(out) || 1) * 1.55];
      const stand: Vec = [
        across[0] * a + out[0] * b,
        EYES,
        across[2] * a + out[2] * b,
      ];
      return side.axis === 1
        ? [enter, stand]
        : [enter, toward(side, -HALF + 0.6, -0.2), stand];
    }
    return side.axis === 1 ? [enter, [0, EYES, 0]] : [
      enter,
      toward(side, -HALF + 1.0, -0.35),
      toward(side, -HALF + 1.25, EYES),
    ];
  }

  /** Which way to face after a ride: towards what there is to do on that floor, if anything. */
  #sight(frame: Frame, state: State, after: readonly Vec[]): Look | null {
    const { gate, keys, plates } = this.stage;
    const from = after[after.length - 1];
    // Down at what is by one's feet, but only so far: the windows should stay in sight.
    const towards = (p: Vec): Look => {
      const { yaw, pitch } = aim(from, p);
      return { yaw, pitch: clamp(pitch + 0.3, LOWEST, LEVEL) };
    };
    if (underfoot(state, gate)) return towards([0, 0, 0]);
    const key = keys.find((face, i) =>
      underfoot(state, face) && (state.keys >> i & 1) === 0
    );
    if (key !== undefined) {
      return towards(onFace(frame, key)([-SPOT, SPOT, 0]));
    }
    const plate = plates.find((face) => underfoot(state, face));
    return plate === undefined || state.flipped
      ? null
      : towards(onFace(frame, plate)([SPOT, -SPOT, 0]));
  }

  /** Walks to a point of the floor. */
  walkTo(x: number, z: number): void {
    if (this.#ride !== null || this.done) return;
    const stops: [number, number][] = [
      [clamp(x, -EDGE, EDGE), clamp(z, -EDGE, EDGE)],
    ];
    const { gate } = this.stage;
    if (underfoot(this.state, gate) && Math.hypot(x, z) < 0.9) {
      // Round to the front of the gate first, whichever side of it is nearer.
      const place = onFace(this.frame, gate);
      const { eye } = this.camera;
      const fronts = [1.15, -1.15].map((v) => place([0, v, 0]));
      const [p] = fronts.sort((a, b) =>
        Math.hypot(a[0] - eye[0], a[2] - eye[2]) -
        Math.hypot(b[0] - eye[0], b[2] - eye[2])
      );
      stops.splice(0, 1, [p[0], p[2]], [0, 0]);
    }
    this.#goal = { stops, since: this.time };
  }

  /** What there is to do on this floor, if anything. A key comes first, and then the gate. */
  get errand(): Errand | null {
    const { stage, state, frame } = this;
    const key = stage.keys.findIndex((face, i) =>
      underfoot(state, face) && (state.keys >> i & 1) === 0
    );
    if (key >= 0) {
      const at = onFace(frame, stage.keys[key])([-SPOT, SPOT, 0]);
      return { kind: "key", index: key, at };
    }
    if (underfoot(state, stage.gate)) {
      return { kind: "gate", index: 0, at: [0, -HALF, 0] };
    }
    const plate = stage.plates.findIndex((face) => underfoot(state, face));
    if (plate < 0) return null;
    const at = onFace(frame, stage.plates[plate])([SPOT, -SPOT, 0]);
    return { kind: "plate", index: plate, at };
  }

  /** Goes and does it: all there is to a room without having to walk in it. */
  use(): void {
    const { errand } = this;
    if (errand === null || this.#ride !== null || this.done) return;
    if (errand.kind === "plate" && this.#on === errand.index) {
      // Already on it, so there is no walking onto it: a step on the spot.
      this.#step(errand.index);
      return;
    }
    this.walkTo(errand.at[0], errand.at[2]);
  }

  /**
   * What a tap on the screen meant: a window to go through, something to use, or a place to walk to.
   *
   * With `walks` off, the last is nothing. A finger has no use for a place on the floor.
   */
  point(ray: Vec, walks = true): void {
    if (this.#ride !== null || this.done) return;
    const { eye } = this.camera;
    // Something standing on the floor, first: it is in front of whatever is behind it.
    for (const [x, y, z, reach] of this.#targets()) {
      const d: Vec = [x - eye[0], y - eye[1], z - eye[2]];
      const t = (d[0] * ray[0] + d[1] * ray[1] + d[2] * ray[2]) /
        (ray[0] ** 2 + ray[1] ** 2 + ray[2] ** 2);
      const miss = Math.hypot(...d.map((c, i) => c - ray[i] * t));
      if (t > 0 && miss < reach) {
        this.use();
        return;
      }
    }
    // The first wall the line meets.
    let best = Infinity;
    let hit: Side = FLOOR;
    for (const side of SIDES) {
      const speed = ray[side.axis] * side.sign;
      if (speed <= 0) continue;
      const t = (HALF - eye[side.axis] * side.sign) / speed;
      if (t < best) [best, hit] = [t, side];
    }
    const at = eye.map((c, i) => c + ray[i] * best);
    const off = [0, 1, 2].filter((i) => i !== hit.axis)
      .map((i) => Math.abs(at[i]));
    if (Math.max(...off) < PANE + 0.2) {
      this.go(hit);
      return;
    }
    // A place on the floor, or as near as one gets to a place on a wall.
    if (walks && hit !== CEILING) this.walkTo(at[0], at[2]);
  }

  /** Where a tap finds what there is to do on this floor, and how wide. */
  #targets(): [number, number, number, number][] {
    const { errand } = this;
    if (errand === null) return [];
    const { kind, at: [x, y, z] } = errand;
    const [reach, heights] = kind === "key"
      ? [0.42, [0.4, 0.9, 1.4]]
      : kind === "gate"
      ? [0.75, [0.3, 0.8, 1.4]]
      : [0.6, [0]];
    return heights.map((h) => [x, y + h, z, reach]);
  }

  /** Back to before the last window. */
  undo(): void {
    if (this.#ride !== null || this.done) return;
    const last = this.#trail.pop();
    if (last === undefined) return;
    this.state = last.state;
    this.frame = last.frame;
    this.camera = { eye: this.#clear([0, EYES, 0]), yaw: last.yaw, pitch: 0 };
    this.#settle();
    this.#tell({ kind: "undone" });
  }

  /** Asks for the next thing to do on a shortest way out. `null` when there is none from here. */
  ask(): Deed | "gate" | null {
    const deeds = solve(this.stage, this.state);
    this.helped += 1;
    this.hint = deeds?.[0] ?? null;
    return deeds === null ? null : deeds[0] ?? "gate";
  }

  look(yaw: number, pitch: number): void {
    const { camera } = this;
    this.camera = {
      ...camera,
      yaw: camera.yaw + yaw,
      pitch: clamp(camera.pitch + pitch, -1.45, 1.45),
    };
  }

  advance(dt: number, input: Input = STILL): void {
    this.time += dt;
    this.#lag = Math.max(0, this.#lag - dt * 2.5);
    if (input.turn !== 0) this.look(input.turn * 2.2 * dt, 0);
    if (this.done) return;
    if (this.#ride !== null) {
      this.#travel(this.#ride, dt);
      return;
    }
    this.#walk(dt, input);
    if (this.held || input.turn !== 0) this.#rest = 0;
    if (this.#rest > 0) {
      this.#rest -= dt;
      this.#turn(this.#heading, this.#level, dt);
    }
    if (this.#ride === null) this.#touch();
  }

  #walk(dt: number, input: Input): void {
    const { eye, yaw } = this.camera;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    let dx = s * input.ahead + c * input.aside;
    let dz = -c * input.ahead + s * input.aside;
    const size = Math.hypot(dx, dz);
    if (size > 0.05) {
      this.#goal = null;
      if (size > 1) [dx, dz] = [dx / size, dz / size];
    } else if (this.#goal !== null) {
      const { stops, since } = this.#goal;
      const [gx, gz] = [stops[0][0] - eye[0], stops[0][1] - eye[2]];
      const left = Math.hypot(gx, gz);
      if (left < 0.06 || this.time - since > 2.5) {
        stops.shift();
        this.#goal = stops.length === 0 ? null : { stops, since: this.time };
        return;
      }
      const k = Math.min(1, left / (PACE * dt)) / left;
      [dx, dz] = [gx * k, gz * k];
    } else return;

    const next = this.#clear([
      clamp(eye[0] + dx * PACE * dt, -EDGE, EDGE),
      EYES,
      clamp(eye[2] + dz * PACE * dt, -EDGE, EDGE),
    ]);
    this.camera = { ...this.camera, eye: next };
    if (size <= 0.05) return;

    // Leaning on the wall under a window is asking to go through it.
    for (const side of SIDES) {
      if (side.axis === 1) continue;
      const [push, across] = side.axis === 0 ? [dx, next[2]] : [dz, next[0]];
      if (
        next[side.axis] * side.sign > EDGE - 0.02 && push * side.sign > 0.5 &&
        Math.abs(across) < PANE + 0.1
      ) this.go(side);
    }
  }

  /** Keeps out of what stands in the room, by the shortest way round it. */
  #clear(p: Vec): Vec {
    let [x, y, z] = p;
    const body = 0.24;
    for (const { min, max } of obstacles(this.scene)) {
      if (max[1] < y - 1.4 || min[1] > y + 0.15) continue;
      const [a, b] = [min[0] - body, max[0] + body];
      const [c, d] = [min[2] - body, max[2] + body];
      if (x <= a || x >= b || z <= c || z >= d) continue;
      const out = Math.min(x - a, b - x, z - c, d - z);
      if (out === x - a) x = a;
      else if (out === b - x) x = b;
      else if (out === z - c) z = c;
      else z = d;
    }
    return [clamp(x, -EDGE, EDGE), y, clamp(z, -EDGE, EDGE)];
  }

  /** How many keys are still to be found. */
  #missing(): number {
    const { keys } = this.state;
    return this.stage.keys.filter((_, i) => (keys >> i & 1) === 0).length;
  }

  /** What the player has walked up to: keys, plates and the gate. */
  #touch(): void {
    const { eye } = this.camera;
    const { stage, state } = this;
    const near = (p: Vec) => Math.hypot(p[0] - eye[0], p[2] - eye[2]);

    stage.keys.forEach((face, i) => {
      if (face.room !== state.room || (state.keys >> i & 1) === 1) return;
      const p = onFace(this.frame, face)([-SPOT, SPOT, 1.2]);
      const next = take(stage, this.state, i);
      if (next !== null) {
        if (near(p) < 0.85) {
          this.state = next;
          this.hint = null;
          this.#tell({ kind: "key", left: this.#missing() });
          this.#turnBack();
        }
      } else if (near(p) < 0.8 && Math.abs(p[1] - eye[1]) < 1) {
        this.#say(`key ${i}`, { kind: "sideways" });
      }
    });

    let on: number | null = null;
    stage.plates.forEach((face, i) => {
      if (!underfoot(state, face)) return;
      const far = near(onFace(this.frame, face)([SPOT, -SPOT, 0]));
      if (far < (this.#on === i ? 0.75 : 0.5)) on = i;
    });
    if (on !== null && this.#on === null) {
      this.#step(on);
      this.#turnBack();
    }
    this.#on = on;

    if (state.room !== stage.gate.room) return;
    if (underfoot(state, stage.gate)) {
      if (Math.hypot(eye[0], eye[2]) > 0.4) return;
      if (finished(stage, this.state)) {
        this.done = true;
        this.hint = null;
        this.#tell({ kind: "done" });
      } else {
        this.#say("locked", { kind: "locked", left: this.#missing() });
      }
    }
  }

  /** Steps on a plate. */
  #step(plate: number): void {
    this.state = press(this.stage, this.state, plate)!;
    this.hint = null;
    this.#tell({ kind: "plate", flipped: this.state.flipped });
  }

  /** Having been sent to a corner for something, looks back into the room it is in. */
  #turnBack(): void {
    if (this.#goal === null) return;
    this.#goal = null;
    this.#heading = aim(this.camera.eye, [0, 0, 0]).yaw;
    this.#level = LEVEL;
    this.#rest = 1;
  }

  #travel(ride: Ride, dt: number): void {
    // Quick in the middle, gentle at both ends; a fall gathers speed.
    const part = ride.gone / ride.whole;
    const drop = ride.side === FLOOR || (ride.crossed && ride.side !== CEILING);
    const speed = 1.8 + (drop && ride.crossed ? 4 * (part - 0.3) : 0) +
      2.4 * Math.sin(Math.PI * Math.min(1, part + 0.12));
    ride.gone = Math.min(ride.whole, ride.gone + speed * dt);

    if (!ride.crossed && ride.gone >= ride.window) {
      if (ride.caught) {
        this.#caught(ride);
        return;
      }
      this.#cross(ride);
    }
    const eye = ride.crossed
      ? along(ride.after, ride.gone - ride.window)
      : along(ride.before, Math.min(ride.gone, ride.window - 0.003));
    this.camera = { ...this.camera, eye };
    this.#steer(ride, dt);
    if (ride.gone >= ride.whole) {
      this.#ride = null;
      this.#rest = 0.8;
      this.#heading = ride.then?.yaw ?? ride.face.yaw;
      this.#level = ride.then?.pitch ?? LEVEL;
      this.camera = { ...this.camera, eye: this.#clear(eye) };
      this.#tell({ kind: "landed" });
    }
  }

  /** Turns the view with the ride, unless the player is turning it. */
  #steer(ride: Ride, dt: number): void {
    if (this.held) return;
    // The way through a floor or a ceiling is worth seeing; after it, eyes level.
    const { then, face } = ride;
    if (ride.crossed) {
      this.#turn(then?.yaw ?? face.yaw, then?.pitch ?? LEVEL, dt);
    } else this.#turn(face.yaw, face.pitch, dt);
  }

  /** Eases the view towards a heading, or keeps its own, and a pitch. */
  #turn(heading: number | null, level: number, dt: number): void {
    const { yaw, pitch } = this.camera;
    const k = 1 - Math.exp(-dt * 5);
    this.camera = {
      ...this.camera,
      yaw: heading === null ? yaw : yaw + turnTo(yaw, heading) * k,
      pitch: pitch + (level - pitch) * k,
    };
  }

  #cross(ride: Ride): void {
    const to = behind(this.frame, ride.side);
    const passage = pass(this.stage, this.state, to);
    if (passage.kind !== "through") return;
    this.#trail.push({
      state: this.state,
      frame: this.frame,
      yaw: this.camera.yaw,
    });
    this.state = passage.state;
    this.frame = cross(this.frame, ride.side);
    ride.crossed = true;
    this.#settle();
    this.#tell({ kind: "through", vertical: ride.side.axis === 1 });
  }

  #caught(ride: Ride): void {
    this.#ride = null;
    this.#lag = 1;
    const { eye, yaw } = ride.from;
    this.camera = { eye: this.#clear([eye[0], EYES, eye[2]]), yaw, pitch: 0 };
    this.#tell({ kind: "caught" });
  }

  #settle(): void {
    this.#on = null;
    this.#goal = null;
    this.#told.clear();
    this.hint = null;
  }

  /** Says a thing once a room; a shut window says so each time it is asked. */
  #say(name: string, news: News): void {
    if (news.kind !== "shut") {
      if (this.#told.has(name)) return;
      this.#told.add(name);
    }
    this.#tell(news);
  }
}

function aim(eye: Vec, at: Vec): Camera {
  const [x, y, z] = at.map((c, i) => c - eye[i]);
  return {
    eye,
    yaw: Math.atan2(x, -z),
    pitch: Math.atan2(y, Math.hypot(x, z)),
  };
}

/** A point straight out towards a wall. */
function toward(side: Side, reach: number, height: number): Vec {
  const p: [number, number, number] = [0, height, 0];
  p[side.axis] = side.sign * reach;
  return p;
}

/** How far a point is from a wall. */
function inward(side: Side, p: Vec): number {
  return HALF - p[side.axis] * side.sign;
}

function yawOf(side: Side): number {
  return side.axis === 0
    ? side.sign * Math.PI / 2
    : side.sign === 1
    ? Math.PI
    : 0;
}

/** The short way round from one heading to another. */
function turnTo(from: number, to: number): number {
  const d = (to - from) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
}

function length(a: Vec, b: Vec): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function path(points: readonly Vec[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i += 1) {
    sum += length(points[i - 1], points[i]);
  }
  return sum;
}

function along(points: readonly Vec[], gone: number): Vec {
  let left = gone;
  for (let i = 1; i < points.length; i += 1) {
    const step = length(points[i - 1], points[i]);
    if (left <= step && step > 0) {
      const t = left / step;
      return points[i - 1].map((c, k) =>
        c + (points[i][k] - c) * t
      ) as unknown as Vec;
    }
    left -= step;
  }
  return points[points.length - 1];
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function ease(t: number): number {
  return t * t * (3 - 2 * t);
}
