/**
 * What the eight rooms are called and what colour they are.
 *
 * The names are the eight trigrams of the 易. They come in four opposite pairs — 天 and 地, 火 and
 * 水, 雷 and 風, 山 and 沢 — each the other with every line changed, which is just how the
 * hypercube's rooms come: every room touches all the others but the one across from it.
 */

import { type Room, ROOMS } from "./hypercube.ts";

export interface RoomLook {
  name: string;
  reading: string;
  /** The tiles, in full light. */
  color: readonly [number, number, number];
  /** Text on that colour. */
  ink: string;
  /** The trigram from the bottom line up: true is whole, false is broken. */
  lines: readonly [boolean, boolean, boolean];
}

const DARK = "#1d2230";
const LIGHT = "#ffffff";

const LOOKS: Readonly<Record<string, RoomLook>> = {
  "1": {
    name: "天",
    reading: "てん",
    color: [226, 232, 240],
    ink: DARK,
    lines: [true, true, true],
  },
  "-1": {
    name: "地",
    reading: "ち",
    color: [158, 112, 72],
    ink: LIGHT,
    lines: [false, false, false],
  },
  "2": {
    name: "火",
    reading: "ひ",
    color: [226, 88, 70],
    ink: LIGHT,
    lines: [true, false, true],
  },
  "-2": {
    name: "水",
    reading: "みず",
    color: [62, 116, 208],
    ink: LIGHT,
    lines: [false, true, false],
  },
  "3": {
    name: "雷",
    reading: "かみなり",
    color: [246, 200, 62],
    ink: DARK,
    lines: [true, false, false],
  },
  "-3": {
    name: "風",
    reading: "かぜ",
    color: [94, 206, 212],
    ink: DARK,
    lines: [false, true, true],
  },
  "4": {
    name: "山",
    reading: "やま",
    color: [84, 156, 82],
    ink: LIGHT,
    lines: [false, false, true],
  },
  "-4": {
    name: "沢",
    reading: "さわ",
    color: [176, 124, 214],
    ink: LIGHT,
    lines: [true, true, false],
  },
};

export function look(room: Room): RoomLook {
  return LOOKS[String(room)];
}

/** The room a name belongs to. */
export function room(name: string): Room {
  const found = ROOMS.find((room) => look(room).name === name);
  if (found === undefined) throw new Error(`No room called ${name}`);
  return found;
}

/** A room's colour for CSS. */
export function css(room: Room): string {
  return `rgb(${look(room).color.join(" ")})`;
}
