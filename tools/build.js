#!/usr/bin/env node
/* Builds index.html from tools/teaser.html.
 *
 * The teaser and this landing page are the same renderer — the flame's
 * draw-in, the burst, the sparkles, the starfield and the glitch all come out
 * of the generator, which is itself a port of the app's SplashScreen. Copying
 * that code into the page by hand would fork it on the first edit, so the page
 * is generated: this script lifts the embedded font and the renderer straight
 * out of the generator and wraps them in a viewport-sized shell.
 *
 * What the page changes about the generator's behaviour, it changes through
 * the two seams the generator already exposes — `glitchPeriod` (0 = the
 * one-shot burst a fixed-length export wants, >0 = a repeating cadence) and
 * setSize(). Nothing here rewrites renderer source. If a splice below stops
 * matching, the build fails loudly rather than shipping a half-built page.
 *
 * Usage: node tools/build.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'tools', 'teaser.html');
/* Deploys out of dist/ rather than the repo root so that the generator, this
   script and the README are not themselves served from flexyn.app. */
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(DIST, 'index.html');

const src = fs.readFileSync(SRC, 'utf8');

/* og:image has to be an ABSOLUTE url — scrapers do not resolve relative ones.
   Hardcoding https://flexyn.app breaks every preview until the domain is
   actually pointed at Netlify: share the .netlify.app link before then and
   the scraper fetches an image from a host that is still on a parking page.
   Netlify sets URL to the site's primary domain at build time, so this
   follows the site from *.netlify.app to flexyn.app on its own. */
const SITE = (process.env.URL || 'https://flexyn.app').replace(/\/$/, '');

function cut(re, what) {
  const m = src.match(re);
  if (!m) {
    console.error(`build: could not find ${what} in tools/teaser.html.`);
    console.error('The generator has drifted. Fix the pattern in tools/build.js.');
    process.exit(1);
  }
  return m;
}

// The wordmark face, base64'd. Kept inline: the layout is derived from
// measureText, so a late-arriving webfont would lay the stack out against the
// fallback and then jump — on a page whose entire content is that stack.
const font = cut(/@font-face\s*\{[\s\S]*?\n  \}/, '@font-face block')[0];

// Everything from the top of the generator's script down to its control panel.
const renderer = cut(
  /<script>\n([\s\S]*?)\n\/\* -+ controls -+ \*\//,
  'renderer body (script start → controls section)'
)[1];

for (const needed of ['function draw(', 'function setSize(', 'function frame(',
                      'function replay(', 'let glitchPeriod']) {
  if (!renderer.includes(needed)) {
    console.error(`build: renderer slice is missing "${needed}" — check the cut boundaries.`);
    process.exit(1);
  }
}

const boot = `
/* ------------------------------------------------------------------ *
 * Landing page boot.
 *
 * The generator renders a fixed frame and stops. Here the frame is the
 * viewport, and the clip never ends: the mark draws itself in once, settles,
 * and then holds while the signal drops out on a fixed cadence forever.
 * ------------------------------------------------------------------ */

/* Burst-to-burst period. The burst itself is GLITCH_LEN (460ms), so this is
   ~2.5s of clean hold between hits. */
glitchPeriod = 3000;

/* No ignite bloom anywhere on the page, intro included — see the flag's note
   in the renderer. The mark lights by drawing itself, not by a disc coming up
   behind it. */
igniteBloom = false;

/* Retina, capped. The renderer's cost scales with the pixel count, and a 3x
   phone at full DPR is 3x the fill for a difference nobody can see on a
   starfield. 2 is the point where the wordmark's edges stop improving. */
const DPR_CAP = 2;

/* prefers-reduced-motion: a near-black dropout firing every 3s forever is
   exactly the kind of repeating flash that setting exists to turn off. Those
   users get the settled frame, painted once, and nothing moves. */
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

/* Far enough past the one-shot burst window that no glitch is in flight. */
const SETTLED = () => delayMs + animMs + GLITCH_AFTER + GLITCH_LEN + 400;

let raf = 0;

function fit() {
  /* The canvas is position:fixed/inset:0, so its box tracks the large visual
     viewport and does NOT resize every time mobile browser chrome slides
     away — reading innerHeight here would rebuild the starfield on every
     scroll nudge. */
  const r = cvs.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
  const pw = Math.max(1, Math.round(r.width * dpr));
  const ph = Math.max(1, Math.round(r.height * dpr));
  if (pw === W && ph === H) return false;
  setSize(pw, ph);          // rebuilds stars + the cached gradients
  return true;
}

function loop() {
  draw(performance.now() - startedAt);
  raf = requestAnimationFrame(loop);
}

function start() {
  cancelAnimationFrame(raf);
  fit();
  if (reduce.matches) {
    draw(SETTLED());        // one static frame, no loop
  } else {
    prewarm();
    replay();
    loop();
  }
}

/* Resize is debounced because setSize() rebuilds the whole starfield, and a
   window drag fires it continuously. Re-fitting does not restart the clip —
   the mark stays settled through a resize instead of replaying the intro at
   someone who is only widening their window. */
let resizeTimer = 0;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (!fit()) return;
    /* Repaint in the same task that resized. Assigning canvas.width inside
       setSize() blanks the bitmap, and waiting for the next rAF to refill it
       leaves a frame the compositor can show empty. */
    draw(reduce.matches ? SETTLED() : performance.now() - startedAt);
  }, 150);
});

reduce.addEventListener?.('change', start);

/* The layout is measured off the real face, so nothing paints until it is
   loaded. block on the @font-face keeps the fallback from ever showing. */
document.fonts.load('400 100px "Leckerli One"').catch(() => {}).then(start);
`;

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Flexyn — Soon</title>
<meta name="description" content="Flexyn. Coming soon.">
<meta name="theme-color" content="#070a10">
<link rel="canonical" href="${SITE}/">
<link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
<link rel="icon" href="/assets/icon-512.png" type="image/png" sizes="512x512">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">

<meta property="og:type" content="website">
<meta property="og:url" content="${SITE}/">
<meta property="og:title" content="Flexyn">
<meta property="og:description" content="Soon.">
<meta property="og:image" content="${SITE}/assets/og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Flexyn">
<meta name="twitter:description" content="Soon.">
<meta name="twitter:image" content="${SITE}/assets/og.jpg">

<style>
  /* GENERATED FILE — edit tools/teaser.html or tools/build.js, then run
     \`node tools/build.js\`. Changes made directly to index.html are lost on
     the next build. */
${font}
  :root { color-scheme: dark; }
  html, body {
    margin: 0; height: 100%;
    background: #070a10;   /* the renderer's own sky, so there is no flash
                              of white before the first frame lands */
    overflow: hidden;
    -webkit-text-size-adjust: 100%;
  }
  /* Fixed rather than a block in flow: it pins to the large visual viewport,
     which is what keeps mobile URL-bar show/hide from resizing the canvas. */
  canvas#c { position: fixed; inset: 0; display: block; width: 100%; height: 100%; }

  /* Measurement rig — the reveal stroke-dashes a mask path and needs its true
     length, and the sparkles rotate about their own bbox centre. Canvas
     exposes neither, so a hidden SVG does the geometry. Not display:none:
     Firefox will not return getBBox() on an undisplayed element. */
  #rig { position: absolute; width: 0; height: 0; overflow: hidden; }

  /* The page's only real text. The mark is a canvas, so this is what a screen
     reader and a crawler get. */
  .sr-only {
    position: absolute; width: 1px; height: 1px;
    margin: -1px; padding: 0; border: 0;
    clip-path: inset(50%); overflow: hidden; white-space: nowrap;
  }
  noscript img { position: fixed; inset: 0; width: 100%; height: 100%; object-fit: cover; }
</style>
</head>
<body>

<h1 class="sr-only">Flexyn — coming soon</h1>

<canvas id="c"></canvas>

<noscript><img src="/assets/og.jpg" alt="Flexyn — coming soon"></noscript>

<svg id="rig" viewBox="24 10 52 66" aria-hidden="true" focusable="false">
  <path id="rigMask"  d=""></path>
  <path id="rigFlame" d=""></path>
  <path id="rigSp1"   d=""></path>
  <path id="rigSp2"   d=""></path>
</svg>

<script>
${renderer}
${boot}
</script>
</body>
</html>
`;

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST, 'assets'), { recursive: true });
fs.writeFileSync(OUT, page);

const assets = fs.readdirSync(path.join(ROOT, 'assets')).filter(f => !f.startsWith('.'));
for (const f of assets) {
  fs.copyFileSync(path.join(ROOT, 'assets', f), path.join(DIST, 'assets', f));
}

const kb = (Buffer.byteLength(page) / 1024).toFixed(1);
console.log(`built dist/index.html — ${kb} KB (renderer ${(renderer.length / 1024).toFixed(1)} KB, font ${(font.length / 1024).toFixed(1)} KB)`);
console.log(`copied ${assets.length} asset(s): ${assets.join(', ')}`);
