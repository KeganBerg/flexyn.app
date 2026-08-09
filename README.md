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
| `tools/build.js` | Lifts the font and the renderer out of the generator and wraps them in the page shell. |
| `tools/make-og.html` | Regenerates the link-preview art. Open over a local server, save into `assets/`. |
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

`og:image` is the symbol on the theme's iron slate (`#3F4D5A`), full bleed —
not a frame of the teaser. It is deliberately flat art rather than a starfield
still: preview cards get cropped to several different aspect ratios and
composited onto both light and dark chrome, and a centred mark on a solid
field survives all of that.

The original apple-touch icon was a downscale of the 1024 app-icon PNG, whose
rounded tile sits on **opaque white** — its corners sample `(255,255,255)`,
not transparent, so every preview card and home screen drew white corners.
Opaque white cannot be composited away, so both images are rebuilt from the
transparent symbol SVG onto a solid field. Regenerate with `tools/make-og.html`;
verify with the corner check in that file's header comment.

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
