#!/usr/bin/env node
/* Regenerates the link-preview art and the icons in assets/.
 *
 * These used to be the symbol on flat slate, drawn from assets/icon.svg. They
 * are now stills of the page itself: the same starfield, the same mark, the
 * same wordmark, rendered by the same renderer the landing page runs. A
 * preview card is the first thing anyone sees of flexyn.app — usually before
 * they ever open the link — so it should be the page, not a placeholder for
 * it.
 *
 * The renderer needs a canvas, a font and getBBox(), so this cannot run in
 * node. It is a server: it builds a page around the SPLICED renderer (see
 * renderer.js — the art cannot drift from the page because it is the same
 * code), serves it, and takes the finished bitmaps back over POST and writes
 * them into assets/. Nothing to click, nothing to drag out of a downloads
 * folder.
 *
 *   node tools/make-og.js        # then open the URL it prints
 *
 * Verify afterwards that the corners are OPAQUE. The first apple-touch-icon
 * was a downscale of the 1024 app-icon PNG, whose rounded tile sits on opaque
 * WHITE — its corners sampled (255,255,255), so every preview card and home
 * screen drew white corners around it. These are full-bleed sky with no tile
 * and no corner radius: iOS masks the home-screen icon itself, and a preview
 * card wants a rectangle.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const { ROOT, font, renderer, RIG } = require('./renderer');

const ASSETS = path.join(ROOT, 'assets');
const PORT = 4322;

/* ------------------------------------------------------------------ *
 * Which frame.
 *
 * Not the settled one. The page holds a 3s cycle — burst, dark hold,
 * shimmer, quiet — and the shimmer is the moment worth freezing: the mark is
 * fully drawn, "Flexyn" and "SOON" are both in, and the two sparkles are at
 * full size off the flame's shoulder. A settled frame is the same picture
 * with nothing catching the light.
 *
 * The renderer runs two clocks. `p` is structural (drawn once, pinned at 1
 * after ~2.2s) and `q` re-enters the splash timeline at 0.38 before every
 * burst to replay the flourishes. Solving the landing page's cycle for
 * q = 0.70 — sparkle opacity 1, scale ~1.03, and past the specular sweep —
 * puts the frame here:
 *
 *   sinceSettle = t - (delayMs + animMs + GLITCH_AFTER) = t - 2350
 *   into        = sinceSettle % 3000 - (3000 - PULSE_LEAD - 0.62*animMs)
 *   q           = 0.38 + 0.62 * into / (0.62*animMs)
 *
 * 1870ms past settle also sits far clear of the burst window (the burst is
 * GLITCH_LEN = 460ms from each cycle boundary), so the frame is clean — a
 * torn frame is a great 12th of a second and a terrible still.
 * ------------------------------------------------------------------ */
const SHIMMER = 4220;

/* lockScale, per output. The renderer's aspect ramp sizes the lockup for a
   frame you look at at its own size; these are looked at as thumbnails.
   A card renders ~380px wide in a chat bubble, so the wide-aspect answer
   (~36% of frame height) has to come up; a square icon renders at 60–180px,
   where the wordmark is a smear, so it drops to the mark alone and that takes
   the whole frame. */
/* The square icons' placed stars — see starAccents in the renderer. Three,
   asymmetric, all of them outside the mark's box and away from the flame's own
   gold sparkles at the upper right, so they read as sky rather than as more
   decoration hanging off the logo. Sized down as they fall away from the
   corner, which is the only thing keeping three points from reading as a
   triangle drawn around the mark. */
/* Kept UNDER the flame's own gold sparkles. These are the same glint sprite
   the field's shiners use — a white core with a diffraction cross — and at
   full brightness that core is the lightest thing in the frame, which puts a
   background star in front of the two sparkles that belong to the mark. Sky
   reads as depth by being dimmer than what it sits behind.

   `ph` is a twinkle offset, and the first of these lands near the top of its
   pulse at the frozen frame while the other two sit at rest, so its `s`/`a`
   are set ~35% below theirs to come out level. */
const ICON_STARS = [
  { x: 0.180, y: 0.235, s: 0.104, a: 0.58, ph: 0.0 },   // upper left, the big one
  { x: 0.845, y: 0.660, s: 0.098, a: 0.62, ph: 2.1 },   // lower right
  { x: 0.325, y: 0.815, s: 0.070, a: 0.52, ph: 4.3 }    // lower left, faint
];

const OUTPUTS = [
  /* 1.91:1 — og:image and twitter:summary_large_image. Everything sits well
     inside the middle square, so the clients that centre-crop to a thumbnail
     (WhatsApp, Telegram) cut sky and nothing else.

     No SOON: a card is already captioned with a title and a domain by the
     client drawing it, and on the page that word works by ARRIVING after the
     burst — frozen, it is just a caption competing with the client's. */
  { name: 'og.jpg', w: 1200, h: 630, ss: 2,
    lockup: 'word', lockScale: 1.62, stars: [], type: 'image/jpeg', q: 0.92 },

  /* Square. Also what the <link rel=icon> 512 serves at tab size, so the
     composition has to survive down to 32px — which the mark does and a
     three-element stack does not. */
  { name: 'icon-512.png', w: 512, h: 512, ss: 2,
    lockup: 'mark', lockScale: 2.05, stars: ICON_STARS, type: 'image/png' },
  { name: 'apple-touch-icon.png', w: 180, h: 180, ss: 4,
    lockup: 'mark', lockScale: 2.05, stars: ICON_STARS, type: 'image/png' }
];

/* ------------------------------------------------------------------ *
 * The page.
 * ------------------------------------------------------------------ */
const boot = `
const OUTPUTS = ${JSON.stringify(OUTPUTS, null, 2)};
const AT = ${SHIMMER};

/* The flourish clock only runs when the renderer is in "endless hold" mode —
   at period 0 it is a fixed-length export and q collapses back onto p, which
   would freeze the sparkles out of the frame. Same 3s the page uses, so AT
   solves to the same q the page shows. */
glitchPeriod = 3000;
igniteBloom = false;   // as on the page: the mark lights by drawing itself

const out = document.getElementById('out');

/* Rendered at ss× and brought down, because these are the two things canvas
   will not antialias for you at output size: the mask stroke that reveals the
   flame, and the wordmark's hairlines. Composition is unaffected — the
   starfield's density and star radii are both derived from frame area, so
   they are invariant under a uniform scale. */
function downscale(src, w, h) {
  let cur = src;
  // Halve at a time down to within 2×. One 4× drawImage drops every other
  // row of a 1px star; two 2× steps average them instead.
  while (cur.width >= w * 2 && cur.height >= h * 2) {
    const half = document.createElement('canvas');
    half.width = Math.round(cur.width / 2);
    half.height = Math.round(cur.height / 2);
    const hx = half.getContext('2d');
    hx.imageSmoothingQuality = 'high';
    hx.drawImage(cur, 0, 0, half.width, half.height);
    cur = half;
  }
  const dst = document.createElement('canvas');
  dst.width = w; dst.height = h;
  const dx = dst.getContext('2d');
  dx.imageSmoothingQuality = 'high';
  dx.drawImage(cur, 0, 0, w, h);
  return dst;
}

// (255,255,255) in a corner is the bug this art exists to fix — see the
// header. Cheap enough to just assert it every run.
function corners(cv) {
  const x = cv.getContext('2d');
  const at = (px, py) => Array.from(x.getImageData(px, py, 1, 1).data);
  return [at(0, 0), at(cv.width - 1, 0), at(0, cv.height - 1), at(cv.width - 1, cv.height - 1)];
}

async function one(o) {
  lockup = o.lockup;
  lockScale = o.lockScale;
  starAccents = o.stars;
  setSize(o.w * o.ss, o.h * o.ss);   // rebuilds the starfield, gradients, metrics
  draw(AT);

  const dst = downscale(cvs, o.w, o.h);
  const blob = await new Promise(r => dst.toBlob(r, o.type, o.q));

  const res = await fetch('/save?name=' + encodeURIComponent(o.name), { method: 'POST', body: blob });
  const saved = await res.json();

  const fig = document.createElement('figure');
  fig.innerHTML = '<img src="' + dst.toDataURL('image/png') + '" style="width:' + Math.min(600, o.w) + 'px">' +
    '<figcaption>' + o.name + ' — ' + o.w + '×' + o.h +
    ', ' + (blob.size / 1024).toFixed(1) + ' KB → assets/' + o.name + '</figcaption>';
  out.appendChild(fig);

  return { name: o.name, w: o.w, h: o.h, bytes: saved.bytes, corners: corners(dst) };
}

/* Nothing paints until the real face is loaded: the layout is measured off
   it, and a fallback metric would lay the stack out wrong and bake it in. */
document.fonts.load('400 100px "Leckerli One"')
  .then(() => OUTPUTS.reduce((p, o) => p.then(a => one(o).then(r => a.concat(r))), Promise.resolve([])))
  .then(r => { window.__RESULT = r; document.title = 'done'; })
  .catch(e => {
    window.__RESULT = { error: e.message };
    document.title = 'failed';
    out.textContent = e.message;
  });
`;

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Flexyn — link preview art</title>
<style>
${font}
  body { margin: 0; padding: 24px; background: #14171c; color: #cfd5dd;
         font: 13px/1.5 -apple-system, "SF Pro Text", Helvetica, Arial, sans-serif; }
  h1 { font-size: 12px; letter-spacing: .14em; text-transform: uppercase; color: #6f7680; }
  figure { margin: 0 0 20px; }
  img { display: block; border: 1px solid #2a2f37; background: #000; }
  figcaption { padding: 6px 0; color: #8a919b; }
  /* The render surface. Off-screen rather than hidden: the renderer measures
     against it and a display:none canvas is a fine bitmap but a confusing
     thing to debug. */
  #c { position: fixed; left: -20000px; top: 0; }
</style>
</head>
<body>
<h1>Flexyn · link preview art → assets/</h1>
<canvas id="c"></canvas>
${RIG}
<div id="out"></div>
<script>
${renderer}
${boot}
</script>
</body>
</html>
`;

/* ------------------------------------------------------------------ *
 * The server.
 * ------------------------------------------------------------------ */
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'POST' && url.pathname === '/save') {
    const name = path.basename(url.searchParams.get('name') || '');
    if (!/^[\w.-]+\.(png|jpg)$/.test(name)) {
      res.writeHead(400).end('bad name');
      return;
    }
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      fs.writeFileSync(path.join(ASSETS, name), body);
      console.log(`  wrote assets/${name} — ${(body.length / 1024).toFixed(1)} KB`);
      res.writeHead(200, { 'Content-Type': 'application/json' })
         .end(JSON.stringify({ bytes: body.length }));
    });
    return;
  }

  if (url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page);
    return;
  }
  res.writeHead(404).end();
}).listen(PORT, () => {
  console.log(`make-og: open http://localhost:${PORT}/ — it writes into assets/ on load.`);
  console.log('ctrl-c when the page says it is done.');
});
