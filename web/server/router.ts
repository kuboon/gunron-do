/**
 * The site, wired by hand.
 *
 * Route definitions live in `routes.ts` and this file maps them to the pages that render them —
 * the shape a Remix app has. `pageAction` is the whole of the mapping: a page module exports a
 * component and its title, and that is a response.
 *
 * The pages it renders live in `client/`, along with the islands they place: everything the
 * browser is ever given, in the half of the workspace that is type-checked without `deno.ns`. This
 * half has the runtime — the file reads, the bundler, the environment — and hands the other half
 * what it needs to render.
 *
 * A game is two routes. The game itself is named one at a time, because a screen someone wrote is
 * not a row in a table; its rules are a single `:game` route, because every game's rules are the
 * same page with a different Markdown file behind it. `client/games.ts` is the list both are kept
 * honest against, and an unknown slug is a `404` rather than a file read.
 *
 * The rest of the site is mapped the same way as a page. The browser modules and the files under
 * `client/static/` are directories rather than pages, so each is one wildcard route handing off to
 * the thing that serves it.
 *
 * So what is exported is a plain `@remix-run/fetch-router` router. `deno serve router.ts` runs it
 * as the dev server and the build crawls the same object; both need only `fetch`. Nothing here is a
 * framework convention — the directory names, the routes and the deploy rules are all stated here.
 */

import { createRouter, type RouterContext } from "@remix-run/fetch-router";
import { render } from "@remix-run/render-middleware";
import type { RemixNode } from "@remix-run/ui";
import { createFileTree, githubPages } from "@remix-kbn/ssg/site";
import type { FileServerBehavior } from "@remix-kbn/ssg/site";

import { assets, assetsPath } from "./assets.ts";
import { readRules, rulesImage } from "./rules.ts";
import { ogImage, ogPaths, serveOgImage, siteUrl } from "./og/mod.ts";
import { shareTemplate as gunShooterShareTemplate } from "./gun-shooter/share.ts";
import { shareTemplate as tetraDoShareTemplate } from "./tetra-do/share.ts";
import { base } from "../client/base.ts";
import { findGame } from "../client/games.ts";
import type { GameCenterManifest } from "../client/gamecenter.ts";
import { Layout } from "../client/layout.tsx";
import { routes } from "../client/routes.ts";

import * as Home from "../client/pages/index.tsx";
import * as TetraDo from "../client/tetra-do/page.tsx";
import * as TetraDoPlayer from "../client/tetra-do/player.tsx";
import * as GunShooter from "../client/gun-shooter/page.tsx";
import * as GunShooterPlayer from "../client/gun-shooter/player.tsx";
import * as SciAmerican2008 from "../client/sci-american-2008/page.tsx";
import * as TesseracDo from "../client/tesserac-do/page.tsx";
import RulesPage from "../client/pages/rules.tsx";

/** Deploy path prefix. The build strips it back off when writing, so output lands at the root. */
export { base };

/** Where this deploys. The build writes the file this rule would serve. */
export const fileServer: FileServerBehavior = githubPages();

/** What every page module exports. */
interface Page {
  default: () => RemixNode;
  title: string;
  description?: string;
  /** Set by a page that places a client entry, so the shell boots the runtime for it. */
  hydrate?: boolean;
  /** Set by a page that needs a viewport meta of its own — `viewport-fit=cover`, in practice. */
  viewport?: string;
  /** Set by a page that wants the screen rather than the site's header and footer. */
  chrome?: "site" | "bare";
  /** What a `bare` page paints the document, so an overscroll shows its colour and not the site's. */
  background?: string;
  /** Set by a page whose social card carries a picture — a key of `ART` in `og/mod.ts`. */
  art?: string;
  /** Set by a page whose card wants a shorter title than its `<title>`. */
  ogTitle?: string;
  /** Set by a game that records achievements on GameCenter — its manifest, for the `<head>`. */
  gamecenter?: GameCenterManifest;
  /** Set by a page that is there to be framed, not found. */
  noindex?: boolean;
  /** Set by a page that is shown in somebody else's frame, so it must let scrolling through. */
  framed?: boolean;
}

/** A path on this site as an absolute URL when the deploy URL is known, and as the path when not. */
function absolute(path: string): string {
  return siteUrl ? new URL(path, siteUrl.origin).href : path;
}

/**
 * Renders a page module into the shell.
 *
 * The route comes in alongside the module because the page's own path is what its social card is
 * registered under — the card is drawn from the same `title` and `description` the `<head>` gets,
 * so there is one place where a page says what it is called.
 *
 * @param route The route this page answers, for its card's URL
 * @param page The page module — its component, its title, and how it wants to be framed
 * @returns An action for `router.get`
 */
function pageAction(
  route: { href(): string },
  page: Page,
  stands?: { href(): string },
) {
  const image = ogImage(route.href(), page);

  return (context: AppContext): Response =>
    context.render(
      Layout({
        title: page.title,
        description: page.description,
        image,
        viewport: page.viewport,
        chrome: page.chrome,
        background: page.background,
        gamecenter: page.gamecenter,
        noindex: page.noindex,
        framed: page.framed,
        canonical: stands === undefined ? undefined : absolute(stands.href()),
        script: page.hydrate ? clientRuntime : null,
        children: page.default(),
      }),
    );
}

/**
 * Where the client runtime was compiled to, resolved once.
 *
 * The shell writes one `<script>` — `run()`, which hydrates whatever islands a page placed — and
 * this is the URL it needs, plus the chunks to preload behind it. It is resolved here because the
 * bundle does not change while the server runs, and because a page in `client/` cannot ask.
 *
 * One call rather than two, and the same one the renderer makes for each island: `getScriptEntry`
 * is what an asset server answers as of `remix@3.0.0-rc.2`.
 */
const runtime = await assets.getScriptEntry("hydration.ts");
const clientRuntime = { src: runtime.href, preloads: runtime.preloads };

/**
 * The files under `client/static/`, served verbatim at their own names.
 *
 * Addressed from this file rather than from the working directory, so `deno serve`, the build and
 * an editor all find them wherever they are run from.
 */
const staticFiles = await createFileTree({
  rootDir: `${import.meta.dirname}/../client/static`,
  basePath: `${base}/static`,
  cacheControl: "public, max-age=3600",
});

/**
 * The renderer, as middleware.
 *
 * `render({ assets })` puts `context.render(node)` on every request: `renderToStream`, the doctype,
 * the content type, and the two hooks a page tree needs answered — the chunk URL behind each
 * `clientEntry(import.meta.url, …)`, and the fetch behind a frame navigation. It is Remix's own,
 * which is why the asset server is passed to it rather than wrapped: as of `remix@3.0.0-rc.2` it
 * asks for `getScriptEntry` alone, and `@remix-kbn/assets-deno` answers it.
 */
const router = createRouter({ middleware: [render({ assets })] });

/** The request context those middlewares produce — `context.render`, in practice. */
export type AppContext = RouterContext<typeof router>;

// So the actions below type against this app's context rather than the bare default. One
// augmentation for the whole app, which is what a single-router app has.
declare module "@remix-run/fetch-router" {
  interface RouterTypes {
    context: AppContext;
  }
}

router.get(routes.home, pageAction(routes.home, Home));
// One line per game. The screen is bespoke, so it is named here rather than looked up.
router.get(routes.tetraDo, pageAction(routes.tetraDo, TetraDo));
// The replay on its own, framed by X from a Player Card. It stands in for the game's page.
router.get(
  routes.tetraDoPlayer,
  pageAction(routes.tetraDoPlayer, TetraDoPlayer, routes.tetraDo),
);
router.get(routes.gunShooter, pageAction(routes.gunShooter, GunShooter));
router.get(
  routes.gunShooterPlayer,
  pageAction(routes.gunShooterPlayer, GunShooterPlayer, routes.gunShooter),
);
router.get(
  routes.sciAmerican2008,
  pageAction(routes.sciAmerican2008, SciAmerican2008),
);
router.get(routes.tesseracDo, pageAction(routes.tesseracDo, TesseracDo));

// The card a shared round carries. Not a card this site draws — a template og.kbn.one fills in,
// published as one JSON file so a link to a round can show what the round came to. It never
// changes while the server runs, so it is built once, on the way past.
for (
  const [route, template] of [
    [routes.tetraDoOg, tetraDoShareTemplate()],
    [routes.gunShooterOg, gunShooterShareTemplate()],
  ] as const
) {
  router.get(
    route,
    () =>
      new Response(template, {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "public, max-age=3600",
        },
      }),
  );
}

// Every game's rules, from the Markdown file named after it. A slug that is not a game never
// becomes a file name: `findGame` answers first, and a `404` reads as "not mine" to `compose`,
// which is what an unknown game is.
router.get(routes.rules, async (context) => {
  const game = findGame(context.params.game);
  const rules = game === null ? null : await readRules(game);
  if (rules === null) {
    return new Response("Not Found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  return context.render(
    Layout({
      title: `${rules.title} — gunron-do`,
      description: rules.summary,
      image: rulesImage(rules.game),
      // Rules are text: the page places no island, so it ships no JavaScript at all.
      script: null,
      children: RulesPage({
        game: rules.game,
        body: rules.body,
        toc: rules.toc,
      }),
    }),
  );
});

// The three directories, each under its own prefix. A wildcard route is all it takes to hand a
// subtree to something that already serves one. `og/` is a directory only in the finished site —
// nothing is on disk until a card is drawn.
router.map(`${base}/static/*path`, ({ request }) => staticFiles.fetch(request));
router.map(`${assetsPath}/*path`, ({ request }) => assets.fetch(request));
router.map(`${base}/og/*path`, ({ request }) => serveOgImage(request));

/**
 * Where the crawl starts.
 *
 * Everything else is reached by following links, so the home page listing the games is what makes
 * them part of the site.
 *
 * The social cards are the exception, and the reason this is a list rather than just `/`: nothing
 * on the site links to one. An `og:image` is an absolute URL meant for someone else's server, so a
 * crawler that followed it would be leaving — the build is told about them instead. 群シューター's icon
 * is another: only its GameCenter manifest names it, for the hub to show.
 *
 * It is down here rather than up with the other exports because a card is registered as its page's
 * route is wired, and this reads the register.
 */
export const entryPoints: readonly string[] = [
  "/",
  // Prefix-free, like the cards: the build mounts the site under the deploy prefix itself.
  routes.tetraDoOg.href().slice(base.length),
  routes.tetraDoPlayer.href().slice(base.length),
  routes.gunShooterOg.href().slice(base.length),
  routes.gunShooterPlayer.href().slice(base.length),
  `/${GunShooter.gamecenter.icon}`,
  ...ogPaths(),
];

export default router;
