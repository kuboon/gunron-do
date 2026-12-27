/**
 * 群シューター's rules, on plain numbers.
 *
 * The player holds one solid and turns it with six operators. Enemies are the same solid in other
 * poses. The moment the player's pose is an enemy's pose, it is shot — there is no trigger and
 * nothing to aim — so what is being played is the finding, and the spelling out, of the element
 * between two poses.
 *
 * A round is sixty seconds, and an enemy that goes is replaced at once, so there is always something
 * to shoot and nothing sets the pace but the player. It begins with one enemy at a time, which is all
 * there is to look at; a player who keeps shooting quickly is sent two at once, and then three, and
 * one that gets through takes a place away again.
 *
 * What the score measures:
 *
 * - **what was composed**: the fewest operators between the two poses, worth more than their sum;
 * - **how fast**: a multiplier that starts at ×5 with every kill and drains towards ×1;
 * - **how cleanly**: kills made with no operator wasted build a chain, and the chain multiplies too.
 *   One that took the long way round ends the chain and earns nothing for speed.
 *
 * Nothing here draws, sounds, or knows what time it is: `update` is told how much has passed, and
 * what happened comes out of `drain` for whoever is showing it.
 */

import { type Course, type CourseId, COURSES, type Op, run } from "./groups.ts";

/** How long a round is, in seconds. The clock starts at the first operator, not before. */
export const ROUND = 60;

/** The length of one step of the rules, in seconds. `advance` moves time on in whole ones. */
export const STEP = 1 / 60;

/**
 * Which rules a round was played by. A recording is the presses and nothing else, so it only comes
 * out the same under the rules it was made with: raise this with any change to what `Game` does.
 */
export const RULES = 1;

/** How many enemies come at once at the most, one to a lane. */
export const LANES = 3;

/**
 * What it takes to be sent one more enemy at once: this many kills running, each worth at least
 * this speed. The first is from one to two, the second from two to three.
 */
export const CROWD_STEPS = [
  { kills: 3, speed: 3 },
  { kills: 3, speed: 4 },
] as const;

/** What an enemy getting through costs, in seconds. */
export const BREACH_COST = 3;

/** What a kill is worth before the multipliers, by how many operators it took at the least. */
export const BASE = [0, 100, 300, 600] as const;

/** The speed multiplier: full until `SPEED_FULL` seconds after a kill, and ×1 from `SPEED_EMPTY`. */
export const SPEED_MAX = 5;
export const SPEED_FULL = 0.4;
export const SPEED_EMPTY = 4;

/** How long a chain has to be for each × it is worth: ×1, ×2, ×3, ×4. */
export const CHAIN_STEPS = [0, 5, 12, 24] as const;

/** The grades, and the score each course asks for each of them. */
export const RANKS = [
  "入門",
  "五級",
  "三級",
  "一級",
  "初段",
  "二段",
  "三段",
  "五段",
  "名人",
] as const;

export const GRADES: Readonly<Record<CourseId, readonly number[]>> = {
  D4: [0, 5e3, 15e3, 40e3, 80e3, 130e3, 200e3, 300e3, 450e3],
  A4: [0, 4e3, 12e3, 30e3, 65e3, 110e3, 170e3, 260e3, 400e3],
  S4: [0, 2e3, 6e3, 15e3, 35e3, 70e3, 120e3, 200e3, 320e3],
};

/** What a score is worth in grades, and how much more the next one asks for. */
export function rankOf(
  id: CourseId,
  score: number,
): { name: string; next: { name: string; short: number } | null } {
  const grades = GRADES[id];
  const i = grades.findLastIndex((g) => score >= g);
  return {
    name: RANKS[i],
    next: i + 1 < grades.length
      ? { name: RANKS[i + 1], short: grades[i + 1] - score }
      : null,
  };
}

/** Seconds a lane stays empty after its enemy goes — less when there is no other to look at. */
const REFILL = 0.22;
const REFILL_ALONE = 0.08;

/** How often a new enemy copies one already on the field, once the round is under way. */
const TWIN_CHANCE = 0.12;

/** What differs between the courses: how long an enemy takes to arrive, and how far it is. */
interface Pace {
  /** Seconds from appearing to arriving, at the start of the round and at the end. */
  arrive: readonly [number, number];
  /** How often an enemy is one, two or three operators away, at the start and at the end. */
  spread: readonly [readonly number[], readonly number[]];
  /** Seconds without an operator before the pad shows one that helps. */
  patience: number;
}

const PACE: Readonly<Record<CourseId, Pace>> = {
  D4: { arrive: [13, 6.5], spread: [[75, 25], [35, 65]], patience: 3 },
  A4: { arrive: [15, 8], spread: [[70, 30], [35, 65]], patience: 3.5 },
  S4: { arrive: [22, 12], spread: [[70, 28, 2], [25, 50, 25]], patience: 5 },
};

/** Someone who has never finished a kill on a course is shown the way, this many kills long. */
const GUIDED_KILLS = 4;

/** An enemy. */
export interface Enemy {
  id: number;
  /** Which lane it is in. Moves up by one if a lane before it closes. */
  lane: number;
  /** Its pose, as an index into the course's elements. It does not change. */
  pose: number;
  /** How far it has come: 0 where it appears, 1 at the player. */
  progress: number;
  /** Seconds since it appeared. */
  age: number;
  /** Where the player stood when it became fair game: at its arrival or the last kill, the later. */
  from: number;
  /** How many operators the player had used by then. */
  since: number;
}

/** One enemy shot, and why it was worth what it was. */
export interface Kill {
  enemy: Enemy;
  /** The operators since the last kill, first pressed first. */
  word: readonly Op[];
  /** The fewest that would have done. */
  par: number;
  /** Whether it was done in that many. */
  clean: boolean;
  /** Seconds since the last kill. */
  seconds: number;
  speed: number;
  chainTimes: number;
  /** How many went at once. */
  together: number;
  points: number;
}

export type GameEvent =
  | { type: "spawn"; enemy: Enemy }
  | { type: "op"; op: Op; from: number; to: number }
  | { type: "kill"; kills: readonly Kill[]; tier: number; stepped: boolean }
  /** A chain ended: by a kill that took the long way round, or by an enemy arriving. */
  | { type: "break"; chain: number; why: "detour" | "breach" }
  | { type: "breach"; enemy: Enemy }
  /** From now on so many come at once: one more than before, or one fewer. */
  | { type: "crowd"; size: number; more: boolean }
  /** One of the last seconds of the round. */
  | { type: "tick"; left: number }
  | { type: "over"; best: boolean };

/**
 * - `ready`: the field is set and the clock waits for the first operator.
 * - `playing`, `paused`, `over`: as they say.
 */
export type Phase = "title" | "ready" | "playing" | "paused" | "over";

/** What a finished round comes to. */
export interface Tally {
  kills: number;
  /** Operators pressed. */
  ops: number;
  clean: number;
  longest: number;
  /** The kill that scored most. */
  finest: Kill | null;
}

const blank = (): Tally => ({
  kills: 0,
  ops: 0,
  clean: 0,
  longest: 0,
  finest: null,
});

/** An operator, and the step it was pressed at. */
export interface Press {
  tick: number;
  op: Op;
}

export interface GameOptions {
  /** Random numbers in [0, 1), which each round's seed is drawn from. */
  random?: () => number;
  /** Where the best scores are kept. `null` keeps none — the title's demonstration. */
  store?: Pick<Storage, "getItem" | "setItem"> | null;
}

/** The × a speed is worth, by how long it has been since the last kill. */
export function speedAt(seconds: number): number {
  const t = (seconds - SPEED_FULL) / (SPEED_EMPTY - SPEED_FULL);
  return SPEED_MAX - (SPEED_MAX - 1) * Math.min(1, Math.max(0, t));
}

/** Which step a chain is on: 0 for ×1, up to 3 for ×4. */
export function tierOf(chain: number): number {
  let tier = 0;
  while (
    tier + 1 < CHAIN_STEPS.length && chain >= CHAIN_STEPS[tier + 1]
  ) tier += 1;
  return tier;
}

/** A repeatable stream of random numbers (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Game {
  phase: Phase = "title";
  course: Course = COURSES.D4;
  /** The player's pose. */
  pose = 0;
  enemies: Enemy[] = [];
  /** How many enemies come at once just now. They are in the lanes 0 up to this. */
  crowd = 1;
  score = 0;
  /** The best this course has seen, before this round. */
  best = 0;
  chain = 0;
  /** Seconds left. */
  left = ROUND;
  /** Seconds since the last kill, or since the round began. */
  sinceKill = 0;
  /** The operators since the last kill. */
  word: Op[] = [];
  tally: Tally = blank();
  /** What the round's enemies are drawn from. This and `log` are the whole of it. */
  seed = 0;
  /** Steps since the first operator. */
  ticks = 0;
  /** Every operator of the round, in order. */
  log: Press[] = [];

  #seeds: () => number;
  #owed = 0;
  #random: () => number;
  #store: GameOptions["store"];
  #events: GameEvent[] = [];
  #listeners = new Set<() => void>();
  #refill: number[] = [];
  /** Quick kills in a row, towards the next of `CROWD_STEPS`. */
  #quick = 0;
  #nextId = 1;
  #idle = 0;
  #anchor = 0;
  #guided = false;
  #hint: { op: Op; enemy: Enemy } | null = null;

  constructor(options: GameOptions = {}) {
    this.#seeds = options.random ?? Math.random;
    this.#random = this.#seeds;
    this.#store = options.store ?? null;
  }

  /** The chain's step, 0 to 3. */
  get tier(): number {
    return tierOf(this.chain);
  }

  /** What the speed is worth right now. */
  get speed(): number {
    return speedAt(this.sinceKill);
  }

  /**
   * An operator that helps, and the enemy it helps with — while the player is being shown the way,
   * or has stopped to think for longer than the course allows for.
   */
  get hint(): { op: Op; enemy: Enemy } | null {
    return this.#hint;
  }

  /** The best score kept for a course. */
  bestOf(id: CourseId): number {
    try {
      return Number(this.#store?.getItem(`gun-shooter:best:${id}`)) || 0;
    } catch {
      return 0; // Storage may be closed to the page.
    }
  }

  /**
   * Sets a round up. The clock waits for the first operator.
   *
   * @param id The course
   * @param seed What its enemies are drawn from: the same seed and the same presses are the same
   * round
   */
  start(
    id: CourseId = this.course.id,
    seed: number = Math.floor(this.#seeds() * 2 ** 32),
  ): void {
    this.course = COURSES[id];
    this.seed = seed >>> 0;
    this.#random = seeded(this.seed);
    this.ticks = 0;
    this.log = [];
    this.#owed = 0;
    this.phase = "ready";
    this.pose = 0;
    this.enemies = [];
    this.score = 0;
    this.best = this.bestOf(id);
    this.chain = 0;
    this.left = ROUND;
    this.sinceKill = 0;
    this.word = [];
    this.tally = blank();
    this.#events = [];
    this.#idle = 0;
    this.#anchor = 0;
    this.#guided = this.best === 0;
    this.crowd = 1;
    this.#quick = 0;
    this.#refill = [0];
    // One operator away: the first thing a round asks is easy.
    this.#spawn(0, 1);
    this.#advise();
    this.#emit();
  }

  /** Back to the title. */
  leave(): void {
    this.phase = "title";
    this.enemies = [];
    this.#events = [];
    this.#hint = null;
    this.#emit();
  }

  pause(): void {
    if (this.phase !== "playing") return;
    this.phase = "paused";
    this.#emit();
  }

  resume(): void {
    if (this.phase !== "paused") return;
    this.phase = "playing";
    this.#emit();
  }

  /**
   * One operator. The pose changes at once and any enemy in the new one is shot at once, so a
   * player ahead of the animation is never held up by it.
   *
   * @param op The operator
   * @returns Whether it was taken
   */
  press(op: Op): boolean {
    if (this.phase === "ready") {
      this.phase = "playing";
      this.#emit();
    }
    if (this.phase !== "playing") return false;
    const from = this.pose;
    this.pose = run(this.course, from, [op]);
    this.word.push(op);
    this.tally.ops += 1;
    this.log.push({ tick: this.ticks, op });
    this.#idle = 0;
    this.#events.push({ type: "op", op, from, to: this.pose });
    const hit = this.enemies.filter((e) => e.pose === this.pose);
    if (hit.length > 0) this.#shoot(hit);
    this.#advise();
    return true;
  }

  /**
   * Moves time on as a screen does it: in whole steps, keeping what is left over for next time. A
   * round played this way comes out the same however the frames fell.
   *
   * @param dt Seconds
   */
  advance(dt: number): void {
    this.#owed += dt;
    while (this.#owed >= STEP) {
      this.#owed -= STEP;
      this.step();
    }
  }

  /** Moves time on by one step. */
  step(): void {
    if (this.phase !== "playing") return;
    this.ticks += 1;
    this.update(STEP);
  }

  /**
   * Moves time on.
   *
   * @param dt Seconds
   */
  update(dt: number): void {
    if (this.phase !== "playing") return;
    const before = this.left;
    this.left = Math.max(0, this.left - dt);
    this.sinceKill += dt;
    this.#idle += dt;

    const pace = PACE[this.course.id];
    const t = 1 - this.left / ROUND;
    const arrive = pace.arrive[0] + (pace.arrive[1] - pace.arrive[0]) * t;
    for (const enemy of [...this.enemies]) {
      enemy.age += dt;
      enemy.progress += dt / arrive;
      if (enemy.progress >= 1) this.#breach(enemy);
    }

    for (let lane = 0; lane < this.crowd; lane++) {
      if (this.enemies.some((e) => e.lane === lane)) continue;
      this.#refill[lane] -= dt;
      if (this.#refill[lane] <= 0) this.#spawn(lane);
    }

    const second = Math.ceil(this.left);
    if (second <= 10 && second > 0 && second < Math.ceil(before)) {
      this.#events.push({ type: "tick", left: second });
    }
    this.#advise();
    if (this.left <= 0) this.#finish();
  }

  /** What has happened since this was last asked. */
  drain(): GameEvent[] {
    const out = this.#events;
    this.#events = [];
    return out;
  }

  /**
   * Is told when the phase changes — the title, a round, its end — and at nothing smaller: what
   * moves within a round is drawn every frame anyway.
   */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #emit(): void {
    for (const listener of this.#listeners) listener();
  }

  #shoot(hit: readonly Enemy[]): void {
    const { distance } = this.course;
    const word = this.word;
    const clean = hit.some((e) =>
      this.tally.ops - e.since === distance[e.from][e.pose]
    );
    // Speed pays for composing, not for hammering keys until something goes off.
    const speed = clean ? Math.round(this.speed * 10) / 10 : 1;
    const before = this.tier;
    const broken = clean ? 0 : this.chain;
    this.chain = clean ? this.chain + hit.length : 0;
    const chainTimes = this.tier + 1;

    const kills = hit.map((enemy): Kill => {
      const par = distance[enemy.from][enemy.pose];
      const points = Math.round(
        BASE[par] * speed * chainTimes * hit.length / 10,
      ) * 10;
      return {
        enemy,
        word,
        par,
        clean,
        seconds: this.sinceKill,
        speed,
        chainTimes,
        together: hit.length,
        points,
      };
    });

    const tally = this.tally;
    for (const kill of kills) {
      this.score += kill.points;
      if (kill.points > (tally.finest?.points ?? 0)) tally.finest = kill;
    }
    tally.kills += hit.length;
    if (clean) tally.clean += hit.length;
    tally.longest = Math.max(tally.longest, this.chain);

    this.enemies = this.enemies.filter((e) => !hit.includes(e));
    for (const e of hit) {
      this.#refill[e.lane] = this.crowd === 1 ? REFILL_ALONE : REFILL;
    }
    this.#rebase();
    if (broken >= CHAIN_STEPS[1]) {
      this.#events.push({ type: "break", chain: broken, why: "detour" });
    }
    this.#events.push({
      type: "kill",
      kills,
      tier: this.tier,
      stepped: this.tier > before,
    });
    this.#hurry(clean ? speed : 0);
  }

  /** Counts a kill towards one more enemy at once. */
  #hurry(speed: number): void {
    if (this.crowd >= LANES) return;
    const step = CROWD_STEPS[this.crowd - 1];
    this.#quick = speed >= step.speed ? this.#quick + 1 : 0;
    if (this.#quick < step.kills) return;
    this.#quick = 0;
    this.crowd += 1;
    this.#refill.push(REFILL);
    this.#events.push({ type: "crowd", size: this.crowd, more: true });
  }

  /** From here, every enemy's shortest word is counted afresh. */
  #rebase(): void {
    this.word = [];
    this.sinceKill = 0;
    this.#anchor = this.pose;
    for (const e of this.enemies) {
      e.from = this.#anchor;
      e.since = this.tally.ops;
    }
  }

  #breach(enemy: Enemy): void {
    this.enemies = this.enemies.filter((e) => e !== enemy);
    this.left = Math.max(0, this.left - BREACH_COST);
    if (this.chain >= CHAIN_STEPS[1]) {
      this.#events.push({ type: "break", chain: this.chain, why: "breach" });
    }
    this.chain = 0;
    this.#quick = 0;
    this.#events.push({ type: "breach", enemy });
    if (this.crowd === 1) {
      this.#refill[enemy.lane] = REFILL * 2;
      return;
    }
    // Its lane closes, and the ones past it move up.
    this.crowd -= 1;
    this.#refill.splice(enemy.lane, 1);
    for (const e of this.enemies) if (e.lane > enemy.lane) e.lane -= 1;
    this.#events.push({ type: "crowd", size: this.crowd, more: false });
  }

  #spawn(lane: number, distance: number | null = null): void {
    const { course } = this;
    const row = course.distance[this.pose];
    const live = new Set(this.enemies.map((e) => e.pose));
    const pace = PACE[course.id];
    const t = 1 - this.left / ROUND;

    let pose = -1;
    if (t > 0.15 && live.size > 0 && this.#random() < TWIN_CHANCE) {
      pose = this.#pick([...live].filter((p) => p !== this.pose));
    }
    if (pose === -1) {
      const weights = pace.spread[0].map((w, i) =>
        w + (pace.spread[1][i] - w) * t
      );
      const want = distance ?? this.#weigh(weights) + 1;
      // A pose that far off that nobody is in yet; failing that, any that nobody is in.
      const free = row.map((_, g) => g).filter((g) =>
        g !== this.pose && !live.has(g)
      );
      const near = free.filter((g) => row[g] === want);
      pose = this.#pick(near.length > 0 ? near : free);
    }

    const enemy: Enemy = {
      id: this.#nextId++,
      lane,
      pose,
      progress: 0,
      age: 0,
      from: this.pose,
      since: this.tally.ops,
    };
    this.enemies.push(enemy);
    this.#events.push({ type: "spawn", enemy });
  }

  #pick(from: readonly number[]): number {
    return from.length === 0
      ? -1
      : from[Math.floor(this.#random() * from.length)];
  }

  /** An index, as often as its weight says. */
  #weigh(weights: readonly number[]): number {
    let x = this.#random() * weights.reduce((a, b) => a + b, 0);
    return Math.max(0, weights.findIndex((w) => (x -= w) < 0));
  }

  #advise(): void {
    const wanted = this.phase === "ready" ||
      this.#idle > PACE[this.course.id].patience ||
      (this.#guided && this.tally.kills < GUIDED_KILLS);
    const enemy = wanted ? this.nearest() : null;
    const op = enemy === null ? null : this.#helps(enemy);
    this.#hint = op === null ? null : { op, enemy: enemy! };
  }

  /** The enemy fewest operators away, and of those the closest to arriving. */
  nearest(): Enemy | null {
    const row = this.course.distance[this.pose];
    return this.enemies.reduce<Enemy | null>((best, e) => {
      if (best === null || row[e.pose] < row[best.pose]) return e;
      return row[e.pose] === row[best.pose] && e.progress > best.progress
        ? e
        : best;
    }, null);
  }

  /** The next operator towards an enemy, keeping to the one already advised while it still helps. */
  #helps(enemy: Enemy): Op | null {
    const { next, distance } = this.course;
    const left = distance[this.pose][enemy.pose];
    const good = (Object.keys(next) as Op[]).filter((op) =>
      distance[next[op][this.pose]][enemy.pose] === left - 1
    );
    const kept = this.#hint?.op;
    if (kept !== undefined && good.includes(kept)) return kept;
    return good[0] ?? null;
  }

  #finish(): void {
    this.phase = "over";
    const best = this.score > this.best;
    if (best) {
      try {
        this.#store?.setItem(
          `gun-shooter:best:${this.course.id}`,
          String(this.score),
        );
      } catch { /* Storage may be closed to the page. */ }
    }
    this.#events.push({ type: "over", best });
    this.#emit();
  }
}

/**
 * The browser's storage, looked up only when it is used: this module is also loaded on the server,
 * to render the page.
 */
export const shelf: Pick<Storage, "getItem" | "setItem"> = {
  getItem: (key) => globalThis.localStorage?.getItem(key) ?? null,
  setItem: (key, value) => globalThis.localStorage?.setItem(key, value),
};

/**
 * The game on the screen. One instance, shared by the island and the engine, which are compiled as
 * one graph.
 */
export const game = new Game({ store: shelf });
