/**
 * TONE MAPPING — fitting an unbounded scene into a bounded display.
 *
 * A camera sensor records a scene with a dynamic range of 14+ stops. A phone
 * screen in a bright room delivers maybe 8. Tone mapping is the function that
 * decides what to throw away, and it is the single biggest determinant of
 * whether an HDR photo looks like a photo or like a screensaver.
 *
 * Every operator here has the same signature: linear scene value in, display
 * value 0..1 out, monotonic, f(0) = 0. They differ in where they put the knee
 * and how much they desaturate highlights.
 *
 * Applied per-channel, an operator shifts hue as one channel saturates before
 * the others — this is why a tone-mapped sunset goes yellow. Applied to
 * luminance only, it preserves hue but flattens highlight colour. `toneApply`
 * below exposes that trade as a single mix parameter, which is what film
 * emulation LUTs are quietly doing.
 */

/** Straight clip. The baseline every other operator is judged against. */
export function toneClip(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** Reinhard 2002. One divide. Never reaches 1, so pure white is unreachable. */
export function toneReinhard(x) {
  return x <= 0 ? 0 : x / (1 + x);
}

/**
 * Extended Reinhard: maps `white` exactly to 1.0 and keeps the low end linear.
 * The fix for plain Reinhard's washed-out midtones.
 *
 * The curve keeps rising past `white` — at white*1.01 it returns 1.005 — so it
 * is clamped here. Without the clamp the operator breaks the contract every
 * other one in this file keeps (output in 0..1) and a caller writing straight
 * into a Uint8ClampedArray would never notice until an HDR canvas did.
 */
export function toneReinhardExtended(x, white = 4) {
  if (x <= 0) return 0;
  const w2 = white * white;
  return toneClip((x * (1 + x / w2)) / (1 + x));
}

/**
 * ACES filmic, Narkowicz's curve fit. Five constants, one rational function.
 * The reference "cinematic" look: hard shoulder, slight toe, strong highlight
 * desaturation. Overdarkens midtones if you feed it un-exposed values.
 */
export function toneAces(x) {
  if (x <= 0) return 0;
  const a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return toneClip((x * (a * x + b)) / (x * (c * x + d) + e));
}

/**
 * Hable / Uncharted 2. Exposes the toe and shoulder as separate terms, which
 * is why it survived into so many engines: an artist can tune black crush
 * without touching highlight rolloff.
 */
export function toneHable(x) {
  const A = 0.15, B = 0.5, C = 0.1, D = 0.2, E = 0.02, F = 0.3, W = 11.2;
  const f = (v) => ((v * (A * v + C * B) + D * E) / (v * (A * v + B) + D * F)) - E / F;
  return toneClip(f(x) / f(W));
}

/**
 * Khronos PBR Neutral (glTF, 2024). Designed for commerce, not cinema: it
 * leaves in-gamut colours *untouched* below the knee so a product photo's
 * brand red stays the exact brand red, and only compresses above it.
 *
 * This is the correct default for image optimization work, and the reason it
 * is the default on slide `tone`.
 */
export function toneNeutral(x) {
  const startCompression = 0.8 - 0.04;
  const desaturation = 0.15;
  const d = 1 - startCompression;
  if (x < startCompression) return x;
  const newPeak = 1 - (d * d) / (x + d - startCompression);
  const g = 1 - 1 / (desaturation * (x - newPeak) + 1);
  return newPeak * (1 - g) + newPeak * g;
}

export const TONE_OPERATORS = {
  clip: { label: 'Clip', fn: toneClip, note: 'no rolloff — everything above 1 is white' },
  reinhard: { label: 'Reinhard', fn: toneReinhard, note: 'x / (1+x) — never reaches white' },
  extended: { label: 'Reinhard+', fn: (x) => toneReinhardExtended(x, 4), note: 'white point pinned to 4.0' },
  aces: { label: 'ACES', fn: toneAces, note: 'filmic shoulder, crushed toe' },
  hable: { label: 'Hable', fn: toneHable, note: 'separate toe and shoulder terms' },
  neutral: { label: 'Neutral', fn: toneNeutral, note: 'linear below 0.76, then compress' },
};

/** Rec.709 luminance weights. The standard grey a tone curve can act on. */
export function luminance(rgb) {
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

/**
 * Apply an operator to a linear RGB triple.
 *
 * @param rgb   linear scene RGB, may exceed 1
 * @param fn    a tone operator from TONE_OPERATORS
 * @param mode  'channel' shifts hue and keeps highlight saturation;
 *              'luminance' preserves hue and desaturates;
 *              a number 0..1 mixes between the two.
 */
export function toneApply(rgb, fn, mode = 0.5) {
  const perChannel = rgb.map(fn);
  if (mode === 'channel') return perChannel;
  const Y = luminance(rgb);
  const scale = Y > 1e-6 ? fn(Y) / Y : 0;
  const perLuma = rgb.map((c) => c * scale);
  if (mode === 'luminance') return perLuma;
  const t = typeof mode === 'number' ? mode : 0.5;
  return perChannel.map((c, i) => c * (1 - t) + perLuma[i] * t);
}

/** Exposure in stops, applied in linear light. A doubling per stop, exactly. */
export function exposure(rgb, stops) {
  const k = Math.pow(2, stops);
  return rgb.map((c) => c * k);
}
