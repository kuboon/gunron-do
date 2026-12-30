/**
 * The game around the walk: which stage it is, whether it is over, what is being said, and the best
 * that has been done so far. One instance, which the engine drives and the island draws.
 */

import type { Room } from "./hypercube.ts";
import { look } from "./rooms.ts";
import { begin, solve, windowsIn } from "./rules.ts";
import { sound } from "./sound.ts";
import { STAGES } from "./stages.ts";
import { type News, Walk } from "./walk.ts";

const BEST_KEY = "tesserac-do:best";
/** How long a line stays on the screen. */
const READING = 3600;
/** How long the gate has to itself before the result covers it. */
const ARRIVAL = 700;

export type Phase = "title" | "walking" | "paused" | "done";

class Session {
  phase: Phase = "title";
  /** Which stage, from 0. */
  index = 0;
  walk: Walk;
  /** The line on the screen, or nothing. */
  line: string | null = null;
  /** The fewest windows each stage has been done in on this device. */
  best: Record<string, number> = {};
  /** Whether this round beat it. */
  fresh = false;

  #listeners = new Set<() => void>();
  #silence: ReturnType<typeof setTimeout> | undefined;
  #pars: number[] | null = null;

  constructor() {
    this.walk = new Walk(STAGES[1]);
    try {
      const kept = JSON.parse(
        globalThis.localStorage?.getItem(BEST_KEY) ?? "{}",
      );
      for (const [name, value] of Object.entries(kept)) {
        if (typeof value === "number") this.best[name] = value;
      }
    } catch { /* nothing kept, or nothing readable */ }
  }

  /** The fewest windows each stage takes. */
  get pars(): readonly number[] {
    return this.#pars ??= STAGES.map((stage) =>
      windowsIn(solve(stage, begin(stage)) ?? [])
    );
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  tell(): void {
    for (const listener of this.#listeners) listener();
  }

  start(index = this.index): void {
    this.index = index;
    this.phase = "walking";
    this.fresh = false;
    this.walk = new Walk(STAGES[index], (news) => this.#hear(news));
    this.say(this.walk.stage.lead, 7000);
  }

  leave(): void {
    this.phase = "title";
    this.walk = new Walk(STAGES[1]);
    this.say(null);
  }

  pause(): void {
    if (this.phase !== "walking" || this.walk.done) return;
    this.phase = "paused";
    this.tell();
  }

  resume(): void {
    if (this.phase !== "paused") return;
    this.phase = "walking";
    this.tell();
  }

  undo(): void {
    if (this.phase !== "walking") return;
    if (this.walk.windows === 0) this.say("まだどの窓もくぐっていない。");
    else this.walk.undo();
  }

  hint(): void {
    if (this.phase !== "walking" || this.walk.riding || this.walk.done) return;
    const deed = this.walk.ask();
    this.say(
      deed === null
        ? "ここからはもう届かない。「1つ戻る」で戻ろう。"
        : deed === "gate"
        ? "ゲートをくぐろう。ゲートを押すと進む。"
        : deed.do === "pass"
        ? `${name(deed.to)}へ。光っている窓をくぐる。`
        : deed.do === "take"
        ? "この部屋の鍵を取る。鍵を押すと取りに行く。"
        : "この部屋の踏み板に乗る。板を押すと乗りに行く。",
      6000,
    );
  }

  /** Puts a line on the screen for a while. */
  say(line: string | null, time = READING): void {
    clearTimeout(this.#silence);
    this.line = line;
    if (line !== null) {
      this.#silence = setTimeout(() => {
        this.line = null;
        this.tell();
      }, time);
    }
    this.tell();
  }

  #hear(news: News): void {
    sound.play(news);
    switch (news.kind) {
      case "through":
        // What was said of the last room is no use in this one; what the stage is about still is.
        if (this.line !== this.walk.stage.lead) this.say(null);
        else this.tell();
        return;
      case "key":
        return this.say(
          news.left === 0
            ? "鍵がそろった。ゲートへ。"
            : `鍵を拾った。あと ${news.left} 本。`,
        );
      case "plate":
        return this.say("格子が入れかわった。");
      case "shut":
        return this.say(
          news.by === "gate"
            ? "この窓の上にはゲートが立っていて、通れない。"
            : news.by === "bars"
            ? "格子が閉じている。踏み板で開く。"
            : "一度通った窓は、もう通れない。",
        );
      case "sideways":
        return this.say("横向きの鍵は取れない。その面を床にしよう。");
      case "locked":
        return this.say(`鍵があと ${news.left} 本いる。`);
      case "caught":
        return this.say("番人と鉢合わせ。元の部屋に戻された。");
      case "done":
        return this.#finish();
      default:
        this.tell();
    }
  }

  #finish(): void {
    const { name } = this.walk.stage;
    const { windows } = this.walk;
    const before = this.best[name];
    this.fresh = before === undefined || windows < before;
    if (this.fresh) {
      this.best[name] = windows;
      try {
        globalThis.localStorage?.setItem(BEST_KEY, JSON.stringify(this.best));
      } catch { /* storage may be unavailable */ }
    }
    this.say(null);
    const { walk } = this;
    setTimeout(() => {
      // Unless the player has gone off somewhere else meanwhile.
      if (this.walk !== walk || this.phase === "title") return;
      this.phase = "done";
      this.tell();
    }, ARRIVAL);
  }
}

function name(room: Room): string {
  return `${look(room).name}の間`;
}

export const session = new Session();
