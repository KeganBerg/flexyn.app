/* Lifts the renderer out of tools/teaser.html.
 *
 * Two things build pages out of that generator — the landing page (build.js)
 * and the link-preview stills (make-og.js) — and both need exactly the same
 * two slices out of it: the embedded wordmark face, and the renderer body. The
 * cut patterns live here rather than in each caller so a drift in the
 * generator breaks in one place instead of two, and so the second consumer
 * cannot quietly start matching a slightly different boundary than the first.
 *
 * Nothing here rewrites renderer source. Pages steer it through the seams the
 * generator already exposes — glitchPeriod, igniteBloom, lockScale, lockup —
 * and through setSize().
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'tools', 'teaser.html');

const src = fs.readFileSync(SRC, 'utf8');

function cut(re, what) {
  const m = src.match(re);
  if (!m) {
    console.error(`build: could not find ${what} in tools/teaser.html.`);
    console.error('The generator has drifted. Fix the pattern in tools/renderer.js.');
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

/* The entry points and every seam a consumer steers the renderer through. A
   seam that gets renamed upstream would otherwise fail silently — assigning
   `lockScale = 1.4` to a renderer that no longer reads it is a no-op, and the
   only symptom is art that comes out subtly wrong. */
for (const needed of ['function draw(', 'function setSize(', 'function frame(',
                      'function replay(', 'function prewarm(',
                      'let glitchPeriod', 'let igniteBloom',
                      'let lockScale', 'let lockup', 'let starAccents']) {
  if (!renderer.includes(needed)) {
    console.error(`build: renderer slice is missing "${needed}" — check the cut boundaries.`);
    process.exit(1);
  }
}

/* The measurement rig the renderer reads its geometry off: the reveal
   stroke-dashes a mask path and needs its true length, and the sparkles
   rotate about their own bbox centre. Canvas exposes neither. Not
   display:none — Firefox will not return getBBox() on an undisplayed
   element. */
const RIG = `<svg id="rig" viewBox="24 10 52 66" aria-hidden="true" focusable="false"
     style="position:absolute;width:0;height:0;overflow:hidden">
  <path id="rigMask"  d=""></path>
  <path id="rigFlame" d=""></path>
  <path id="rigSp1"   d=""></path>
  <path id="rigSp2"   d=""></path>
</svg>`;

module.exports = { ROOT, SRC, font, renderer, RIG };
