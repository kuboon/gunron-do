/**
 * A round, written down: small enough for a link, and enough to play it again.
 *
 * The rules are a function of the course, the seed the enemies are drawn from, and which operator
 * was pressed at which step of the clock. So that is all a recording holds, and playing it back is
 * playing the game: the enemies, the points and the grade come out of the same `Game`, and nothing
 * a link says about its score has to be believed.
 *
 * It is written in the 64 characters a URL carries as they are. Each press is the steps since the
 * last one and the operator in one number, five bits to a character with the sixth for "more to
 * come" — two characters for anything pressed within three seconds of the one before, so a round
 * is a hundred or two for most and under a thousand for the quickest hands.
 */

import { Game, type Press, RULES, STEP } from "./game.ts";
import { type CourseId, OPS } from "./groups.ts";

/** What it takes to play a round again. */
export interface Recording {
  course: CourseId;
  seed: number;
  presses: readonly Press[];
}

const DIGITS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** The courses by the letter that stands for each. The order is the format; only add to it. */
const COURSES: readonly CourseId[] = ["D4", "S4", "A4"];

/** Six characters hold the 32 bits of a seed. */
const SEED_LENGTH = 6;

/** Longer than any round: what is past it is not a recording. */
const LONGEST = 4000;

/** Writes a round down. */
export function encode({ course, seed, presses }: Recording): string {
  let out = DIGITS[RULES] + DIGITS[COURSES.indexOf(course)];
  let rest = seed >>> 0;
  for (let i = 0; i < SEED_LENGTH; i++) {
    out += DIGITS[rest % 64];
    rest = Math.floor(rest / 64);
  }
  let last = 0;
  for (const { tick, op } of presses) {
    let n = (tick - last) * OPS.length + OPS.indexOf(op);
    last = tick;
    while (n >= 32) {
      out += DIGITS[32 + n % 32];
      n = Math.floor(n / 32);
    }
    out += DIGITS[n];
  }
  return out;
}

/**
 * Reads one back.
 *
 * @param text What `encode` wrote
 * @returns The round, or `null` when it is not one, or was played by other rules than these
 */
export function decode(text: string): Recording | null {
  if (text.length > LONGEST) return null;
  const digits = [...text].map((c) => DIGITS.indexOf(c));
  if (digits.includes(-1) || digits[0] !== RULES) return null;
  const course = COURSES[digits[1]];
  if (course === undefined || digits.length < 2 + SEED_LENGTH) return null;
  const seed = digits.slice(2, 2 + SEED_LENGTH)
    .reduceRight((n, d) => n * 64 + d, 0);
  if (seed >= 2 ** 32) return null;

  const presses: Press[] = [];
  let tick = 0;
  let n = 0;
  let place = 1;
  for (const d of digits.slice(2 + SEED_LENGTH)) {
    n += (d % 32) * place;
    if (d >= 32) {
      place *= 32;
      continue;
    }
    tick += Math.floor(n / OPS.length);
    presses.push({ tick, op: OPS[n % OPS.length] });
    n = 0;
    place = 1;
  }
  // Cut off in the middle of a press, or without the first one, which is what starts the clock.
  if (place !== 1 || presses[0]?.tick !== 0) return null;
  return { course, seed, presses };
}

/** Writes down the round a game has just played. */
export function record(game: Game): string {
  return encode({
    course: game.course.id,
    seed: game.seed,
    presses: game.log,
  });
}

/** Plays a recording. Its `game` is there to be drawn, as any other is. */
export class Playback {
  readonly game = new Game();
  readonly #recording: Recording;
  #next = 0;
  #owed = 0;

  constructor(recording: Recording) {
    this.#recording = recording;
    this.rewind();
  }

  /** Back to before the first operator. */
  rewind(): void {
    this.#next = 0;
    this.#owed = 0;
    this.game.start(this.#recording.course, this.#recording.seed);
  }

  /**
   * Moves the recording on, pressing what was pressed when it was.
   *
   * @param dt Seconds
   */
  advance(dt: number): void {
    this.#owed += dt;
    while (this.#owed >= STEP) {
      this.#owed -= STEP;
      this.#step();
    }
  }

  /** Runs the rest of it at once. */
  finish(): void {
    while (this.game.phase !== "over") this.#step();
  }

  #step(): void {
    const { presses } = this.#recording;
    while (
      this.#next < presses.length &&
      presses[this.#next].tick <= this.game.ticks
    ) {
      this.game.press(presses[this.#next].op);
      this.#next += 1;
    }
    this.game.step();
  }
}

/** What a recording came to: the game, as its last second left it. */
export function outcome(recording: Recording): Game {
  const playback = new Playback(recording);
  playback.finish();
  playback.game.drain();
  return playback.game;
}
