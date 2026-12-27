/**
 * Telling GameCenter which grades the player has reached.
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
import { earnedBy, GAMECENTER_ID } from "./achievements.ts";
import { type Game, game, shelf } from "./game.ts";
import { COURSE_IDS } from "./groups.ts";

/** Where the keys already handed to the SDK are kept. */
const STORAGE_KEY = "gun-shooter:unlocks";

/** What is asked of the SDK. */
export type Center = Pick<
  GameCenter,
  "unlock" | "claimUrl" | "pending" | "ready"
>;

export class Unlocks {
  readonly #game: Game;
  readonly #store: typeof shelf;
  #center: Center | null = null;
  #sent = new Set<string>();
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

    // The best scores kept here from before are rounds that were played, too.
    for (const id of COURSE_IDS) {
      const best = this.#game.bestOf(id);
      if (best > 0) this.#send(earnedBy(id, best));
    }
    this.#game.subscribe(() => {
      const { phase, course, score } = this.#game;
      if (phase === "over") this.#send(earnedBy(course.id, score));
    });
    // The SDK sends its own queue on the way up, when it has a token to send it with.
    void this.#center.ready.then(() => this.#emit());
  }

  /** Where the player records everything waiting, or `null` when nothing is. */
  get claimUrl(): string | null {
    return this.#center?.claimUrl() ?? null;
  }

  /** How many are waiting on this device. */
  get pending(): number {
    return this.#center?.pending.length ?? 0;
  }

  /** Is told when what is waiting may have changed. */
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
      void this.#center!.unlock(key).then(() => {
        this.#write(key);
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
