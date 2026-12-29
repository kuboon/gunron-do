/**
 * The five stages.
 *
 * Each one adds a single thing to the last. The faces and the bars were picked by a search over
 * random ones for stages where the thing that is new cannot be ignored; `rules_test.ts` holds them
 * to that, and to the number of windows each is said to take.
 *
 * Everyone starts in 天, stood with 火 overhead and 水 underfoot.
 */

import type { Room } from "./hypercube.ts";
import type { Stage } from "./rules.ts";
import { room } from "./rooms.ts";

const [天, 地, 火, 水, 雷, 風, 山, 沢] = [..."天地火水雷風山沢"].map(room);

const start = { room: 天, overhead: 火 };

const nothing = {
  keys: [],
  plates: [],
  bars: [],
  brittle: false,
  watch: [],
} as const;

/** Bars over every window into a room but the one its gate stands on. */
function fenced(gate: { room: Room; beyond: Room }): Stage["bars"] {
  return [天, 地, 火, 水, 雷, 風, 山, 沢]
    .filter((other) =>
      Math.abs(other) !== Math.abs(gate.room) && other !== gate.beyond
    )
    .map((other) => ({ between: [gate.room, other], shut: true }));
}

export const STAGES: readonly Stage[] = [
  {
    ...nothing,
    name: "横向きのゲート",
    lead: "ゲートのある面を床にして、くぐる。",
    start,
    gate: { room: 天, beyond: 雷 },
  },
  {
    ...nothing,
    name: "天井のゲート",
    lead: "鍵を拾ってから、ゲートへ。鍵も、その面が床のときだけ取れる。",
    start,
    gate: { room: 天, beyond: 火 },
    keys: [{ room: 雷, beyond: 沢 }],
  },
  {
    ...nothing,
    name: "格子と踏み板",
    lead: "踏み板に乗ると、閉じた格子は開き、開いた格子は閉じる。",
    start,
    gate: { room: 火, beyond: 沢 },
    keys: [{ room: 火, beyond: 天 }],
    plates: [{ room: 雷, beyond: 沢 }],
    bars: [
      ...fenced({ room: 火, beyond: 沢 }),
      { between: [風, 山], shut: false },
    ],
  },
  {
    ...nothing,
    name: "一度きりの窓",
    lead: "通った窓は、うしろで閉じる。鍵は 3 つ。",
    start,
    gate: { room: 雷, beyond: 火 },
    keys: [
      { room: 地, beyond: 水 },
      { room: 水, beyond: 沢 },
      { room: 水, beyond: 山 },
    ],
    brittle: true,
  },
  {
    ...nothing,
    name: "まわる番人",
    lead: "窓を 1 つくぐるたびに、番人も 1 部屋進む。鉢合わせると戻される。",
    start,
    gate: { room: 地, beyond: 山 },
    keys: [
      { room: 沢, beyond: 天 },
      { room: 山, beyond: 火 },
    ],
    plates: [{ room: 水, beyond: 雷 }],
    bars: [
      ...fenced({ room: 地, beyond: 山 }),
      { between: [天, 沢], shut: false },
    ],
    watch: [山, 風, 沢, 雷],
  },
];
