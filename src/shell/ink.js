/**
 * INK — the palette, read rather than restated.
 *
 * `shell.css` declares the surface at `:root` and CSS uses it through
 * `var(--t0)`. Canvas cannot: `ctx.fillStyle` takes a colour string, not a
 * custom property. The usual answer is to paste the hex into the drawing code,
 * which is how this file came to exist — the palette had thirteen values and
 * eighty-two spellings, and a theme change could only ever fix the thirteen.
 *
 * So the tokens are resolved once, here, and every canvas reads `INK.t0`
 * instead of `'#f2f2f5'`. The custom property block in `shell.css` is the
 * single home of a colour; this file is a lens onto it, never a copy of it.
 *
 * Three things worth knowing about the mechanism:
 *
 *   1. **`getComputedStyle` returns the resolved value**, so a token declared
 *      twice — once as sRGB hex and once inside `@supports (color: color(
 *      display-p3 ...))` — arrives here as whichever one this display earned.
 *      The wide-gamut path survives the trip; hardcoding a hex would have
 *      thrown it away.
 *   2. **Resolution happens at script evaluation**, which the welded artifact
 *      runs at the end of `<body>` with the stylesheet already inlined in
 *      `<head>`. There is no window in which the tokens are unset.
 *   3. **Alpha is applied by string surgery**, not by re-deriving a colour.
 *      `withAlpha` never parses a colour into numbers, because parsing
 *      `color(display-p3 …)` into 8-bit RGB is exactly the clamp this applet
 *      exists to talk about. It hands the engine a string the engine already
 *      knows how to read.
 *
 * The neutral overlay is the one token that is not a colour. A hairline or a
 * scrim on a dark ground is white at low alpha and on a light ground is near
 * black, so `--wash` holds three channel numbers and `INK.wash(a)` composes
 * them. One value flips, and every overlay in the applet flips with it.
 */

/** Read one custom property off the document root. Trimmed, never empty. */
function token(name) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (!v) throw new Error(`ink: --${name.slice(2)} is not declared in :root`);
  return v;
}

/**
 * Re-express a resolved colour at a given alpha.
 *
 * Handles the three forms `:root` can resolve to. `color()` and the modern
 * `rgb()` both take a `/ alpha` component, so the transform is an insertion;
 * hex is widened to `rgba()` because `#rrggbbaa` would mean converting the
 * alpha to hex for no gain.
 */
export function withAlpha(color, a) {
  if (color.startsWith('color(')) return `${color.slice(0, -1)} / ${a})`;
  if (color.startsWith('rgb')) {
    const parts = color.slice(color.indexOf('(') + 1, -1).split(/[\s,/]+/).filter(Boolean);
    return `rgb(${parts.slice(0, 3).join(' ')} / ${a})`;
  }
  const n = parseInt(color.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/**
 * The surface, resolved. Names match the custom properties exactly, so a
 * reader moving between `shell.css` and a canvas is never translating.
 *
 * `v0…v4` are surfaces ordered by prominence, not by lightness: `v0` is the
 * ground and `v4` is the most raised, on either theme. `t0…t3` are the same
 * ordering for text. That is why inverting the theme is a value change and not
 * a rename.
 */
export const INK = (() => {
  const surface = ['--v0', '--v1', '--v2', '--v3', '--v4'].map(token);
  const text = ['--t0', '--t1', '--t2', '--t3'].map(token);
  const hot = token('--hot');
  const warn = token('--warn');
  const bad = token('--bad');
  const wash = token('--wash');

  return {
    v0: surface[0], v1: surface[1], v2: surface[2], v3: surface[3], v4: surface[4],
    t0: text[0], t1: text[1], t2: text[2], t3: text[3],
    hot, warn, bad,
    hotDim: token('--hot-dim'),
    line: token('--line'),
    line2: token('--line-2'),
    onHot: token('--on-hot'),

    /** The neutral overlay: hairlines, scrims, and grid fills that are not colour. */
    wash: (a) => `rgb(${wash} / ${a})`,
  };
})();
