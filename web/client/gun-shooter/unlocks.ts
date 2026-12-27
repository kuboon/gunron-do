/**
 * Telling GameCenter which grades the player has reached, and the player what came of it.
 *
 * It watches `game`, the one round on the screen that a player's own hands are playing. The title's
 * demonstration and a posted replay are other instances of `Game`, so neither can earn anything.
 *
 * A player who came in from the hub carries a launch token, and the SDK records an unlock there and
 * then. Anyone else has it queued on this device, and the result sheet offers one link that records
 * the queue. Without a token the SDK cannot ask the hub what it already has, so what has been handed
 * to it is remembered here too: a grade is offered once and not after every round.
 *
 * Browser-only: until {@link Unlocks.start} is called, there is nothing waiting and nothing is sent.
 */

import { GameCenter } from "@kuboon/game-center-sdk";

import { gameCenterId } from "../gamecenter.ts";
import { ACHIEVEMENTS, earnedBy, GAMECENTER_ID } from "./achievements.ts";
import { type Game, game, type Phase, shelf } from "./game.ts";
import { COURSE_IDS } from "./groups.ts";

/** Where the keys already handed to the SDK are kept. */
const STORAGE_KEY = "gun-shooter:unlocks";

/** What is asked of the SDK. */
export type Center = Pick<
  GameCenter,
  "unlock" | "claimUrl" | "pending" | "ready" | "player" | "achievements"
>;

/** What has come of the grades since the last result was read. */
export interface News {
  /** The grades the hub has answered for, the lowest first. */
  recorded: readonly string[];
  /** Whether it should have recorded one by itself, and did not. */
  failed: boolean;
}

export class Unlocks {
  readonly #game: Game;
  readonly #store: typeof shelf;
  #center: Center | null = null;
  #sent = new Set<string>();
  #recorded = new Set<string>();
  #failed = false;
  #listeners = new Set<() => void>();

  /**
   * @param game Whose rounds count
   * @param store Where the keys already handed to the SDK are kept
   */
  constructor(game: Game, store: typeof shelf) {
    this.#game = game;
    this.#store = store;
  }

  /**
   * Wakes the SDK and starts watching. Called as early as there is a page, because the SDK takes the
   * launch token out of the address bar as it starts.
   *
   * @param connect Makes the SDK
   */
  start(
    connect: () => Center = () =>
      GameCenter.init({ gameId: gameCenterId(GAMECENTER_ID) }),
  ): void {
    if (this.#center !== null) return;
    this.#center = connect();
    this.#sent = new Set(this.#read());

    let was: Phase = this.#game.phase;
    this.#game.subscribe(() => {
      const { phase, course, score } = this.#game;
      if (phase === "over") this.#send(earnedBy(course.id, score));
      else if (was === "over") {
        // The result has been read. What came in on the title is kept for the next one.
        this.#recorded.clear();
        this.#failed = false;
      }
      was = phase;
    });
    void this.#catchUp(this.#center);
  }

  /** Settles what was earned before this page was opened. */
  async #catchUp(center: Center): Promise<void> {
    const waiting = center.pending.map(({ key }) => key);
    // The SDK sends its own queue on the way up, when it has a token to send it with.
    await center.ready;
    const left = new Set(center.pending.map(({ key }) => key));
    for (const key of waiting) if (!left.has(key)) this.#recorded.add(key);

    // What the hub has from another device is not news on this one.
    for (const { key, unlocked } of await center.achievements() ?? []) {
      if (unlocked) this.#sent.add(key);
    }
    // The best scores kept here are rounds that were played, too.
    for (const id of COURSE_IDS) {
      const best = this.#game.bestOf(id);
      if (best > 0) this.#send(earnedBy(id, best));
    }
    this.#emit();
  }

  /** What there is to tell the player on the result. */
  get news(): News {
    return {
      recorded: ACHIEVEMENTS.filter(({ key }) => this.#recorded.has(key))
        .map(({ title }) => title),
      failed: this.#failed,
    };
  }

  /** Where the player records everything waiting, or `null` when nothing is. */
  get claimUrl(): string | null {
    return this.#center?.claimUrl() ?? null;
  }

  /** How many are waiting on this device. */
  get pending(): number {
    return this.#center?.pending.length ?? 0;
  }

  /** Is told when what is waiting, or the news, may have changed. */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #send(keys: readonly string[]): void {
    for (const key of keys) {
      if (this.#sent.has(key)) continue;
      this.#sent.add(key);
      // Written down only once the SDK has it, recorded or queued: a page closed before that would
      // otherwise lose it.
      const center = this.#center!;
      void center.unlock(key).then(({ recorded }) => {
        this.#write(key);
        if (recorded) this.#recorded.add(key);
        // Only a player the hub sent here was promised it. For anyone else the link is the way.
        else if (center.player !== null) this.#failed = true;
        this.#emit();
      });
    }
  }

  #read(): string[] {
    try {
      const raw = JSON.parse(this.#store.getItem(STORAGE_KEY) ?? "[]");
      return Array.isArray(raw) ? raw.filter((k) => typeof k === "string") : [];
    } catch {
      return []; // Storage may be closed to the page.
    }
  }

  #write(key: string): void {
    try {
      const keys = new Set([...this.#read(), key]);
      this.#store.setItem(STORAGE_KEY, JSON.stringify([...keys]));
    } catch { /* Storage may be closed to the page. */ }
  }

  #emit(): void {
    for (const listener of this.#listeners) listener();
  }
}

/** The one the screen uses. */
export const unlocks = new Unlocks(game, shelf);
