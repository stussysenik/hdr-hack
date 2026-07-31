/**
 * COLOUR KERNEL — the pure maths every slide draws on.
 *
 * Nothing here touches the DOM, so `node --test` can prove it and the browser
 * can reuse the same bytes. The whole file is float in, float out.
 *
 * The stack, bottom to top:
 *
 *   encoded sRGB (what a PNG stores, 0..1, non-linear)
 *     -> linear sRGB (what light does, 0..1+, additive)
 *       -> CIE XYZ (device-independent, D65 white)
 *         -> OKLab (perceptually uniform, Ottosson 2020)
 *           -> OKLCh (the same space in polar form: lightness, chroma, hue)
 *
 * Every gamut (sRGB, Display P3, Rec.2020) is a different triangle inside XYZ.
 * A colour is "out of gamut" for a display when its linear RGB in that
 * display's primaries falls outside 0..1. That single fact drives slides
 * `volume` and `map`.
 *
 * HDR changes exactly one thing: linear values are allowed to exceed 1.0.
 * The transfer functions at the bottom of this file define what "above 1"
 * means in nits for PQ and HLG signals.
 */

// ---------------------------------------------------------------------------
// Small linear-algebra helpers. 3x3 only; a colour pipeline never needs more.
// ---------------------------------------------------------------------------

/** Multiply a 3x3 matrix (row-major, array of 3 rows) by a 3-vector. */
export function mul3(m, v) {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

/** Invert a 3x3 matrix by cofactors. Throws on a singular matrix. */
export function inv3(m) {
  const [a, b, c] = m[0];
  const [d, e, f] = m[1];
  const [g, h, i] = m[2];
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) throw new Error('inv3: singular matrix');
  return [
    [A / det, (c * h - b * i) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, (c * d - a * f) / det],
    [C / det, (b * g - a * h) / det, (a * e - b * d) / det],
  ];
}

export function clamp(x, lo = 0, hi = 1) {
  return x < lo ? lo : x > hi ? hi : x;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// ---------------------------------------------------------------------------
// Primaries. A colour space is three chromaticities plus a white point.
// From those five xy pairs the RGB<->XYZ matrix is derived, not hardcoded.
// Deriving it is the point: the same eight lines produce sRGB, P3 and 2020,
// so a fourth space costs one row of data instead of a new matrix constant.
// ---------------------------------------------------------------------------

const D65 = [0.3127, 0.329];

export const PRIMARIES = {
  srgb: { r: [0.64, 0.33], g: [0.3, 0.6], b: [0.15, 0.06], w: D65 },
  p3: { r: [0.68, 0.32], g: [0.265, 0.69], b: [0.15, 0.06], w: D65 },
  rec2020: { r: [0.708, 0.292], g: [0.17, 0.797], b: [0.131, 0.046], w: D65 },
};

/** xy chromaticity -> XYZ at unit luminance (Y = 1). */
function xyToXYZ([x, y]) {
  return [x / y, 1, (1 - x - y) / y];
}

/**
 * Derive the linear-RGB -> XYZ matrix for a set of primaries.
 * Method: build the matrix of primary XYZ columns, then scale each column so
 * that RGB (1,1,1) lands exactly on the white point. That scaling step is what
 * makes white *white* instead of merely bright.
 */
export function rgbToXyzMatrix(p) {
  const R = xyToXYZ(p.r);
  const G = xyToXYZ(p.g);
  const B = xyToXYZ(p.b);
  const M = [
    [R[0], G[0], B[0]],
    [R[1], G[1], B[1]],
    [R[2], G[2], B[2]],
  ];
  const S = mul3(inv3(M), xyToXYZ(p.w));
  return [
    [R[0] * S[0], G[0] * S[1], B[0] * S[2]],
    [R[1] * S[0], G[1] * S[1], B[1] * S[2]],
    [R[2] * S[0], G[2] * S[1], B[2] * S[2]],
  ];
}

/** Cache: these are constant per space, and slides call them per-pixel. */
const MAT = {};
export function matFor(space) {
  if (!MAT[space]) {
    const fwd = rgbToXyzMatrix(PRIMARIES[space]);
    MAT[space] = { fwd, inv: inv3(fwd) };
  }
  return MAT[space];
}

export function linearToXyz(rgb, space = 'srgb') {
  return mul3(matFor(space).fwd, rgb);
}

export function xyzToLinear(xyz, space = 'srgb') {
  return mul3(matFor(space).inv, xyz);
}

// ---------------------------------------------------------------------------
// sRGB transfer function. The piecewise curve, not the 2.2 approximation —
// the linear toe near black is why the two differ visibly in shadows.
// ---------------------------------------------------------------------------

export function srgbToLinear(c) {
  const s = Math.sign(c) || 1;
  const a = Math.abs(c);
  return s * (a <= 0.04045 ? a / 12.92 : Math.pow((a + 0.055) / 1.055, 2.4));
}

export function linearToSrgb(c) {
  const s = Math.sign(c) || 1;
  const a = Math.abs(c);
  return s * (a <= 0.0031308 ? a * 12.92 : 1.055 * Math.pow(a, 1 / 2.4) - 0.055);
}

export const srgbToLinear3 = (v) => v.map(srgbToLinear);
export const linearToSrgb3 = (v) => v.map(linearToSrgb);

// ---------------------------------------------------------------------------
// OKLab. Ottosson's fit: XYZ -> LMS cone response -> cube root -> a rotation.
// The cube root is the perceptual part; without it, interpolating two colours
// walks through mud. This is why the CSS Color 4 default interpolation space
// for `oklch` gradients exists at all.
// ---------------------------------------------------------------------------

const XYZ_TO_LMS = [
  [0.8190224432164319, 0.3619062562801221, -0.12887378261216414],
  [0.0329836671980271, 0.9292868468965546, 0.03614466816999844],
  [0.048177199566046255, 0.26423952494422764, 0.6335478258136937],
];
const LMS_TO_OKLAB = [
  [0.2104542553, 0.793617785, -0.0040720468],
  [1.9779984951, -2.428592205, 0.4505937099],
  [0.0259040371, 0.7827717662, -0.808675766],
];
const LMS_TO_XYZ = inv3(XYZ_TO_LMS);
const OKLAB_TO_LMS = inv3(LMS_TO_OKLAB);

export function xyzToOklab(xyz) {
  const lms = mul3(XYZ_TO_LMS, xyz);
  return mul3(LMS_TO_OKLAB, lms.map((v) => Math.cbrt(v)));
}

export function oklabToXyz(lab) {
  const lms = mul3(OKLAB_TO_LMS, lab).map((v) => v * v * v);
  return mul3(LMS_TO_XYZ, lms);
}

export function oklabToOklch(lab) {
  const [L, a, b] = lab;
  const C = Math.hypot(a, b);
  let h = (Math.atan2(b, a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return [L, C, h];
}

export function oklchToOklab(lch) {
  const [L, C, h] = lch;
  const r = (h * Math.PI) / 180;
  return [L, C * Math.cos(r), C * Math.sin(r)];
}

/** Convenience: linear RGB in any space -> OKLCh and back. */
export function linearToOklch(rgb, space = 'srgb') {
  return oklabToOklch(xyzToOklab(linearToXyz(rgb, space)));
}
export function oklchToLinear(lch, space = 'srgb') {
  return xyzToLinear(oklabToXyz(oklchToOklab(lch)), space);
}

// ---------------------------------------------------------------------------
// Gamut. Two questions a renderer asks constantly:
//   1. does this colour fit in the display's triangle?
//   2. if not, which in-gamut colour should stand in for it?
// ---------------------------------------------------------------------------

export function inGamut(rgb, eps = 1e-5) {
  return rgb.every((c) => c >= -eps && c <= 1 + eps);
}

/**
 * CSS Color 4 gamut mapping, condensed.
 *
 * Hold lightness and hue, binary-search chroma down until the colour fits.
 * Naive clipping (per-channel clamp) instead shifts hue — a clipped saturated
 * red slides orange, which is the single most common "why does my P3 photo look
 * wrong in Chrome" bug.
 *
 * The `deltaE` early exit is what CSS calls the "just noticeable difference"
 * shortcut: once the clipped candidate is within 0.02 OKLab units of the
 * search point, stop, because no eye will resolve the remainder.
 *
 * @returns {{rgb:number[], chroma:number, clipped:boolean, steps:number}}
 */
export function gamutMap(lch, space = 'srgb', jnd = 0.02) {
  const direct = oklchToLinear(lch, space);
  if (inGamut(direct)) return { rgb: direct, chroma: lch[1], clipped: false, steps: 0 };

  const [L, C0, h] = lch;
  if (L >= 1) return { rgb: [1, 1, 1], chroma: 0, clipped: true, steps: 0 };
  if (L <= 0) return { rgb: [0, 0, 0], chroma: 0, clipped: true, steps: 0 };

  let lo = 0;
  let hi = C0;
  let best = oklchToLinear([L, 0, h], space).map((c) => clamp(c));
  let steps = 0;
  while (hi - lo > 1e-4 && steps < 32) {
    steps++;
    const mid = (lo + hi) / 2;
    const candidate = oklchToLinear([L, mid, h], space);
    if (inGamut(candidate)) {
      lo = mid;
      best = candidate;
      continue;
    }
    const clippedRgb = candidate.map((c) => clamp(c));
    const d = oklabDistance(
      oklchToOklab([L, mid, h]),
      xyzToOklab(linearToXyz(clippedRgb, space)),
    );
    if (d < jnd) {
      return { rgb: clippedRgb, chroma: mid, clipped: true, steps };
    }
    hi = mid;
  }
  return { rgb: best.map((c) => clamp(c)), chroma: lo, clipped: true, steps };
}

export function oklabDistance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Largest chroma that still fits the space, at a given L and hue. */
export function maxChroma(L, h, space = 'srgb') {
  let lo = 0;
  let hi = 0.5;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklchToLinear([L, mid, h], space))) lo = mid;
    else hi = mid;
  }
  return lo;
}

// ---------------------------------------------------------------------------
// HDR transfer functions.
//
// SDR sRGB has no unit: 1.0 means "display white", whatever that is.
// PQ (SMPTE ST 2084) is absolute: a code value maps to a fixed nit count,
// 0..10000. HLG (ITU-R BT.2100) is relative and backwards-compatible with
// SDR displays, which is why broadcast picked it and photography picked PQ.
// ---------------------------------------------------------------------------

const PQ_M1 = 2610 / 16384;
const PQ_M2 = (2523 / 4096) * 128;
const PQ_C1 = 3424 / 4096;
const PQ_C2 = (2413 / 4096) * 32;
const PQ_C3 = (2392 / 4096) * 32;
export const PQ_PEAK = 10000;

/** Absolute nits -> PQ signal 0..1. */
export function pqEncode(nits) {
  const Y = Math.max(0, nits) / PQ_PEAK;
  const Ym = Math.pow(Y, PQ_M1);
  return Math.pow((PQ_C1 + PQ_C2 * Ym) / (1 + PQ_C3 * Ym), PQ_M2);
}

/** PQ signal 0..1 -> absolute nits. */
export function pqDecode(signal) {
  const E = Math.pow(Math.max(0, signal), 1 / PQ_M2);
  const num = Math.max(E - PQ_C1, 0);
  const den = PQ_C2 - PQ_C3 * E;
  return PQ_PEAK * Math.pow(num / den, 1 / PQ_M1);
}

const HLG_A = 0.17883277;
const HLG_B = 1 - 4 * HLG_A;
const HLG_C = 0.5 - HLG_A * Math.log(4 * HLG_A);

/** Scene linear 0..1 -> HLG signal 0..1. Square root below 1/12, log above. */
export function hlgEncode(x) {
  const v = Math.max(0, x);
  return v <= 1 / 12 ? Math.sqrt(3 * v) : HLG_A * Math.log(12 * v - HLG_B) + HLG_C;
}

export function hlgDecode(e) {
  const v = Math.max(0, e);
  return v <= 0.5 ? (v * v) / 3 : (Math.exp((v - HLG_C) / HLG_A) + HLG_B) / 12;
}

/**
 * Headroom in stops, given a display's peak and its SDR reference white.
 * A 1600-nit display referencing SDR white at 200 nits has 3 stops of
 * headroom: log2(1600/200). Everything slide `headroom` says reduces to this.
 */
export function headroomStops(peakNits, sdrWhiteNits) {
  if (sdrWhiteNits <= 0) return 0;
  return Math.log2(Math.max(peakNits, sdrWhiteNits) / sdrWhiteNits);
}

// ---------------------------------------------------------------------------
// Formatting. Used by every readout in the chrome, so it lives with the maths
// rather than being reinvented per slide.
// ---------------------------------------------------------------------------

export function hex(rgbLinear) {
  return (
    '#' +
    rgbLinear
      .map((c) => Math.round(clamp(linearToSrgb(c)) * 255).toString(16).padStart(2, '0'))
      .join('')
  );
}

export function cssColor(rgbLinear, space = 'srgb') {
  const e = rgbLinear.map((c) => +clamp(linearToSrgb(c)).toFixed(4));
  return space === 'srgb' ? `rgb(${e.map((c) => Math.round(c * 255)).join(' ')})`
    : `color(display-p3 ${e.join(' ')})`;
}
