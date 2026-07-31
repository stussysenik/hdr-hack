/**
 * DISPLAY PROBE — what this machine can actually do, measured not assumed.
 *
 * Every claim on slide `boot` comes from this file, and every one of them is a
 * live read of a shipped web API. Where a capability cannot be measured
 * (true peak luminance, ambient light) the probe says `unknown` rather than
 * guessing — a confident wrong number is worse than a gap.
 *
 * The APIs, and what each actually tells you:
 *
 *   (dynamic-range: high)        the UA claims HDR *presentation*: peak
 *                                brightness and contrast above SDR reference,
 *                                and a >8-bit path to the panel.
 *   (video-dynamic-range: high)  the same, but only guaranteed for video.
 *                                Some panels expose HDR to video and not CSS.
 *   (color-gamut: p3 | rec2020)  the panel covers that gamut. Note this is a
 *                                *coverage* claim, not a precision claim.
 *   canvas colorSpace            whether a 2D context can hold P3 pixels at all.
 *                                Without it, every wide-gamut value you write
 *                                is silently clamped on the way in.
 *   dynamic-range-limit          CSS property (2024+) letting a page opt an
 *                                element into or out of using headroom.
 *
 * Missing on purpose: no user-agent sniffing anywhere in this file.
 */

/** Feature-test a CSS media query without throwing on old engines. */
function mq(query) {
  if (typeof window === 'undefined' || !window.matchMedia) return null;
  const m = window.matchMedia(query);
  // A query the engine does not understand parses to "not all" and never
  // matches, which is indistinguishable from a real negative. Detect it.
  return m.media === 'not all' ? null : m.matches;
}

/** Does this engine know the CSS property at all? */
function supportsProp(prop, value) {
  if (typeof CSS === 'undefined' || !CSS.supports) return null;
  try {
    return CSS.supports(prop, value);
  } catch {
    return null;
  }
}

/** Can a 2D canvas hold Display P3 pixels, or does it clamp on write? */
function canvasP3() {
  if (typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const ctx = c.getContext('2d', { colorSpace: 'display-p3' });
    if (!ctx) return false;
    const settings = ctx.getContextAttributes ? ctx.getContextAttributes() : null;
    return settings ? settings.colorSpace === 'display-p3' : true;
  } catch {
    return false;
  }
}

/** Chrome's opt-in for a canvas that may exceed SDR white. */
function canvasHdr() {
  if (typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas');
    return typeof c.configureHighDynamicRange === 'function';
  } catch {
    return null;
  }
}

/**
 * Synchronous encoder support test. `canvas.toDataURL` returns a PNG data URL
 * when it does not recognise the requested type, so comparing the returned
 * prefix is the only reliable detection — a MIME-string lookup table would
 * lie about AVIF on half the browsers in the wild.
 */
export function encoderSupport() {
  const out = {};
  if (typeof document === 'undefined') return out;
  const c = document.createElement('canvas');
  c.width = c.height = 2;
  for (const type of ['image/webp', 'image/avif', 'image/jpeg', 'image/png']) {
    try {
      out[type] = c.toDataURL(type).startsWith(`data:${type}`);
    } catch {
      out[type] = false;
    }
  }
  return out;
}

/**
 * Read every capability at once.
 * Values are `true`, `false`, or `null` meaning "this engine cannot say".
 */
export function probeDisplay() {
  const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
  return {
    dynamicRange: mq('(dynamic-range: high)'),
    videoDynamicRange: mq('(video-dynamic-range: high)'),
    gamutP3: mq('(color-gamut: p3)'),
    gamutRec2020: mq('(color-gamut: rec2020)'),
    colorDepth: typeof screen !== 'undefined' ? screen.colorDepth : null,
    pixelRatio: dpr,
    viewport:
      typeof window !== 'undefined'
        ? `${Math.round(innerWidth)}x${Math.round(innerHeight)}`
        : null,
    prefersContrast: mq('(prefers-contrast: more)'),
    forcedColors: mq('(forced-colors: active)'),
    reducedMotion: mq('(prefers-reduced-motion: reduce)'),
    cssColorP3: supportsProp('color', 'color(display-p3 1 0 0)'),
    cssOklch: supportsProp('color', 'oklch(0.7 0.2 30)'),
    cssDynamicRangeLimit: supportsProp('dynamic-range-limit', 'high'),
    canvasP3: canvasP3(),
    canvasHdr: canvasHdr(),
    memoryGb: typeof navigator !== 'undefined' ? navigator.deviceMemory ?? null : null,
    cores:
      typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? null : null,
    encoders: encoderSupport(),
  };
}

/**
 * The one number the whole deck hangs on: how many stops above SDR white this
 * display can go.
 *
 * There is no web API that reports it. What exists:
 *   - the boolean `(dynamic-range: high)`
 *   - a still-unshipped `screen.highDynamicRangeHeadroom` proposal
 *
 * So this returns a *bound*, labelled as such, and slide `headroom` offers a
 * manual perceptual probe to replace the estimate with something the viewer
 * confirmed with their own eyes. Estimated and measured are never conflated.
 */
export function estimateHeadroom(probe) {
  if (typeof screen !== 'undefined' && typeof screen.highDynamicRangeHeadroom === 'number') {
    return { stops: Math.log2(Math.max(1, screen.highDynamicRangeHeadroom)), source: 'api' };
  }
  if (probe.dynamicRange === true) {
    // Two stops is a *judgement*, not a derivation, and saying otherwise would
    // be the one thing this deck is built to avoid. Media Queries Level 5
    // defines `dynamic-range: high` by qualities — "high peak brightness" and
    // "high contrast ratio" — and attaches no number to either, so there is no
    // threshold to cite. Two is chosen to sit below every panel the author has
    // seen answer `high`, which makes it a conservative guess rather than a
    // bound. The `floor` label on slide 01 exists so a reader never mistakes
    // this for a reading; the manual probe on slide 03 is how it gets replaced
    // by something measured.
    return { stops: 2, source: 'floor' };
  }
  if (probe.dynamicRange === false) return { stops: 0, source: 'query' };
  return { stops: 0, source: 'unknown' };
}
