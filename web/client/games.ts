/**
 * The games, as the site knows them.
 *
 * One entry per game: what it is called, what it is, and where the two pages that make it up are.
 * The home page lists this, the shell links it, and `server/rules.ts` answers a rules request by
 * looking its slug up here — so adding a game is an entry here, a page, and a Markdown file, and
 * nothing has to be remembered in a fourth place.
 *
 * It is in `client/` because it is mostly text to render and two hrefs, and because the server may
 * read anything here while nothing here may read the server.
 */

import { routes } from "./routes.ts";

/** One game: the screen you play, and the page that explains it. */
export interface Game {
  /** The URL segment, and the name of its directories: `client/{slug}/` and `server/{slug}/`. */
  slug: string;
  title: string;
  /** One line, on the home page and under the title. */
  tagline: string;
  /** What it is, for the `<head>` and the social card. */
  description: string;
  /** The game itself. */
  href: string;
  /** Its rules. */
  rulesHref: string;
  /** A caveat shown beside the link on the home page, while the game is not what it should be. */
  note?: string;
}

export const games: readonly Game[] = [
  {
    slug: "tetra-do",
    title: "テトラ道",
    tagline: "正四面体が元の向きに戻る経路を、盤面からなぞって探す。",
    description:
      "正四面体を120°ずつ回す操作が並んだ盤面を指でなぞり、回転が打ち消し合って" +
      "元の向きに戻る経路を探すパズル。群 A₄ の関係式を、指で覚える。",
    href: routes.tetraDo.href(),
    rulesHref: routes.rules.href({ game: "tetra-do" }),
  },
  {
    slug: "gun-shooter",
    title: "群シューター",
    tagline: "敵とおなじ向きに回せ。60 秒、演算子を速く組むほど高得点。",
    description:
      "手元の立体を 6 つの演算子で回し、迫ってくる敵とおなじ向きにした瞬間に撃ち抜く 60 秒勝負。" +
      "手を多く組むほど、速いほど、むだがないほど高得点。群は D₄・S₄・A₄ の 3 コース。",
    href: routes.gunShooter.href(),
    rulesHref: routes.rules.href({ game: "gun-shooter" }),
  },
  {
    slug: "sci-american-2008",
    title: "3つの群論パズル",
    tagline: "M₁₂・M₂₄・Dotto。Scientific American 2008 のパズルを再現。",
    description:
      "Scientific American 2008年7月号「Simple Groups at Play」で紹介された3つのパズルの再現。" +
      "マシュー群 M₁₂・M₂₄ の並べ替えと、コンウェイ群 Co₀ の 24×24 の表を、決められた操作だけで元に戻す。",
    href: routes.sciAmerican2008.href(),
    rulesHref: routes.rules.href({ game: "sci-american-2008" }),
  },
  {
    slug: "tesserac-do",
    title: "テセラク道",
    tagline: "4 次元の立方体の中を歩く。床になる面は、来た道で変わる。",
    description:
      "8 つの立方体が面でつながった 4 次元の八胞体の中を歩き、小窓をくぐってゲートを目指すパズル。" +
      "どの面が床になるかは、通ってきた窓で変わる。全 5 ステージ。",
    href: routes.tesseracDo.href(),
    rulesHref: routes.rules.href({ game: "tesserac-do" }),
  },
];

/**
 * The game a slug names.
 *
 * @param slug A URL segment, as it arrived from the router — possibly nothing
 * @returns The game, or `null` when no game goes by that name
 */
export function findGame(slug: string | undefined): Game | null {
  return games.find((game) => game.slug === slug) ?? null;
}
