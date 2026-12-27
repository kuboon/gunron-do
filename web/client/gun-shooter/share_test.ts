/// <reference lib="deno.ns" />

import { deepStrictEqual, equal } from "node:assert/strict";

import { cardUrl, type Round } from "./share.ts";

const round: Round = {
  course: "さいころ",
  rank: "初段",
  score: 35120,
  kills: 61,
  chain: 24,
  rec: "BBAbc-_9",
};

Deno.test("the card's link names the template beside the page, and the round", () => {
  for (
    const pathname of ["/gun-shooter", "/gun-shooter/", "/gun-shooter.html"]
  ) {
    const url = new URL(cardUrl(round, { host: "example.com", pathname }));
    equal(url.origin + url.pathname, "https://og.kbn.one/share");
    deepStrictEqual(Object.fromEntries(url.searchParams), {
      tmpl: "example.com/gun-shooter/og.json",
      course: "さいころ",
      rank: "初段",
      score: "35,120",
      kills: "61",
      chain: "24",
      rec: "BBAbc-_9",
    });
  }
});

Deno.test("a preview posts its own template", () => {
  const url = new URL(
    cardUrl(round, { host: "example.com", pathname: "/pr/gun-shooter" }),
  );
  equal(url.searchParams.get("tmpl"), "example.com/pr/gun-shooter/og.json");
});
