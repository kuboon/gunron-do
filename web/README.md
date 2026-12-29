# web

[gunron-do](https://github.com/kuboon/gunron-do), built with
[Remix v3](https://remix.run) — `remix/ui` for rendering — and
[`@remix-kbn/ssg`](https://jsr.io/@remix-kbn/ssg) for everything around it. The
output is plain HTML that deploys to GitHub Pages: the home page and the rules
pages ship no JavaScript at all, and a game is a page that opts into it through
hydrated islands.

## Two halves

The workspace has one member for each side of the wire:

|           |                                                                       | checked with        |
| --------- | --------------------------------------------------------------------- | ------------------- |
| `client/` | pages, islands, routes, tokens — everything the browser is ever given | `dom`, no `deno.ns` |
| `server/` | the router, the bundler, the file reads, the build                    | `deno.ns` and `dom` |

Only `server/` is type-checked with the Deno namespace, so a `Deno.` anywhere in
`client/` is a build error rather than a surprise in the browser. Nothing else
enforces the line — no bundler config, no naming convention, one `lib` each.

`server/` may read from `client/` and does: it imports the pages and the shell
to render them, compiles the islands, and serves `client/static/`. Nothing goes
the other way — where a view needs something only the server knows, it takes it
as a prop. The document shell has two such props. `script` is where the client
runtime was compiled to, which `router.ts` resolves and hands over — a page with
no islands passes `null` and ships no JavaScript. `image` is the page's social
card, drawn by `server/og/`.

## How it works

`client/routes.ts` states every URL the site answers, the pages render them —
`client/pages/`, and each game's `client/{slug}/page.tsx` — and
`server/router.ts` maps one to the other, the shape a Remix app has:

```ts
router.get(routes.tetraDo, tetraDoAction);
```

The rest of the site is mapped the same way. A directory is a wildcard route
handing a subtree to whatever already serves one:

```ts
router.map(`${base}/static/*path`, ({ request }) => staticFiles.fetch(request));
router.map(`${assetsPath}/*path`, ({ request }) => assets.fetch(request));
router.map(`${base}/og/*path`, ({ request }) => serveOgImage(request));
```

So `server/router.ts` default-exports a plain `@remix-run/fetch-router` router,
with nothing wrapped around it. `deno serve` and the build both want the same
thing from it — `fetch` — and everything the build additionally needs (`base`,
`entryPoints`, `fileServer`) is a named export beside it.

The one middleware it carries is Remix's own renderer:

```ts
const router = createRouter({ middleware: [render({ assets })] });
```

`render({ assets })` puts `context.render(node)` on every request — the doctype,
the content type, `renderToStream`, and the two hooks a page tree needs
answered: the chunk URL behind each `clientEntry(import.meta.url, …)`, and the
fetch behind a frame navigation. It asks the asset server for `getHref` and
`getPreloads`, which is all it wants from one, so `@kuboon/remix-assets-deno`
goes straight in.

A game's rules are a page like any other. `server/rules.ts` reads
`server/{slug}/rules.md` for a game and hands back its front-matter and its
rendered body, so `server/router.ts` answers the route in a few lines:

```ts
router.get(routes.rules, async (context) => {
  const game = findGame(context.params.game);
  …
});
```

`client/games.ts` is what says which slugs exist. A slug that is not a game
never becomes a file name, and the route is `:game` rather than one line per
game because every game's rules are the same page with a different file behind
it.

`deno task dev` runs that handler as the dev server. The build drives the very
same object with `fetch()`, writes each response to disk, and follows the links
it finds — so what you see locally is what gets generated, and moving to a live
server would be a change of deploy target rather than of code.

There is no build script in this repository. `deno task build` runs the
generator straight from JSR.

## Requirements

[Deno](https://deno.com) 2.x.

## Commands

```sh
deno task dev     # local dev server at http://localhost:8000
deno task build   # generate the static site into dist/
deno task check   # type-check, lint, and format-check
```

`dev` and `build` are `server/`'s tasks; the ones at the root run them there, so
either directory works. `check` runs `deno check` in each member — with that
member's `lib`, which is the whole point — then lints and format-checks the
workspace.

Neither task passes `-A` or `--unstable-bundle`. `server/deno.json` carries a
permission set for each (`-P=dev`, `-P=build`) and the root config the
`"unstable": ["bundle"]` the bundler needs — which is also why `deno task build`
names `-c deno.json`: a remote main module reads a project's config only when it
is told to.

The root `imports` names each package once. A subpath resolves from that entry,
so `@remix-run/ui/menu`, `@kuboon/remix-ssg/site` and `@std/front-matter/yaml`
all work without a line of their own — and adding one would only be a second
place to bump the version.

## Project layout

```
web/
  deno.json          # the workspace: members, imports, tasks, lint + fmt
  deno.lock          # pinned dependency versions (committed)
  client/
    deno.json        # lib: dom — no deno.ns, so nothing here can reach for Deno
    routes.ts        # every URL the site answers
    games.ts         # the games: title, tagline, and the two hrefs of each
    base.ts          # the deploy prefix, computed once
    tokens.ts        # design tokens — colors, fonts, radii, the measure
    theme.ts         # the css() mixins more than one module uses
    layout.tsx       # the HTML document shell
    hydration.ts     # run() — the client runtime, loaded by a page that hydrates
    gamecenter.ts    # the GameCenter manifest's shape, and the author's id
    gestures.ts      # refusing the phone gestures a game has no use for
    pages/
      index.tsx      # home — the list of games
      rules.tsx      # any game's rules, around a rendered Markdown body
    gun-shooter/     # everything 群シューター is in the browser
      page.tsx       # the screen: one island, and two links under the title
      quat.ts        # the rotation arithmetic the rules are decided on
      groups.ts      # the three solids and their groups, and what each key does to each pose
      game.ts        # the round: enemies, shots, the score — and the one instance
      solid.ts       # how a solid is drawn: which faces show, their inks, marks and dots
      scene.ts       # the field on a canvas: lanes, the piece, the numbers, what flies
      engine.ts      # the frame, the keys and flicks, and the title's demonstration
      lettering.ts   # the numerals and the name, as strokes
      op-icon.ts     # the six operators' signs
      palette.ts     # the inks
      sound.ts       # every sound and the beat, synthesised
      record.ts      # a round as a string for a link, and playing it again
      replay.ts      # a recording on the screen: the scene and the sounds, with nobody at the keys
      share.ts       # the link a finished round is shared by
      achievements.ts  # the grades, as GameCenter's achievements
      unlocks.ts     # telling GameCenter which of them were reached
      kit.tsx        # the sheet, the buttons and the figures both screens are made of
      player.tsx     # the replay's page, which X frames in a post
      islands/
        gun-arena.tsx  # the canvas's box, the six keys, the title and the result
        gun-replay.tsx # a posted round: the field, the keys lighting up, the sheets around it
    sci-american-2008/  # M₁₂, M₂₄ and Dotto, the three puzzles from Scientific American
      page.tsx       # the page: where they come from, and one island
      moves.ts       # the moves as data — permutations, and Dotto's table and its four ops
      puzzles.ts     # the boards, the table and the tabs, drawn into the island's box
      source.ts      # the source article's link
      islands/
        sa08-puzzles.tsx  # the box puzzles.ts draws into
    tesserac-do/     # everything テセラク道 is in the browser
      page.tsx       # the screen: one island, and two links under the title
      hypercube.ts   # the eight rooms, and what going through a wall does to a frame
      rules.ts       # a stage without a screen: windows, keys, plates, the watchman — and a solver
      stages.ts      # the five stages, as data
      rooms.ts       # the rooms' names, colours and trigrams
      walk.ts        # somebody in a stage: walking, going through windows, touching things
      view.ts        # the rooms drawn from inside, one convex outline at a time
      net.ts         # the map: the eight rooms unfolded around the player
      session.ts     # which stage, what is being said, the bests — and the one instance
      engine.ts      # the canvas, the frame, the keys and the fingers
      sound.ts       # the few sounds, synthesised
      islands/
        tesserac-walk.tsx  # the canvas's box, what is pressed on the map, the stick and the sheets
    tetra-do/        # everything テトラ道 is in the browser
      page.tsx       # the screen: six islands and where they go
      rotation.ts    # the group: six moves, and the arithmetic that composes them
      game.ts        # the board, the trace, the clock — and the one instance
      solid.ts       # where every corner of the tetrahedron lands on screen
      palette.ts     # the game's own colours, painted by CSS and by SVG alike
      cell.tsx       # one cell's picture, shared by the board and the card
      …              # the recording, the walkthrough, sound, sharing, unlocks
      islands/
        tetra-board.tsx     # the board, and the finger on it
        tetra-hud.tsx       # score, longest trace, and the clock
        tetra-solid.tsx     # the tetrahedron, sixty frames a second
        tetra-controls.tsx  # the buttons under the board
        tetra-panel.tsx     # the cards that book-end a round
        tetra-seed.tsx      # which day's board this is
    static/
      app.css        # tokens, document defaults, the cascade layer order
      favicon.svg
      gun-shooter.svg  # 群シューター's icon on GameCenter
  server/
    deno.json        # lib: deno.ns — plus the tasks and their permission sets
    router.ts        # the wiring — routes to pages, plus the rest of the site
    assets.ts        # client/ compiled as one graph
    rules.ts         # the rules: the Markdown, and what turns it into a page
    gun-shooter/
      rules.md       # 群シューター's rules
      art.ts         # the picture on its social card
      share.ts       # the og.kbn.one template a posted score's card is drawn from
    sci-american-2008/
      rules.md       # the three puzzles' rules, and what the reconstruction guessed
    tesserac-do/
      rules.md       # テセラク道's rules, and the geometry behind them
      art.ts         # the picture on its social card, drawn by the game's own view.ts
    tetra-do/        # everything テトラ道 is on the server
      rules.md       # its rules
      art.ts         # the picture on its social card
      share.ts       # the og.kbn.one template a shared round's card is drawn from
    og/
      mod.ts         # which page gets which social card, and the route serving them
      card.ts        # the drawing — Skia, via canvaskit-wasm
      fonts/         # Inter and Noto Sans JP — every .ttf here is registered
  dist/              # the build's output (gitignored)
```

Two files sit across the line on purpose. `client/base.ts` reads `BASE_URL` off
`globalThis` rather than through `Deno.env`, because a prefix is a render-time
value that the browser is never told and `client/` may not name `Deno`; and the
rules screen is `client/pages/rules.tsx` while the module that reads the `.md`
files is `server/rules.ts`. The screen states the shape it needs — a game,
and a body already rendered — and the server's own `Rules` is a superset of it.

## テトラ道

Each game keeps a directory of its own on both sides of the line, named after
its slug: `client/tetra-do/` for everything the browser is given, and
`server/tetra-do/` for its rules and its cards. What is left at the top of
`client/` and `server/` is the site — shared by every game, owned by none.

The game is four plain modules under `client/tetra-do/`: `rotation.ts` is
the group — six moves, the quaternions they are, and the free reduction that
decides what a trace is worth — `solid.ts` turns an orientation into the numbers
an SVG needs, `palette.ts` holds the colours, and `game.ts` is the board, the
trace, the clock and the one instance the screen reads. None of them touches the
DOM, which is what lets the rules be checked without a browser.

Four islands draw it. `tetra-board.tsx` takes the trace, `tetra-hud.tsx` the
score and the clock, `tetra-solid.tsx` the tetrahedron, and
`tetra-controls.tsx` the buttons and the two cards that book-end a round. The
split is along what changes when: a turn of the solid runs at sixty frames a
second, and re-rendering twenty-five cells for each of those frames is what this
avoids. They agree about the game because they are compiled as one graph, so
`game.ts` is emitted once into a chunk all four import — the property the next
section describes, load-bearing here rather than demonstrated.

Two details of the board are worth knowing before editing it. The pointer
handlers are on the board rather than on each cell, because a trace is one
gesture: once the pointer is captured, which cell a finger is over is worked out
from where it is, which is also what gives each cell a dead zone at its corners.
And the cells are keyed by the identity `game.ts` gives them, so a cell that
falls into the row below is the same key in a new place and a cell dealt into
the top is a new one — `animateLayout` slides the first, `animateEntrance` drops
the second, and `animateExit` keeps a cleared cell on screen long enough to see
it go. Nothing in the island animates anything by hand.

`client/tetra-do/page.tsx` places the islands and sets `chrome: "bare"`, which
drops the site's header and footer: on a phone the board should be as wide as
the phone. It is also the one page that overrides the shell's viewport meta,
because `env(safe-area-inset-*)` reads `0px` until a page asks for
`viewport-fit=cover`.

## 群シューター

Sixty seconds of finding the element between two poses. The player holds a solid
and turns it with six keys; enemies are the same solid in other poses; the moment
the two match, the enemy is shot. There is no trigger and nothing to aim, so all
there is to be good at is composing operators quickly, and the score is that:

```
points = base[fewest operators] × speed (×5 … ×1) × chain (×1 … ×4)
```

An enemy that goes is replaced at once, so the pace is only ever the player's.
The base is worth more than the sum of its operators (100, 300, 600), which is
what makes a two-operator word better than two one-operator ones. A kill that
took the long way round earns nothing for speed and ends the chain: without
that, hammering keys at random was as good as thinking at a moderate pace, and
`game_test.ts` holds it to that. "Fewest" is counted for each enemy from the last
kill or from when it appeared, whichever is later, so nobody is charged for moves
made before an enemy was there.

`groups.ts` has the three courses — a square tile (D₄, 8 poses), a tetrahedron
(A₄, 12) and a cube (S₄, 24) — on the same six keys. A key is a turn about an axis
fixed to the screen, so it multiplies on the left: `s` in pose `g` gives `s · g`.
The elements, the table of what each key does and the distance between every two
poses are all worked out from the keys at load; the number on an enemy's shoulder
is that distance. The rules page states several facts about these groups, and
`groups_test.ts` checks the counts and the relations.

The clock starts at the first press rather than at a count of three. Until then
the field is there to be read, and a key that helps is lit — as it is whenever a
player stops for a few seconds, and through the first four kills on a course they
have no score on. That and the title, where the game plays itself, are the whole
tutorial.

It is drawn on a 2D canvas. Every solid is convex, so drawing the faces that look
this way is drawing the solid, and there is no need of WebGL, a depth buffer or a
library. The look is a print: flat inks, an ink outline, dots for shade. Shade is
never a darker ink, because colour is what tells a pose — and each face carries a
mark as well, for eyes that do not tell the inks apart. `panels` in `solid.ts`
gives the faces as plain outlines, and the field, the title's pictures and the
social card are all drawn from it.

The rules never wait for the picture. A press changes the pose, and shoots, at
once; `scene.ts` then turns the piece through every operator in order, faster the
more are queued, and shows a kill when the turn that made it ends.

A round is a function of three things: the course, the seed its enemies are drawn
from, and which key was pressed at which sixtieth of a second. `Game.advance`
moves the rules on in whole steps however the frames fall, so `record.ts` writes
down just those three — about two characters a key — and playing the link again
is playing the game. **Any change to what `Game` does breaks the recordings
already posted**, so raise `RULES` in `game.ts` with it: an old link then says it
cannot be played, instead of showing a different round.

`sound.ts` keeps what matters in an effect between 300 Hz and 4 kHz, because a
phone's speaker has little below that, and pushes the beat down for a moment
under a shot. On an iPhone the silent switch silences it, which is left as it is.

One thing about handing a box to code the island does not render: give the box a
fixed child. `@remix-run/ui`'s reconciler empties an element whose rendered
children are none (`textContent = ""`) whenever the island redraws —
`data-rmx-preserve-dom` does not stop it — so a canvas appended into an empty box
vanishes on the first redraw. `gun-arena.tsx` renders one `<span hidden />` into
the box, and the canvas the engine appends after it is left alone.

## 3つの群論パズル

Three puzzles from Scientific American's July 2008 article "Simple Groups at
Play" (in Japanese in 日経サイエンス, October 2008 —
[the magazine's page](https://www.nikkei-science.com/threePuzzle.ntml)), one page
with a tab each: M₁₂ (put 1–12 back in order with two moves), M₂₄ (a circle of
23 and a 0 outside, with two turns and a swap) and Dotto (a 24 × 24 table of
numbers, four moves, Conway's Co₀).

They started as a single self-contained page and stay close to it. The boards
are a few dozen absolutely placed tiles animated by hand and the Dotto table is
576 cells rewritten per move, so `puzzles.ts` draws straight into a box the
island hands it rather than going through components, and scopes its styles
under `.sa08` over the site's colour tokens. `moves.ts` holds the moves as data,
with no DOM, and `moves_test.ts` checks them: M₁₂'s two moves reach exactly
95,040 orderings, and every Dotto move keeps each row's sum of squares.

Where the article's figures could not be checked — the merge's exact order, M₂₄'s
colours, Dotto's columns and starting table — the data is a reconstruction that
meets the article's conditions; the rules page says which.

## テセラク道

A walk through the eight cubes a hypercube is bounded by. Nothing in it is a map
somebody drew: a room is a signed axis, whoever stands in it carries a frame of
four signed axes, and going through the wall ahead turns that frame a quarter in
the plane of "ahead" and "out of the hypercube" — `cross` in `hypercube.ts`, four
lines. Which room is through which window, and which face of it is the floor,
both come from there. `hypercube_test.ts` checks what ought to follow: every
window goes back to where it came from, straight on is home again in four rooms,
round an edge in three with a quarter turn, and there are 192 frames in all.

The puzzle needs less than a frame. Only the room and what is overhead matter,
which is 48 positions, and `rules.ts` is written on those. Side windows never
change what is overhead; only a floor or a ceiling does. Gate, key and plate all
stand on a face and work only while it is the floor, and that is the whole
difficulty. `solve` finds the fewest windows from anywhere — the tests use it to
promise each stage can be finished, and the game's hint is its first step.

The map is the hypercube's net, and `net.ts` does not know that either: it puts
the player's frame in the middle and `cross`es it once for each of the six rooms
around it, and twice downwards for the eighth. So every room on it is the way up
it will be on arrival, and a gate that stands upright there can be walked
through. A move folds one net into the next.

It is drawn on a 2D canvas. From inside a convex room no wall hides another, and
through a window there is only the next room, cut to the window's outline; so
`view.ts` recurses through windows, clipping one convex outline to another, and
wants neither WebGL nor a depth buffer. The few things standing in a room are
boxes, painted far to near. The social card is the same `draw` with Skia under it.

## Styling

Almost every rule is a `css(...)` mixin from `@remix-run/ui`, attached to an
element with `mix`:

```tsx
const cardStyle = css({
  padding: "1.25rem",
  border: `1px solid ${color.border}`,
  borderRadius: radius.lg,
  "&:hover": { borderColor: color.accent },
  "@media (min-width: 40rem)": { padding: "2rem" },
});

<section mix={cardStyle}>…</section>;
```

`renderToString` collects the mixins a page actually rendered and writes them
into that page's `<head>` as `<style>` tags. So a page carries its own CSS and
nothing else: no rules for parts of the site the reader never opened, and no
class name that has to agree with a file somewhere else. The one stylesheet the
site does link is `client/static/app.css`, and the next section is what it is
for.

### The cascade

Generated `css(...)` rules — this site's, and the ones first-party `remix/ui`
components carry — all land in the native `rmx` cascade layer, and a mixin
cannot choose its layer. So `client/static/app.css` declares the full order, and
`client/layout.tsx` links it at the top of `<head>`:

```css
@layer base, rmx, app;
```

Layers rank by where they are first named, which is why that link has to come
out ahead of Remix's own rules — Remix appends its collected styles just before
`</head>`.

| Layer  | What is in it                                                                                                                                                                                                                                      |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `base` | `app.css`. Tokens, the box model, and defaults for elements nobody styles by hand (`body`, `a`, `h1`, `code`). Being _before_ `rmx`, every one is a default a component may override — which is why nothing here needs `:where()` or `!important`. |
| `rmx`  | Remix's. Every mixin on this site, and the styling `remix/ui` components bring with them.                                                                                                                                                          |
| `app`  | Empty, and named anyway: where a rule would go that has to beat a component's own styling on purpose. Unlayered CSS would also win, but it would win by accident.                                                                                  |

### Where a style goes

- **Token values live in `client/static/app.css`; `client/tokens.ts` names
  them.** Remix supplies behaviour and a little component styling, not a theme,
  so the palette, typography and radii are the app's. They are custom properties
  because light and dark swap between two sets of them, and `tokens.ts` exports
  the `var(--…)` references rather than a second copy of the values. Islands
  import from `tokens.ts` and only from there — a `css(...)` call at module
  scope is not something the bundler will drop, so importing `theme.ts` would
  pull the whole shell into an island's chunk.
- **Mixins used by more than one module live in `client/theme.ts`.** A style
  used in one place belongs in that file, under a `// --- styles ---` heading at
  the bottom — see `client/layout.tsx` or `client/pages/index.tsx`.
- **`mix` takes an array**, so mixins compose: `mix={[bandStyle, headerStyle]}`
  is what a stylesheet would have said with a grouped selector. When an element
  also has behaviour, the `on(...)` handlers go last.
- **A page that wants the screen says so to the shell.** A game exports
  `chrome = "bare"`, and `client/layout.tsx` leaves out the header, the footer
  and the main column's measure — `client/tetra-do/page.tsx` then lays itself
  out from the viewport, and paints the document through `background` so an
  overscroll on a phone shows the board's colour rather than the site's.
- **Nesting reaches markup this site does not write.** `theme.ts`'s `proseStyle`
  dresses the rules pages with `& h2`, `& pre`, `& table` and friends, scoped to
  the one class on the article wrapper instead of leaking out as bare element
  selectors.

`client/static/` holds `app.css` and anything else served verbatim (the favicon,
images).

## Adding a game

A game is a screen someone wrote, so it is named one at a time rather than
looked up in a table. Five edits:

1. Add it to `client/games.ts` — its slug, title, tagline and description. The
   home page lists that, the shell links it, and the rules route reads it.
2. Name its URL in `client/routes.ts` — `shinGame: get("/shin-game")`.
3. Write `client/shin-game/page.tsx`, exporting a component as `default` plus a
   `title`, and `hydrate = true` if it places an island. A game that wants the
   screen exports `chrome = "bare"`, the `background` to paint the document, and
   a `viewport` of its own.
4. Map it in `server/router.ts` —
   `router.get(routes.shinGame, pageAction(routes.shinGame, ShinGame))`. The
   route goes in twice because the second one is what files the page's social
   card.
5. Write its rules as `server/shin-game/rules.md`. They are served at
   `/shin-game/rules` with no further wiring: that route is `:game`, and the
   slug in step 1 is what makes it a game.

Its logic belongs beside its page in `client/shin-game/`, and its islands in
`client/shin-game/islands/` — `server/assets.ts` globs `*/islands/*.tsx`, so the
file being there is what makes it an entrypoint. Anything server-side that is
only about this game — its card's picture, a template — goes in
`server/shin-game/`.

The crawl starts at `entryPoints` in `server/router.ts` and follows links, so
**what is reachable is what gets generated**. A page nothing links to belongs in
`entryPoints`, or it is not part of the site. That is also why the home page
lists the games: listing them is what makes them reachable.

## Social cards

Every page gets an `og:image`: a 1200×630 PNG with the page's own title and
description on it, drawn during the build and written to `dist/og/`.

`server/og/card.ts` draws it with [Skia](https://skia.org), through
[`canvaskit-wasm`](https://www.npmjs.com/package/canvaskit-wasm) — the text
stack a browser uses, compiled to WebAssembly. That is more than a rectangle and
some words needs, until you look at the words: a title is arbitrary length and
the box is not, so it has to be shaped, wrapped, and cut with an ellipsis at a
line count. Skia does that with the same shaper the page itself will use, and it
does it without a browser, a font server, or a network round trip.

`server/og/mod.ts` decides what each card says. A page already exports a `title`
and a `description`, so a card is registered from those rather than from a
second list of pages to keep in step:

```ts
const image = ogImage(routes.tetraDo.href(), TetraDo);
```

One call does both halves — it records how to draw the card and returns the URL
to put in `<meta property="og:image">` — so there is no way to register a card
without getting its URL, and none to write the URL without registering the card.

Two things follow from a card not being linked to from anywhere. `og:image` is
an absolute URL fetched by whoever is showing the link, so the deploy origin
matters: `BASE_URL` carries it, and a local build, having none, writes a
relative tag rather than inventing a host. And the crawl has no link to follow,
so `entryPoints` in `server/router.ts` names the images — `["/", ...ogPaths()]`
— which is why that export sits at the bottom of the file, after the routes that
filled the register.

### Fonts, and Japanese

`server/og/fonts/` holds what the cards are drawn with; every `.ttf` or `.otf`
in it is registered, in file-name order, and that order is the fallback order.
The fonts are vendored because Skia needs real font data — there is no system
font stack to fall back on and no CSS to resolve one.

Inter draws the Latin. Noto Sans JP sorts after it and answers for the Japanese,
so a mixed title comes out as it should — `静的サイトを書く` in Noto, the `HTML`
in the middle of it still Inter. Skia synthesises the bold face, so Japanese
needs only the one weight.

It is cut down to JIS X 0208 — every kana and all 6,355 level-1 and level-2
kanji, 2.2MB against the full font's 5.3MB. A character outside that set is
drawn as nothing at all, so the build says which ones and on which page:

```
og: no glyph for 鷗 in /tetra-do/rules — see server/og/fonts/README.md
```

[`server/og/fonts/README.md`](./server/og/fonts/README.md) has the exact set,
the commands that produced it, and what to drop in for a script neither font
covers.

### A round's own card

A page's card is one of a handful, so it can be drawn during the build. A
_round_ is not: the three numbers a player finishes with are different every
time, and a static site has no server to draw a picture per link. So a shared
round's card is drawn by [og.kbn.one](https://og.kbn.one/), a service that fills
in a template the site publishes.

`server/tetra-do/share.ts` is that template — `vars`, the fonts to fetch, the OG text,
and two SVGs with `{{date}}`, `{{cleared}}`, `{{solved}}` and `{{combo}}` holes
in them. It is generated rather than hand-written for the same reason the cards
are: the colours, the score names and the game's address are all things this
repository already knows. It is served at `/tetra-do/og.json`, which is a route
like any other and an entry point like the cards, since nothing on the site
links to it.

Two SVGs, because a link is shown at two shapes: the 1.91:1 one OG asks for, and
a 1:1 one for the crawlers that thumbnail a link into a square and would
otherwise cut the numbers in half. The service picks between them from the
crawler's user agent.

The 1.91:1 one keeps everything it says inside the square in its middle anyway.
Facebook fetches one image per link and shows it wide in a post but cut to a
centred square in a comment, and its crawler cannot say which it is fetching
for — so the wide card has to survive the crop. Its sides are background, and
the bar's colours change at thirds of that square, so the crop sees three equal
parts.

The browser half is `client/tetra-do/share.ts`. It builds the URL the
share buttons hand out —

```
https://og.kbn.one/share?tmpl=gunron-do.kbn.one/tetra-do/og.json&date=…&cleared=…&rec=…
```

— a crawler that reads it gets the card with this round's numbers, and a person
who opens it is sent on to the board with `?date=&rec=` intact. The template is
addressed from `location` rather than from `routes.ts`, because an island cannot
import the routes: they are built on the router, and the router is server code.
That also makes a preview deploy share its own template and its own board.

`rec` is deliberately not one of the template's `vars`. Only the names in `vars`
are carried on to the image URL, so a recording — which the picture never shows
— goes to the board and no further.

群シューター shares a round the same way: `server/gun-shooter/share.ts` is the
template, served at `/gun-shooter/og.json`, and `client/gun-shooter/share.ts`
builds the link that the `<share-buttons>` on its result sheet hand out. Both a
person and X's player are sent to `/gun-shooter/player?rec=…`, which is the
replay with a way into the game.

## X の Player Card

X に貼ったリンクはポストの中でリプレイが動く（Player Card）。共有 URL は
og.kbn.one の `/share` で、テンプレートの `player` に書いた
`/tetra-do/player?date=…&rec=…` が `twitter:player` になる。X が iframe で開くのは
このページで、`client/tetra-do/player.tsx` がリプレイだけの画面を作る。

- 枠は 480×480 が基準で、245〜500px 幅まで縮む。パネルは `<html>` の
  font-size を枠の大きさに合わせて変え、`rem` のサイズ全体を比例させる。
- フレームに入れる前提のページなので、リンクは新しいタブで開き、シェア・実績・
  GameCenter は出さない。`<meta name="robots" content="noindex">` と
  `canonical`（ゲームのページ）を付ける。
- iframe の `sandbox` は `alert` と `<form>` 送信を許さない。このページは使わない。
- フレーム許可は HTTP ヘッダーで決まり、GitHub Pages は `X-Frame-Options` を
  付けないので何もしなくてよい。別のホストに移すときは `frame-ancestors` で
  x.com と twitter.com を許可し、`X-Frame-Options` は付けないこと。
- 確かめ方: `curl -sA Twitterbot/1.0 '<共有URL>' | grep twitter:` と、同じ
  `sandbox` を付けた iframe でプレイヤーのページを開く。X はカードを強くキャッシュ
  するので、直したあとは `?v=2` のようにクエリを変えて貼り直す。

群シューターもおなじ仕組みで、ページは `/gun-shooter/player?rec=…`
（`client/gun-shooter/player.tsx`）。ちがうのは次の点。

- 勝手には始まらない。再生ボタンのタップがそのまま音の許可になる。枠が画面の外へ
  流れたら一時停止する。
- 点数は URL を信じず、`rec` を実際に再生して出す。

## GameCenter

テトラ道 records achievements on [GameCenter](https://ga-cen.kbn.one). The hub
reads a game's manifest out of its published page, so the page carries it — a
`<script type="application/gamecenter+json">` in the `<head>`, which `Layout`
writes for any page that exports a `gamecenter` manifest. `client/gamecenter.ts`
has its shape and the author's id; `client/tetra-do/page.tsx` fills it in.

The achievements themselves are `client/tetra-do/achievements.ts`: one
list, read by the manifest and by the game, so a key the hub knows is always one
the game can unlock, and each threshold sits next to the words describing it.
`client/tetra-do/unlocks.ts` watches the game against that list and hands
keys to the SDK (`jsr:@kuboon/game-center-sdk`). Only real rounds count — not the
walkthrough, not a replay — except for the achievements that are about those.
Each 役 (`巡回`, `クライン`, `ダブル共役`, …) has one too, earned when a clear
is shouted as that shape; the rare ones are hidden. 三連 has none. They are sent when the
round ends, with its 消去 as the score; a round given up half way sends none.

A player who came in from the hub carries a launch token, and each unlock is
recorded as it happens. Anyone else has them queued on the device, and the
result panel shows one link that records the whole queue. It is a link and not
a window opened for them: the claim page shows what it will record first. The
keys already earned are remembered on the device too, because without a token
the SDK cannot ask the hub what it already has, and would otherwise offer the
same achievement after every round.

群シューター does the same with fewer parts. Its achievements are the grades it
already gives, 入門 to 名人, one each whichever course they were reached on:
`client/gun-shooter/achievements.ts` takes the names and the scores from
`game.ts` and adds a key and points. `unlocks.ts` beside it hands them to the SDK
when a round ends, a grade with every one below it. It watches the one `Game`
that is being played by hand, so a replay earns nothing. Its result sheet also
says which grades the hub has answered that it recorded, or that it could not.

The SDK keeps one launch token per origin, and both games are on this one. A
player who came in for one and went on to the other sends the second's keys with
the first's token, so **no two games here may share an achievement's key**: the
hub would record it in the wrong game. An unknown key only waits for the claim
link. `unlocks_test.ts` holds 群シューター's to that.

A manifest's `icon` is a file no page links to, unless it is the site's own
favicon, so the crawl does not find it: name it in `entryPoints` in
`server/router.ts`, as 群シューター's is.

`.github/workflows/register.yaml` tells the hub to re-read each game's page after
a deploy of `main`. The very first run is answered "pending" until the author
approves the URL at https://ga-cen.kbn.one/dev; after that, a push is enough.

## Markdown content

Each game's rules are `rules.md` in the game's directory under `server/` —
`server/tetra-do/rules.md` — with `title` and `summary` front-matter:

```markdown
---
title: テトラ道のルール
summary: 正四面体を120°ずつ回す操作の盤面をなぞり、元の向きに戻る経路を探す。
---

Body starts here…
```

`server/rules.ts` turns it into a page: front-matter via
`@std/front-matter`, the body via [`@kuboon/md`](https://jsr.io/@kuboon/md) —
GitHub-flavored, sanitized, with heading anchors and Shiki-highlighted code. It
is the only module importing either package, and the only one that reads the
files; `client/pages/rules.tsx` beside it is handed what it renders. The
generator never sees Markdown at all — it serves what this site's own code
returns.

The page opens with a table of contents, from `tocFromHast` — the same parsed
tree, so each entry's link is the `id` the heading was actually given rather
than a second slug of its text. It lists the Markdown's `#` sections and the
`##` under them; the page's own `<h1>` is its title and stays out of it. It is
folded in a `<details>`, so the page still opens on the quick reference.

`@kuboon/md`'s Remix converter is built against one `@remix-run/ui`, and this
site renders with one too: they have to be the same release, or the page is
drawn by two copies of the runtime. `@kuboon/md@0.5` moved to `@remix-run/ui`
0.10, so the Remix set here moves with it.

`mod.ts` finds the files through `import.meta.dirname`, being in the directory
with them, so no path to them is written down anywhere. Nothing serves that
directory as files, either, which is why the source can sit beside the `.md`
without becoming a URL.

### Line breaks, and why the formatter leaves prose alone

`deno.json` sets `"proseWrap": "preserve"`, so `deno fmt` formats the code in a
Markdown file and leaves the words where they were put. It has to: Markdown
joins the lines of a paragraph with a space, which is invisible between English
words and a gap in the middle of a Japanese sentence — and a formatter wrapping
at 80 columns puts one wherever it likes. So English prose wraps at the margin,
Japanese is a line per sentence, and each is right for what it renders to.

## Interactive islands (client components)

Most of the site is static HTML. When you need interactivity, use an **island**:
a component that is server-rendered like everything else, then hydrated in the
browser. See `client/tetra-do/islands/tetra-seed.tsx`, which is the smallest.

To add one:

1. Write it in the game's `islands/` directory with `clientEntry(import.meta.url, …)` from
   `@remix-run/ui` — the module naming itself, so there is no path to keep in
   step with a file name. Pass a **named** function: the name is the export the
   browser imports. Call `handle.update()` after changing state.
2. Import it into a page and place it, and set `export const hydrate = true` on
   that page.

There is no third step: `server/assets.ts` globs `*/islands/*.tsx`, so the file
being there is what makes it an entrypoint. A helper a few islands share goes
beside `islands/` rather than in it — `client/tetra-do/game.ts`, for the ones
テトラ道's islands share — which the glob does not reach.

A page that does not set `hydrate` ships no `<script>` at all — the home page
and the rules pages have none.

### How the client code is compiled

Every island is a browser entrypoint, and all of them go into a _single_
`Deno.bundle({ codeSplitting: true })` call. A module more than one of them
imports comes out **once**, in a chunk they share:

```
client/hydration.js                ─┬─→ chunk-…   the Remix UI runtime
tetra-do/islands/tetra-board.js    ─┤
tetra-do/islands/tetra-solid.js    ─┤
tetra-do/islands/tetra-hud.js      ─┤
tetra-do/islands/tetra-controls.js ┴─→ chunk-…   tetra-do/game.ts
```

テトラ道 is why that matters. Its four islands never reference each other; all
four import `client/tetra-do/game.ts`, and the board, the clock and the
solid agree about the game only because that module was emitted once. Compile
the entries independently — one bundler call each — and each would get a board
of its own.

`client/hydration.ts` is an entrypoint like the islands, and the only script the
shell writes: it calls `run()`, which walks the document for the hydration
markers the server emitted and imports each island by the URL named there.

That URL is resolved on the server, by the `render()` middleware —
`clientEntry`'s id is the island's own module URL, and turning that into a chunk
URL needs both the deploy prefix and the bundler's output naming, neither of
which the browser has. The middleware asks the asset server: `getHref(id)` for
the URL, and `getPreloads(id)` for the chunks under it. The id is read only
there: `$entryId` is what `renderToStream` passes to the hook, and nothing in
the client runtime looks at it, which is why the same expression may mean a
`file:` URL on one side and a chunk URL on the other. Where the id carries no
`#ExportName`, the export is the component function's own name — which is why
every island is written as a named function.

Those preloads earn their keep twice: the browser fetches the whole graph while
the runtime is still starting, and the build's crawl gets a `<link>` per chunk
to follow. Without them the chunks are named only inside the hydration JSON,
where nothing looking for links can see them — and the build writes four assets
instead of thirty-eight.

### Links, and why the shell streams

Every URL lives in `client/routes.ts` as a `@remix-run/fetch-router` route map,
and links go through it:

```tsx
<a href={routes.tetraDo.href()}>テトラ道</a>;
```

The map is built with the deploy prefix as its base, so an href is already
correct under a repo sub-path or a PR preview URL — `route('', …)` gives
`/tetra-do`, `route('/repo/preview', …)` gives `/repo/preview/tetra-do` — and nothing
has to remember to prepend `base`. That is also why `home` needs no special
case: the base alone is the home path. Nothing enforces that a route points at a
page that exists, but nothing needs to: the build crawls the links it finds, so
a route with no page behind it fails the build.

The rules are in the map as `rules: get("/:game/rules")`. One route for every
game, because they are the same page with a different Markdown file behind it,
and the home page links each with `routes.rules.href({ game: slug })`. That call
percent-encodes the slug itself, which is why nothing around it encodes
anything.

Internal links are plain `<a href>`. On a page with an island the client runtime
is active, and it turns every internal `<a>` click into a frame navigation: it
fetches the destination and swaps the document in place. That works — the new
page's islands hydrate, the back button behaves, styles come with it — but only
because the shell renders through `renderToStream`.

`renderToString` is `renderToStream` with `stripFlushMarkers()` over the result,
and the marker it strips, `<!-- rmx:flush document -->`, is exactly how the
runtime recognises a whole document rather than a fragment. Serve pages without
it and an internal link changes the URL while leaving the page alone, silently:
no error, no console warning, and the fetch even returns 200. `context.render`
streams, which is the only reason a bare `<a>` is enough here.

If you ever do want a link to force a real document load — leaving the runtime
and all its state behind — mark that one `<a data-rmx-document>`.

## Base paths and GitHub Pages

A GitHub Pages _project_ site is served under a sub-path
(`https://<user>.github.io/<repo>/`), and per-PR previews add a further segment.
`client/base.ts` turns the `BASE_URL` the deploy workflow sets into that prefix;
the shell, the pages and the router all read it from there, and the build strips
it back off when writing so the output always lands at `dist/`'s root.

Locally `BASE_URL` is unset and the site is served from `/`. To preview a
sub-path deployment:

```sh
BASE_URL=http://localhost:8000/gunron-do deno task dev
```

`deno serve` prints the root URL, but with `BASE_URL` set the site lives under
the prefix — open <http://localhost:8000/gunron-do>.

### Which file answers which URL

GitHub Pages serves `/tetra-do` from `tetra-do.html`, and 404s `/tetra-do/` when only
that file exists. `server/router.ts` states that rule as
`fileServer = githubPages()`, and the build writes the file it would reach for.
Deploying somewhere with different rules is a matter of exporting a different
behavior.

The dev server does not emulate the host — it answers the URLs the routes
declare, which is the same set for every rule that matters here: `/tetra-do` is
a route, `/tetra-do/` is not, and neither is `/tetra-do.html`. The one thing Pages is
more forgiving about is that last one, serving a page at the file's own name
too; a link written that way fails the build here instead, which is the more
useful direction to be wrong in.

Deployment is wired up in `.github/workflows/pages.yml` at the repository root.
