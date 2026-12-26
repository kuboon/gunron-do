/**
 * The field, drawn: the lanes, the solids, and everything that flies when one is shot.
 *
 * It reads a `Game` and never changes it. What the rules decide is already so by the time it shows
 * here — an operator lands the moment it is pressed — and the scene's job is to catch up in a way
 * that can be followed: the piece turns through every operator in the order they came, quicker the
 * more are waiting, and an enemy is seen to go when the turn that matched it is seen to end.
 *
 * The game's numbers are part of the picture rather than laid over it. The score is a product, and
 * its two multipliers stand either side of the piece: the chain's on the left, the speed's on the
 * right, with the ring round the piece draining as the speed does. When the chain earns another ×
 * the whole ground is repainted, so a player who never looks at a number still knows.
 */

import {
  CHAIN_STEPS,
  type Enemy,
  type Game,
  type GameEvent,
  type Kill,
  LANES,
  ROUND,
  SPEED_MAX,
} from "./game.ts";
import type { Course, Op } from "./groups.ts";
import { drawNumber, numberWidth } from "./lettering.ts";
import {
  BLUE,
  GREEN,
  GROUNDS,
  INK,
  PAPER,
  RED,
  WHITE,
  YELLOW,
} from "./palette.ts";
import { OP_SHAPES } from "./op-icon.ts";
import { axisAngle, mul, type Quat } from "./quat.ts";
import { drawSolid, Halftone, type Shard, shatter, trace } from "./solid.ts";

const FONT =
  '900 {}px "Hiragino Sans", "Noto Sans JP", "BIZ UDPGothic", "Yu Gothic", system-ui, sans-serif';
const font = (size: number) => FONT.replace("{}", size.toFixed(1));

/** Seconds one operator takes to be seen, when no other is waiting behind it. */
const TURN_TIME = 0.13;

/** How far along an enemy is when it is heard coming. */
const LATE = [0.7, 0.8, 0.88, 0.95] as const;

/** A rectangle of the screen. */
export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where things go, for a field this big. */
interface Layout extends Region {
  /** From the middle of one lane to the middle of the next. */
  gap: number;
  /** An enemy's radius when it arrives; it starts smaller. */
  size: number;
  /** Where an enemy's middle starts, and where it arrives. */
  top: number;
  line: number;
  /** The player's piece. */
  me: { x: number; y: number; r: number };
  /** The numerals' height along the top. */
  hud: number;
}

/** What the sounds need to hear of, at the moment it is seen. */
export type Cue =
  | { type: "op"; op: Op; count: number }
  /** An enemy came in, so many operators away. `pan` is where: -1 left, 1 right. */
  | { type: "spawn"; steps: number; pan: number }
  | {
    type: "kill";
    kills: readonly Kill[];
    tier: number;
    stepped: boolean;
    pan: number;
  }
  | { type: "break" }
  /** An enemy is close to the line. */
  | { type: "late"; pan: number }
  | { type: "breach"; pan: number }
  /** One more enemy at once from here on. */
  | { type: "crowd" };

interface Spinning {
  op: Op;
  from: number;
  t: number;
  then: (() => void) | null;
}

interface View {
  enemy: Enemy;
  /** Shot by the rules, and waiting to be seen to go. */
  doomed: boolean;
  /** Seconds it has been on the screen. */
  age: number;
  /** How many times its nearness has been sounded. */
  warned: number;
  /** The lane it is seen in, on its way to `enemy.lane` when that has changed. */
  lane: number;
}

/** Something that lives for a while and then does not. `t` runs from 0 to 1. */
interface Effect {
  t: number;
  life: number;
  draw(t: number): void;
}

interface Loose extends Shard {
  vx: number;
  vy: number;
  a: number;
  va: number;
  t: number;
  life: number;
}

const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const pop = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

export class Scene {
  /** Told of each thing worth a sound. */
  cue: (cue: Cue) => void = () => {};
  /** How much the screen may move. 0 where less motion was asked for. */
  motion = 1;

  /** Whether the field says how to begin while the clock waits. */
  prompt = true;
  /** How far through `GROUNDS` the chain takes it. */
  darkest = GROUNDS.length - 1;

  readonly #game: Game;
  readonly #ctx: CanvasRenderingContext2D;
  #tone: Halftone;
  #at!: Layout;
  #width = 0;
  #height = 0;
  #density = 1;

  #turns: Spinning[] = [];
  /** The pose the piece is seen in once `#turns` has run out. */
  #pose = 0;
  #views = new Map<number, View>();
  #effects: Effect[] = [];
  #shards: Loose[] = [];
  #ground = 0;
  #wipe: { from: number; t: number } | null = null;
  #time = 0;
  #travel = 0;
  #freeze = 0;
  #shake = 0;
  #kick = 0;
  #bump = 0;
  #shown = 0;
  #word: { op: Op; t: number }[] = [];
  /** How many lanes are seen: `game.crowd`, but for the moment one takes to open or close. */
  #lanes = 1;

  constructor(game: Game, ctx: CanvasRenderingContext2D) {
    this.#game = game;
    this.#ctx = ctx;
    this.#tone = new Halftone(ctx, 1);
    this.resize(1, 1, 1, { x: 0, y: 0, width: 1, height: 1 });
  }

  /**
   * Lays the field out.
   *
   * @param width The whole canvas, in CSS pixels
   * @param height
   * @param density Canvas pixels to a CSS pixel
   * @param field The part of it the pad leaves free; the ground still runs under everything
   */
  resize(width: number, height: number, density: number, field: Region): void {
    this.#width = width;
    this.#height = height;
    this.#density = density;
    this.#tone = new Halftone(this.#ctx, density);
    const { x, y, height: h } = field;
    const w = field.width;
    const hud = clamp(h * 0.055, 22, 40);
    const gap = Math.min((w - 14) / LANES, h * 0.38, 260);
    const mid = x + w / 2;
    const r = clamp(Math.min(h * 0.11, w * 0.142), 26, 80);
    const me = { x: mid, y: y + h - r * 2.2, r };
    const size = Math.min(gap * 0.335, h * 0.1, r * 0.95);
    const top = y + hud * 2.1 + size * 1.15 + 14;
    this.#at = {
      ...field,
      gap,
      size,
      top,
      line: Math.max(top + size * 0.4, me.y - r * 1.5 - size * 1.45),
      me,
      hud,
    };
  }

  /** Forgets the last round. */
  reset(): void {
    this.#turns = [];
    this.#pose = this.#game.pose;
    this.#views.clear();
    this.#effects = [];
    this.#shards = [];
    this.#wipe = null;
    this.#ground = 0;
    this.#shown = 0;
    this.#word = [];
    this.#freeze = 0;
    this.#shake = 0;
    this.#lanes = this.#game.crowd;
  }

  /** Takes in what the rules say has happened. */
  take(event: GameEvent): void {
    switch (event.type) {
      case "spawn":
        this.#views.set(event.enemy.id, {
          enemy: event.enemy,
          doomed: false,
          age: 0,
          warned: 0,
          lane: event.enemy.lane,
        });
        this.cue({
          type: "spawn",
          steps: this.#game.course.distance[this.#game.pose][event.enemy.pose],
          pan: this.#pan(this.#place(event.enemy).x),
        });
        break;
      case "op":
        this.#turns.push({
          op: event.op,
          from: event.from,
          t: 0,
          then: null,
        });
        this.#word.push({ op: event.op, t: 0 });
        this.#pose = event.to;
        this.cue({ type: "op", op: event.op, count: this.#word.length });
        break;
      case "kill": {
        for (const { enemy } of event.kills) {
          const view = this.#views.get(enemy.id);
          if (view !== undefined) view.doomed = true;
        }
        this.#whenTurned(() => this.#shoot(event));
        break;
      }
      case "break":
        this.#whenTurned(() => {
          this.#repaint(0);
          this.cue({ type: "break" });
        });
        break;
      case "breach":
        this.#breach(event.enemy);
        break;
      case "crowd":
        if (event.more) this.#whenTurned(() => this.#welcome(event.size));
        break;
      case "over":
        this.#callTime();
        break;
    }
  }

  /**
   * Draws a frame.
   *
   * @param dt Seconds since the last
   * @param bare Leaves out the numbers — for the title, where the field is only to look at
   */
  frame(dt: number, bare = false): void {
    const ctx = this.#ctx;
    this.#time += dt;
    // A kill holds the picture for an instant. The rules do not wait for it.
    let step = dt;
    if (this.#freeze > 0) {
      this.#freeze -= dt;
      step = 0;
    }
    this.#advance(step);

    ctx.setTransform(this.#density, 0, 0, this.#density, 0, 0);
    this.#drawGround();
    ctx.save();
    if (this.#shake > 0.01 && this.motion > 0) {
      const s = this.#shake * this.#shake * 14 * this.motion;
      ctx.translate(
        Math.sin(this.#time * 71) * s,
        Math.sin(this.#time * 93 + 1) * s,
      );
    }
    this.#drawLanes();
    const views = [...this.#views.values()]
      .sort((a, b) => a.enemy.progress - b.enemy.progress);
    for (const view of views) this.#drawEnemy(view, bare);
    this.#drawMe(bare);
    if (!bare && this.prompt && this.#game.phase === "ready") {
      this.#drawPrompt();
    }
    for (const s of this.#shards) this.#drawShard(s);
    for (const e of this.#effects) {
      ctx.save();
      e.draw(e.t);
      ctx.restore();
    }
    ctx.restore();
    if (!bare) this.#drawHud();
  }

  // --- moving things on --------------------------------------------------------------------------

  #whenTurned(then: () => void): void {
    const last = this.#turns.at(-1);
    if (last === undefined) then();
    else {
      const before = last.then;
      last.then = () => {
        before?.();
        then();
      };
    }
  }

  #advance(dt: number): void {
    // One turn at a time, in order, and quicker for each that waits.
    let left = dt;
    while (left > 0 && this.#turns.length > 0) {
      const turn = this.#turns[0];
      const time = TURN_TIME / (1 + (this.#turns.length - 1) * 1.2);
      const need = (1 - turn.t) * time;
      if (left < need) {
        turn.t += left / time;
        break;
      }
      left -= need;
      this.#turns.shift();
      turn.then?.();
    }

    this.#travel += dt * (0.5 + this.#game.tier * 0.35);
    this.#shake = Math.max(0, this.#shake - dt * 2.6);
    this.#kick *= Math.exp(-dt * 13);
    this.#bump *= Math.exp(-dt * 9);
    this.#shown += (this.#game.score - this.#shown) *
      Math.min(1, dt * 14);
    if (Math.abs(this.#game.score - this.#shown) < 5) {
      this.#shown = this.#game.score;
    }
    for (const w of this.#word) w.t = Math.min(1, w.t + dt / 0.12);

    if (this.#wipe !== null) {
      this.#wipe.t += dt / 0.4;
      if (this.#wipe.t >= 1) this.#wipe = null;
    }
    const slide = 1 - Math.exp(-dt * 11);
    this.#lanes += (this.#game.crowd - this.#lanes) * slide;
    for (const view of this.#views.values()) {
      view.age += dt;
      view.lane += (view.enemy.lane - view.lane) * slide;
      if (
        !view.doomed && view.warned < LATE.length &&
        view.enemy.progress > LATE[view.warned]
      ) {
        view.warned += 1;
        this.cue({ type: "late", pan: this.#pan(this.#place(view.enemy).x) });
      }
    }
    for (const [id, view] of this.#views) {
      if (!view.doomed && !this.#game.enemies.includes(view.enemy)) {
        this.#views.delete(id);
      }
    }
    for (const e of this.#effects) e.t += dt / e.life;
    this.#effects = this.#effects.filter((e) => e.t < 1);
    for (const s of this.#shards) {
      s.t += dt / s.life;
      s.vy += 900 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.a += s.va * dt;
    }
    this.#shards = this.#shards.filter((s) => s.t < 1);
  }

  /** Where on the screen something is, as a sound takes it. */
  #pan(x: number): number {
    return clamp((x - this.#at.me.x) / Math.max(1, this.#at.gap * 2), -1, 1);
  }

  /** The middle of a lane. However many there are, they are centred on the piece. */
  #laneX(lane: number): number {
    const { me, gap } = this.#at;
    return me.x + (lane - (this.#lanes - 1) / 2) * gap;
  }

  #place(enemy: Enemy): { x: number; y: number; r: number } {
    const { top, line, size } = this.#at;
    const p = clamp(enemy.progress);
    return {
      x: this.#laneX(this.#views.get(enemy.id)?.lane ?? enemy.lane),
      y: lerp(top, line, p),
      r: size * lerp(0.82, 1, p),
    };
  }

  #repaint(to: number): void {
    const tier = Math.min(to, this.darkest);
    if (tier === this.#ground) return;
    this.#wipe = { from: this.#ground, t: 0 };
    this.#ground = tier;
  }

  #shoot(event: Extract<GameEvent, { type: "kill" }>): void {
    const { course } = this.#game;
    const { me } = this.#at;
    const big = event.kills.some((k) => k.par >= 3 || k.together > 1);
    const pan = this.#pan(this.#place(event.kills[0].enemy).x);
    for (const kill of event.kills) {
      const at = this.#place(kill.enemy);
      this.#views.delete(kill.enemy.id);
      this.#beam(me.x, me.y, at.x, at.y, me.r * 0.5);
      this.#burst(at.x, at.y, at.r * (big ? 2.7 : 2.1));
      const pose = course.elements[kill.enemy.pose];
      const push = Math.atan2(at.y - me.y, at.x - me.x);
      for (const piece of shatter(course, pose, at.r)) {
        const out = Math.atan2(piece.y, piece.x);
        const speed = 170 + Math.random() * 160;
        this.#shards.push({
          ...piece,
          x: at.x + piece.x,
          y: at.y + piece.y,
          vx: Math.cos(out) * speed + Math.cos(push) * 150,
          vy: Math.sin(out) * speed + Math.sin(push) * 190 - 60,
          a: 0,
          va: (Math.random() - 0.5) * 16,
          t: 0,
          life: 0.75 + Math.random() * 0.25,
        });
      }
      this.#pops(kill, at.x, at.y, at.r);
    }
    this.#word = [];
    this.#freeze = this.motion > 0 ? (big ? 0.06 : 0.035) : 0;
    this.#shake = clamp(
      this.#shake + (big ? 0.5 : 0.28) + event.tier * 0.06,
    );
    this.#kick = 1;
    this.#bump = 1;
    if (event.stepped) this.#repaint(event.tier);
    this.cue({
      type: "kill",
      kills: event.kills,
      tier: event.tier,
      stepped: event.stepped,
      pan,
    });
  }

  /** One more at once: said between the enemies and the line, where nothing is being read. */
  #welcome(size: number): void {
    const { me, top, line, size: r, width } = this.#at;
    const px = clamp(width * 0.085, 22, 44);
    const y = lerp(top + r * 1.3, line + r * 1.45, 0.72);
    this.#add(1.1, (t) => {
      const ctx = this.#ctx;
      ctx.globalAlpha = 1 - clamp((t - 0.75) / 0.25);
      ctx.translate(me.x, y);
      ctx.scale(pop(clamp(t / 0.14)), pop(clamp(t / 0.14)));
      ctx.font = font(px);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = px * 0.4;
      ctx.strokeStyle = PAPER;
      ctx.strokeText(`敵が ${size} 体に!`, 0, 0);
      ctx.fillStyle = INK;
      ctx.fillText(`敵が ${size} 体に!`, 0, 0);
    });
    this.cue({ type: "crowd" });
  }

  /** Time: the referee's word, over everything. */
  #callTime(): void {
    const { x, y, width, height } = this.#at;
    const size = Math.min(width * 0.17, 110);
    this.#add(1.5, (t) => {
      const ctx = this.#ctx;
      const k = pop(clamp(t / 0.12));
      ctx.translate(x + width / 2, y + height * 0.42);
      ctx.rotate(-0.06);
      ctx.fillStyle = INK;
      ctx.fillRect(
        -this.#width,
        -size * 0.85 * k,
        this.#width * 2,
        size * 1.7 * k,
      );
      ctx.scale(k, k);
      ctx.font = font(size);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = PAPER;
      ctx.fillText("そこまで!", 0, size * 0.05);
    });
  }

  #breach(enemy: Enemy): void {
    const at = this.#place(enemy);
    this.#views.delete(enemy.id);
    this.#shake = 0.9;
    this.#repaint(0);
    this.#add(0.5, (t) => {
      const ctx = this.#ctx;
      ctx.globalAlpha = (1 - t) * 0.6;
      ctx.fillStyle = INK;
      ctx.fillRect(-40, -40, this.#width + 80, this.#height + 80);
    });
    this.#add(0.9, (t) => {
      const ctx = this.#ctx;
      ctx.globalAlpha = 1 - clamp((t - 0.6) / 0.4);
      drawNumber(
        ctx,
        "-3",
        at.x - at.r * 0.35,
        at.y - at.r * 0.6 - easeOut(t) * 30,
        at.r * 1.1,
        RED,
        "center",
        PAPER,
      );
    });
    this.cue({ type: "breach", pan: this.#pan(at.x) });
  }

  #add(life: number, draw: (t: number) => void): void {
    this.#effects.push({ t: 0, life, draw });
  }

  /** The shot: a wedge of white, widest where it lands, gone almost before it is seen. */
  #beam(x0: number, y0: number, x1: number, y1: number, w: number): void {
    const a = Math.atan2(y1 - y0, x1 - x0);
    const nx = -Math.sin(a);
    const ny = Math.cos(a);
    this.#add(0.2, (t) => {
      const ctx = this.#ctx;
      const k = 1 - easeOut(t);
      const tail = clamp(t * 1.6);
      const sx = lerp(x0, x1, tail);
      const sy = lerp(y0, y1, tail);
      for (const [wide, ink] of [[1.5, INK], [1, WHITE]] as const) {
        const b = w * k * wide;
        trace(ctx, [
          [sx + nx * b * 0.35, sy + ny * b * 0.35],
          [x1 + nx * b, y1 + ny * b],
          [x1 - nx * b, y1 - ny * b],
          [sx - nx * b * 0.35, sy - ny * b * 0.35],
        ]);
        ctx.fillStyle = ink;
        ctx.fill();
      }
    });
  }

  /** The hit: a jagged star that opens and thins, and dots thrown out of it. */
  #burst(x: number, y: number, r: number): void {
    const spin = Math.random() * 6;
    const spikes = 11;
    const reach = Array.from(
      { length: spikes * 2 },
      (_, i) => i % 2 === 0 ? 0.8 + Math.random() * 0.35 : 0.5,
    );
    const star = (size: number, hole: number) => {
      const ctx = this.#ctx;
      ctx.beginPath();
      reach.forEach((k, i) => {
        const a = spin + (i / reach.length) * Math.PI * 2;
        const px = x + Math.cos(a) * size * k;
        const py = y + Math.sin(a) * size * k;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      if (hole > 0) {
        ctx.moveTo(x + hole, y);
        ctx.arc(x, y, hole, 0, Math.PI * 2, true);
      }
    };
    this.#add(0.3, (t) => {
      const ctx = this.#ctx;
      const size = r * (0.55 + 0.45 * easeOut(clamp(t * 2.2)));
      const hole = size * 0.95 * easeOut(clamp((t - 0.25) / 0.75));
      ctx.lineJoin = "round";
      star(size, hole);
      ctx.fillStyle = t < 0.22 ? WHITE : YELLOW;
      ctx.fill("evenodd");
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.stroke();
    });
    const specks = Array.from({ length: 12 }, () => ({
      a: Math.random() * Math.PI * 2,
      d: 0.8 + Math.random() * 0.9,
      r: 2 + Math.random() * 4.5,
    }));
    this.#add(0.5, (t) => {
      const ctx = this.#ctx;
      ctx.fillStyle = INK;
      ctx.beginPath();
      for (const s of specks) {
        const d = r * s.d * easeOut(t);
        const px = x + Math.cos(s.a) * d;
        const py = y + Math.sin(s.a) * d;
        const size = s.r * (1 - t);
        ctx.moveTo(px + size, py);
        ctx.arc(px, py, size, 0, Math.PI * 2);
      }
      ctx.fill();
    });
  }

  /** What a kill was worth, where it was made. */
  #pops(kill: Kill, x: number, y: number, r: number): void {
    const size = r * (kill.points >= 2000 ? 0.82 : 0.66);
    const text = `+${kill.points.toLocaleString("en")}`;
    const note = kill.together > 1
      ? "ダブル!"
      : !kill.clean
      ? "遠回り"
      : kill.par >= 3
      ? `${kill.par}手合成!!`
      : kill.par === 2
      ? "2手合成!"
      : kill.speed >= 4.6
      ? "神速!"
      : "";
    // Kept on the screen: a big number over an outer lane would run off its edge.
    const half = numberWidth(text, size) / 2 + 8;
    const { x: left, width } = this.#at;
    const cx = clamp(x, left + half, left + width - half);
    this.#add(0.85, (t) => {
      const ctx = this.#ctx;
      const k = pop(clamp(t / 0.16));
      ctx.globalAlpha = 1 - clamp((t - 0.7) / 0.3);
      // Under where it was: the lane's next enemy is already coming in at the top.
      ctx.translate(cx, y + r * (1.75 + easeOut(t) * 0.45));
      ctx.scale(k, k);
      drawNumber(ctx, text, 0, -size / 2, size, INK, "center", PAPER);
      if (note === "") return;
      ctx.font = font(size * 0.62);
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.lineJoin = "round";
      ctx.lineWidth = size * 0.24;
      ctx.strokeStyle = PAPER;
      ctx.strokeText(note, 0, size * 0.62);
      ctx.fillStyle = kill.clean ? RED : BLUE;
      ctx.fillText(note, 0, size * 0.62);
    });
  }

  // --- drawing -----------------------------------------------------------------------------------

  #drawGround(): void {
    const ctx = this.#ctx;
    const w = this.#width;
    const h = this.#height;
    const wipe = this.#wipe;
    ctx.fillStyle = GROUNDS[wipe?.from ?? this.#ground].ground;
    ctx.fillRect(0, 0, w, h);
    if (wipe === null) return;
    // The new ground comes out from the piece, over the old one.
    const { me } = this.#at;
    ctx.fillStyle = GROUNDS[this.#ground].ground;
    ctx.beginPath();
    ctx.arc(
      me.x,
      me.y,
      Math.hypot(w, h) * easeOut(clamp(wipe.t)) + me.r,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  /** A track for each lane, running down to the piece, with chevrons that run with them. */
  #drawLanes(): void {
    const ctx = this.#ctx;
    const { size, me } = this.#at;
    const { line } = GROUNDS[this.#ground];
    const wide = size * 1.32;
    // One that is opening or closing is as wide as it is open.
    const lanes: (readonly [number, number])[] = [];
    for (let i = 0; i < LANES; i++) {
      const open = clamp(this.#lanes - i);
      if (open > 0.02) lanes.push([this.#laneX(i), open]);
    }
    const end = this.#height + 40;
    ctx.fillStyle = line;
    ctx.globalAlpha = 0.5;
    for (const [x, open] of lanes) {
      ctx.fillRect(x - wide * open, -40, wide * open * 2, end + 40);
    }
    ctx.globalAlpha = 1;
    const pitch = size * 1.5;
    const off = (this.#travel * pitch) % pitch;
    ctx.beginPath();
    for (const [x, open] of lanes) {
      for (let y = -pitch + off; y < end; y += pitch) {
        const a = wide * 0.62 * open;
        const b = size * 0.42;
        const t = size * 0.24;
        ctx.moveTo(x - a, y);
        ctx.lineTo(x, y + b);
        ctx.lineTo(x + a, y);
        ctx.lineTo(x + a, y + t);
        ctx.lineTo(x, y + b + t);
        ctx.lineTo(x - a, y + t);
        ctx.closePath();
      }
    }
    ctx.fillStyle = line;
    ctx.fill();

    // The line they must not reach.
    const y = this.#at.line + size * 1.45;
    if (y > me.y) return;
    ctx.fillStyle = this.#ground === 3 ? PAPER : INK;
    ctx.beginPath();
    const { x: left, width } = this.#at;
    // Never shorter than the piece's own ring, which would hide it.
    const reach = Math.max(
      wide + this.#at.gap * (this.#lanes - 1) / 2,
      me.r * 2.4,
    );
    const from = Math.max(left, me.x - reach);
    const to = Math.min(left + width, me.x + reach);
    for (let x = from; x < to; x += 14) ctx.rect(x, y, 8, 3);
    ctx.fill();
  }

  #plate(x: number, y: number, r: number): void {
    const ctx = this.#ctx;
    // Its shadow, printed out of register.
    const shade = this.#tone.fill(2);
    if (shade !== null) {
      ctx.beginPath();
      ctx.arc(x + r * 0.09, y + r * 0.13, r, 0, Math.PI * 2);
      ctx.fillStyle = shade;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = PAPER;
    ctx.fill();
  }

  #drawEnemy(view: View, bare: boolean): void {
    const ctx = this.#ctx;
    const { enemy } = view;
    const { course, hint, phase } = this.#game;
    const at = this.#place(enemy);
    const grow = pop(clamp(view.age / 0.2));
    const r = at.r * Math.max(0.01, grow);
    const late = clamp((enemy.progress - 0.7) / 0.3);
    const jitter = late * Math.sin(this.#time * 40 + enemy.id) * 2.5 *
      this.motion;
    const x = at.x + jitter;
    const { y } = at;
    const plate = r * 1.3;
    const steps = course.distance[this.#game.pose][enemy.pose];

    this.#plate(x, y, plate);
    ctx.lineWidth = late > 0 ? 3 + late * 3 : 3;
    ctx.strokeStyle = late > 0 && Math.sin(this.#time * (10 + late * 14)) > 0
      ? RED
      : INK;
    ctx.stroke();

    if (!bare && hint?.enemy === enemy) {
      const beat = 0.5 + 0.5 * Math.sin(this.#time * 7);
      ctx.beginPath();
      ctx.arc(x, y, plate + 7 + beat * 4, 0, Math.PI * 2);
      ctx.strokeStyle = RED;
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    drawSolid(ctx, course, course.elements[enemy.pose], x, y, r, this.#tone);

    // How many operators away it is, on its shoulder.
    if (view.doomed || phase === "over") return;
    const bx = x + plate * 0.74;
    const by = y - plate * 0.74;
    const near = steps <= 1;
    const br = r * (near ? 0.36 : 0.31);
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fillStyle = near ? RED : INK;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = PAPER;
    ctx.stroke();
    drawNumber(
      ctx,
      String(steps),
      bx + br * (steps === 1 ? -0.06 : 0.04),
      by - br * 0.56,
      br * 1.12,
      WHITE,
      "center",
    );
  }

  /** How the piece is turned at this instant. */
  #turned(course: Course): Quat {
    const turn = this.#turns[0];
    if (turn === undefined) return course.elements[this.#pose];
    const { axis, angle } = course.turns[turn.op];
    return mul(
      axisAngle(axis, angle * easeOut(turn.t)),
      course.elements[turn.from],
    );
  }

  #drawMe(bare: boolean): void {
    const ctx = this.#ctx;
    const game = this.#game;
    const { me } = this.#at;
    const { x, r } = me;
    const y = me.y + this.#kick * r * 0.13 * this.motion;
    const plate = r * 1.36;
    const dark = this.#ground === 3;

    this.#plate(x, y, plate);
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // The speed ring: whole at ×5, gone at ×1.
    if (!bare) {
      const live = game.phase === "playing" || game.phase === "paused";
      const left = Math.min(
        0.9999,
        live ? (game.speed - 1) / (SPEED_MAX - 1) : 1,
      );
      const ring = plate + r * 0.17;
      ctx.lineCap = "butt";
      ctx.beginPath();
      ctx.arc(x, y, ring, 0, Math.PI * 2);
      ctx.strokeStyle = INK;
      ctx.lineWidth = r * 0.24;
      ctx.stroke();
      if (left > 0.002) {
        ctx.beginPath();
        ctx.arc(
          x,
          y,
          ring,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * left,
        );
        ctx.strokeStyle = left > 0.6 ? YELLOW : left > 0.25 ? "#f08a2c" : RED;
        ctx.lineWidth = r * 0.14;
        ctx.stroke();
      }
    }

    drawSolid(
      ctx,
      game.course,
      this.#turned(game.course),
      x,
      y,
      r * (1 + this.#kick * 0.1),
      this.#tone,
    );
    if (bare) return;

    // The two multipliers, either side.
    const ink = dark ? PAPER : INK;
    const side = plate + r * 0.42;
    const big = r * 0.6;
    const label = Math.max(10, r * 0.2);
    ctx.textBaseline = "alphabetic";
    ctx.font = font(label);
    ctx.fillStyle = ink;
    ctx.textAlign = "right";
    ctx.fillText("コンボ", x - side, y - big * 0.62);
    ctx.textAlign = "left";
    ctx.fillText("はやさ", x + side, y - big * 0.62);
    const swell = 1 + this.#bump * 0.22;
    drawNumber(
      ctx,
      `×${game.tier + 1}`,
      x - side,
      y - big * 0.42 * swell,
      big * swell,
      ink,
      "right",
    );
    drawNumber(
      ctx,
      `×${game.speed.toFixed(1)}`,
      x + side,
      y - big * 0.42,
      big,
      ink,
      "left",
    );
    // How far the chain has to go for its next ×, as beads.
    const from = CHAIN_STEPS[game.tier];
    const to = CHAIN_STEPS[game.tier + 1];
    const by = y + big * 0.92;
    if (to === undefined) {
      ctx.textAlign = "right";
      ctx.fillText(`${game.chain} れんぞく`, x - side, by + label * 0.4);
    } else {
      const width = r * 1.15;
      const done = (game.chain - from) / (to - from);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - side - width, by - 4, width, 8);
      ctx.fillRect(x - side - width * done, by - 4, width * done, 8);
    }

    this.#drawWord(x, y + plate + r * 0.56);
  }

  /** Before the first operator: the one thing to know, and that the clock is waiting. */
  #drawPrompt(): void {
    const ctx = this.#ctx;
    const { me, top, size, width } = this.#at;
    const line = clamp(width * 0.052, 14, 30);
    const y = lerp(top + size * 1.3, me.y - me.r * 1.6, 0.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.strokeStyle = PAPER;
    ctx.fillStyle = INK;
    const words: readonly (readonly [string, number, number])[] = [
      ["敵とおなじ向きにすると撃つ", line, -line * 0.75],
      ["最初の一手で時計が動きだす", line * 0.68, line * 0.75],
    ];
    for (const [text, px, dy] of words) {
      ctx.font = font(px);
      ctx.lineWidth = px * 0.4;
      ctx.strokeText(text, me.x, y + dy);
      ctx.fillText(text, me.x, y + dy);
    }
  }

  /** The operators pressed since the last kill: the word being composed. */
  #drawWord(x: number, y: number): void {
    const word = this.#word.slice(-7);
    if (word.length === 0) return;
    const ctx = this.#ctx;
    const s = this.#at.me.r * 0.4;
    const gap = s * 1.16;
    word.forEach(({ op, t }, i) => {
      const cx = x + (i - (word.length - 1) / 2) * gap;
      const k = pop(t);
      const half = (s / 2) * k;
      ctx.fillStyle = op === "cw" || op === "ccw" ? RED : BLUE;
      ctx.fillRect(cx - half, y - half, half * 2, half * 2);
      ctx.strokeStyle = PAPER;
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - half, y - half, half * 2, half * 2);
      ctx.fillStyle = WHITE;
      trace(
        ctx,
        OP_SHAPES[op].map(([a, b]) => [
          cx + a * half * 0.66,
          y + b * half * 0.66,
        ]),
      );
      ctx.fill();
    });
  }

  #drawShard(s: Loose): void {
    const ctx = this.#ctx;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.a);
    const k = 1 - s.t * s.t * 0.85;
    ctx.scale(k, k);
    trace(ctx, s.points);
    ctx.fillStyle = s.ink;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = "round";
    ctx.stroke();
    ctx.restore();
  }

  /** Along the top: the score, the seconds, and the bar they run down. */
  #drawHud(): void {
    const ctx = this.#ctx;
    const game = this.#game;
    const { x, y, width, hud } = this.#at;
    const ink = this.#ground === 3 ? PAPER : INK;
    const pad = 14;
    const wide = Math.min(width, 720);
    const left = x + (width - wide) / 2 + pad;
    const right = x + (width + wide) / 2 - pad;
    const top = y + 22;

    const t = game.left / ROUND;
    const hurry = game.left <= 10;
    ctx.fillStyle = INK;
    ctx.fillRect(left, y + 8, right - left, 9);
    ctx.fillStyle = hurry ? RED : GREEN;
    ctx.fillRect(left + 2, y + 10, (right - left - 4) * t, 5);

    const swell = 1 + this.#bump * 0.12;
    drawNumber(
      ctx,
      (Math.round(this.#shown / 10) * 10).toLocaleString("en"),
      left,
      top + 4,
      hud * swell,
      ink,
      "left",
    );
    const beat = hurry
      ? 1 + 0.25 * Math.max(0, 1 - (1 - game.left % 1) * 3)
      : 1;
    drawNumber(
      ctx,
      String(Math.ceil(game.left)),
      right,
      top + 4,
      hud * beat,
      hurry && this.#ground !== 2 ? RED : ink,
      "right",
    );
  }
}
