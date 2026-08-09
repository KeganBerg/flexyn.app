# flexyn.app — "Soon"

The landing page for **flexyn.app**. One screen: the Flexyn mark draws itself
in on a starfield, `Flexyn` writes on alongside it, `SOON` lands, and then it
holds — shimmering and dropping signal on a fixed cadence, forever.

It is a canvas animation, not a video. That is the whole design decision, and
everything below follows from it.

## Why not the MP4

The obvious build is the 4s teaser MP4 in a `<video loop>`. It does not work
here, for two reasons:

- **The loop is not the clip.** The intro plays *once*. After it settles, the
  page repeats a shorter cycle — shimmer, then glitch — that has no draw-in in
  it. A looping video would redraw the mark every 3 seconds, which throws away
  the one moment the intro exists for.
- **There is no desktop cut.** The teaser is framed for a phone; 9:16 and 4:5
  are the only exports. Letterboxing either one on a monitor puts bars around
  a starfield.

The canvas has neither problem. It composes for the actual viewport at any
aspect ratio, it is ~62 KB against ~5 MB, and it is sharp on retina.

## The cycle

The intro runs once:

| | |
|---|---|
| 0 – 600 ms | empty starfield |
| 600 ms | flame draws, `Flexyn` writes on alongside it |
| ~1240 ms | both complete |
| ~1850 ms | `SOON` wipes in |
| ~2200 ms | settled |
| 2350 – 2810 ms | first glitch burst |

Then a 3s cycle repeats forever:

| | |
|---|---|
| 0 – 460 ms | glitch burst |
| 460 – 1360 ms | clean hold |
| 1360 – 2350 ms | shimmer — specular sweep, scale burst, sparkles |
| 2350 – 3000 ms | quiet, then the next burst |

The mark **never redraws**. The renderer runs two clocks: a structural one
(`p`) that says how much of the mark exists and only runs once, and a flourish
clock (`q`) that re-enters the splash timeline at 0.38 to replay ignite →
sweep → burst → sparkles. Every keyframe track already sits at its settled
value at 0.38, so the re-entry is seamless.

Two knobs sit at the top of the renderer: `PULSE_LEAD` (the quiet beat between
the shimmer and the burst) and `glitchPeriod` (burst-to-burst, set to 3000 by
the page). The ignite bloom — the warm disc that swells behind the mark — is
off here via `igniteBloom`; the exported MP4s keep it.

## Layout

The lockup is sized off the frame's short side, which is right on a phone and
far too large in landscape, where the short side is the height. A smoothstep
ramp over aspect 0.8 → 1.2 pulls it to 0.58 of that ratio. Both endpoints are
deliberate: it starts at 0.8 so the 9:16 and 4:5 exports are untouched, and
finishes before 4:3 so every landscape window lands at ~36% of frame height
instead of 52%.

| viewport | lockup height |
|---|---|
| 9:16 phone | 29% |
| 3:4 tablet | 47% |
| 4:3 → 21:9 | 36.5% |

`prefers-reduced-motion: reduce` gets the settled frame painted once, with no
loop and no glitch — a near-black dropout every 3 seconds forever is exactly
what that setting is for.

## Layout of the repo

| path | what |
|---|---|
| `tools/teaser.html` | The renderer, vendored from `flexyn-marketing/`. Also the MP4 generator — open it in Chrome for the export UI. |
| `tools/renderer.js` | The splice. Lifts the font and the renderer body out of the generator; both builders below go through it. |
| `tools/build.js` | Wraps that in the page shell. |
| `tools/make-og.js` | Wraps it in a still renderer and writes the link-preview art into `assets/`. |
| `assets/` | Favicon, apple-touch icon, OG image. |
| `dist/` | Build output. Generated; not committed. |

`index.html` is **generated**. Edit `tools/teaser.html` or `tools/build.js`,
never the output:

```bash
node tools/build.js
```

The build fails loudly if the generator drifts far enough that a splice stops
matching, rather than shipping a half-built page.

### Keeping the renderer in sync

`tools/teaser.html` is a copy of the generator in `flexyn-marketing/`. They
are the same file and changes belong upstream first:

```bash
cp ../flexyn-marketing/teaser.html tools/teaser.html && node tools/build.js
```

## Link previews

The card **is the page**. `assets/og.jpg` is a frame rendered by this
renderer — same starfield, same mark, same lockup — not separate art that
approximates it. Most people meet flexyn.app as a card in a chat and never
open it, so the card is the product, and anything drawn alongside the page
rather than out of it drifts from the page on the first edit.

```bash
node tools/make-og.js     # then open the URL it prints; it writes assets/
```

That is a server, not a page you save out of: it builds a document around the
spliced renderer, serves it, and takes the finished bitmaps back over `POST`.
The renderer needs a canvas, a webfont and `getBBox()`, so it cannot run in
node, and the splice is the same one `build.js` uses — see `tools/renderer.js`.

### Which frame

Not the settled one. The shimmer: the mark fully drawn, `Flexyn` and `SOON`
both in, and the two sparkles at full size off the flame's shoulder. Solving
the page's 3s cycle for `q = 0.70` puts that at **4220 ms**, which also sits
~1.4s clear of the burst window — a torn frame is a great 12th of a second
and a terrible still. The arithmetic is in `make-og.js`.

### What the stills change about the page

Three seams on the renderer, all inert on the page:

| seam | why |
|---|---|
| `lockScale` | The aspect ramp sizes the lockup for a frame you look at at its own size. A card is looked at ~380pt wide in a bubble, so `1.62` brings the group from 36% to ~47% of frame height. |
| `lockup` | `'word'` drops `SOON`, `'mark'` drops the wordmark too. Each step recentres on what is actually drawn. |
| `starAccents` | Hand-placed bright stars, drawn in the field's own pass so they sit behind the mark and take the vignette. |

| file | frame | lockup | accents |
|---|---|---|---|
| `og.jpg` | 1200×630 | mark + `Flexyn` | — |
| `icon-512.png` | 512² | mark | 3 |
| `apple-touch-icon.png` | 180² | mark | 3 |

**`SOON` is off the card.** On the page that word works by *arriving* — it
wipes in after the burst and lands as the punchline. A still has no arrival,
so it degrades into a caption, and every client that draws a preview card
already puts a title and a domain directly under the art.

**The icons get placed stars** because the procedural field is authored in
frame-relative terms — star radii run 0.05%–0.24% of the width — so its entire
dynamic range lands inside one pixel at icon size. A 180px tile renders the
same sky as a 1080px phone and gets grey noise for it. Three placed stars,
asymmetric, clear of both the mark and the flame's own gold sparkles.

`assets/icon.svg` is not in that list and stays the bare transparent symbol.
It is the tab favicon, drawn at 16–32px against chrome that is light on some
machines and dark on others: a starfield at that size is mud, and the flame's
orange holds against both.

Everything renders at 2–4× and comes down in halving steps. Canvas will not
antialias the mask stroke or the wordmark's hairlines at output size, and one
4× `drawImage` drops every other row of a 1px star.

The original objection to a starfield still was that preview cards get cropped
and recomposited. They do, and the composition is built for it: the lockup
sits well inside the middle square, so a client that centre-crops to a
thumbnail cuts sky and nothing else. Verified against iMessage, a 180² centre
crop, a Slack unfurl and a masked home-screen tile.

### Corners must be opaque

The original apple-touch icon was a downscale of the 1024 app-icon PNG, whose
rounded tile sits on **opaque white** — its corners sample `(255,255,255)`,
not transparent, so every preview card and home screen drew white corners.
Opaque white cannot be composited away. These are full-bleed sky with no tile
and no corner radius (iOS masks the home-screen icon itself), and `make-og.js`
samples all four corners of every output and reports them.

## Local preview

```bash
node tools/build.js && npx serve dist
```

## Deploy

Netlify builds with `node tools/build.js` and publishes `dist/` — see
`netlify.toml`. Push to `main` deploys.

## Credits

Leckerli One (the `Flexyn` wordmark face) is embedded as base64 under the
SIL Open Font License 1.1.
